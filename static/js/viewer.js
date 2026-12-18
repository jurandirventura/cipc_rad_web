// Atualizado em 16/dez/2026 - Inclui vento e FRP
var map = L.map("map",{
    center:[-15,-55],
    zoom:4,
    worldCopyJump:false,
    maxBounds:[[-85,-180],[85,180]],
    maxBoundsViscosity:1.0
});

// Painel exclusivo para as imagens GeoTIFF
//
// BASEMAPS
//

const osm = L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        noWrap:true,
        attribution:"© OpenStreetMap"
    }
);

const googleSat = L.tileLayer(
    "https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}",
    {
        noWrap:true,
        attribution:"Google"
    }
);

const esri = L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    {
        attribution:"Esri"
    }
);

// // CARTO needs Key access.
// const cartoDark = L.tileLayer(
//     "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
//     {
//         attribution:"Carto"
//     }
// );

// const cartoLight = L.tileLayer(
//     "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
//     {
//         attribution:"Carto"
//     }
// );

// Stadia Alidade Smooth — mapa claro
const stadiaSmooth = L.tileLayer(
    "https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png",
    {
        maxZoom: 20,
        attribution:
            '&copy; <a href="https://stadiamaps.com/attribution/">Stadia Maps</a> ' +
            '&copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> ' +
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }
);

// Stadia Alidade Smooth Dark — mapa escuro
const stadiaDark = L.tileLayer(
    "https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png",
    {
        maxZoom: 20,
        attribution:
            '&copy; <a href="https://stadiamaps.com/attribution/">Stadia Maps</a> ' +
            '&copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> ' +
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }
);

// Stamen Toner Lite — preto e branco
const tonerLite = L.tileLayer(
    "https://tiles.stadiamaps.com/tiles/stamen_toner_lite/{z}/{x}/{y}{r}.png",
    {
        maxZoom: 20,
        attribution:
            '&copy; <a href="https://stadiamaps.com/attribution/">Stadia Maps</a> ' +
            '&copy; <a href="https://stamen.com/">Stamen Design</a> ' +
            '&copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> ' +
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }
);

// OpenTopoMap — relevo e curvas de nível
const openTopo = L.tileLayer(
    "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    {
        subdomains: ["a", "b", "c"],
        maxZoom: 17,
        attribution:
            'Kartendaten: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, SRTM | ' +
            'Kartendarstellung: &copy; <a href="https://opentopomap.org/">OpenTopoMap</a> (CC-BY-SA)'
    }
);


// mapa inicial
osm.addTo(map);



window.activeChart = null;


var layers=[]

var municipiosLayer = L.layerGroup();

var estadosLayer = L.layerGroup();

var riosLayer = L.layerGroup();

var brasilLayer = L.layerGroup();

var gradeLayer = L.layerGroup();



// timeline
var timelineDates=[]
var timelineLayer=null
var timelineInterval=null

// cache global
var geotiffCache={}

// pixel chart
var pixelChart=null
var clickLat=null
var clickLon=null

// timeline chart
var timelineChart=null

// Colormap cache
var colormapCache = {}

// Ponto clicado no mapa
var clickLat=null
var clickLon=null
var clickMarker = null

// CETESB
var cetesbLayer = L.layerGroup().addTo(map)
var selectedStation = null

// Mapa
const baseMaps = {

    "OpenStreetMap": osm,

    "Google Satélite": googleSat,

    "ESRI World Imagery": esri,

    // "Carto Dark": cartoDark,

    // "Carto Light": cartoLight

    "Stadia Alidade Smooth": stadiaSmooth,

    "Stadia Alidade Smooth Dark": stadiaDark,

    "Stamen Toner Lite": tonerLite,

    "OpenTopoMap — Relevo": openTopo

};

const overlayMaps = {

    "Municípios": municipiosLayer,

    "Estados": estadosLayer,

    "Rios": riosLayer,

    "Estações CETESB": cetesbLayer,

    "Limites Brasil": brasilLayer,

    "Grade Lat/Lon": gradeLayer

};

var layerControl =
    L.control.layers(
        baseMaps,
        overlayMaps,
        {
            collapsed:true
        }
    ).addTo(map);

map.on("baselayerchange", function () {
    // Recoloca as camadas GeoTIFF em primeiro plano
    Object.values(layers).forEach(function (layer) {
        if (layer && map.hasLayer(layer)) {
            if (typeof layer.bringToFront === "function") {
                layer.bringToFront();
            }
        }
    });
});


// CAMADAS DE OPÇÃO DO MAPA: ESTADOS, MUNICÍPIOS ...
// fetch("/static/geojson/municipios.geojson")
fetch("/static/geojson/geojs-100-mun.json")
.then(r => r.json())
.then(g => {

    L.geoJSON(g,{
        style:{
            color:"#666",
            weight:0.5,
            fill:false
        }
    }).addTo(municipiosLayer);

});

// fetch("/static/geojson/estados.geojson")
fetch("/static/geojson/estados.geojson")
.then(r => r.json())
.then(g => {

    L.geoJSON(g,{
        style:{
            color:"#000",
            weight:1,
            fill:false
        }
    }).addTo(estadosLayer);

});

// Rios do arquivo origem ne_10m_rivers_lake_centerlines.geojson
// do site https://www.quickmaptools.com/download-natural-earth/rivers_lake_centerlines
// recortados para América do Sul
// fetch("/static/geojson/rios_samerica.geojson")
fetch("/static/geojson/rios_samerica.geojson")
.then(r => r.json())
.then(g => {

    L.geoJSON(g,{
        style:{
            color:"#0ad7f1",
            weight:2,
            fill:false
        }
    }).addTo(riosLayer);

});


// fetch("/static/geojson/limites_brasil.geojson")
fetch("/static/geojson/geoBoundaries-BRA-ADM2_simplified.geojson")
.then(r => r.json())
.then(g => {

    L.geoJSON(g,{
        style:{
            color:"red",
            weight:2,
            fill:false
        }
    }).addTo(brasilLayer);

});

for(let lat=-60; lat<=15; lat+=5){

    L.polyline(
        [[lat,-90],[lat,-20]],
        {
            color:"#999",
            weight:0.5,
            opacity:0.6
        }
    ).addTo(gradeLayer);

}

for(let lon=-90; lon<=-20; lon+=5){

    L.polyline(
        [[-60,lon],[15,lon]],
        {
            color:"#999",
            weight:0.5,
            opacity:0.6
        }
    ).addTo(gradeLayer);

}




// Váriável global para o gráfico de comparação
let compareChart = null;

// Cores dos produtos no gráfico
const COLORS = {

    "O3":"blue",
    "CO":"red",
    "MP10":"purple",
    "MP25":"brown",
    "NO2":"orange",
    "SO2":"green",

    "AI":"darkviolet",

    "CH4":"olive"
};

const LEGEND_ORDER = [

    "CETESB O3",
    "Sentinel-3AB AOD 550 nm (AOD)",
    "GOES-16 AOD (AOD)",
    "S5P O3",

    "CETESB MP25",
    "CETESB MP10",
    "S5P AI",

    "CETESB NO2",
    "S5P NO2",

    "CETESB SO2",
    "S5P SO2",

    "CETESB CO",
    "S5P CO",

    "S5P CH4"
];


UNIDADES = {

    "O3":"µg/m³",
    "NO2":"µg/m³",
    "SO2":"µg/m³",
    "CO":"ppm",
    "MP10":"µg/m³",
    "MP25":"µg/m³"
}

// Rios 
// Carrega os rios da base Natural Earth
async function loadRios() {
    try {
        const response = await fetch(
            "/static/geojson/rios_samerica.geojson"
        );

        if (!response.ok) {
            throw new Error(
                `Erro HTTP ${response.status} ao carregar os rios`
            );
        }

        const geojson = await response.json();

        // Limpa dados anteriores, caso a função seja chamada novamente
        riosLayer.clearLayers();

        // Cria a camada vetorial
        const riosGeoJSON = L.geoJSON(geojson, {
            style: function (feature) {
                return {
                    color: "#1687d9",
                    weight: 1.4,
                    opacity: 0.9
                };
            }
        });

        // Adiciona as geometrias ao grupo já utilizado pelo controle
        riosLayer.addLayer(riosGeoJSON);

        console.log(
            "Rios carregados com sucesso:",
            geojson.features?.length ?? 0,
            "feições"
        );

    } catch (error) {
        console.error(
            "Erro ao carregar os rios:",
            error
        );
    }
}

// ---------------------
// async function init(){

// let produtos = await (await fetch("/api/produtos")).json()

// let p = document.getElementById("produto")

// produtos.forEach(x=>{
//     let o=document.createElement("option")
//     o.value=x
//     o.text=x
//     p.add(o)
// })

// loadAnos()

// // NOVO
// loadCetesbStations()
// }

async function init() {

    const produtos = await (
        await fetch("/api/produtos")
    ).json();

    const select = document.getElementById("produto");

    const nomes = {
        "BAM_WIND_SPEED": "BAM - Velocidade do vento",
        "BAM_WIND_DIRECTION": "BAM - Direção do vento",
        "BAM_WIND_U": "BAM - Componente U",
        "BAM_WIND_V": "BAM - Componente V"
    };

    produtos.forEach(x => {

        const option = document.createElement("option");

        option.value = x;
        option.text = nomes[x] || x;

        select.add(option);
    });

    atualizarSeletorNivel();

    await loadAnos();

    loadCetesbStations();
}



//----------------------

async function compareSeries() {

    if (!selectedStation) {
        alert("Selecione uma estação CETESB");
        return;
    }

    console.log(
        "selectedStation=",
        selectedStation
    );

    let cetesb = [];

    document
        .querySelectorAll(".cetesbGas:checked")
        .forEach(cb => cetesb.push(cb.value));

    let sat = [];

    document
        .querySelectorAll(".satGas:checked")
        .forEach(cb => sat.push(cb.value));

    let goes = [];

    document
        .querySelectorAll(".goesGas:checked")
        .forEach(cb => goes.push(cb.value));

    let s3b = [];

    document
        .querySelectorAll(".sentinel3Gas:checked")
        .forEach(cb => s3b.push(cb.value));

    console.log("cetesb=", cetesb);
    console.log("sat=", sat);
    console.log("Sentinel-3B=", s3b);
    console.log("goes=", goes);

    const start =
        document.getElementById("startDate").value;

    const end =
        document.getElementById("endDate").value;

    let url =
        `/api/compare_series?station=${encodeURIComponent(selectedStation.codigo)}`;

    cetesb.forEach(g => {
        url += `&cetesb=${encodeURIComponent(g)}`;
    });

    sat.forEach(g => {
        url += `&sat=${encodeURIComponent(g)}`;
    });

    goes.forEach(g => {
        url += `&goes=${encodeURIComponent(g)}`;
    });

    s3b.forEach(g => {
        url += `&s3b=${encodeURIComponent(g)}`;
    });

    url += `&start=${encodeURIComponent(start)}`;
    url += `&end=${encodeURIComponent(end)}`;

    console.log("URL=", url);
    console.log("ANTES DO FETCH");

    console.log("URL DA API =", url);
    console.log("ORIGIN =", window.location.origin);


    // =====================================================
    // FETCH
    // =====================================================

    let resp;

    try {

        resp = await fetch(url, {
            method: "GET",
            cache: "no-store"
        });

    } catch (erro) {

        console.error(
            "ERRO REAL NO FETCH:",
            erro
        );

        alert(
            "Erro de comunicação com a API."
        );

        return;
    }


    console.log("FETCH TERMINOU");
    console.log("STATUS=", resp.status);
    console.log("OK=", resp.ok);


    // =====================================================
    // JSON
    // =====================================================

    let data;

    try {

        data = await resp.json();

    } catch (erro) {

        console.error(
            "ERRO AO CONVERTER JSON:",
            erro
        );

        alert(
            "A API retornou uma resposta inválida."
        );

        return;
    }


    console.log("JSON RECEBIDO:", data);
    console.log("SERIES:", data.series);


    if (!resp.ok) {

        console.error(
            "ERRO HTTP:",
            resp.status,
            data
        );

        alert(
            data.erro ||
            `Erro HTTP ${resp.status}`
        );

        return;
    }


    if (data.erro) {

        alert(data.erro);
        return;
    }


    window.lastCompareData = data;


    // =====================================================
    // DESENHAR GRÁFICO
    // =====================================================

    try {

        console.log(
            "ANTES DE drawCompareChart()"
        );

        drawCompareChart(data);

        console.log(
            "DEPOIS DE drawCompareChart()"
        );

    } catch (erro) {

        console.error(
            "ERRO DENTRO DE drawCompareChart():",
            erro
        );

        console.error(
            "STACK:",
            erro.stack
        );

        alert(
            "A API respondeu corretamente, mas ocorreu um erro ao desenhar o gráfico. Veja o console."
        );

        return;
    }
}

// ----------------------------------------------------

async function loadCetesbStations(){

    let stations = await (
        await fetch("/api/cetesb/stations")
    ).json();

    let stationsWithData = await (
        await fetch("/api/cetesb/stations_with_data")
    ).json();

    stationsWithData = new Set(stationsWithData);

    const grouped = {};

    stations.forEach(st => {

        if(
            st.latitude == null ||
            st.longitude == null ||
            isNaN(st.latitude) ||
            isNaN(st.longitude)
        ){
            console.log("Estação inválida:", st);
            return;
        }

        const key =
            `${st.latitude}_${st.longitude}`;

        if(!grouped[key])
            grouped[key] = [];

        grouped[key].push(st);

    });

    Object.values(grouped).forEach(group => {

        const st0 = group[0];

        const temDados = group.some(
            st => stationsWithData.has(st.codigo)
        );

        let marker = L.circleMarker(
            [st0.latitude, st0.longitude],
            {
                radius: 7,
                color: "black",
                fillColor: temDados ? "yellow" : "gray",
                fillOpacity: 0.9
            }
        );

        marker.addTo(cetesbLayer);

        let popup = group.map(st => {

            const ok =
                stationsWithData.has(st.codigo);

            return `
                <div>
                    <b>${st.nome}</b><br>
                    Código: ${st.codigo}<br>
                    CSV:
                    <span style="
                        color:${ok ? 'green' : 'red'};
                        font-weight:bold;">
                        ${ok ? 'SIM' : 'NÃO'}
                    </span>
                </div>
                <hr>
            `;

        }).join("");

// =========================================================
// TOOLTIP AO PASSAR O MOUSE SOBRE A ESTAÇÃO
// =========================================================

const tooltipHtml =
    group.map(st => {

        return `
            <div>
                <b>${st.nome}</b><br>
                Lat: ${Number(st.latitude).toFixed(6)}<br>
                Lon: ${Number(st.longitude).toFixed(6)}
            </div>
        `;

    }).join("<hr style='margin:4px 0;'>");


        marker.bindTooltip(
            tooltipHtml,
            {
                direction: "top",
                offset: [0, -8],
                sticky: true
            }
        );


        // =========================================================
        // POPUP EXISTENTE — MANTÉM O CLIQUE
        // =========================================================

        marker.bindPopup(popup);


        // =========================================================
        // SELEÇÃO DA ESTAÇÃO
        // =========================================================

        marker.on("click", function(){

            if(group.length === 1){

                selectedStation = group[0];

            } else {

                const comDados =
                    group.find(
                        st => stationsWithData.has(st.codigo)
                    );

                selectedStation =
                    comDados || group[0];
            }

            console.log(
                "Estação selecionada:",
                selectedStation.codigo
            );
        });
    });
}

// ---------------------

// async function loadAnos() {

//     const produto = document.getElementById("produto").value;

//     const selectAno = document.getElementById("ano");

//     selectAno.innerHTML = "";

//     if (!produto) {
//         return;
//     }

//     const anos = await (
//         await fetch(`/api/anos/${produto}`)
//     ).json();

//     anos.forEach(ano => {

//         const option = document.createElement("option");

//         option.value = ano;
//         option.text = ano;

//         selectAno.add(option);

//     });

//     if (anos.length > 0) {

//         await loadDatas();

//     }
// }

async function loadAnos() {

    const produto =
        document.getElementById("produto").value;

    const selectAno =
        document.getElementById("ano");

    selectAno.innerHTML = "";

    document.getElementById("data").innerHTML = "";
    document.getElementById("hora").innerHTML = "";

    document.getElementById("horaContainer").style.display = "none";

    atualizarSeletorNivel();

    if (!produto) return;

    const anos = await (
        await fetch(`/api/anos/${encodeURIComponent(produto)}`)
    ).json();

    anos.forEach(ano => {

        const option = document.createElement("option");

        option.value = ano;
        option.text = ano;

        selectAno.add(option);
    });

    if (anos.length > 0) {
        await loadDatas();
    }
}

// ---------------------

async function loadDatas() {

    const produto =
        document.getElementById("produto").value;

    const ano =
        document.getElementById("ano").value;

    const selectData =
        document.getElementById("data");

    selectData.innerHTML = "";

    document.getElementById("hora").innerHTML = "";
    document.getElementById("horaContainer").style.display = "none";

    if (!produto || !ano) return;

    const datas = await (
        await fetch(
            `/api/datas/${encodeURIComponent(produto)}/${encodeURIComponent(ano)}`
        )
    ).json();

    datas.forEach(data => {

        const option = document.createElement("option");

        option.value = data;
        option.text = formatarData(data);

        selectData.add(option);
    });

    if (datas.length > 0) {
        await loadHoras();
    }
}

// ---------------------

async function loadHoras() {

    const produto =
        document.getElementById("produto").value;

    const ano =
        document.getElementById("ano").value;

    const data =
        document.getElementById("data").value;

    const horaContainer =
        document.getElementById("horaContainer");

    const selectHora =
        document.getElementById("hora");

    selectHora.innerHTML = "";
    horaContainer.style.display = "none";

    if (!produto || !ano || !data) return;

    let url =
        `/api/horas/${encodeURIComponent(produto)}/${ano}/${data}`;

    if (isBamProduct(produto)) {

        const nivel = getNivelSelecionado();

        url += `?nivel=${encodeURIComponent(nivel)}`;
    }

    const horas = await (
        await fetch(url)
    ).json();

    if (horas.length > 0) {

        horaContainer.style.display = "block";

        horas.forEach(hora => {

            const option = document.createElement("option");

            option.value = hora;
            option.text = hora;

            selectHora.add(option);
        });
    }
}


// ---------------------
function isBamProduct(produto) {

    return [
        "BAM_WIND_SPEED",
        "BAM_WIND_DIRECTION",
        "BAM_WIND_U",
        "BAM_WIND_V"
    ].includes(produto);
}

// ---------------------
function atualizarSeletorNivel() {

    const produto =
        document.getElementById("produto").value;

    const container =
        document.getElementById("nivelContainer");

    if (!container) return;

    container.style.display =
        isBamProduct(produto) ? "block" : "none";
}

// ---------------------
function getNivelSelecionado() {

    const select =
        document.getElementById("nivel");

    return select ? select.value : "";
}



// ---------------------
async function loadColormap(product){

if(colormapCache[product]){
return colormapCache[product]
}

const response = await fetch(`/api/colormap/${product}`)
let cmap = await response.json()

colormapCache[product] = cmap

return cmap
}


function selectStation(codigo){

    fetch("/api/cetesb/stations")
    .then(r => r.json())
    .then(stations => {

        const st = stations.find(
            s => s.codigo === codigo
        );

        if(st){

            selectedStation = st;

            console.log(
                "Estação selecionada:",
                st.codigo,
                st.nome
            );

            alert(
                `Selecionada: ${st.codigo} - ${st.nome}`
            );
        }
    });

}


function markerToChartJS(marker)
{
    const map = {

        "*": "star",

        "^": "triangle",

        "D": "rectRot",

        "s": "rect",

        "P": "crossRot",

        "circle": "circle"
    };

    return map[marker] || "circle";
}


//-------------------

function showPanel(id){
    document.getElementById("comparePanel").style.display = "none";
    document.getElementById("timelinePanel").style.display = "none";
    document.getElementById(id).style.display = "block";
}

// function showPanel(panel) {
//     document.getElementById("comparePanel").style.display = panel === "compare" ? "block" : "none";
//     document.getElementById("timelinePanel").style.display = panel === "timeline" ? "block" : "none";
// }

//----------------- 

function createLegend(cmap, nome, layer){

let div = document.createElement("div")
div.className = "legendItem"

const colors = cmap.colors.join(", ")

div.innerHTML = `
<div style="display:flex;justify-content:space-between;align-items:center;">
<b>${nome}</b>
<button class="removeBtn">❌</button>
</div>

<div style="width:100%;height:12px;
background:linear-gradient(to right, ${colors});
border:1px solid black;"></div>

<div style="display:flex;justify-content:space-between;font-size:10px">
<span>${cmap.vmin}</span>
<span>${cmap.vmax}</span>
</div>

<div style="font-size:10px;text-align:right;">
${cmap.unit || ""}
</div>

<div style="margin-top:5px;">
Opacidade:
<input type="range" min="0" max="1" step="0.05" value="1" class="opacitySlider">
</div>
`

// --------------------
// REMOVER CAMADA
// --------------------
div.querySelector(".removeBtn").onclick = function(){

    map.removeLayer(layer)
    layers = layers.filter(l => l !== layer)
    div.remove()
}

// --------------------
// OPACIDADE
// --------------------
div.querySelector(".opacitySlider").oninput = function(e){

    let value = parseFloat(e.target.value)

    // mostra valor ao passar o mouse
    e.target.title = value

    // aplica opacidade
    if(layer.setOpacity){
        layer.setOpacity(value)
    }

    if(layer.setStyle){
        layer.setStyle({opacity:value, fillOpacity:value})
    }

}

document.getElementById("legendPanel").appendChild(div)

return div
}


//----------------------
// Seta cor para o gráfico
function getSeriesColor(name){

    if(name.includes("O3")) return "blue";

    if(name.includes("CO")) return "red";

    if(name.includes("MP10")) return "purple";

    if(name.includes("MP25")) return "brown";

    if(name.includes("NO2")) return "orange";

    if(name.includes("SO2")) return "green";

    if(name.includes("AI")) return "darkviolet";

    if(name.includes("CH4")) return "olive";

    if(name.includes("Sentinel-3B")) return "#008B8B";

    if(name.includes("GOES-16")) return "#8B4513";

    return "black";
}


// ---------------------

async function getGeoTiff(produto, data, hora = "", nivel = "") {

    const ano = data.substring(0, 4);

    let key = `${produto}_${data}`;

    if (hora) {
        key += `_${hora.replace(/:/g, "")}`;
    }

    if (isBamProduct(produto)) {
        key += `_${nivel}`;
    }

    if (geotiffCache[key]) {
        return geotiffCache[key];
    }

    let url;

    if (isBamProduct(produto)) {

        if (!hora || !nivel) {
            throw new Error(
                "Para carregar o BAM, selecione horário e nível atmosférico."
            );
        }

        url =
            `/geotiff/${produto}/${ano}/${data}/${hora}` +
            `?nivel=${encodeURIComponent(nivel)}`;

    } else if (produto === "goes_aod" && hora) {

        url =
            `/geotiff/${produto}/${ano}/${data}/${hora}`;

    } else {

        url =
            `/geotiff/${produto}/${ano}/${data}`;
    }

    console.log("GeoTIFF URL:", url);

    const response = await fetch(url);

    if (!response.ok) {

        const mensagem = await response.text();

        throw new Error(
            `Erro ao carregar GeoTIFF (${response.status}): ${mensagem}`
        );
    }

    const arrayBuffer = await response.arrayBuffer();

    const georaster = await parseGeoraster(arrayBuffer);

    geotiffCache[key] = georaster;

    return georaster;
}


