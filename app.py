# Atualizado em 16/dez/2026 - Inclui vento e FRP

from flask import Flask, render_template, jsonify, send_file
import os
import re
import json 

import math
import numpy as np
import rasterio
from pyproj import Transformer

from flask import request
import pandas as pd

import sys
import time

sys.path.append("/backend/src/processing")

from cetesb.csv_reader import load_cetesb_data
from cetesb.stations import load_stations

from satellite.indexer import build_satellite_index

from satellite.timeseries import get_satellite_series
from satellite.timeseries import get_goes_series_hourly

from satellite.raster_reader import get_satellite_mean

from cetesb_compare import compare_station

from config import create_sat_config

app = Flask(__name__)

#DATA_DIR = "/home/jurandir/cipc_output/geotiff"

# Retirar o comentário para DOCKER
DATA_DIR = "/data/geotiff"

# (mapeado) CETESB_JSON = "/home/jurandir/cipc_data/cetesb/lista_estacoes.json"
CETESB_JSON = "/data/cetesb/lista_estacoes.json"

# Dados CSV CETESB
CETESB_CSV = "/data/cetesb/media_diaria_csvs"

# ==========================================================
# PRODUTOS DE VENTO BAM
# ==========================================================

# BAM_WIND_DIR = os.path.join(
#     DATA_DIR,
#     "BAM",
#     "WIND"
# )

BAM_PRODUCTS = {
    "BAM_WIND_SPEED": "SPEED",
    "BAM_WIND_DIRECTION": "DIRECTION",
    "BAM_WIND_U": "U",
    "BAM_WIND_V": "V"
}

BAM_LEVELS = {
    "surface": ["SURFACE"],
    "1000hPa": ["1000hPa"],
    "850hPa": ["850hPa"],
    "500hPa": ["500hPa"],
    "200hPa": ["200hPa"]
}

# ==========================================================
# SENTINEL-3 SLSTR FRP
# Produtos virtuais no frontend; os arquivos permanecem em:
# DATA_DIR/S3_FRP/AAAA/AAAAMMDD/
# ==========================================================

S3_FRP_PRODUCTS = {
    "S3_FRP_MWIR": {
        "filename_prefix": "S3_FRP_MWIR_",
        "label": "Sentinel-3 FRP MWIR (1 km)"
    },
    "S3_FRP_SWIR": {
        "filename_prefix": "S3_FRP_SWIR_",
        "label": "Sentinel-3 FRP SWIR (500 m)"
    }
}

S3_FRP_STORAGE_DIR = "S3_FRP"

#--------------------
def get_bam_folder(produto, ano, data=None):

    if produto not in BAM_PRODUCTS:
        return None

    if not re.fullmatch(r"\d{4}", ano):
        return None

    if data is not None and not re.fullmatch(r"\d{8}", data):
        return None

    # Nova estrutura:
    # /data/geotiff/BAM_WIND_SPEED/2026/20261104/

    pasta = os.path.join(DATA_DIR, produto, ano)

    if data:
        pasta = os.path.join(pasta, data)

    return pasta

#--------------------
def get_bam_files(produto, ano, data=None, nivel=None):

    if produto not in BAM_PRODUCTS:
        return []

    pasta = get_bam_folder(produto, ano, data)

    if not pasta or not os.path.isdir(pasta):
        return []

    variavel = BAM_PRODUCTS[produto]

    arquivos = []

    tokens_nivel = None

    if nivel is not None:

        tokens_nivel = BAM_LEVELS.get(nivel)

        if tokens_nivel is None:
            return []

    for nome in os.listdir(pasta):

        if not nome.endswith(".tif"):
            continue

        if not nome.startswith(f"BAM_WIND_{variavel}_"):
            continue

        if tokens_nivel:

            corresponde = any(
                f"_{token}_" in nome
                for token in tokens_nivel
            )

            if not corresponde:
                continue

        if data and not re.search(
            rf"_{data}\d{{2}}\.tif$",
            nome
        ):
            continue

        arquivos.append(
            os.path.join(pasta, nome)
        )

    return sorted(arquivos)



# ---------------------------------------------------
@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/produtos")
def produtos():

    if not os.path.isdir(DATA_DIR):
        return jsonify([])

    resultado = [
        d for d in os.listdir(DATA_DIR)
        if os.path.isdir(os.path.join(DATA_DIR, d))
        and d != S3_FRP_STORAGE_DIR
    ]

    # Expõe MWIR e SWIR como opções independentes, sem alterar
    # a estrutura física S3_FRP/AAAA/AAAAMMDD/.
    frp_root = os.path.join(DATA_DIR, S3_FRP_STORAGE_DIR)
    if os.path.isdir(frp_root):
        resultado.extend(S3_FRP_PRODUCTS.keys())

    return jsonify(sorted(set(resultado)))



# ---------------------------------------------------

@app.route("/api/anos/<produto>")
def anos(produto):

    if produto in S3_FRP_PRODUCTS:
        pasta = os.path.join(DATA_DIR, S3_FRP_STORAGE_DIR)
        if not os.path.isdir(pasta):
            return jsonify([])
        resultado = [
            d for d in os.listdir(pasta)
            if re.fullmatch(r"\d{4}", d)
            and os.path.isdir(os.path.join(pasta, d))
        ]
        return jsonify(sorted(resultado))

    if produto in BAM_PRODUCTS:

        pasta = os.path.join(DATA_DIR, produto)

        if not os.path.isdir(pasta):
            return jsonify([])

        resultado = [
            d for d in os.listdir(pasta)
            if re.fullmatch(r"\d{4}", d)
            and os.path.isdir(os.path.join(pasta, d))
        ]

        return jsonify(sorted(resultado))

    # Produtos convencionais
    path = os.path.join(DATA_DIR, produto)

    if not os.path.isdir(path):
        return jsonify([])

    resultado = [
        d for d in os.listdir(path)
        if re.fullmatch(r"\d{4}", d)
        and os.path.isdir(os.path.join(path, d))
    ]

    return jsonify(sorted(resultado))



# ---------------------------------------------------

@app.route("/api/datas/<produto>/<ano>")
def datas(produto, ano):

    if produto in S3_FRP_PRODUCTS:
        if not re.fullmatch(r"\d{4}", ano):
            return jsonify([])
        pasta_ano = os.path.join(DATA_DIR, S3_FRP_STORAGE_DIR, ano)
        if not os.path.isdir(pasta_ano):
            return jsonify([])

        prefixo = S3_FRP_PRODUCTS[produto]["filename_prefix"]
        resultado = []
        for dia in os.listdir(pasta_ano):
            if not re.fullmatch(r"\d{8}", dia):
                continue
            pasta_dia = os.path.join(pasta_ano, dia)
            nome = f"{prefixo}{dia}.tif"
            if os.path.isdir(pasta_dia) and os.path.isfile(os.path.join(pasta_dia, nome)):
                resultado.append(dia)
        return jsonify(sorted(resultado))

    if produto in BAM_PRODUCTS:

        pasta = get_bam_folder(produto, ano)

        if not pasta or not os.path.isdir(pasta):
            return jsonify([])

        resultado = []

        for d in os.listdir(pasta):

            if not re.fullmatch(r"\d{8}", d):
                continue

            subpasta = os.path.join(pasta, d)

            if not os.path.isdir(subpasta):
                continue

            arquivos = get_bam_files(
                produto,
                ano,
                d
            )

            if arquivos:
                resultado.append(d)

        return jsonify(sorted(set(resultado)))

    # Produtos convencionais
    path = os.path.join(DATA_DIR, produto, ano)

    if not os.path.isdir(path):
        return jsonify([])

    resultado = set()

    for f in os.listdir(path):

        if f.endswith(".tif"):

            m = re.search(r"(\d{8})", f)

            if m:
                resultado.add(m.group(1))

    return jsonify(sorted(resultado))


# ---------------------------------------------------

