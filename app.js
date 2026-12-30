/**
 * CityMap Hub - Interactive Map Logic
 * Built with Leaflet.js, OpenStreetMap Tiles, Nominatim API & LocalStorage
 */

// --- ESTADO GLOBAL DA APLICAÇÃO ---
const STORAGE_KEY = 'citymap_places_data_v3';

// Limpeza automática de dados residuais antigos em cache
if (localStorage.getItem('citymap_places_data')) {
  localStorage.removeItem('citymap_places_data');
}
if (localStorage.getItem('citymap_places_data_v2')) {
  localStorage.removeItem('citymap_places_data_v2');
}

const AppState = {
  places: [],
  filteredPlaces: [],
  selectedCategories: ['alimentacao', 'comercio', 'saude', 'lazer', 'servicos'],
  selectedSubCategories: [], // Vazio significa todas as disponíveis
  crmStageFilter: 'lead', // 'lead' (A Visitar / padrão), 'negotiating', 'follow_up', 'closed', 'all'
  radiusFilter: 0.5, // Padrão: 500m (0.5 km) para máxima performance e foco geográfico
  radiusCircle: null,
  selectedCardMachines: [], // Vazio significa todas as disponíveis
  availableCardMachines: ['Stone', 'Cielo', 'Rede', 'PagBank', 'Getnet', 'SafraPay', 'InfinitePay', 'Mercado Pago', 'Ton', 'C6 Bank', 'Outra', 'Não Informado'],
  selectedCapitalRanges: [], // Vazio significa todas as faixas disponíveis
  searchQuery: '',
  sourceFilters: {
    google: true,
    cnpj: true
  },
  activePlaceId: null,
  currentTileLayer: 'voyager',
  userCoordinates: null,
  userAccuracy: null,
  userMarker: null,
  userAccuracyCircle: null,
  userLocationWatchId: null,
  isTrackingLive: false,
  map: null,
  markersGroup: null,
  tileLayers: {},
  commercialSegmentFilter: 'all', // Padrão: Todos os estabelecimentos
  hideChains: true, // Ocultar grandes redes de supermercados por padrão para focar em comércios independentes
  segmentIcons: {
    all: 'ri-apps-line',
    high_turnover: 'ri-flashlight-fill',
    high_ticket: 'ri-vip-diamond-fill',
    novo_cnpj: 'ri-file-text-line',
    odonto_estetica: 'ri-heart-pulse-fill',
    otica_joia: 'ri-glasses-fill',
    moda_calcados: 'ri-t-shirt-fill',
    auto_center: 'ri-car-fill',
    moto_eletrica: 'ri-e-bike-2-fill',
    celulares_tech: 'ri-smartphone-fill',
    moveis_construcao: 'ri-home-gear-fill',
    acougue_carnes: 'ri-knife-line',
    pet_vet: 'ri-mental-health-fill',
    beleza_estetica: 'ri-scissors-2-fill',
    farmacia_saude: 'ri-capsule-fill',
    lava_jato: 'ri-car-washing-fill',
    adega: 'ri-goblet-fill',
    bar: 'ri-beer-fill',
    restaurante: 'ri-restaurant-2-fill',
    padaria: 'ri-cake-3-fill',
    mercado_bairro: 'ri-shopping-cart-2-fill',
    hortifruti_sacolao: 'ri-apple-fill',
    outro: 'ri-store-2-line'
  },
  segmentNames: {
    all: 'Todos os Estabelecimentos',
    high_turnover: '⚡ Alto Volume de Cartões',
    high_ticket: '💎 Parcelados de Alto Valor Agregado',
    novo_cnpj: '🆕 Novos CNPJs (Recém Abertos)',
    odonto_estetica: 'Odontologia & Estética VIP',
    otica_joia: 'Óticas, Relojoarias & Joias',
    moda_calcados: 'Moda, Roupas & Calçados',
    auto_center: 'Auto Centers, Mecânicas & Pneus',
    moto_eletrica: 'Motos & Bikes Elétricas',
    celulares_tech: 'Celulares & Assistência Técnica',
    moveis_construcao: 'Móveis Planejados & Construção',
    acougue_carnes: 'Açougues & Casas de Carnes',
    pet_vet: 'Pet Shops & Veterinárias',
    beleza_estetica: 'Salões de Beleza & Barbearias',
    farmacia_saude: 'Farmácias Independentes',
    lava_jato: 'Lava Jatos & Estética Automotiva',
    adega: 'Adegas & Bebidas',
    bar: 'Bares & Pubs',
    restaurante: 'Restaurantes & Lanchonetes',
    padaria: 'Padarias & Cafés',
    mercado_bairro: 'Mercados de Bairro',
    hortifruti_sacolao: 'Hortifrutis & Sacolões',
    outro: 'Outros Estabelecimentos'
  },
  segmentColors: {
    novo_cnpj: '#38bdf8',
    high_ticket: '#38bdf8',
    high_turnover: '#f59e0b',
    odonto_estetica: '#7c3aed',
    otica_joia: '#0284c7',
    moda_calcados: '#db2777',
    auto_center: '#ea580c',
    moto_eletrica: '#65a30d',
    celulares_tech: '#2563eb',
    moveis_construcao: '#0891b2',
    acougue_carnes: '#b91c1c',
    pet_vet: '#059669',
    beleza_estetica: '#c026d3',
    farmacia_saude: '#10b981',
    lava_jato: '#0ea5e9',
    adega: '#9333ea',
    bar: '#f59e0b',
    restaurante: '#ef4444',
    padaria: '#eab308',
    mercado_bairro: '#10b981',
    hortifruti_sacolao: '#16a34a',
    outro: '#64748b'
  },
  categoryIcons: {
    alimentacao: 'ri-restaurant-2-fill',
    comercio: 'ri-shopping-bag-3-fill',
    saude: 'ri-heart-pulse-fill',
    lazer: 'ri-compass-3-fill',
    servicos: 'ri-briefcase-fill'
  },
  categoryNames: {
    alimentacao: 'Gastronomia',
    comercio: 'Comércio',
    saude: 'Saúde',
    lazer: 'Lazer',
    servicos: 'Serviços'
  },
  routeStops: [],
  routePolyline: null,
  routeMarkersGroup: null,
  isRouteActive: false,
  activeRouteName: '',
  activeRouteId: null
};

// --- FAIXAS DE CAPITAL SOCIAL (CNPJ) ---
const CAPITAL_RANGES = [
  { id: 'micro', label: 'Até R$ 10 mil', min: 0.01, max: 10000, color: '#94a3b8' },
  { id: 'small', label: 'R$ 10 mil a 50 mil', min: 10000.01, max: 50000, color: '#38bdf8' },
  { id: 'medium', label: 'R$ 50 mil a 100 mil', min: 50000.01, max: 100000, color: '#818cf8' },
  { id: 'high', label: 'R$ 100 mil a 500 mil', min: 100000.01, max: 500000, color: '#a855f7' },
  { id: 'top', label: 'Acima de R$ 500 mil', min: 500000.01, max: Infinity, color: '#34d399' },
  { id: 'none', label: 'Sem Capital / Não Inf.', min: 0, max: 0, color: '#64748b' }
];

function getCapitalRangeId(val) {
  const cap = Number(val || 0);
  if (!cap || isNaN(cap) || cap <= 0) return 'none';
  if (cap <= 10000) return 'micro';
  if (cap <= 50000) return 'small';
  if (cap <= 100000) return 'medium';
  if (cap <= 500000) return 'high';
  return 'top';
}

// --- INICIALIZAÇÃO ---
document.addEventListener('DOMContentLoaded', async () => {
  // 1. Restaurar última localização conhecida do usuário (para filtro 500m imediato sem lentidão)
  try {
    const cachedCoords = localStorage.getItem('map_last_user_coords');
    if (cachedCoords) {
      const parsed = JSON.parse(cachedCoords);
      if (Array.isArray(parsed) && parsed.length === 2 && !isNaN(parsed[0]) && !isNaN(parsed[1])) {
        AppState.userCoordinates = parsed;
      }
    }
  } catch (e) {}

  // 2. Inicializar Mapa
  try {
    initMap();
  } catch (e) {
    console.error('Erro ao inicializar mapa:', e);
  }

  // 3. Inicializar Autenticação e Nuvem com prioridade máxima (detecta login imediato)
  try {
    setupCloudSyncIntegration();
  } catch (e) {
    console.error('Erro ao inicializar integração com a nuvem:', e);
  }

  // 4. Registrar Event Listeners da interface
  try {
    setupEventListeners();
  } catch (e) {
    console.error('Erro ao inicializar event listeners:', e);
  }

  // 5. Carregar locais base e CNPJs
  try {
    await loadInitialPlaces();
  } catch (e) {
    console.error('Erro ao carregar locais padrão:', e);
  }

  try {
    await loadCnpjLeadsIntoPlaces();
  } catch (e) {
    console.error('Erro ao carregar CNPJs:', e);
  }

  try {
    initCnpjExplorerModal();
  } catch (e) {}

  try {
    setupHorizontalScrollHelpers();
  } catch (e) {}

  try {
    syncCommercialSegmentCategories();
  } catch (e) {}

  // 6. Rastreamento contínuo em tempo real (GPS)
  try {
    startLiveLocationTracking(true);
  } catch (e) {}

  try {
    updateUI();
    updateRadiusCircleOnMap(false);
  } catch (e) {}

  // Atualização periódica do status de funcionamento a cada 60 segundos
  setInterval(() => {
    try {
      renderMapMarkers();
      renderPlacesList();
    } catch (e) {}
  }, 60000);
});

// --- INICIALIZAR MAPA COM TILES CUSTOMIZADOS ---
function initMap() {
  // Ponto central padrão inicial: usa localização do usuário se disponível ou Franca - SP
  const defaultCenter = AppState.userCoordinates || [-20.5385, -47.4009];

  AppState.map = L.map('map', {
    zoomControl: false
  }).setView(defaultCenter, AppState.userCoordinates ? 16 : 14);

  // Mover controles de zoom para o canto inferior direito
  L.control.zoom({ position: 'bottomright' }).addTo(AppState.map);

  // Provedores de Tiles 100% Gratuitos e sem chave de API (OpenStreetMap e Esri)
  AppState.tileLayers = {
    dark: L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 20
    }),
    voyager: L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19
    }),
    satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
      maxZoom: 19
    })
  };

  // OpenStreetMap padrão oficial e 100% limpo (sem nenhuma marca d'água de API key)
  AppState.tileLayers.voyager.addTo(AppState.map);

  // Forçar recálculo de dimensões do mapa para evitar quadrantes cinzas
  setTimeout(() => {
    if (AppState.map) AppState.map.invalidateSize();
  }, 250);

  // Grupo de marcadores com Cluster
  AppState.markersGroup = L.markerClusterGroup({
    showCoverageOnHover: false,
    maxClusterRadius: 40,
    spiderfyOnMaxZoom: true
  });
  AppState.map.addLayer(AppState.markersGroup);

  // Camada dedicada para Marcadores de Rota Ativa
  AppState.routeMarkersGroup = L.layerGroup().addTo(AppState.map);

  // Clique com botão direito no mapa para adicionar novo local na coordenada clicada
  AppState.map.on('contextmenu', (e) => {
    openAddModal(null, e.latlng.lat, e.latlng.lng);
  });
}

// --- ENRIQUECIMENTO E CLASSIFICAÇÃO COMERCIAL DOS LOCAIS ---
function enrichPlace(p) {
  if (!p) return p;

  // Identificação da origem do lead (Google Maps e/ou Receita Federal CNPJ)
  if (p.isFromGoogle === undefined) {
    p.isFromGoogle = !(p.id && String(p.id).startsWith('cnpj_'));
  }
  if (p.isFromCnpj === undefined) {
    p.isFromCnpj = Boolean((p.id && String(p.id).startsWith('cnpj_')) || p.cnpj || (p.tags && (p.tags.includes('Com CNPJ') || p.tags.includes('Novo CNPJ'))));
  }

  if (!p.commercialSegment || p.commercialSegment === 'outro' || p.isHighTurnover === undefined) {
    const chainRegex = /savegnago|tonin|atacad[aã]o|carrefour|p[aã]o de a[cç][uú]car|assai|assaí|dia%|tenda|ti[aã]ozinho|big compra|serv[\s-]?bem|irm[aã]os patroc[ií]nio|sebasti[aã]o lopes|supermercado lider|mcdonald|burger king|subway|habib|chilli beans|cacau show|c&a|renner|riachuelo|ortobom|drogasil|droga raia|pague menos/i;
    p.isChain = chainRegex.test(p.name || '');

    const fullText = ((p.subCategory || '') + ' ' + (p.name || '') + ' ' + (p.description || '')).toLowerCase();

    // 0. Estética Automotiva & Lava Jato (Antes de estética humana)
    if (/automotiv|veicular|lava[\s-]?jato|lava[\s-]?r[aá]pido|est[eé]tica automotiva|polimento|detalhamento automotivo/.test(fullText)) {
      p.commercialSegment = 'lava_jato';
    // 1. Parcelados de Alto Valor
    } else if (/odonto|dentist|implante|ortodont|clareamento|est[eé]tica|harmoniza[cç]|botox|laser|cirurgia pl[aá]stica|dermatolog/.test(fullText)) {
      p.commercialSegment = 'odonto_estetica';
    } else if (/[oó]tica|[oó]culos|lente|relojoaria|joalheria|joia|semijoia|alian[cç]a/.test(fullText)) {
      p.commercialSegment = 'otica_joia';
    } else if (/roupa|moda|boutique|confec[cç]|vestu[aá]rio|cal[cç]ado|sapato|tenis|lingerie/.test(fullText)) {
      p.commercialSegment = 'moda_calcados';
    } else if (/oficina mec[aâ]nica|auto[\s-]?center|pneu|alinhamento|auto[\s-]?pe[cç]as|moto[\s-]?pe[cç]as|funilaria/.test(fullText)) {
      p.commercialSegment = 'auto_center';
    } else if (/celular|smartphone|iphone|assist[eê]ncia t[eé]cnica|computador|inform[aá]tica/.test(fullText)) {
      p.commercialSegment = 'celulares_tech';
    } else if (/m[oó]veis|planejado|colch[aã]o|material para constru[cç]|tinta|ilumina[cç]/.test(fullText)) {
      p.commercialSegment = 'moveis_construcao';
    // 2. Alto Giro & Volume Recorrente de Cartões
    } else if (/a[cç]ougue|casa de carnes|carnes|frigor[ií]fico/.test(fullText)) {
      p.commercialSegment = 'acougue_carnes';
    } else if (/hortifruti|sacol[aã]o|varej[aã]o|frutas|verduras/.test(fullText)) {
      p.commercialSegment = 'hortifruti_sacolao';
    } else if (/veterin[aá]ri|hospital veterin[aá]ri|pet[\s-]?shop|casa de ra[cç]|banho e tosa/.test(fullText)) {
      p.commercialSegment = 'pet_vet';
    } else if (/sal[aã]o de beleza|cabeleireir|barbearia|barber|manicure|sobrancelha/.test(fullText)) {
      p.commercialSegment = 'beleza_estetica';
    } else if (/farm[aá]cia|drogaria|manipula[cç]/.test(fullText) && !p.isChain) {
      p.commercialSegment = 'farmacia_saude';
    } else if (/lava[\s-]?jato|lava[\s-]?r[aá]pido|est[eé]tica automotiva/.test(fullText)) {
      p.commercialSegment = 'lava_jato';
    // 3. Alimentação & Bebidas Tradicionais
    } else if (/adega|bebida|distribuidora de bebida|dep[oó]sito de bebida/.test(fullText)) {
      p.commercialSegment = 'adega';
    } else if (/bar|boteco|pub|choperia|chopp|cervej|espet/.test(fullText)) {
      p.commercialSegment = 'bar';
    } else if (/padaria|panific|confeitaria|bolo|caf[eé]|p[aã]o/.test(fullText)) {
      p.commercialSegment = 'padaria';
    } else if (/supermercado|mini[\s-]?mercado|mercearia|emp[oó]rio|armaz[eé]m/.test(fullText)) {
      p.commercialSegment = 'mercado_bairro';
    } else if (/restaurante|pizz|lanche|lanchonete|hamburg|churrasc|pastel|comida|marmita|gastronomia|sushi|japones|a[cç]a[ií]|sorvete|rotisseria/.test(fullText)) {
      p.commercialSegment = 'restaurante';
    } else {
      p.commercialSegment = 'outro';
    }
  }

  // Avaliação garantida de alto ticket para TODOS os estabelecimentos da base
  const highTicketSegments = ['odonto_estetica', 'otica_joia', 'moda_calcados', 'auto_center', 'celulares_tech', 'moveis_construcao'];
  p.isHighTicket = highTicketSegments.includes(p.commercialSegment);
  p.isHighTurnover = (p.commercialSegment !== 'outro' && !p.isChain);

  return p;
}

// --- CARREGAMENTO DE DADOS (LOCALSTORAGE OU DEFAULT JSON) ---
async function loadInitialPlaces() {
  const placesMap = new Map();

  // 1. Prioridade Máxima: window.DEFAULT_PLACES_DATA (carregado via data/default-places.js, funciona 100% tanto em file:// quanto em http://)
  if (window.DEFAULT_PLACES_DATA && Array.isArray(window.DEFAULT_PLACES_DATA) && window.DEFAULT_PLACES_DATA.length > 0) {
    window.DEFAULT_PLACES_DATA.forEach(p => {
      if (p && p.id) {
        placesMap.set(p.id, enrichPlace(p));
      }
    });
  } else {
    // 2. Fallback caso carregado via servidor web sem script tag
    try {
      const res = await fetch('data/default-places.json?v=' + Date.now());
      if (res.ok) {
        const defaultList = await res.json();
        defaultList.forEach(p => {
          if (p && p.id) {
            placesMap.set(p.id, enrichPlace(p));
          }
        });
      }
    } catch (e) {
      console.warn('Não foi possível carregar default-places.json remotamente:', e);
    }
  }

  // 3. Mescla com LocalStorage: Se o usuário já tinha cadastros ou modificações manuais, preserva-os
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const savedPlaces = JSON.parse(saved);
      savedPlaces.forEach(sp => {
        if (sp && sp.id) {
          const enriched = enrichPlace(sp);
          if (placesMap.has(enriched.id)) {
            // Preserva notas, status CRM e maquininha que o usuário possa ter editado
            const base = placesMap.get(enriched.id);
            placesMap.set(enriched.id, {
              ...base,
              visited: sp.visited !== undefined ? sp.visited : base.visited,
              visitedAt: sp.visitedAt || base.visitedAt,
              crmStage: sp.crmStage || base.crmStage,
              crmNotes: sp.crmNotes || base.crmNotes,
              cardMachine: sp.cardMachine || base.cardMachine,
              followUpDate: sp.followUpDate || base.followUpDate,
              followUpTime: sp.followUpTime || base.followUpTime,
              followUpNotes: sp.followUpNotes || base.followUpNotes
            });
          } else {
            // Local customizado cadastrado manualmente pelo usuário
            placesMap.set(enriched.id, enriched);
          }
        }
      });
    } catch (err) {
      console.error('Erro ao ler LocalStorage:', err);
    }
  }

  AppState.places = Array.from(placesMap.values());
  savePlaces();
}

function savePlaces() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(AppState.places));
}

// --- ATUALIZAÇÃO DA INTERFACE & MARCADORES NO MAPA ---
function updateUI() {
  extractSubCategories();
  filterPlaces();
  renderPlacesList();
  renderMapMarkers();
  updateCategoryCounts();
  updateSourceFilterUI();
  renderSubCategoryOptions();
  renderCardMachineOptions();
  renderCapitalRangeOptions();
}

// --- VALIDAÇÃO DO SEGMENTO COMERCIAL, ORIGEM E REDES ---
function isPlaceMatchingActiveSegment(place) {
  if (!place) return false;

  // 0. Filtro de Redes de Supermercados
  if (AppState.hideChains && place.isChain) {
    return false;
  }

  // -1. Filtro de Origem dos Leads (Google Maps & Receita Federal CNPJs)
  const sourceGoogle = AppState.sourceFilters ? AppState.sourceFilters.google : true;
  const sourceCnpj = AppState.sourceFilters ? AppState.sourceFilters.cnpj : true;
  if (!sourceGoogle && !sourceCnpj) return false;
  if (!sourceGoogle && sourceCnpj) {
    const isCnpjLead = Boolean(place.isFromCnpj || (place.id && String(place.id).startsWith('cnpj_')) || place.cnpj);
    if (!isCnpjLead) return false;
  }
  if (sourceGoogle && !sourceCnpj) {
    const isPureCnpj = Boolean((place.id && String(place.id).startsWith('cnpj_')) || (!place.isFromGoogle && place.isFromCnpj));
    if (isPureCnpj) return false;
  }

  // 0.1 Filtro de Segmento Comercial / Giro Rápido / Novos CNPJs / Parcelados Alto Valor
  const segmentFilter = AppState.commercialSegmentFilter;
  if (segmentFilter === 'high_turnover') {
    if (!place.isHighTurnover) return false;
  } else if (segmentFilter === 'high_ticket') {
    if (!place.isHighTicket) return false;
  } else if (segmentFilter === 'novo_cnpj') {
    if (!place.cnpj && (!place.tags || (!place.tags.includes('Novo CNPJ') && !place.tags.includes('Com CNPJ')))) return false;
  } else if (segmentFilter !== 'all') {
    if (place.commercialSegment !== segmentFilter) return false;
  }

  return true;
}

// --- SINCRONIZAÇÃO BIDIRECIONAL: SEGMENTO COMERCIAL -> CATEGORIAS & FILTROS INFERIORES ---
function syncCommercialSegmentCategories() {
  const seg = AppState.commercialSegmentFilter;
  const allCategoriesList = ['alimentacao', 'comercio', 'saude', 'lazer', 'servicos'];

  if (seg === 'all') {
    AppState.selectedCategories = [...allCategoriesList];
  } else {
    const presentCats = new Set();
    AppState.places.forEach(p => {
      if (isPlaceMatchingActiveSegment(p) && p.category) {
        presentCats.add(p.category);
      }
    });

    if (presentCats.size > 0) {
      AppState.selectedCategories = Array.from(presentCats);
    } else {
      AppState.selectedCategories = [...allCategoriesList];
    }
  }

  // Sincroniza visualmente as checkboxes do dropdown de categorias
  const catCheckboxes = document.querySelectorAll('.cat-checkbox');
  catCheckboxes.forEach(cb => {
    cb.checked = AppState.selectedCategories.includes(cb.value);
  });

  const selectAllCatsBtn = document.getElementById('selectAllCatsBtn');
  if (selectAllCatsBtn) {
    const areAllChecked = AppState.selectedCategories.length === allCategoriesList.length;
    selectAllCatsBtn.textContent = areAllChecked ? 'Desmarcar Todas' : 'Marcar Todas';
  }
}

function extractSubCategories() {
  const subSet = new Set();
  
  AppState.places.forEach(p => {
    // Sincroniza apenas com locais que pertencem ao segmento comercial ativo
    if (!isPlaceMatchingActiveSegment(p)) return;

    if (!p.subCategory) {
      if (p.tags && p.tags.length > 0) {
        p.subCategory = p.tags[0];
      } else if (p.category === 'alimentacao') {
        p.subCategory = 'Adega / Gastronomia';
      } else {
        p.subCategory = AppState.categoryNames[p.category] || 'Geral';
      }
    }

    if (AppState.selectedCategories.includes(p.category)) {
      subSet.add(p.subCategory.trim());
    }
  });

  AppState.availableSubCategories = Array.from(subSet).sort((a, b) => a.localeCompare(b));
  
  // Assegura que subcategorias ativas no segmento fiquem marcadas por padrão
  AppState.selectedSubCategories = [...AppState.availableSubCategories];
}