// ---------------------

async function addLayer() {

    try {

        const produto =
            document.getElementById("produto").value;

        const data =
            document.getElementById("data").value;

        if (!produto || !data) {
            alert("Selecione produto e data.");
            return;
        }

        let hora = "";
        let nivel = "";

        if (produto === "goes_aod") {

            hora = document.getElementById("hora").value;

            if (!hora) {
                alert("Selecione o horário do GOES-AOD.");
                return;
            }
        }

        if (isBamProduct(produto)) {

            hora = document.getElementById("hora").value;
            nivel = getNivelSelecionado();

            if (!hora) {
                alert("Selecione o horário do BAM.");
                return;
            }

            if (!nivel) {
                alert("Selecione o nível atmosférico.");
                return;
            }
        }


        const nomesProdutos = {
            "S3_FRP_MWIR": "Sentinel-3 FRP MWIR (1 km)",
            "S3_FRP_SWIR": "Sentinel-3 FRP SWIR (500 m)"
        };

        let nome = `${nomesProdutos[produto] || produto} ${data}`;

        if (hora) {
            nome += ` ${hora}`;
        }

        if (nivel) {
            nome += ` ${nivel}`;
        }

        if (layers.find(l => l.nome === nome)) {
            alert("Camada já carregada.");
            return;
        }

        const cmap = await loadColormap(produto);

        const georaster = await getGeoTiff(
            produto,
            data,
            hora,
            nivel
        );


        console.log("FRP - GeoTIFF carregado:");

        // Verificação FRP
        console.log({
            produto: produto,
            data: data,
            xmin: georaster.xmin,
            xmax: georaster.xmax,
            ymin: georaster.ymin,
            ymax: georaster.ymax,
            width: georaster.width,
            height: georaster.height,
            pixelWidth: georaster.pixelWidth,
            pixelHeight: georaster.pixelHeight,
            noDataValue: georaster.noDataValue
        });

        // // 16/12 
        // const valores = georaster.values[0].flat();

        // console.log("FRP - Amostra dos valores:", valores.slice(0, 30));

        // console.log(
        //     "FRP - Maior valor:",
        //     Math.max(...valores.filter(Number.isFinite))
        // );



        // =====================================================
        // DIAGNÓSTICO DOS VALORES FRP
        // Percorre corretamente as linhas e colunas do raster.
        // =====================================================

        if (isFrpProduct(produto)) {

            const banda = georaster.values[0];

            let menor = Infinity;
            let maior = -Infinity;
            let validos = 0;
            let positivos = 0;

            const amostra = [];

            for (let y = 0; y < banda.length; y++) {

                const linha = banda[y];

                for (let x = 0; x < linha.length; x++) {

                    const v = linha[x];

                    if (
                        Number.isFinite(v) &&
                        v !== georaster.noDataValue
                    ) {

                        validos++;

                        menor = Math.min(menor, v);
                        maior = Math.max(maior, v);

                        if (v > 0) {
                            positivos++;
                        }

                        if (amostra.length < 30) {
                            amostra.push(v);
                        }
                    }
                }
            }

            console.log("FRP - Amostra:", amostra);

            console.log("FRP - Estatísticas:", {
                menor: validos ? menor : null,
                maior: validos ? maior : null,
                pixelsValidos: validos,
                pixelsPositivos: positivos
            });
        }        


        // // 16/12
        // const layer = createRasterLayer(
        //     georaster,
        //     cmap
        // );

        // // FUNÇÃO FUNCIONA PARA PONTOS SEM DESENHAR O FOGO
        // const layer = createRasterLayer(
        //     georaster,
        //     cmap,
        //     produto
        // );

        // map.addLayer(layer);

        // FUNÇÃO FUNCIONA PARA DESENHAR OS PONTOS/FOCOS DE FOGO

        let layer;

        if (isFrpProduct(produto)) {

            // Camada de símbolos de fogo
            layer = createFrpFireLayer(
                georaster,
                cmap
            );

        } else {

            // Demais produtos permanecem inalterados
            layer = createRasterLayer(
                georaster,
                cmap,
                produto
            );

        }

        if (!layer) {
            throw new Error("Não foi possível criar a camada.");
        }

        // map.addLayer(layer);




        // Diagnóstico da camada FRP
        if (isFrpProduct(produto)) {
            console.log("FRP - Camada adicionada ao mapa:", {
                produto: produto,
                layer: layer,
                bounds: layer.getBounds(),
                adicionada: map.hasLayer(layer)
            });
        }

        layer.nome = nome;
        layer.cmap = cmap;

        layer.addTo(map);

        layers.push(layer);

        createLegend(
            cmap,
            nome,
            layer
        );

    } catch (erro) {

        console.error("Erro ao adicionar camada:", erro);

        alert(
            "Não foi possível adicionar a camada:\n" +
            erro.message
        );
    }
}

// ---------------------

// ============================================================
// CAMADA DE SÍMBOLOS DE FOGO - SENTINEL-3 FRP
// Desenha uma chama por célula com FRP positivo.
// Utiliza a mesma escala de cores do GeoTIFF.
// ============================================================

function createFrpFireLayer(georaster, cmap) {

    const banda = georaster.values[0];

    const vmin = Number(cmap.vmin);
    const vmax = Number(cmap.vmax);

    const cores = cmap.colors;

    if (
        !Array.isArray(cores) ||
        cores.length < 2 ||
        vmax <= vmin
    ) {
        console.error("FRP: configuração de cores inválida.");
        return null;
    }

    // --------------------------------------------------------
    // Converte hexadecimal para RGB
    // --------------------------------------------------------

    function hexParaRGB(hex) {

        hex = hex.replace("#", "");

        return {
            r: parseInt(hex.substring(0, 2), 16),
            g: parseInt(hex.substring(2, 4), 16),
            b: parseInt(hex.substring(4, 6), 16)
        };
    }

    // --------------------------------------------------------
    // Calcula a cor usando a mesma escala linear do raster
    // --------------------------------------------------------

    function calcularCor(valor) {

        let ratio = (valor - vmin) / (vmax - vmin);

        ratio = Math.max(0, Math.min(1, ratio));

        const posicao = ratio * (cores.length - 1);

        const indice = Math.min(
            Math.floor(posicao),
            cores.length - 2
        );

        const fracao = posicao - indice;

        const c1 = hexParaRGB(cores[indice]);
        const c2 = hexParaRGB(cores[indice + 1]);

        const r = Math.round(
            c1.r + (c2.r - c1.r) * fracao
        );

        const g = Math.round(
            c1.g + (c2.g - c1.g) * fracao
        );

        const b = Math.round(
            c1.b + (c2.b - c1.b) * fracao
        );

        return `rgb(${r},${g},${b})`;
    }

    // --------------------------------------------------------
    // Monta a lista de focos
    // --------------------------------------------------------

    const focos = [];

    const altura = banda.length;
    const largura = banda[0].length;

    const pixelWidth = Math.abs(georaster.pixelWidth);
    const pixelHeight = Math.abs(georaster.pixelHeight);

    for (let y = 0; y < altura; y++) {

        for (let x = 0; x < largura; x++) {

            const valor = banda[y][x];

            if (
                !Number.isFinite(valor) ||
                valor <= 0 ||
                valor === georaster.noDataValue
            ) {
                continue;
            }

            // Centro geográfico da célula
            const lon =
                georaster.xmin +
                (x + 0.5) * pixelWidth;

            const lat =
                georaster.ymax -
                (y + 0.5) * pixelHeight;

            focos.push({
                lat: lat,
                lon: lon,
                valor: valor,
                cor: calcularCor(valor)
            });
        }
    }

    console.log("FRP - Símbolos de fogo:", {
        total: focos.length,
        largura: largura,
        altura: altura
    });

    // --------------------------------------------------------
    // Camada Canvas
    // --------------------------------------------------------

    const FireCanvasLayer = L.Layer.extend({

        initialize: function(dados) {
            this._focos = dados;
        },

        onAdd: function(map) {

            this._map = map;

            this._canvas = L.DomUtil.create(
                "canvas",
                "leaflet-frp-fire-canvas"
            );

            this._canvas.style.position = "absolute";
            this._canvas.style.pointerEvents = "none";

            map.getPanes().overlayPane.appendChild(
                this._canvas
            );

            this._ctx = this._canvas.getContext("2d");

            map.on("move zoom resize", this._redraw, this);

            this._redraw();
        },

        onRemove: function(map) {

            map.off("move zoom resize", this._redraw, this);

            L.DomUtil.remove(this._canvas);

        },

        _redraw: function() {

            if (!this._map || !this._canvas) {
                return;
            }

            const map = this._map;

            const size = map.getSize();

            const canvas = this._canvas;

            const ctx = this._ctx;

            canvas.width = size.x;
            canvas.height = size.y;

            const topLeft = map.containerPointToLayerPoint([0, 0]);

            L.DomUtil.setPosition(canvas, topLeft);

            ctx.clearRect(0, 0, size.x, size.y);

            // Tamanho dos símbolos
            // const tamanho = 11;

            // Tamanho proporcional ao FRP
            const tamanhoMin = 3;
            const tamanhoMax = 9;            


            // SVG simplificado de chama
            this._focos.forEach(foco => {

                const ponto = map.latLngToContainerPoint([
                    foco.lat,
                    foco.lon
                ]);

                if (
                    ponto.x < -20 ||
                    ponto.y < -20 ||
                    ponto.x > size.x + 20 ||
                    ponto.y > size.y + 20
                ) {
                    return;
                }

                const x = ponto.x;
                const y = ponto.y;

                // ctx.save();

                // ctx.translate(x, y);

                // ctx.fillStyle = foco.cor;


                // Normalização do FRP
                let ratio = (foco.valor - vmin) / (vmax - vmin);

                ratio = Math.max(0, Math.min(1, ratio));

                // Tamanho proporcional ao FRP
                const tamanho = tamanhoMin +
                    ratio * (tamanhoMax - tamanhoMin);

                ctx.save();

                ctx.translate(x, y);

                ctx.fillStyle = foco.cor;                


                ctx.strokeStyle = "#401000";

                ctx.lineWidth = 0.8;

                ctx.beginPath();

                // Desenho da chama
                ctx.moveTo(0, tamanho);

                ctx.bezierCurveTo(
                    -tamanho * 0.9,
                    tamanho * 0.2,
                    -tamanho * 0.7,
                    -tamanho * 0.5,
                    0,
                    -tamanho
                );

                ctx.bezierCurveTo(
                    tamanho * 0.2,
                    -tamanho * 0.3,
                    tamanho * 0.9,
                    -tamanho * 0.1,
                    tamanho * 0.5,
                    tamanho * 0.6
                );

                ctx.bezierCurveTo(
                    tamanho * 0.3,
                    tamanho,
                    -tamanho * 0.3,
                    tamanho,
                    0,
                    tamanho
                );

                ctx.closePath();

                ctx.fill();

                ctx.stroke();

                ctx.restore();

            });
        }
    });

    // return new FireCanvasLayer(focos);

    const fireLayer = new FireCanvasLayer(focos);

    // Compatibilidade com rotinas que consultam getBounds()
    fireLayer.getBounds = function() {
        return L.latLngBounds(
            [georaster.ymin, georaster.xmin],
            [georaster.ymax, georaster.xmax]
        );
    };

    return fireLayer;    



}



// ----------------------------------------------------
// IDENTIFICA PRODUTOS FRP SENTINEL-3
// ----------------------------------------------------

function isFrpProduct(produto) {

    return [
        "S3_FRP_MWIR",
        "S3_FRP_SWIR"
    ].includes(produto);

}




//----------------------

// Versão com normalização logarítimica para S3_FRP...
// let contadorDebugFRP = 0;

// function createRasterLayer(georaster, cmap, produto = "") {

//     const produtoFRP = isFrpProduct(produto);

//     console.log("========== DEBUG RASTER ==========");
//     console.log("Produto:", produto);
//     console.log("Colormap:", cmap);

//     // Cria a escala de cores uma única vez
//     let escalaCores = null;

//     if (
//         Array.isArray(cmap.colors) &&
//         cmap.colors.length > 0 &&
//         Number.isFinite(Number(cmap.vmin)) &&
//         Number.isFinite(Number(cmap.vmax)) &&
//         Number(cmap.vmax) > Number(cmap.vmin)
//     ) {
//         escalaCores = chroma.scale(cmap.colors);
//     }

//     return new GeoRasterLayer({

//         georaster: georaster,

//         opacity: 0.85,

//         resolution: 256,

//         wrapX: false,

//         pixelValuesToColorFn: function(pixelValues) {

//             const v = pixelValues[0];

//             // Ignora valores inválidos
//             if (
//                 v === undefined ||
//                 v === null ||
//                 !Number.isFinite(v)
//             ) {
//                 return null;
//             }

//             // Ignora nodata do GeoTIFF
//             if (
//                 georaster.noDataValue !== undefined &&
//                 v === georaster.noDataValue
//             ) {
//                 return null;
//             }

//             // Ignora nodata do colormap
//             if (
//                 cmap.nodata !== undefined &&
//                 v === Number(cmap.nodata)
//             ) {
//                 return null;
//             }

//             // FRP: células sem ocorrência ficam transparentes
//             if (produtoFRP && v <= 0) {
//                 return null;
//             }

//             // Produtos binários
//             if (cmap.type === "binary") {
//                 return v === 0 ? null : "#000000";
//             }

//             // Verifica se a escala de cores foi criada
//             if (!escalaCores) {
//                 return null;
//             }

//             const vmin = Number(cmap.vmin);
//             const vmax = Number(cmap.vmax);

//             let ratio;

//             // -------------------------------------------------
//             // FRP: NORMALIZAÇÃO LOGARÍTMICA
//             // -------------------------------------------------
//             if (produtoFRP) {

//                 // Limita o valor aos limites da escala
//                 const valorLimitado = Math.max(
//                     vmin,
//                     Math.min(vmax, v)
//                 );

//                 // Normalização logarítmica usando log1p:
//                 //
//                 // ratio = ln(1 + valor - vmin) /
//                 //         ln(1 + vmax - vmin)
//                 //
//                 // log1p oferece maior precisão para valores
//                 // pequenos próximos de zero.

//                 const numerador = Math.log1p(
//                     valorLimitado - vmin
//                 );

//                 const denominador = Math.log1p(
//                     vmax - vmin
//                 );

//                 ratio = numerador / denominador;

//             } else {

//                 // Demais produtos continuam com escala linear
//                 ratio = (v - vmin) / (vmax - vmin);

//             }

//             // Garante intervalo entre 0 e 1
//             ratio = Math.max(0, Math.min(1, ratio));

//             // Diagnóstico FRP
//             if (produtoFRP && contadorDebugFRP < 10) {

//                 console.log("FRP - Diagnóstico de pixel:", {
//                     valor: v,
//                     vmin: vmin,
//                     vmax: vmax,
//                     escala: cmap.scale || "linear",
//                     ratio: ratio,
//                     cores: cmap.colors,
//                     chromaDisponivel: typeof chroma
//                 });

//                 contadorDebugFRP++;
//             }

//             // -------------------------------------------------
//             // INTERPOLAÇÃO MANUAL DAS CORES FRP
//             // -------------------------------------------------
//             if (produtoFRP) {

//                 const cores = cmap.colors;

//                 // Posição do valor dentro da paleta
//                 const posicao = ratio * (cores.length - 1);

//                 const indice = Math.min(
//                     Math.floor(posicao),
//                     cores.length - 2
//                 );

//                 const fracao = posicao - indice;

//                 // Converte hexadecimal para RGB
//                 function hexParaRGB(hex) {

//                     hex = hex.replace("#", "");

//                     return {
//                         r: parseInt(hex.substring(0, 2), 16),
//                         g: parseInt(hex.substring(2, 4), 16),
//                         b: parseInt(hex.substring(4, 6), 16)
//                     };
//                 }

//                 const cor1 = hexParaRGB(cores[indice]);
//                 const cor2 = hexParaRGB(cores[indice + 1]);

//                 // Interpolação entre as duas cores
//                 const r = Math.round(
//                     cor1.r + (cor2.r - cor1.r) * fracao
//                 );

//                 const g = Math.round(
//                     cor1.g + (cor2.g - cor1.g) * fracao
//                 );

//                 const b = Math.round(
//                     cor1.b + (cor2.b - cor1.b) * fracao
//                 );

//                 const corFinal = `#${[r, g, b]
//                     .map(c => c.toString(16).padStart(2, "0"))
//                     .join("")}`;

//                 if (contadorDebugFRP <= 10) {
//                     console.log("FRP - Cor calculada:", {
//                         valor: v,
//                         ratio: ratio,
//                         cor: corFinal
//                     });
//                 }

//                 return corFinal;
//             }

//             // -------------------------------------------------
//             // DEMAIS PRODUTOS: ESCALA LINEAR COM CHROMA
//             // -------------------------------------------------
//             return escalaCores(ratio).hex();

//         }

//     });
// }




// Versão funcional. Gerou os focos sobre o mapa leaflet
let contadorDebugFRP = 0;

function createRasterLayer(georaster, cmap, produto = "") {

    const produtoFRP = isFrpProduct(produto);

    console.log("========== DEBUG RASTER ==========");
    console.log("Produto:", produto);
    console.log("Colormap:", cmap);

    // Cria a escala de cores uma única vez
    let escalaCores = null;

    if (
        Array.isArray(cmap.colors) &&
        cmap.colors.length > 0 &&
        Number.isFinite(Number(cmap.vmin)) &&
        Number.isFinite(Number(cmap.vmax)) &&
        Number(cmap.vmax) > Number(cmap.vmin)
    ) {
        escalaCores = chroma.scale(cmap.colors);
    }

    return new GeoRasterLayer({

        georaster: georaster,

        opacity: 0.85,

        resolution: 256,

        wrapX: false,

        pixelValuesToColorFn: function(pixelValues) {

            const v = pixelValues[0];

            // Ignora valores inválidos
            if (
                v === undefined ||
                v === null ||
                !Number.isFinite(v)
            ) {
                return null;
            }

            // Ignora nodata do GeoTIFF
            if (
                georaster.noDataValue !== undefined &&
                v === georaster.noDataValue
            ) {
                return null;
            }

            // Ignora nodata do colormap
            if (
                cmap.nodata !== undefined &&
                v === Number(cmap.nodata)
            ) {
                return null;
            }


            // // 16/12 temporário            
            // // TESTE FRP: força todos os pixels positivos a aparecerem em vermelho
            // if (isFrpProduct(produto) && v > 0) {
            //     return "#FF0000";
            // }


            // FRP: células sem ocorrência ficam transparentes
            if (produtoFRP && v <= 0) {
                return null;
            }

            // Produtos binários
            if (cmap.type === "binary") {
                return v === 0 ? null : "#000000";
            }

            // Verifica se a escala de cores foi criada
            if (!escalaCores) {
                return null;
            }

            const vmin = Number(cmap.vmin);
            const vmax = Number(cmap.vmax);

            // Normaliza o valor entre 0 e 1
            let ratio = (v - vmin) / (vmax - vmin);

            ratio = Math.max(0, Math.min(1, ratio));



            if (produtoFRP && contadorDebugFRP < 10) {

                console.log("FRP - Diagnóstico de pixel:", {
                    valor: v,
                    vmin: vmin,
                    vmax: vmax,
                    ratio: ratio,
                    cores: cmap.colors,
                    chromaDisponivel: typeof chroma
                });

                contadorDebugFRP++;
            }            


            // Retorna a cor correspondente
            // return escalaCores(ratio).hex();
            // Conversão manual da escala de cores FRP
            // Não depende da biblioteca Chroma.

            if (produtoFRP) {

                const cores = cmap.colors;

                // Posição do valor dentro da paleta
                const posicao = ratio * (cores.length - 1);

                const indice = Math.min(
                    Math.floor(posicao),
                    cores.length - 2
                );

                const fracao = posicao - indice;

                // Converte hexadecimal para RGB
                function hexParaRGB(hex) {
                    hex = hex.replace("#", "");

                    return {
                        r: parseInt(hex.substring(0, 2), 16),
                        g: parseInt(hex.substring(2, 4), 16),
                        b: parseInt(hex.substring(4, 6), 16)
                    };
                }

                const cor1 = hexParaRGB(cores[indice]);
                const cor2 = hexParaRGB(cores[indice + 1]);

                // Interpolação entre as duas cores
                const r = Math.round(cor1.r + (cor2.r - cor1.r) * fracao);
                const g = Math.round(cor1.g + (cor2.g - cor1.g) * fracao);
                const b = Math.round(cor1.b + (cor2.b - cor1.b) * fracao);

                const corFinal = `#${[r, g, b]
                    .map(c => c.toString(16).padStart(2, "0"))
                    .join("")}`;

                if (produtoFRP && contadorDebugFRP <= 10) {
                    console.log("FRP - Cor calculada:", corFinal);
                }

                return corFinal;


            }

            // Demais produtos continuam usando Chroma
            return escalaCores(ratio).hex();            
        }

    });
}



// 16/12 function createRasterLayer(georaster, cmap) {
// function createRasterLayer(georaster, cmap, produto = "") {

//     console.log("========== DEBUG FRP ==========");
//     console.log("GeoRaster:", georaster);
//     console.log("Colormap:", cmap);

//     console.log("Limites:", {
//         xmin: georaster.xmin,
//         xmax: georaster.xmax,
//         ymin: georaster.ymin,
//         ymax: georaster.ymax
//     });

//     console.log("Dimensões:", {
//         width: georaster.width,
//         height: georaster.height
//     });

//     console.log("Nodata GeoTIFF:", georaster.noDataValue);
//     console.log("Nodata colormap:", cmap.nodata);
//     console.log("Vmin:", cmap.vmin);
//     console.log("Vmax:", cmap.vmax);
//     console.log("Cores:", cmap.colors);

//     return new GeoRasterLayer({

//         georaster: georaster,

//         opacity: 0.85,

//         resolution: 256,

//         wrapX: false,

//         pixelValuesToColorFn: function(pixelValues) {

//             const v = pixelValues[0];

//             // Ignora valores inválidos
//             if (
//                 v === undefined ||
//                 v === null ||
//                 !Number.isFinite(v)
//             ) {
//                 return null;
//             }

//             // Ignora nodata do GeoTIFF
//             if (
//                 georaster.noDataValue !== undefined &&
//                 v === georaster.noDataValue
//             ) {
//                 return null;
//             }

//             // Ignora nodata definido no colormap
//             if (
//                 cmap.nodata !== undefined &&
//                 v === cmap.nodata
//             ) {
//                 return null;
//             }

//             // 16/12 temporário            
//             // TESTE FRP: força todos os pixels positivos a aparecerem em vermelho
//             if (isFrpProduct(produto) && v > 0) {
//                 return "#FF0000";
//             }

//             // // 16/12 FRP: células sem ocorrência ficam transparentes
//             // if (isFrpProduct(
//             //     document.getElementById("produto").value
//             // ) && v <= 0) {
//             //     return null;
//             // }


//             if (isFrpProduct(produto) && v <= 0) {
//                 return null;
//             }            

//             // Tratamento de produtos binários
//             if (cmap.type === "binary") {

//                 return v === 0 ? null : "#000000";
//             }

//             // Verifica configuração do colormap
//             if (
//                 !Array.isArray(cmap.colors) ||
//                 cmap.colors.length === 0 ||
//                 cmap.vmax <= cmap.vmin
//             ) {
//                 console.error("Colormap inválido:", cmap);
//                 return null;
//             }