@app.route("/geotiff/<produto>/<ano>/<data>")
@app.route("/geotiff/<produto>/<ano>/<data>/<hora>")
def get_geotiff(produto, ano, data, hora=None):

    # =====================================================
    # SENTINEL-3 FRP (MWIR / SWIR)
    # Resolve explicitamente o arquivo da modalidade escolhida.
    # =====================================================

    if produto in S3_FRP_PRODUCTS:
        if not re.fullmatch(r"\d{4}", ano):
            return {"erro": "Ano inválido"}, 400
        if not re.fullmatch(r"\d{8}", data) or data[:4] != ano:
            return {"erro": "Data inválida"}, 400
        if hora:
            return {"erro": "FRP é um produto diário; não requer horário."}, 400

        nome = f"{S3_FRP_PRODUCTS[produto]['filename_prefix']}{data}.tif"
        arquivo = os.path.join(
            DATA_DIR, S3_FRP_STORAGE_DIR, ano, data, nome
        )
        if not os.path.isfile(arquivo):
            return {"erro": f"GeoTIFF FRP não encontrado: {arquivo}"}, 404

        return send_file(arquivo, mimetype="image/tiff")

    # =====================================================
    # BAM WIND
    # =====================================================

    if produto in BAM_PRODUCTS:

        nivel = request.args.get("nivel", "surface")

        if not re.fullmatch(r"\d{4}", ano):
            return {"erro": "Ano inválido"}, 400

        if not re.fullmatch(r"\d{8}", data):
            return {"erro": "Data inválida"}, 400

        if not hora:
            return {"erro": "Horário não informado"}, 400

        hora_limpa = hora.replace(":", "")

        if not re.fullmatch(r"\d{2}", hora_limpa):
            return {"erro": "Horário inválido"}, 400

        arquivos = get_bam_files(
            produto,
            ano,
            data,
            nivel
        )

        timestamp = data + hora_limpa

        arquivo = next(
            (
                f for f in arquivos
                if f.endswith(f"_{timestamp}.tif")
            ),
            None
        )

        if arquivo is None:
            return {
                "erro": (
                    f"GeoTIFF BAM não encontrado: "
                    f"{produto}, {nivel}, {timestamp}"
                )
            }, 404

        return send_file(
            arquivo,
            mimetype="image/tiff"
        )

    # =====================================================
    # PRODUTOS CONVENCIONAIS
    # =====================================================

    path = os.path.join(
        DATA_DIR,
        produto,
        ano
    )

    if not os.path.isdir(path):
        return {
            "erro": f"Diretório não encontrado: {path}"
        }, 404


    # =====================================================
    # GOES-AOD
    # =====================================================

    if produto == "goes_aod" and hora:

        # hora recebida:
        # 14:30:20
        #
        # arquivo:
        # aod_goes16_20240816_143020.tif

        hora_arquivo = hora.replace(":", "")

        nome_arquivo = (
            f"aod_goes16_{data}_{hora_arquivo}.tif"
        )

        arquivo = os.path.join(
            path,
            nome_arquivo
        )

        if os.path.exists(arquivo):

            return send_file(arquivo)

        return {
            "erro": f"Arquivo não encontrado: {nome_arquivo}"
        }, 404

    # =====================================================
    # Produtos diários
    # Sentinel-5P etc.
    # =====================================================

    for f in os.listdir(path):

        if (
            data in f
            and f.endswith(".tif")
        ):

            return send_file(
                os.path.join(path, f)
            )

    return {
        "erro": "arquivo não encontrado"
    }, 404


# ---------------------------------------------------

# @app.route("/api/horas/<produto>/<ano>/<data>")
# def get_horas(produto, ano, data):

#     if produto in BAM_PRODUCTS:

#         nivel = request.args.get("nivel", "surface")

#         arquivos = get_bam_files(
#             produto,
#             ano,
#             data,
#             nivel
#         )

#         horas = set()

#         for arquivo in arquivos:

#             nome = os.path.basename(arquivo)

#             m = re.search(
#                 rf"_{data}(\d{{2}})\.tif$",
#                 nome
#             )

#             if m:
#                 horas.add(m.group(1))

#         return jsonify(sorted(horas))

#     # MANTER A IMPLEMENTAÇÃO ORIGINAL DO GOES ABAIXO

@app.route("/api/horas/<produto>/<ano>/<data>")
def get_horas(produto, ano, data):

    # =====================================================
    # BAM WIND
    # =====================================================

    if produto in BAM_PRODUCTS:

        nivel = request.args.get("nivel", "surface")

        arquivos = get_bam_files(
            produto,
            ano,
            data,
            nivel
        )

        horas = set()

        for arquivo in arquivos:

            nome = os.path.basename(arquivo)

            m = re.search(
                rf"_{data}(\d{{2}})\.tif$",
                nome
            )

            if m:
                horas.add(m.group(1))

        return jsonify(sorted(horas))

    # =====================================================
    # GOES-AOD
    # =====================================================

    if produto == "goes_aod":

        path = os.path.join(
            DATA_DIR,
            produto,
            ano
        )

        if not os.path.isdir(path):
            return jsonify([])

        horas = set()

        for nome in os.listdir(path):

            if not nome.endswith(".tif"):
                continue

            m = re.search(
                rf"{data}_(\d{{6}})\.tif$",
                nome
            )

            if m:
                hora = m.group(1)

                horas.add(
                    f"{hora[0:2]}:{hora[2:4]}:{hora[4:6]}"
                )

        return jsonify(sorted(horas))

    return jsonify([])

# ---------------------------------------------------
@app.route("/api/colormap/<product>")
def get_colormap(product):

    #with open("/home/jurandir/cipc_rad/config/colormaps.json") as f:
    with open("/config/colormaps.json") as f:
        try:
            data = json.load(f)
        except Exception as e:
            return {"error": str(e)}, 500
        #data = json.load(f)

    # return jsonify(data[product])
    if product not in data:
        return jsonify({
            "erro": f"Colormap não encontrado: {product}"
        }), 404

    return jsonify(data[product])    


# ---------------------------------------------------

@app.route("/api/datas_interval/<produto>/<start>/<end>")
def datas_interval(produto,start,end):

    pasta = os.path.join(DATA_DIR, produto)

    datas=set()

    for root,dirs,files in os.walk(pasta):

        for f in files:

            m=re.search(r"\d{8}",f)

            if m:

                d=m.group()

                if start <= d <= end:
                    datas.add(d)

    datas=sorted(list(datas))

    return jsonify(datas)
# ---------------------------------------------------

# ==========================================================
# API DE VETORES DE VENTO BAM
# Os GeoTIFFs U e V precisam ter a mesma grade espacial.
# ==========================================================