function filterPlaces() {
  // Se estiver no Modo Rota Ativa, mostra EXCLUSIVAMENTE os locais da rota em ordem
  if (AppState.isRouteActive && AppState.routeStops && AppState.routeStops.length > 0) {
    AppState.filteredPlaces = AppState.routeStops.map(stop => {
      return AppState.places.find(p => p.id === stop.id) || stop;
    });
    return;
  }

  const query = AppState.searchQuery.toLowerCase().trim();
  const selectedCats = AppState.selectedCategories;
  const selectedSubs = AppState.selectedSubCategories;
  const stageFilter = AppState.crmStageFilter;
  const selectedMachines = AppState.selectedCardMachines;
  const selectedCapitals = AppState.selectedCapitalRanges;
  const radiusKm = AppState.radiusFilter;
  const userCoords = AppState.userCoordinates;

  AppState.filteredPlaces = AppState.places.filter(place => {
    // Validação do Segmento Comercial, Redes e Origem dos Leads
    if (!isPlaceMatchingActiveSegment(place)) {
      return false;
    }

    // 1. Categoria Principal
    const matchCategory = selectedCats.includes(place.category);

    // 2. Subcategoria
    const matchSubCategory = selectedSubs.length === 0 || !place.subCategory || selectedSubs.includes(place.subCategory.trim());
    
    // 3. Status CRM (Funil de Vendas e Retornos)
    const stage = place.crmStage || (place.visited ? 'negotiating' : 'lead');
    let matchStage = true;
    if (stageFilter === 'lead') {
      matchStage = (stage === 'lead');
    } else if (stageFilter === 'negotiating') {
      matchStage = (stage === 'negotiating');
    } else if (stageFilter === 'follow_up') {
      matchStage = !!place.followUpDate;
    } else if (stageFilter === 'closed') {
      matchStage = (stage === 'closed');
    } else if (stageFilter === 'all') {
      matchStage = true;
    }

    // 4. Maquininha de Cartão
    let matchMachine = true;
    if (selectedMachines.length > 0) {
      if (selectedMachines.includes('__NONE__')) {
        matchMachine = false;
      } else {
        const machine = place.cardMachine || 'Não Informado';
        matchMachine = selectedMachines.includes(machine);
      }
    }

    // 4.1 Faixa de Capital Social (CNPJ)
    let matchCapital = true;
    if (selectedCapitals.length > 0) {
      if (selectedCapitals.includes('__NONE__')) {
        matchCapital = false;
      } else {
        const capRange = getCapitalRangeId(place.capitalSocial);
        matchCapital = selectedCapitals.includes(capRange);
      }
    }

    // 5. Filtro de Raio de Distância (GPS)
    let matchRadius = true;
    const activeCoords = userCoords || (radiusKm ? [-20.5385, -47.4009] : null);
    if (activeCoords) {
      const dist = calculateDistanceKm(activeCoords[0], activeCoords[1], place.lat, place.lng);
      place._distanceMeters = dist * 1000;
      if (radiusKm) {
        matchRadius = dist <= radiusKm;
      }
    } else {
      delete place._distanceMeters;
    }

    // 6. Pesquisa Textual (com suporte ao segmento comercial)
    const segmentLabel = (AppState.segmentNames[place.commercialSegment] || '').toLowerCase();
    const matchSearch = !query || 
      place.name.toLowerCase().includes(query) ||
      place.address.toLowerCase().includes(query) ||
      segmentLabel.includes(query) ||
      (place.commercialSegment && place.commercialSegment.toLowerCase().includes(query)) ||
      (place.cardMachine && place.cardMachine.toLowerCase().includes(query)) ||
      (place.crmNotes && place.crmNotes.toLowerCase().includes(query)) ||
      (place.followUpNotes && place.followUpNotes.toLowerCase().includes(query)) ||
      (place.subCategory && place.subCategory.toLowerCase().includes(query)) ||
      (place.description && place.description.toLowerCase().includes(query)) ||
      (place.tags && place.tags.some(tag => tag.toLowerCase().includes(query)));

    return matchCategory && matchSubCategory && matchStage && matchMachine && matchCapital && matchRadius && matchSearch;
  });

  // Ordenação
  const sortOption = document.getElementById('sortPlacesSelect').value;
  AppState.filteredPlaces.sort((a, b) => {
    if (sortOption === 'distance-asc') {
      const distA = a._distanceMeters !== undefined ? a._distanceMeters : Infinity;
      const distB = b._distanceMeters !== undefined ? b._distanceMeters : Infinity;
      return distA - distB;
    }
    if (sortOption === 'name-asc') return a.name.localeCompare(b.name);
    if (sortOption === 'name-desc') return b.name.localeCompare(a.name);
    if (sortOption === 'rating-desc') return (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0);
    return 0;
  });
}

function updateCategoryCounts() {
  const counts = { alimentacao: 0, comercio: 0, saude: 0, lazer: 0, servicos: 0 };
  const segCounts = { all: 0, high_turnover: 0, high_ticket: 0, novo_cnpj: 0, outro: 0 };
  let leadCount = 0;
  let negotiatingCount = 0;
  let followUpCount = 0;
  let closedCount = 0;
  let googleTotal = 0;
  let cnpjTotal = 0;

  AppState.places.forEach(p => {
    // Contagem de categorias contextualizada ao segmento comercial ativo
    if (isPlaceMatchingActiveSegment(p)) {
      if (counts[p.category] !== undefined) counts[p.category]++;
    }

    const stage = p.crmStage || (p.visited ? 'negotiating' : 'lead');
    if (stage === 'lead') leadCount++;
    else if (stage === 'negotiating') negotiatingCount++;
    else if (stage === 'closed') closedCount++;

    if (p.followUpDate) followUpCount++;

    // Origens dos Leads (Google Maps & Receita Federal CNPJs)
    const isGoogle = p.isFromGoogle !== false && !(p.id && String(p.id).startsWith('cnpj_'));
    const isCnpj = Boolean(p.isFromCnpj || p.cnpj || (p.id && String(p.id).startsWith('cnpj_')));
    if (isGoogle) googleTotal++;
    if (isCnpj) cnpjTotal++;

    // Segmentos Comerciais
    if (!AppState.hideChains || !p.isChain) {
      segCounts.all++;
      if (p.isHighTurnover) segCounts.high_turnover++;
      if (p.isHighTicket) segCounts.high_ticket++;
      if (p.cnpj || (p.tags && p.tags.includes('Novo CNPJ'))) segCounts.novo_cnpj++;
      const seg = p.commercialSegment || 'outro';
      segCounts[seg] = (segCounts[seg] || 0) + 1;
    }
  });

  // Atualizar badges do Foco Comercial
  const elHt = document.getElementById('count-high-turnover');
  if (elHt) elHt.textContent = segCounts.high_turnover;
  const elHticket = document.getElementById('count-high-ticket');
  if (elHticket) elHticket.textContent = segCounts.high_ticket;
  const elCnpjHero = document.getElementById('count-cnpj-hero');
  if (elCnpjHero) elCnpjHero.textContent = segCounts.novo_cnpj;

  const elChipAll = document.getElementById('chip-count-all');
  if (elChipAll) elChipAll.textContent = segCounts.all;

  Object.keys(segCounts).forEach(s => {
    const elChip = document.getElementById(`chip-count-${s}`);
    if (elChip) elChip.textContent = segCounts[s];
  });

  // Atualizar badges CRM do funil
  const leadEl = document.getElementById('count-lead');
  if (leadEl) leadEl.textContent = leadCount;
  const negEl = document.getElementById('count-negotiating');
  if (negEl) negEl.textContent = negotiatingCount;
  const folEl = document.getElementById('count-follow_up');
  if (folEl) folEl.textContent = followUpCount;
  const cloEl = document.getElementById('count-closed');
  if (cloEl) cloEl.textContent = closedCount;
  const allEl = document.getElementById('count-all');
  if (allEl) allEl.textContent = AppState.places.length;

  // Atualizar contadores da seção Origem dos Leads
  const googleCountEl = document.getElementById('count-source-google');
  if (googleCountEl) googleCountEl.textContent = googleTotal;
  const cnpjCountEl = document.getElementById('count-source-cnpj');
  if (cnpjCountEl) cnpjCountEl.textContent = cnpjTotal;

  Object.keys(counts).forEach(cat => {
    const el = document.getElementById(`count-${cat}`);
    if (el) el.textContent = counts[cat];
  });

  // Atualizar texto do dropdown de categorias
  const dropText = document.getElementById('selectedCategoriesText');
  if (dropText) {
    if (AppState.selectedCategories.length === 5) {
      dropText.textContent = 'Todas Categorias';
    } else if (AppState.selectedCategories.length === 0) {
      dropText.textContent = 'Nenhuma';
    } else if (AppState.selectedCategories.length === 1) {
      const catKey = AppState.selectedCategories[0];
      dropText.textContent = AppState.categoryNames[catKey] || catKey;
    } else {
      dropText.textContent = `${AppState.selectedCategories.length} Categorias`;
    }
  }

  // Verificar e atualizar o banner de retornos de hoje no mapa
  checkTodayFollowUpsBanner();

  // Atualizar texto do dropdown de subcategorias
  const subDropText = document.getElementById('selectedSubCategoriesText');
  if (subDropText) {
    if (AppState.selectedSubCategories.length === AppState.availableSubCategories.length) {
      subDropText.textContent = 'Todas Subcats';
    } else if (AppState.selectedSubCategories.length === 0) {
      subDropText.textContent = 'Nenhuma Subcat';
    } else if (AppState.selectedSubCategories.length === 1) {
      subDropText.textContent = AppState.selectedSubCategories[0];
    } else {
      subDropText.textContent = `${AppState.selectedSubCategories.length} subcats`;
    }
  }

  // Atualizar texto do dropdown de maquininhas
  const machineDropText = document.getElementById('selectedMachinesText');
  if (machineDropText) {
    if (AppState.selectedCardMachines.length === 0) {
      machineDropText.textContent = 'Todas as Maquininhas';
    } else if (AppState.selectedCardMachines.length === 1) {
      machineDropText.textContent = AppState.selectedCardMachines[0];
    } else {
      machineDropText.textContent = `${AppState.selectedCardMachines.length} Maquininhas`;
    }
  }

  // Atualizar texto do dropdown de capital social (CNPJ)
  const capitalDropText = document.getElementById('selectedCapitalText');
  if (capitalDropText) {
    if (AppState.selectedCapitalRanges.length === 0) {
      capitalDropText.textContent = 'Capital Social';
    } else if (AppState.selectedCapitalRanges.length === 1) {
      const matched = CAPITAL_RANGES.find(r => r.id === AppState.selectedCapitalRanges[0]);
      capitalDropText.textContent = matched ? matched.label : '1 Faixa';
    } else {
      capitalDropText.textContent = `${AppState.selectedCapitalRanges.length} Faixas`;
    }
  }

  document.getElementById('placesCountText').textContent = `${AppState.filteredPlaces.length} locais encontrados`;
  const mobileCount = document.getElementById('mobilePlacesCount');
  if (mobileCount) mobileCount.textContent = AppState.filteredPlaces.length;
  const mobileCountFooter = document.getElementById('mobilePlacesCountFooter');
  if (mobileCountFooter) mobileCountFooter.textContent = AppState.filteredPlaces.length;
}

function renderSubCategoryOptions() {
  const container = document.getElementById('subCategoryOptionsList');
  if (!container) return;

  if (AppState.availableSubCategories.length === 0) {
    container.innerHTML = `<div style="font-size:0.75rem; color:var(--text-muted); padding:0.4rem;">Nenhuma subcategoria identificada.</div>`;
    return;
  }

  const subCounts = {};
  AppState.places.forEach(p => {
    if (!isPlaceMatchingActiveSegment(p)) return;
    if (p.subCategory) {
      const s = p.subCategory.trim();
      subCounts[s] = (subCounts[s] || 0) + 1;
    }
  });

  const selectAllSubBtn = document.getElementById('selectAllSubCatsBtn');
  if (selectAllSubBtn) {
    const areAllSubsChecked = AppState.selectedSubCategories.length === AppState.availableSubCategories.length && AppState.availableSubCategories.length > 0;
    selectAllSubBtn.textContent = areAllSubsChecked ? 'Desmarcar Todas' : 'Marcar Todas';
  }

  container.innerHTML = AppState.availableSubCategories.map(sub => {
    const isChecked = AppState.selectedSubCategories.includes(sub) ? 'checked' : '';
    const count = subCounts[sub] || 0;

    return `
      <label class="multiselect-option">
        <input type="checkbox" value="${escapeHtml(sub)}" class="subcat-checkbox" ${isChecked}>
        <span class="cat-name">${escapeHtml(sub)}</span>
        <b class="badge">${count}</b>
      </label>
    `;
  }).join('');

  container.querySelectorAll('.subcat-checkbox').forEach(cb => {
    cb.addEventListener('change', () => {
      AppState.selectedSubCategories = Array.from(container.querySelectorAll('.subcat-checkbox'))
        .filter(c => c.checked)
        .map(c => c.value);
      
      filterPlaces();
      renderPlacesList();
      renderMapMarkers();
      updateCategoryCounts();
    });
  });
}

function renderCardMachineOptions() {
  const container = document.getElementById('machineOptionsList');
  if (!container) return;

  const machineCounts = {};
  AppState.places.forEach(p => {
    if (!isPlaceMatchingActiveSegment(p)) return;
    const m = p.cardMachine || 'Não Informado';
    machineCounts[m] = (machineCounts[m] || 0) + 1;
  });

  const machines = [
    'Stone', 'Cielo', 'Rede', 'PagBank', 'Getnet',
    'SafraPay', 'InfinitePay', 'Mercado Pago', 'Ton',
    'C6 Bank', 'Outra', 'Não Informado'
  ];

  container.innerHTML = machines.map(m => {
    const isChecked = AppState.selectedCardMachines.length === 0 || AppState.selectedCardMachines.includes(m);
    const count = machineCounts[m] || 0;

    return `
      <label class="multiselect-option">
        <input type="checkbox" value="${escapeHtml(m)}" class="machine-checkbox" ${isChecked ? 'checked' : ''}>
        <span class="cat-name">${escapeHtml(m)}</span>
        <b class="badge">${count}</b>
      </label>
    `;
  }).join('');

  container.querySelectorAll('.machine-checkbox').forEach(cb => {
    cb.addEventListener('change', () => {
      const checkedBoxes = Array.from(container.querySelectorAll('.machine-checkbox:checked')).map(c => c.value);
      if (checkedBoxes.length === machines.length || checkedBoxes.length === 0) {
        AppState.selectedCardMachines = [];
      } else {
        AppState.selectedCardMachines = checkedBoxes;
      }

      filterPlaces();
      renderPlacesList();
      renderMapMarkers();
      updateCategoryCounts();
    });
  });
}

function renderCapitalRangeOptions() {
  const container = document.getElementById('capitalOptionsList');
  if (!container) return;

  const rangeCounts = {
    micro: 0,
    small: 0,
    medium: 0,
    high: 0,
    top: 0,
    none: 0
  };

  AppState.places.forEach(p => {
    if (!isPlaceMatchingActiveSegment(p)) return;
    const rId = getCapitalRangeId(p.capitalSocial);
    if (rangeCounts[rId] !== undefined) {
      rangeCounts[rId]++;
    }
  });

  container.innerHTML = CAPITAL_RANGES.map(r => {
    const isChecked = AppState.selectedCapitalRanges.length === 0 || AppState.selectedCapitalRanges.includes(r.id);
    const count = rangeCounts[r.id] || 0;

    return `
      <label class="multiselect-option">
        <input type="checkbox" value="${r.id}" class="capital-checkbox" ${isChecked ? 'checked' : ''}>
        <span class="cat-dot" style="background: ${r.color};"></span>
        <span class="cat-name">${escapeHtml(r.label)}</span>
        <b class="badge">${count}</b>
      </label>
    `;
  }).join('');

  container.querySelectorAll('.capital-checkbox').forEach(cb => {
    cb.addEventListener('change', () => {
      const checkedBoxes = Array.from(container.querySelectorAll('.capital-checkbox:checked')).map(c => c.value);
      if (checkedBoxes.length === CAPITAL_RANGES.length || checkedBoxes.length === 0) {
        AppState.selectedCapitalRanges = [];
      } else {
        AppState.selectedCapitalRanges = checkedBoxes;
      }

      filterPlaces();
      renderPlacesList();
      renderMapMarkers();
      updateCategoryCounts();
    });
  });
}