//             let ratio =
//                 (v - cmap.vmin) /
//                 (cmap.vmax - cmap.vmin);

//             ratio = Math.max(0, Math.min(1, ratio));

//             return chroma
//                 .scale(cmap.colors)(ratio)
//                 .hex();
//         }

//     });
// }


// ORIGINAL
// function createRasterLayer(georaster,cmap){

// return new GeoRasterLayer({

// georaster:georaster,
// opacity:0.7,
// resolution:128,
// wrapX:false,
// //pane: "rasterPane",

// pixelValuesToColorFn:function(pixelValues){

// let v = pixelValues[0]

// // -------------------------
// // BINÁRIO
// // -------------------------
// if(cmap.type === "binary"){

//     if(v === 0 || v === undefined) return null

//     return "#000000"
// }

// // -------------------------
// // CONTÍNUO
// // -------------------------
// if(v === cmap.nodata || v === undefined) return null

// let ratio = (v - cmap.vmin) / (cmap.vmax - cmap.vmin)
// ratio = Math.max(0, Math.min(1, ratio))

// return chroma.scale(cmap.colors)(ratio).hex()

// }

// })
// }

// ---------------------
// async function loadTimeline(){

// let produto=document.getElementById("produto").value
// let start=document.getElementById("startDate").value
// let end=document.getElementById("endDate").value

// if(!start || !end){
// alert("Selecione data inicial e final")
// return
// }

async function loadTimeline() {

    const produto =
        document.getElementById("produto").value;

    if (isBamProduct(produto)) {

        alert(
            "A timeline temporal do BAM ainda não está habilitada. " +
            "Utilize Adicionar camada para visualizar os campos de vento."
        );

        return;
    }


start=start.replaceAll("-","")
end=end.replaceAll("-","")

timelineDates=await (await fetch(
"/api/datas_interval/"+produto+"/"+start+"/"+end
)).json()

let slider=document.getElementById("timeSlider")
slider.max=timelineDates.length-1
slider.value=0

updateTimeline()
}

// ---------------------

async function preloadNext(produto,index){

let next = index + 1

if(next >= timelineDates.length) return

let data = timelineDates[next]

await getGeoTiff(produto,data)
}

async function updateTimeline(){

if(timelineDates.length===0) return

let produto = document.getElementById("produto").value
let slider = document.getElementById("timeSlider")

let index = parseInt(slider.value)
let data = timelineDates[index]

document.getElementById("timeLabel").innerHTML = data

// remove layer anterior
if(timelineLayer){
map.removeLayer(timelineLayer)
timelineLayer = null
}

// carrega dados
let georaster = await getGeoTiff(produto,data)
let cmap = await loadColormap(produto)

// // 16/12 cria layer
//timelineLayer = createRasterLayer(georaster,cmap)

timelineLayer = createRasterLayer(
    georaster,
    cmap,
    produto
);

timelineLayer.georaster = georaster

timelineLayer.addTo(map)

// 🔥 FORÇA render REAL
await new Promise(resolve => {
requestAnimationFrame(() => {
timelineLayer.redraw()

// pequeno delay garante pintura na tela
setTimeout(resolve, 100)
})
})

await preloadNext(produto,index)

}


// ---------------------

async function playTimeline(){

stopTimeline()

// let speed = parseInt(document.getElementById("speedSlider")?.value) || 500

let speed = Math.max(800, parseInt(document.getElementById("speedSlider")?.value) || 800)

//let speed = Math.max(900, parseInt(...) || 900)

let slider = document.getElementById("timeSlider")

timelineInterval = true  // flag

while(timelineInterval){

let i = parseInt(slider.value)

if(i >= timelineDates.length - 1){
stopTimeline()
break
}

// avança
slider.value = i + 1

// 🔥 AGORA ESPERA CARREGAR
await updateTimeline()

// 🔥 espera tempo entre frames
await new Promise(r => setTimeout(r, speed))

}

}

//----------------------

function stopTimeline(){
timelineInterval = false
}

//

function createPixelChart(values, cmap, produto){

// function createTimelineChart(values, cmap, produto){


//let ctx=document.getElementById("pixelChart").getContext("2d")

let ctx =
document.getElementById("timelineChart")
.getContext("2d")

// if(pixelChart){
// pixelChart.destroy()
// }

if(timelineChart){
timelineChart.destroy()
}

let title = cmap.title || produto
let shortName = cmap.short_name || produto
let unit = cmap.unit || ""
let description = cmap.description || ""


if(window.timelineChart)
{
    window.timelineChart.destroy();
}

// timelineChart=new Chart(ctx,{
window.timelineChart = new Chart(ctx,{
type:"line",


data:{
labels: timelineDates,
datasets:[{
label: shortName,
data:values,
borderWidth:2,
fill:false
}]
},

options:{
responsive:true,
maintainAspectRatio:false,

plugins:{
title:{
display:true,
text:title
},
subtitle:{
display:true,
text:`Lat: ${clickLat.toFixed(3)} | Lon: ${clickLon.toFixed(3)}`
},
tooltip:{
enabled:true,
mode:'nearest',
intersect:false,  
callbacks:{
label:function(context){
return context.parsed.y+" "+unit
},
afterBody:function(){
return description
}
}
}
},

scales:{
    y:{
    min:cmap.vmin,
    max:cmap.vmax,
    title:{
    display:true,
    text: unit ? `Value (${unit})` : "Value"
    }
    },

    // Incluído configuração para y2 em 14/ago/2026
    y2:{
    min:cmap.vmin,
    max:cmap.vmax,
    title:{
    display:true,
    text: unit ? `Value (${unit})` : "Value"
    }
    }

}
}

})
}

// ---------------------
async function buildPixelSeries(){

if(timelineDates.length===0){
alert("Carregue a timeline primeiro")
return
}

let produto=document.getElementById("produto").value
let values=[]

for(let data of timelineDates){
let georaster=await getGeoTiff(produto,data)

let v=getPixelValue({georaster},clickLat,clickLon)
values.push(v)
}

let cmap = await loadColormap(produto)

// document.getElementById("pixelChart").style.display = "none";
// document.getElementById("timelineChart").style.display = "block";

document.getElementById(
    "timelinePanel"
).style.display="block";

createPixelChart(values,cmap,produto)

}

// ---------------------

function getPixelValue(layer,lat,lng){

let r=layer.georaster

let col=Math.floor((lng-r.xmin)/r.pixelWidth)
let row=Math.floor((r.ymax-lat)/r.pixelHeight)

if(row<0||col<0||row>=r.height||col>=r.width){
return null
}

return r.values[0][row][col]
}

//----------------------

function sanitizeCoord(v)
{
    let sinal = v < 0 ? "n" : "";

    return sinal +
        Math.abs(v)
        .toFixed(2)
        .replace(".", "p");
}

//---------------------

function getCompareFilename(ext)
{
    let st =
        selectedStation || {};

    let codigo =
        st.codigo || "sem_codigo";

    let nome =
        (st.nome || "sem_nome")
        .replace(/\s+/g, "_")
        .replace(/[^\w]/g, "");

    let start =
        (document.getElementById("startDate").value || "")
        .replaceAll("-", "");

    let end =
        (document.getElementById("endDate").value || "")
        .replaceAll("-", "");

    return `cetesb_${codigo}_${nome}_Sentinel5P_${start}_${end}.${ext}`;
}

//---------------------

function getTimelineFilename(ext)
{
    let produto =
        document.getElementById("produto").value || "produto";

    let lat =
        sanitizeCoord(clickLat);

    let lon =
        sanitizeCoord(clickLon);

    let start =
        (document.getElementById("startDate").value || "")
        .replaceAll("-", "");

    let end =
        (document.getElementById("endDate").value || "")
        .replaceAll("-", "");

    return `timeseries_${produto}_${lat}_${lon}_${start}_${end}.${ext}`;
}

//---------------------

function getExportFilename(ext)
{
    //
    // COMPARE PANEL
    //
    if(window.activeChartType === "compare")
    {
        if(!window.lastCompareData)
            return "comparacao." + ext;

        let codigo =
            window.lastCompareData.station.codigo;

        let nome =
            window.lastCompareData.station.nome
            .replaceAll(" ", "_")
            .replaceAll("/", "_");

        let ini =
            window.lastCompareData.start
            .replaceAll("-", "");

        let fim =
            window.lastCompareData.end
            .replaceAll("-", "");

        return
            `cetesb_${codigo}_${nome}_Sentinel5P_${ini}_${fim}.${ext}`;
    }

    //
    // TIMELINE
    //
    let produto =
        document.getElementById("produto").value;

    let ini =
        document.getElementById("startDate")
        .value
        .replaceAll("-", "");

    let fim =
        document.getElementById("endDate")
        .value
        .replaceAll("-", "");

    let lat =
        sanitizeCoord(clickLat);

    let lon =
        sanitizeCoord(clickLon);

    return
        `timeseries_${produto}_${lat}_${lon}_${ini}_${fim}.${ext}`;
}

//--------------------

function downloadChartPNG(tipo)
{
    let chart =
        tipo === "compare"
        ? window.compareChart
        : window.timelineChart;

    if(!chart){
        alert("Nenhum gráfico disponível");
        return;
    }

    let nome =
        tipo === "compare"
        ? getCompareFilename("png")
        : getTimelineFilename("png");

    let a = document.createElement("a");
    a.href = chart.toBase64Image();
    a.download = nome;
    a.click();
}

// ---------------------

function downloadChartJPG(tipo)
{
    let canvas =
        tipo === "compare"
        ? document.getElementById("pixelChart")
        : document.getElementById("timelineChart");

    if(!canvas)
    {
        alert("Canvas não encontrado");
        return;
    }

    let nome =
        tipo === "compare"
        ? getCompareFilename("jpg")
        : getTimelineFilename("jpg");

    let tempCanvas =
        document.createElement("canvas");

    tempCanvas.width =
        canvas.width;

    tempCanvas.height =
        canvas.height;

    let ctx =
        tempCanvas.getContext("2d");

    ctx.fillStyle = "#FFFFFF";

    ctx.fillRect(
        0,
        0,
        tempCanvas.width,
        tempCanvas.height
    );

    ctx.drawImage(canvas,0,0);

    let url =
        tempCanvas.toDataURL(
            "image/jpeg",
            0.95
        );

    let a =
        document.createElement("a");

    a.href = url;

    a.download = nome;

    a.click();
}


// ---------------------

// =========================================================
// Redimensionamento automático dos gráficos
// =========================================================

function observeChartResize(panelId, chart) {

    const panel =
        document.getElementById(panelId);

    if (!panel || !chart) {
        return;
    }

    const observer =
        new ResizeObserver(() => {

            chart.resize();

        });

    observer.observe(panel);

    return observer;
}


// ---------------------

function toggleTimeline(){

    let panel =
        document.getElementById("timelinePanel");

    if(
        panel.style.display === "none" ||
        panel.style.display === ""
    ){

        panel.style.display = "flex";

    } else {

        panel.style.display = "none";
    }

    if (window.timelineChart) {

        setTimeout(() => {

            window.timelineChart.resize();

        }, 100);
    }

    map.invalidateSize();
}

// ---------------------

function downloadCSV(tipo)
{
    let chart =
        tipo === "compare"
        ? window.compareChart
        : window.timelineChart;

    if(!chart)
    {
        alert("Nenhum gráfico disponível");
        return;
    }

    let csv = "";

    if(tipo === "compare" &&
       window.lastCompareData)
    {
        csv +=
            `Estacao;${window.lastCompareData.station.codigo} - ${window.lastCompareData.station.nome}\n`;

        csv +=
            `Periodo;${window.lastCompareData.start} a ${window.lastCompareData.end}\n\n`;
    }

    if(tipo === "timeline")
    {
        csv +=
            `Latitude;${clickLat}\n`;

        csv +=
            `Longitude;${clickLon}\n`;

        csv += "\n";
    }

    csv += "Data";

    chart.data.datasets.forEach(ds =>
    {
        csv += ";" + ds.label;
    });

    csv += "\n";

    chart.data.labels.forEach((data, idx)=>
    {
        csv += data;

        chart.data.datasets.forEach(ds =>
        {
            let valor = ds.data[idx];

            csv += ";" +
                (valor != null ? valor : "");
        });

        csv += "\n";
    });

    let blob =
        new Blob(
            [csv],
            {
                type:
                "text/csv;charset=utf-8;"
            }
        );

    let url =
        URL.createObjectURL(blob);

    let a =
        document.createElement("a");

    a.href = url;

    a.download =
        tipo === "compare"
        ? getCompareFilename("csv")
        : getTimelineFilename("csv");

    a.click();

    URL.revokeObjectURL(url);
}

// ---------------------

function closeChart(){
document.getElementById("comparePanel").style.display="none"
}

// ---------------------

function closeCompareChart()
{
    document.getElementById(
        "comparePanel"
    ).style.display="none";
}


// ---------------------

function closeTimelineChart()
{
    document.getElementById(
        "timelinePanel"
    ).style.display="none";
}

// ---------------------

map.on("click", async function(e){

clickLat = e.latlng.lat
clickLon = e.latlng.lng

// remove marcador anterior
if(clickMarker){
    map.removeLayer(clickMarker)
}

// cria novo marcador
clickMarker = L.marker([clickLat, clickLon]).addTo(map)

// popup opcional
clickMarker.bindPopup(
    `Lat: ${clickLat.toFixed(4)}<br>Lon: ${clickLon.toFixed(4)}`
).openPopup()

// gera gráfico
// await buildPixelSeries()
if (!isBamProduct(
    document.getElementById("produto").value
)) {
    await buildPixelSeries();
}

})


let lastTime = 0

map.on("mousemove", function(e){

let lat = e.latlng.lat
let lng = e.latlng.lng

let txt = `Lat: ${lat.toFixed(3)} Lon: ${lng.toFixed(3)}<br>`

let now = Date.now()

if(now - lastTime > 50){

lastTime = now

// =========================
// CAMADAS (addLayer)
// =========================
layers.forEach(layer => {

if(!layer.options || !layer.options.georaster) return

let v = getPixelValue(
{georaster: layer.options.georaster},
lat,
lng
)

if(v !== null && v !== -9999){
txt += `${layer.nome}: ${v}<br>`
}

})

// =========================
// TIMELINE
// =========================
if(timelineLayer && timelineLayer.options.georaster){

let produto = document.getElementById("produto").value

let v = getPixelValue(
{georaster: timelineLayer.options.georaster},
lat,
lng
)

if(v !== null && v !== -9999){
txt += `${produto} (timeline): ${v}<br>`
}

}

}

document.getElementById("pixelValues").innerHTML = txt

})

//---------------------

function dragElement(elmnt){

    let pos1=0,pos2=0,pos3=0,pos4=0

    let header = elmnt.querySelector(".chartHeader");

    if(!header) return; // proteção importante

    header.onmousedown = dragMouseDown;

    function dragMouseDown(e){
        e.preventDefault();
        pos3 = e.clientX;
        pos4 = e.clientY;
        document.onmouseup = closeDrag;
        document.onmousemove = drag;
    }

    function drag(e){
        e.preventDefault();
        pos1 = pos3 - e.clientX;
        pos2 = pos4 - e.clientY;
        pos3 = e.clientX;
        pos4 = e.clientY;

        elmnt.style.top = (elmnt.offsetTop - pos2) + "px";
        elmnt.style.left = (elmnt.offsetLeft - pos1) + "px";
    }

    function closeDrag(){
        document.onmouseup = null;
        document.onmousemove = null;
    }
}

//---------------------

function formatDateBR(dateStr)
{
    let p = dateStr.split("-");

    return `${p[2]}/${p[1]}/${p[0]}`;
}

function formatarData(data) {

    if (data.length !== 8) {
        return data;
    }

    return (
        data.substring(6, 8) + "/" +
        data.substring(4, 6) + "/" +
        data.substring(0, 4)
    );
}


function markerToChartJS(marker)
{
    const markers = {

        "*": "star",

        "^": "triangle",

        "D": "rectRot",

        "s": "rect",

        "P": "crossRot",

        "circle": "circle"
    };

    return markers[marker] || "circle";
}

//---------------------

function openComparePanel()
{
    document.getElementById("comparePanel").style.display =
        "block";
}


//---------------------

function openTimelinePanel()
{
    document.getElementById("timelinePanel").style.display =
        "block";
}

// --------------------

// =========================================================
// CRIA O SÍMBOLO ÚNICO DA LEGENDA
// Ex.:
// CETESB      = ●──
// Sentinel-5P = ■--
// GOES        = ●--
// =========================================================

function createLegendSymbol(dataset) {

    const width = 36;
    const height = 16;

    const canvas =
        document.createElement("canvas");

    canvas.width = width;
    canvas.height = height;

    const ctx =
        canvas.getContext("2d");

    if (!ctx) {
        return canvas;
    }

    const cor =
        dataset.borderColor ||
        "#000000";

    const label =
        String(dataset.label || "")
            .toUpperCase();


    // =====================================================
    // NORMALIZA CARACTERES SUBSCRITOS
    // =====================================================

    const labelNormalizado =
        label
            .replace(/₀/g, "0")
            .replace(/₁/g, "1")
            .replace(/₂/g, "2")
            .replace(/₃/g, "3")
            .replace(/₄/g, "4")
            .replace(/₅/g, "5")
            .replace(/₆/g, "6")
            .replace(/₇/g, "7")
            .replace(/₈/g, "8")
            .replace(/₉/g, "9");


    // =====================================================
    // IDENTIFICA A ORIGEM
    //
    // CETESB  -> linha cheia
    // SAT/GOES -> linha pontilhada
    // =====================================================

    const ehGoes =
        labelNormalizado.includes("GOES");

    const ehSentinel =
        labelNormalizado.includes("SENTINEL") ||
        labelNormalizado.includes("AI_SAT") ||
        labelNormalizado.includes("AI SAT");

    const ehCetesb =
        labelNormalizado.includes("CETESB");


    const linhaPontilhada =
        ehSentinel ||
        ehGoes;


    // =====================================================
    // IDENTIFICA O SÍMBOLO PELO PRODUTO/GÁS
    // =====================================================

    const simbolo =
        getProductSymbol(labelNormalizado);

    // =====================================================
    // LINHA
    // =====================================================

    const cy =
        height / 2;

    ctx.beginPath();

    ctx.strokeStyle =
        cor;

    ctx.lineWidth =
        ehGoes
        ? 2
        : 1.8;


    // -----------------------------------------------------
    // CETESB = linha cheia
    //
    // Sentinel / GOES = linha pontilhada
    // -----------------------------------------------------

    if (linhaPontilhada) {

        ctx.setLineDash([
            5,
            3
        ]);

    }
    else {

        ctx.setLineDash([]);

    }


    ctx.moveTo(
        2,
        cy
    );

    ctx.lineTo(
        width - 2,
        cy
    );

    ctx.stroke();


    // =====================================================
    // SÍMBOLO
    // =====================================================

    ctx.setLineDash([]);

    const cx =
        width / 2;

    ctx.fillStyle =
        cor;

    ctx.strokeStyle =
        cor;


    // =====================================================
    // ● CÍRCULO
    // =====================================================

    if (simbolo === "circle") {

        ctx.beginPath();

        ctx.arc(
            cx,
            cy,
            ehGoes ? 5 : 4,
            0,
            Math.PI * 2
        );

        ctx.fill();

    }


    // =====================================================
    // ■ QUADRADO — SO2
    // =====================================================

    else if (simbolo === "square") {

        ctx.fillRect(
            cx - 4,
            cy - 4,
            8,
            8
        );

    }


    // =====================================================
    // ◆ LOSANGO — O3 
    // =====================================================

    else if (simbolo === "diamond") {

        ctx.beginPath();

        ctx.moveTo(
            cx,
            cy - 5
        );

        ctx.lineTo(
            cx + 5,
            cy
        );

        ctx.lineTo(
            cx,
            cy + 5
        );

        ctx.lineTo(
            cx - 5,
            cy
        );

        ctx.closePath();

        ctx.fill();

    }

    // =====================================================
    // ▲ TRIANGLE — NO2
    // =====================================================

    else if (simbolo === "triangle") {

        ctx.beginPath();

        // Ponta superior
        ctx.moveTo(
            cx,
            cy - 5
        );

        // Ponta inferior direita
        ctx.lineTo(
            cx + 5,
            cy + 4
        );

        // Ponta inferior esquerda
        ctx.lineTo(
            cx - 5,
            cy + 4
        );

        ctx.closePath();

        ctx.fill();

    }

    // =====================================================
    // × CH4
    // =====================================================

    else if (simbolo === "x") {

        ctx.beginPath();

        ctx.lineWidth = 2;

        const r = 5;

        ctx.moveTo(
            cx - r,
            cy - r
        );

        ctx.lineTo(
            cx + r,
            cy + r
        );

        ctx.moveTo(
            cx + r,
            cy - r
        );

        ctx.lineTo(
            cx - r,
            cy + r
        );

        ctx.stroke();

    }


    // =====================================================
    // ★ CO — ESTRELA DE 4 PONTAS
    // =====================================================

    else if (simbolo === "star4") {

        const outerRadius = 6;

        const innerRadius = 2;

        const spikes = 4;

        let rotation =
            -Math.PI / 2;

        ctx.beginPath();

        for (
            let i = 0;
            i < spikes * 2;
            i++
        ) {

            const radius =
                i % 2 === 0
                ? outerRadius
                : innerRadius;

            const x =
                cx +
                Math.cos(rotation) *
                radius;

            const y =
                cy +
                Math.sin(rotation) *
                radius;

            if (i === 0) {

                ctx.moveTo(
                    x,
                    y
                );

            }
            else {

                ctx.lineTo(
                    x,
                    y
                );

            }

            rotation +=
                Math.PI / spikes;
        }

        ctx.closePath();

        ctx.fill();

    }

    // =====================================================
    // ✳ O3 — ESTRELA DE 8 PONTAS
    // =====================================================

    else if (simbolo === "star8") {

        const spikes = 8;

        const outerRadius = 5.5;

        const innerRadius = 2.3;

        let rotation =
            -Math.PI / 2;

        ctx.beginPath();

        for (
            let i = 0;
            i < spikes * 2;
            i++
        ) {

            const radius =
                i % 2 === 0
                ? outerRadius
                : innerRadius;

            const x =
                cx +
                Math.cos(rotation) *
                radius;

            const y =
                cy +
                Math.sin(rotation) *
                radius;

            if (i === 0) {

                ctx.moveTo(
                    x,
                    y
                );

            }
            else {

                ctx.lineTo(
                    x,
                    y
                );

            }

            rotation +=
                Math.PI / spikes;
        }

        ctx.closePath();

        ctx.fill();

    }    

    return canvas;
}




// ---------------------