@app.route("/api/bam/wind_vectors/<ano>/<data>/<hora>")
def bam_wind_vectors(ano, data, hora):
    """
    Retorna vetores U/V em GeoJSON.
    bearing_to: azimute para o qual o vento se desloca
                (0=N, 90=L, 180=S, 270=O).
    direction_from: direção meteorológica de onde o vento vem.
    """

    if not re.fullmatch(r"\d{4}", ano):
        return jsonify({"erro": "Ano inválido"}), 400

    if not re.fullmatch(r"\d{8}", data) or not data.startswith(ano):
        return jsonify({"erro": "Data inválida"}), 400

    hora = hora.replace(":", "")
    if not re.fullmatch(r"\d{2}", hora):
        return jsonify({"erro": "Horário inválido"}), 400

    nivel = request.args.get("nivel", "850hPa")
    if nivel not in BAM_LEVELS:
        return jsonify({"erro": f"Nível inválido: {nivel}"}), 400

    try:
        stride = int(request.args.get("stride", 20))
    except (TypeError, ValueError):
        return jsonify({"erro": "stride deve ser um número inteiro"}), 400

    stride = max(1, min(stride, 200))

    timestamp = f"{data}{hora}"

    arquivos_u = get_bam_files("BAM_WIND_U", ano, data, nivel)
    arquivos_v = get_bam_files("BAM_WIND_V", ano, data, nivel)

    arquivo_u = next(
        (p for p in arquivos_u if p.endswith(f"_{timestamp}.tif")),
        None
    )
    arquivo_v = next(
        (p for p in arquivos_v if p.endswith(f"_{timestamp}.tif")),
        None
    )

    if not arquivo_u or not arquivo_v:
        return jsonify({
            "erro": (
                "GeoTIFF U/V não encontrado para "
                f"{timestamp}, nível {nivel}"
            ),
            "arquivo_u": arquivo_u,
            "arquivo_v": arquivo_v
        }), 404

    try:
        with rasterio.open(arquivo_u) as src_u, rasterio.open(arquivo_v) as src_v:

            if (
                src_u.width != src_v.width
                or src_u.height != src_v.height
                or src_u.transform != src_v.transform
                or src_u.crs != src_v.crs
            ):
                return jsonify({
                    "erro": "Os GeoTIFFs U e V não possuem a mesma grade/CRS."
                }), 500

            if src_u.crs is None:
                return jsonify({
                    "erro": "GeoTIFF BAM sem CRS definido."
                }), 500

            arr_u = src_u.read(1, masked=True)
            arr_v = src_v.read(1, masked=True)

            height, width = arr_u.shape

            # Limita a quantidade de setas para manter o mapa responsivo.
            max_points = 2500
            step_limit = int(math.ceil(
                math.sqrt((height * width) / max_points)
            ))
            step = max(stride, step_limit)

            transformer = Transformer.from_crs(
                src_u.crs,
                "EPSG:4326",
                always_xy=True
            )

            features = []

            for row in range(step // 2, height, step):
                for col in range(step // 2, width, step):

                    u = arr_u[row, col]
                    v = arr_v[row, col]

                    if np.ma.is_masked(u) or np.ma.is_masked(v):
                        continue

                    u = float(u)
                    v = float(v)

                    if not math.isfinite(u) or not math.isfinite(v):
                        continue

                    # Ignora pixels sem vento válido e valores nodata residuais.
                    if abs(u) > 150 or abs(v) > 150:
                        continue

                    speed = math.hypot(u, v)

                    if speed < 0.2:
                        continue

                    # Centro do pixel no CRS original.
                    x, y = src_u.xy(row, col)
                    lon, lat = transformer.transform(x, y)

                    if not (
                        math.isfinite(lon)
                        and math.isfinite(lat)
                        and -180 <= lon <= 180
                        and -90 <= lat <= 90
                    ):
                        continue

                    # Azimute para onde o vento sopra.
                    bearing_to = (
                        math.degrees(math.atan2(u, v)) + 360
                    ) % 360

                    # Convenção meteorológica: de onde o vento vem.
                    direction_from = (bearing_to + 180) % 360

                    features.append({
                        "type": "Feature",
                        "geometry": {
                            "type": "Point",
                            "coordinates": [lon, lat]
                        },
                        "properties": {
                            "u": round(u, 3),
                            "v": round(v, 3),
                            "speed": round(speed, 3),
                            "bearing_to": round(bearing_to, 1),
                            "direction_from": round(direction_from, 1)
                        }
                    })

        return jsonify({
            "type": "FeatureCollection",
            "properties": {
                "product": "BAM",
                "date": data,
                "hour": hora,
                "level": nivel,
                "stride": step,
                "vector_count": len(features),
                "units": "m/s"
            },
            "features": features
        })

    except Exception as e:
        app.logger.exception("Erro ao gerar vetores BAM")
        return jsonify({"erro": str(e)}), 500


#----------------------------------------------------
# API - Estações CETESB
# @app.route("/api/cetesb/stations")
# def cetesb_stations():

#     with open(CETESB_JSON) as f:
#         data = json.load(f)

#     return jsonify(data)

@app.route("/api/cetesb/stations")
def cetesb_stations():
    try:
        with open(CETESB_JSON, "r", encoding="utf-8") as f:
            data = json.load(f)

        if isinstance(data, dict):
            # Compatibilidade caso o JSON esteja embrulhado em uma chave.
            data = data.get("stations", data.get("estacoes", []))

        if not isinstance(data, list):
            return jsonify({"erro": "Formato inválido em lista_estacoes.json"}), 500

        return jsonify(data)

    except Exception as e:
        app.logger.exception("Erro ao carregar estações CETESB")
        return jsonify({"erro": str(e)}), 500

#-----------------------------------------------------------
@app.route("/api/compare_series")
def compare_series():

    try:

        codigo = request.args.get("station")

        linha_estacao = STATIONS_DF[
            STATIONS_DF["codigo"].astype(str) == str(codigo)
        ]

        if linha_estacao.empty:

            return jsonify({
                "erro": f"Estação {codigo} não encontrada"
            }), 200

        nome_estacao = linha_estacao.iloc[0]["nome"]

        lat_station = float(
            linha_estacao.iloc[0]["latitude"]
        )

        lon_station = float(
            linha_estacao.iloc[0]["longitude"]
        )

        print(f"Estação encontrada: {codigo}")
        print(f"Nome={nome_estacao}")
        print(f"Lat={lat_station} Lon={lon_station}")

        cetesb_gases = request.args.getlist(
            "cetesb"
        )

        sat_gases = request.args.getlist(
            "sat"
        )

        goes = request.args.getlist("goes")

        s3b = request.args.getlist("s3b")

        ### repetido
        # cetesb_gases = request.args.getlist("cetesb")
        # sat_gases = request.args.getlist("sat")

        start = request.args.get("start")
        end = request.args.get("end")

        print("codigo=", codigo)
        print("cetesb=", cetesb_gases)
        print("sat=", sat_gases)
        print("GOES:", goes)
        print("Sentinel-3B:", s3b)

        data_inicio = pd.to_datetime(start)
        data_fim = pd.to_datetime(end)

        try:

            df = load_cetesb_data(
                input_dir=CETESB_CSV,
                estacoes=[codigo],
                poluentes=cetesb_gases,
                data_inicio=data_inicio,
                data_fim=data_fim
            )

        except Exception as e:

            return jsonify({
                "erro": str(e)
            }), 200

        if df is None or len(df) == 0:

            return jsonify({
                "erro": "Nenhum dado encontrado."
            }), 200

        print(df.columns.tolist())
        print(df.head())

        # -----------------------------
        # Normaliza datas
        # -----------------------------
        df["datetime"] = pd.to_datetime(df["datetime"])

        # -----------------------------
        # Descobre coluna de valor
        # -----------------------------
        valor_col = None

        for c in [
            "Valor Diário",
            "valor_diario",
            "value",
            "valor"
        ]:
            if c in df.columns:
                valor_col = c
                break

        if valor_col is None:

            return jsonify({
                "erro":
                f"Coluna de valor não encontrada. Colunas={df.columns.tolist()}"
            }), 200

        # -----------------------------
        # Datas do gráfico
        # -----------------------------
        dates = sorted(
            df["datetime"]
            .dt.strftime("%Y-%m-%d")
            .unique()
            .tolist()
        )

        series = []

        # -----------------------------
        # CETESB
        # -----------------------------
        for pol in cetesb_gases:

            df_pol = df[
                df["pollutant"] == pol
            ].copy()

            if len(df_pol) == 0:

                print(
                    f"Sem dados para {pol}"
                )

                continue

            df_pol = df_pol.sort_values(
                "datetime"
            )

            valores = []

            for d in dates:

                linha_data = df_pol[
                    df_pol["datetime"]
                    .dt.strftime("%Y-%m-%d") == d
                ]

                if len(linha_data):

                    valores.append(
                        float(
                            linha_data.iloc[0][valor_col]
                        )
                    )

                else:

                    valores.append(None)

            cfg = CETESB_CONFIG.get(pol, {})

            series.append({

                "name": f"CETESB {pol}",

                "values": valores,

                "color": cfg.get("color", "black"),

                "unit": cfg.get("unit", ""),

                "satellite": False,

                "marker": "circle"
            })

        print(">>> ANTES DO SENTINEL")

        # -----------------------------
        # SATÉLITE SENTINEL-5P
        # -----------------------------

        datas_unicas = pd.to_datetime(
            dates
        )

        for pol in sat_gases:

            if pol not in SAT_CONFIG:

                continue

            cfg = SAT_CONFIG[pol]

            sat_dates, sat_values = (
                get_satellite_series(
                    sat_index=cfg["index"],
                    datas_unicas=datas_unicas,
                    lat_station=lat_station,
                    lon_station=lon_station,
                    delta=0.5,
                    scale=cfg["scale"]
                )
            )

            print("\n======================")
            print("PRODUTO:", pol)
            print("INDEX DIR:", cfg["index"])
            print("DATAS:", sat_dates)
            print("VALORES:", sat_values)

            if sat_values:
                print("MIN:", min(sat_values))
                print("MAX:", max(sat_values))
            print("======================")

            sat_map = {}

            for d, v in zip(
                sat_dates,
                sat_values
            ):

                sat_map[
                    pd.Timestamp(d)
                    .strftime("%Y-%m-%d")
                ] = float(v)

            valores = []

            for d in dates:

                valores.append(
                    sat_map.get(d, None)
                )

            series.append({

                "name": cfg["label"],

                "values": valores,

                "color": cfg["color"],

                "marker": cfg["marker"],

                "unit": cfg.get("unit",""),

                "satellite": True
            })

        print("DATES=", dates)

        print("SERIES=")

        for s in series:
            print(
                s["name"],
                len(s["values"])
            )

        print("================================")
        print("codigo =", codigo)
        print("nome   =", nome_estacao)
        print("================================")        


        print(">>> DEPOIS DO SENTINEL-5P")
        print(">>> ANTES DO SENTINEL-3B")

        # -----------------------------
        # SATÉLITE SENTINEL-3B AOD 550 nm
        # -----------------------------
        for pol in s3b:

            if pol not in S3B_CONFIG:
                continue

            cfg = S3B_CONFIG[pol]

            s3b_dates, s3b_values = get_satellite_series(
                sat_index=cfg["index"],
                datas_unicas=datas_unicas,
                lat_station=lat_station,
                lon_station=lon_station,
                delta=0.5,
                scale=cfg.get("scale", 1.0)
            )

            print("\n======================")
            print("PRODUTO SENTINEL-3B:", pol)
            print("INDEX DIR:", cfg["index"])
            print("DATAS:", s3b_dates)
            print("VALORES:", s3b_values)

            if s3b_values:
                print("MIN:", min(s3b_values))
                print("MAX:", max(s3b_values))
            print("======================")

            s3b_map = {}

            for d, v in zip(s3b_dates, s3b_values):
                s3b_map[pd.Timestamp(d).strftime("%Y-%m-%d")] = float(v)

            valores = []

            for d in dates:
                valores.append(s3b_map.get(d, None))

            series.append({
                "name": cfg["label"],
                "values": valores,
                "color": cfg["color"],
                "marker": cfg["marker"],
                "unit": cfg.get("unit", ""),
                "satellite": True
            })

        print(">>> DEPOIS DO SENTINEL-3B")
        print(">>> ANTES DO GOES")

        inicio_goes = time.perf_counter()

        # -----------------------------
        # SATÉLITE GOES-16 AOD
        # -----------------------------
        for pol in goes:

            if pol not in GOES_CONFIG:

                continue

            cfg = GOES_CONFIG[pol]

            #goes_dates, goes_values = get_satellite_series(
            goes_dates, goes_values = get_goes_series_hourly(

                goes_index=cfg["index"],

                datas_unicas=datas_unicas,

                lat_station=lat_station,

                lon_station=lon_station,

                delta=0.5,

                scale=cfg.get("scale", 1.0),

                # Filtro para GOES (vários arquivos horários. 
                # Usa 1 arquivo por hora e no intervalo diurno
                # 06:00 às 18:00 LOCAL
                # 09:00 às 21:00 UTC
                #hora_inicio_utc=9,
                #hora_fim_utc=21

            )

            fim_goes = time.perf_counter()

            print(
                f">>> TEMPO GOES: {fim_goes - inicio_goes:.3f} segundos"
            )            

            print("\n======================")
            print("PRODUTO GOES:", pol)
            print("INDEX DIR:", cfg["index"])
            print("DATAS:", goes_dates)
            print("VALORES:", goes_values)

            if goes_values:

                print("MIN:", min(goes_values))
                print("MAX:", max(goes_values))

            print("======================")

            goes_map = {}

            for d, v in zip(goes_dates, goes_values):

                goes_map[
                    pd.Timestamp(d).strftime("%Y-%m-%d")
                ] = float(v)

            valores = []

            for d in dates:

                valores.append(
                    goes_map.get(d, None)
                )

            series.append({

                "name": cfg["label"],

                "values": valores,

                "color": cfg["color"],

                "marker": cfg["marker"],

                "unit": cfg.get("unit", ""),

                "satellite": True
            })


        return jsonify({
            "station": {
                "codigo": codigo,
                "nome": nome_estacao
            },
            "start": start,
            "end": end,
            "dates": dates,
            "series": series
        })


    except Exception as e:

        import traceback
        traceback.print_exc()

        return jsonify({
            "erro": str(e)
        }), 500


@app.route("/api/test")
def api_test():
    return jsonify({"status": "ok"})

#---------------------------------------------------------
# Verifica as estações que tem arquivos de dados csv
# e comunica com o viewer.js e deixa o marcador na 
# cor cinza. 
# @app.route("/api/cetesb/stations_with_data")
# def stations_with_data():

#     pasta = "/data/cetesb/media_diaria_csvs"

#     codigos = set()

#     if os.path.exists(pasta):

#         for f in os.listdir(pasta):

#             if f.endswith(".csv"):

#                 codigo = f.split("_")[0]
#                 codigos.add(codigo)

#     return jsonify(sorted(list(codigos)))


@app.route("/api/cetesb/stations_with_data")
def stations_with_data():
    pasta = CETESB_CSV
    codigos = set()

    if os.path.isdir(pasta):
        for nome in os.listdir(pasta):
            if nome.lower().endswith(".csv"):
                codigo = nome.split("_", 1)[0].strip()
                if codigo:
                    codigos.add(codigo)

    return jsonify(sorted(codigos))




# Caminho dos dados
STATIONS_DF, STATIONS_DICT = load_stations(
    CETESB_JSON
)



SAT_INDEX = {
    "O3": build_satellite_index(
        "/data/geotiff/ozone_total_vertical_column"
    ),
    "CO": build_satellite_index(
        "/data/geotiff/carbonmonoxide_total_column"
    ),
    "AI": build_satellite_index(
        "/data/geotiff/aerosol_index_354_388"
    ),
    "NO2": build_satellite_index(
        "/data/geotiff/nitrogendioxide_tropospheric_column"
    ),
    "SO2": build_satellite_index(
        "/data/geotiff/sulfurdioxide_total_vertical_column"
    ),
    "CH4": build_satellite_index(
        "/data/geotiff/methane_mixing_ratio"
    )
}

SAT_CONFIG = create_sat_config(
    SAT_INDEX
)


CETESB_CONFIG = {

    "O3": {
        "color": "blue",
        "unit": "µg/m³"
    },

    "MP25": {
        "color": "brown",
        "unit": "µg/m³"
    },

    "MP10": {
        "color": "purple",
        "unit": "µg/m³"
    },

    "NO2": {
        "color": "orange",
        "unit": "µg/m³"
    },

    "SO2": {
        "color": "green",
        "unit": "µg/m³"
    },

    "CO": {
        "color": "red",
        "unit": "ppm"
    }
}

# ---------------------------------------------------
# Sentinel-3B - AOD 550 nm
# ---------------------------------------------------
S3B_INDEX = {

    "AOD": build_satellite_index(
        "/data/geotiff/AOD_550_Merged_OceanLand"
    )

}

S3B_CONFIG = {

    "AOD": {
        "index": S3B_INDEX["AOD"],
        "label": "Sentinel-3B AOD 550 nm",
        "color": "#008B8B",
        "marker": "circle",
        "unit": "AOD",
        "scale": 100
    }
}

print("\n======================")
print("SENTINEL-3B INDEX")
print("Dias encontrados:", len(S3B_INDEX["AOD"]))
for k, v in list(S3B_INDEX["AOD"].items())[:5]:
    print(k, "->", len(v), "arquivo(s)")
print("======================")


GOES_INDEX = {

    "AOD": build_satellite_index(
        "/data/geotiff/goes_aod",
        include_time=True
    )

}

print("\n======================")
print("GOES INDEX")
print("Dias encontrados:", len(GOES_INDEX["AOD"]))

for k, v in list(GOES_INDEX["AOD"].items())[:5]:
    print(k, "->",len(v),
            "arquivos"
    )
print("======================")


GOES_CONFIG = {

    "AOD": {

        "index": GOES_INDEX["AOD"],

        "label": "GOES-16 AOD",

        "color": "#8B4513",

        "marker": "triangle",

        "unit": "AOD",

        "scale": 100
    }
}

print(GOES_INDEX["AOD"])


if __name__ == "__main__":
    #app.run(debug=True)
    app.run(host="0.0.0.0", port=5000, debug=True)




# from flask import Flask, render_template, jsonify, send_file
# import os
# import re
# import json 

# import math
# import numpy as np
# import rasterio
# from pyproj import Transformer

# from flask import request
# import pandas as pd

# import sys
# import time

# sys.path.append("/backend/src/processing")

# from cetesb.csv_reader import load_cetesb_data
# from cetesb.stations import load_stations

# from satellite.indexer import build_satellite_index

# from satellite.timeseries import get_satellite_series
# from satellite.timeseries import get_goes_series_hourly

# from satellite.raster_reader import get_satellite_mean

# from cetesb_compare import compare_station

# from config import create_sat_config

# app = Flask(__name__)

# #DATA_DIR = "/home/jurandir/cipc_output/geotiff"

# # Retirar o comentário para DOCKER
# DATA_DIR = "/data/geotiff"

# # (mapeado) CETESB_JSON = "/home/jurandir/cipc_data/cetesb/lista_estacoes.json"
# CETESB_JSON = "/data/cetesb/lista_estacoes.json"

# # Dados CSV CETESB
# CETESB_CSV = "/data/cetesb/media_diaria_csvs"

# # ==========================================================
# # PRODUTOS DE VENTO BAM
# # ==========================================================

# # BAM_WIND_DIR = os.path.join(
# #     DATA_DIR,
# #     "BAM",
# #     "WIND"
# # )

# BAM_PRODUCTS = {
#     "BAM_WIND_SPEED": "SPEED",
#     "BAM_WIND_DIRECTION": "DIRECTION",
#     "BAM_WIND_U": "U",
#     "BAM_WIND_V": "V"
# }

# BAM_LEVELS = {
#     "surface": ["SURFACE"],
#     "1000hPa": ["1000hPa"],
#     "850hPa": ["850hPa"],
#     "500hPa": ["500hPa"],
#     "200hPa": ["200hPa"]
# }

# #--------------------
# def get_bam_folder(produto, ano, data=None):

#     if produto not in BAM_PRODUCTS:
#         return None

#     if not re.fullmatch(r"\d{4}", ano):
#         return None

#     if data is not None and not re.fullmatch(r"\d{8}", data):
#         return None

#     # Nova estrutura:
#     # /data/geotiff/BAM_WIND_SPEED/2026/20261104/

#     pasta = os.path.join(DATA_DIR, produto, ano)

#     if data:
#         pasta = os.path.join(pasta, data)

#     return pasta

# #--------------------
# def get_bam_files(produto, ano, data=None, nivel=None):

#     if produto not in BAM_PRODUCTS:
#         return []

#     pasta = get_bam_folder(produto, ano, data)

#     if not pasta or not os.path.isdir(pasta):
#         return []

#     variavel = BAM_PRODUCTS[produto]

#     arquivos = []

#     tokens_nivel = None

#     if nivel is not None:

#         tokens_nivel = BAM_LEVELS.get(nivel)

#         if tokens_nivel is None:
#             return []

#     for nome in os.listdir(pasta):

#         if not nome.endswith(".tif"):
#             continue

#         if not nome.startswith(f"BAM_WIND_{variavel}_"):
#             continue

#         if tokens_nivel:

#             corresponde = any(
#                 f"_{token}_" in nome
#                 for token in tokens_nivel
#             )

#             if not corresponde:
#                 continue

#         if data and not re.search(
#             rf"_{data}\d{{2}}\.tif$",
#             nome
#         ):
#             continue

#         arquivos.append(
#             os.path.join(pasta, nome)
#         )

#     return sorted(arquivos)



# # ---------------------------------------------------
# @app.route("/")
# def index():
#     return render_template("index.html")


# @app.route("/api/produtos")
# def produtos():

#     if not os.path.isdir(DATA_DIR):
#         return jsonify([])

#     resultado = [
#         d for d in os.listdir(DATA_DIR)
#         if os.path.isdir(os.path.join(DATA_DIR, d))
#     ]

#     return jsonify(sorted(set(resultado)))



# # ---------------------------------------------------

# @app.route("/api/anos/<produto>")
# def anos(produto):

#     if produto in BAM_PRODUCTS:

#         pasta = os.path.join(DATA_DIR, produto)

#         if not os.path.isdir(pasta):
#             return jsonify([])

#         resultado = [
#             d for d in os.listdir(pasta)
#             if re.fullmatch(r"\d{4}", d)
#             and os.path.isdir(os.path.join(pasta, d))
#         ]

#         return jsonify(sorted(resultado))

#     # Produtos convencionais
#     path = os.path.join(DATA_DIR, produto)

#     if not os.path.isdir(path):
#         return jsonify([])

#     resultado = [
#         d for d in os.listdir(path)
#         if re.fullmatch(r"\d{4}", d)
#         and os.path.isdir(os.path.join(path, d))
#     ]

#     return jsonify(sorted(resultado))



# # ---------------------------------------------------

# @app.route("/api/datas/<produto>/<ano>")
# def datas(produto, ano):

#     if produto in BAM_PRODUCTS:

#         pasta = get_bam_folder(produto, ano)

#         if not pasta or not os.path.isdir(pasta):
#             return jsonify([])

#         resultado = []

#         for d in os.listdir(pasta):

#             if not re.fullmatch(r"\d{8}", d):
#                 continue

#             subpasta = os.path.join(pasta, d)

#             if not os.path.isdir(subpasta):
#                 continue

#             arquivos = get_bam_files(
#                 produto,
#                 ano,
#                 d
#             )

#             if arquivos:
#                 resultado.append(d)

#         return jsonify(sorted(set(resultado)))

#     # Produtos convencionais
#     path = os.path.join(DATA_DIR, produto, ano)

#     if not os.path.isdir(path):
#         return jsonify([])

#     resultado = set()

#     for f in os.listdir(path):

#         if f.endswith(".tif"):

#             m = re.search(r"(\d{8})", f)

#             if m:
#                 resultado.add(m.group(1))

#     return jsonify(sorted(resultado))


# # ---------------------------------------------------

# @app.route("/geotiff/<produto>/<ano>/<data>")
# @app.route("/geotiff/<produto>/<ano>/<data>/<hora>")
# def get_geotiff(produto, ano, data, hora=None):

#     # =====================================================
#     # BAM WIND
#     # =====================================================

#     if produto in BAM_PRODUCTS:

#         nivel = request.args.get("nivel", "surface")

#         if not re.fullmatch(r"\d{4}", ano):
#             return {"erro": "Ano inválido"}, 400

#         if not re.fullmatch(r"\d{8}", data):
#             return {"erro": "Data inválida"}, 400

#         if not hora:
#             return {"erro": "Horário não informado"}, 400

#         hora_limpa = hora.replace(":", "")

#         if not re.fullmatch(r"\d{2}", hora_limpa):
#             return {"erro": "Horário inválido"}, 400

#         arquivos = get_bam_files(
#             produto,
#             ano,
#             data,
#             nivel
#         )

#         timestamp = data + hora_limpa

#         arquivo = next(
#             (
#                 f for f in arquivos
#                 if f.endswith(f"_{timestamp}.tif")
#             ),
#             None
#         )

#         if arquivo is None:
#             return {
#                 "erro": (
#                     f"GeoTIFF BAM não encontrado: "
#                     f"{produto}, {nivel}, {timestamp}"
#                 )
#             }, 404

#         return send_file(
#             arquivo,
#             mimetype="image/tiff"
#         )

#     # =====================================================
#     # PRODUTOS CONVENCIONAIS
#     # =====================================================

#     path = os.path.join(
#         DATA_DIR,
#         produto,
#         ano
#     )

#     if not os.path.isdir(path):
#         return {
#             "erro": f"Diretório não encontrado: {path}"
#         }, 404


#     # =====================================================
#     # GOES-AOD
#     # =====================================================

#     if produto == "goes_aod" and hora:

#         # hora recebida:
#         # 14:30:20
#         #
#         # arquivo:
#         # aod_goes16_20240816_143020.tif

#         hora_arquivo = hora.replace(":", "")

#         nome_arquivo = (
#             f"aod_goes16_{data}_{hora_arquivo}.tif"
#         )

#         arquivo = os.path.join(
#             path,
#             nome_arquivo
#         )

#         if os.path.exists(arquivo):

#             return send_file(arquivo)

#         return {
#             "erro": f"Arquivo não encontrado: {nome_arquivo}"
#         }, 404

#     # =====================================================
#     # Produtos diários
#     # Sentinel-5P etc.
#     # =====================================================

#     for f in os.listdir(path):

#         if (
#             data in f
#             and f.endswith(".tif")
#         ):

#             return send_file(
#                 os.path.join(path, f)
#             )

#     return {
#         "erro": "arquivo não encontrado"
#     }, 404


# # ---------------------------------------------------

# # @app.route("/api/horas/<produto>/<ano>/<data>")
# # def get_horas(produto, ano, data):

# #     if produto in BAM_PRODUCTS:

# #         nivel = request.args.get("nivel", "surface")

# #         arquivos = get_bam_files(
# #             produto,
# #             ano,
# #             data,
# #             nivel
# #         )

# #         horas = set()

# #         for arquivo in arquivos:

# #             nome = os.path.basename(arquivo)

# #             m = re.search(
# #                 rf"_{data}(\d{{2}})\.tif$",
# #                 nome
# #             )

# #             if m:
# #                 horas.add(m.group(1))

# #         return jsonify(sorted(horas))

# #     # MANTER A IMPLEMENTAÇÃO ORIGINAL DO GOES ABAIXO

# @app.route("/api/horas/<produto>/<ano>/<data>")
# def get_horas(produto, ano, data):

#     # =====================================================
#     # BAM WIND
#     # =====================================================

#     if produto in BAM_PRODUCTS:

#         nivel = request.args.get("nivel", "surface")

#         arquivos = get_bam_files(
#             produto,
#             ano,
#             data,
#             nivel
#         )

#         horas = set()

#         for arquivo in arquivos:

#             nome = os.path.basename(arquivo)

#             m = re.search(
#                 rf"_{data}(\d{{2}})\.tif$",
#                 nome
#             )

#             if m:
#                 horas.add(m.group(1))

#         return jsonify(sorted(horas))

#     # =====================================================
#     # GOES-AOD
#     # =====================================================

#     if produto == "goes_aod":

#         path = os.path.join(
#             DATA_DIR,
#             produto,
#             ano
#         )

#         if not os.path.isdir(path):
#             return jsonify([])

#         horas = set()

#         for nome in os.listdir(path):

#             if not nome.endswith(".tif"):
#                 continue

#             m = re.search(
#                 rf"{data}_(\d{{6}})\.tif$",
#                 nome
#             )

#             if m:
#                 hora = m.group(1)

#                 horas.add(
#                     f"{hora[0:2]}:{hora[2:4]}:{hora[4:6]}"
#                 )

#         return jsonify(sorted(horas))

#     return jsonify([])

# # ---------------------------------------------------
# @app.route("/api/colormap/<product>")
# def get_colormap(product):

#     #with open("/home/jurandir/cipc_rad/config/colormaps.json") as f:
#     with open("/config/colormaps.json") as f:
#         try:
#             data = json.load(f)
#         except Exception as e:
#             return {"error": str(e)}, 500
#         #data = json.load(f)

#     # return jsonify(data[product])
#     if product not in data:
#         return jsonify({
#             "erro": f"Colormap não encontrado: {product}"
#         }), 404

#     return jsonify(data[product])    


# # ---------------------------------------------------

# @app.route("/api/datas_interval/<produto>/<start>/<end>")
# def datas_interval(produto,start,end):

#     pasta = os.path.join(DATA_DIR, produto)

#     datas=set()

#     for root,dirs,files in os.walk(pasta):

#         for f in files:

#             m=re.search(r"\d{8}",f)

#             if m:

#                 d=m.group()

#                 if start <= d <= end:
#                     datas.add(d)

#     datas=sorted(list(datas))

#     return jsonify(datas)
# # ---------------------------------------------------

# # ==========================================================
# # API DE VETORES DE VENTO BAM
# # Os GeoTIFFs U e V precisam ter a mesma grade espacial.
# # ==========================================================

# @app.route("/api/bam/wind_vectors/<ano>/<data>/<hora>")
# def bam_wind_vectors(ano, data, hora):
#     """
#     Retorna vetores U/V em GeoJSON.
#     bearing_to: azimute para o qual o vento se desloca
#                 (0=N, 90=L, 180=S, 270=O).
#     direction_from: direção meteorológica de onde o vento vem.
#     """

#     if not re.fullmatch(r"\d{4}", ano):
#         return jsonify({"erro": "Ano inválido"}), 400

#     if not re.fullmatch(r"\d{8}", data) or not data.startswith(ano):
#         return jsonify({"erro": "Data inválida"}), 400

#     hora = hora.replace(":", "")
#     if not re.fullmatch(r"\d{2}", hora):
#         return jsonify({"erro": "Horário inválido"}), 400

#     nivel = request.args.get("nivel", "850hPa")
#     if nivel not in BAM_LEVELS:
#         return jsonify({"erro": f"Nível inválido: {nivel}"}), 400

#     try:
#         stride = int(request.args.get("stride", 20))
#     except (TypeError, ValueError):
#         return jsonify({"erro": "stride deve ser um número inteiro"}), 400

#     stride = max(1, min(stride, 200))

#     timestamp = f"{data}{hora}"

#     arquivos_u = get_bam_files("BAM_WIND_U", ano, data, nivel)
#     arquivos_v = get_bam_files("BAM_WIND_V", ano, data, nivel)

#     arquivo_u = next(
#         (p for p in arquivos_u if p.endswith(f"_{timestamp}.tif")),
#         None
#     )
#     arquivo_v = next(
#         (p for p in arquivos_v if p.endswith(f"_{timestamp}.tif")),
#         None
#     )

#     if not arquivo_u or not arquivo_v:
#         return jsonify({
#             "erro": (
#                 "GeoTIFF U/V não encontrado para "
#                 f"{timestamp}, nível {nivel}"
#             ),
#             "arquivo_u": arquivo_u,
#             "arquivo_v": arquivo_v
#         }), 404

#     try:
#         with rasterio.open(arquivo_u) as src_u, rasterio.open(arquivo_v) as src_v:

#             if (
#                 src_u.width != src_v.width
#                 or src_u.height != src_v.height
#                 or src_u.transform != src_v.transform
#                 or src_u.crs != src_v.crs
#             ):
#                 return jsonify({
#                     "erro": "Os GeoTIFFs U e V não possuem a mesma grade/CRS."
#                 }), 500

#             if src_u.crs is None:
#                 return jsonify({
#                     "erro": "GeoTIFF BAM sem CRS definido."
#                 }), 500

#             arr_u = src_u.read(1, masked=True)
#             arr_v = src_v.read(1, masked=True)

#             height, width = arr_u.shape

#             # Limita a quantidade de setas para manter o mapa responsivo.
#             max_points = 2500
#             step_limit = int(math.ceil(
#                 math.sqrt((height * width) / max_points)
#             ))
#             step = max(stride, step_limit)

#             transformer = Transformer.from_crs(
#                 src_u.crs,
#                 "EPSG:4326",
#                 always_xy=True
#             )

#             features = []

#             for row in range(step // 2, height, step):
#                 for col in range(step // 2, width, step):

#                     u = arr_u[row, col]
#                     v = arr_v[row, col]

#                     if np.ma.is_masked(u) or np.ma.is_masked(v):
#                         continue

#                     u = float(u)
#                     v = float(v)

#                     if not math.isfinite(u) or not math.isfinite(v):
#                         continue

#                     # Ignora pixels sem vento válido e valores nodata residuais.
#                     if abs(u) > 150 or abs(v) > 150:
#                         continue

#                     speed = math.hypot(u, v)

#                     if speed < 0.2:
#                         continue

#                     # Centro do pixel no CRS original.
#                     x, y = src_u.xy(row, col)
#                     lon, lat = transformer.transform(x, y)

#                     if not (
#                         math.isfinite(lon)
#                         and math.isfinite(lat)
#                         and -180 <= lon <= 180
#                         and -90 <= lat <= 90
#                     ):
#                         continue

#                     # Azimute para onde o vento sopra.
#                     bearing_to = (
#                         math.degrees(math.atan2(u, v)) + 360
#                     ) % 360

#                     # Convenção meteorológica: de onde o vento vem.
#                     direction_from = (bearing_to + 180) % 360

#                     features.append({
#                         "type": "Feature",
#                         "geometry": {
#                             "type": "Point",
#                             "coordinates": [lon, lat]
#                         },
#                         "properties": {
#                             "u": round(u, 3),
#                             "v": round(v, 3),
#                             "speed": round(speed, 3),
#                             "bearing_to": round(bearing_to, 1),
#                             "direction_from": round(direction_from, 1)
#                         }
#                     })

#         return jsonify({
#             "type": "FeatureCollection",
#             "properties": {
#                 "product": "BAM",
#                 "date": data,
#                 "hour": hora,
#                 "level": nivel,
#                 "stride": step,
#                 "vector_count": len(features),
#                 "units": "m/s"
#             },
#             "features": features
#         })

#     except Exception as e:
#         app.logger.exception("Erro ao gerar vetores BAM")
#         return jsonify({"erro": str(e)}), 500


# #----------------------------------------------------
# # API - Estações CETESB
# # @app.route("/api/cetesb/stations")
# # def cetesb_stations():

# #     with open(CETESB_JSON) as f:
# #         data = json.load(f)

# #     return jsonify(data)

# @app.route("/api/cetesb/stations")
# def cetesb_stations():
#     try:
#         with open(CETESB_JSON, "r", encoding="utf-8") as f:
#             data = json.load(f)

#         if isinstance(data, dict):
#             # Compatibilidade caso o JSON esteja embrulhado em uma chave.
#             data = data.get("stations", data.get("estacoes", []))

#         if not isinstance(data, list):
#             return jsonify({"erro": "Formato inválido em lista_estacoes.json"}), 500

#         return jsonify(data)

#     except Exception as e:
#         app.logger.exception("Erro ao carregar estações CETESB")
#         return jsonify({"erro": str(e)}), 500

# #-----------------------------------------------------------
# @app.route("/api/compare_series")
# def compare_series():

#     try:

#         codigo = request.args.get("station")

#         linha_estacao = STATIONS_DF[
#             STATIONS_DF["codigo"].astype(str) == str(codigo)
#         ]

#         if linha_estacao.empty:

#             return jsonify({
#                 "erro": f"Estação {codigo} não encontrada"
#             }), 200

#         nome_estacao = linha_estacao.iloc[0]["nome"]

#         lat_station = float(
#             linha_estacao.iloc[0]["latitude"]
#         )

#         lon_station = float(
#             linha_estacao.iloc[0]["longitude"]
#         )

#         print(f"Estação encontrada: {codigo}")
#         print(f"Nome={nome_estacao}")
#         print(f"Lat={lat_station} Lon={lon_station}")

#         cetesb_gases = request.args.getlist(
#             "cetesb"
#         )

#         sat_gases = request.args.getlist(
#             "sat"
#         )

#         goes = request.args.getlist("goes")

#         s3b = request.args.getlist("s3b")

#         ### repetido
#         # cetesb_gases = request.args.getlist("cetesb")
#         # sat_gases = request.args.getlist("sat")

#         start = request.args.get("start")
#         end = request.args.get("end")

#         print("codigo=", codigo)
#         print("cetesb=", cetesb_gases)
#         print("sat=", sat_gases)
#         print("GOES:", goes)
#         print("Sentinel-3B:", s3b)

#         data_inicio = pd.to_datetime(start)
#         data_fim = pd.to_datetime(end)

#         try:

#             df = load_cetesb_data(
#                 input_dir=CETESB_CSV,
#                 estacoes=[codigo],
#                 poluentes=cetesb_gases,
#                 data_inicio=data_inicio,
#                 data_fim=data_fim
#             )

#         except Exception as e:

#             return jsonify({
#                 "erro": str(e)
#             }), 200

#         if df is None or len(df) == 0:

#             return jsonify({
#                 "erro": "Nenhum dado encontrado."
#             }), 200

#         print(df.columns.tolist())
#         print(df.head())

#         # -----------------------------
#         # Normaliza datas
#         # -----------------------------
#         df["datetime"] = pd.to_datetime(df["datetime"])

#         # -----------------------------
#         # Descobre coluna de valor
#         # -----------------------------
#         valor_col = None

#         for c in [
#             "Valor Diário",
#             "valor_diario",
#             "value",
#             "valor"
#         ]:
#             if c in df.columns:
#                 valor_col = c
#                 break

#         if valor_col is None:

#             return jsonify({
#                 "erro":
#                 f"Coluna de valor não encontrada. Colunas={df.columns.tolist()}"
#             }), 200

#         # -----------------------------
#         # Datas do gráfico
#         # -----------------------------
#         dates = sorted(
#             df["datetime"]
#             .dt.strftime("%Y-%m-%d")
#             .unique()
#             .tolist()
#         )

#         series = []

#         # -----------------------------
#         # CETESB
#         # -----------------------------
#         for pol in cetesb_gases:

#             df_pol = df[
#                 df["pollutant"] == pol
#             ].copy()

#             if len(df_pol) == 0:

#                 print(
#                     f"Sem dados para {pol}"
#                 )

#                 continue

#             df_pol = df_pol.sort_values(
#                 "datetime"
#             )

#             valores = []

#             for d in dates:

#                 linha_data = df_pol[
#                     df_pol["datetime"]
#                     .dt.strftime("%Y-%m-%d") == d
#                 ]

#                 if len(linha_data):

#                     valores.append(
#                         float(
#                             linha_data.iloc[0][valor_col]
#                         )
#                     )

#                 else:

#                     valores.append(None)

#             cfg = CETESB_CONFIG.get(pol, {})

#             series.append({

#                 "name": f"CETESB {pol}",

#                 "values": valores,

#                 "color": cfg.get("color", "black"),

#                 "unit": cfg.get("unit", ""),

#                 "satellite": False,

#                 "marker": "circle"
#             })

#         print(">>> ANTES DO SENTINEL")

#         # -----------------------------
#         # SATÉLITE SENTINEL-5P
#         # -----------------------------

#         datas_unicas = pd.to_datetime(
#             dates
#         )

#         for pol in sat_gases:

#             if pol not in SAT_CONFIG:

#                 continue

#             cfg = SAT_CONFIG[pol]

#             sat_dates, sat_values = (
#                 get_satellite_series(
#                     sat_index=cfg["index"],
#                     datas_unicas=datas_unicas,
#                     lat_station=lat_station,
#                     lon_station=lon_station,
#                     delta=0.5,
#                     scale=cfg["scale"]
#                 )
#             )

#             print("\n======================")
#             print("PRODUTO:", pol)
#             print("INDEX DIR:", cfg["index"])
#             print("DATAS:", sat_dates)
#             print("VALORES:", sat_values)

#             if sat_values:
#                 print("MIN:", min(sat_values))
#                 print("MAX:", max(sat_values))
#             print("======================")

#             sat_map = {}

#             for d, v in zip(
#                 sat_dates,
#                 sat_values
#             ):

#                 sat_map[
#                     pd.Timestamp(d)
#                     .strftime("%Y-%m-%d")
#                 ] = float(v)

#             valores = []

#             for d in dates:

#                 valores.append(
#                     sat_map.get(d, None)
#                 )

#             series.append({

#                 "name": cfg["label"],

#                 "values": valores,

#                 "color": cfg["color"],

#                 "marker": cfg["marker"],

#                 "unit": cfg.get("unit",""),

#                 "satellite": True
#             })

#         print("DATES=", dates)

#         print("SERIES=")

#         for s in series:
#             print(
#                 s["name"],
#                 len(s["values"])
#             )

#         print("================================")
#         print("codigo =", codigo)
#         print("nome   =", nome_estacao)
#         print("================================")        


#         print(">>> DEPOIS DO SENTINEL-5P")
#         print(">>> ANTES DO SENTINEL-3B")

#         # -----------------------------
#         # SATÉLITE SENTINEL-3B AOD 550 nm
#         # -----------------------------
#         for pol in s3b:

#             if pol not in S3B_CONFIG:
#                 continue

#             cfg = S3B_CONFIG[pol]

#             s3b_dates, s3b_values = get_satellite_series(
#                 sat_index=cfg["index"],
#                 datas_unicas=datas_unicas,
#                 lat_station=lat_station,
#                 lon_station=lon_station,
#                 delta=0.5,
#                 scale=cfg.get("scale", 1.0)
#             )

#             print("\n======================")
#             print("PRODUTO SENTINEL-3B:", pol)
#             print("INDEX DIR:", cfg["index"])
#             print("DATAS:", s3b_dates)
#             print("VALORES:", s3b_values)

#             if s3b_values:
#                 print("MIN:", min(s3b_values))
#                 print("MAX:", max(s3b_values))
#             print("======================")

#             s3b_map = {}

#             for d, v in zip(s3b_dates, s3b_values):
#                 s3b_map[pd.Timestamp(d).strftime("%Y-%m-%d")] = float(v)

#             valores = []

#             for d in dates:
#                 valores.append(s3b_map.get(d, None))

#             series.append({
#                 "name": cfg["label"],
#                 "values": valores,
#                 "color": cfg["color"],
#                 "marker": cfg["marker"],
#                 "unit": cfg.get("unit", ""),
#                 "satellite": True
#             })

#         print(">>> DEPOIS DO SENTINEL-3B")
#         print(">>> ANTES DO GOES")

#         inicio_goes = time.perf_counter()

#         # -----------------------------
#         # SATÉLITE GOES-16 AOD
#         # -----------------------------
#         for pol in goes:

#             if pol not in GOES_CONFIG:

#                 continue

#             cfg = GOES_CONFIG[pol]

#             #goes_dates, goes_values = get_satellite_series(
#             goes_dates, goes_values = get_goes_series_hourly(

#                 goes_index=cfg["index"],

#                 datas_unicas=datas_unicas,

#                 lat_station=lat_station,

#                 lon_station=lon_station,

#                 delta=0.5,

#                 scale=cfg.get("scale", 1.0),

#                 # Filtro para GOES (vários arquivos horários. 
#                 # Usa 1 arquivo por hora e no intervalo diurno
#                 # 06:00 às 18:00 LOCAL
#                 # 09:00 às 21:00 UTC
#                 #hora_inicio_utc=9,
#                 #hora_fim_utc=21

#             )

#             fim_goes = time.perf_counter()

#             print(
#                 f">>> TEMPO GOES: {fim_goes - inicio_goes:.3f} segundos"
#             )            

#             print("\n======================")
#             print("PRODUTO GOES:", pol)
#             print("INDEX DIR:", cfg["index"])
#             print("DATAS:", goes_dates)
#             print("VALORES:", goes_values)

#             if goes_values:

#                 print("MIN:", min(goes_values))
#                 print("MAX:", max(goes_values))

#             print("======================")

#             goes_map = {}

#             for d, v in zip(goes_dates, goes_values):

#                 goes_map[
#                     pd.Timestamp(d).strftime("%Y-%m-%d")
#                 ] = float(v)

#             valores = []

#             for d in dates:

#                 valores.append(
#                     goes_map.get(d, None)
#                 )

#             series.append({

#                 "name": cfg["label"],

#                 "values": valores,

#                 "color": cfg["color"],

#                 "marker": cfg["marker"],

#                 "unit": cfg.get("unit", ""),

#                 "satellite": True
#             })


#         return jsonify({
#             "station": {
#                 "codigo": codigo,
#                 "nome": nome_estacao
#             },
#             "start": start,
#             "end": end,
#             "dates": dates,
#             "series": series
#         })


#     except Exception as e:

#         import traceback
#         traceback.print_exc()

#         return jsonify({
#             "erro": str(e)
#         }), 500


# @app.route("/api/test")
# def api_test():
#     return jsonify({"status": "ok"})

# #---------------------------------------------------------
# # Verifica as estações que tem arquivos de dados csv
# # e comunica com o viewer.js e deixa o marcador na 
# # cor cinza. 
# # @app.route("/api/cetesb/stations_with_data")
# # def stations_with_data():

# #     pasta = "/data/cetesb/media_diaria_csvs"

# #     codigos = set()

# #     if os.path.exists(pasta):

# #         for f in os.listdir(pasta):

# #             if f.endswith(".csv"):

# #                 codigo = f.split("_")[0]
# #                 codigos.add(codigo)

# #     return jsonify(sorted(list(codigos)))


# @app.route("/api/cetesb/stations_with_data")
# def stations_with_data():
#     pasta = CETESB_CSV
#     codigos = set()

#     if os.path.isdir(pasta):
#         for nome in os.listdir(pasta):
#             if nome.lower().endswith(".csv"):
#                 codigo = nome.split("_", 1)[0].strip()
#                 if codigo:
#                     codigos.add(codigo)

#     return jsonify(sorted(codigos))




# # Caminho dos dados
# STATIONS_DF, STATIONS_DICT = load_stations(
#     CETESB_JSON
# )



# SAT_INDEX = {
#     "O3": build_satellite_index(
#         "/data/geotiff/ozone_total_vertical_column"
#     ),
#     "CO": build_satellite_index(
#         "/data/geotiff/carbonmonoxide_total_column"
#     ),
#     "AI": build_satellite_index(
#         "/data/geotiff/aerosol_index_354_388"
#     ),
#     "NO2": build_satellite_index(
#         "/data/geotiff/nitrogendioxide_tropospheric_column"
#     ),
#     "SO2": build_satellite_index(
#         "/data/geotiff/sulfurdioxide_total_vertical_column"
#     ),
#     "CH4": build_satellite_index(
#         "/data/geotiff/methane_mixing_ratio"
#     )
# }

# SAT_CONFIG = create_sat_config(
#     SAT_INDEX
# )


# CETESB_CONFIG = {

#     "O3": {
#         "color": "blue",
#         "unit": "µg/m³"
#     },

#     "MP25": {
#         "color": "brown",
#         "unit": "µg/m³"
#     },

#     "MP10": {
#         "color": "purple",
#         "unit": "µg/m³"
#     },

#     "NO2": {
#         "color": "orange",
#         "unit": "µg/m³"
#     },

#     "SO2": {
#         "color": "green",
#         "unit": "µg/m³"
#     },

#     "CO": {
#         "color": "red",
#         "unit": "ppm"
#     }
# }

# # ---------------------------------------------------
# # Sentinel-3B - AOD 550 nm
# # ---------------------------------------------------
# S3B_INDEX = {

#     "AOD": build_satellite_index(
#         "/data/geotiff/AOD_550_Merged_OceanLand"
#     )

# }

# S3B_CONFIG = {

#     "AOD": {
#         "index": S3B_INDEX["AOD"],
#         "label": "Sentinel-3B AOD 550 nm",
#         "color": "#008B8B",
#         "marker": "circle",
#         "unit": "AOD",
#         "scale": 100
#     }
# }

# print("\n======================")
# print("SENTINEL-3B INDEX")
# print("Dias encontrados:", len(S3B_INDEX["AOD"]))
# for k, v in list(S3B_INDEX["AOD"].items())[:5]:
#     print(k, "->", len(v), "arquivo(s)")
# print("======================")


# GOES_INDEX = {

#     "AOD": build_satellite_index(
#         "/data/geotiff/goes_aod",
#         include_time=True
#     )

# }

# print("\n======================")
# print("GOES INDEX")
# print("Dias encontrados:", len(GOES_INDEX["AOD"]))

# for k, v in list(GOES_INDEX["AOD"].items())[:5]:
#     print(k, "->",len(v),
#             "arquivos"
#     )
# print("======================")


# GOES_CONFIG = {

#     "AOD": {

#         "index": GOES_INDEX["AOD"],

#         "label": "GOES-16 AOD",

#         "color": "#8B4513",

#         "marker": "triangle",

#         "unit": "AOD",

#         "scale": 100
#     }
# }

# print(GOES_INDEX["AOD"])


# if __name__ == "__main__":
#     #app.run(debug=True)
#     app.run(host="0.0.0.0", port=5000, debug=True)