function renderPlacesList() {
  const container = document.getElementById('placesList');
  if (!container) return;

  const countEl = document.getElementById('placesCountText');
  if (AppState.isRouteActive) {
    if (countEl) {
      countEl.innerHTML = `<span style="color:#10b981; font-weight:800;"><i class="ri-route-fill"></i> Modo Rota: ${AppState.filteredPlaces.length} paradas</span>`;
    }
  }

  if (AppState.filteredPlaces.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i class="ri-map-pin-line"></i>
        <p>Nenhum local encontrado para os filtros aplicados.</p>
      </div>
    `;
    return;
  }

  const now = new Date();

  container.innerHTML = AppState.filteredPlaces.map(place => {
    const catName = AppState.categoryNames[place.category] || place.category;
    const isActive = place.id === AppState.activePlaceId ? 'active' : '';
    const stage = place.crmStage || (place.visited ? 'negotiating' : 'lead');
    const openStatus = getPlaceOpenStatus(place, now);
    const followUp = getFollowUpStatus(place);

    const machineBadge = place.cardMachine ? `<span class="mini-machine-badge" title="Maquininha: ${escapeHtml(place.cardMachine)}"><i class="ri-bank-card-line"></i> ${escapeHtml(place.cardMachine)}</span>` : '';
    const cnpjBadge = place.cnpj ? `<span class="mini-machine-badge" style="border-color: rgba(56,189,248,0.35); color: #38bdf8; background: rgba(56,189,248,0.08);" title="Novo CNPJ: ${escapeHtml(place.cnpj)}"><i class="ri-file-text-line"></i> Novo CNPJ</span>` : '';
    
    // Badge de estágio no funil
    let stageDot = `<span class="crm-list-dot pending" title="A Visitar"><i class="ri-checkbox-blank-circle-line"></i></span>`;
    if (stage === 'negotiating') {
      stageDot = `<span class="crm-list-dot" style="color: #fbbf24;" title="Em Negociação"><i class="ri-time-fill"></i></span>`;
    } else if (stage === 'closed') {
      stageDot = `<span class="crm-list-dot visited" title="Cliente Fechado"><i class="ri-checkbox-circle-fill"></i></span>`;
    } else if (stage === 'rejected') {
      stageDot = `<span class="crm-list-dot" style="color: #f43f5e;" title="Sem Interesse"><i class="ri-close-circle-fill"></i></span>`;
    }

    const statusPill = place.hours ? `
      <span class="place-item-status-pill ${openStatus.isOpen ? 'open' : 'closed'}">
        <i class="${openStatus.isOpen ? 'ri-checkbox-circle-fill' : 'ri-time-line'}"></i>
        ${openStatus.isOpen ? 'Aberto' : 'Fechado'}
      </span>
    ` : '';

    const distanceBadge = place._distanceMeters !== undefined ? `
      <span class="place-distance-badge" title="Distância até você">
        <i class="ri-navigation-line"></i> ${formatDistance(place._distanceMeters)}
      </span>
    ` : '';

    const followUpTag = followUp.isScheduled ? `
      <span class="place-followup-tag ${followUp.isToday || followUp.isOverdue ? 'due-today' : 'due-upcoming'}" title="Retorno Agendado: ${place.followUpDate} ${place.followUpTime || ''}">
        <i class="ri-calendar-event-fill"></i> ${followUp.label}
      </span>
    ` : '';

    // Badges de Segmento Comercial e Lucratividade
    const seg = place.commercialSegment || 'outro';
    const segName = AppState.segmentNames[seg] || 'Comércio';
    const segIcon = AppState.segmentIcons[seg] || 'ri-store-2-line';
    const segmentBadge = `<span class="segment-label-tag seg-${seg}"><i class="${segIcon}"></i> ${segName}</span>`;

    let turnoverBadge = '';
    if (place.isChain) {
      turnoverBadge = `<span class="chain-badge" title="Grande Rede Corporativa de Supermercados"><i class="ri-store-2-line"></i> Grande Rede</span>`;
    } else if (seg === 'mercado_bairro') {
      turnoverBadge = `<span class="local-independent-badge" title="Mercado Independente de Bairro"><i class="ri-checkbox-circle-line"></i> Independente</span>`;
    }

    let routeStopBadge = '';
    if (AppState.isRouteActive && AppState.routeStops) {
      const stopIndex = AppState.routeStops.findIndex(s => s.id === place.id);
      if (stopIndex !== -1) {
        routeStopBadge = `<span style="background: linear-gradient(135deg, #10b981, #059669); color: #fff; font-weight: 800; padding: 2px 8px; border-radius: 12px; font-size: 0.72rem; margin-right: 4px; box-shadow: 0 2px 6px rgba(16,185,129,0.35);"><i class="ri-flag-fill"></i> ${stopIndex + 1}ª Parada</span>`;
      }
    }

    return `
      <div class="place-item ${isActive} ${stage === 'closed' ? 'place-visited' : ''} ${!openStatus.isOpen ? 'place-closed' : ''}" data-id="${place.id}" onclick="selectPlace('${place.id}', true)">
        <div class="place-item-left">
          ${stageDot}
          <span class="place-item-dot" style="background: ${!openStatus.isOpen ? '#64748b' : (AppState.segmentColors[seg] || 'var(--color-primary)')}"></span>
          <div class="place-item-info">
            <span class="place-item-name" title="${escapeHtml(place.name)}">${routeStopBadge}${escapeHtml(place.name)}</span>
            <div style="display:flex; align-items:center; gap:4px; flex-wrap:wrap; margin-top: 2px;">
              ${segmentBadge}
              ${turnoverBadge}
              ${cnpjBadge}
              ${distanceBadge}
              ${machineBadge}
              ${followUpTag}
              ${statusPill}
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function renderActiveRouteMarkers() {
  if (!AppState.routeMarkersGroup) return;
  AppState.routeMarkersGroup.clearLayers();
  
  if (!AppState.routeStops || AppState.routeStops.length === 0) return;

  const latlngs = [];

  AppState.routeStops.forEach((place, index) => {
    if (typeof place.lat !== 'number' || typeof place.lng !== 'number') return;
    latlngs.push([place.lat, place.lng]);

    const stopNum = index + 1;
    const stage = place.crmStage || (place.visited ? 'negotiating' : 'lead');
    let stageColor = '#3b82f6';
    let stageLabel = 'A Visitar';
    if (stage === 'rejected') {
      stageColor = '#ef4444';
      stageLabel = 'Recusado (Reconversão)';
    } else if (stage === 'negotiating') {
      stageColor = '#f59e0b';
      stageLabel = 'Em Negociação';
    } else if (stage === 'closed') {
      stageColor = '#10b981';
      stageLabel = 'Cliente Fechado';
    } else if (stage === 'follow_up') {
      stageColor = '#a855f7';
      stageLabel = 'Retorno Agendado';
    }

    const pinHtml = `
      <div class="route-stop-pin" style="color: ${stageColor};">
        <i class="ri-map-pin-2-fill"></i>
        <span class="route-pin-badge" style="background: ${stageColor};">${stopNum}</span>
      </div>
    `;

    const icon = L.divIcon({
      className: 'route-active-pin',
      html: pinHtml,
      iconSize: [36, 44],
      iconAnchor: [18, 42],
      popupAnchor: [0, -38]
    });

    const marker = L.marker([place.lat, place.lng], { icon, zIndexOffset: 2000 + stopNum });
    
    marker.on('click', () => {
      selectPlace(place.id, false);
    });

    marker.bindPopup(`
      <div class="route-pin-popup">
        <div class="route-pin-popup-badge" style="background: ${stageColor};">#${stopNum} • ${stageLabel}</div>
        <strong style="display:block; font-size: 0.95rem; margin-bottom: 0.2rem;">${escapeHtml(place.name)}</strong>
        <p style="font-size: 0.78rem; color: #64748b; margin: 0 0 0.5rem;">${escapeHtml(place.address || '')}</p>
        <button class="btn btn-sm btn-primary" onclick="selectPlace('${place.id}', true)">Ver Detalhes do Lead</button>
      </div>
    `);

    AppState.routeMarkersGroup.addLayer(marker);
  });

  if (latlngs.length > 0 && AppState.map) {
    AppState.map.fitBounds(L.latLngBounds(latlngs), { padding: [60, 60], maxZoom: 17 });
  }
}

function renderMapMarkers() {
  AppState.markersGroup.clearLayers();
  if (AppState.routeMarkersGroup) {
    AppState.routeMarkersGroup.clearLayers();
  }

  // Se o Modo Rota Ativa estiver ligado, exibe EXCLUSIVAMENTE os marcadores da rota
  if (AppState.isRouteActive) {
    renderActiveRouteMarkers();
    return;
  }

  const now = new Date();

  AppState.filteredPlaces.forEach(place => {
    const seg = place.commercialSegment || 'outro';
    const iconClass = AppState.segmentIcons[seg] || AppState.categoryIcons[place.category] || 'ri-map-pin-fill';
    const stage = place.crmStage || (place.visited ? 'negotiating' : 'lead');
    const openStatus = getPlaceOpenStatus(place, now);
    const isClosed = !openStatus.isOpen;
    const followUp = getFollowUpStatus(place);
    const turnoverPinClass = place.isHighTicket ? 'pin-high-ticket' : (place.isHighTurnover ? 'pin-high-turnover' : '');
    
    // Indicador de estágio no pin
    let stageBadgeHtml = '';
    if (stage === 'negotiating') {
      stageBadgeHtml = '<span class="pin-stage-badge negotiating" title="Em Negociação"><i class="ri-time-fill"></i></span>';
    } else if (stage === 'closed') {
      stageBadgeHtml = '<span class="pin-stage-badge closed" title="Cliente Fechado"><i class="ri-checkbox-circle-fill"></i></span>';
    } else if (stage === 'rejected') {
      stageBadgeHtml = '<span class="pin-stage-badge rejected" title="Sem Interesse"><i class="ri-close-fill"></i></span>';
    }

    const followUpBadgeHtml = followUp.isScheduled ? `<span class="pin-followup-badge" title="Retorno Agendado: ${followUp.label}"><i class="ri-calendar-event-fill"></i></span>` : '';

    // Criação do Ícone Customizado HTML por segmento
    const customIcon = L.divIcon({
      className: `custom-map-pin pin-seg-${seg} ${turnoverPinClass} stage-${stage} ${isClosed ? 'is-closed' : 'is-open'}`,
      html: `
        <div class="pin-icon-wrap" title="${escapeHtml(place.name)} - ${AppState.segmentNames[seg]} - ${openStatus.statusText}">
          <i class="${iconClass}"></i>
          ${stageBadgeHtml}
          ${followUpBadgeHtml}
          ${isClosed ? '<span class="pin-closed-indicator" title="Fechado agora"><i class="ri-time-line"></i></span>' : ''}
        </div>
      `,
      iconSize: [38, 38],
      iconAnchor: [19, 38],
      popupAnchor: [0, -36]
    });

    const marker = L.marker([place.lat, place.lng], { icon: customIcon });

    // Ao clicar no pin, abre diretamente o painel completo de detalhes do local
    marker.on('click', () => {
      selectPlace(place.id, false);
    });

    AppState.markersGroup.addLayer(marker);
  });
}

// --- SELEÇÃO DE UM LOCAL & EXIBIÇÃO DO DRAWER DE DETALHES ---
window.selectPlace = function(placeId, zoomIn = false) {
  AppState.activePlaceId = placeId;
  const place = AppState.places.find(p => p.id === placeId);
  if (!place) return;

  // Atualizar visual da lista
  document.querySelectorAll('.place-item').forEach(card => {
    card.classList.toggle('active', card.dataset.id === placeId);
  });

  // Voar suavemente até o marcador no mapa
  if (zoomIn && AppState.map) {
    AppState.map.flyTo([place.lat, place.lng], 16, { duration: 1.2 });
  }

  // Avaliação do status de abertura e estágio CRM
  const openStatus = getPlaceOpenStatus(place, new Date());
  const stage = place.crmStage || (place.visited ? 'negotiating' : 'lead');
  const followUp = getFollowUpStatus(place);

  // Preencher e abrir o Drawer de Detalhes
  const drawer = document.getElementById('placeDetailDrawer');
  const drawerContent = document.getElementById('drawerContent');
  const hasRealPhoto = Boolean(place.photo && place.photo.trim().length > 0 && !place.photo.includes('photo-1517248135467'));
  const catName = AppState.categoryNames[place.category] || place.category;
  
  const googleMapsRouteUrl = `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}`;
  const whatsappUrl = place.whatsapp ? `https://wa.me/${place.whatsapp.replace(/\D/g, '')}?text=Ol%C3%A1!%20Encontrei%20voc%C3%AAs%20no%20CityMap.` : null;

  const tagsHtml = (place.tags || []).map(t => `<span class="mini-tag">${escapeHtml(t)}</span>`).join('');

  const heroHtml = hasRealPhoto ? `
    <div class="drawer-hero-img" style="background-image: url('${escapeHtml(place.photo)}')">
      <div class="drawer-hero-overlay"></div>
    </div>
  ` : `
    <div class="drawer-hero-header-placeholder" style="background: linear-gradient(135deg, rgba(30, 41, 59, 0.95), rgba(15, 23, 42, 0.98)); border-bottom: 1px solid rgba(255,255,255,0.08); padding: 1.25rem 1.25rem 0.6rem; display: flex; align-items: center; justify-content: space-between; gap: 0.75rem;">
      <div style="display: flex; align-items: center; gap: 0.75rem;">
        <div style="width: 44px; height: 44px; border-radius: 10px; background: ${AppState.segmentColors[place.commercialSegment] || 'rgba(56, 189, 248, 0.2)'}22; border: 1px solid ${AppState.segmentColors[place.commercialSegment] || '#38bdf8'}44; display: flex; align-items: center; justify-content: center; color: ${AppState.segmentColors[place.commercialSegment] || '#38bdf8'}; font-size: 1.35rem;">
          <i class="${AppState.segmentIcons[place.commercialSegment] || (place.cnpj ? 'ri-file-text-fill' : 'ri-store-2-line')}"></i>
        </div>
        <div>
          <span style="font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.5px; color: ${AppState.segmentColors[place.commercialSegment] || '#38bdf8'}; font-weight: 700;">
            ${place.cnpj ? 'Empresa Registrada • Receita Federal' : (AppState.segmentNames[place.commercialSegment] || catName)}
          </span>
          <div style="font-size: 0.76rem; color: #94a3b8;">${escapeHtml(place.neighborhood || place.city || 'Franca - SP')}</div>
        </div>
      </div>
      ${place.cnpj ? `<span style="font-size: 0.68rem; padding: 3px 8px; border-radius: 4px; background: rgba(56, 189, 248, 0.15); color: #38bdf8; font-weight: 700; border: 1px solid rgba(56, 189, 248, 0.3);"><i class="ri-file-text-fill"></i> CNPJ OFICIAL</span>` : ''}
    </div>
  `;

  drawerContent.innerHTML = `
    ${heroHtml}
    <div class="drawer-body">
      <div class="drawer-meta-top">
        <span class="drawer-cat-badge" style="background: ${!openStatus.isOpen ? '#475569' : (AppState.segmentColors[place.commercialSegment] || 'var(--color-primary)')}">
          <i class="${AppState.segmentIcons[place.commercialSegment] || 'ri-store-2-line'}"></i> ${AppState.segmentNames[place.commercialSegment] || catName}
        </span>
        ${place.isChain ? '<span class="chain-badge" style="font-size:0.7rem; padding:2px 8px;"><i class="ri-store-2-line"></i> Grande Rede</span>' : (place.commercialSegment === 'mercado_bairro' ? '<span class="local-independent-badge" style="font-size:0.7rem; padding:2px 8px;"><i class="ri-checkbox-circle-line"></i> Mercado Independente</span>' : '')}
        ${place.rating ? `<span class="drawer-rating"><i class="ri-star-fill"></i> ${place.rating}</span>` : ''}
      </div>

      <!-- BANNER DE STATUS ABERTO / FECHADO EM TEMPO REAL -->
      <div class="drawer-status-banner ${openStatus.isUnknown ? 'status-unknown' : (openStatus.isOpen ? 'status-open' : 'status-closed')}">
        <div class="status-banner-left">
          <span class="status-pulse-dot ${openStatus.isOpen ? 'dot-open' : 'dot-closed'}"></span>
          <span class="status-banner-label">${openStatus.isOpen ? 'Aberto Agora' : 'Fechado no Momento'}</span>
        </div>
        <span class="status-banner-detail">${escapeHtml(openStatus.statusText)}</span>
      </div>

      <h2 class="drawer-title">${escapeHtml(place.name)}</h2>

      ${place.description ? `<p class="drawer-description">${escapeHtml(place.description)}</p>` : ''}

      <div class="drawer-info-grid">
        <div class="info-item">
          <i class="ri-map-pin-2-fill"></i>
          <span>${escapeHtml(place.address)}</span>
        </div>
        ${place._distanceMeters !== undefined ? `
          <div class="info-item">
            <i class="ri-navigation-fill" style="color: #38bdf8;"></i>
            <span style="color: #38bdf8; font-weight: 600;">Distância de você: ${formatDistance(place._distanceMeters)}</span>
          </div>
        ` : ''}
        ${place.hours ? `
          <div class="info-item">
            <i class="ri-time-fill"></i>
            <div class="hours-info-wrap">
              <span class="hours-badge ${openStatus.isOpen ? 'badge-open' : 'badge-closed'}">
                ${openStatus.isOpen ? '🟢 Aberto Agora' : '🔴 Fechado no Momento'}
              </span>
              <span class="hours-text">${escapeHtml(place.hours)}</span>
            </div>
          </div>
        ` : ''}
        ${place.phone ? `
          <div class="info-item">
            <i class="ri-phone-fill"></i>
            <a href="tel:${place.phone.replace(/\s/g, '')}" style="color: inherit; text-decoration: none;">${escapeHtml(place.phone)}</a>
          </div>
        ` : ''}
        ${place.cnpj ? `
          <div class="info-item" style="background: rgba(56, 189, 248, 0.08); padding: 10px 14px; border-radius: 8px; border: 1px solid rgba(56, 189, 248, 0.25); grid-column: 1 / -1; display: flex; flex-direction: column; gap: 6px;">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
              <span style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.5px; color: #38bdf8; font-weight: 700;">
                <i class="ri-file-text-fill"></i> Receita Federal • CNPJ Oficial
              </span>
              ${place.dataAbertura ? `<span style="font-size: 0.72rem; color: #94a3b8;"><i class="ri-calendar-line"></i> Abertura: ${escapeHtml(place.dataAbertura)}</span>` : ''}
            </div>

            <div style="display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap;">
              <strong style="color: #f8fafc; font-size: 0.95rem; font-family: monospace;">${escapeHtml(place.cnpj)}</strong>
              ${place.porte ? `<span style="font-size: 0.7rem; padding: 2px 6px; border-radius: 4px; background: rgba(56, 189, 248, 0.15); color: #38bdf8; font-weight: 600;">${escapeHtml(place.porte)}</span>` : ''}
            </div>

            ${place.razaoSocial && place.razaoSocial.toLowerCase() !== place.name.toLowerCase() ? `
              <div style="font-size: 0.76rem; color: #94a3b8; line-height: 1.3;">
                <span style="color: #64748b;">Razão Social:</span> <strong style="color: #cbd5e1;">${escapeHtml(place.razaoSocial)}</strong>
              </div>
            ` : ''}

            ${place.cnae ? `
              <div style="font-size: 0.75rem; color: #94a3b8; line-height: 1.35;">
                <span style="color: #64748b;">CNAE:</span> <span style="color: #cbd5e1;">${escapeHtml(place.cnae)}</span>
              </div>
            ` : ''}

            ${place.capitalSocial ? `
              <div style="font-size: 0.75rem; color: #94a3b8;">
                <span style="color: #64748b;">Capital Social:</span> <strong style="color: #34d399;">R$ ${Number(place.capitalSocial).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong>
              </div>
            ` : ''}

            ${place.faixaReceitaEstimada ? `
              <div style="font-size: 0.75rem; color: #94a3b8;">
                <span style="color: #64748b;">Faturamento Estimado:</span> <span style="color: #fbbf24;">${escapeHtml(place.faixaReceitaEstimada)}</span>
              </div>
            ` : ''}

            ${place.socios && place.socios.length > 0 ? `
              <div style="margin-top: 4px; padding-top: 6px; border-top: 1px dashed rgba(56, 189, 248, 0.2);">
                <span style="font-size: 0.72rem; color: #94a3b8; font-weight: 600; text-transform: uppercase;">Sócios & Administradores (QSA):</span>
                <div style="display: flex; flex-direction: column; gap: 3px; margin-top: 4px;">
                  ${place.socios.map(s => `
                    <div style="font-size: 0.75rem; color: #e2e8f0; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                      <span><i class="ri-user-line" style="color: #38bdf8; font-size: 0.75rem;"></i> ${escapeHtml(s.nome)}</span>
                      <span style="font-size: 0.68rem; color: #94a3b8;">${escapeHtml(s.qualificacao || 'Sócio')}</span>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}

            ${place.isGhostSuspect ? `
              <div style="margin-top: 4px; background: rgba(245, 158, 11, 0.15); border: 1px solid rgba(245, 158, 11, 0.35); border-radius: 6px; padding: 6px 10px; font-size: 0.75rem; color: #fbbf24; display: flex; align-items: flex-start; gap: 6px;">
                <i class="ri-alert-fill" style="font-size: 1rem; margin-top: 1px;"></i>
                <span><strong>Alerta Fantasma:</strong> ${escapeHtml(place.ghostReason || 'Múltiplos CNPJs registrados no mesmo endereço.')}</span>
              </div>
            ` : ''}
          </div>
        ` : ''}
      </div>

      ${tagsHtml ? `<div class="drawer-tags-wrap">${tagsHtml}</div>` : ''}

      <!-- BLOCO CRM: FUNIL DE VENDAS, RETORNO & MAQUININHA -->
      <div class="drawer-crm-card">
        <!-- VÍNCULO DE CARTEIRA / HIERARQUIA COMERCIAL -->
        <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 8px; padding: 8px 12px; margin-bottom: 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
          <div style="display: flex; align-items: center; gap: 6px; font-size: 0.76rem;">
            <i class="ri-user-star-line" style="color: #38bdf8; font-size: 0.9rem;"></i>
            <span style="color: var(--text-muted);">Carteira:</span>
            <strong style="color: ${place.assignedTo ? '#10b981' : '#f59e0b'};">
              ${place.assignedTo ? (CloudSync.currentUser && place.assignedTo === CloudSync.currentUser.id ? '👤 Sua Carteira (Agente)' : '👤 Agente Designado') : '🌐 Pool Geral (Sem Atribuição)'}
            </strong>
          </div>
          ${place.assignedAt ? `<span style="font-size: 0.68rem; color: #64748b;"><i class="ri-history-line"></i> ${new Date(place.assignedAt).toLocaleDateString('pt-BR')}</span>` : ''}
        </div>

        <div class="crm-card-header">
          <span class="crm-badge stage-${stage}">
            <i class="${stage === 'closed' ? 'ri-checkbox-circle-fill' : stage === 'negotiating' ? 'ri-time-fill' : stage === 'rejected' ? 'ri-close-circle-fill' : 'ri-user-line'}"></i>
            ${stage === 'closed' ? 'Fechado / Ganho' : stage === 'negotiating' ? 'Em Negociação' : stage === 'rejected' ? 'Sem Interesse' : 'Lead (A Visitar)'}
          </span>
          ${place.visitedAt ? `<span class="crm-visit-date"><i class="ri-calendar-line"></i> ${new Date(place.visitedAt).toLocaleDateString('pt-BR')}</span>` : ''}
        </div>

        <!-- SELETOR RÁPIDO DE ETAPA DO FUNIL -->
        <div class="crm-stage-selector">
          <button type="button" class="crm-stage-btn ${stage === 'lead' ? 'active stage-lead' : ''}" onclick="setPlaceCrmStage('${place.id}', 'lead')">⚪ A Visitar</button>
          <button type="button" class="crm-stage-btn ${stage === 'negotiating' ? 'active stage-negotiating' : ''}" onclick="setPlaceCrmStage('${place.id}', 'negotiating')">🟡 Negociação</button>
          <button type="button" class="crm-stage-btn ${stage === 'closed' ? 'active stage-closed' : ''}" onclick="setPlaceCrmStage('${place.id}', 'closed')">🟢 Fechado</button>
          <button type="button" class="crm-stage-btn ${stage === 'rejected' ? 'active stage-rejected' : ''}" onclick="setPlaceCrmStage('${place.id}', 'rejected')">🔴 Recusado</button>
        </div>

        <!-- AGENDAMENTO DE RETORNO (FOLLOW-UP) -->
        <div class="crm-followup-box">
          <div class="followup-header">
            <div style="display:flex; align-items:center; gap: 4px;">
              <i class="ri-calendar-event-fill" style="color: #38bdf8;"></i>
              <span>Agendar Retorno:</span>
            </div>
            ${place.followUpDate ? `<button type="button" class="btn-clear-followup" onclick="clearPlaceFollowUp('${place.id}')"><i class="ri-delete-bin-line"></i> Cancelar</button>` : ''}
          </div>
          
          <div class="followup-inputs-row">
            <input type="date" id="drawerFollowUpDate" value="${place.followUpDate || ''}" onchange="savePlaceFollowUp('${place.id}')">
            <input type="time" id="drawerFollowUpTime" value="${place.followUpTime || ''}" onchange="savePlaceFollowUp('${place.id}')">
          </div>

          <div class="followup-quick-chips">
            <button type="button" class="quick-chip" onclick="setQuickFollowUp('${place.id}', 0, '14:00')">Hoje 14h</button>
            <button type="button" class="quick-chip" onclick="setQuickFollowUp('${place.id}', 1, '10:00')">Amanhã 10h</button>
            <button type="button" class="quick-chip" onclick="setQuickFollowUp('${place.id}', 3, '15:00')">Em 3 dias</button>
            <button type="button" class="quick-chip" onclick="setQuickFollowUp('${place.id}', 7, '10:00')">Próx. Semana</button>
          </div>

          <input type="text" class="crm-notes-input followup-note" placeholder="Motivo do retorno (ex: Falar com o sócio Carlos sobre taxas)..." value="${escapeHtml(place.followUpNotes || '')}" onblur="savePlaceFollowUpNotes('${place.id}', this.value)">
        </div>

        <!-- MAQUININHA DE CARTÃO -->
        <div class="crm-machine-box">
          <div class="machine-label">
            <i class="ri-bank-card-fill"></i>
            <span>Maquininha Utilizada:</span>
          </div>
          <select class="crm-machine-select" onchange="updatePlaceCardMachine('${place.id}', this.value)">
            <option value="" ${!place.cardMachine ? 'selected' : ''}>❓ Não Informado</option>
            <option value="Stone" ${place.cardMachine === 'Stone' ? 'selected' : ''}>🟢 Stone</option>
            <option value="Cielo" ${place.cardMachine === 'Cielo' ? 'selected' : ''}>🔵 Cielo</option>
            <option value="Rede" ${place.cardMachine === 'Rede' ? 'selected' : ''}>🟠 Rede</option>
            <option value="PagBank" ${place.cardMachine === 'PagBank' ? 'selected' : ''}>🟡 PagBank / PagSeguro</option>
            <option value="Getnet" ${place.cardMachine === 'Getnet' ? 'selected' : ''}>🔴 Getnet</option>
            <option value="SafraPay" ${place.cardMachine === 'SafraPay' ? 'selected' : ''}>🟣 SafraPay</option>
            <option value="InfinitePay" ${place.cardMachine === 'InfinitePay' ? 'selected' : ''}>⚡ InfinitePay</option>
            <option value="Mercado Pago" ${place.cardMachine === 'Mercado Pago' ? 'selected' : ''}>🔹 Mercado Pago</option>
            <option value="Ton" ${place.cardMachine === 'Ton' ? 'selected' : ''}>🟩 Ton</option>
            <option value="C6 Bank" ${place.cardMachine === 'C6 Bank' ? 'selected' : ''}>⬛ C6 Bank</option>
            <option value="Outra" ${place.cardMachine === 'Outra' ? 'selected' : ''}>⚪ Outra</option>
          </select>
        </div>

        <div class="crm-notes-box">
          <div class="notes-header">
            <i class="ri-file-edit-line"></i>
            <span>Anotações Gerais de Negociação:</span>
          </div>
          <textarea class="crm-notes-input" placeholder="Ex: Falei com o proprietário João, taxa atual 2.1%, proposta feita..." onblur="savePlaceCrmNotes('${place.id}', this.value)">${escapeHtml(place.crmNotes || '')}</textarea>
        </div>
      </div>

      <div class="drawer-actions-grid">
        <a href="${googleMapsRouteUrl}" target="_blank" class="btn btn-route">
          <i class="ri-navigation-fill"></i> Como Chegar
        </a>
        <button class="btn btn-route-planner" onclick="addPlaceDirectlyToRoute('${place.id}')">
          <i class="ri-route-line"></i> + Adicionar à Rota
        </button>
      </div>

      ${whatsappUrl ? `
        <div style="margin-top: 0.5rem;">
          <a href="${whatsappUrl}" target="_blank" class="btn btn-whatsapp" style="width: 100%;">
            <i class="ri-whatsapp-line"></i> Conversar no WhatsApp
          </a>
        </div>
      ` : ''}

      <div class="drawer-management-bar">
        <button class="btn btn-secondary btn-sm" onclick="openAddModal('${place.id}')">
          <i class="ri-edit-line"></i> Editar
        </button>
        <button class="btn btn-secondary btn-sm text-danger" onclick="deletePlace('${place.id}')">
          <i class="ri-delete-bin-line"></i> Excluir
        </button>
      </div>
    </div>
  `;

  drawer.classList.add('open');

  // Fechar sidebar no mobile para mostrar o local
  if (window.innerWidth <= 900) {
    document.getElementById('sidebar').classList.remove('mobile-open');
  }
};

window.copyCoordinates = function(lat, lng) {
  navigator.clipboard.writeText(`${lat}, ${lng}`);
  showToast('Coordenadas copiadas para a área de transferência!');
};

// --- CADASTRO E EDIÇÃO DE LOCAIS (MODAL) ---
function openAddModal(placeId = null, defaultLat = null, defaultLng = null) {
  const modal = document.getElementById('placeModal');
  const form = document.getElementById('placeForm');
  const title = document.getElementById('modalTitle');

  form.reset();
  document.getElementById('placeId').value = '';

  if (placeId) {
    title.textContent = 'Editar Local';
    const place = AppState.places.find(p => p.id === placeId);
    if (place) {
      document.getElementById('placeId').value = place.id;
      document.getElementById('placeName').value = place.name;
      document.getElementById('placeCategory').value = place.category;
      document.getElementById('placeAddress').value = place.address;
      document.getElementById('placeLat').value = place.lat;
      document.getElementById('placeLng').value = place.lng;
      document.getElementById('placePhone').value = place.phone || '';
      document.getElementById('placeWhatsapp').value = place.whatsapp || '';
      document.getElementById('placeHours').value = place.hours || '';
      document.getElementById('placeRating').value = place.rating || 5.0;
      document.getElementById('placePhoto').value = place.photo || '';
      document.getElementById('placeDescription').value = place.description || '';
      document.getElementById('placeCardMachine').value = place.cardMachine || '';
      document.getElementById('placeCrmStage').value = place.crmStage || (place.visited ? 'negotiating' : 'lead');
      document.getElementById('placeFollowUpDate').value = place.followUpDate || '';
      document.getElementById('placeFollowUpTime').value = place.followUpTime || '';
      document.getElementById('placeCrmNotes').value = place.crmNotes || '';
      document.getElementById('placeTags').value = (place.tags || []).join(', ');
    }
  } else {
    title.textContent = 'Cadastrar Novo Local';
    if (defaultLat && defaultLng) {
      document.getElementById('placeLat').value = defaultLat.toFixed(6);
      document.getElementById('placeLng').value = defaultLng.toFixed(6);
      reverseGeocode(defaultLat, defaultLng);
    } else {
      const center = AppState.map.getCenter();
      document.getElementById('placeLat').value = center.lat.toFixed(6);
      document.getElementById('placeLng').value = center.lng.toFixed(6);
    }
  }

  modal.classList.add('open');
}

function closePlaceModal() {
  document.getElementById('placeModal').classList.remove('open');
}

// --- GEOCODING (NOMINATIM OPENSTREETMAP) ---
async function geocodeAddress() {
  const address = document.getElementById('placeAddress').value.trim();
  if (!address) {
    showToast('Digite um endereço para buscar as coordenadas.');
    return;
  }

  const btn = document.getElementById('geocodeAddressBtn');
  const originalHtml = btn.innerHTML;
  btn.innerHTML = `<i class="ri-loader-4-line ri-spin"></i> Buscando...`;
  btn.disabled = true;

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`;
    const res = await fetch(url, { headers: { 'Accept-Language': 'pt-BR' } });
    const data = await res.json();

    if (data && data.length > 0) {
      document.getElementById('placeLat').value = parseFloat(data[0].lat).toFixed(6);
      document.getElementById('placeLng').value = parseFloat(data[0].lon).toFixed(6);
      showToast('Coordenadas encontradas com sucesso!');
    } else {
      showToast('Endereço não localizado com precisão. Insira as coordenadas manualmente.');
    }
  } catch (err) {
    console.error('Erro na geocodificação:', err);
    showToast('Erro ao consultar serviço de mapa.');
  } finally {
    btn.innerHTML = originalHtml;
    btn.disabled = false;
  }
}

async function reverseGeocode(lat, lng) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`;
    const res = await fetch(url, { headers: { 'Accept-Language': 'pt-BR' } });
    const data = await res.json();
    if (data && data.display_name) {
      const addressInput = document.getElementById('placeAddress');
      if (!addressInput.value) {
        addressInput.value = data.display_name;
      }
    }
  } catch (e) {
    console.warn('Erro no reverse geocoding:', e);
  }
}

// --- EXCLUSÃO DE LOCAL ---
window.deletePlace = function(placeId) {
  if (confirm('Tem certeza que deseja excluir este local?')) {
    AppState.places = AppState.places.filter(p => p.id !== placeId);
    savePlaces();
    document.getElementById('placeDetailDrawer').classList.remove('open');
    updateUI();
    showToast('Local excluído com sucesso!');
  }
};

// --- PLANEJADOR DE ROTAS & EXPORTAÇÃO PARA O GOOGLE MAPS ---
function openRouteModal() {
  populateRoutePlaceSelector();
  renderRouteStopsList();
  document.getElementById('routeModal').classList.add('open');
}

function closeRouteModal() {
  document.getElementById('routeModal').classList.remove('open');
}

function populateRoutePlaceSelector() {
  const select = document.getElementById('routePlaceSelector');
  select.innerHTML = '<option value="">-- Escolha um local cadastrado para adicionar à rota --</option>';
  
  AppState.places.forEach(place => {
    const isAlreadyAdded = AppState.routeStops.some(s => s.id === place.id);
    const option = document.createElement('option');
    option.value = place.id;
    option.textContent = `${place.name} (${AppState.categoryNames[place.category] || place.category}) - ${place.address}`;
    if (isAlreadyAdded) option.disabled = true;
    select.appendChild(option);
  });
}

function addStopToRoute(placeId) {
  if (!placeId) return;
  const place = AppState.places.find(p => p.id === placeId);
  if (!place) return;

  if (AppState.routeStops.some(s => s.id === placeId)) {
    showToast('Este local já está na rota.');
    return;
  }

  AppState.routeStops.push(place);
  populateRoutePlaceSelector();
  renderRouteStopsList();
}

function removeStopFromRoute(index) {
  AppState.routeStops.splice(index, 1);
  populateRoutePlaceSelector();
  renderRouteStopsList();
}

function moveStop(index, direction) {
  const newIndex = index + direction;
  if (newIndex < 0 || newIndex >= AppState.routeStops.length) return;
  const temp = AppState.routeStops[index];
  AppState.routeStops[index] = AppState.routeStops[newIndex];
  AppState.routeStops[newIndex] = temp;
  renderRouteStopsList();
}

function renderRouteStopsList() {
  const list = document.getElementById('routeStopsList');
  const googleBtn = document.getElementById('openGoogleMapsRouteBtn');
  const drawBtn = document.getElementById('drawRouteOnMapBtn');
  const summary = document.getElementById('routeSummary');

  if (AppState.routeStops.length === 0) {
    list.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 1.5rem; font-size: 0.82rem;">
        <i class="ri-route-line" style="font-size: 1.8rem; display: block; margin-bottom: 0.3rem;"></i>
        Nenhuma parada adicionada ainda. Selecione locais acima para montar seu itinerário.
      </div>
    `;
    googleBtn.disabled = true;
    drawBtn.disabled = true;
    summary.style.display = 'none';
    return;
  }

  list.innerHTML = AppState.routeStops.map((stop, i) => `
    <div class="route-stop-item">
      <div class="route-stop-info">
        <span class="route-stop-num">${i + 1}</span>
        <span class="route-stop-name" title="${escapeHtml(stop.name)} - ${escapeHtml(stop.address)}">${escapeHtml(stop.name)}</span>
      </div>
      <div class="route-stop-actions">
        ${i > 0 ? `<button class="stop-btn" onclick="moveStop(${i}, -1)" title="Subir"><i class="ri-arrow-up-s-line"></i></button>` : ''}
        ${i < AppState.routeStops.length - 1 ? `<button class="stop-btn" onclick="moveStop(${i}, 1)" title="Descer"><i class="ri-arrow-down-s-line"></i></button>` : ''}
        <button class="stop-btn delete" onclick="removeStopFromRoute(${i})" title="Remover"><i class="ri-delete-bin-line"></i></button>
      </div>
    </div>
  `).join('');

  // Habilitar botões se tiver pelo menos 2 pontos (origem e destino)
  const canRoute = AppState.routeStops.length >= 2;
  googleBtn.disabled = !canRoute;
  drawBtn.disabled = !canRoute;

  // Calcular distância estimada em linha reta
  summary.style.display = 'flex';
  document.getElementById('routeStopsCount').textContent = `${AppState.routeStops.length} paradas na rota`;
  
  let totalKm = 0;
  for (let i = 0; i < AppState.routeStops.length - 1; i++) {
    totalKm += calculateDistanceKm(
      AppState.routeStops[i].lat, AppState.routeStops[i].lng,
      AppState.routeStops[i+1].lat, AppState.routeStops[i+1].lng
    );
  }
  document.getElementById('routeTotalDist').textContent = `Distância estimada: ~${totalKm.toFixed(1)} km`;
}

function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

// Abrir a rota completa com waypoints no Google Maps
function openGoogleMapsRoute() {
  if (AppState.routeStops.length < 2) {
    showToast('Adicione pelo menos 2 pontos para gerar a rota.');
    return;
  }

  const origin = `${AppState.routeStops[0].lat},${AppState.routeStops[0].lng}`;
  const destination = `${AppState.routeStops[AppState.routeStops.length - 1].lat},${AppState.routeStops[AppState.routeStops.length - 1].lng}`;
  
  let waypoints = '';
  if (AppState.routeStops.length > 2) {
    const middleStops = AppState.routeStops.slice(1, -1);
    waypoints = `&waypoints=${middleStops.map(s => `${s.lat},${s.lng}`).join('|')}`;
  }

  // URL universal da API de Rotas do Google Maps
  const travelMode = AppState.routeTravelMode || 'driving';
  const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${waypoints}&travelmode=${travelMode}`;
  
  window.open(googleMapsUrl, '_blank');
  showToast('Abrindo rota completa no Google Maps!');
}

// Traçar linha da rota visualmente no mapa do Leaflet
async function drawRouteOnMap() {
  if (AppState.routeStops.length < 2) return;

  if (AppState.routePolyline) {
    AppState.map.removeLayer(AppState.routePolyline);
    AppState.routePolyline = null;
  }

  // Tentar traçado de ruas via OSRM Routing API gratuito
  try {
    const coordsStr = AppState.routeStops.map(s => `${s.lng},${s.lat}`).join(';');
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordsStr}?overview=full&geometries=geojson`;
    
    const res = await fetch(osrmUrl);
    const data = await res.json();

    if (data && data.routes && data.routes.length > 0) {
      const geojsonRoute = data.routes[0].geometry;
      const latlngs = geojsonRoute.coordinates.map(c => [c[1], c[0]]);

      AppState.routePolyline = L.polyline(latlngs, {
        color: '#10b981',
        weight: 6,
        opacity: 0.9,
        dashArray: '1, 8',
        lineCap: 'round'
      }).addTo(AppState.map);

      AppState.map.fitBounds(AppState.routePolyline.getBounds(), { padding: [50, 50] });
    } else {
      fallbackStraightPolyline();
    }
  } catch (e) {
    console.warn('OSRM indisponível, usando linha direta:', e);
    fallbackStraightPolyline();
  }

  closeRouteModal();
  showToast('Rota traçada no mapa!');
}

// Otimização Automática do Trajeto (Algoritmo TSP Nearest Neighbor)
function optimizeRouteOrder() {
  if (AppState.routeStops.length <= 2) {
    showToast('A rota já está na ordem direta de início e fim.');
    return;
  }

  const optimized = [];
  const unvisited = [...AppState.routeStops];

  // Inicia com o primeiro ponto definido como origem
  let current = unvisited.shift();
  optimized.push(current);

  while (unvisited.length > 0) {
    let nearestIndex = 0;
    let shortestDist = Infinity;

    for (let i = 0; i < unvisited.length; i++) {
      const dist = calculateDistanceKm(current.lat, current.lng, unvisited[i].lat, unvisited[i].lng);
      if (dist < shortestDist) {
        shortestDist = dist;
        nearestIndex = i;
      }
    }

    current = unvisited.splice(nearestIndex, 1)[0];
    optimized.push(current);
  }

  AppState.routeStops = optimized;
  renderRouteStopsList();
  showToast('Trajeto otimizado com a rota mais fácil e rápida!');
}

window.addPlaceDirectlyToRoute = function(placeId) {
  addStopToRoute(placeId);
  showToast('Local adicionado à sua rota com sucesso!');
  openRouteModal();
};

function fallbackStraightPolyline() {
  const points = AppState.routeStops.map(s => [s.lat, s.lng]);
  AppState.routePolyline = L.polyline(points, {
    color: '#10b981',
    weight: 5,
    opacity: 0.85,
    dashArray: '8, 8'
  }).addTo(AppState.map);
  AppState.map.fitBounds(AppState.routePolyline.getBounds(), { padding: [50, 50] });
}

window.moveStop = moveStop;
window.removeStopFromRoute = removeStopFromRoute;

// =============================================================================
// INTELIGÊNCIA GEOGRÁFICA: REGIONALIZAÇÃO, CENTRO & BAIRROS
// =============================================================================
const CITY_CENTER_COORDS = [-20.5386, -47.4009]; // Marco Zero de Franca/SP (Praça N. Sra. da Conceição / Centro)

function getPlaceNeighborhood(place) {
  if (!place) return '';
  if (place.neighborhood && typeof place.neighborhood === 'string' && place.neighborhood.trim()) {
    return place.neighborhood.trim();
  }
  if (place.bairro && typeof place.bairro === 'string' && place.bairro.trim()) {
    return place.bairro.trim();
  }
  if (place.address && typeof place.address === 'string') {
    const m = place.address.match(/-\s*([^,-]+),\s*(?:Franca|\d{5}|SP)/i);
    if (m && m[1]) return m[1].trim();
  }
  return '';
}

function getPlaceRegion(place) {
  if (!place || typeof place.lat !== 'number' || typeof place.lng !== 'number') {
    return 'centro';
  }
  const b = getPlaceNeighborhood(place).toLowerCase();
  const distToCenter = calculateDistanceKm(CITY_CENTER_COORDS[0], CITY_CENTER_COORDS[1], place.lat, place.lng);
  
  // Se o bairro é explicitamente Centro ou está dentro do raio central de ~1.6km
  if (b.includes('centro') || distToCenter <= 1.6) {
    return 'centro';
  }
  
  const dLat = place.lat - CITY_CENTER_COORDS[0]; // Hemisfério sul: lat maior = mais ao Norte
  const dLng = place.lng - CITY_CENTER_COORDS[1]; // lng maior = mais a Leste
  
  if (dLat > 0.015 && Math.abs(dLng) < 0.04) {
    return 'norte';
  }
  if (dLat < -0.015 && Math.abs(dLng) < 0.04) {
    return 'sul';
  }
  if (dLng > 0.015) {
    return 'leste';
  }
  if (dLng < -0.015) {
    return 'oeste';
  }
  
  if (dLat > 0) return 'norte';
  return 'sul';
}

function getAllAvailableNeighborhoods() {
  const map = new Map();
  AppState.places.forEach(p => {
    const b = getPlaceNeighborhood(p);
    if (b) {
      const normalized = b.trim();
      const cap = normalized.charAt(0).toUpperCase() + normalized.slice(1);
      map.set(cap, (map.get(cap) || 0) + 1);
    }
  });
  return Array.from(map.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

function getRegionCounts() {
  const counts = { centro: 0, norte: 0, sul: 0, leste: 0, oeste: 0 };
  AppState.places.forEach(p => {
    const r = getPlaceRegion(p);
    if (counts[r] !== undefined) counts[r]++;
  });
  return counts;
}

// =============================================================================
// ASSISTENTE DE ROTA INTELIGENTE PAP (PROSPEÇÃO DIRIGIDA)
// =============================================================================
function openSmartRouteModal() {
  // 1. Atualiza contadores de estabelecimentos por região
  const counts = getRegionCounts();
  const elCentro = document.getElementById('countRegionCentro');
  const elNorte = document.getElementById('countRegionNorte');
  const elSul = document.getElementById('countRegionSul');
  const elLeste = document.getElementById('countRegionLeste');
  const elOeste = document.getElementById('countRegionOeste');
  
  if (elCentro) elCentro.textContent = `${counts.centro} leads`;
  if (elNorte) elNorte.textContent = `${counts.norte} leads`;
  if (elSul) elSul.textContent = `${counts.sul} leads`;
  if (elLeste) elLeste.textContent = `${counts.leste} leads`;
  if (elOeste) elOeste.textContent = `${counts.oeste} leads`;

  // 2. Popula o seletor de bairros mapeados
  const select = document.getElementById('smartBairroSelect');
  if (select) {
    const bairros = getAllAvailableNeighborhoods();
    select.innerHTML = '<option value="">-- Selecione um bairro mapeado --</option>' +
      bairros.map(b => `<option value="${escapeHtml(b.name)}">${escapeHtml(b.name)} (${b.count} leads)</option>`).join('');
  }

  // 3. Atualiza prévia e exibe o modal
  updateSmartRoutePreview();
  const modal = document.getElementById('smartRouteModal');
  if (modal) modal.classList.add('open');
}

function closeSmartRouteModal() {
  const modal = document.getElementById('smartRouteModal');
  if (modal) modal.classList.remove('open');
}

function updateSmartRoutePreview() {
  const activeRegionCard = document.querySelector('.smart-region-card.active');
  const region = activeRegionCard ? activeRegionCard.dataset.region : 'centro';
  const selectedBairro = (document.getElementById('smartBairroSelect') || {}).value || '';
  
  const checkedBoxes = Array.from(document.querySelectorAll('input[name="smartStatus"]:checked')).map(cb => cb.value);
  const limitInput = document.getElementById('smartRouteLimitInput');
  const limit = limitInput ? parseInt(limitInput.value, 10) || 10 : 10;
  
  const candidates = AppState.places.filter(p => {
    if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return false;
    
    // Filtro por status CRM
    const stage = p.crmStage || (p.visited ? 'negotiating' : 'lead');
    let matchStatus = false;
    if (checkedBoxes.includes(stage)) matchStatus = true;
    if (checkedBoxes.includes('follow_up') && p.followUpDate) matchStatus = true;
    if (!matchStatus) return false;
    
    // Filtro por região ou bairro
    if (region === 'bairro') {
      if (!selectedBairro) return true;
      const b = getPlaceNeighborhood(p).toLowerCase();
      return b.includes(selectedBairro.toLowerCase()) || selectedBairro.toLowerCase().includes(b);
    } else if (region === 'gps') {
      if (AppState.userCoordinates) {
        const d = calculateDistanceKm(AppState.userCoordinates[0], AppState.userCoordinates[1], p.lat, p.lng);
        return d <= 5.0;
      }
      return true;
    } else {
      return getPlaceRegion(p) === region;
    }
  });

  const countEl = document.getElementById('smartPreviewCount');
  const tipEl = document.getElementById('smartPreviewTip');
  
  if (countEl) {
    if (candidates.length === 0) {
      countEl.innerHTML = `<span style="color: #f87171;"><i class="ri-alert-line"></i> Nenhum estabelecimento encontrado com este filtro</span>`;
      if (tipEl) {
        tipEl.textContent = 'Não encontramos leads com esse status nesta região. Dica: selecione outro status (ex: Novos Leads ou Recusados) ou altere a região.';
      }
    } else {
      const targetCount = Math.min(candidates.length, limit);
      countEl.innerHTML = `<span style="color: #34d399;"><i class="ri-checkbox-circle-line"></i> ${candidates.length} leads compatíveis encontrados</span> (Circuito gerará ${targetCount} paradas)`;
      if (tipEl) {
        const labels = checkedBoxes.map(s => {
          if (s === 'rejected') return '🔴 Recusados';
          if (s === 'lead') return '⚪ Novos Leads';
          if (s === 'negotiating') return '🟡 Em Negociação';
          if (s === 'follow_up') return '📅 Retornos Agendados';
          if (s === 'closed') return '🟢 Clientes Fechados';
          return s;
        }).join(', ');
        tipEl.textContent = `Foco ativo: ${labels || 'Nenhum'}. As paradas serão otimizadas pelo menor percurso a pé ou de veículo.`;
      }
    }
  }
}

function generateSmartRoute() {
  const activeRegionCard = document.querySelector('.smart-region-card.active');
  const region = activeRegionCard ? activeRegionCard.dataset.region : 'centro';
  const selectedBairro = (document.getElementById('smartBairroSelect') || {}).value || '';
  
  const checkedBoxes = Array.from(document.querySelectorAll('input[name="smartStatus"]:checked')).map(cb => cb.value);
  if (checkedBoxes.length === 0) {
    showToast('Por favor, marque pelo menos um status de lead para visitar.');
    return;
  }
  
  const limitInput = document.getElementById('smartRouteLimitInput');
  const limit = Math.max(2, Math.min(50, limitInput ? parseInt(limitInput.value, 10) || 10 : 10));
  const transportMode = (document.querySelector('input[name="smartTransportMode"]:checked') || {}).value || 'driving';
  AppState.routeTravelMode = transportMode;

  let originPoint = CITY_CENTER_COORDS;
  if (region === 'gps' && AppState.userCoordinates) {
    originPoint = AppState.userCoordinates;
  } else if (region === 'norte') {
    originPoint = [-20.5050, -47.4100];
  } else if (region === 'sul') {
    originPoint = [-20.5650, -47.3850];
  } else if (region === 'leste') {
    originPoint = [-20.5450, -47.3750];
  } else if (region === 'oeste') {
    originPoint = [-20.5400, -47.4250];
  }

  let candidates = AppState.places.filter(p => {
    if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return false;
    
    const stage = p.crmStage || (p.visited ? 'negotiating' : 'lead');
    let matchStatus = false;
    if (checkedBoxes.includes(stage)) matchStatus = true;
    if (checkedBoxes.includes('follow_up') && p.followUpDate) matchStatus = true;
    if (!matchStatus) return false;
    
    if (region === 'bairro') {
      if (!selectedBairro) return true;
      const b = getPlaceNeighborhood(p).toLowerCase();
      return b.includes(selectedBairro.toLowerCase()) || selectedBairro.toLowerCase().includes(b);
    } else if (region === 'gps') {
      if (AppState.userCoordinates) {
        const d = calculateDistanceKm(AppState.userCoordinates[0], AppState.userCoordinates[1], p.lat, p.lng);
        return d <= 6.0;
      }
      return true;
    } else {
      return getPlaceRegion(p) === region;
    }
  });

  if (candidates.length === 0) {
    showToast('Nenhum estabelecimento encontrado com esses critérios. Tente selecionar outro status ou região.');
    return;
  }

  // 1. Calcula a distância de cada candidato até a origem de partida
  candidates.forEach(p => {
    p._distToOrigin = calculateDistanceKm(originPoint[0], originPoint[1], p.lat, p.lng);
  });

  // 2. Ordena pelos mais próximos da partida e pega até o limite
  candidates.sort((a, b) => a._distToOrigin - b._distToOrigin);
  const selectedPool = candidates.slice(0, limit);

  // 3. Aplica otimização TSP (Vizinho Mais Próximo)
  const optimizedRoute = [];
  const unvisited = [...selectedPool];
  let curLat = originPoint[0];
  let curLng = originPoint[1];

  while (unvisited.length > 0) {
    let nearestIdx = 0;
    let shortestDist = Infinity;
    for (let i = 0; i < unvisited.length; i++) {
      const d = calculateDistanceKm(curLat, curLng, unvisited[i].lat, unvisited[i].lng);
      if (d < shortestDist) {
        shortestDist = d;
        nearestIdx = i;
      }
    }
    const nextStop = unvisited.splice(nearestIdx, 1)[0];
    optimizedRoute.push(nextStop);
    curLat = nextStop.lat;
    curLng = nextStop.lng;
  }

  // 4. Calcula distância total estimada
  let totalKm = 0;
  for (let i = 0; i < optimizedRoute.length - 1; i++) {
    totalKm += calculateDistanceKm(optimizedRoute[i].lat, optimizedRoute[i].lng, optimizedRoute[i+1].lat, optimizedRoute[i+1].lng);
  }

  // 5. Nome da Rota & Identificação
  const nameInput = document.getElementById('smartRouteNameInput');
  const regionLabel = region === 'bairro' ? (selectedBairro || 'Bairro') : (region.charAt(0).toUpperCase() + region.slice(1));
  const statusLabels = checkedBoxes.includes('rejected') ? 'Recusados' : (checkedBoxes.includes('lead') ? 'Novos' : 'Leads');
  const defaultName = `Rota ${regionLabel} - ${statusLabels} (${optimizedRoute.length} paradas)`;
  const routeName = (nameInput && nameInput.value.trim()) ? nameInput.value.trim() : defaultName;
  const routeId = 'route_' + Date.now();

  // 6. Salva no sistema se o checkbox estiver ativo
  const shouldSave = (document.getElementById('smartRouteSaveCheck') || {}).checked !== false;
  if (shouldSave) {
    saveRouteToStorage({
      id: routeId,
      name: routeName,
      createdAt: new Date().toISOString(),
      region: region,
      statusFilter: checkedBoxes,
      stops: optimizedRoute,
      totalDistanceKm: totalKm
    });
  }

  // 7. ATIVA O MODO ROTA ATIVA: APENAS OS LEADS DA ROTA FICAM NO MAPA E NA SIDEBAR
  activateRouteMode(optimizedRoute, routeName, routeId);
}

// =============================================================================
// GERENCIADOR DE MODO ROTA ATIVA (FOCO EXCLUSIVO NOS LEADS DA ROTA)
// =============================================================================
function activateRouteMode(stops, routeName, routeId = null) {
  if (!stops || stops.length === 0) {
    showToast('Nenhuma parada encontrada para ativar na rota.');
    return;
  }

  AppState.isRouteActive = true;
  AppState.routeStops = [...stops];
  AppState.activeRouteName = routeName || 'Circuito Ativo';
  AppState.activeRouteId = routeId || ('route_' + Date.now());

  // Atualiza banner de rota ativa na sidebar
  const banner = document.getElementById('activeRouteBanner');
  const nameEl = document.getElementById('activeRouteNameDisplay');
  const metaEl = document.getElementById('activeRouteMetaDisplay');
  
  if (nameEl) nameEl.textContent = AppState.activeRouteName;
  if (metaEl) {
    let totalKm = 0;
    for (let i = 0; i < stops.length - 1; i++) {
      totalKm += calculateDistanceKm(stops[i].lat, stops[i].lng, stops[i+1].lat, stops[i+1].lng);
    }
    metaEl.textContent = `${stops.length} paradas • ~${totalKm.toFixed(1)} km`;
  }
  if (banner) banner.style.display = 'flex';

  // Fecha modais para limpar a visão do usuário
  closeSmartRouteModal();
  closeRouteModal();
  closeSavedRoutesModal();

  // Habilita botões do itinerário
  const googleBtn = document.getElementById('openGoogleMapsRouteBtn');
  const focusBtn = document.getElementById('focusActiveRouteBtn');
  if (googleBtn) googleBtn.disabled = false;
  if (focusBtn) focusBtn.disabled = false;

  // Atualiza lista lateral e marcadores (agora EXCLUSIVAMENTE os da rota)
  updateUI();
  drawRouteOnMap();

  showToast(`🚀 Rota ativada: Mostrando apenas as ${stops.length} paradas no mapa!`);
}

function exitRouteMode() {
  AppState.isRouteActive = false;
  AppState.activeRouteName = '';
  AppState.activeRouteId = null;

  // Esconde o banner de rota ativa
  const banner = document.getElementById('activeRouteBanner');
  if (banner) banner.style.display = 'none';

  // Remove traçado e marcadores da rota
  if (AppState.routePolyline) {
    AppState.map.removeLayer(AppState.routePolyline);
    AppState.routePolyline = null;
  }
  if (AppState.routeMarkersGroup) {
    AppState.routeMarkersGroup.clearLayers();
  }

  // Restaura todos os milhares de estabelecimentos no mapa
  updateUI();

  showToast('Modo Rota encerrado. Todos os estabelecimentos voltaram ao mapa.');
}

// =============================================================================
// SISTEMA DE ROTAS SALVAS NO LOCALSTORAGE
// =============================================================================
const SAVED_ROUTES_STORAGE_KEY = 'citymap_saved_routes_v1';

function getSavedRoutes() {
  try {
    const raw = localStorage.getItem(SAVED_ROUTES_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.warn('Erro ao carregar rotas salvas:', e);
    return [];
  }
}

function saveRouteToStorage(routeObj) {
  const routes = getSavedRoutes();
  const existingIdx = routes.findIndex(r => r.id === routeObj.id);
  if (existingIdx !== -1) {
    routes[existingIdx] = routeObj;
  } else {
    routes.unshift(routeObj);
  }
  localStorage.setItem(SAVED_ROUTES_STORAGE_KEY, JSON.stringify(routes));
  updateSavedRoutesBadge();
}

function deleteSavedRoute(routeId) {
  if (!confirm('Deseja realmente excluir esta rota salva?')) return;
  let routes = getSavedRoutes();
  routes = routes.filter(r => r.id !== routeId);
  localStorage.setItem(SAVED_ROUTES_STORAGE_KEY, JSON.stringify(routes));
  updateSavedRoutesBadge();
  renderSavedRoutesList();
  showToast('Rota excluída com sucesso.');
}

function updateSavedRoutesBadge() {
  const routes = getSavedRoutes();
  const count = routes.length;
  const b1 = document.getElementById('savedRoutesCountBadge');
  const b2 = document.getElementById('savedRoutesBadge');
  if (b1) b1.textContent = count;
  if (b2) b2.textContent = count;
}

function openSavedRoutesModal() {
  renderSavedRoutesList();
  const modal = document.getElementById('savedRoutesModal');
  if (modal) modal.classList.add('open');
}

function closeSavedRoutesModal() {
  const modal = document.getElementById('savedRoutesModal');
  if (modal) modal.classList.remove('open');
}

function renderSavedRoutesList() {
  const list = document.getElementById('savedRoutesList');
  if (!list) return;

  const routes = getSavedRoutes();
  if (routes.length === 0) {
    list.innerHTML = `
      <div style="text-align: center; padding: 2.5rem 1rem; color: var(--text-muted);">
        <i class="ri-bookmark-line" style="font-size: 2.5rem; display: block; margin-bottom: 0.5rem; color: #10b981;"></i>
        <strong style="color: var(--text-primary); display: block; margin-bottom: 0.25rem;">Nenhuma rota salva ainda</strong>
        <p style="font-size: 0.82rem;">Crie um roteiro no botão "Rota Inteligente" ou "Itinerário" e salve para acessar quando quiser.</p>
      </div>
    `;
    return;
  }

  list.innerHTML = routes.map(route => {
    const dateFormatted = route.createdAt ? new Date(route.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    const stopsCount = route.stops ? route.stops.length : 0;
    const distText = route.totalDistanceKm ? `~${route.totalDistanceKm.toFixed(1)} km` : '';

    return `
      <div class="saved-route-card" data-id="${route.id}">
        <div class="saved-route-card-top">
          <div class="saved-route-card-title">
            <strong>${escapeHtml(route.name)}</strong>
            <span>Criada em: ${dateFormatted}</span>
          </div>
          <div class="saved-route-badges">
            <span class="saved-route-badge" style="background: rgba(16,185,129,0.15); color: #34d399; border-color: rgba(16,185,129,0.3); font-weight:700;"><i class="ri-map-pin-range-line"></i> ${stopsCount} paradas</span>
            ${distText ? `<span class="saved-route-badge"><i class="ri-navigation-line"></i> ${distText}</span>` : ''}
            ${route.region ? `<span class="saved-route-badge"><i class="ri-compass-line"></i> ${route.region.toUpperCase()}</span>` : ''}
          </div>
        </div>

        <div class="saved-route-card-actions">
          <button type="button" class="btn btn-sm btn-primary" onclick="loadAndActivateSavedRoute('${route.id}')" style="flex: 2; background: linear-gradient(135deg, #10b981, #059669);">
            <i class="ri-play-fill"></i> Ativar Rota no Mapa
          </button>
          <button type="button" class="btn btn-sm btn-google-maps" onclick="openSavedRouteInGoogleMaps('${route.id}')" title="Navegar no app Google Maps">
            <i class="ri-google-fill"></i> Navegar
          </button>
          <button type="button" class="btn btn-sm btn-secondary icon-only" onclick="deleteSavedRoute('${route.id}')" title="Excluir rota">
            <i class="ri-delete-bin-line" style="color: #ef4444;"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

window.loadAndActivateSavedRoute = function(routeId) {
  const routes = getSavedRoutes();
  const route = routes.find(r => r.id === routeId);
  if (!route || !route.stops || route.stops.length === 0) {
    showToast('Não foi possível carregar a rota.');
    return;
  }
  activateRouteMode(route.stops, route.name, route.id);
};

window.openSavedRouteInGoogleMaps = function(routeId) {
  const routes = getSavedRoutes();
  const route = routes.find(r => r.id === routeId);
  if (!route || !route.stops || route.stops.length < 2) {
    showToast('Rota precisa de pelo menos 2 paradas.');
    return;
  }
  AppState.routeStops = route.stops;
  openGoogleMapsRoute();
};

window.getPlaceRegion = getPlaceRegion;
window.getPlaceNeighborhood = getPlaceNeighborhood;
window.openSmartRouteModal = openSmartRouteModal;
window.closeSmartRouteModal = closeSmartRouteModal;
window.generateSmartRoute = generateSmartRoute;
window.activateRouteMode = activateRouteMode;
window.exitRouteMode = exitRouteMode;
window.openSavedRoutesModal = openSavedRoutesModal;
window.closeSavedRoutesModal = closeSavedRoutesModal;
window.deleteSavedRoute = deleteSavedRoute;

// --- EVENT LISTENERS GERAIS ---
function setupEventListeners() {
  // Toggle Sidebar Desktop (Recolher)
  const toggleSidebarBtn = document.getElementById('toggleSidebarBtn');
  if (toggleSidebarBtn) {
    toggleSidebarBtn.addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('collapsed');
      setTimeout(() => AppState.map && AppState.map.invalidateSize(), 300);
    });
  }

  // Botão Flutuante Desktop para Reabrir o Menu Lateral
  const expandSidebarBtn = document.getElementById('expandSidebarBtn');
  if (expandSidebarBtn) {
    expandSidebarBtn.addEventListener('click', () => {
      document.getElementById('sidebar').classList.remove('collapsed');
      setTimeout(() => AppState.map && AppState.map.invalidateSize(), 300);
    });
  }

  // Atalho de teclado para alternar o Menu Lateral: Ctrl+B
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B')) {
      // Ignora se estiver digitando em input ou textarea
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      e.preventDefault();
      const sidebar = document.getElementById('sidebar');
      if (sidebar) {
        sidebar.classList.toggle('collapsed');
        setTimeout(() => AppState.map && AppState.map.invalidateSize(), 300);
      }
    }
  });

  // Toggle Sidebar Mobile (Abrir e Fechar)
  document.getElementById('mobileToggleSidebarBtn').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('mobile-open');
  });

  const closeMobileBtn = document.getElementById('closeSidebarMobileBtn');
  if (closeMobileBtn) {
    closeMobileBtn.addEventListener('click', () => {
      document.getElementById('sidebar').classList.remove('mobile-open');
    });
  }

  const closeMobileBottomBtn = document.getElementById('mobileCloseSidebarBottomBtn');
  if (closeMobileBottomBtn) {
    closeMobileBottomBtn.addEventListener('click', () => {
      document.getElementById('sidebar').classList.remove('mobile-open');
    });
  }

  // Fechar Drawer
  document.getElementById('closeDrawerBtn').addEventListener('click', () => {
    document.getElementById('placeDetailDrawer').classList.remove('open');
  });

  // Abrir Modal de Adicionar
  document.getElementById('openAddModalBtn').addEventListener('click', () => openAddModal());
  document.getElementById('closePlaceModalBtn').addEventListener('click', closePlaceModal);
  document.getElementById('cancelPlaceBtn').addEventListener('click', closePlaceModal);

  // Planejador de Rotas
  document.getElementById('openRoutePlannerBtn').addEventListener('click', openRouteModal);
  document.getElementById('closeRouteModalBtn').addEventListener('click', closeRouteModal);
  document.getElementById('addStopBtn').addEventListener('click', () => {
    const sel = document.getElementById('routePlaceSelector');
    addStopToRoute(sel.value);
  });
  const openGoogleMapsBtn = document.getElementById('openGoogleMapsRouteBtn');
  if (openGoogleMapsBtn) openGoogleMapsBtn.addEventListener('click', openGoogleMapsRoute);

  const drawRouteOnMapBtn = document.getElementById('drawRouteOnMapBtn');
  if (drawRouteOnMapBtn) drawRouteOnMapBtn.addEventListener('click', drawRouteOnMap);

  const clearRouteBtn = document.getElementById('clearRouteBtn');
  if (clearRouteBtn) {
    clearRouteBtn.addEventListener('click', () => {
      AppState.routeStops = [];
      if (AppState.routePolyline) {
        AppState.map.removeLayer(AppState.routePolyline);
        AppState.routePolyline = null;
      }
      populateRoutePlaceSelector();
      renderRouteStopsList();
      showToast('Rota limpa com sucesso.');
    });
  }

  // Botão Otimizar Rota
  document.getElementById('optimizeRouteBtn').addEventListener('click', optimizeRouteOrder);

  // ==========================================
  // EVENT LISTENERS: ROTA INTELIGENTE PAP
  // ==========================================
  const openSmartRouteBtn = document.getElementById('openSmartRouteBtn');
  if (openSmartRouteBtn) openSmartRouteBtn.addEventListener('click', openSmartRouteModal);

  const openSmartRouteFromPlannerBtn = document.getElementById('openSmartRouteFromPlannerBtn');
  if (openSmartRouteFromPlannerBtn) {
    openSmartRouteFromPlannerBtn.addEventListener('click', () => {
      closeRouteModal();
      openSmartRouteModal();
    });
  }

  const closeSmartRouteModalBtn = document.getElementById('closeSmartRouteModalBtn');
  if (closeSmartRouteModalBtn) closeSmartRouteModalBtn.addEventListener('click', closeSmartRouteModal);

  const cancelSmartRouteBtn = document.getElementById('cancelSmartRouteBtn');
  if (cancelSmartRouteBtn) cancelSmartRouteBtn.addEventListener('click', closeSmartRouteModal);

  // Seleção de Regiões
  const regionCards = document.querySelectorAll('.smart-region-card');
  regionCards.forEach(card => {
    card.addEventListener('click', () => {
      regionCards.forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      const bRow = document.getElementById('smartBairroSelectorRow');
      if (bRow) {
        bRow.style.display = card.dataset.region === 'bairro' ? 'flex' : 'none';
      }
      updateSmartRoutePreview();
    });
  });

  const smartBairroSelect = document.getElementById('smartBairroSelect');
  if (smartBairroSelect) smartBairroSelect.addEventListener('change', updateSmartRoutePreview);

  // Presets Rápidos de Status
  const presetOnlyRejectedBtn = document.getElementById('presetOnlyRejectedBtn');
  if (presetOnlyRejectedBtn) {
    presetOnlyRejectedBtn.addEventListener('click', () => {
      document.querySelectorAll('input[name="smartStatus"]').forEach(cb => {
        cb.checked = (cb.value === 'rejected');
      });
      updateSmartRoutePreview();
      showToast('Foco: Apenas Recusados (Reversão de Objeções)');
    });
  }

  const presetOnlyNewBtn = document.getElementById('presetOnlyNewBtn');
  if (presetOnlyNewBtn) {
    presetOnlyNewBtn.addEventListener('click', () => {
      document.querySelectorAll('input[name="smartStatus"]').forEach(cb => {
        cb.checked = (cb.value === 'lead');
      });
      updateSmartRoutePreview();
    });
  }

  const presetNegotiatingBtn = document.getElementById('presetNegotiatingBtn');
  if (presetNegotiatingBtn) {
    presetNegotiatingBtn.addEventListener('click', () => {
      document.querySelectorAll('input[name="smartStatus"]').forEach(cb => {
        cb.checked = (cb.value === 'negotiating');
      });
      updateSmartRoutePreview();
    });
  }

  const presetAllStatusBtn = document.getElementById('presetAllStatusBtn');
  if (presetAllStatusBtn) {
    presetAllStatusBtn.addEventListener('click', () => {
      document.querySelectorAll('input[name="smartStatus"]').forEach(cb => cb.checked = true);
      updateSmartRoutePreview();
    });
  }

  // Checkboxes de Status
  document.querySelectorAll('input[name="smartStatus"]').forEach(cb => {
    cb.addEventListener('change', updateSmartRoutePreview);
  });

  // Chips de Quantidade de Visitas
  const limitChips = document.querySelectorAll('.smart-limit-chip');
  const limitInput = document.getElementById('smartRouteLimitInput');
  limitChips.forEach(chip => {
    chip.addEventListener('click', () => {
      limitChips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      if (limitInput) limitInput.value = chip.dataset.limit;
      updateSmartRoutePreview();
    });
  });

  if (limitInput) {
    limitInput.addEventListener('input', () => {
      limitChips.forEach(c => {
        if (c.dataset.limit === limitInput.value) {
          c.classList.add('active');
        } else {
          c.classList.remove('active');
        }
      });
      updateSmartRoutePreview();
    });
  }

  // Modo de Locomoção
  document.querySelectorAll('input[name="smartTransportMode"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      AppState.routeTravelMode = e.target.value;
    });
  });

  // Botão Confirmar e Gerar
  const confirmGenerateSmartRouteBtn = document.getElementById('confirmGenerateSmartRouteBtn');
  if (confirmGenerateSmartRouteBtn) {
    confirmGenerateSmartRouteBtn.addEventListener('click', generateSmartRoute);
  }

  // ==========================================
  // EVENT LISTENERS: MODO ROTA ATIVA & ROTAS SALVAS
  // ==========================================
  const exitActiveRouteBtn = document.getElementById('exitActiveRouteBtn');
  if (exitActiveRouteBtn) exitActiveRouteBtn.addEventListener('click', exitRouteMode);

  const activeRouteGoogleMapsBtn = document.getElementById('activeRouteGoogleMapsBtn');
  if (activeRouteGoogleMapsBtn) activeRouteGoogleMapsBtn.addEventListener('click', openGoogleMapsRoute);

  const activeRouteManageBtn = document.getElementById('activeRouteManageBtn');
  if (activeRouteManageBtn) activeRouteManageBtn.addEventListener('click', openRouteModal);

  // Botões de Minhas Rotas Salvas
  const openSavedRoutesBtn = document.getElementById('openSavedRoutesBtn');
  if (openSavedRoutesBtn) openSavedRoutesBtn.addEventListener('click', openSavedRoutesModal);

  const openSavedRoutesFromModalBtn = document.getElementById('openSavedRoutesFromModalBtn');
  if (openSavedRoutesFromModalBtn) {
    openSavedRoutesFromModalBtn.addEventListener('click', () => {
      closeRouteModal();
      openSavedRoutesModal();
    });
  }

  const closeSavedRoutesModalBtn = document.getElementById('closeSavedRoutesModalBtn');
  if (closeSavedRoutesModalBtn) closeSavedRoutesModalBtn.addEventListener('click', closeSavedRoutesModal);

  // Ações do Itinerário Manual: Focar no Mapa e Salvar
  const focusActiveRouteBtn = document.getElementById('focusActiveRouteBtn');
  if (focusActiveRouteBtn) {
    focusActiveRouteBtn.addEventListener('click', () => {
      if (AppState.routeStops.length === 0) {
        showToast('Adicione pelo menos 1 ponto na rota para focar.');
        return;
      }
      activateRouteMode(AppState.routeStops, 'Itinerário Personalizado');
    });
  }

  const saveManualRouteBtn = document.getElementById('saveManualRouteBtn');
  if (saveManualRouteBtn) {
    saveManualRouteBtn.addEventListener('click', () => {
      if (AppState.routeStops.length < 2) {
        showToast('Adicione pelo menos 2 paradas para salvar.');
        return;
      }
      const name = prompt('Dê um nome para salvar esta rota:', 'Itinerário ' + new Date().toLocaleDateString('pt-BR'));
      if (!name) return;

      let totalKm = 0;
      for (let i = 0; i < AppState.routeStops.length - 1; i++) {
        totalKm += calculateDistanceKm(AppState.routeStops[i].lat, AppState.routeStops[i].lng, AppState.routeStops[i+1].lat, AppState.routeStops[i+1].lng);
      }

      saveRouteToStorage({
        id: 'route_' + Date.now(),
        name: name,
        createdAt: new Date().toISOString(),
        region: 'manual',
        statusFilter: [],
        stops: [...AppState.routeStops],
        totalDistanceKm: totalKm
      });
      showToast('Rota salva com sucesso! Você pode acessá-la em "Minhas Rotas Salvas".');
    });
  }

  updateSavedRoutesBadge();

  // Dropdown Multiselect de Categorias
  const catDropBtn = document.getElementById('categoryDropdownBtn');
  const catMenu = document.getElementById('categoryMultiselectMenu');

  catDropBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (subCatMenu) subCatMenu.classList.remove('show');
    if (machineMenu) machineMenu.classList.remove('show');
    if (capitalMenu) capitalMenu.classList.remove('show');
    catMenu.classList.toggle('show');
  });

  document.addEventListener('click', (e) => {
    if (!catMenu.contains(e.target) && !catDropBtn.contains(e.target)) {
      catMenu.classList.remove('show');
    }
  });

  // Botão Marcar/Desmarcar Todas Categorias Principais
  const selectAllCatsBtn = document.getElementById('selectAllCatsBtn');
  selectAllCatsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const allCategoriesList = ['alimentacao', 'comercio', 'saude', 'lazer', 'servicos'];
    const areAllChecked = AppState.selectedCategories.length === allCategoriesList.length;

    if (areAllChecked) {
      AppState.selectedCategories = [];
      catCheckboxes.forEach(cb => cb.checked = false);
      selectAllCatsBtn.textContent = 'Marcar Todas';
    } else {
      AppState.selectedCategories = [...allCategoriesList];
      catCheckboxes.forEach(cb => cb.checked = true);
      selectAllCatsBtn.textContent = 'Desmarcar Todas';
    }
    updateUI();
  });

  // Checkboxes de Categoria
  const catCheckboxes = document.querySelectorAll('.cat-checkbox');
  catCheckboxes.forEach(cb => {
    cb.addEventListener('change', () => {
      AppState.selectedCategories = Array.from(catCheckboxes)
        .filter(c => c.checked)
        .map(c => c.value);
      
      const allCategoriesList = ['alimentacao', 'comercio', 'saude', 'lazer', 'servicos'];
      selectAllCatsBtn.textContent = AppState.selectedCategories.length === allCategoriesList.length ? 'Desmarcar Todas' : 'Marcar Todas';
      updateUI();
    });
  });

  // Dropdown Multiselect de Subcategorias
  const subCatDropBtn = document.getElementById('subCategoryDropdownBtn');
  const subCatMenu = document.getElementById('subCategoryMultiselectMenu');

  subCatDropBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    catMenu.classList.remove('show');
    if (machineMenu) machineMenu.classList.remove('show');
    if (capitalMenu) capitalMenu.classList.remove('show');
    subCatMenu.classList.toggle('show');
  });

  document.addEventListener('click', (e) => {
    if (!subCatMenu.contains(e.target) && !subCatDropBtn.contains(e.target)) {
      subCatMenu.classList.remove('show');
    }
  });

  // Dropdown Multiselect de Maquininhas
  const machineDropBtn = document.getElementById('machineDropdownBtn');
  const machineMenu = document.getElementById('machineMultiselectMenu');

  if (machineDropBtn && machineMenu) {
    machineDropBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      catMenu.classList.remove('show');
      subCatMenu.classList.remove('show');
      if (capitalMenu) capitalMenu.classList.remove('show');
      machineMenu.classList.toggle('show');
    });

    document.addEventListener('click', (e) => {
      if (!machineMenu.contains(e.target) && !machineDropBtn.contains(e.target)) {
        machineMenu.classList.remove('show');
      }
    });

    document.getElementById('selectAllMachinesBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      AppState.selectedCardMachines = [];
      document.querySelectorAll('.machine-checkbox').forEach(cb => cb.checked = true);
      updateUI();
    });

    document.getElementById('clearAllMachinesBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      AppState.selectedCardMachines = ['__NONE__'];
      document.querySelectorAll('.machine-checkbox').forEach(cb => cb.checked = false);
      updateUI();
    });
  }

  // Dropdown Multiselect de Capital Social (CNPJ)
  const capitalDropBtn = document.getElementById('capitalDropdownBtn');
  const capitalMenu = document.getElementById('capitalMultiselectMenu');

  if (capitalDropBtn && capitalMenu) {
    capitalDropBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      catMenu.classList.remove('show');
      subCatMenu.classList.remove('show');
      if (machineMenu) machineMenu.classList.remove('show');
      capitalMenu.classList.toggle('show');
    });

    document.addEventListener('click', (e) => {
      if (!capitalMenu.contains(e.target) && !capitalDropBtn.contains(e.target)) {
        capitalMenu.classList.remove('show');
      }
    });

    document.getElementById('selectAllCapitalBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      AppState.selectedCapitalRanges = [];
      document.querySelectorAll('.capital-checkbox').forEach(cb => cb.checked = true);
      updateUI();
    });

    document.getElementById('clearAllCapitalBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      AppState.selectedCapitalRanges = ['__NONE__'];
      document.querySelectorAll('.capital-checkbox').forEach(cb => cb.checked = false);
      updateUI();
    });
  }

  // Tabs de Controle CRM do Funil (A Visitar / Negociação / Retornos / Fechados / Todos)
  document.querySelectorAll('#crmStatusTabs .crm-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#crmStatusTabs .crm-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      AppState.crmStageFilter = tab.dataset.stage;
      updateUI();
    });
  });

  // Foco Comercial: Botão Hero de Parcelados Alto Valor
  const quickHighTicketBtn = document.getElementById('quickHighTicketBtn');
  const quickCnpjBtn = document.getElementById('quickCnpjBtn');

  if (quickHighTicketBtn) {
    quickHighTicketBtn.addEventListener('click', () => {
      if (AppState.commercialSegmentFilter === 'high_ticket') {
        AppState.commercialSegmentFilter = 'all';
        quickHighTicketBtn.classList.remove('active');
        const chipAll = document.querySelector('#commercialSegmentChips .commercial-chip[data-segment="all"]');
        if (chipAll) chipAll.classList.add('active');
        syncCommercialSegmentCategories();
        updateUI();
        showToast('Exibindo todos os estabelecimentos.');
      } else {
        AppState.commercialSegmentFilter = 'high_ticket';
        quickHighTicketBtn.classList.add('active');
        if (quickCnpjBtn) quickCnpjBtn.classList.remove('active');
        document.querySelectorAll('#commercialSegmentChips .commercial-chip').forEach(c => c.classList.remove('active'));
        syncCommercialSegmentCategories();
        updateUI();
        showToast('💎 Exibindo alvos de parcelamento e alto ticket!');
      }
    });
  }

  // Foco Comercial: Botão Hero de Base de CNPJs (Receita Federal)
  if (quickCnpjBtn) {
    quickCnpjBtn.addEventListener('click', () => {
      if (AppState.commercialSegmentFilter === 'novo_cnpj') {
        AppState.commercialSegmentFilter = 'all';
        quickCnpjBtn.classList.remove('active');
        const chipAll = document.querySelector('#commercialSegmentChips .commercial-chip[data-segment="all"]');
        if (chipAll) chipAll.classList.add('active');
        syncCommercialSegmentCategories();
        updateUI();
        showToast('Exibindo todos os estabelecimentos.');
      } else {
        AppState.commercialSegmentFilter = 'novo_cnpj';
        quickCnpjBtn.classList.add('active');
        if (quickHighTicketBtn) quickHighTicketBtn.classList.remove('active');
        document.querySelectorAll('#commercialSegmentChips .commercial-chip').forEach(c => c.classList.remove('active'));
        const chipCnpj = document.querySelector('#commercialSegmentChips .commercial-chip[data-segment="novo_cnpj"]');
        if (chipCnpj) chipCnpj.classList.add('active');
        syncCommercialSegmentCategories();
        updateUI();
        showToast('🏢 Exibindo empresas com CNPJ Oficial da Receita Federal!');
      }
    });
  }

  // Foco Comercial: Chips dos Segmentos
  document.querySelectorAll('#commercialSegmentChips .commercial-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#commercialSegmentChips .commercial-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      const segment = chip.dataset.segment;
      AppState.commercialSegmentFilter = segment;
      
      if (quickHighTicketBtn) {
        quickHighTicketBtn.classList.toggle('active', segment === 'high_ticket');
      }
      if (quickCnpjBtn) {
        quickCnpjBtn.classList.toggle('active', segment === 'novo_cnpj');
      }

      syncCommercialSegmentCategories();
      updateUI();
      const segName = AppState.segmentNames[segment] || 'Todos os estabelecimentos';
      showToast(`Filtrado por: ${segName}`);
    });
  });

  // Foco Comercial: Toggle Ocultar Grandes Redes
  const hideChainsCb = document.getElementById('hideChainsCheckbox');
  if (hideChainsCb) {
    hideChainsCb.addEventListener('change', () => {
      AppState.hideChains = hideChainsCb.checked;
      syncCommercialSegmentCategories();
      updateUI();
      showToast(AppState.hideChains ? 'Grandes redes corporativas ocultadas!' : 'Grandes redes visíveis no mapa.');
    });
  }

  // Pills de Filtro por Raio de Distância (GPS)
  document.querySelectorAll('#radiusPills .radius-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('#radiusPills .radius-pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      const rVal = pill.dataset.radius;
      setDistanceRadius(rVal === 'all' ? null : parseFloat(rVal));
    });
  });

  // Botão do banner de alerta de retornos
  document.getElementById('showTodayFollowUpsBtn')?.addEventListener('click', () => {
    showTodayFollowUps();
  });

  // Botão Marcar/Desmarcar Todas Subcategorias
  const selectAllSubBtn = document.getElementById('selectAllSubCatsBtn');
  selectAllSubBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const subCheckboxes = document.querySelectorAll('.subcat-checkbox');
    const areAllSubsChecked = AppState.selectedSubCategories.length === AppState.availableSubCategories.length && AppState.availableSubCategories.length > 0;

    if (areAllSubsChecked) {
      AppState.selectedSubCategories = [];
      subCheckboxes.forEach(c => c.checked = false);
      selectAllSubBtn.textContent = 'Marcar Todas';
    } else {
      AppState.selectedSubCategories = [...AppState.availableSubCategories];
      subCheckboxes.forEach(c => c.checked = true);
      selectAllSubBtn.textContent = 'Desmarcar Todas';
    }
    
    filterPlaces();
    renderPlacesList();
    renderMapMarkers();
    updateCategoryCounts();
  });

  // Ordenação
  document.getElementById('sortPlacesSelect').addEventListener('change', () => {
    updateUI();
  });

  // Geocodificação no formulário
  document.getElementById('geocodeAddressBtn').addEventListener('click', geocodeAddress);

  // Upload de Foto local -> Base64
  document.getElementById('photoFileInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        document.getElementById('placePhoto').value = event.target.result;
        showToast('Foto carregada com sucesso!');
      };
      reader.readAsDataURL(file);
    }
  });

  // Submissão do Formulário de Local
  document.getElementById('placeForm').addEventListener('submit', (e) => {
    e.preventDefault();

    const placeId = document.getElementById('placeId').value;
    const name = document.getElementById('placeName').value.trim();
    const category = document.getElementById('placeCategory').value;
    const address = document.getElementById('placeAddress').value.trim();
    const lat = parseFloat(document.getElementById('placeLat').value);
    const lng = parseFloat(document.getElementById('placeLng').value);
    const phone = document.getElementById('placePhone').value.trim();
    const whatsapp = document.getElementById('placeWhatsapp').value.trim();
    const hours = document.getElementById('placeHours').value.trim();
    const rating = document.getElementById('placeRating').value;
    const photo = document.getElementById('placePhoto').value.trim();
    const description = document.getElementById('placeDescription').value.trim();
    const cardMachine = document.getElementById('placeCardMachine').value;
    const crmStage = document.getElementById('placeCrmStage').value;
    const followUpDate = document.getElementById('placeFollowUpDate').value;
    const followUpTime = document.getElementById('placeFollowUpTime').value;
    const crmNotes = document.getElementById('placeCrmNotes').value.trim();
    const tagsInput = document.getElementById('placeTags').value.trim();
    const tags = tagsInput ? tagsInput.split(',').map(t => t.trim()).filter(Boolean) : [];

    const isVisited = (crmStage === 'closed' || crmStage === 'negotiating' || crmStage === 'rejected');

    if (placeId) {
      // Edição
      const index = AppState.places.findIndex(p => p.id === placeId);
      if (index !== -1) {
        AppState.places[index] = {
          ...AppState.places[index],
          name, category, address, lat, lng, phone, whatsapp, hours, rating, photo, description, tags,
          cardMachine, crmStage, followUpDate, followUpTime, crmNotes,
          visited: isVisited,
          visitedAt: isVisited ? (AppState.places[index].visitedAt || new Date().toISOString()) : undefined
        };
        showToast('Local atualizado com sucesso!');
      }
    } else {
      // Novo
      const newPlace = {
        id: 'place-' + Date.now(),
        name, category, address, lat, lng, phone, whatsapp, hours, rating, photo, description, tags,
        cardMachine, crmStage, followUpDate, followUpTime, crmNotes,
        visited: isVisited,
        visitedAt: isVisited ? new Date().toISOString() : undefined
      };
      AppState.places.unshift(newPlace);
      showToast('Novo local cadastrado com sucesso!');
    }

    savePlaces();
    closePlaceModal();
    updateUI();

    if (placeId) {
      selectPlace(placeId, false);
    } else if (AppState.places.length > 0) {
      selectPlace(AppState.places[0].id, true);
    }
  });

  // Localização do Usuário (Geolocalização em Tempo Real Contínua)
  const locateMeBtn = document.getElementById('locateMeBtn');
  if (locateMeBtn) {
    locateMeBtn.addEventListener('click', () => {
      toggleLiveLocationTracking();
    });
  }

  // Troca de Estilos do Mapa
  document.querySelectorAll('.map-theme-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const theme = btn.dataset.tiles;
      if (theme === AppState.currentTileLayer) return;

      document.querySelectorAll('.map-theme-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      AppState.map.removeLayer(AppState.tileLayers[AppState.currentTileLayer]);
      AppState.tileLayers[theme].addTo(AppState.map);
      AppState.currentTileLayer = theme;
    });
  });

  // Menu de Opções de Dados (Exportar / Importar / Reset)
  const optionsBtn = document.getElementById('dataOptionsBtn');
  const dropdownMenu = document.getElementById('dataDropdownMenu');

  optionsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dropdownMenu.classList.toggle('show');
  });

  document.addEventListener('click', () => dropdownMenu.classList.remove('show'));

  // Baixar arquivo pronto 'default-places.json' para commit no Git
  const exportDefaultBtn = document.getElementById('exportDefaultPlacesBtn');
  if (exportDefaultBtn) {
    exportDefaultBtn.addEventListener('click', () => {
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(AppState.places, null, 2));
      const dlAnchor = document.createElement('a');
      dlAnchor.setAttribute('href', dataStr);
      dlAnchor.setAttribute('download', 'default-places.json');
      dlAnchor.click();
      showToast('Arquivo default-places.json gerado! Salve na pasta data/ e faça git push.');
    });
  }

  // Exportar Backup com Data (JSON)
  document.getElementById('exportDataBtn').addEventListener('click', () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(AppState.places, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute('download', `citymap-backup-${new Date().toISOString().slice(0,10)}.json`);
    dlAnchor.click();
    showToast('Backup exportado com sucesso!');
  });

  // Importar Dados JSON
  const fileInput = document.getElementById('importFileInput');
  document.getElementById('triggerImportBtn').addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const imported = JSON.parse(event.target.result);
          if (Array.isArray(imported)) {
            AppState.places = imported;
            savePlaces();
            updateUI();
            showToast(`${imported.length} locais importados com sucesso!`);
          } else {
            showToast('Formato de JSON inválido.');
          }
        } catch (err) {
          showToast('Erro ao ler arquivo JSON.');
        }
      };
      reader.readAsText(file);
    }
  });

  // Importar Planilha do Apify (XLSX / XLS / CSV)
  const apifyFileInput = document.getElementById('importApifyFileInput');
  document.getElementById('triggerApifyImportBtn').addEventListener('click', () => apifyFileInput.click());

  apifyFileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = new Uint8Array(event.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const rows = XLSX.utils.sheet_to_json(worksheet);

        if (!rows || rows.length === 0) {
          showToast('Nenhum dado encontrado na planilha.');
          return;
        }

        const newPlaces = parseApifyRows(rows);
        if (newPlaces.length === 0) {
          showToast('Não foi possível identificar locais com coordenadas válidas.');
          return;
        }

        // Opção: perguntar se deseja mesclar ou substituir
        const replaceAll = confirm(`Foram encontrados ${newPlaces.length} locais na planilha do Apify!\n\nClique em OK para MESCLAR com os locais existentes ou CANCELAR para SUBSTITUIR tudo.`);
        
        if (replaceAll) {
          // Anti-duplicação inteligente: verifica se já existe por nome similar ou mesma coordenada (lat/lng)
          let addedCount = 0;
          let updatedCount = 0;

          newPlaces.forEach(newP => {
            const normalizedNewName = newP.name.toLowerCase().trim().replace(/[^a-z0-9]/gi, '');
            
            const existingIndex = AppState.places.findIndex(existingP => {
              const normalizedExistingName = existingP.name.toLowerCase().trim().replace(/[^a-z0-9]/gi, '');
              const sameCoords = Math.abs(existingP.lat - newP.lat) < 0.0001 && Math.abs(existingP.lng - newP.lng) < 0.0001;
              return normalizedNewName === normalizedExistingName || sameCoords;
            });

            if (existingIndex === -1) {
              // Não existe: Adiciona
              AppState.places.push(newP);
              addedCount++;
            } else {
              // Já existe: Atualiza dados complementares (telefone, foto, horários) sem duplicar o pin!
              AppState.places[existingIndex] = {
                ...AppState.places[existingIndex],
                ...newP,
                id: AppState.places[existingIndex].id // Mantém o ID original
              };
              updatedCount++;
            }
          });

          showToast(`${addedCount} novos locais adicionados e ${updatedCount} atualizados sem duplicação!`);
        } else {
          AppState.places = newPlaces;
          showToast(`${newPlaces.length} locais importados com sucesso!`);
        }

        savePlaces();
        updateUI();

        // Baixar automaticamente o default-places.json atualizado
        setTimeout(() => {
          const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(AppState.places, null, 2));
          const dlAnchor = document.createElement('a');
          dlAnchor.setAttribute('href', dataStr);
          dlAnchor.setAttribute('download', 'default-places.json');
          dlAnchor.click();
          showToast('✅ default-places.json baixado automaticamente! Só dar git push.');
        }, 800);

        // Centralizar o mapa no primeiro local importado
        if (AppState.places.length > 0) {
          AppState.map.flyTo([AppState.places[0].lat, AppState.places[0].lng], 13);
        }
      } catch (err) {
        console.error('Erro ao processar planilha Apify:', err);
        showToast('Erro ao processar arquivo XLSX do Apify.');
      } finally {
        apifyFileInput.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  });

  // Restaurar Padrões
  document.getElementById('resetDataBtn').addEventListener('click', async () => {
    if (confirm('Deseja restaurar a lista padrão de locais? Seus cadastros manuais serão substituídos.')) {
      localStorage.removeItem(STORAGE_KEY);
      await loadInitialPlaces();
      updateUI();
      showToast('Dados restaurados com sucesso!');
    }
  });

  // Zerar Todos os Leads (Começar do zero)
  document.getElementById('clearAllLeadsBtn')?.addEventListener('click', () => {
    if (confirm('ATENÇÃO: Deseja apagar TODOS os leads do sistema e começar do zero?')) {
      localStorage.removeItem(STORAGE_KEY);
      AppState.places = [];
      AppState.filteredPlaces = [];
      savePlaces();
      updateUI();
      showToast('🧹 Base zerada com sucesso!');
    }
  });

  // Seletor de Origem dos Leads (Google Maps & Receita Federal)
  setupSourceFilterListeners();
}