function getProductSymbol(label) {

    const nome =
        String(label || "")
            .toUpperCase()
            .replace(/₀/g, "0")
            .replace(/₁/g, "1")
            .replace(/₂/g, "2")
            .replace(/₃/g, "3")
            .replace(/₄/g, "4")
            .replace(/₅/g, "5")
            .replace(/₆/g, "6")
            .replace(/₇/g, "7")
            .replace(/₈/g, "8")
            .replace(/₉/g, "9");


    // -----------------------------------------------------
    // MP25 / MP10
    // -----------------------------------------------------

    if (
        nome.includes("MP25") ||
        nome.includes("MP2.5") ||
        nome.includes("MP10")
    ) {

        return "circle";
    }


    // -----------------------------------------------------
    // AI / SENTINEL-5P
    // -----------------------------------------------------

    if (
        nome.includes("AI_SAT") ||
        nome.includes("AI SAT") ||
        nome.includes("SENTINEL")
    ) {

        return "circle";
    }


    // -----------------------------------------------------
    // GOES AOD
    // -----------------------------------------------------

    if (nome.includes("GOES")) {

        return "circle";
    }


    // -----------------------------------------------------
    // CO
    // estrela de 4 pontas
    // -----------------------------------------------------

    if (nome.includes("CO")) {

        return "star4";
    }


    // -----------------------------------------------------
    // O3
    // estrela de 8 pontas
    // -----------------------------------------------------

    if (nome.includes("O3")) {

        return "star8";
    }


    // -----------------------------------------------------
    // SO2
    // losango
    // -----------------------------------------------------

    if (nome.includes("SO2")) {

        return "diamond";
    }


    // -----------------------------------------------------
    // NO2
    // triângulo
    // -----------------------------------------------------

    if (nome.includes("NO2")) {

        return "triangle";
    }


    // -----------------------------------------------------
    // CH4
    // X
    // -----------------------------------------------------

    if (nome.includes("CH4")) {

        return "x";
    }


    // -----------------------------------------------------
    // padrão
    // -----------------------------------------------------

    return "circle";
}

//----------------------

function createPointSymbol(
    simbolo,
    cor
) {

    const size = 18;

    const canvas =
        document.createElement("canvas");

    canvas.width = size;
    canvas.height = size;

    const ctx =
        canvas.getContext("2d");

    if (!ctx) {
        return canvas;
    }

    const cx = size / 2;
    const cy = size / 2;

    ctx.fillStyle = cor;
    ctx.strokeStyle = cor;

    // =====================================================
    // CÍRCULO
    // =====================================================

    if (simbolo === "circle") {

        ctx.beginPath();

        ctx.arc(
            cx,
            cy,
            4.5,
            0,
            Math.PI * 2
        );

        ctx.fill();
    }


    // =====================================================
    // LOSANGO
    // =====================================================

    else if (simbolo === "diamond") {

        ctx.beginPath();

        ctx.moveTo(
            cx,
            cy - 6
        );

        ctx.lineTo(
            cx + 6,
            cy
        );

        ctx.lineTo(
            cx,
            cy + 6
        );

        ctx.lineTo(
            cx - 6,
            cy
        );

        ctx.closePath();

        ctx.fill();
    }


    // =====================================================
    // TRIÂNGULO
    // =====================================================

    else if (simbolo === "triangle") {

        ctx.beginPath();

        ctx.moveTo(
            cx,
            cy - 6
        );

        ctx.lineTo(
            cx + 6,
            cy + 5
        );

        ctx.lineTo(
            cx - 6,
            cy + 5
        );

        ctx.closePath();

        ctx.fill();
    }


    // =====================================================
    // X
    // =====================================================

    else if (simbolo === "x") {

        ctx.beginPath();

        ctx.lineWidth = 2.5;

        const r = 5;

        ctx.moveTo(
            cx - r,
            cy - r
        );

        ctx.lineTo(
            cx + r,
            cy + r
        );

        ctx.moveTo(
            cx + r,
            cy - r
        );

        ctx.lineTo(
            cx - r,
            cy + r
        );

        ctx.stroke();
    }


    // =====================================================
    // ESTRELA 4 PONTAS
    // =====================================================

    else if (simbolo === "star4") {

        const spikes = 4;

        const outerRadius = 6;

        const innerRadius = 2;

        let rotation =
            -Math.PI / 2;

        ctx.beginPath();

        for (
            let i = 0;
            i < spikes * 2;
            i++
        ) {

            const radius =
                i % 2 === 0
                ? outerRadius
                : innerRadius;

            const x =
                cx +
                Math.cos(rotation) *
                radius;

            const y =
                cy +
                Math.sin(rotation) *
                radius;

            if (i === 0) {

                ctx.moveTo(x, y);

            }
            else {

                ctx.lineTo(x, y);

            }

            rotation +=
                Math.PI / spikes;
        }

        ctx.closePath();

        ctx.fill();
    }


    // =====================================================
    // ESTRELA 8 PONTAS
    // =====================================================

    else if (simbolo === "star8") {

        const spikes = 8;

        const outerRadius = 6;

        const innerRadius = 2.5;

        let rotation =
            -Math.PI / 2;

        ctx.beginPath();

        for (
            let i = 0;
            i < spikes * 2;
            i++
        ) {

            const radius =
                i % 2 === 0
                ? outerRadius
                : innerRadius;

            const x =
                cx +
                Math.cos(rotation) *
                radius;

            const y =
                cy +
                Math.sin(rotation) *
                radius;

            if (i === 0) {

                ctx.moveTo(x, y);

            }
            else {

                ctx.lineTo(x, y);

            }

            rotation +=
                Math.PI / spikes;
        }

        ctx.closePath();

        ctx.fill();
    }


    return canvas;
}

//----------------------

// ----------------------------------------------------
// DESENHAR GRÁFICO DE COMPARAÇÃO
// ----------------------------------------------------
function drawCompareChart(data) {

    console.log("ENTROU NO GRÁFICO");

    const panel =
        document.getElementById("comparePanel");

    panel.style.display = "block";


    const canvas =
        document.getElementById("pixelChart");

    console.log(
        "CANVAS=",
        canvas
    );


    if (!canvas) {

        throw new Error(
            "Canvas #pixelChart não encontrado."
        );
    }


    const ctx =
        canvas.getContext("2d");

    console.log(
        "CTX=",
        ctx
    );


    if (!ctx) {

        throw new Error(
            "Não foi possível obter contexto 2D do canvas."
        );
    }


    // -----------------------------------------------------
    // Destrói gráfico anterior
    // -----------------------------------------------------

    if (window.compareChart) {

        window.compareChart.destroy();

        window.compareChart = null;
    }


    // -----------------------------------------------------
    // Datasets
    // -----------------------------------------------------

    let datasets = [];


    data.series.forEach(s => {

        console.log(
            "CRIANDO DATASET:",
            s.name,
            s.values
        );


        const cor =
            s.color ||
            getSeriesColor(s.name);


        // const pointStyle =
        //     markerToChartJS(
        //         s.marker || "circle"
        //     );

        const simbolo =
            getProductSymbol(s.name);

        const pointStyle =
            createPointSymbol(
                simbolo,
                cor
            );




        datasets.push({

            label:
                s.unit && s.unit !== ""
                ? `${s.name} (${s.unit})`
                : s.name,

            data: s.values,

            borderColor: cor,

            backgroundColor: cor,

            fill: false,

            tension: 0.2,

            borderWidth:
                s.satellite ? 2 : 1.5,

            borderDash:
                s.satellite ? [8, 4] : [],

            pointRadius:
                s.satellite ? 6 : 3,

            pointHoverRadius:
                s.satellite ? 8 : 5,

            pointStyle: pointStyle,

            yAxisID:
                s.name.includes("CH4")
                ? "y2"
                : "y"
        });

    });


    console.log(
        "DATASETS CRIADOS:",
        datasets
    );


    // -----------------------------------------------------
    // Ordem da legenda
    // -----------------------------------------------------

    datasets.sort((a, b) => {

        let ia =
            LEGEND_ORDER.indexOf(a.label);

        let ib =
            LEGEND_ORDER.indexOf(b.label);

        if (ia === -1) ia = 999;

        if (ib === -1) ib = 999;

        return ia - ib;
    });


    console.log(
        "ORDEM FINAL:"
    );

    datasets.forEach(
        d => console.log(d.label)
    );


    // -----------------------------------------------------
    // Cria gráfico
    // -----------------------------------------------------

    console.log(
        "ANTES DE new Chart()"
    );


    window.compareChart =
        new Chart(ctx, {

            type: "line",

            data: {

                labels: data.dates,

                datasets: datasets
            },

            options: {

                responsive: true,

                maintainAspectRatio: false,

                interaction: {

                    mode: "index",

                    intersect: false
                },

                plugins: {

                    title: {

                        display: true,

                        text: [

                            "Qualidade do Ar - Médias Diárias",

                            `Estação: ${data.station.codigo} - ${data.station.nome}`,

                            `Período: ${formatDateBR(data.start)} a ${formatDateBR(data.end)}`
                        ]
                    },


                    legend: {

                        position: "top",

                        labels: {

                            usePointStyle: true,

                            pointStyleWidth: 36,

                            boxWidth: 36,

                            boxHeight: 16,

                            padding: 10,

                            generateLabels: function(chart) {

                                const datasets =
                                    chart.data.datasets;

                                return datasets.map(
                                    (dataset, index) => {

                                        return {

                                            text:
                                                dataset.label,

                                            fillStyle:
                                                dataset.borderColor,

                                            strokeStyle:
                                                dataset.borderColor,

                                            lineWidth:
                                                dataset.borderWidth,

                                            hidden:
                                                !chart.isDatasetVisible(
                                                    index
                                                ),

                                            datasetIndex:
                                                index,

                                            pointStyle:
                                                createLegendSymbol(
                                                    dataset
                                                )
                                        };

                                    }
                                );
                            }
                        }
                    },

                    // FIM LEGENDA *** 


                    tooltip: {

                        callbacks: {

                            title: function(items) {

                                return formatDateBR(
                                    items[0].label
                                );
                            },

                            label: function(context) {

                                let ds =
                                    context.dataset;

                                let valor =
                                    context.parsed.y;

                                if (valor == null) {
                                    return "";
                                }

                                return `${ds.label}: ${valor.toFixed(2)}`;
                            }
                        }
                    }
                }
            }
        });


    console.log(
        "CHART CRIADO:",
        window.compareChart
    );


    window.activeChartType =
        "compare";

    openComparePanel();
}


//--------------------- 

function drawTimelineChart(values, cmap, produto){

    const ctx = document.getElementById("timelineChart").getContext("2d");

    if (window.timelineChart)
    {
        window.timelineChart.destroy();
    }   

    // timelineChart = new Chart(ctx, {
    window.timelineChart = new Chart(ctx,{
        type: "line",
        data: {
            labels: timelineDates,
            datasets: [{
                label: produto,
                data: values,
                borderWidth: 2,
                fill: false
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false
        }
    });
    window.activeChart = "timeline";
    openTimelinePanel();
}

//----------------------

function openPanel(id){
    document.getElementById("comparePanel").style.display = "none";
    document.getElementById("timelinePanel").style.display = "none";
    document.getElementById(id).style.display = "flex";
}

//----------------------

function closePanel(id){
    document.getElementById(id).style.display = "none";
}

//----------------------

const resizeObserver = new ResizeObserver(() => {

    if(window.compareChart)
        window.compareChart.resize();

    if(window.timelineChart)
        window.timelineChart.resize();
});


const produto = document.getElementById("produto");
const ano = document.getElementById("ano");
const data = document.getElementById("data");
const hora = document.getElementById("hora");
const nivel = document.getElementById("nivel");

if (produto) {
    produto.addEventListener("change", loadAnos);
}

if (ano) {
    ano.addEventListener("change", loadDatas);
}

if (data) {
    data.addEventListener("change", loadHoras);
}

if (nivel) {
    nivel.addEventListener("change", function() {

        if (isBamProduct(produto.value)) {
            loadHoras();
        }
    });
}

const timeSlider =
    document.getElementById("timeSlider");

if (timeSlider) {
    timeSlider.oninput = updateTimeline;
}

dragElement(
    document.getElementById("comparePanel")
);

dragElement(
    document.getElementById("timelinePanel")
);

resizeObserver.observe(
    document.getElementById("comparePanel")
);

resizeObserver.observe(
    document.getElementById("timelinePanel")
);


// =========================================================
// VETORES DE VENTO BAM — camada Canvas independente dos GeoTIFFs
// Direção: para onde o vento sopra
// Comprimento: proporcional à velocidade (m/s)
// Cores: escala atual de velocidade
// =========================================================

const bamWindVectorLayer = L.layerGroup();

if (typeof layerControl !== "undefined") {
    layerControl.addOverlay(bamWindVectorLayer, "Vetores de vento BAM");
}

// ---------------------------------------------------------
// CORES — manter a escala original
// ---------------------------------------------------------

function windSpeedColor(speed) {
    if (speed < 2) return "#2c7bb6";
    if (speed < 5) return "#00a6ca";
    if (speed < 10) return "#00ccbc";
    if (speed < 15) return "#90eb9d";
    if (speed < 20) return "#ffff8c";
    if (speed < 30) return "#f9d057";
    if (speed < 40) return "#f29e2e";
    return "#d7191c";
}

// ---------------------------------------------------------
// CAMADA CANVAS PARA DESENHAR AS SETAS
// Evita criar milhares de marcadores Leaflet individuais.
// ---------------------------------------------------------

const BamWindCanvasLayer = L.Layer.extend({

    initialize: function(features = []) {
        this._features = features;
    },

    onAdd: function(map) {
        this._map = map;

        this._canvas = L.DomUtil.create(
            "canvas",
            "leaflet-bam-wind-canvas"
        );

        this._canvas.style.position = "absolute";
        this._canvas.style.pointerEvents = "none";
        this._canvas.style.zIndex = "400";

        map.getPanes().overlayPane.appendChild(this._canvas);

        map.on("moveend zoomend resize", this._reset, this);

        this._reset();
    },

    onRemove: function(map) {
        map.off("moveend zoomend resize", this._reset, this);

        L.DomUtil.remove(this._canvas);

        this._canvas = null;
        this._map = null;
    },

    setFeatures: function(features) {
        this._features = features || [];

        if (this._map) {
            this._reset();
        }
    },

    _reset: function() {
        if (!this._map || !this._canvas) return;

        const map = this._map;
        const canvas = this._canvas;

        const bounds = map.getPixelBounds();
        const size = bounds.getSize();
        const pixelOrigin = map.getPixelOrigin();

        const topLeft = bounds.min.subtract(pixelOrigin);

        L.DomUtil.setPosition(canvas, topLeft);

        const dpr = window.devicePixelRatio || 1;

        canvas.width = Math.max(1, Math.round(size.x * dpr));
        canvas.height = Math.max(1, Math.round(size.y * dpr));

        canvas.style.width = `${size.x}px`;
        canvas.style.height = `${size.y}px`;

        const ctx = canvas.getContext("2d");

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size.x, size.y);

        this._draw(ctx, bounds.min, size);
    },


    // Seta mais fina --------------------------
    _draw: function(ctx, pixelOrigin, size) {

        const map = this._map;

        this._features.forEach(feature => {

            if (!feature.geometry || !feature.geometry.coordinates) {
                return;
            }

            const [lon, lat] = feature.geometry.coordinates;
            const p = feature.properties || {};

            const speed = Number(p.speed);
            const bearing = Number(p.bearing_to);

            if (
                !Number.isFinite(lat) ||
                !Number.isFinite(lon) ||
                !Number.isFinite(speed) ||
                !Number.isFinite(bearing)
            ) {
                return;
            }

            // Projeta a coordenada geográfica para o Canvas.
            const point = map.project([lat, lon]);

            const x = point.x - pixelOrigin.x;
            const y = point.y - pixelOrigin.y;

            // Evita desenhar pontos fora da área visível.
            if (
                x < -30 || x > size.x + 30 ||
                y < -30 || y > size.y + 30
            ) {
                return;
            }

            const color = windSpeedColor(speed);

            // Comprimento proporcional à velocidade.
            // Vetores mais discretos, com limites controlados.
            const length = Math.max(
                6,
                Math.min(19, 5 + speed * 0.40)
            );

            // Bearing meteorológico:
            // 0° = norte; 90° = leste; 180° = sul.
            // A seta aponta para onde o vento sopra.
            const angle = (bearing - 90) * Math.PI / 180;

            const dx = Math.cos(angle);
            const dy = Math.sin(angle);

            const halfLength = length * 0.5;

            const x1 = x - dx * halfLength;
            const y1 = y - dy * halfLength;

            const x2 = x + dx * halfLength;
            const y2 = y + dy * halfLength;

            // Ponta menor e mais fina.
            const headLength = Math.max(
                2.5,
                Math.min(4.5, length * 0.27)
            );

            const headWidth = headLength * 0.55;

            const baseX = x2 - dx * headLength;
            const baseY = y2 - dy * headLength;

            const perpX = -dy;
            const perpY = dx;

            // Contorno discreto para contraste.
            ctx.save();

            ctx.lineCap = "round";
            ctx.lineJoin = "round";

            ctx.shadowColor = "rgba(0,0,0,0.45)";
            ctx.shadowBlur = 1;

            // Haste fina.
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);

            ctx.strokeStyle = color;
            ctx.lineWidth = 1.0;
            ctx.stroke();

            // Ponta da seta.
            ctx.beginPath();

            ctx.moveTo(x2, y2);

            ctx.lineTo(
                baseX + perpX * headWidth,
                baseY + perpY * headWidth
            );

            ctx.lineTo(
                baseX - perpX * headWidth,
                baseY - perpY * headWidth
            );

            ctx.closePath();

            ctx.fillStyle = color;
            ctx.fill();

            ctx.restore();
        });
    }
});

// ---------------------------------------------------------
// PREENCHIMENTO DOS CONTROLES DE ANO, DATA E HORA
// ---------------------------------------------------------

async function fillBamVectorYears() {

    const yearSelect = document.getElementById("bamVectorYear");

    const response = await fetch(
        "/api/anos/BAM_WIND_U",
        {cache: "no-store"}
    );

    if (!response.ok) {
        throw new Error(`Erro ao consultar anos BAM: HTTP ${response.status}`);
    }

    const years = await response.json();

    yearSelect.innerHTML = "";

    years.forEach(year => {
        yearSelect.add(new Option(year, year));
    });

    if (years.length) {
        await fillBamVectorDates();
    }
}

async function fillBamVectorDates() {

    const year = document.getElementById("bamVectorYear").value;

    const dateSelect = document.getElementById("bamVectorDate");
    const hourSelect = document.getElementById("bamVectorHour");

    dateSelect.innerHTML = "";
    hourSelect.innerHTML = "";

    if (!year) return;

    const response = await fetch(
        `/api/datas/BAM_WIND_U/${year}`,
        {cache: "no-store"}
    );

    if (!response.ok) {
        throw new Error(`Erro ao consultar datas BAM: HTTP ${response.status}`);
    }

    const dates = await response.json();

    dates.forEach(date => {
        dateSelect.add(new Option(formatarData(date), date));
    });

    if (dates.length) {
        await fillBamVectorHours();
    }
}

async function fillBamVectorHours() {

    const year = document.getElementById("bamVectorYear").value;
    const date = document.getElementById("bamVectorDate").value;
    const level = document.getElementById("bamVectorLevel").value;

    const hourSelect = document.getElementById("bamVectorHour");

    hourSelect.innerHTML = "";

    if (!year || !date) return;

    const url =
        `/api/horas/BAM_WIND_U/${year}/${date}` +
        `?nivel=${encodeURIComponent(level)}`;

    const response = await fetch(url, {cache: "no-store"});

    if (!response.ok) {
        throw new Error(`Erro ao consultar horários BAM: HTTP ${response.status}`);
    }

    const hours = await response.json();

    hours.forEach(hour => {
        hourSelect.add(new Option(`${hour}:00 UTC`, hour));
    });
}

// ---------------------------------------------------------
// CARREGAR E DESENHAR OS VETORES
// ---------------------------------------------------------

async function addBamWindVectors() {

    const year = document.getElementById("bamVectorYear").value;
    const date = document.getElementById("bamVectorDate").value;
    const hour = document.getElementById("bamVectorHour").value;
    const level = document.getElementById("bamVectorLevel").value;
    const stride = document.getElementById("bamVectorStride").value;

    if (!year || !date || !hour) {
        alert("Selecione ano, data, horário e nível do vento BAM.");
        return;
    }

    const url =
        `/api/bam/wind_vectors/${year}/${date}/${hour}` +
        `?nivel=${encodeURIComponent(level)}` +
        `&stride=${encodeURIComponent(stride)}`;

    const response = await fetch(url, {cache: "no-store"});

    const payload = await response.json();

    if (!response.ok) {
        throw new Error(
            payload.erro ||
            `Erro HTTP ${response.status} ao obter vetores BAM.`
        );
    }

    if (!payload.features || !payload.features.length) {
        throw new Error("A API BAM não retornou vetores para esta seleção.");
    }

    // Remove a representação anterior.
    bamWindVectorLayer.clearLayers();

    // Camada Canvas com as setas.
    const canvasLayer = new BamWindCanvasLayer(payload.features);

    bamWindVectorLayer.addLayer(canvasLayer);

    // -----------------------------------------------------
    // Camada transparente para interação e tooltips.
    // Os pontos não aparecem visualmente.
    // -----------------------------------------------------

    const hitRenderer = L.canvas({padding: 0.5});

    const geojsonLayer = L.geoJSON(payload, {

        pointToLayer: (feature, latlng) => {

            return L.circleMarker(latlng, {
                renderer: hitRenderer,
                radius: 8,
                stroke: false,
                fill: true,
                fillColor: "#ffffff",
                fillOpacity: 0,
                interactive: true
            });
        },

        onEachFeature: (feature, layer) => {

            const p = feature.properties || {};

            const speed = Number(p.speed || 0);
            const speedKmh = speed * 3.6;
            const speedKnots = speed * 1.94384;

            const bearingTo = Number(p.bearing_to || 0);
            const directionFrom = Number(p.direction_from || 0);

            layer.bindTooltip(
                `<b>Vento BAM — ${level}</b><br>` +
                `Velocidade: ${speed.toFixed(1)} m/s<br>` +
                `Velocidade: ${speedKmh.toFixed(1)} km/h<br>` +
                `Velocidade: ${speedKnots.toFixed(1)} nós<br>` +
                `Direção para: ${bearingTo.toFixed(0)}°<br>` +
                `Direção de origem: ${directionFrom.toFixed(0)}°<br>` +
                `U: ${Number(p.u || 0).toFixed(1)} m/s | ` +
                `V: ${Number(p.v || 0).toFixed(1)} m/s`,
                {
                    direction: "top",
                    sticky: true
                }
            );
        }
    });

    bamWindVectorLayer.addLayer(geojsonLayer);

    if (!map.hasLayer(bamWindVectorLayer)) {
        bamWindVectorLayer.addTo(map);
    }

    console.log(
        `Vetores BAM carregados: ${payload.features.length}`,
        `Nível: ${level}`,
        `Espaçamento: ${stride}`
    );
}

// ---------------------------------------------------------
// CONTROLE DO MAPA
// ---------------------------------------------------------