// --- SELETOR DE ORIGEM DOS LEADS: GOOGLE MAPS & RECEITA FEDERAL (PADRÃO: AMBOS ATIVOS) ---
function updateSourceFilterUI() {
  const googleBtn = document.getElementById('sourceGoogleBtn');
  const cnpjBtn = document.getElementById('sourceCnpjBtn');
  const subtitle = document.getElementById('leadSourceSubtitle');

  const gActive = AppState.sourceFilters ? AppState.sourceFilters.google : true;
  const cActive = AppState.sourceFilters ? AppState.sourceFilters.cnpj : true;

  if (googleBtn) {
    googleBtn.classList.toggle('active', gActive);
    googleBtn.setAttribute('aria-pressed', String(gActive));
  }
  if (cnpjBtn) {
    cnpjBtn.classList.toggle('active', cActive);
    cnpjBtn.setAttribute('aria-pressed', String(cActive));
  }

  if (subtitle) {
    subtitle.className = 'lead-source-subtitle';
    if (gActive && cActive) {
      subtitle.classList.add('both');
      subtitle.textContent = 'Ambos ativos';
      subtitle.title = 'Clique para ver opções';
    } else if (gActive) {
      subtitle.classList.add('google');
      subtitle.textContent = 'Apenas Google';
      subtitle.title = 'Clique para ver ambos';
    } else if (cActive) {
      subtitle.classList.add('cnpj');
      subtitle.textContent = 'Apenas CNPJs';
      subtitle.title = 'Clique para ver ambos';
    } else {
      subtitle.textContent = 'Nenhum ativo';
    }
  }
}

function setupSourceFilterListeners() {
  const googleBtn = document.getElementById('sourceGoogleBtn');
  const cnpjBtn = document.getElementById('sourceCnpjBtn');
  const subtitle = document.getElementById('leadSourceSubtitle');

  if (googleBtn) {
    googleBtn.addEventListener('click', () => {
      // Se ambos estão ativos e o usuário clica no Google -> isola Google (apenas Google)
      if (AppState.sourceFilters.google && AppState.sourceFilters.cnpj) {
        AppState.sourceFilters.google = true;
        AppState.sourceFilters.cnpj = false;
        showToast('📍 Exibindo apenas leads do Google Maps.');
      } else if (AppState.sourceFilters.google && !AppState.sourceFilters.cnpj) {
        // Se já estava apenas Google e clica novamente -> volta para ambos
        AppState.sourceFilters.cnpj = true;
        showToast('🔄 Exibindo ambos: Google Maps e CNPJs.');
      } else {
        // Estava apenas CNPJ e clicou no Google -> ativa Google (ambos ativos)
        AppState.sourceFilters.google = true;
        showToast('🔄 Exibindo ambos: Google Maps e CNPJs.');
      }
      syncCommercialSegmentCategories();
      updateUI();
    });
  }

  if (cnpjBtn) {
    cnpjBtn.addEventListener('click', () => {
      // Se ambos estão ativos e o usuário clica no CNPJ -> isola CNPJ (apenas CNPJ)
      if (AppState.sourceFilters.google && AppState.sourceFilters.cnpj) {
        AppState.sourceFilters.google = false;
        AppState.sourceFilters.cnpj = true;
        showToast('🏢 Exibindo apenas CNPJs da Receita Federal.');
      } else if (!AppState.sourceFilters.google && AppState.sourceFilters.cnpj) {
        // Se já estava apenas CNPJ e clica novamente -> volta para ambos
        AppState.sourceFilters.google = true;
        showToast('🔄 Exibindo ambos: Google Maps e CNPJs.');
      } else {
        // Estava apenas Google e clicou no CNPJ -> ativa CNPJ (ambos ativos)
        AppState.sourceFilters.cnpj = true;
        showToast('🔄 Exibindo ambos: Google Maps e CNPJs.');
      }
      syncCommercialSegmentCategories();
      updateUI();
    });
  }

  if (subtitle) {
    subtitle.addEventListener('click', () => {
      AppState.sourceFilters.google = true;
      AppState.sourceFilters.cnpj = true;
      showToast('🔄 Exibindo ambos: Google Maps e CNPJs.');
      syncCommercialSegmentCategories();
      updateUI();
    });
  }
}