function createBamVectorControl() {

    const control = L.control({position: "topright"});

    control.onAdd = function() {

        const div = L.DomUtil.create(
            "div",
            "leaflet-bar bam-vector-control"
        );

        div.style.cssText = `
            background:white;
            padding:8px;
            width:190px;
            line-height:1.5;
            font:12px Arial;
            box-shadow:0 1px 5px #777;
        `;

        div.innerHTML = `
            <div style="font-weight:bold;margin-bottom:5px">
                Vetores de vento BAM
            </div>

            <label>Nível atmosférico</label>

            <select id="bamVectorLevel"
                style="width:100%;margin-bottom:4px">
                <option value="surface">Superfície</option>
                <option value="1000hPa">1000 hPa</option>
                <option value="850hPa" selected>850 hPa</option>
                <option value="500hPa">500 hPa</option>
                <option value="200hPa">200 hPa</option>
            </select>

            <label>Ano / Data / Hora (UTC)</label>

            <select id="bamVectorYear"
                style="width:100%;margin-bottom:4px"></select>

            <select id="bamVectorDate"
                style="width:100%;margin-bottom:4px"></select>

            <select id="bamVectorHour"
                style="width:100%;margin-bottom:4px"></select>

            <label>Espaçamento dos vetores</label>

            <select id="bamVectorStride"
                style="width:100%;margin-bottom:6px">
                <option value="5">5 — muito denso</option>
                <option value="10">10 — denso</option>
                <option value="12">12 — intermediário</option>
                <option value="20" selected>20 — padrão</option>
                <option value="30">30 — espaçado</option>
                <option value="40">40 — pouco denso</option>
            </select>

            <button id="bamVectorAdd"
                type="button"
                style="width:100%">
                Atualizar vetores
            </button>

            <button id="bamVectorClear"
                type="button"
                style="width:100%;margin-top:4px">
                Remover vetores
            </button>

            <div style="
                margin-top:7px;
                padding-top:5px;
                border-top:1px solid #ddd;
                font-size:11px;
                color:#555">
                <b>Leitura:</b><br>
                A ponta indica para onde o vento sopra.<br>
                O comprimento indica a velocidade.
            </div>
        `;

        L.DomEvent.disableClickPropagation(div);
        L.DomEvent.disableScrollPropagation(div);

        return div;
    };

    control.addTo(map);

    document.getElementById("bamVectorYear")
        .addEventListener("change", () =>
            fillBamVectorDates().catch(console.error)
        );

    document.getElementById("bamVectorDate")
        .addEventListener("change", () =>
            fillBamVectorHours().catch(console.error)
        );

    document.getElementById("bamVectorLevel")
        .addEventListener("change", () =>
            fillBamVectorHours().catch(console.error)
        );

    document.getElementById("bamVectorAdd")
        .addEventListener("click", () =>
            addBamWindVectors().catch(error => {
                console.error(error);
                alert(error.message || "Não foi possível carregar os vetores BAM.");
            })
        );

    document.getElementById("bamVectorClear")
        .addEventListener("click", () =>
            bamWindVectorLayer.clearLayers()
        );

    fillBamVectorYears().catch(error =>
        console.error(
            "Não foi possível inicializar os controles dos vetores BAM:",
            error
        )
    );
}

createBamVectorControl();

init();








// ======================================================================================================
// Atualizado 29out2026 

// var map = L.map("map",{
//     center:[-15,-55],
//     zoom:4,
//     worldCopyJump:false,
//     maxBounds:[[-85,-180],[85,180]],
//     maxBoundsViscosity:1.0
// });

// // Painel exclusivo para as imagens GeoTIFF
// //
// // BASEMAPS
// //

// const osm = L.tileLayer(
//     "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
//     {
//         noWrap:true,
//         attribution:"© OpenStreetMap"
//     }
// );

// const googleSat = L.tileLayer(
//     "https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}",
//     {
//         noWrap:true,
//         attribution:"Google"
//     }
// );

// const esri = L.tileLayer(
//     "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
//     {
//         attribution:"Esri"
//     }
// );

// // // CARTO needs Key access.
// // const cartoDark = L.tileLayer(
// //     "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
// //     {
// //         attribution:"Carto"
// //     }
// // );

// // const cartoLight = L.tileLayer(
// //     "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
// //     {
// //         attribution:"Carto"
// //     }
// // );

// // Stadia Alidade Smooth — mapa claro
// const stadiaSmooth = L.tileLayer(
//     "https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png",
//     {
//         maxZoom: 20,
//         attribution:
//             '&copy; <a href="https://stadiamaps.com/attribution/">Stadia Maps</a> ' +
//             '&copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> ' +
//             '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
//     }
// );

// // Stadia Alidade Smooth Dark — mapa escuro
// const stadiaDark = L.tileLayer(
//     "https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png",
//     {
//         maxZoom: 20,
//         attribution:
//             '&copy; <a href="https://stadiamaps.com/attribution/">Stadia Maps</a> ' +
//             '&copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> ' +
//             '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
//     }
// );

// // Stamen Toner Lite — preto e branco
// const tonerLite = L.tileLayer(
//     "https://tiles.stadiamaps.com/tiles/stamen_toner_lite/{z}/{x}/{y}{r}.png",
//     {
//         maxZoom: 20,
//         attribution:
//             '&copy; <a href="https://stadiamaps.com/attribution/">Stadia Maps</a> ' +
//             '&copy; <a href="https://stamen.com/">Stamen Design</a> ' +
//             '&copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> ' +
//             '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
//     }
// );

// // OpenTopoMap — relevo e curvas de nível
// const openTopo = L.tileLayer(
//     "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
//     {
//         subdomains: ["a", "b", "c"],
//         maxZoom: 17,
//         attribution:
//             'Kartendaten: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, SRTM | ' +
//             'Kartendarstellung: &copy; <a href="https://opentopomap.org/">OpenTopoMap</a> (CC-BY-SA)'
//     }
// );


// // mapa inicial
// osm.addTo(map);



// window.activeChart = null;


// var layers=[]

// var municipiosLayer = L.layerGroup();

// var estadosLayer = L.layerGroup();

// var riosLayer = L.layerGroup();

// var brasilLayer = L.layerGroup();

// var gradeLayer = L.layerGroup();



// // timeline
// var timelineDates=[]
// var timelineLayer=null
// var timelineInterval=null

// // cache global
// var geotiffCache={}

// // pixel chart
// var pixelChart=null
// var clickLat=null
// var clickLon=null

// // timeline chart
// var timelineChart=null

// // Colormap cache
// var colormapCache = {}

// // Ponto clicado no mapa
// var clickLat=null
// var clickLon=null
// var clickMarker = null

// // CETESB
// var cetesbLayer = L.layerGroup().addTo(map)
// var selectedStation = null

// // Mapa
// const baseMaps = {

//     "OpenStreetMap": osm,

//     "Google Satélite": googleSat,

//     "ESRI World Imagery": esri,

//     // "Carto Dark": cartoDark,

//     // "Carto Light": cartoLight

//     "Stadia Alidade Smooth": stadiaSmooth,

//     "Stadia Alidade Smooth Dark": stadiaDark,

//     "Stamen Toner Lite": tonerLite,

//     "OpenTopoMap — Relevo": openTopo

// };

// const overlayMaps = {

//     "Municípios": municipiosLayer,

//     "Estados": estadosLayer,

//     "Rios": riosLayer,

//     "Estações CETESB": cetesbLayer,

//     "Limites Brasil": brasilLayer,

//     "Grade Lat/Lon": gradeLayer

// };

// var layerControl =
//     L.control.layers(
//         baseMaps,
//         overlayMaps,
//         {
//             collapsed:true
//         }
//     ).addTo(map);

// map.on("baselayerchange", function () {
//     // Recoloca as camadas GeoTIFF em primeiro plano
//     Object.values(layers).forEach(function (layer) {
//         if (layer && map.hasLayer(layer)) {
//             if (typeof layer.bringToFront === "function") {
//                 layer.bringToFront();
//             }
//         }
//     });
// });


// // CAMADAS DE OPÇÃO DO MAPA: ESTADOS, MUNICÍPIOS ...
// // fetch("/static/geojson/municipios.geojson")
// fetch("/static/geojson/geojs-100-mun.json")
// .then(r => r.json())
// .then(g => {

//     L.geoJSON(g,{
//         style:{
//             color:"#666",
//             weight:0.5,
//             fill:false
//         }
//     }).addTo(municipiosLayer);

// });

// // fetch("/static/geojson/estados.geojson")
// fetch("/static/geojson/estados.geojson")
// .then(r => r.json())
// .then(g => {

//     L.geoJSON(g,{
//         style:{
//             color:"#000",
//             weight:1,
//             fill:false
//         }
//     }).addTo(estadosLayer);

// });

// // Rios do arquivo origem ne_10m_rivers_lake_centerlines.geojson
// // do site https://www.quickmaptools.com/download-natural-earth/rivers_lake_centerlines
// // recortados para América do Sul
// // fetch("/static/geojson/rios_samerica.geojson")
// fetch("/static/geojson/rios_samerica.geojson")
// .then(r => r.json())
// .then(g => {

//     L.geoJSON(g,{
//         style:{
//             color:"#0ad7f1",
//             weight:2,
//             fill:false
//         }
//     }).addTo(riosLayer);

// });


// // fetch("/static/geojson/limites_brasil.geojson")
// fetch("/static/geojson/geoBoundaries-BRA-ADM2_simplified.geojson")
// .then(r => r.json())
// .then(g => {

//     L.geoJSON(g,{
//         style:{
//             color:"red",
//             weight:2,
//             fill:false
//         }
//     }).addTo(brasilLayer);

// });

// for(let lat=-60; lat<=15; lat+=5){

//     L.polyline(
//         [[lat,-90],[lat,-20]],
//         {
//             color:"#999",
//             weight:0.5,
//             opacity:0.6
//         }
//     ).addTo(gradeLayer);

// }

// for(let lon=-90; lon<=-20; lon+=5){

//     L.polyline(
//         [[-60,lon],[15,lon]],
//         {
//             color:"#999",
//             weight:0.5,
//             opacity:0.6
//         }
//     ).addTo(gradeLayer);

// }




// // Váriável global para o gráfico de comparação
// let compareChart = null;

// // Cores dos produtos no gráfico
// const COLORS = {

//     "O3":"blue",
//     "CO":"red",
//     "MP10":"purple",
//     "MP25":"brown",
//     "NO2":"orange",
//     "SO2":"green",

//     "AI":"darkviolet",

//     "CH4":"olive"
// };

// const LEGEND_ORDER = [

//     "CETESB O3",
//     "Sentinel-3AB AOD 550 nm (AOD)",
//     "GOES-16 AOD (AOD)",
//     "S5P O3",

//     "CETESB MP25",
//     "CETESB MP10",
//     "S5P AI",

//     "CETESB NO2",
//     "S5P NO2",

//     "CETESB SO2",
//     "S5P SO2",

//     "CETESB CO",
//     "S5P CO",

//     "S5P CH4"
// ];


// UNIDADES = {

//     "O3":"µg/m³",
//     "NO2":"µg/m³",
//     "SO2":"µg/m³",
//     "CO":"ppm",
//     "MP10":"µg/m³",
//     "MP25":"µg/m³"
// }

// // Rios 
// // Carrega os rios da base Natural Earth
// async function loadRios() {
//     try {
//         const response = await fetch(
//             "/static/geojson/rios_samerica.geojson"
//         );

//         if (!response.ok) {
//             throw new Error(
//                 `Erro HTTP ${response.status} ao carregar os rios`
//             );
//         }

//         const geojson = await response.json();

//         // Limpa dados anteriores, caso a função seja chamada novamente
//         riosLayer.clearLayers();

//         // Cria a camada vetorial
//         const riosGeoJSON = L.geoJSON(geojson, {
//             style: function (feature) {
//                 return {
//                     color: "#1687d9",
//                     weight: 1.4,
//                     opacity: 0.9
//                 };
//             }
//         });

//         // Adiciona as geometrias ao grupo já utilizado pelo controle
//         riosLayer.addLayer(riosGeoJSON);

//         console.log(
//             "Rios carregados com sucesso:",
//             geojson.features?.length ?? 0,
//             "feições"
//         );

//     } catch (error) {
//         console.error(
//             "Erro ao carregar os rios:",
//             error
//         );
//     }
// }

// // async function loadRios() {
// //     try {
// //         const response = await fetch(
// //             "/static/geo/rios_samerica.geojson"
// //         );

// //         if (!response.ok) {
// //             throw new Error(
// //                 `Erro HTTP ${response.status} ao carregar os rios`
// //             );
// //         }

// //         const geojson = await response.json();

// //         riosLayer.clearLayers();

// //         const riosGeoJSON = L.geoJSON(geojson, {
// //             style: {
// //                 color: "#1687d9",
// //                 weight: 1.2,
// //                 opacity: 0.85
// //             }
// //         });

// //         riosLayer.addLayer(riosGeoJSON);

// //         console.log(
// //             "Rios carregados:",
// //             geojson.features.length
// //         );

// //     } catch (error) {
// //         console.error(
// //             "Erro ao carregar a camada de rios:",
// //             error
// //         );
// //     }
// // }



// // ---------------------
// // async function init(){

// // let produtos = await (await fetch("/api/produtos")).json()

// // let p = document.getElementById("produto")

// // produtos.forEach(x=>{
// //     let o=document.createElement("option")
// //     o.value=x
// //     o.text=x
// //     p.add(o)
// // })

// // loadAnos()

// // // NOVO
// // loadCetesbStations()
// // }

// async function init() {

//     const produtos = await (
//         await fetch("/api/produtos")
//     ).json();

//     const select = document.getElementById("produto");

//     const nomes = {
//         "BAM_WIND_SPEED": "BAM - Velocidade do vento",
//         "BAM_WIND_DIRECTION": "BAM - Direção do vento",
//         "BAM_WIND_U": "BAM - Componente U",
//         "BAM_WIND_V": "BAM - Componente V"
//     };

//     produtos.forEach(x => {

//         const option = document.createElement("option");

//         option.value = x;
//         option.text = nomes[x] || x;

//         select.add(option);
//     });

//     atualizarSeletorNivel();

//     await loadAnos();

//     loadCetesbStations();
// }



// //----------------------

// async function compareSeries() {

//     if (!selectedStation) {
//         alert("Selecione uma estação CETESB");
//         return;
//     }

//     console.log(
//         "selectedStation=",
//         selectedStation
//     );

//     let cetesb = [];

//     document
//         .querySelectorAll(".cetesbGas:checked")
//         .forEach(cb => cetesb.push(cb.value));

//     let sat = [];

//     document
//         .querySelectorAll(".satGas:checked")
//         .forEach(cb => sat.push(cb.value));

//     let goes = [];

//     document
//         .querySelectorAll(".goesGas:checked")
//         .forEach(cb => goes.push(cb.value));

//     let s3b = [];

//     document
//         .querySelectorAll(".sentinel3Gas:checked")
//         .forEach(cb => s3b.push(cb.value));

//     console.log("cetesb=", cetesb);
//     console.log("sat=", sat);
//     console.log("Sentinel-3B=", s3b);
//     console.log("goes=", goes);

//     const start =
//         document.getElementById("startDate").value;

//     const end =
//         document.getElementById("endDate").value;

//     let url =
//         `/api/compare_series?station=${encodeURIComponent(selectedStation.codigo)}`;

//     cetesb.forEach(g => {
//         url += `&cetesb=${encodeURIComponent(g)}`;
//     });

//     sat.forEach(g => {
//         url += `&sat=${encodeURIComponent(g)}`;
//     });

//     goes.forEach(g => {
//         url += `&goes=${encodeURIComponent(g)}`;
//     });

//     s3b.forEach(g => {
//         url += `&s3b=${encodeURIComponent(g)}`;
//     });

//     url += `&start=${encodeURIComponent(start)}`;
//     url += `&end=${encodeURIComponent(end)}`;

//     console.log("URL=", url);
//     console.log("ANTES DO FETCH");

//     console.log("URL DA API =", url);
//     console.log("ORIGIN =", window.location.origin);


//     // =====================================================
//     // FETCH
//     // =====================================================

//     let resp;

//     try {

//         resp = await fetch(url, {
//             method: "GET",
//             cache: "no-store"
//         });

//     } catch (erro) {

//         console.error(
//             "ERRO REAL NO FETCH:",
//             erro
//         );

//         alert(
//             "Erro de comunicação com a API."
//         );

//         return;
//     }


//     console.log("FETCH TERMINOU");
//     console.log("STATUS=", resp.status);
//     console.log("OK=", resp.ok);


//     // =====================================================
//     // JSON
//     // =====================================================

//     let data;

//     try {

//         data = await resp.json();

//     } catch (erro) {

//         console.error(
//             "ERRO AO CONVERTER JSON:",
//             erro
//         );

//         alert(
//             "A API retornou uma resposta inválida."
//         );

//         return;
//     }


//     console.log("JSON RECEBIDO:", data);
//     console.log("SERIES:", data.series);


//     if (!resp.ok) {

//         console.error(
//             "ERRO HTTP:",
//             resp.status,
//             data
//         );

//         alert(
//             data.erro ||
//             `Erro HTTP ${resp.status}`
//         );

//         return;
//     }


//     if (data.erro) {

//         alert(data.erro);
//         return;
//     }


//     window.lastCompareData = data;


//     // =====================================================
//     // DESENHAR GRÁFICO
//     // =====================================================

//     try {

//         console.log(
//             "ANTES DE drawCompareChart()"
//         );

//         drawCompareChart(data);

//         console.log(
//             "DEPOIS DE drawCompareChart()"
//         );

//     } catch (erro) {

//         console.error(
//             "ERRO DENTRO DE drawCompareChart():",
//             erro
//         );

//         console.error(
//             "STACK:",
//             erro.stack
//         );

//         alert(
//             "A API respondeu corretamente, mas ocorreu um erro ao desenhar o gráfico. Veja o console."
//         );

//         return;
//     }
// }

// // ----------------------------------------------------

// async function loadCetesbStations(){

//     let stations = await (
//         await fetch("/api/cetesb/stations")
//     ).json();

//     let stationsWithData = await (
//         await fetch("/api/cetesb/stations_with_data")
//     ).json();

//     stationsWithData = new Set(stationsWithData);

//     const grouped = {};

//     stations.forEach(st => {

//         if(
//             st.latitude == null ||
//             st.longitude == null ||
//             isNaN(st.latitude) ||
//             isNaN(st.longitude)
//         ){
//             console.log("Estação inválida:", st);
//             return;
//         }

//         const key =
//             `${st.latitude}_${st.longitude}`;

//         if(!grouped[key])
//             grouped[key] = [];

//         grouped[key].push(st);

//     });

//     Object.values(grouped).forEach(group => {

//         const st0 = group[0];

//         const temDados = group.some(
//             st => stationsWithData.has(st.codigo)
//         );

//         let marker = L.circleMarker(
//             [st0.latitude, st0.longitude],
//             {
//                 radius: 7,
//                 color: "black",
//                 fillColor: temDados ? "yellow" : "gray",
//                 fillOpacity: 0.9
//             }
//         );

//         marker.addTo(cetesbLayer);

//         let popup = group.map(st => {

//             const ok =
//                 stationsWithData.has(st.codigo);

//             return `
//                 <div>
//                     <b>${st.nome}</b><br>
//                     Código: ${st.codigo}<br>
//                     CSV:
//                     <span style="
//                         color:${ok ? 'green' : 'red'};
//                         font-weight:bold;">
//                         ${ok ? 'SIM' : 'NÃO'}
//                     </span>
//                 </div>
//                 <hr>
//             `;

//         }).join("");

// // =========================================================
// // TOOLTIP AO PASSAR O MOUSE SOBRE A ESTAÇÃO
// // =========================================================

// const tooltipHtml =
//     group.map(st => {

//         return `
//             <div>
//                 <b>${st.nome}</b><br>
//                 Lat: ${Number(st.latitude).toFixed(6)}<br>
//                 Lon: ${Number(st.longitude).toFixed(6)}
//             </div>
//         `;

//     }).join("<hr style='margin:4px 0;'>");


//         marker.bindTooltip(
//             tooltipHtml,
//             {
//                 direction: "top",
//                 offset: [0, -8],
//                 sticky: true
//             }
//         );


//         // =========================================================
//         // POPUP EXISTENTE — MANTÉM O CLIQUE
//         // =========================================================

//         marker.bindPopup(popup);


//         // =========================================================
//         // SELEÇÃO DA ESTAÇÃO
//         // =========================================================

//         marker.on("click", function(){

//             if(group.length === 1){

//                 selectedStation = group[0];

//             } else {

//                 const comDados =
//                     group.find(
//                         st => stationsWithData.has(st.codigo)
//                     );

//                 selectedStation =
//                     comDados || group[0];
//             }

//             console.log(
//                 "Estação selecionada:",
//                 selectedStation.codigo
//             );
//         });
//     });
// }

// // ---------------------

// // async function loadAnos() {

// //     const produto = document.getElementById("produto").value;

// //     const selectAno = document.getElementById("ano");

// //     selectAno.innerHTML = "";

// //     if (!produto) {
// //         return;
// //     }

// //     const anos = await (
// //         await fetch(`/api/anos/${produto}`)
// //     ).json();

// //     anos.forEach(ano => {

// //         const option = document.createElement("option");

// //         option.value = ano;
// //         option.text = ano;

// //         selectAno.add(option);

// //     });

// //     if (anos.length > 0) {

// //         await loadDatas();

// //     }
// // }

// async function loadAnos() {

//     const produto =
//         document.getElementById("produto").value;

//     const selectAno =
//         document.getElementById("ano");

//     selectAno.innerHTML = "";

//     document.getElementById("data").innerHTML = "";
//     document.getElementById("hora").innerHTML = "";

//     document.getElementById("horaContainer").style.display = "none";

//     atualizarSeletorNivel();

//     if (!produto) return;

//     const anos = await (
//         await fetch(`/api/anos/${encodeURIComponent(produto)}`)
//     ).json();

//     anos.forEach(ano => {

//         const option = document.createElement("option");

//         option.value = ano;
//         option.text = ano;

//         selectAno.add(option);
//     });

//     if (anos.length > 0) {
//         await loadDatas();
//     }
// }

// // ---------------------

// // async function loadDatas() {

// //     const produto = document.getElementById("produto").value;
// //     const ano = document.getElementById("ano").value;

// //     const selectData = document.getElementById("data");

// //     selectData.innerHTML = "";

// //     if (!produto || !ano) {
// //         return;
// //     }

// //     const datas = await (
// //         await fetch(`/api/datas/${produto}/${ano}`)
// //     ).json();

// //     datas.forEach(data => {

// //         const option = document.createElement("option");

// //         option.value = data;
// //         option.text = formatarData(data);

// //         selectData.add(option);

// //     });

// //     if (datas.length > 0) {

// //         await loadHoras();

// //     }
// // }


// async function loadDatas() {

//     const produto =
//         document.getElementById("produto").value;

//     const ano =
//         document.getElementById("ano").value;

//     const selectData =
//         document.getElementById("data");

//     selectData.innerHTML = "";

//     document.getElementById("hora").innerHTML = "";
//     document.getElementById("horaContainer").style.display = "none";

//     if (!produto || !ano) return;

//     const datas = await (
//         await fetch(
//             `/api/datas/${encodeURIComponent(produto)}/${encodeURIComponent(ano)}`
//         )
//     ).json();

//     datas.forEach(data => {

//         const option = document.createElement("option");

//         option.value = data;
//         option.text = formatarData(data);

//         selectData.add(option);
//     });

//     if (datas.length > 0) {
//         await loadHoras();
//     }
// }

// // ---------------------


// // async function loadHoras() {

// //     const produto = document.getElementById("produto").value;
// //     const ano = document.getElementById("ano").value;
// //     const data = document.getElementById("data").value;

// //     const horaContainer =
// //         document.getElementById("horaContainer");

// //     const selectHora =
// //         document.getElementById("hora");

// //     selectHora.innerHTML = "";

// //     horaContainer.style.display = "none";

// //     if (!produto || !ano || !data) {
// //         return;
// //     }

// //     const horas = await (
// //         await fetch(
// //             `/api/horas/${produto}/${ano}/${data}`
// //         )
// //     ).json();

// //     /*
// //      * Se existem horários, mostra o campo.
// //      */

// //     if (horas.length > 0) {

// //         horaContainer.style.display = "block";

// //         horas.forEach(hora => {

// //             const option =
// //                 document.createElement("option");

// //             option.value = hora;
// //             option.text = hora;

// //             selectHora.add(option);

// //         });

// //     }
// // }


// async function loadHoras() {

//     const produto =
//         document.getElementById("produto").value;

//     const ano =
//         document.getElementById("ano").value;

//     const data =
//         document.getElementById("data").value;

//     const horaContainer =
//         document.getElementById("horaContainer");

//     const selectHora =
//         document.getElementById("hora");

//     selectHora.innerHTML = "";
//     horaContainer.style.display = "none";

//     if (!produto || !ano || !data) return;

//     let url =
//         `/api/horas/${encodeURIComponent(produto)}/${ano}/${data}`;

//     if (isBamProduct(produto)) {

//         const nivel = getNivelSelecionado();

//         url += `?nivel=${encodeURIComponent(nivel)}`;
//     }

//     const horas = await (
//         await fetch(url)
//     ).json();

//     if (horas.length > 0) {

//         horaContainer.style.display = "block";

//         horas.forEach(hora => {

//             const option = document.createElement("option");

//             option.value = hora;
//             option.text = hora;

//             selectHora.add(option);
//         });
//     }
// }


// // ---------------------
// function isBamProduct(produto) {

//     return [
//         "BAM_WIND_SPEED",
//         "BAM_WIND_DIRECTION",
//         "BAM_WIND_U",
//         "BAM_WIND_V"
//     ].includes(produto);
// }

// // ---------------------
// function atualizarSeletorNivel() {

//     const produto =
//         document.getElementById("produto").value;

//     const container =
//         document.getElementById("nivelContainer");

//     if (!container) return;

//     container.style.display =
//         isBamProduct(produto) ? "block" : "none";
// }

// // ---------------------
// function getNivelSelecionado() {

//     const select =
//         document.getElementById("nivel");

//     return select ? select.value : "";
// }



// // ---------------------
// async function loadColormap(product){

// if(colormapCache[product]){
// return colormapCache[product]
// }

// const response = await fetch(`/api/colormap/${product}`)
// let cmap = await response.json()

// colormapCache[product] = cmap

// return cmap
// }


// function selectStation(codigo){

//     fetch("/api/cetesb/stations")
//     .then(r => r.json())
//     .then(stations => {

//         const st = stations.find(
//             s => s.codigo === codigo
//         );

//         if(st){

//             selectedStation = st;

//             console.log(
//                 "Estação selecionada:",
//                 st.codigo,
//                 st.nome
//             );

//             alert(
//                 `Selecionada: ${st.codigo} - ${st.nome}`
//             );
//         }
//     });

// }


// function markerToChartJS(marker)
// {
//     const map = {

//         "*": "star",

//         "^": "triangle",

//         "D": "rectRot",

//         "s": "rect",

//         "P": "crossRot",

//         "circle": "circle"
//     };

//     return map[marker] || "circle";
// }


// //-------------------

// function showPanel(id){
//     document.getElementById("comparePanel").style.display = "none";
//     document.getElementById("timelinePanel").style.display = "none";
//     document.getElementById(id).style.display = "block";
// }

// // function showPanel(panel) {
// //     document.getElementById("comparePanel").style.display = panel === "compare" ? "block" : "none";
// //     document.getElementById("timelinePanel").style.display = panel === "timeline" ? "block" : "none";
// // }

// //----------------- 

// function createLegend(cmap, nome, layer){

// let div = document.createElement("div")
// div.className = "legendItem"

// const colors = cmap.colors.join(", ")

// div.innerHTML = `
// <div style="display:flex;justify-content:space-between;align-items:center;">
// <b>${nome}</b>
// <button class="removeBtn">❌</button>
// </div>

// <div style="width:100%;height:12px;
// background:linear-gradient(to right, ${colors});
// border:1px solid black;"></div>

// <div style="display:flex;justify-content:space-between;font-size:10px">
// <span>${cmap.vmin}</span>
// <span>${cmap.vmax}</span>
// </div>

// <div style="font-size:10px;text-align:right;">
// ${cmap.unit || ""}
// </div>

// <div style="margin-top:5px;">
// Opacidade:
// <input type="range" min="0" max="1" step="0.05" value="1" class="opacitySlider">
// </div>
// `

// // --------------------
// // REMOVER CAMADA
// // --------------------
// div.querySelector(".removeBtn").onclick = function(){

//     map.removeLayer(layer)
//     layers = layers.filter(l => l !== layer)
//     div.remove()
// }

// // --------------------
// // OPACIDADE
// // --------------------
// div.querySelector(".opacitySlider").oninput = function(e){

//     let value = parseFloat(e.target.value)

//     // mostra valor ao passar o mouse
//     e.target.title = value

//     // aplica opacidade
//     if(layer.setOpacity){
//         layer.setOpacity(value)
//     }

//     if(layer.setStyle){
//         layer.setStyle({opacity:value, fillOpacity:value})
//     }

// }

// document.getElementById("legendPanel").appendChild(div)

// return div
// }


// //----------------------
// // Seta cor para o gráfico
// function getSeriesColor(name){

//     if(name.includes("O3")) return "blue";

//     if(name.includes("CO")) return "red";

//     if(name.includes("MP10")) return "purple";

//     if(name.includes("MP25")) return "brown";

//     if(name.includes("NO2")) return "orange";

//     if(name.includes("SO2")) return "green";

//     if(name.includes("AI")) return "darkviolet";

//     if(name.includes("CH4")) return "olive";

//     if(name.includes("Sentinel-3B")) return "#008B8B";

//     if(name.includes("GOES-16")) return "#8B4513";

//     return "black";
// }


// // ---------------------

// // async function getGeoTiff(produto, data, hora = "") {

// //     // =====================================================
// //     // CACHE
// //     // =====================================================

// //     let key = produto + "_" + data;

// //     if (produto === "goes_aod" && hora) {

// //         key += "_" + hora.replace(/:/g, "");
// //     }

// //     if (geotiffCache[key]) {

// //         return geotiffCache[key];
// //     }

// //     // =====================================================
// //     // ANO
// //     // =====================================================

// //     let ano = data.substring(0, 4);

// //     // =====================================================
// //     // URL
// //     // =====================================================

// //     let url;

// //     if (produto === "goes_aod" && hora) {

// //         url =
// //             "/geotiff/" +
// //             produto +
// //             "/" +
// //             ano +
// //             "/" +
// //             data +
// //             "/" +
// //             hora;

// //     } else {

// //         url =
// //             "/geotiff/" +
// //             produto +
// //             "/" +
// //             ano +
// //             "/" +
// //             data;
// //     }

// //     console.log("GeoTIFF URL:", url);

// //     // =====================================================
// //     // DOWNLOAD
// //     // =====================================================

// //     let response = await fetch(url);

// //     if (!response.ok) {

// //         throw new Error(
// //             "Erro ao carregar GeoTIFF: " +
// //             response.status +
// //             " - " +
// //             url
// //         );
// //     }

// //     let arrayBuffer =
// //         await response.arrayBuffer();

// //     let georaster =
// //         await parseGeoraster(arrayBuffer);

// //     // =====================================================
// //     // CACHE
// //     // =====================================================

// //     geotiffCache[key] = georaster;

// //     return georaster;
// // }


// async function getGeoTiff(produto, data, hora = "", nivel = "") {

//     const ano = data.substring(0, 4);

//     let key = `${produto}_${data}`;

//     if (hora) {
//         key += `_${hora.replace(/:/g, "")}`;
//     }

//     if (isBamProduct(produto)) {
//         key += `_${nivel}`;
//     }

//     if (geotiffCache[key]) {
//         return geotiffCache[key];
//     }

//     let url;

//     if (isBamProduct(produto)) {

//         if (!hora || !nivel) {
//             throw new Error(
//                 "Para carregar o BAM, selecione horário e nível atmosférico."
//             );
//         }

//         url =
//             `/geotiff/${produto}/${ano}/${data}/${hora}` +
//             `?nivel=${encodeURIComponent(nivel)}`;

//     } else if (produto === "goes_aod" && hora) {

//         url =
//             `/geotiff/${produto}/${ano}/${data}/${hora}`;

//     } else {

//         url =
//             `/geotiff/${produto}/${ano}/${data}`;
//     }

//     console.log("GeoTIFF URL:", url);

//     const response = await fetch(url);

//     if (!response.ok) {

//         const mensagem = await response.text();

//         throw new Error(
//             `Erro ao carregar GeoTIFF (${response.status}): ${mensagem}`
//         );
//     }

//     const arrayBuffer = await response.arrayBuffer();

//     const georaster = await parseGeoraster(arrayBuffer);

//     geotiffCache[key] = georaster;

//     return georaster;
// }


// // ---------------------

// // async function addLayer() {

// //     const produto =
// //         document.getElementById("produto").value;

// //     const data =
// //         document.getElementById("data").value;

// //     let hora = "";

// //     // =====================================================
// //     // GOES-AOD possui horário
// //     // =====================================================

// //     if (produto === "goes_aod") {

// //         hora =
// //             document.getElementById("hora").value;

// //         if (!hora) {

// //             alert(
// //                 "Selecione o horário do GOES-AOD."
// //             );

// //             return;
// //         }
// //     }

// //     // =====================================================
// //     // Nome da camada
// //     // =====================================================

// //     let nome =
// //         produto + " " + data;

// //     if (hora) {

// //         nome += " " + hora;
// //     }

// //     // =====================================================
// //     // Verificar duplicidade
// //     // =====================================================

// //     if (layers.find(l => l.nome === nome)) {

// //         alert("Camada já carregada");

// //         return;
// //     }

// //     // =====================================================
// //     // Colormap
// //     // =====================================================

// //     let cmap =
// //         await loadColormap(produto);

// //     // =====================================================
// //     // GeoTIFF
// //     // =====================================================

// //     let georaster =
// //         await getGeoTiff(
// //             produto,
// //             data,
// //             hora
// //         );

// //     // =====================================================
// //     // Criar camada
// //     // =====================================================

// //     let layer =
// //         createRasterLayer(
// //             georaster,
// //             cmap
// //         );

// //     layer.nome = nome;
// //     layer.cmap = cmap;

// //     layer.addTo(map);

// //     layers.push(layer);

// //     // =====================================================
// //     // Legenda
// //     // =====================================================

// //     createLegend(
// //         cmap,
// //         nome,
// //         layer
// //     );
// // }


// async function addLayer() {

//     try {

//         const produto =
//             document.getElementById("produto").value;

//         const data =
//             document.getElementById("data").value;

//         if (!produto || !data) {
//             alert("Selecione produto e data.");
//             return;
//         }

//         let hora = "";
//         let nivel = "";

//         if (produto === "goes_aod") {

//             hora = document.getElementById("hora").value;

//             if (!hora) {
//                 alert("Selecione o horário do GOES-AOD.");
//                 return;
//             }
//         }

//         if (isBamProduct(produto)) {

//             hora = document.getElementById("hora").value;
//             nivel = getNivelSelecionado();

//             if (!hora) {
//                 alert("Selecione o horário do BAM.");
//                 return;
//             }

//             if (!nivel) {
//                 alert("Selecione o nível atmosférico.");
//                 return;
//             }
//         }

//         let nome = `${produto} ${data}`;

//         if (hora) {
//             nome += ` ${hora}`;
//         }

//         if (nivel) {
//             nome += ` ${nivel}`;
//         }

//         if (layers.find(l => l.nome === nome)) {
//             alert("Camada já carregada.");
//             return;
//         }

//         const cmap = await loadColormap(produto);

//         const georaster = await getGeoTiff(
//             produto,
//             data,
//             hora,
//             nivel
//         );

//         const layer = createRasterLayer(
//             georaster,
//             cmap
//         );

//         layer.nome = nome;
//         layer.cmap = cmap;

//         layer.addTo(map);

//         layers.push(layer);

//         createLegend(
//             cmap,
//             nome,
//             layer
//         );

//     } catch (erro) {

//         console.error("Erro ao adicionar camada:", erro);

//         alert(
//             "Não foi possível adicionar a camada:\n" +
//             erro.message
//         );
//     }
// }

// // ---------------------

// function createRasterLayer(georaster,cmap){

// return new GeoRasterLayer({

// georaster:georaster,
// opacity:0.7,
// resolution:128,
// wrapX:false,
// //pane: "rasterPane",

// pixelValuesToColorFn:function(pixelValues){

// let v = pixelValues[0]

// // -------------------------
// // BINÁRIO
// // -------------------------
// if(cmap.type === "binary"){

//     if(v === 0 || v === undefined) return null

//     return "#000000"
// }

// // -------------------------
// // CONTÍNUO
// // -------------------------
// if(v === cmap.nodata || v === undefined) return null

// let ratio = (v - cmap.vmin) / (cmap.vmax - cmap.vmin)
// ratio = Math.max(0, Math.min(1, ratio))

// return chroma.scale(cmap.colors)(ratio).hex()

// }

// })
// }

// // ---------------------
// // async function loadTimeline(){

// // let produto=document.getElementById("produto").value
// // let start=document.getElementById("startDate").value
// // let end=document.getElementById("endDate").value

// // if(!start || !end){
// // alert("Selecione data inicial e final")
// // return
// // }

// async function loadTimeline() {

//     const produto =
//         document.getElementById("produto").value;

//     if (isBamProduct(produto)) {

//         alert(
//             "A timeline temporal do BAM ainda não está habilitada. " +
//             "Utilize Adicionar camada para visualizar os campos de vento."
//         );

//         return;
//     }


// start=start.replaceAll("-","")
// end=end.replaceAll("-","")

// timelineDates=await (await fetch(
// "/api/datas_interval/"+produto+"/"+start+"/"+end
// )).json()

// let slider=document.getElementById("timeSlider")
// slider.max=timelineDates.length-1
// slider.value=0

// updateTimeline()
// }

// // ---------------------

// async function preloadNext(produto,index){

// let next = index + 1

// if(next >= timelineDates.length) return

// let data = timelineDates[next]

// await getGeoTiff(produto,data)
// }

// async function updateTimeline(){

// if(timelineDates.length===0) return

// let produto = document.getElementById("produto").value
// let slider = document.getElementById("timeSlider")

// let index = parseInt(slider.value)
// let data = timelineDates[index]

// document.getElementById("timeLabel").innerHTML = data

// // remove layer anterior
// if(timelineLayer){
// map.removeLayer(timelineLayer)
// timelineLayer = null
// }

// // carrega dados
// let georaster = await getGeoTiff(produto,data)
// let cmap = await loadColormap(produto)

// // cria layer
// timelineLayer = createRasterLayer(georaster,cmap)
// timelineLayer.georaster = georaster

// timelineLayer.addTo(map)

// // 🔥 FORÇA render REAL
// await new Promise(resolve => {
// requestAnimationFrame(() => {
// timelineLayer.redraw()

// // pequeno delay garante pintura na tela
// setTimeout(resolve, 100)
// })
// })

// await preloadNext(produto,index)

// }


// // ---------------------

// async function playTimeline(){

// stopTimeline()

// // let speed = parseInt(document.getElementById("speedSlider")?.value) || 500

// let speed = Math.max(800, parseInt(document.getElementById("speedSlider")?.value) || 800)

// //let speed = Math.max(900, parseInt(...) || 900)

// let slider = document.getElementById("timeSlider")

// timelineInterval = true  // flag

// while(timelineInterval){

// let i = parseInt(slider.value)

// if(i >= timelineDates.length - 1){
// stopTimeline()
// break
// }

// // avança
// slider.value = i + 1

// // 🔥 AGORA ESPERA CARREGAR
// await updateTimeline()

// // 🔥 espera tempo entre frames
// await new Promise(r => setTimeout(r, speed))

// }

// }

// //----------------------

// function stopTimeline(){
// timelineInterval = false
// }

// //

// function createPixelChart(values, cmap, produto){

// // function createTimelineChart(values, cmap, produto){


// //let ctx=document.getElementById("pixelChart").getContext("2d")

// let ctx =
// document.getElementById("timelineChart")
// .getContext("2d")

// // if(pixelChart){
// // pixelChart.destroy()
// // }

// if(timelineChart){
// timelineChart.destroy()
// }

// let title = cmap.title || produto
// let shortName = cmap.short_name || produto
// let unit = cmap.unit || ""
// let description = cmap.description || ""


// if(window.timelineChart)
// {
//     window.timelineChart.destroy();
// }

// // timelineChart=new Chart(ctx,{
// window.timelineChart = new Chart(ctx,{
// type:"line",


// data:{
// labels: timelineDates,
// datasets:[{
// label: shortName,
// data:values,
// borderWidth:2,
// fill:false
// }]
// },

// options:{
// responsive:true,
// maintainAspectRatio:false,

// plugins:{
// title:{
// display:true,
// text:title
// },
// subtitle:{
// display:true,
// text:`Lat: ${clickLat.toFixed(3)} | Lon: ${clickLon.toFixed(3)}`
// },
// tooltip:{
// enabled:true,
// mode:'nearest',
// intersect:false,  
// callbacks:{
// label:function(context){
// return context.parsed.y+" "+unit
// },
// afterBody:function(){
// return description
// }
// }
// }
// },

// scales:{
//     y:{
//     min:cmap.vmin,
//     max:cmap.vmax,
//     title:{
//     display:true,
//     text: unit ? `Value (${unit})` : "Value"
//     }
//     },

//     // Incluído configuração para y2 em 14/ago/2026
//     y2:{
//     min:cmap.vmin,
//     max:cmap.vmax,
//     title:{
//     display:true,
//     text: unit ? `Value (${unit})` : "Value"
//     }
//     }

// }
// }

// })
// }

// // ---------------------
// async function buildPixelSeries(){

// if(timelineDates.length===0){
// alert("Carregue a timeline primeiro")
// return
// }

// let produto=document.getElementById("produto").value
// let values=[]

// for(let data of timelineDates){
// let georaster=await getGeoTiff(produto,data)

// let v=getPixelValue({georaster},clickLat,clickLon)
// values.push(v)
// }

// let cmap = await loadColormap(produto)

// // document.getElementById("pixelChart").style.display = "none";
// // document.getElementById("timelineChart").style.display = "block";

// document.getElementById(
//     "timelinePanel"
// ).style.display="block";

// createPixelChart(values,cmap,produto)

// }

// // ---------------------

// function getPixelValue(layer,lat,lng){

// let r=layer.georaster

// let col=Math.floor((lng-r.xmin)/r.pixelWidth)
// let row=Math.floor((r.ymax-lat)/r.pixelHeight)

// if(row<0||col<0||row>=r.height||col>=r.width){
// return null
// }

// return r.values[0][row][col]
// }

// //----------------------

// function sanitizeCoord(v)
// {
//     let sinal = v < 0 ? "n" : "";

//     return sinal +
//         Math.abs(v)
//         .toFixed(2)
//         .replace(".", "p");
// }

// //---------------------

// function getCompareFilename(ext)
// {
//     let st =
//         selectedStation || {};

//     let codigo =
//         st.codigo || "sem_codigo";

//     let nome =
//         (st.nome || "sem_nome")
//         .replace(/\s+/g, "_")
//         .replace(/[^\w]/g, "");

//     let start =
//         (document.getElementById("startDate").value || "")
//         .replaceAll("-", "");

//     let end =
//         (document.getElementById("endDate").value || "")
//         .replaceAll("-", "");

//     return `cetesb_${codigo}_${nome}_Sentinel5P_${start}_${end}.${ext}`;
// }

// //---------------------

// function getTimelineFilename(ext)
// {
//     let produto =
//         document.getElementById("produto").value || "produto";

//     let lat =
//         sanitizeCoord(clickLat);

//     let lon =
//         sanitizeCoord(clickLon);

//     let start =
//         (document.getElementById("startDate").value || "")
//         .replaceAll("-", "");

//     let end =
//         (document.getElementById("endDate").value || "")
//         .replaceAll("-", "");

//     return `timeseries_${produto}_${lat}_${lon}_${start}_${end}.${ext}`;
// }

// //---------------------

// function getExportFilename(ext)
// {
//     //
//     // COMPARE PANEL
//     //
//     if(window.activeChartType === "compare")
//     {
//         if(!window.lastCompareData)
//             return "comparacao." + ext;

//         let codigo =
//             window.lastCompareData.station.codigo;

//         let nome =
//             window.lastCompareData.station.nome
//             .replaceAll(" ", "_")
//             .replaceAll("/", "_");

//         let ini =
//             window.lastCompareData.start
//             .replaceAll("-", "");

//         let fim =
//             window.lastCompareData.end
//             .replaceAll("-", "");

//         return
//             `cetesb_${codigo}_${nome}_Sentinel5P_${ini}_${fim}.${ext}`;
//     }

//     //
//     // TIMELINE
//     //
//     let produto =
//         document.getElementById("produto").value;

//     let ini =
//         document.getElementById("startDate")
//         .value
//         .replaceAll("-", "");

//     let fim =
//         document.getElementById("endDate")
//         .value
//         .replaceAll("-", "");

//     let lat =
//         sanitizeCoord(clickLat);

//     let lon =
//         sanitizeCoord(clickLon);

//     return
//         `timeseries_${produto}_${lat}_${lon}_${ini}_${fim}.${ext}`;
// }

// //--------------------

// function downloadChartPNG(tipo)
// {
//     let chart =
//         tipo === "compare"
//         ? window.compareChart
//         : window.timelineChart;

//     if(!chart){
//         alert("Nenhum gráfico disponível");
//         return;
//     }

//     let nome =
//         tipo === "compare"
//         ? getCompareFilename("png")
//         : getTimelineFilename("png");

//     let a = document.createElement("a");
//     a.href = chart.toBase64Image();
//     a.download = nome;
//     a.click();
// }

// // ---------------------

// function downloadChartJPG(tipo)
// {
//     let canvas =
//         tipo === "compare"
//         ? document.getElementById("pixelChart")
//         : document.getElementById("timelineChart");

//     if(!canvas)
//     {
//         alert("Canvas não encontrado");
//         return;
//     }

//     let nome =
//         tipo === "compare"
//         ? getCompareFilename("jpg")
//         : getTimelineFilename("jpg");

//     let tempCanvas =
//         document.createElement("canvas");

//     tempCanvas.width =
//         canvas.width;

//     tempCanvas.height =
//         canvas.height;

//     let ctx =
//         tempCanvas.getContext("2d");

//     ctx.fillStyle = "#FFFFFF";

//     ctx.fillRect(
//         0,
//         0,
//         tempCanvas.width,
//         tempCanvas.height
//     );

//     ctx.drawImage(canvas,0,0);

//     let url =
//         tempCanvas.toDataURL(
//             "image/jpeg",
//             0.95
//         );

//     let a =
//         document.createElement("a");

//     a.href = url;

//     a.download = nome;

//     a.click();
// }


// // ---------------------

// // =========================================================
// // Redimensionamento automático dos gráficos
// // =========================================================

// function observeChartResize(panelId, chart) {

//     const panel =
//         document.getElementById(panelId);

//     if (!panel || !chart) {
//         return;
//     }

//     const observer =
//         new ResizeObserver(() => {

//             chart.resize();

//         });

//     observer.observe(panel);

//     return observer;
// }


// // ---------------------

// function toggleTimeline(){

//     let panel =
//         document.getElementById("timelinePanel");

//     if(
//         panel.style.display === "none" ||
//         panel.style.display === ""
//     ){