// --- SUPORTE COMPLETO A ROLAGEM HORIZONTAL (MOUSE WHEEL, DRAG & TOUCH) ---
function setupHorizontalScrollHelpers() {
  const horizontalSelectors = [
    '#crmStatusTabs',
    '#commercialSegmentChips',
    '#radiusPills',
    '.commercial-chips',
    '.radius-pills',
    '.crm-tabs',
    '.category-multiselect-menu .multiselect-options'
  ];

  horizontalSelectors.forEach(selector => {
    document.querySelectorAll(selector).forEach(container => {
      if (!container || container.dataset.dragScrollInit) return;
      container.dataset.dragScrollInit = 'true';
      container.classList.add('can-drag-scroll');

      // 1. Mouse Wheel no PC: rola horizontalmente se houver overflow
      container.addEventListener('wheel', (e) => {
        if (container.scrollWidth > container.clientWidth) {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.preventDefault();
            container.scrollBy({
              left: e.deltaY * 1.2,
              behavior: 'smooth'
            });
          }
        }
      }, { passive: false });

      // 2. Click & Drag no PC (Arrastar com o mouse)
      let isDown = false;
      let startX = 0;
      let scrollLeft = 0;
      let hasDragged = false;

      container.addEventListener('mousedown', (e) => {
        if (container.scrollWidth <= container.clientWidth) return;
        isDown = true;
        hasDragged = false;
        container.classList.add('is-dragging');
        startX = e.pageX - container.offsetLeft;
        scrollLeft = container.scrollLeft;
      });

      const stopDrag = () => {
        if (isDown) {
          isDown = false;
          container.classList.remove('is-dragging');
        }
      };

      window.addEventListener('mouseup', stopDrag);
      container.addEventListener('mouseleave', stopDrag);

      container.addEventListener('mousemove', (e) => {
        if (!isDown) return;
        e.preventDefault();
        const x = e.pageX - container.offsetLeft;
        const walk = (x - startX) * 1.5;
        if (Math.abs(walk) > 5) {
          hasDragged = true;
        }
        container.scrollLeft = scrollLeft - walk;
      });

      // Suprimir clique nos botões caso tenha ocorrido arraste
      container.addEventListener('click', (e) => {
        if (hasDragged) {
          e.preventDefault();
          e.stopPropagation();
          hasDragged = false;
        }
      }, true);
    });
  });
}

// --- PARSER DE DADOS DO APIFY (GOOGLE PLACES) ---
function parseApifyRows(rows) {
  const places = [];

  rows.forEach((row, idx) => {
    // 1. Coordenadas
    let lat = parseFloat(row['location/lat'] || row['lat'] || row['latitude'] || row['location.lat']);
    let lng = parseFloat(row['location/lng'] || row['lng'] || row['longitude'] || row['location.lng']);

    if (isNaN(lat) || isNaN(lng)) return; // Pula registros sem coordenadas

    // 2. Nome
    const name = row['title'] || row['name'] || `Local #${idx + 1}`;

    // 3. Categoria mapeada inteligentemente
    const rawCategory = (row['categoryName'] || row['category'] || '').trim();
    let category = 'servicos';
    const subCategory = rawCategory || 'Geral';

    if (/restaurante|bar|adega|lanchonete|café|cafe|hamburg|pizz|padaria|comida|açougue|acougue|sorvete/i.test(rawCategory)) {
      category = 'alimentacao';
    } else if (/loja|mercado|supermercado|comércio|comercio|shopping|boutique|farmácia|otica|celular|moda|roupa/i.test(rawCategory)) {
      category = 'comercio';
    } else if (/hospital|clínica|clinica|médic|medic|saúde|saude|dentista|laborat|farmacia/i.test(rawCategory)) {
      category = 'saude';
    } else if (/parque|praça|praca|cinema|teatro|hotel|pousada|clube|turism|museu|lazer|academia/i.test(rawCategory)) {
      category = 'lazer';
    }

    // 4. Endereço
    const address = row['address'] || row['street'] || row['formatted_address'] || 'Endereço não informado';

    // 5. Telefone e WhatsApp
    const phone = row['phone'] || row['phoneUnformatted'] || '';
    let whatsapp = '';
    if (phone) {
      const cleanPhone = phone.replace(/\D/g, '');
      if (cleanPhone.length >= 10) {
        whatsapp = cleanPhone.startsWith('55') ? cleanPhone : '55' + cleanPhone;
      }
    }

    // 6. Horário
    const hours = row['openingHours/0/hours'] || row['openingHours'] || '';

    // 7. Avaliação e Fotos
    const rating = row['totalScore'] ? parseFloat(row['totalScore']).toFixed(1) : (row['rating'] || row['review_rating'] || '5.0');
    const photo = row['imageUrl'] || row['image'] || row['thumbnail'] || '';

    // 8. Descrição, Emails, Redes e Tags (Compatível com Apify e Google Maps Scraper Kit)
    const website = row['website'] ? `Website: ${row['website']}` : '';
    const reviews = (row['reviewsCount'] || row['review_count']) ? `${row['reviewsCount'] || row['review_count']} avaliações` : '';
    const emails = row['emails'] || row['email'] || '';
    const insta = row['instagram'] ? `Insta: ${row['instagram']}` : '';
    const tech = row['intent_score'] ? `Score: ${row['intent_score']}` : '';

    const descParts = [rawCategory, reviews, website, emails ? `Email: ${emails}` : '', insta, tech].filter(Boolean);
    const description = descParts.join(' • ');

    const tags = [];
    if (rawCategory) tags.push(rawCategory);
    if (row['city']) tags.push(row['city']);
    if (row['neighborhood']) tags.push(row['neighborhood']);
    if (emails) tags.push('Com Email');
    if (row['instagram']) tags.push('Com Instagram');
    if (row['intent_score'] && parseInt(row['intent_score']) > 50) tags.push('Anuncia no Meta/Google');

    const cardMachine = row['cardMachine'] || row['maquininha'] || row['pos'] || '';
    const visited = row['visited'] === true || row['visited'] === 'true' || row['visitado'] === 'sim' || row['visitado'] === true;
    let crmNotes = row['crmNotes'] || row['notas'] || row['observacoes'] || '';
    if (emails && !crmNotes.includes(emails)) {
      crmNotes = `Email: ${emails}${crmNotes ? ' | ' + crmNotes : ''}`;
    }

    places.push({
      id: 'gmap-' + (row['place_id'] || row['id'] || Date.now() + '-' + idx),
      name: String(name).trim(),
      category,
      subCategory,
      address: String(address).trim(),
      lat,
      lng,
      phone: String(phone).trim(),
      whatsapp,
      hours: typeof hours === 'string' ? hours : '',
      rating: String(rating),
      photo: String(photo).trim(),
      description,
      cardMachine,
      visited,
      crmNotes,
      tags
    });
  });

  return places;
}

// --- UTILITÁRIOS: TOAST E ESCAPE HTML ---
function showToast(message) {
  const toast = document.getElementById('toast');
  toast.querySelector('.toast-message').textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3500);
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// --- RASTREAMENTO EM TEMPO REAL CONTÍNUO (LIVE GEOLOCATION) ---
function toggleLiveLocationTracking() {
  if (!('geolocation' in navigator)) {
    showToast('Geolocalização não é suportada pelo seu navegador.');
    return;
  }

  if (AppState.isTrackingLive) {
    if (AppState.userCoordinates) {
      AppState.map.flyTo(AppState.userCoordinates, Math.max(AppState.map.getZoom(), 16), {
        animate: true,
        duration: 1
      });
      if (AppState.userMarker) {
        AppState.userMarker.openPopup();
      }
      showToast('Centralizado na sua localização em tempo real!');
    }
  } else {
    startLiveLocationTracking(true);
  }
}

function startLiveLocationTracking(autoCenter = true) {
  if (!('geolocation' in navigator)) return;

  const locateBtn = document.getElementById('locateMeBtn');
  if (locateBtn) {
    locateBtn.classList.add('tracking-active');
    locateBtn.setAttribute('title', 'Rastreamento em tempo real ATIVO (Clique para centralizar)');
  }

  AppState.isTrackingLive = true;
  showToast('Iniciando rastreamento em tempo real...');

  const geoOptions = {
    enableHighAccuracy: true,
    maximumAge: 3000,
    timeout: 25000
  };

  if (AppState.userLocationWatchId !== null) {
    navigator.geolocation.clearWatch(AppState.userLocationWatchId);
  }

  let isFirstFix = true;

  AppState.userLocationWatchId = navigator.geolocation.watchPosition(
    (pos) => {
      const { latitude, longitude, accuracy } = pos.coords;
      const isFirst = !AppState.userCoordinates;
      AppState.userCoordinates = [latitude, longitude];
      AppState.userAccuracy = accuracy;

      try {
        localStorage.setItem('map_last_user_coords', JSON.stringify([latitude, longitude]));
      } catch (e) {}

      updateUserLocationMarker(latitude, longitude, accuracy);

      if (AppState.radiusFilter) {
        updateRadiusCircleOnMap();
        filterPlaces();
        renderPlacesList();
        renderMapMarkers();
        updateCategoryCounts();
      }

      if (isFirst || (isFirstFix && autoCenter)) {
        AppState.map.flyTo([latitude, longitude], 16, { animate: true, duration: 1.2 });
        isFirstFix = false;
        showToast('Localização em tempo real sincronizada!');
      }
    },
    (err) => {
      console.error('Erro na geolocalização:', err);
      let msg = 'Não foi possível obter sua localização.';
      if (err.code === 1) { // PERMISSION_DENIED
        msg = 'Permissão de localização negada pelo navegador.';
        stopLiveLocationTracking();
      } else if (err.code === 2) { // POSITION_UNAVAILABLE
        msg = 'Sinal de GPS fraco ou indisponível.';
      } else if (err.code === 3) { // TIMEOUT
        msg = 'Tempo limite esgotado ao buscar sinal GPS.';
      }
      showToast(msg);
    },
    geoOptions
  );
}

function stopLiveLocationTracking() {
  if (AppState.userLocationWatchId !== null) {
    navigator.geolocation.clearWatch(AppState.userLocationWatchId);
    AppState.userLocationWatchId = null;
  }
  AppState.isTrackingLive = false;

  const locateBtn = document.getElementById('locateMeBtn');
  if (locateBtn) {
    locateBtn.classList.remove('tracking-active');
    locateBtn.setAttribute('title', 'Minha Localização (Ativar tempo real)');
  }
}

function updateUserLocationMarker(lat, lng, accuracy) {
  const customIcon = L.divIcon({
    className: 'user-location-icon-wrapper',
    html: `
      <div class="user-live-location-pin">
        <div class="user-live-location-pulse"></div>
        <div class="user-live-location-core"></div>
      </div>
    `,
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });

  const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const accText = accuracy ? `~${Math.round(accuracy)}m` : 'Precisão alta';

  const popupContent = `
    <div style="font-family: inherit; font-size: 0.85rem; line-height: 1.45; color: #0f172a; padding: 3px 2px;">
      <div style="display:flex; align-items:center; gap: 6px; font-weight: 700; color: #2563eb; margin-bottom: 4px;">
        <span style="display:inline-block; width:9px; height:9px; background:#10b981; border-radius:50%; box-shadow: 0 0 8px #10b981;"></span>
        Você está aqui
      </div>
      <div style="font-size: 0.74rem; color: #475569;">
        <strong>Status:</strong> Em tempo real 🟢<br>
        <strong>Precisão GPS:</strong> ${accText}<br>
        <strong>Última atualização:</strong> ${nowTime}
      </div>
    </div>
  `;

  if (!AppState.userMarker) {
    AppState.userMarker = L.marker([lat, lng], {
      icon: customIcon,
      zIndexOffset: 1000
    }).addTo(AppState.map);

    AppState.userMarker.bindPopup(popupContent);
  } else {
    AppState.userMarker.setLatLng([lat, lng]);
    AppState.userMarker.setIcon(customIcon);
    AppState.userMarker.setPopupContent(popupContent);
  }

  if (accuracy && accuracy > 0) {
    if (!AppState.userAccuracyCircle) {
      AppState.userAccuracyCircle = L.circle([lat, lng], {
        radius: accuracy,
        color: '#3b82f6',
        fillColor: '#3b82f6',
        fillOpacity: 0.1,
        weight: 1.5,
        interactive: false
      }).addTo(AppState.map);
    } else {
      AppState.userAccuracyCircle.setLatLng([lat, lng]);
      AppState.userAccuracyCircle.setRadius(accuracy);
    }
  }
}

// --- AÇÕES GLOBAIS CRM (FUNIL, RETORNOS, DISTÂNCIA & MAQUININHA) ---

// Helper para sincronizar lead com a nuvem (Supabase)
function syncPlaceToCloud(place) {
  if (window.CloudSync && CloudSync.isConfigured && CloudSync.currentUser) {
    CloudSync.updateLead(place).catch(err => console.warn('Erro ao sincronizar lead com a nuvem:', err));
  }
}

// 1. Mudança de estágio no Funil
window.setPlaceCrmStage = function(placeId, stage) {
  const place = AppState.places.find(p => p.id === placeId);
  if (!place) return;

  place.crmStage = stage;
  place.visited = (stage === 'closed' || stage === 'negotiating' || stage === 'rejected');

  if (place.visited && !place.visitedAt) {
    place.visitedAt = new Date().toISOString();
  } else if (!place.visited) {
    delete place.visitedAt;
  }

  savePlaces();
  syncPlaceToCloud(place);
  updateUI();

  const labels = {
    lead: 'Lead (A Visitar)',
    negotiating: 'Em Negociação',
    closed: 'Fechado / Ganho ✔',
    rejected: 'Sem Interesse'
  };

  showToast(`Estágio alterado para: ${labels[stage] || stage}`);

  // Se o filtro ativo for diferente do estágio novo, pode fechar ou atualizar o drawer
  if (AppState.crmStageFilter !== 'all' && AppState.crmStageFilter !== stage && !(AppState.crmStageFilter === 'follow_up' && place.followUpDate)) {
    document.getElementById('placeDetailDrawer').classList.remove('open');
    showToast(`Local movido para a aba "${labels[stage] || stage}".`);
  } else {
    selectPlace(placeId, false);
  }
};

// 2. Agendamento de Retorno (Follow-up)
window.savePlaceFollowUp = function(placeId) {
  const place = AppState.places.find(p => p.id === placeId);
  if (!place) return;

  const dateInput = document.getElementById('drawerFollowUpDate');
  const timeInput = document.getElementById('drawerFollowUpTime');

  if (dateInput) place.followUpDate = dateInput.value;
  if (timeInput) place.followUpTime = timeInput.value;

  savePlaces();
  syncPlaceToCloud(place);
  updateUI();
  showToast(`Retorno agendado para ${place.followUpDate} ${place.followUpTime || ''}`);
};

window.setQuickFollowUp = function(placeId, addDays, defaultTime = '10:00') {
  const place = AppState.places.find(p => p.id === placeId);
  if (!place) return;

  const targetDate = new Date();
  targetDate.setDate(targetDate.getDate() + addDays);
  const yyyy = targetDate.getFullYear();
  const mm = String(targetDate.getMonth() + 1).padStart(2, '0');
  const dd = String(targetDate.getDate()).padStart(2, '0');
  
  place.followUpDate = `${yyyy}-${mm}-${dd}`;
  place.followUpTime = defaultTime;

  savePlaces();
  syncPlaceToCloud(place);
  updateUI();
  selectPlace(placeId, false);
  showToast(`Retorno agendado para ${dd}/${mm} às ${defaultTime}!`);
};

window.clearPlaceFollowUp = function(placeId) {
  const place = AppState.places.find(p => p.id === placeId);
  if (!place) return;

  delete place.followUpDate;
  delete place.followUpTime;
  delete place.followUpNotes;

  savePlaces();
  syncPlaceToCloud(place);
  updateUI();
  selectPlace(placeId, false);
  showToast('Agendamento de retorno cancelado.');
};

window.savePlaceFollowUpNotes = function(placeId, notes) {
  const place = AppState.places.find(p => p.id === placeId);
  if (!place) return;

  place.followUpNotes = notes;
  savePlaces();
  syncPlaceToCloud(place);
};

window.updatePlaceCardMachine = function(placeId, machine) {
  const place = AppState.places.find(p => p.id === placeId);
  if (!place) return;

  place.cardMachine = machine;
  savePlaces();
  syncPlaceToCloud(place);
  updateUI();
  showToast(`Maquininha atualizada para: ${machine || 'Não Informado'}`);
};

window.savePlaceCrmNotes = function(placeId, notes) {
  const place = AppState.places.find(p => p.id === placeId);
  if (!place) return;

  if (place.crmNotes !== notes) {
    place.crmNotes = notes;
    savePlaces();
    syncPlaceToCloud(place);
    showToast('Anotações de negociação salvas!');
  }
};