//         panel.style.display = "flex";

//     } else {

//         panel.style.display = "none";
//     }

//     if (window.timelineChart) {

//         setTimeout(() => {

//             window.timelineChart.resize();

//         }, 100);
//     }

//     map.invalidateSize();
// }

// // ---------------------

// function downloadCSV(tipo)
// {
//     let chart =
//         tipo === "compare"
//         ? window.compareChart
//         : window.timelineChart;

//     if(!chart)
//     {
//         alert("Nenhum gráfico disponível");
//         return;
//     }

//     let csv = "";

//     if(tipo === "compare" &&
//        window.lastCompareData)
//     {
//         csv +=
//             `Estacao;${window.lastCompareData.station.codigo} - ${window.lastCompareData.station.nome}\n`;

//         csv +=
//             `Periodo;${window.lastCompareData.start} a ${window.lastCompareData.end}\n\n`;
//     }

//     if(tipo === "timeline")
//     {
//         csv +=
//             `Latitude;${clickLat}\n`;

//         csv +=
//             `Longitude;${clickLon}\n`;

//         csv += "\n";
//     }

//     csv += "Data";

//     chart.data.datasets.forEach(ds =>
//     {
//         csv += ";" + ds.label;
//     });

//     csv += "\n";

//     chart.data.labels.forEach((data, idx)=>
//     {
//         csv += data;

//         chart.data.datasets.forEach(ds =>
//         {
//             let valor = ds.data[idx];

//             csv += ";" +
//                 (valor != null ? valor : "");
//         });

//         csv += "\n";
//     });

//     let blob =
//         new Blob(
//             [csv],
//             {
//                 type:
//                 "text/csv;charset=utf-8;"
//             }
//         );

//     let url =
//         URL.createObjectURL(blob);

//     let a =
//         document.createElement("a");

//     a.href = url;

//     a.download =
//         tipo === "compare"
//         ? getCompareFilename("csv")
//         : getTimelineFilename("csv");

//     a.click();

//     URL.revokeObjectURL(url);
// }

// // ---------------------

// function closeChart(){
// document.getElementById("comparePanel").style.display="none"
// }

// // ---------------------

// function closeCompareChart()
// {
//     document.getElementById(
//         "comparePanel"
//     ).style.display="none";
// }


// // ---------------------

// function closeTimelineChart()
// {
//     document.getElementById(
//         "timelinePanel"
//     ).style.display="none";
// }

// // ---------------------

// map.on("click", async function(e){

// clickLat = e.latlng.lat
// clickLon = e.latlng.lng

// // remove marcador anterior
// if(clickMarker){
//     map.removeLayer(clickMarker)
// }

// // cria novo marcador
// clickMarker = L.marker([clickLat, clickLon]).addTo(map)

// // popup opcional
// clickMarker.bindPopup(
//     `Lat: ${clickLat.toFixed(4)}<br>Lon: ${clickLon.toFixed(4)}`
// ).openPopup()

// // gera gráfico
// // await buildPixelSeries()
// if (!isBamProduct(
//     document.getElementById("produto").value
// )) {
//     await buildPixelSeries();
// }

// })


// let lastTime = 0

// map.on("mousemove", function(e){

// let lat = e.latlng.lat
// let lng = e.latlng.lng

// let txt = `Lat: ${lat.toFixed(3)} Lon: ${lng.toFixed(3)}<br>`

// let now = Date.now()

// if(now - lastTime > 50){

// lastTime = now

// // =========================
// // CAMADAS (addLayer)
// // =========================
// layers.forEach(layer => {

// if(!layer.options || !layer.options.georaster) return

// let v = getPixelValue(
// {georaster: layer.options.georaster},
// lat,
// lng
// )

// if(v !== null && v !== -9999){
// txt += `${layer.nome}: ${v}<br>`
// }

// })

// // =========================
// // TIMELINE
// // =========================
// if(timelineLayer && timelineLayer.options.georaster){

// let produto = document.getElementById("produto").value

// let v = getPixelValue(
// {georaster: timelineLayer.options.georaster},
// lat,
// lng
// )

// if(v !== null && v !== -9999){
// txt += `${produto} (timeline): ${v}<br>`
// }

// }

// }

// document.getElementById("pixelValues").innerHTML = txt

// })

// //---------------------

// function dragElement(elmnt){

//     let pos1=0,pos2=0,pos3=0,pos4=0

//     let header = elmnt.querySelector(".chartHeader");

//     if(!header) return; // proteção importante

//     header.onmousedown = dragMouseDown;

//     function dragMouseDown(e){
//         e.preventDefault();
//         pos3 = e.clientX;
//         pos4 = e.clientY;
//         document.onmouseup = closeDrag;
//         document.onmousemove = drag;
//     }

//     function drag(e){
//         e.preventDefault();
//         pos1 = pos3 - e.clientX;
//         pos2 = pos4 - e.clientY;
//         pos3 = e.clientX;
//         pos4 = e.clientY;

//         elmnt.style.top = (elmnt.offsetTop - pos2) + "px";
//         elmnt.style.left = (elmnt.offsetLeft - pos1) + "px";
//     }

//     function closeDrag(){
//         document.onmouseup = null;
//         document.onmousemove = null;
//     }
// }

// //---------------------

// function formatDateBR(dateStr)
// {
//     let p = dateStr.split("-");

//     return `${p[2]}/${p[1]}/${p[0]}`;
// }

// function formatarData(data) {

//     if (data.length !== 8) {
//         return data;
//     }

//     return (
//         data.substring(6, 8) + "/" +
//         data.substring(4, 6) + "/" +
//         data.substring(0, 4)
//     );
// }


// function markerToChartJS(marker)
// {
//     const markers = {

//         "*": "star",

//         "^": "triangle",

//         "D": "rectRot",

//         "s": "rect",

//         "P": "crossRot",

//         "circle": "circle"
//     };

//     return markers[marker] || "circle";
// }

// //---------------------

// function openComparePanel()
// {
//     document.getElementById("comparePanel").style.display =
//         "block";
// }


// //---------------------

// function openTimelinePanel()
// {
//     document.getElementById("timelinePanel").style.display =
//         "block";
// }

// // --------------------

// // =========================================================
// // CRIA O SÍMBOLO ÚNICO DA LEGENDA
// // Ex.:
// // CETESB      = ●──
// // Sentinel-5P = ■--
// // GOES        = ●--
// // =========================================================

// function createLegendSymbol(dataset) {

//     const width = 36;
//     const height = 16;

//     const canvas =
//         document.createElement("canvas");

//     canvas.width = width;
//     canvas.height = height;

//     const ctx =
//         canvas.getContext("2d");

//     if (!ctx) {
//         return canvas;
//     }

//     const cor =
//         dataset.borderColor ||
//         "#000000";

//     const label =
//         String(dataset.label || "")
//             .toUpperCase();


//     // =====================================================
//     // NORMALIZA CARACTERES SUBSCRITOS
//     // =====================================================

//     const labelNormalizado =
//         label
//             .replace(/₀/g, "0")
//             .replace(/₁/g, "1")
//             .replace(/₂/g, "2")
//             .replace(/₃/g, "3")
//             .replace(/₄/g, "4")
//             .replace(/₅/g, "5")
//             .replace(/₆/g, "6")
//             .replace(/₇/g, "7")
//             .replace(/₈/g, "8")
//             .replace(/₉/g, "9");


//     // =====================================================
//     // IDENTIFICA A ORIGEM
//     //
//     // CETESB  -> linha cheia
//     // SAT/GOES -> linha pontilhada
//     // =====================================================

//     const ehGoes =
//         labelNormalizado.includes("GOES");

//     const ehSentinel =
//         labelNormalizado.includes("SENTINEL") ||
//         labelNormalizado.includes("AI_SAT") ||
//         labelNormalizado.includes("AI SAT");

//     const ehCetesb =
//         labelNormalizado.includes("CETESB");


//     const linhaPontilhada =
//         ehSentinel ||
//         ehGoes;


//     // =====================================================
//     // IDENTIFICA O SÍMBOLO PELO PRODUTO/GÁS
//     // =====================================================

//     const simbolo =
//         getProductSymbol(labelNormalizado);

//     // =====================================================
//     // LINHA
//     // =====================================================

//     const cy =
//         height / 2;

//     ctx.beginPath();

//     ctx.strokeStyle =
//         cor;

//     ctx.lineWidth =
//         ehGoes
//         ? 2
//         : 1.8;


//     // -----------------------------------------------------
//     // CETESB = linha cheia
//     //
//     // Sentinel / GOES = linha pontilhada
//     // -----------------------------------------------------

//     if (linhaPontilhada) {

//         ctx.setLineDash([
//             5,
//             3
//         ]);

//     }
//     else {

//         ctx.setLineDash([]);

//     }


//     ctx.moveTo(
//         2,
//         cy
//     );

//     ctx.lineTo(
//         width - 2,
//         cy
//     );

//     ctx.stroke();


//     // =====================================================
//     // SÍMBOLO
//     // =====================================================

//     ctx.setLineDash([]);

//     const cx =
//         width / 2;

//     ctx.fillStyle =
//         cor;

//     ctx.strokeStyle =
//         cor;


//     // =====================================================
//     // ● CÍRCULO
//     // =====================================================

//     if (simbolo === "circle") {

//         ctx.beginPath();

//         ctx.arc(
//             cx,
//             cy,
//             ehGoes ? 5 : 4,
//             0,
//             Math.PI * 2
//         );

//         ctx.fill();

//     }


//     // =====================================================
//     // ■ QUADRADO — SO2
//     // =====================================================

//     else if (simbolo === "square") {

//         ctx.fillRect(
//             cx - 4,
//             cy - 4,
//             8,
//             8
//         );

//     }


//     // =====================================================
//     // ◆ LOSANGO — O3 
//     // =====================================================

//     else if (simbolo === "diamond") {

//         ctx.beginPath();

//         ctx.moveTo(
//             cx,
//             cy - 5
//         );

//         ctx.lineTo(
//             cx + 5,
//             cy
//         );

//         ctx.lineTo(
//             cx,
//             cy + 5
//         );

//         ctx.lineTo(
//             cx - 5,
//             cy
//         );

//         ctx.closePath();

//         ctx.fill();

//     }

//     // =====================================================
//     // ▲ TRIANGLE — NO2
//     // =====================================================

//     else if (simbolo === "triangle") {

//         ctx.beginPath();

//         // Ponta superior
//         ctx.moveTo(
//             cx,
//             cy - 5
//         );

//         // Ponta inferior direita
//         ctx.lineTo(
//             cx + 5,
//             cy + 4
//         );

//         // Ponta inferior esquerda
//         ctx.lineTo(
//             cx - 5,
//             cy + 4
//         );

//         ctx.closePath();

//         ctx.fill();

//     }

//     // =====================================================
//     // × CH4
//     // =====================================================

//     else if (simbolo === "x") {

//         ctx.beginPath();

//         ctx.lineWidth = 2;

//         const r = 5;

//         ctx.moveTo(
//             cx - r,
//             cy - r
//         );

//         ctx.lineTo(
//             cx + r,
//             cy + r
//         );

//         ctx.moveTo(
//             cx + r,
//             cy - r
//         );

//         ctx.lineTo(
//             cx - r,
//             cy + r
//         );

//         ctx.stroke();

//     }


//     // =====================================================
//     // ★ CO — ESTRELA DE 4 PONTAS
//     // =====================================================

//     else if (simbolo === "star4") {

//         const outerRadius = 6;

//         const innerRadius = 2;

//         const spikes = 4;

//         let rotation =
//             -Math.PI / 2;

//         ctx.beginPath();

//         for (
//             let i = 0;
//             i < spikes * 2;
//             i++
//         ) {

//             const radius =
//                 i % 2 === 0
//                 ? outerRadius
//                 : innerRadius;

//             const x =
//                 cx +
//                 Math.cos(rotation) *
//                 radius;

//             const y =
//                 cy +
//                 Math.sin(rotation) *
//                 radius;

//             if (i === 0) {

//                 ctx.moveTo(
//                     x,
//                     y
//                 );

//             }
//             else {

//                 ctx.lineTo(
//                     x,
//                     y
//                 );

//             }

//             rotation +=
//                 Math.PI / spikes;
//         }

//         ctx.closePath();

//         ctx.fill();

//     }

//     // =====================================================
//     // ✳ O3 — ESTRELA DE 8 PONTAS
//     // =====================================================

//     else if (simbolo === "star8") {

//         const spikes = 8;

//         const outerRadius = 5.5;

//         const innerRadius = 2.3;

//         let rotation =
//             -Math.PI / 2;

//         ctx.beginPath();

//         for (
//             let i = 0;
//             i < spikes * 2;
//             i++
//         ) {

//             const radius =
//                 i % 2 === 0
//                 ? outerRadius
//                 : innerRadius;

//             const x =
//                 cx +
//                 Math.cos(rotation) *
//                 radius;

//             const y =
//                 cy +
//                 Math.sin(rotation) *
//                 radius;

//             if (i === 0) {

//                 ctx.moveTo(
//                     x,
//                     y
//                 );

//             }
//             else {

//                 ctx.lineTo(
//                     x,
//                     y
//                 );

//             }

//             rotation +=
//                 Math.PI / spikes;
//         }

//         ctx.closePath();

//         ctx.fill();

//     }    

//     return canvas;
// }




// // ---------------------

// function getProductSymbol(label) {

//     const nome =
//         String(label || "")
//             .toUpperCase()
//             .replace(/₀/g, "0")
//             .replace(/₁/g, "1")
//             .replace(/₂/g, "2")
//             .replace(/₃/g, "3")
//             .replace(/₄/g, "4")
//             .replace(/₅/g, "5")
//             .replace(/₆/g, "6")
//             .replace(/₇/g, "7")
//             .replace(/₈/g, "8")
//             .replace(/₉/g, "9");


//     // -----------------------------------------------------
//     // MP25 / MP10
//     // -----------------------------------------------------

//     if (
//         nome.includes("MP25") ||
//         nome.includes("MP2.5") ||
//         nome.includes("MP10")
//     ) {

//         return "circle";
//     }


//     // -----------------------------------------------------
//     // AI / SENTINEL-5P
//     // -----------------------------------------------------

//     if (
//         nome.includes("AI_SAT") ||
//         nome.includes("AI SAT") ||
//         nome.includes("SENTINEL")
//     ) {

//         return "circle";
//     }


//     // -----------------------------------------------------
//     // GOES AOD
//     // -----------------------------------------------------

//     if (nome.includes("GOES")) {

//         return "circle";
//     }


//     // -----------------------------------------------------
//     // CO
//     // estrela de 4 pontas
//     // -----------------------------------------------------

//     if (nome.includes("CO")) {

//         return "star4";
//     }


//     // -----------------------------------------------------
//     // O3
//     // estrela de 8 pontas
//     // -----------------------------------------------------

//     if (nome.includes("O3")) {

//         return "star8";
//     }


//     // -----------------------------------------------------
//     // SO2
//     // losango
//     // -----------------------------------------------------

//     if (nome.includes("SO2")) {

//         return "diamond";
//     }


//     // -----------------------------------------------------
//     // NO2
//     // triângulo
//     // -----------------------------------------------------

//     if (nome.includes("NO2")) {

//         return "triangle";
//     }


//     // -----------------------------------------------------
//     // CH4
//     // X
//     // -----------------------------------------------------

//     if (nome.includes("CH4")) {

//         return "x";
//     }


//     // -----------------------------------------------------
//     // padrão
//     // -----------------------------------------------------

//     return "circle";
// }

// //----------------------

// function createPointSymbol(
//     simbolo,
//     cor
// ) {

//     const size = 18;

//     const canvas =
//         document.createElement("canvas");

//     canvas.width = size;
//     canvas.height = size;

//     const ctx =
//         canvas.getContext("2d");

//     if (!ctx) {
//         return canvas;
//     }

//     const cx = size / 2;
//     const cy = size / 2;

//     ctx.fillStyle = cor;
//     ctx.strokeStyle = cor;

//     // =====================================================
//     // CÍRCULO
//     // =====================================================

//     if (simbolo === "circle") {

//         ctx.beginPath();

//         ctx.arc(
//             cx,
//             cy,
//             4.5,
//             0,
//             Math.PI * 2
//         );

//         ctx.fill();
//     }


//     // =====================================================
//     // LOSANGO
//     // =====================================================

//     else if (simbolo === "diamond") {

//         ctx.beginPath();

//         ctx.moveTo(
//             cx,
//             cy - 6
//         );

//         ctx.lineTo(
//             cx + 6,
//             cy
//         );

//         ctx.lineTo(
//             cx,
//             cy + 6
//         );

//         ctx.lineTo(
//             cx - 6,
//             cy
//         );

//         ctx.closePath();

//         ctx.fill();
//     }


//     // =====================================================
//     // TRIÂNGULO
//     // =====================================================

//     else if (simbolo === "triangle") {

//         ctx.beginPath();

//         ctx.moveTo(
//             cx,
//             cy - 6
//         );

//         ctx.lineTo(
//             cx + 6,
//             cy + 5
//         );

//         ctx.lineTo(
//             cx - 6,
//             cy + 5
//         );

//         ctx.closePath();

//         ctx.fill();
//     }


//     // =====================================================
//     // X
//     // =====================================================

//     else if (simbolo === "x") {

//         ctx.beginPath();

//         ctx.lineWidth = 2.5;

//         const r = 5;

//         ctx.moveTo(
//             cx - r,
//             cy - r
//         );

//         ctx.lineTo(
//             cx + r,
//             cy + r
//         );

//         ctx.moveTo(
//             cx + r,
//             cy - r
//         );

//         ctx.lineTo(
//             cx - r,
//             cy + r
//         );

//         ctx.stroke();
//     }


//     // =====================================================
//     // ESTRELA 4 PONTAS
//     // =====================================================

//     else if (simbolo === "star4") {

//         const spikes = 4;

//         const outerRadius = 6;

//         const innerRadius = 2;

//         let rotation =
//             -Math.PI / 2;

//         ctx.beginPath();

//         for (
//             let i = 0;
//             i < spikes * 2;
//             i++
//         ) {

//             const radius =
//                 i % 2 === 0
//                 ? outerRadius
//                 : innerRadius;

//             const x =
//                 cx +
//                 Math.cos(rotation) *
//                 radius;

//             const y =
//                 cy +
//                 Math.sin(rotation) *
//                 radius;

//             if (i === 0) {

//                 ctx.moveTo(x, y);

//             }
//             else {

//                 ctx.lineTo(x, y);

//             }

//             rotation +=
//                 Math.PI / spikes;
//         }

//         ctx.closePath();

//         ctx.fill();
//     }


//     // =====================================================
//     // ESTRELA 8 PONTAS
//     // =====================================================

//     else if (simbolo === "star8") {

//         const spikes = 8;

//         const outerRadius = 6;

//         const innerRadius = 2.5;

//         let rotation =
//             -Math.PI / 2;

//         ctx.beginPath();

//         for (
//             let i = 0;
//             i < spikes * 2;
//             i++
//         ) {

//             const radius =
//                 i % 2 === 0
//                 ? outerRadius
//                 : innerRadius;

//             const x =
//                 cx +
//                 Math.cos(rotation) *
//                 radius;

//             const y =
//                 cy +
//                 Math.sin(rotation) *
//                 radius;

//             if (i === 0) {

//                 ctx.moveTo(x, y);

//             }
//             else {

//                 ctx.lineTo(x, y);

//             }

//             rotation +=
//                 Math.PI / spikes;
//         }

//         ctx.closePath();

//         ctx.fill();
//     }


//     return canvas;
// }

// //----------------------

// function drawCompareChart(data) {

//     console.log("ENTROU NO GRÁFICO");

//     const panel =
//         document.getElementById("comparePanel");

//     panel.style.display = "block";


//     const canvas =
//         document.getElementById("pixelChart");

//     console.log(
//         "CANVAS=",
//         canvas
//     );


//     if (!canvas) {

//         throw new Error(
//             "Canvas #pixelChart não encontrado."
//         );
//     }


//     const ctx =
//         canvas.getContext("2d");

//     console.log(
//         "CTX=",
//         ctx
//     );


//     if (!ctx) {

//         throw new Error(
//             "Não foi possível obter contexto 2D do canvas."
//         );
//     }


//     // -----------------------------------------------------
//     // Destrói gráfico anterior
//     // -----------------------------------------------------

//     if (window.compareChart) {

//         window.compareChart.destroy();

//         window.compareChart = null;
//     }


//     // -----------------------------------------------------
//     // Datasets
//     // -----------------------------------------------------

//     let datasets = [];


//     data.series.forEach(s => {

//         console.log(
//             "CRIANDO DATASET:",
//             s.name,
//             s.values
//         );


//         const cor =
//             s.color ||
//             getSeriesColor(s.name);


//         // const pointStyle =
//         //     markerToChartJS(
//         //         s.marker || "circle"
//         //     );

//         const simbolo =
//             getProductSymbol(s.name);

//         const pointStyle =
//             createPointSymbol(
//                 simbolo,
//                 cor
//             );




//         datasets.push({

//             label:
//                 s.unit && s.unit !== ""
//                 ? `${s.name} (${s.unit})`
//                 : s.name,

//             data: s.values,

//             borderColor: cor,

//             backgroundColor: cor,

//             fill: false,

//             tension: 0.2,

//             borderWidth:
//                 s.satellite ? 2 : 1.5,

//             borderDash:
//                 s.satellite ? [8, 4] : [],

//             pointRadius:
//                 s.satellite ? 6 : 3,

//             pointHoverRadius:
//                 s.satellite ? 8 : 5,

//             pointStyle: pointStyle,

//             yAxisID:
//                 s.name.includes("CH4")
//                 ? "y2"
//                 : "y"
//         });

//     });


//     console.log(
//         "DATASETS CRIADOS:",
//         datasets
//     );


//     // -----------------------------------------------------
//     // Ordem da legenda
//     // -----------------------------------------------------

//     datasets.sort((a, b) => {

//         let ia =
//             LEGEND_ORDER.indexOf(a.label);

//         let ib =
//             LEGEND_ORDER.indexOf(b.label);

//         if (ia === -1) ia = 999;

//         if (ib === -1) ib = 999;

//         return ia - ib;
//     });


//     console.log(
//         "ORDEM FINAL:"
//     );

//     datasets.forEach(
//         d => console.log(d.label)
//     );


//     // -----------------------------------------------------
//     // Cria gráfico
//     // -----------------------------------------------------

//     console.log(
//         "ANTES DE new Chart()"
//     );


//     window.compareChart =
//         new Chart(ctx, {

//             type: "line",

//             data: {

//                 labels: data.dates,

//                 datasets: datasets
//             },

//             options: {

//                 responsive: true,

//                 maintainAspectRatio: false,

//                 interaction: {

//                     mode: "index",

//                     intersect: false
//                 },

//                 plugins: {

//                     title: {

//                         display: true,

//                         text: [

//                             "Qualidade do Ar - Médias Diárias",

//                             `Estação: ${data.station.codigo} - ${data.station.nome}`,

//                             `Período: ${formatDateBR(data.start)} a ${formatDateBR(data.end)}`
//                         ]
//                     },


//                     legend: {

//                         position: "top",

//                         labels: {

//                             usePointStyle: true,

//                             pointStyleWidth: 36,

//                             boxWidth: 36,

//                             boxHeight: 16,

//                             padding: 10,

//                             generateLabels: function(chart) {

//                                 const datasets =
//                                     chart.data.datasets;