// 3. Status de Retorno Helper
function getFollowUpStatus(place) {
  if (!place || !place.followUpDate) {
    return { isScheduled: false, isToday: false, isOverdue: false, isUpcoming: false, label: '' };
  }

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  
  const [y, m, d] = place.followUpDate.split('-').map(Number);
  const followUpDateObj = new Date(y, m - 1, d);
  const todayDateObj = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  const diffDays = Math.round((followUpDateObj - todayDateObj) / (1000 * 60 * 60 * 24));
  const timeText = place.followUpTime ? ` às ${place.followUpTime}` : '';

  if (diffDays === 0) {
    return { isScheduled: true, isToday: true, isOverdue: false, isUpcoming: false, label: `Retorno Hoje${timeText}` };
  } else if (diffDays === 1) {
    return { isScheduled: true, isToday: false, isOverdue: false, isUpcoming: true, label: `Retorno Amanhã${timeText}` };
  } else if (diffDays > 1) {
    return { isScheduled: true, isToday: false, isOverdue: false, isUpcoming: true, label: `Retorno em ${diffDays}d${timeText}` };
  } else {
    return { isScheduled: true, isToday: false, isOverdue: true, isUpcoming: false, label: `Retorno Atrasado (${Math.abs(diffDays)}d)` };
  }
}

// 4. Banner de Alerta de Retornos no Topo do Mapa
function checkTodayFollowUpsBanner() {
  const alertBanner = document.getElementById('mapFollowUpAlert');
  const alertText = document.getElementById('followUpAlertText');
  if (!alertBanner || !alertText) return;

  const duePlaces = AppState.places.filter(p => {
    const st = getFollowUpStatus(p);
    return st.isToday || st.isOverdue;
  });

  if (duePlaces.length > 0) {
    alertText.textContent = `🔔 Você tem ${duePlaces.length} ${duePlaces.length === 1 ? 'retorno agendado' : 'retornos agendados'} para hoje!`;
    alertBanner.style.display = 'flex';
  } else {
    alertBanner.style.display = 'none';
  }
}

window.showTodayFollowUps = function() {
  document.querySelectorAll('#crmStatusTabs .crm-tab').forEach(t => t.classList.remove('active'));
  const folTab = document.querySelector('#crmStatusTabs .crm-tab[data-stage="follow_up"]');
  if (folTab) folTab.classList.add('active');
  AppState.crmStageFilter = 'follow_up';
  updateUI();

  // Centralizar no primeiro retorno
  if (AppState.filteredPlaces.length > 0) {
    AppState.map.flyTo([AppState.filteredPlaces[0].lat, AppState.filteredPlaces[0].lng], 15);
    selectPlace(AppState.filteredPlaces[0].id, false);
  }
  showToast('Mostrando retornos agendados!');
};

// 5. Filtro de Raio de Distância (GPS)
window.setDistanceRadius = function(radiusKm) {
  AppState.radiusFilter = radiusKm;

  const labelEl = document.getElementById('radiusCurrentVal');
  if (labelEl) {
    if (!radiusKm) {
      labelEl.textContent = 'Sem limite';
    } else if (radiusKm < 1) {
      labelEl.textContent = `${radiusKm * 1000}m`;
    } else {
      labelEl.textContent = `${radiusKm} km`;
    }
  }

  // Se o usuário ainda não tiver localização obtida, tenta iniciar o rastreamento
  if (radiusKm && !AppState.userCoordinates) {
    showToast('Obtendo seu GPS para calcular raio de distância...');
    startLiveLocationTracking(false);
  }

  // Atualizar círculo no mapa sem resetar zoom do usuário
  updateRadiusCircleOnMap(false);

  updateUI();
};

function updateRadiusCircleOnMap(autoFit = false) {
  if (!AppState.map) return;

  const circleCenter = AppState.userCoordinates || (AppState.radiusFilter ? [-20.5385, -47.4009] : null);

  if (!AppState.radiusFilter || !circleCenter) {
    if (AppState.radiusCircle) {
      AppState.map.removeLayer(AppState.radiusCircle);
      AppState.radiusCircle = null;
    }
    return;
  }

  const radiusMeters = AppState.radiusFilter * 1000;

  if (!AppState.radiusCircle) {
    AppState.radiusCircle = L.circle(circleCenter, {
      radius: radiusMeters,
      color: '#38bdf8',
      fillColor: '#38bdf8',
      fillOpacity: 0.08,
      weight: 2,
      dashArray: '5, 8',
      interactive: false
    }).addTo(AppState.map);
  } else {
    AppState.radiusCircle.setLatLng(circleCenter);
    AppState.radiusCircle.setRadius(radiusMeters);
  }

  if (autoFit && AppState.radiusCircle) {
    AppState.map.fitBounds(AppState.radiusCircle.getBounds(), { padding: [40, 40], maxZoom: 16 });
  }
}