//                                 return datasets.map(
//                                     (dataset, index) => {

//                                         return {

//                                             text:
//                                                 dataset.label,

//                                             fillStyle:
//                                                 dataset.borderColor,

//                                             strokeStyle:
//                                                 dataset.borderColor,

//                                             lineWidth:
//                                                 dataset.borderWidth,

//                                             hidden:
//                                                 !chart.isDatasetVisible(
//                                                     index
//                                                 ),

//                                             datasetIndex:
//                                                 index,

//                                             pointStyle:
//                                                 createLegendSymbol(
//                                                     dataset
//                                                 )
//                                         };

//                                     }
//                                 );
//                             }
//                         }
//                     },

//                     // FIM LEGENDA *** 


//                     tooltip: {

//                         callbacks: {

//                             title: function(items) {

//                                 return formatDateBR(
//                                     items[0].label
//                                 );
//                             },

//                             label: function(context) {

//                                 let ds =
//                                     context.dataset;

//                                 let valor =
//                                     context.parsed.y;

//                                 if (valor == null) {
//                                     return "";
//                                 }

//                                 return `${ds.label}: ${valor.toFixed(2)}`;
//                             }
//                         }
//                     }
//                 }
//             }
//         });


//     console.log(
//         "CHART CRIADO:",
//         window.compareChart
//     );


//     window.activeChartType =
//         "compare";

//     openComparePanel();
// }


// //--------------------- 

// function drawTimelineChart(values, cmap, produto){

//     const ctx = document.getElementById("timelineChart").getContext("2d");

//     if (window.timelineChart)
//     {
//         window.timelineChart.destroy();
//     }   

//     // timelineChart = new Chart(ctx, {
//     window.timelineChart = new Chart(ctx,{
//         type: "line",
//         data: {
//             labels: timelineDates,
//             datasets: [{
//                 label: produto,
//                 data: values,
//                 borderWidth: 2,
//                 fill: false
//             }]
//         },
//         options: {
//             responsive: true,
//             maintainAspectRatio: false
//         }
//     });
//     window.activeChart = "timeline";
//     openTimelinePanel();
// }

// //----------------------

// function openPanel(id){
//     document.getElementById("comparePanel").style.display = "none";
//     document.getElementById("timelinePanel").style.display = "none";
//     document.getElementById(id).style.display = "flex";
// }

// //----------------------

// function closePanel(id){
//     document.getElementById(id).style.display = "none";
// }

// //----------------------

// const resizeObserver = new ResizeObserver(() => {

//     if(window.compareChart)
//         window.compareChart.resize();

//     if(window.timelineChart)
//         window.timelineChart.resize();
// });

// // const produto = document.getElementById("produto");
// // const ano = document.getElementById("ano");
// // const data = document.getElementById("data");
// // const hora = document.getElementById("hora");

// // if(produto)
// //     produto.onchange = loadAnos;

// // if(ano)
// //     ano.onchange = loadDatas;

// // if(data)
// //     data.onchange = loadHoras;

// // const timeSlider = document.getElementById("timeSlider");

// // if(produto) produto.onchange = loadAnos;
// // if(ano) ano.onchange = loadDatas;
// // if(timeSlider) timeSlider.oninput = updateTimeline;

// // document.getElementById("produto")
// //     .addEventListener("change", loadAnos);

// // document.getElementById("ano")
// //     .addEventListener("change", loadDatas);

// // document.getElementById("data")
// //     .addEventListener("change", loadHoras);


// // dragElement(document.getElementById("comparePanel"))
// // dragElement(document.getElementById("timelinePanel"))
// // resizeObserver.observe(document.getElementById("comparePanel"));
// // resizeObserver.observe(document.getElementById("timelinePanel"));
// // init()

// const produto = document.getElementById("produto");
// const ano = document.getElementById("ano");
// const data = document.getElementById("data");
// const hora = document.getElementById("hora");
// const nivel = document.getElementById("nivel");

// if (produto) {
//     produto.addEventListener("change", loadAnos);
// }

// if (ano) {
//     ano.addEventListener("change", loadDatas);
// }

// if (data) {
//     data.addEventListener("change", loadHoras);
// }

// if (nivel) {
//     nivel.addEventListener("change", function() {

//         if (isBamProduct(produto.value)) {
//             loadHoras();
//         }
//     });
// }

// const timeSlider =
//     document.getElementById("timeSlider");

// if (timeSlider) {
//     timeSlider.oninput = updateTimeline;
// }

// dragElement(
//     document.getElementById("comparePanel")
// );

// dragElement(
//     document.getElementById("timelinePanel")
// );

// resizeObserver.observe(
//     document.getElementById("comparePanel")
// );

// resizeObserver.observe(
//     document.getElementById("timelinePanel")
// );


// // =========================================================
// // VETORES DE VENTO BAM — camada Canvas independente dos GeoTIFFs
// // Direção: para onde o vento sopra
// // Comprimento: proporcional à velocidade (m/s)
// // Cores: escala atual de velocidade
// // =========================================================

// const bamWindVectorLayer = L.layerGroup();

// if (typeof layerControl !== "undefined") {
//     layerControl.addOverlay(bamWindVectorLayer, "Vetores de vento BAM");
// }

// // ---------------------------------------------------------
// // CORES — manter a escala original
// // ---------------------------------------------------------

// function windSpeedColor(speed) {
//     if (speed < 2) return "#2c7bb6";
//     if (speed < 5) return "#00a6ca";
//     if (speed < 10) return "#00ccbc";
//     if (speed < 15) return "#90eb9d";
//     if (speed < 20) return "#ffff8c";
//     if (speed < 30) return "#f9d057";
//     if (speed < 40) return "#f29e2e";
//     return "#d7191c";
// }

// // ---------------------------------------------------------
// // CAMADA CANVAS PARA DESENHAR AS SETAS
// // Evita criar milhares de marcadores Leaflet individuais.
// // ---------------------------------------------------------

// const BamWindCanvasLayer = L.Layer.extend({

//     initialize: function(features = []) {
//         this._features = features;
//     },

//     onAdd: function(map) {
//         this._map = map;

//         this._canvas = L.DomUtil.create(
//             "canvas",
//             "leaflet-bam-wind-canvas"
//         );

//         this._canvas.style.position = "absolute";
//         this._canvas.style.pointerEvents = "none";
//         this._canvas.style.zIndex = "400";

//         map.getPanes().overlayPane.appendChild(this._canvas);

//         map.on("moveend zoomend resize", this._reset, this);

//         this._reset();
//     },

//     onRemove: function(map) {
//         map.off("moveend zoomend resize", this._reset, this);

//         L.DomUtil.remove(this._canvas);

//         this._canvas = null;
//         this._map = null;
//     },

//     setFeatures: function(features) {
//         this._features = features || [];

//         if (this._map) {
//             this._reset();
//         }
//     },

//     _reset: function() {
//         if (!this._map || !this._canvas) return;

//         const map = this._map;
//         const canvas = this._canvas;

//         const bounds = map.getPixelBounds();
//         const size = bounds.getSize();
//         const pixelOrigin = map.getPixelOrigin();

//         const topLeft = bounds.min.subtract(pixelOrigin);

//         L.DomUtil.setPosition(canvas, topLeft);

//         const dpr = window.devicePixelRatio || 1;

//         canvas.width = Math.max(1, Math.round(size.x * dpr));
//         canvas.height = Math.max(1, Math.round(size.y * dpr));

//         canvas.style.width = `${size.x}px`;
//         canvas.style.height = `${size.y}px`;

//         const ctx = canvas.getContext("2d");

//         ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
//         ctx.clearRect(0, 0, size.x, size.y);

//         this._draw(ctx, bounds.min, size);
//     },


//     // Seta mais fina --------------------------
//     _draw: function(ctx, pixelOrigin, size) {

//         const map = this._map;

//         this._features.forEach(feature => {

//             if (!feature.geometry || !feature.geometry.coordinates) {
//                 return;
//             }

//             const [lon, lat] = feature.geometry.coordinates;
//             const p = feature.properties || {};

//             const speed = Number(p.speed);
//             const bearing = Number(p.bearing_to);

//             if (
//                 !Number.isFinite(lat) ||
//                 !Number.isFinite(lon) ||
//                 !Number.isFinite(speed) ||
//                 !Number.isFinite(bearing)
//             ) {
//                 return;
//             }

//             // Projeta a coordenada geográfica para o Canvas.
//             const point = map.project([lat, lon]);

//             const x = point.x - pixelOrigin.x;
//             const y = point.y - pixelOrigin.y;

//             // Evita desenhar pontos fora da área visível.
//             if (
//                 x < -30 || x > size.x + 30 ||
//                 y < -30 || y > size.y + 30
//             ) {
//                 return;
//             }

//             const color = windSpeedColor(speed);

//             // Comprimento proporcional à velocidade.
//             // Vetores mais discretos, com limites controlados.
//             const length = Math.max(
//                 6,
//                 Math.min(19, 5 + speed * 0.40)
//             );

//             // Bearing meteorológico:
//             // 0° = norte; 90° = leste; 180° = sul.
//             // A seta aponta para onde o vento sopra.
//             const angle = (bearing - 90) * Math.PI / 180;

//             const dx = Math.cos(angle);
//             const dy = Math.sin(angle);

//             const halfLength = length * 0.5;

//             const x1 = x - dx * halfLength;
//             const y1 = y - dy * halfLength;

//             const x2 = x + dx * halfLength;
//             const y2 = y + dy * halfLength;

//             // Ponta menor e mais fina.
//             const headLength = Math.max(
//                 2.5,
//                 Math.min(4.5, length * 0.27)
//             );

//             const headWidth = headLength * 0.55;

//             const baseX = x2 - dx * headLength;
//             const baseY = y2 - dy * headLength;

//             const perpX = -dy;
//             const perpY = dx;

//             // Contorno discreto para contraste.
//             ctx.save();

//             ctx.lineCap = "round";
//             ctx.lineJoin = "round";

//             ctx.shadowColor = "rgba(0,0,0,0.45)";
//             ctx.shadowBlur = 1;

//             // Haste fina.
//             ctx.beginPath();
//             ctx.moveTo(x1, y1);
//             ctx.lineTo(x2, y2);

//             ctx.strokeStyle = color;
//             ctx.lineWidth = 1.0;
//             ctx.stroke();

//             // Ponta da seta.
//             ctx.beginPath();

//             ctx.moveTo(x2, y2);

//             ctx.lineTo(
//                 baseX + perpX * headWidth,
//                 baseY + perpY * headWidth
//             );

//             ctx.lineTo(
//                 baseX - perpX * headWidth,
//                 baseY - perpY * headWidth
//             );

//             ctx.closePath();

//             ctx.fillStyle = color;
//             ctx.fill();

//             ctx.restore();
//         });
//     }



//     // // Seta mais grossa  --------------------  
//     // _draw: function(ctx, pixelOrigin, size) {

//     //     const map = this._map;

//     //     this._features.forEach(feature => {

//     //         if (!feature.geometry || !feature.geometry.coordinates) {
//     //             return;
//     //         }

//     //         const [lon, lat] = feature.geometry.coordinates;
//     //         const p = feature.properties || {};

//     //         const speed = Number(p.speed);
//     //         const bearing = Number(p.bearing_to);

//     //         if (
//     //             !Number.isFinite(lat) ||
//     //             !Number.isFinite(lon) ||
//     //             !Number.isFinite(speed) ||
//     //             !Number.isFinite(bearing)
//     //         ) {
//     //             return;
//     //         }

//     //         // Projeta a coordenada geográfica para o Canvas.
//     //         const point = map.project([lat, lon]);

//     //         const x = point.x - pixelOrigin.x;
//     //         const y = point.y - pixelOrigin.y;

//     //         // Evita desenhar pontos fora da área visível.
//     //         if (
//     //             x < -30 || x > size.x + 30 ||
//     //             y < -30 || y > size.y + 30
//     //         ) {
//     //             return;
//     //         }

//     //         const color = windSpeedColor(speed);

//     //         // Comprimento proporcional à velocidade.
//     //         // Limites para manter a leitura visual.
//     //         const length = Math.max(
//     //             7,
//     //             Math.min(22, 5 + speed * 0.55)
//     //         );

//     //         // Bearing meteorológico:
//     //         // 0° = norte; 90° = leste; 180° = sul.
//     //         // A seta aponta para onde o vento sopra.
//     //         const angle = (bearing - 90) * Math.PI / 180;

//     //         const dx = Math.cos(angle);
//     //         const dy = Math.sin(angle);

//     //         const halfLength = length * 0.45;

//     //         const x1 = x - dx * halfLength;
//     //         const y1 = y - dy * halfLength;

//     //         const x2 = x + dx * halfLength;
//     //         const y2 = y + dy * halfLength;

//     //         // Dimensões da ponta.
//     //         const headLength = Math.max(
//     //             3.5,
//     //             Math.min(7, length * 0.38)
//     //         );

//     //         const headWidth = headLength * 0.65;

//     //         const baseX = x2 - dx * headLength;
//     //         const baseY = y2 - dy * headLength;

//     //         const perpX = -dy;
//     //         const perpY = dx;

//     //         // Haste.
//     //         ctx.beginPath();
//     //         ctx.moveTo(x1, y1);
//     //         ctx.lineTo(x2, y2);

//     //         ctx.strokeStyle = color;
//     //         ctx.lineWidth = 1.7;
//     //         ctx.lineCap = "round";

//     //         // Contorno discreto para contraste com o satélite.
//     //         ctx.shadowColor = "rgba(0,0,0,0.65)";
//     //         ctx.shadowBlur = 2;

//     //         ctx.stroke();

//     //         // Ponta da seta.
//     //         ctx.beginPath();

//     //         ctx.moveTo(x2, y2);

//     //         ctx.lineTo(
//     //             baseX + perpX * headWidth,
//     //             baseY + perpY * headWidth
//     //         );

//     //         ctx.lineTo(
//     //             baseX - perpX * headWidth,
//     //             baseY - perpY * headWidth
//     //         );

//     //         ctx.closePath();

//     //         ctx.fillStyle = color;
//     //         ctx.fill();

//     //         ctx.shadowBlur = 0;
//     //     });
//     // }
// });

// // ---------------------------------------------------------
// // PREENCHIMENTO DOS CONTROLES DE ANO, DATA E HORA
// // ---------------------------------------------------------

// async function fillBamVectorYears() {

//     const yearSelect = document.getElementById("bamVectorYear");

//     const response = await fetch(
//         "/api/anos/BAM_WIND_U",
//         {cache: "no-store"}
//     );

//     if (!response.ok) {
//         throw new Error(`Erro ao consultar anos BAM: HTTP ${response.status}`);
//     }

//     const years = await response.json();

//     yearSelect.innerHTML = "";

//     years.forEach(year => {
//         yearSelect.add(new Option(year, year));
//     });

//     if (years.length) {
//         await fillBamVectorDates();
//     }
// }

// async function fillBamVectorDates() {

//     const year = document.getElementById("bamVectorYear").value;

//     const dateSelect = document.getElementById("bamVectorDate");
//     const hourSelect = document.getElementById("bamVectorHour");

//     dateSelect.innerHTML = "";
//     hourSelect.innerHTML = "";

//     if (!year) return;

//     const response = await fetch(
//         `/api/datas/BAM_WIND_U/${year}`,
//         {cache: "no-store"}
//     );

//     if (!response.ok) {
//         throw new Error(`Erro ao consultar datas BAM: HTTP ${response.status}`);
//     }

//     const dates = await response.json();

//     dates.forEach(date => {
//         dateSelect.add(new Option(formatarData(date), date));
//     });

//     if (dates.length) {
//         await fillBamVectorHours();
//     }
// }

// async function fillBamVectorHours() {

//     const year = document.getElementById("bamVectorYear").value;
//     const date = document.getElementById("bamVectorDate").value;
//     const level = document.getElementById("bamVectorLevel").value;

//     const hourSelect = document.getElementById("bamVectorHour");

//     hourSelect.innerHTML = "";

//     if (!year || !date) return;

//     const url =
//         `/api/horas/BAM_WIND_U/${year}/${date}` +
//         `?nivel=${encodeURIComponent(level)}`;

//     const response = await fetch(url, {cache: "no-store"});

//     if (!response.ok) {
//         throw new Error(`Erro ao consultar horários BAM: HTTP ${response.status}`);
//     }

//     const hours = await response.json();

//     hours.forEach(hour => {
//         hourSelect.add(new Option(`${hour}:00 UTC`, hour));
//     });
// }

// // ---------------------------------------------------------
// // CARREGAR E DESENHAR OS VETORES
// // ---------------------------------------------------------

// async function addBamWindVectors() {

//     const year = document.getElementById("bamVectorYear").value;
//     const date = document.getElementById("bamVectorDate").value;
//     const hour = document.getElementById("bamVectorHour").value;
//     const level = document.getElementById("bamVectorLevel").value;
//     const stride = document.getElementById("bamVectorStride").value;

//     if (!year || !date || !hour) {
//         alert("Selecione ano, data, horário e nível do vento BAM.");
//         return;
//     }

//     const url =
//         `/api/bam/wind_vectors/${year}/${date}/${hour}` +
//         `?nivel=${encodeURIComponent(level)}` +
//         `&stride=${encodeURIComponent(stride)}`;

//     const response = await fetch(url, {cache: "no-store"});

//     const payload = await response.json();

//     if (!response.ok) {
//         throw new Error(
//             payload.erro ||
//             `Erro HTTP ${response.status} ao obter vetores BAM.`
//         );
//     }

//     if (!payload.features || !payload.features.length) {
//         throw new Error("A API BAM não retornou vetores para esta seleção.");
//     }

//     // Remove a representação anterior.
//     bamWindVectorLayer.clearLayers();

//     // Camada Canvas com as setas.
//     const canvasLayer = new BamWindCanvasLayer(payload.features);

//     bamWindVectorLayer.addLayer(canvasLayer);

//     // -----------------------------------------------------
//     // Camada transparente para interação e tooltips.
//     // Os pontos não aparecem visualmente.
//     // -----------------------------------------------------

//     const hitRenderer = L.canvas({padding: 0.5});

//     const geojsonLayer = L.geoJSON(payload, {

//         pointToLayer: (feature, latlng) => {

//             return L.circleMarker(latlng, {
//                 renderer: hitRenderer,
//                 radius: 8,
//                 stroke: false,
//                 fill: true,
//                 fillColor: "#ffffff",
//                 fillOpacity: 0,
//                 interactive: true
//             });
//         },

//         onEachFeature: (feature, layer) => {

//             const p = feature.properties || {};

//             const speed = Number(p.speed || 0);
//             const speedKmh = speed * 3.6;
//             const speedKnots = speed * 1.94384;

//             const bearingTo = Number(p.bearing_to || 0);
//             const directionFrom = Number(p.direction_from || 0);

//             layer.bindTooltip(
//                 `<b>Vento BAM — ${level}</b><br>` +
//                 `Velocidade: ${speed.toFixed(1)} m/s<br>` +
//                 `Velocidade: ${speedKmh.toFixed(1)} km/h<br>` +
//                 `Velocidade: ${speedKnots.toFixed(1)} nós<br>` +
//                 `Direção para: ${bearingTo.toFixed(0)}°<br>` +
//                 `Direção de origem: ${directionFrom.toFixed(0)}°<br>` +
//                 `U: ${Number(p.u || 0).toFixed(1)} m/s | ` +
//                 `V: ${Number(p.v || 0).toFixed(1)} m/s`,
//                 {
//                     direction: "top",
//                     sticky: true
//                 }
//             );
//         }
//     });

//     bamWindVectorLayer.addLayer(geojsonLayer);

//     if (!map.hasLayer(bamWindVectorLayer)) {
//         bamWindVectorLayer.addTo(map);
//     }

//     console.log(
//         `Vetores BAM carregados: ${payload.features.length}`,
//         `Nível: ${level}`,
//         `Espaçamento: ${stride}`
//     );
// }

// // ---------------------------------------------------------
// // CONTROLE DO MAPA
// // ---------------------------------------------------------

// function createBamVectorControl() {

//     const control = L.control({position: "topright"});

//     control.onAdd = function() {

//         const div = L.DomUtil.create(
//             "div",
//             "leaflet-bar bam-vector-control"
//         );

//         div.style.cssText = `
//             background:white;
//             padding:8px;
//             width:190px;
//             line-height:1.5;
//             font:12px Arial;
//             box-shadow:0 1px 5px #777;
//         `;

//         div.innerHTML = `
//             <div style="font-weight:bold;margin-bottom:5px">
//                 Vetores de vento BAM
//             </div>

//             <label>Nível atmosférico</label>

//             <select id="bamVectorLevel"
//                 style="width:100%;margin-bottom:4px">
//                 <option value="surface">Superfície</option>
//                 <option value="1000hPa">1000 hPa</option>
//                 <option value="850hPa" selected>850 hPa</option>
//                 <option value="500hPa">500 hPa</option>
//                 <option value="200hPa">200 hPa</option>
//             </select>

//             <label>Ano / Data / Hora (UTC)</label>

//             <select id="bamVectorYear"
//                 style="width:100%;margin-bottom:4px"></select>

//             <select id="bamVectorDate"
//                 style="width:100%;margin-bottom:4px"></select>

//             <select id="bamVectorHour"
//                 style="width:100%;margin-bottom:4px"></select>

//             <label>Espaçamento dos vetores</label>

//             <select id="bamVectorStride"
//                 style="width:100%;margin-bottom:6px">
//                 <option value="5">5 — muito denso</option>
//                 <option value="10">10 — denso</option>
//                 <option value="12">12 — intermediário</option>
//                 <option value="20" selected>20 — padrão</option>
//                 <option value="30">30 — espaçado</option>
//                 <option value="40">40 — pouco denso</option>
//             </select>

//             <button id="bamVectorAdd"
//                 type="button"
//                 style="width:100%">
//                 Atualizar vetores
//             </button>

//             <button id="bamVectorClear"
//                 type="button"
//                 style="width:100%;margin-top:4px">
//                 Remover vetores
//             </button>

//             <div style="
//                 margin-top:7px;
//                 padding-top:5px;
//                 border-top:1px solid #ddd;
//                 font-size:11px;
//                 color:#555">
//                 <b>Leitura:</b><br>
//                 A ponta indica para onde o vento sopra.<br>
//                 O comprimento indica a velocidade.
//             </div>
//         `;

//         L.DomEvent.disableClickPropagation(div);
//         L.DomEvent.disableScrollPropagation(div);

//         return div;
//     };

//     control.addTo(map);

//     document.getElementById("bamVectorYear")
//         .addEventListener("change", () =>
//             fillBamVectorDates().catch(console.error)
//         );

//     document.getElementById("bamVectorDate")
//         .addEventListener("change", () =>
//             fillBamVectorHours().catch(console.error)
//         );

//     document.getElementById("bamVectorLevel")
//         .addEventListener("change", () =>
//             fillBamVectorHours().catch(console.error)
//         );

//     document.getElementById("bamVectorAdd")
//         .addEventListener("click", () =>
//             addBamWindVectors().catch(error => {
//                 console.error(error);
//                 alert(error.message || "Não foi possível carregar os vetores BAM.");
//             })
//         );

//     document.getElementById("bamVectorClear")
//         .addEventListener("click", () =>
//             bamWindVectorLayer.clearLayers()
//         );

//     fillBamVectorYears().catch(error =>
//         console.error(
//             "Não foi possível inicializar os controles dos vetores BAM:",
//             error
//         )
//     );
// }

// createBamVectorControl();

// init();