// 6. Cálculo de Distância Haversine (km)
function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Raio da Terra em km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function formatDistance(meters) {
  if (meters === undefined || meters === null || isNaN(meters)) return '';
  if (meters < 1000) {
    return `${Math.round(meters)}m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

// --- VERIFICADOR DE STATUS DE FUNCIONAMENTO EM TEMPO REAL ---
function getPlaceOpenStatus(place, refDate = new Date()) {
  if (!place || !place.hours || typeof place.hours !== 'string' || !place.hours.trim()) {
    return {
      isOpen: true,
      isUnknown: true,
      statusText: 'Horário a consultar',
      hoursText: ''
    };
  }

  const raw = place.hours.trim();
  const lower = raw.toLowerCase();

  // 1. Casos 24 horas
  if (lower.includes('24h') || lower.includes('24 horas') || lower.includes('24 hours') || lower.includes('aberto 24')) {
    return {
      isOpen: true,
      isUnknown: false,
      statusText: 'Aberto 24 horas',
      hoursText: raw
    };
  }

  // 2. Fechado explícito
  if (lower === 'fechado' || lower === 'closed' || lower === 'fechado temporariamente') {
    return {
      isOpen: false,
      isUnknown: false,
      statusText: 'Fechado no momento',
      hoursText: raw
    };
  }

  // Obter hora e minuto atuais
  const currentMinutes = refDate.getHours() * 60 + refDate.getMinutes();
  const currentDayOfWeek = refDate.getDay(); // 0 = Dom, 1 = Seg, 2 = Ter, 3 = Qua, 4 = Qui, 5 = Sex, 6 = Sab

  const dayNamesPt = ['domingo', 'segunda', 'terça', 'terca', 'quarta', 'quinta', 'sexta', 'sábado', 'sabado'];
  const dayAbbrPt = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'sab'];

  // Verificar se hoje está explicitamente marcado como fechado em textos com múltiplos dias
  if (lower.includes('seg') || lower.includes('dom') || lower.includes('sab') || lower.includes('segunda')) {
    const todayName = dayNamesPt[currentDayOfWeek === 0 ? 0 : currentDayOfWeek === 6 ? 7 : currentDayOfWeek];
    const todayAbbr = dayAbbrPt[currentDayOfWeek];
    
    const lines = raw.split(/[\n;|\/]/);
    for (const line of lines) {
      const lineLower = line.toLowerCase();
      if (lineLower.includes(todayName) || lineLower.includes(todayAbbr)) {
        if (lineLower.includes('fechado') || lineLower.includes('closed')) {
          return {
            isOpen: false,
            isUnknown: false,
            statusText: 'Fechado no momento (Fechado hoje)',
            hoursText: line.trim()
          };
        }
      }
    }
  }

  // Regex para intervalos de horários: "16:00 to 03:00", "08:00 às 18:00", "08h às 18h", "8:00 - 18:00", etc.
  const timeRangeRegex = /(\d{1,2})(?::(\d{2})|h(?:(\d{2}))?)?\s*(?:to|até|ate|as|às|-|–|a)\s*(\d{1,2})(?::(\d{2})|h(?:(\d{2}))?)?/gi;

  let matches = [];
  let m;

  while ((m = timeRangeRegex.exec(raw)) !== null) {
    const startH = parseInt(m[1], 10);
    const startM = parseInt(m[2] || m[3] || '0', 10);
    const endH = parseInt(m[4], 10);
    const endM = parseInt(m[5] || m[6] || '0', 10);

    const startTotalMin = startH * 60 + startM;
    const endTotalMin = endH * 60 + endM;

    matches.push({
      startTotalMin,
      endTotalMin,
      startFormatted: `${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}`,
      endFormatted: `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`
    });
  }

  // Fallback caso não tenha separado por "to" ou "-", mas tenha horários soltos
  if (matches.length === 0) {
    const simpleTimes = [];
    const simpleTimeRegex = /\b(\d{1,2}):(\d{2})\b/g;
    let st;
    while ((st = simpleTimeRegex.exec(raw)) !== null) {
      const h = parseInt(st[1], 10);
      const min = parseInt(st[2], 10);
      simpleTimes.push(h * 60 + min);
    }
    if (simpleTimes.length >= 2) {
      for (let i = 0; i < simpleTimes.length - 1; i += 2) {
        matches.push({
          startTotalMin: simpleTimes[i],
          endTotalMin: simpleTimes[i + 1],
          startFormatted: `${String(Math.floor(simpleTimes[i] / 60)).padStart(2, '0')}:${String(simpleTimes[i] % 60).padStart(2, '0')}`,
          endFormatted: `${String(Math.floor(simpleTimes[i + 1] / 60)).padStart(2, '0')}:${String(simpleTimes[i + 1] % 60).padStart(2, '0')}`
        });
      }
    }
  }

  if (matches.length === 0) {
    return {
      isOpen: true,
      isUnknown: true,
      statusText: 'Horário a consultar',
      hoursText: raw
    };
  }

  // Avaliar se o horário atual está dentro de algum dos intervalos
  let isCurrentlyOpen = false;
  let matchingInterval = null;

  for (const interval of matches) {
    const { startTotalMin, endTotalMin } = interval;

    if (startTotalMin <= endTotalMin) {
      // Mesmo dia (ex: 08:00 às 18:00)
      if (currentMinutes >= startTotalMin && currentMinutes < endTotalMin) {
        isCurrentlyOpen = true;
        matchingInterval = interval;
        break;
      }
    } else {
      // Vira a noite (ex: 16:00 às 03:00)
      if (currentMinutes >= startTotalMin || currentMinutes < endTotalMin) {
        isCurrentlyOpen = true;
        matchingInterval = interval;
        break;
      }
    }
  }

  if (isCurrentlyOpen) {
    return {
      isOpen: true,
      isUnknown: false,
      statusText: `Aberto agora • Fecha às ${matchingInterval.endFormatted}`,
      hoursText: raw
    };
  } else {
    const nextStart = matches[0].startFormatted;
    return {
      isOpen: false,
      isUnknown: false,
      statusText: `Fechado no momento • Abre às ${nextStart}`,
      hoursText: raw
    };
  }
}

// --- INTEGRAÇÃO COM NUVEM SUPABASE & SINCRONIZAÇÃO EM TEMPO REAL ---
function setupCloudSyncIntegration() {
  if (!window.CloudSync) return;

  // DOM Elements
  const userAuthBtn = document.getElementById('userAuthBtn');
  const userAuthText = document.getElementById('userAuthText');
  const userProfileDropdown = document.getElementById('userProfileDropdown');
  const userProfileEmail = document.getElementById('userProfileEmail');
  const cloudStatusStrip = document.getElementById('cloudStatusStrip');
  const cloudStatusDot = document.getElementById('cloudStatusDot');
  const cloudStatusText = document.getElementById('cloudStatusText');
  const cloudActionBtn = document.getElementById('cloudActionBtn');

  // Modal elements
  const authModal = document.getElementById('authModal');
  const closeAuthModalBtn = document.getElementById('closeAuthModalBtn');
  const tabLoginBtn = document.getElementById('tabLoginBtn');
  const tabRegisterBtn = document.getElementById('tabRegisterBtn');
  const tabConfigBtn = document.getElementById('tabConfigBtn');
  const authForm = document.getElementById('authForm');
  const authModalTitle = document.getElementById('authModalTitle');
  const authSubmitBtn = document.getElementById('authSubmitBtn');
  const authAlertBox = document.getElementById('authAlertBox');
  const supabaseConfigSection = document.getElementById('supabaseConfigSection');
  const inputSupabaseUrl = document.getElementById('inputSupabaseUrl');
  const inputSupabaseKey = document.getElementById('inputSupabaseKey');
  const saveSupabaseConfigBtn = document.getElementById('saveSupabaseConfigBtn');

  // Dropdown actions
  const syncToCloudBtn = document.getElementById('syncToCloudBtn');
  const syncFromCloudBtn = document.getElementById('syncFromCloudBtn');
  const openCloudConfigBtn = document.getElementById('openCloudConfigBtn');
  const logoutBtn = document.getElementById('logoutBtn');

  let activeAuthTab = 'login'; // 'login' | 'register' | 'config'

  // Pre-fill config inputs
  if (inputSupabaseUrl) inputSupabaseUrl.value = localStorage.getItem('citymap_supabase_url') || (window.SUPABASE_CONFIG?.url) || '';
  if (inputSupabaseKey) inputSupabaseKey.value = localStorage.getItem('citymap_supabase_key') || (window.SUPABASE_CONFIG?.anonKey) || '';

  function updateStatusUI(user) {
    if (!CloudSync.isConfigured) {
      if (cloudStatusDot) { cloudStatusDot.className = 'cloud-dot offline'; }
      if (cloudStatusText) { cloudStatusText.textContent = 'Modo Local (Offline)'; }
      if (cloudActionBtn) { cloudActionBtn.textContent = 'Conectar'; cloudActionBtn.style.display = 'inline-block'; }
      if (userAuthText) { userAuthText.textContent = 'Entrar'; }
      if (userAuthBtn) { userAuthBtn.title = 'Configurar Nuvem / Entrar'; }
      return;
    }

    if (user) {
      // Verificar se o usuário foi aprovado pelo Admin Master
      if (CloudSync.checkUserApproval) {
        CloudSync.checkUserApproval(user).then(approval => {
          if (!approval.isApproved) {
            CloudSync.logout().then(() => {
              alert('Sua conta está aguardando aprovação ou teve o acesso revogado pelo Administrador.');
              window.location.href = 'login.html';
            });
          }
        });
      }

      if (cloudStatusDot) { cloudStatusDot.className = 'cloud-dot online'; }
      const displayEmail = user.email || 'Usuário';
      if (cloudStatusText) { cloudStatusText.textContent = `Nuvem Ativa (${displayEmail})`; }
      if (cloudActionBtn) { cloudActionBtn.textContent = 'Sincronizar'; cloudActionBtn.style.display = 'inline-block'; }
      if (userAuthText) {
        const shortName = displayEmail.split('@')[0];
        userAuthText.textContent = shortName.length > 12 ? shortName.substring(0, 10) + '...' : shortName;
      }
      if (userAuthBtn) { userAuthBtn.title = `Conectado como ${displayEmail}`; }
      if (userProfileEmail) { userProfileEmail.textContent = displayEmail; }

      const isAdmin = CloudSync.isAdmin ? CloudSync.isAdmin(user) : false;
      const isSupervisor = CloudSync.isSupervisor ? CloudSync.isSupervisor(user) : false;
      const userProfileRoleEl = document.getElementById('userProfileRole');
      if (userProfileRoleEl) {
        if (isAdmin) {
          userProfileRoleEl.textContent = '👑 Administrador Master';
          userProfileRoleEl.style.color = '#fbbf24';
        } else if (isSupervisor) {
          userProfileRoleEl.textContent = '👔 Supervisor de Equipe';
          userProfileRoleEl.style.color = '#38bdf8';
        } else {
          userProfileRoleEl.textContent = '👤 Agente Comercial';
          userProfileRoleEl.style.color = '#10b981';
        }
        userProfileRoleEl.style.fontWeight = '700';
      }
      if (openCloudConfigBtn) openCloudConfigBtn.style.display = isAdmin ? 'flex' : 'none';
      if (syncToCloudBtn) syncToCloudBtn.style.display = isAdmin ? 'flex' : 'none';

      const headerAdminPanelBtn = document.getElementById('headerAdminPanelBtn');
      const navAdminPanelBtn = document.getElementById('navAdminPanelBtn');
      if (headerAdminPanelBtn) headerAdminPanelBtn.style.display = isAdmin ? 'inline-flex' : 'none';
      if (navAdminPanelBtn) navAdminPanelBtn.style.display = isAdmin ? 'flex' : 'none';

      const cloudLogoutBtnEl = document.getElementById('cloudLogoutBtn');
      if (cloudLogoutBtnEl) cloudLogoutBtnEl.style.display = 'inline-flex';
      const quickLogoutHeaderBtnEl = document.getElementById('quickLogoutHeaderBtn');
      if (quickLogoutHeaderBtnEl) quickLogoutHeaderBtnEl.style.display = 'inline-flex';
    } else {
      if (cloudStatusDot) { cloudStatusDot.className = 'cloud-dot ready'; }
      if (cloudStatusText) { cloudStatusText.textContent = 'Nuvem Pronta (Faça Login)'; }
      if (cloudActionBtn) { cloudActionBtn.textContent = 'Entrar'; cloudActionBtn.style.display = 'inline-block'; }
      if (userAuthText) { userAuthText.textContent = 'Entrar'; }
      if (userAuthBtn) { userAuthBtn.title = 'Entrar / Criar Conta'; }

      const headerAdminPanelBtn = document.getElementById('headerAdminPanelBtn');
      const navAdminPanelBtn = document.getElementById('navAdminPanelBtn');
      if (headerAdminPanelBtn) headerAdminPanelBtn.style.display = 'none';
      if (navAdminPanelBtn) navAdminPanelBtn.style.display = 'none';

      const cloudLogoutBtnEl = document.getElementById('cloudLogoutBtn');
      if (cloudLogoutBtnEl) cloudLogoutBtnEl.style.display = 'none';
      const quickLogoutHeaderBtnEl = document.getElementById('quickLogoutHeaderBtn');
      if (quickLogoutHeaderBtnEl) quickLogoutHeaderBtnEl.style.display = 'none';
    }
  }

  function openAuthModal(tab = 'login') {
    switchAuthTab(tab);
    if (authAlertBox) { authAlertBox.style.display = 'none'; authAlertBox.textContent = ''; }
    if (authModal) authModal.classList.add('open');
  }

  function closeAuthModal() {
    if (authModal) authModal.classList.remove('open');
  }

  function switchAuthTab(tab) {
    activeAuthTab = tab;
    [tabLoginBtn, tabRegisterBtn, tabConfigBtn].forEach(b => b && b.classList.remove('active'));

    if (tab === 'login') {
      if (tabLoginBtn) tabLoginBtn.classList.add('active');
      if (authForm) authForm.style.display = 'block';
      if (supabaseConfigSection) supabaseConfigSection.style.display = 'none';
      if (authModalTitle) authModalTitle.textContent = 'Acesso ao Sistema em Nuvem';
      if (authSubmitBtn) authSubmitBtn.innerHTML = '<i class="ri-login-circle-line"></i> Entrar';
    } else if (tab === 'register') {
      if (tabRegisterBtn) tabRegisterBtn.classList.add('active');
      if (authForm) authForm.style.display = 'block';
      if (supabaseConfigSection) supabaseConfigSection.style.display = 'none';
      if (authModalTitle) authModalTitle.textContent = 'Criar Nova Conta';
      if (authSubmitBtn) authSubmitBtn.innerHTML = '<i class="ri-user-add-line"></i> Criar Conta';
    } else if (tab === 'config') {
      if (tabConfigBtn) tabConfigBtn.classList.add('active');
      if (authForm) authForm.style.display = 'none';
      if (supabaseConfigSection) supabaseConfigSection.style.display = 'block';
      if (authModalTitle) authModalTitle.textContent = 'Conectar Banco Supabase';
    }
  }

  // Event Listeners for Header Auth & Profile
  if (userAuthBtn) {
    userAuthBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!CloudSync.currentUser) {
        window.location.href = 'login.html';
      } else {
        if (userProfileDropdown) userProfileDropdown.classList.toggle('open');
      }
    });
  }

  document.addEventListener('click', (e) => {
    if (userProfileDropdown && !userProfileDropdown.contains(e.target) && e.target !== userAuthBtn) {
      userProfileDropdown.classList.remove('open');
    }
  });

  if (cloudActionBtn) {
    cloudActionBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!CloudSync.isConfigured) {
        openAuthModal('config');
      } else if (!CloudSync.currentUser) {
        openAuthModal('login');
      } else {
        syncFromCloud(true);
      }
    });
  }

  if (cloudStatusStrip) {
    cloudStatusStrip.addEventListener('click', (e) => {
      if (e.target === cloudActionBtn) return;
      if (!CloudSync.isConfigured) {
        openAuthModal('config');
      } else if (!CloudSync.currentUser) {
        openAuthModal('login');
      } else {
        if (userProfileDropdown) userProfileDropdown.classList.toggle('open');
      }
    });
  }

  if (closeAuthModalBtn) {
    closeAuthModalBtn.addEventListener('click', closeAuthModal);
  }

  if (tabLoginBtn) tabLoginBtn.addEventListener('click', () => switchAuthTab('login'));
  if (tabRegisterBtn) tabRegisterBtn.addEventListener('click', () => switchAuthTab('register'));
  if (tabConfigBtn) tabConfigBtn.addEventListener('click', () => switchAuthTab('config'));

  if (openCloudConfigBtn) {
    openCloudConfigBtn.addEventListener('click', () => {
      if (userProfileDropdown) userProfileDropdown.classList.remove('open');
      openAuthModal('config');
    });
  }

  // Save Supabase Configuration
  if (saveSupabaseConfigBtn) {
    saveSupabaseConfigBtn.addEventListener('click', () => {
      const url = inputSupabaseUrl ? inputSupabaseUrl.value.trim() : '';
      const key = inputSupabaseKey ? inputSupabaseKey.value.trim() : '';

      if (!url || !key) {
        alert('Por favor, informe a URL do projeto e a Anon Key do Supabase.');
        return;
      }

      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        alert('A URL deve começar com https:// (ex: https://xyzcompany.supabase.co)');
        return;
      }

      localStorage.setItem('citymap_supabase_url', url);
      localStorage.setItem('citymap_supabase_key', key);
      window.SUPABASE_CONFIG = { url, anonKey: key };

      const configured = CloudSync.init();
      if (configured) {
        updateStatusUI(CloudSync.currentUser);
        showToast('Credenciais da nuvem salvas com sucesso!');
        switchAuthTab('login');
        if (authAlertBox) {
          authAlertBox.className = 'auth-alert-box success';
          authAlertBox.textContent = 'Supabase conectado com sucesso! Agora você pode entrar com seu e-mail e senha.';
          authAlertBox.style.display = 'block';
        }
      } else {
        alert('Não foi possível conectar ao Supabase com estas credenciais. Verifique a URL e a Anon Key.');
      }
    });
  }

  // Auth Form Submit (Login or Register)
  if (authForm) {
    authForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('authEmail')?.value?.trim();
      const password = document.getElementById('authPassword')?.value;

      if (!CloudSync.isConfigured) {
        if (authAlertBox) {
          authAlertBox.className = 'auth-alert-box error';
          authAlertBox.textContent = 'Configure a URL e a Anon Key do Supabase na aba "Conectar Nuvem" antes de prosseguir.';
          authAlertBox.style.display = 'block';
        }
        return;
      }

      if (authAlertBox) { authAlertBox.style.display = 'none'; }
      if (authSubmitBtn) {
        authSubmitBtn.disabled = true;
        authSubmitBtn.innerHTML = '<i class="ri-loader-4-line animate-spin"></i> Processando...';
      }

      try {
        if (activeAuthTab === 'login') {
          await CloudSync.login(email, password);
          showToast(`Bem-vindo, ${email}!`);
          closeAuthModal();
          // Auto sync from cloud
          await syncFromCloud(false);
        } else if (activeAuthTab === 'register') {
          const res = await CloudSync.register(email, password);
          if (res.session) {
            showToast('Conta criada com sucesso!');
            closeAuthModal();
          } else {
            if (authAlertBox) {
              authAlertBox.className = 'auth-alert-box success';
              authAlertBox.textContent = 'Conta criada com sucesso! Verifique seu e-mail para confirmar o cadastro se necessário, ou entre.';
              authAlertBox.style.display = 'block';
            }
          }
        }
      } catch (err) {
        console.error('Erro de autenticação:', err);
        if (authAlertBox) {
          authAlertBox.className = 'auth-alert-box error';
          let msg = err.message || 'Erro ao processar autenticação.';
          if (msg.includes('Invalid login credentials')) msg = 'E-mail ou senha incorretos.';
          if (msg.includes('Email not confirmed')) msg = 'E-mail ainda não confirmado. Verifique sua caixa de entrada.';
          authAlertBox.textContent = msg;
          authAlertBox.style.display = 'block';
        }
      } finally {
        if (authSubmitBtn) {
          authSubmitBtn.disabled = false;
          authSubmitBtn.innerHTML = activeAuthTab === 'login' 
            ? '<i class="ri-login-circle-line"></i> Entrar' 
            : '<i class="ri-user-add-line"></i> Criar Conta';
        }
      }
    });
  }

  // Logout Handlers (Múltiplos pontos de saída rápida)
  async function performLogout() {
    try {
      await CloudSync.logout();
      localStorage.removeItem('citymap_places_data_v3');
      if (userProfileDropdown) userProfileDropdown.classList.remove('open');
      showToast('Desconectado com sucesso.');
      updateStatusUI(null);
      setTimeout(() => {
        window.location.href = 'login.html';
      }, 300);
    } catch (err) {
      console.error('Erro ao sair:', err);
      window.location.href = 'login.html';
    }
  }

  if (logoutBtn) logoutBtn.addEventListener('click', performLogout);
  const cloudLogoutBtn = document.getElementById('cloudLogoutBtn');
  if (cloudLogoutBtn) cloudLogoutBtn.addEventListener('click', performLogout);
  const quickLogoutHeaderBtn = document.getElementById('quickLogoutHeaderBtn');
  if (quickLogoutHeaderBtn) quickLogoutHeaderBtn.addEventListener('click', performLogout);

  // Sync to Cloud (Bulk Upload)
  async function syncToCloud() {
    if (!CloudSync.currentUser) {
      openAuthModal('login');
      return;
    }

    if (!confirm(`Deseja subir todos os ${AppState.places.length} locais para o banco de dados na nuvem? Isso garantirá que toda a equipe acesse os mesmos dados.`)) {
      return;
    }

    if (userProfileDropdown) userProfileDropdown.classList.remove('open');
    if (cloudStatusDot) cloudStatusDot.className = 'cloud-dot syncing';
    showToast(`Iniciando upload de ${AppState.places.length} locais...`);

    try {
      await CloudSync.bulkUploadPlaces(AppState.places, (uploaded, total) => {
        showToast(`Sincronizando: ${uploaded} de ${total} locais na nuvem...`);
      });
      showToast(`✔ Sucesso! Todos os ${AppState.places.length} locais foram sincronizados na nuvem!`);
    } catch (err) {
      console.error('Erro ao sincronizar com nuvem:', err);
      alert('Erro ao enviar dados para a nuvem: ' + (err.message || err));
    } finally {
      updateStatusUI(CloudSync.currentUser);
    }
  }

  if (syncToCloudBtn) {
    syncToCloudBtn.addEventListener('click', syncToCloud);
  }

  // Sync from Cloud (Fetch Leads filtrados por RBAC)
  async function syncFromCloud(showFeedback = true) {
    if (!CloudSync.currentUser && !CloudSync.isConfigured) return;

    if (showFeedback) {
      if (userProfileDropdown) userProfileDropdown.classList.remove('open');
      if (cloudStatusDot) cloudStatusDot.className = 'cloud-dot syncing';
      showToast('Buscando carteira de leads na nuvem...');
    }

    try {
      const cloudLeads = await CloudSync.fetchAllLeads();
      if (cloudLeads !== null) {
        // O conjunto de leads do usuário é definido estritamente pela sua permissão na nuvem
        AppState.places = cloudLeads.map(enrichPlace);
        await loadCnpjLeadsIntoPlaces();
        savePlaces();
        updateUI();

        if (showFeedback) {
          if (cloudLeads.length > 0) {
            showToast(`Nuvem sincronizada: ${cloudLeads.length} leads da sua carteira carregados!`);
          } else {
            showToast('Nenhum lead atribuído à sua carteira no momento.');
          }
        }
      } else if (showFeedback) {
        showToast('Nenhum dado retornado da nuvem.');
      }
    } catch (err) {
      console.error('Erro ao puxar da nuvem:', err);
      if (showFeedback) showToast('Erro ao sincronizar com a nuvem.');
    } finally {
      updateStatusUI(CloudSync.currentUser);
    }
  }

  if (syncFromCloudBtn) {
    syncFromCloudBtn.addEventListener('click', () => syncFromCloud(true));
  }

  // Realtime Lead Updates Listener (WebSockets)
  CloudSync.onLeadUpdate((incomingLead) => {
    if (!incomingLead || !incomingLead.id) return;

    const idx = AppState.places.findIndex(p => p.id === incomingLead.id);
    if (idx !== -1) {
      // Merge lead properties
      const existing = AppState.places[idx];
      AppState.places[idx] = {
        ...existing,
        ...incomingLead,
        crmStage: incomingLead.crmStage || existing.crmStage,
        cardMachine: incomingLead.cardMachine || existing.cardMachine,
        crmNotes: incomingLead.crmNotes !== undefined ? incomingLead.crmNotes : existing.crmNotes,
        followUpDate: incomingLead.followUpDate !== undefined ? incomingLead.followUpDate : existing.followUpDate,
        followUpTime: incomingLead.followUpTime !== undefined ? incomingLead.followUpTime : existing.followUpTime,
        followUpNotes: incomingLead.followUpNotes !== undefined ? incomingLead.followUpNotes : existing.followUpNotes,
        visited: incomingLead.visited !== undefined ? incomingLead.visited : existing.visited,
        visitedAt: incomingLead.visitedAt || existing.visitedAt
      };
    } else {
      AppState.places.push(enrichPlace(incomingLead));
    }

    savePlaces();
    updateUI();

    // Se o drawer deste local estiver aberto, recarrega o drawer
    if (AppState.activePlaceId === incomingLead.id) {
      selectPlace(incomingLead.id, false);
    }

    showToast(`⚡ Nuvem em Tempo Real: Lead "${incomingLead.name}" atualizado!`);
  });

  // Auth State Change Listener
  CloudSync.onAuthChange((event, user) => {
    updateStatusUI(user);
    if (user && event === 'SIGNED_IN') {
      syncFromCloud(false);
    }
  });

  // Initial Boot
  CloudSync.init();
  updateStatusUI(CloudSync.currentUser);
  if (CloudSync.isConfigured) {
    syncFromCloud(false);
  }
}

// --- INTEGRAÇÃO DA BASE DE CNPJS OFICIAIS (RECEITA FEDERAL / FICHÁRIO) ---
async function loadCnpjLeadsIntoPlaces() {
  try {
    let cnpjList = [];
    if (window.DEFAULT_CNPJ_DATA && Array.isArray(window.DEFAULT_CNPJ_DATA) && window.DEFAULT_CNPJ_DATA.length > 0) {
      cnpjList = window.DEFAULT_CNPJ_DATA;
    } else if (window.CloudSync && CloudSync.fetchCnpjLeads) {
      cnpjList = await CloudSync.fetchCnpjLeads();
    } else {
      const res = await fetch('data/cnpj-leads.json?v=' + Date.now());
      if (res.ok) cnpjList = await res.json();
    }

    if (!Array.isArray(cnpjList) || cnpjList.length === 0) return;

    AppState.cnpjLeads = cnpjList;

    let enrichedCount = 0;
    let newLeadsAdded = 0;

    // Index existing places by ID and name
    const placesById = new Map();
    const placesByName = new Map();
    AppState.places.forEach(p => {
      if (p.id) placesById.set(p.id, p);
      if (p.name) placesByName.set(p.name.toLowerCase().trim(), p);
    });

    cnpjList.forEach(c => {
      const cnpjClean = (c.cnpj || '').replace(/\D/g, '');
      const cnpjFmt = c.cnpj_formatted || (cnpjClean.length === 14 ? cnpjClean.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : c.cnpj);

      let matchedPlace = null;
      if (c.matched_lead_id && placesById.has(c.matched_lead_id)) {
        matchedPlace = placesById.get(c.matched_lead_id);
      } else {
        const fant = (c.nome_fantasia || '').toLowerCase().trim();
        const raz = (c.razao_social || '').toLowerCase().trim();
        if (fant && placesByName.has(fant)) matchedPlace = placesByName.get(fant);
        else if (raz && placesByName.has(raz)) matchedPlace = placesByName.get(raz);
      }

      if (matchedPlace) {
        matchedPlace.isFromGoogle = true;
        matchedPlace.isFromCnpj = true;
        matchedPlace.cnpj = cnpjFmt;
        matchedPlace.razaoSocial = c.razao_social;
        matchedPlace.capitalSocial = c.capital_social;
        matchedPlace.socios = c.socios;
        matchedPlace.faixaReceitaEstimada = c.faixa_receita_estimada;
        matchedPlace.cnae = c.cnae_principal ? `${c.cnae_principal} - ${c.cnae_descricao || ''}` : matchedPlace.cnae;
        matchedPlace.dataAbertura = c.data_abertura || matchedPlace.dataAbertura;
        matchedPlace.porte = c.porte || matchedPlace.porte;
        matchedPlace.isGhostSuspect = c.is_ghost_suspect || false;
        matchedPlace.ghostReason = c.ghost_reason || '';
        matchedPlace.ghostCountAtAddress = c.ghost_count_at_address || 1;
        if (!matchedPlace.tags) matchedPlace.tags = [];
        if (!matchedPlace.tags.includes('Com CNPJ')) matchedPlace.tags.push('Com CNPJ');
        enrichedCount++;
      } else {
        const id = 'cnpj_' + cnpjClean;
        if (!placesById.has(id)) {
          const cnaeCode = c.cnae_principal || '';
          const isHighTicket = !cnaeCode.startsWith('561'); // High ticket para óticas, odonto, móveis, celulares, estética

          // Coordenadas Reais do CNPJ (Geocodificadas por Rua, Número e Bairro)
          let finalLat = (typeof c.lat === 'number' && !isNaN(c.lat)) ? c.lat : null;
          let finalLng = (typeof c.lng === 'number' && !isNaN(c.lng)) ? c.lng : null;

          if (!finalLat || !finalLng) {
            const bairroUpper = (c.bairro || '').toUpperCase().trim();
            const FRANCA_BAIRROS = {
              'CENTRO': [-20.5386, -47.4009],
              'CIDADE NOVA': [-20.5310, -47.4080],
              'ESTACAO': [-20.5480, -47.4120],
              'SAO JOSE': [-20.5450, -47.4020],
              'VILA APARECIDA': [-20.5360, -47.3910],
              'VILA SANTOS DUMONT': [-20.5420, -47.3820],
              'VILA CHICO JULIO': [-20.5220, -47.4110],
              'VILA NOVA': [-20.5250, -47.4050],
              'VILA SANTA CRUZ': [-20.5340, -47.4130],
              'PARQUE VICENTE LEPORACE': [-20.4950, -47.4180],
              'JARDIM PAULISTANO': [-20.5520, -47.3750],
              'SAO MIGUEL': [-20.5420, -47.4320],
              'JARDIM REDENTOR': [-20.5580, -47.3820],
              'JARDIM PIRATININGA': [-20.5590, -47.4050],
              'JARDIM VENEZA': [-20.5490, -47.4040],
              'RESIDENCIAL AMAZONAS': [-20.5650, -47.3920],
              'PRIMO MENEGHETTI': [-20.5180, -47.3720],
              'JARDIM FRANCANO': [-20.5280, -47.4180],
              'VERA CRUZ': [-20.5530, -47.4280],
              'SAO JOAQUIM': [-20.5210, -47.3990],
              'PARQUE PROGRESSO': [-20.5580, -47.3880],
              'JARDIM ALVORADA': [-20.5650, -47.3950],
              'JARDIM CAMBUI': [-20.4810, -47.4050],
              'JARDIM AEROPORTO': [-20.5750, -47.3680]
            };

            let matchedBairroCoords = null;
            for (const [bName, bCoord] of Object.entries(FRANCA_BAIRROS)) {
              if (bairroUpper.includes(bName) || bName.includes(bairroUpper)) {
                matchedBairroCoords = bCoord;
                break;
              }
            }

            const baseLat = matchedBairroCoords ? matchedBairroCoords[0] : -20.5386;
            const baseLng = matchedBairroCoords ? matchedBairroCoords[1] : -47.4009;
            const hash = cnpjClean.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
            const latOffset = ((hash % 100) - 50) * 0.00035;
            const lngOffset = (((hash * 7) % 100) - 50) * 0.00035;
            finalLat = baseLat + latOffset;
            finalLng = baseLng + lngOffset;
          }

          const newPlace = {
            id: id,
            isFromGoogle: false,
            isFromCnpj: true,
            name: c.nome_fantasia || c.razao_social,
            razaoSocial: c.razao_social,
            category: determineCategoryFromCnae(cnaeCode),
            subCategory: c.cnae_descricao || 'Receita Federal',
            address: c.endereco_completo || `${c.logradouro || ''}, ${c.numero || 'S/N'} - ${c.bairro || 'Centro'}, Franca - SP`,
            neighborhood: c.bairro || 'Centro',
            city: c.municipio || 'Franca',
            state: c.uf || 'SP',
            lat: finalLat,
            lng: finalLng,
            phone: c.telefone || '',
            whatsapp: c.telefone ? c.telefone.replace(/\D/g, '') : '',
            email: c.email || '',
            cnpj: cnpjFmt,
            cnae: c.cnae_principal ? `${c.cnae_principal} - ${c.cnae_descricao || ''}` : '',
            dataAbertura: c.data_abertura || '',
            porte: c.porte || 'Demais',
            capitalSocial: c.capital_social || 0,
            socios: c.socios || [],
            faixaReceitaEstimada: c.faixa_receita_estimada || '',
            isGhostSuspect: c.is_ghost_suspect || false,
            ghostReason: c.ghost_reason || '',
            ghostCountAtAddress: c.ghost_count_at_address || 1,
            isHighTicket: isHighTicket,
            isHighTurnover: false,
            isChain: false,
            commercialSegment: determineSegmentFromCnae(cnaeCode),
            crmStage: 'lead',
            visited: false,
            tags: ['Novo CNPJ', 'Receita Federal', c.porte || 'Empresa'],
            createdAt: new Date().toISOString()
          };
          AppState.places.push(newPlace);
          placesById.set(id, newPlace);
          newLeadsAdded++;
        }
      }
    });

    console.log(`[CNPJ] Base carregada: ${cnpjList.length} empresas (${enrichedCount} vinculados, ${newLeadsAdded} novos adicionados).`);
    updateCategoryCounts();
  } catch (err) {
    console.warn('[CNPJ] Erro ao integrar base de CNPJs:', err);
  }
}

function determineCategoryFromCnae(cnaeCode) {
  if (!cnaeCode) return 'comercio';
  const c = String(cnaeCode).replace(/\D/g, '');
  if (c.startsWith('863') || c.startsWith('86') || c.startsWith('9602')) return 'saude';
  if (c.startsWith('561') || c.startsWith('562')) return 'alimentacao';
  if (c.startsWith('471') || c.startsWith('472')) return 'alimentacao';
  if (c.startsWith('4774') || c.startsWith('478') || c.startsWith('475')) return 'comercio';
  if (c.startsWith('452') || c.startsWith('45')) return 'servicos';
  return 'comercio';
}

function determineSegmentFromCnae(cnaeCode) {
  if (!cnaeCode) return 'novo_cnpj';
  const c = String(cnaeCode).replace(/\D/g, '');
  if (c.startsWith('863') || c.startsWith('9602')) return 'odonto_estetica';
  if (c.startsWith('4774') || c.startsWith('4783')) return 'otica_joia';
  if (c.startsWith('4781') || c.startsWith('4782')) return 'moda_calcados';
  if (c.startsWith('4520')) return 'auto_center';
  if (c.startsWith('4751') || c.startsWith('4752')) return 'celulares_tech';
  if (c.startsWith('4754')) return 'moveis_construcao';
  if (c.startsWith('5611')) return 'restaurante';
  return 'novo_cnpj';
}

// --- MODAL EXPLORADOR DA BASE DE CNPJS DA RECEITA FEDERAL ---
function initCnpjExplorerModal() {
  const modal = document.getElementById('cnpjExplorerModal');
  const openBtn = document.getElementById('openCnpjExplorerBtn');
  const closeBtn = document.getElementById('closeCnpjExplorerModalBtn');
  const searchInput = document.getElementById('cnpjModalSearchInput');
  const refreshBtn = document.getElementById('refreshCnpjModalBtn');
  const cardsContainer = document.getElementById('cnpjModalCardsContainer');

  if (!modal) return;

  function openModal() {
    modal.classList.add('open');
    renderCnpjExplorer();
    if (searchInput) searchInput.focus();
  }

  function closeModal() {
    modal.classList.remove('open');
  }

  if (openBtn) {
    openBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const dropdown = document.getElementById('dataDropdownMenu');
      if (dropdown) dropdown.classList.remove('open');
      openModal();
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', closeModal);
  }

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('open')) {
      closeModal();
    }
  });

  if (searchInput) {
    searchInput.addEventListener('input', () => {
      renderCnpjExplorer(searchInput.value.toLowerCase().trim());
    });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      showToast('Recarregando base de CNPJs...');
      await loadCnpjLeadsIntoPlaces();
      renderCnpjExplorer(searchInput ? searchInput.value.toLowerCase().trim() : '');
      showToast('Base de CNPJs atualizada!');
    });
  }

  function renderCnpjExplorer(searchTerm = '') {
    const list = AppState.cnpjLeads || [];
    const kpiTotal = document.getElementById('modalKpiTotalCnpjs');
    const kpiMatched = document.getElementById('modalKpiMatchedLeads');
    const kpiGhosts = document.getElementById('modalKpiGhostSuspects');

    if (kpiTotal) kpiTotal.textContent = list.length;
    if (kpiMatched) kpiMatched.textContent = list.filter(c => !!c.matched_lead_id).length;
    if (kpiGhosts) kpiGhosts.textContent = list.filter(c => !!c.is_ghost_suspect).length;

    if (!cardsContainer) return;

    let filtered = list;
    if (searchTerm) {
      filtered = list.filter(c => {
        const cnpjStr = (c.cnpj_formatted || c.cnpj || '').toLowerCase();
        const raz = (c.razao_social || '').toLowerCase();
        const fan = (c.nome_fantasia || '').toLowerCase();
        const cnae = (c.cnae_descricao || c.cnae_principal || '').toLowerCase();
        const end = (c.endereco_completo || '').toLowerCase();
        const soc = (Array.isArray(c.socios) ? c.socios.map(s => s.nome).join(' ') : '').toLowerCase();
        return cnpjStr.includes(searchTerm) || raz.includes(searchTerm) || fan.includes(searchTerm) || cnae.includes(searchTerm) || end.includes(searchTerm) || soc.includes(searchTerm);
      });
    }

    if (filtered.length === 0) {
      cardsContainer.innerHTML = `
        <div style="text-align: center; padding: 3rem 1rem; color: #94a3b8;">
          <i class="ri-search-line" style="font-size: 2.2rem; display: block; margin-bottom: 0.5rem; opacity: 0.5;"></i>
          <p style="margin: 0; font-size: 0.95rem;">Nenhuma empresa encontrada para "${escapeHtml(searchTerm)}".</p>
          <span style="font-size: 0.8rem; color: #64748b;">Tente buscar por outro termo, CNPJ, CNAE ou sócio.</span>
        </div>
      `;
      return;
    }

    cardsContainer.innerHTML = filtered.map(c => {
      const cnpjClean = (c.cnpj || '').replace(/\D/g, '');
      const cnpjFmt = c.cnpj_formatted || (cnpjClean.length === 14 ? cnpjClean.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : c.cnpj);
      const porte = c.porte || 'Demais';
      const porteBadgeColor = porte === 'ME' ? '#38bdf8' : (porte === 'EPP' ? '#a855f7' : '#94a3b8');
      const capitalFmt = c.capital_social ? `R$ ${Number(c.capital_social).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : 'Não informado';
      const isMatched = !!c.matched_lead_id;

      return `
        <div class="cnpj-explorer-card" style="background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(56, 189, 248, 0.2); border-radius: 10px; padding: 1rem; display: flex; flex-direction: column; gap: 0.75rem; transition: border-color 0.2s;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; flex-wrap: wrap;">
            <div>
              <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <span style="background: rgba(16, 185, 129, 0.15); color: #34d399; font-size: 0.68rem; font-weight: 700; padding: 2px 8px; border-radius: 4px; text-transform: uppercase;">
                  ${escapeHtml(c.situacao || 'ATIVA')}
                </span>
                <span style="background: rgba(56, 189, 248, 0.12); color: ${porteBadgeColor}; font-size: 0.68rem; font-weight: 700; padding: 2px 8px; border-radius: 4px;">
                  Porte: ${escapeHtml(porte)}
                </span>
                ${isMatched ? '<span style="background: rgba(129, 140, 248, 0.15); color: #a5b4fc; font-size: 0.68rem; font-weight: 600; padding: 2px 8px; border-radius: 4px;"><i class="ri-link"></i> Vinculado a Lead</span>' : '<span style="background: rgba(56, 189, 248, 0.1); color: #38bdf8; font-size: 0.68rem; font-weight: 600; padding: 2px 8px; border-radius: 4px;"><i class="ri-sparkling-fill"></i> Empresa Nova</span>'}
              </div>
              <h4 style="margin: 0.4rem 0 0.1rem; color: #fff; font-size: 1rem; font-weight: 700; line-height: 1.3;">
                ${escapeHtml(c.nome_fantasia || c.razao_social)}
              </h4>
              ${c.nome_fantasia && c.razao_social !== c.nome_fantasia ? `
                <span style="font-size: 0.76rem; color: #94a3b8;">Razão: <strong style="color: #cbd5e1;">${escapeHtml(c.razao_social)}</strong></span>
              ` : ''}
            </div>

            <div style="text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 4px;">
              <span style="font-family: monospace; font-size: 0.95rem; font-weight: 700; color: #38bdf8; background: rgba(56, 189, 248, 0.1); padding: 3px 8px; border-radius: 6px; border: 1px solid rgba(56, 189, 248, 0.25);">
                ${escapeHtml(cnpjFmt)}
              </span>
              ${c.data_abertura ? `<span style="font-size: 0.7rem; color: #64748b;"><i class="ri-calendar-line"></i> Abertura: ${escapeHtml(c.data_abertura)}</span>` : ''}
            </div>
          </div>

          <!-- DETALHES COMERCIAIS & FINANCEIROS -->
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 0.5rem; background: rgba(2, 6, 23, 0.4); padding: 0.65rem 0.85rem; border-radius: 6px; font-size: 0.78rem;">
            <div>
              <span style="color: #64748b; display: block; font-size: 0.7rem;">CNAE Principal:</span>
              <strong style="color: #cbd5e1;">${escapeHtml(c.cnae_principal || '')} - ${escapeHtml(c.cnae_descricao || 'Atividade Comercial')}</strong>
            </div>
            <div>
              <span style="color: #64748b; display: block; font-size: 0.7rem;">Capital Social:</span>
              <strong style="color: #34d399;">${escapeHtml(capitalFmt)}</strong>
            </div>
            <div>
              <span style="color: #64748b; display: block; font-size: 0.7rem;">Faturamento Estimado:</span>
              <strong style="color: #fbbf24;">${escapeHtml(c.faixa_receita_estimada || 'Sob Consulta')}</strong>
            </div>
          </div>

          <!-- QUADRO DE SÓCIOS (QSA) -->
          ${Array.isArray(c.socios) && c.socios.length > 0 ? `
            <div style="font-size: 0.78rem;">
              <span style="color: #94a3b8; font-weight: 600; font-size: 0.72rem; text-transform: uppercase;">Sócios & Administradores:</span>
              <div style="display: flex; flex-wrap: wrap; gap: 0.4rem; margin-top: 0.3rem;">
                ${c.socios.map(s => `
                  <span style="background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 4px; color: #e2e8f0; font-size: 0.74rem;">
                    <i class="ri-user-line" style="color: #38bdf8;"></i> ${escapeHtml(s.nome)} <small style="color: #94a3b8;">(${escapeHtml(s.qualificacao || 'Sócio')})</small>
                  </span>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <!-- ALERTA FANTASMA SE SUSPEITO -->
          ${c.is_ghost_suspect ? `
            <div style="background: rgba(245, 158, 11, 0.12); border: 1px solid rgba(245, 158, 11, 0.35); border-radius: 6px; padding: 0.5rem 0.75rem; font-size: 0.75rem; color: #fbbf24; display: flex; align-items: flex-start; gap: 0.5rem;">
              <i class="ri-alert-fill" style="font-size: 1.1rem; margin-top: 1px;"></i>
              <div>
                <strong>Atenção ao Endereço:</strong> ${escapeHtml(c.ghost_reason || 'Múltiplos CNPJs registrados no mesmo endereço.')}
              </div>
            </div>
          ` : ''}

          <!-- FOOTER DO CARD COM LOCALIZAÇÃO E BOTÃO DE AÇÃO -->
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; margin-top: 0.25rem; padding-top: 0.6rem; border-top: 1px solid rgba(255, 255, 255, 0.05); flex-wrap: wrap;">
            <div style="font-size: 0.75rem; color: #94a3b8; display: flex; align-items: center; gap: 4px;">
              <i class="ri-map-pin-line" style="color: #38bdf8;"></i>
              <span>${escapeHtml(c.endereco_completo || `${c.logradouro || ''}, ${c.numero || ''} - ${c.bairro || ''}`)}</span>
            </div>

            <div style="display: flex; gap: 0.5rem;">
              ${c.telefone ? `
                <a href="tel:${escapeHtml(c.telefone.replace(/\s/g, ''))}" class="btn btn-secondary" style="font-size: 0.72rem; padding: 0.35rem 0.65rem; text-decoration: none;">
                  <i class="ri-phone-fill"></i> Ligar
                </a>
              ` : ''}
              <button class="btn btn-primary locate-cnpj-btn" data-cnpj="${escapeHtml(cnpjClean)}" data-matched-id="${escapeHtml(c.matched_lead_id || '')}" style="font-size: 0.72rem; padding: 0.35rem 0.75rem;">
                <i class="ri-map-pin-2-fill"></i> Ver no Mapa
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    // Adicionar eventos aos botões "Ver no Mapa"
    cardsContainer.querySelectorAll('.locate-cnpj-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const cnpjVal = btn.dataset.cnpj;
        const matchedId = btn.dataset.matchedId;
        closeModal();

        // Limpar filtros para garantir visualização
        AppState.commercialSegmentFilter = 'all';
        document.querySelectorAll('#commercialSegmentChips .commercial-chip').forEach(c => c.classList.remove('active'));
        const chipAll = document.querySelector('#commercialSegmentChips .commercial-chip[data-segment="all"]');
        if (chipAll) chipAll.classList.add('active');
        const heroHighTicket = document.getElementById('quickHighTicketBtn');
        if (heroHighTicket) heroHighTicket.classList.remove('active');
        const heroCnpj = document.getElementById('quickCnpjBtn');
        if (heroCnpj) heroCnpj.classList.remove('active');

        updateUI();

        // Buscar local por matchedId ou id 'cnpj_' + cnpjVal ou cnpj formatado
        let targetPlace = null;
        if (matchedId) {
          targetPlace = AppState.places.find(p => p.id === matchedId);
        }
        if (!targetPlace && cnpjVal) {
          targetPlace = AppState.places.find(p => p.id === 'cnpj_' + cnpjVal || (p.cnpj && p.cnpj.replace(/\D/g, '') === cnpjVal));
        }

        if (targetPlace) {
          selectPlace(targetPlace.id, true);
          showToast(`📍 Exibindo no mapa: ${targetPlace.name}`);
        } else {
          showToast('Empresa localizada na base geral.');
        }
      });
    });
  }
}
