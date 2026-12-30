/**
 * CityMap Hub v2 — interface moderna sobre a mesma base de dados do app clássico.
 *
 * Página principal: index.html. Versão clássica: classico.html (app.js).
 *
 * Compatibilidade com a versão clássica:
 *  - Usa a mesma chave de localStorage para os locais (citymap_places_data_v3) e para as rotas salvas
 *    (citymap_saved_routes_v1), então o que é editado aqui aparece lá e vice-versa.
 *  - Os dados novos da v2 (histórico, motivo de perda, faturamento estimado) ficam numa chave separada
 *    (citymap_v2_extras), porque o app clássico regrava os locais e descartaria campos que não conhece.
 *  - Usa o mesmo CloudSync (supabase-client.js) para login, carteira por permissão e tempo real.
 */
(() => {
'use strict';

/* =========================================================
   CONSTANTES
   ========================================================= */
const STORAGE_KEY = 'citymap_places_data_v3';
const EXTRAS_KEY = 'citymap_v2_extras';
const ROUTES_KEY = 'citymap_saved_routes_v1';
const PREFS_KEY = 'citymap_v2_prefs';
const COORDS_KEY = 'map_last_user_coords';
const CITY_CENTER = [-20.5386, -47.4009];
/* Cidades atendidas (iguais a scripts/cidades.py): centro e área [sul, oeste, norte, leste] */
const CITIES = {
  franca: { n: 'Franca', c: [-20.5386, -47.4009], b: [-20.65, -47.50, -20.42, -47.30], r: 'FRANCA' },
  sao_joaquim_da_barra: { n: 'São Joaquim da Barra', c: [-20.5815, -47.8608], b: [-20.63, -47.91, -20.53, -47.81], r: 'SAO JOAQUIM DA BARRA' },
  orlandia: { n: 'Orlândia', c: [-20.7203, -47.8867], b: [-20.77, -47.94, -20.67, -47.83], r: 'ORLANDIA' },
};
const cityFromCoords = (lat, lng) => Object.keys(CITIES).find(k => { const [s, w, n, e] = CITIES[k].b; return lat >= s && lat <= n && lng >= w && lng <= e; }) || null;
const cityFromReceita = m => (m && Object.keys(CITIES).find(k => CITIES[k].r === String(m).toUpperCase())) || 'franca';
const DAY = 864e5;

const SEGMENTS = {
  odonto_estetica: ['Odonto & Estética', 'ri-heart-pulse-line'],
  otica_joia: ['Óticas & Joias', 'ri-glasses-line'],
  moda_calcados: ['Moda & Calçados', 'ri-t-shirt-line'],
  auto_center: ['Auto Center', 'ri-car-line'],
  moto_eletrica: ['Motos & Bikes', 'ri-e-bike-2-line'],
  celulares_tech: ['Celulares & Tech', 'ri-smartphone-line'],
  moveis_construcao: ['Móveis & Casa', 'ri-sofa-line'],
  acougue_carnes: ['Açougues', 'ri-knife-line'],
  hortifruti_sacolao: ['Hortifruti', 'ri-apple-line'],
  pet_vet: ['Pet & Vet', 'ri-bear-smile-line'],
  beleza_estetica: ['Salões & Barber', 'ri-scissors-line'],
  farmacia_saude: ['Farmácias', 'ri-capsule-line'],
  lava_jato: ['Lava-jato', 'ri-car-washing-line'],
  adega: ['Adegas', 'ri-goblet-line'],
  bar: ['Bares', 'ri-beer-line'],
  restaurante: ['Restaurantes', 'ri-restaurant-line'],
  padaria: ['Padarias & Cafés', 'ri-cake-3-line'],
  mercado_bairro: ['Mercados', 'ri-shopping-cart-line'],
  outro: ['Outros', 'ri-store-2-line']
};
const HIGH_TICKET = ['odonto_estetica', 'otica_joia', 'moda_calcados', 'auto_center', 'moto_eletrica', 'celulares_tech', 'moveis_construcao'];
const SEG_CATEGORY = { restaurante: 'alimentacao', bar: 'alimentacao', padaria: 'alimentacao', adega: 'alimentacao', acougue_carnes: 'alimentacao', hortifruti_sacolao: 'alimentacao', mercado_bairro: 'alimentacao', odonto_estetica: 'saude', farmacia_saude: 'saude', pet_vet: 'saude', beleza_estetica: 'servicos', auto_center: 'servicos', lava_jato: 'servicos' };
const MACHINES = ['Stone', 'Cielo', 'Rede', 'PagBank', 'Getnet', 'SafraPay', 'InfinitePay', 'Mercado Pago', 'Ton', 'C6 Bank', 'Outra'];
const EXPENSIVE_MACHINES = ['Cielo', 'Rede', 'Getnet', 'SafraPay'];
const STAGES = {
  lead: { n: 'A visitar', i: 'ri-map-pin-time-line', c: '--lead' },
  negotiating: { n: 'Negociação', i: 'ri-hand-coin-line', c: '--neg' },
  closed: { n: 'Cliente', i: 'ri-checkbox-circle-line', c: '--won' },
  rejected: { n: 'Perdido', i: 'ri-close-circle-line', c: '--lost' }
};
const LOST_REASONS = ['Taxa', 'Fidelidade com banco', 'Trocou recentemente', 'Dono ausente / sem decisor', 'Pouco uso de cartão', 'Contrato / multa', 'Outro'];
const TPV_OPTIONS = [[0, 'Não sei'], [10, 'até R$ 10 mil'], [30, 'R$ 10–30 mil'], [60, 'R$ 30–60 mil'], [120, 'R$ 60–120 mil'], [250, 'acima de R$ 120 mil']];
// Faixas do capital social declarado na abertura da empresa (Receita Federal)
const CAPITAL_RANGES = [
  ['c0', 'Até R$ 5 mil', 0.01, 5000], ['c1', 'R$ 5–20 mil', 5000.01, 20000], ['c2', 'R$ 20–50 mil', 20000.01, 50000],
  ['c3', 'R$ 50–100 mil', 50000.01, 100000], ['c4', 'R$ 100–500 mil', 100000.01, 500000],
  ['c5', 'R$ 500 mil–1 mi', 500000.01, 1000000], ['c6', 'Acima de R$ 1 mi', 1000000.01, Infinity]
];
const capBand = p => { const c = p.capitalSocial || 0; const r = CAPITAL_RANGES.find(x => c >= x[2] && c <= x[3]); return r ? r[0] : 'cx'; };
const CAP_NAME = Object.fromEntries([...CAPITAL_RANGES.map(r => [r[0], r[1]]), ['cx', 'Não informado']]);
const POT = { alto: ['Alto', '#16a34a'], medio: ['Médio', '#d97706'], baixo: ['Baixo', '#94a3b8'] };
const PORTES = [['MEI', 'MEI'], ['ME', 'ME'], ['EPP', 'EPP'], ['Demais', 'Médio/grande']];
const AGES = [['a0', 'Menos de 1 ano', 0, 1], ['a1', '1 a 3 anos', 1, 3], ['a2', '3 a 10 anos', 3, 10], ['a3', 'Mais de 10 anos', 10, 999]];
// CNAE -> uso de maquininha. Alto: venda presencial ao consumidor final, paga na hora, ticket frequente.
// Médio: serviço/obra paga depois, por contrato, boleto ou financiamento. Baixo: o resto.
const CNAE_POT_ALTO = ['5611', '4721', '4722', '4723', '4724', '4712', '9602', '4771', '4772', '4774', '4781', '4782', '4783', '4789',
  '4752', '4763', '4761', '4530', '4541', '9601', '4754', '4741', '4742', '4743', '4744', '4759', '4520005'];
const CNAE_POT_MEDIO = ['4520', '8630', '8650', '9313', '8599', '5510', '7500', '4751', '4511', '3101', '2512', '2391'];
const SEG_POT = { restaurante: 'alto', bar: 'alto', padaria: 'alto', adega: 'alto', acougue_carnes: 'alto', hortifruti_sacolao: 'alto',
  mercado_bairro: 'alto', beleza_estetica: 'alto', farmacia_saude: 'alto', otica_joia: 'alto', moda_calcados: 'alto', pet_vet: 'alto',
  celulares_tech: 'alto', lava_jato: 'alto', moveis_construcao: 'alto', moto_eletrica: 'alto', odonto_estetica: 'medio', auto_center: 'medio' };
const PORTE_KEY = v => { const t = norm(v); return /mei/.test(t) ? 'MEI' : /epp|pequeno/.test(t) ? 'EPP' : /^me$|micro/.test(t) ? 'ME' : t ? 'Demais' : ''; };
/* Subtipos dentro de cada segmento: o nome da empresa decide primeiro, depois a categoria do Google / CNAE */
const SUBTYPES = {
  odonto_estetica: [['odonto', 'Dentistas e odonto', /odont|dent[ai]|ortodon|implante|sorriso/], ['fisio', 'Fisioterapia e pilates', /fisio|physical therap|pilates|acupunt|quiropr|rpg\b/],
    ['estetica', 'Estética e depilação', /estetic|depila|laser|tatuag|corporal|beleza|beauty|harmoniza|botox|spa\b|micropig/], ['medico', 'Consultórios médicos', /medic|consulta|dermatolog|clinica|saude|nutri|psicolog/]],
  beleza_estetica: [['barbearia', 'Barbearias', /barb/], ['unhas', 'Manicure e unhas', /manicure|nail|unha|esmalt/], ['sobrancelha', 'Sobrancelhas, cílios e maquiagem', /sobrancelh|eyebrow|cilio|lash|maquiag|make/],
    ['cosmeticos', 'Lojas de cosméticos e perfumes', /cosmetic|perfum|higiene|beauty supply|boticario/], ['estetica', 'Estética', /estetic|depila/], ['salao', 'Salões e cabeleireiros', /cabele|salao|hair|beauty salon|studio|hairdress/]],
  moda_calcados: [['malas', 'Bolsas, malas e viagem', /viagem|mala\b|malas|bolsa/], ['calcados', 'Calçados', /calcad|sapat|tenis|shoe|bota\b|chinel/], ['infantil', 'Moda infantil', /infantil|kids|baby|bebe|crianc|kid\b/],
    ['intima', 'Lingerie e moda íntima', /lingerie|intima|underwear|pijama/], ['esporte', 'Fitness, esporte e praia', /fitness|esportiv|sport|praia|surf|academia/], ['feminina', 'Moda feminina', /feminin|mulher|lady|ladies|woman|women/],
    ['masculina', 'Moda masculina', /masculin|homem|men\b|mens\b/], ['roupas', 'Roupas e boutiques', /vestuario|roupa|boutique|butique|moda|confec|modas|store|loja/]],
  auto_center: [['moto', 'Motos e peças de moto', /\bmoto/], ['pneus', 'Pneus, rodas e alinhamento', /pneu|roda|alinhament|balanceament|tire/], ['funilaria', 'Funilaria e pintura', /funilar|lanternag|pintura|martelinho|bodywork|dent removal|body shop|painting/],
    ['eletrica', 'Auto elétrica', /eletric|autoeletr|bateria|som automotivo/], ['pecas', 'Autopeças e acessórios', /peca|autopec|acessori|parts/], ['veiculos', 'Venda de veículos', /usados|automoveis|carros|concession|revend|veiculos seminovos|multimarcas/],
    ['mecanica', 'Oficinas mecânicas', /mecanic|oficina|motor|retifica|repair|manutenc|auto center|autocenter/]],
  moto_eletrica: [['confirmada', 'Elétrica pelo nome'], ['provavel', 'Provável elétrica, conferir'],
    ['moto', 'Lojas de motos'], ['bike', 'Lojas de bicicletas'], ['secundario', 'Moto como 2ª atividade']], // o nível vem de data/motos-eletricas.js
  celulares_tech: [['assistencia', 'Assistência técnica', /reparo|assist|conserto|repair|manutenc|tecnic/], ['celulares', 'Celulares e acessórios', /celular|telefon|smartphone|cell|phone|iphone|capinha/],
    ['informatica', 'Informática e games', /informat|computer|computador|notebook|game|videogame|eletron/]],
  moveis_construcao: [['marmore', 'Marmorarias', /marmor|granit|pedra/], ['vidros', 'Vidraçarias e serralherias', /vidr|esquadri|serral|alumin/], ['tintas', 'Tintas', /tinta|pintura/],
    ['eletrico', 'Material elétrico e iluminação', /eletric|ilumina/], ['planejados', 'Móveis planejados e marcenaria', /planejad|marcen|movele|carpint|fabricacao de movei|fabricante de movei/],
    ['colchoes', 'Colchões', /colch/], ['moveis', 'Lojas de móveis e decoração', /movei|decora|cortina|persian|tapete/], ['construcao', 'Material de construção e ferragens', /constru|ferrag|ferrament|piso|gesso|madeir|hidraul|deposito/]],
  otica_joia: [['otica', 'Óticas', /otic|optic|oculos/], ['relogios', 'Relojoarias', /relog|relojo|watch/], ['joias', 'Joalherias e semijoias', /joia|joalh|ourive|bijou|prata|ouro|jewel/]],
  restaurante: [['pizzaria', 'Pizzarias', /pizz/], ['japonesa', 'Comida japonesa', /japon|sushi|temaki|oriental/], ['sorvete', 'Sorvetes e açaí', /sorvet|gelato|acai|sundae|picole/],
    ['churrasco', 'Churrascarias e carnes', /churrasc|espet|carne|grill|steak/], ['lanchonete', 'Lanchonetes e hamburguerias', /lanch|sanduich|hamburg|burger|pastel|salgad|sucos|cha\b|dog/],
    ['restaurante', 'Restaurantes e self-service', /restaurante|self|marmit|comida|cozinha|refeic/]],
  farmacia_saude: [['manipulacao', 'Manipulação e homeopatia', /manipul|homeopat/], ['drogaria', 'Farmácias e drogarias', /farmac|drog|pharm|drug/]],
  pet_vet: [['vet', 'Clínicas veterinárias', /veterin|animal hospital|\bvet\b|vet\b/], ['banho', 'Banho e tosa / hotel', /banho|tosa|groom|hotel|boarding|creche/], ['petshop', 'Pet shops e rações', /pet|racao|animais|aquar|reptil/]],
  padaria: [['cafeteria', 'Cafeterias', /cafe|coffee|espresso/], ['padaria', 'Padarias', /padar|panific|pao\b|paes|bakery/], ['doces', 'Doces e confeitarias', /doce|bala|bombom|confeit|bolo|chocolat|pastry/]],
  mercado_bairro: [['supermercado', 'Supermercados', /supermerc|supermarket|atacad/], ['mercearia', 'Mercearias e minimercados', /mercearia|armaz|emporio|minimerc|conveni|mercadinho/], ['mercado', 'Mercados', /mercado|grocery|market/]],
  bar: [['cerveja', 'Choperias e cervejarias', /chope|chopp|cervej|beer|pub\b|gastropub/], ['petisco', 'Botecos, petiscos e espetinhos', /petisc|espet|grill|boteco|porcao/], ['bar', 'Bares', /bar/]],
  adega: [['distribuidora', 'Distribuidoras e depósitos', /distribui|atacad|deposito|fornecedor|gelo|agua/], ['adega', 'Adegas e vinhos', /adega|vinho|wine|tabacaria/], ['bebidas', 'Lojas de bebidas', /bebida/]],
  acougue_carnes: [['gourmet', 'Açougues gourmet', /gourmet|premium|boutique|steak|beef/], ['acougue', 'Açougues', /acougue|carne|butcher|frigor/]],
  lava_jato: [['estetica', 'Estética automotiva e película', /polim|estetica|pelicul|vitrific|higieniz|detail/], ['lavagem', 'Lava-rápido', /lav|wash|limpeza/]],
  outro: [['academia', 'Academias e pilates', /academ|fitness|condicionamento|crossfit|pilates|gym/], ['papelaria', 'Papelarias e gráficas', /papel|stationery|grafic|livrar/],
    ['festas', 'Brinquedos e festas', /brinqued|toy|festa|party|balao|balloon/], ['esportes', 'Artigos esportivos', /esportiv|sport/], ['flores', 'Flores e paisagismo', /flor|plant|florist|paisag|landscap|jardin/],
    ['lavanderia', 'Lavanderias', /lavander|laundry/], ['autoescola', 'Autoescolas', /condutor|autoescola|auto escola/], ['hotel', 'Hotéis e pousadas', /hotel|pousada/],
    ['suplementos', 'Suplementos e naturais', /suplement|vitamin|natura|health food/], ['saude', 'Psicólogos, nutricionistas e fisio', /psicolog|nutric|fisio/],
    ['eletronicos', 'Eletrônicos', /eletron|electron/], ['presentes', 'Presentes e utilidades', /present|gift|utilidade|domestic|bazar/]]
};
// Quem só vende moto como atividade secundária continua no próprio segmento, mas também entra no filtro de motos
const inSeg = (p, sg) => p.commercialSegment === sg || (sg === 'moto_eletrica' && p.eletrico === 'secundario' && !S.extras[p.id]?.segManual);
function subOf(p, seg = p.commercialSegment) {
  if (seg === 'moto_eletrica') return !p.eletrico || p.eletrico === 'sim' ? 'confirmada' : p.eletrico;
  if (p._subSeg === seg && p._sub) return p._sub;
  const list = SUBTYPES[seg] || [], nome = norm(p.name), cat = norm([p.subCategory, p.cnae, p.category].join(' '))
    .replace(/cabeleireiros, manicure e pedicure/g, 'cabeleireiros').replace(/lavagem, lubrificacao e polimento/g, 'lavagem');
  const hit = list.find(([, , re]) => re.test(nome)) || list.find(([, , re]) => re.test(cat));
  p._subSeg = seg; p._sub = hit ? hit[0] : 'outros';
  return p._sub;
}
const subName = (seg, k) => (SUBTYPES[seg] || []).find(x => x[0] === k)?.[1] || 'Outros';
/* Data de abertura: atalhos em dias ou uma data escolhida */
/* Mês de abertura: grade de meses por ano, cada mês liga/desliga */
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const ymOf = p => p.dataAbertura ? String(p.dataAbertura).slice(0, 7) : '';
const ymName = ym => MES[+ym.slice(5, 7) - 1] + '/' + ym.slice(2, 4);
function lastMonths(n) {
  const d = new Date(), out = [];
  for (let i = 0; i < n; i++) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push(x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0')); }
  return out;
}
function monthsLabel() {
  const m = [...S.months].sort();
  if (!m.length) return '';
  const idx = ym => +ym.slice(0, 4) * 12 + +ym.slice(5, 7);
  const seguidos = m.every((x, i) => !i || idx(x) - idx(m[i - 1]) === 1);
  if (m.length === 1) return ymName(m[0]);
  return seguidos ? `${ymName(m[0])} a ${ymName(m[m.length - 1])}` : `${m.length} meses`;
}
const fmtDate = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '';
function companyAge(p) { const d = p.dataAbertura ? Date.parse(p.dataAbertura) : NaN; return isFinite(d) ? (Date.now() - d) / (365.25 * DAY) : null; }
function machinePotential(p) {
  const cnae = String(p.cnae || '').replace(/\D/g, '').slice(0, 7);
  const why = [];
  let pts;
  if (cnae && p.commercialSegment !== 'moto_eletrica') {
    if (CNAE_POT_ALTO.some(c => cnae.startsWith(c)) && !(cnae.startsWith('4520') && cnae !== '4520005')) { pts = 70; why.push('vende direto ao consumidor e recebe na hora'); }
    else if (CNAE_POT_MEDIO.some(c => cnae.startsWith(c))) { pts = 52; why.push('serviço ou venda paga por orçamento, contrato ou boleto'); }
    else { pts = 34; why.push('atividade com pouca venda no balcão'); }
  } else {
    const lv = SEG_POT[p.commercialSegment];
    pts = lv === 'alto' ? 70 : lv === 'medio' ? 52 : 40;
    why.push(lv ? `segmento ${segName(p)}` : 'segmento sem classificação');
    if (p._reviews >= 50) { pts += 5; why.push('muito movimento no Google'); }
  }
  const porte = PORTE_KEY(p.porte);
  if (porte === 'MEI') { pts -= 8; why.push('MEI: fatura até R$ 81 mil/ano'); }
  else if (porte === 'ME' || porte === 'EPP') { pts += 6; why.push(`porte ${porte}`); }
  else if (porte === 'Demais') pts += 2;
  if (p.capitalSocial >= 100000) { pts += 6; why.push('capital acima de R$ 100 mil'); }
  else if (p.capitalSocial >= 30000) pts += 3;
  const age = companyAge(p);
  if (age != null && age < 1) { pts += 10; why.push('empresa aberta há menos de 1 ano: ainda escolhendo maquininha'); }
  if (waNumber(p)) pts += 4;
  if (p.isGhostSuspect) { pts -= 25; why.push('endereço com muitas empresas (contador ou escritório virtual)'); }
  const lvl = pts >= 68 ? 'alto' : pts >= 50 ? 'medio' : 'baixo';
  return { lvl, pts, why };
}
const APPROX_GEOCODE = ['cep_neighbor', 'neighborhood_centroid', 'city_center_fallback', 'cep_block_match', 'street_point_match', 'photon_street', 'osm_street_1ref', 'osm_street_cep', 'osm_street_middle'];
const APPROX_LABEL = { cep_neighbor: 'pelos CEPs vizinhos; a rua ainda não está no mapa', city_center_fallback: 'endereço não encontrado; não aparece no mapa', neighborhood_centroid: 'centro do bairro', cep_block_match: 'pelo CEP', street_point_match: 'pela rua', photon_street: 'pela rua', osm_street_1ref: 'pela numeração da rua', osm_street_cep: 'pela rua e CEP', osm_street_middle: 'meio da rua' };
const CHAIN_RE = /savegnago|tonin|atacad[aã]o|carrefour|p[aã]o de a[cç][uú]car|assai|assaí|tenda|ti[aã]ozinho|big compra|serv[\s-]?bem|irm[aã]os patroc[ií]nio|sebasti[aã]o lopes|supermercado lider|mcdonald|burger king|subway|habib|chilli beans|cacau show|c&a|renner|riachuelo|ortobom|drogasil|droga raia|pague menos/i;

/* =========================================================
   ESTADO
   ========================================================= */
const prefs = readJSON(PREFS_KEY, {});
// Filtros guardados no aparelho. A busca e o "Só a rota" não ficam: valem só para aquele momento.
const FILTER_SETS = ['seg', 'sub', 'months', 'mac', 'src', 'cap', 'pot', 'porte', 'age'];
const FILTER_FLAGS = ['hideChains', 'hideGhost', 'onlyWa', 'onlyHigh', 'onlyExact'];
const savedF = prefs.filters || {};
const savedSet = (k, ok = () => true) => new Set((Array.isArray(savedF[k]) ? savedF[k] : []).filter(v => typeof v === 'string' && ok(v)));
const savedFlag = (k, def) => typeof savedF[k] === 'boolean' ? savedF[k] : def;
const S = {
  places: [],
  byId: new Map(),
  defaultsIds: new Set(),
  touched: new Set(),
  extras: readJSON(EXTRAS_KEY, {}),
  cloudEvents: new Map(),
  stage: prefs.stage || 'lead',
  q: '',
  sort: prefs.sort || 'score',
  radius: prefs.radius ?? null,
  mapAll: !!prefs.mapAll, // false = o mapa mostra só os melhores; a lista sempre mostra tudo
  city: new Set((prefs.city || []).filter(k => CITIES[k])), 
  seg: savedSet('seg', k => SEGMENTS[k]), sub: savedSet('sub', k => SUBTYPES[k.split(':')[0]]), months: savedSet('months', k => /^\d{4}-\d{2}$/.test(k)),
  monthYear: Number([...savedSet('months')].sort().pop()?.slice(0, 4)) || new Date().getFullYear(),
  mac: savedSet('mac'), src: savedSet('src', k => ['google', 'cnpj', 'both'].includes(k)), cap: savedSet('cap', k => CAP_NAME[k]), pot: savedSet('pot', k => POT[k]),
  porte: savedSet('porte', k => PORTES.some(x => x[0] === k)), age: savedSet('age', k => AGES.some(x => x[0] === k)),
  hideChains: savedFlag('hideChains', true), hideGhost: savedFlag('hideGhost', false), onlyWa: savedFlag('onlyWa', false), onlyHigh: savedFlag('onlyHigh', false), onlyRoute: false, onlyExact: savedFlag('onlyExact', false),
  sel: null,
  route: [],
  routeName: '',
  routeGeom: null,
  me: readJSON(COORDS_KEY, null) || CITY_CENTER,
  meReal: false,
  listLimit: 80,
  goal: prefs.goal || 12,
  user: null,
  role: null,
  ready: false
};

/* =========================================================
   UTILITÁRIOS
   ========================================================= */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
function readJSON(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { console.warn('localStorage cheio?', e); toast('Sem espaço no armazenamento do navegador. Exporte um backup.', 'ri-error-warning-line'); return false; } }
function savePrefs() {
  const filters = {};
  FILTER_SETS.forEach(k => { filters[k] = [...S[k]]; });
  FILTER_FLAGS.forEach(k => { filters[k] = S[k]; });
  writeJSON(PREFS_KEY, { stage: S.stage, sort: S.sort, radius: S.radius, mapAll: S.mapAll, goal: S.goal, city: [...S.city], filters });
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function km(a, b) {
  const R = 6371, dLa = (b[0] - a[0]) * Math.PI / 180, dLo = (b[1] - a[1]) * Math.PI / 180;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const fmtD = k => k < 1 ? Math.round(k * 1000) + ' m' : k.toFixed(1).replace('.', ',') + ' km';
const money = v => !v ? '—' : v >= 1e6 ? 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi' : v >= 1000 ? 'R$ ' + Math.round(v / 1000).toLocaleString('pt-BR') + ' mil' : 'R$ ' + v.toLocaleString('pt-BR');
const pad = n => String(n).padStart(2, '0');
const isoLocal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => isoLocal(new Date());
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return isoLocal(d); };
const dayDiff = s => { const [y, m, d] = s.split('-').map(Number); const t = new Date(); return Math.round((new Date(y, m - 1, d) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / DAY); };
const rel = t => { if (!t) return 'nunca'; const d = Math.floor((Date.now() - t) / DAY); return d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`; };
const fmtDateTime = t => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const scoreColor = v => v >= 70 ? 'var(--won)' : v >= 45 ? 'var(--neg)' : 'var(--ink-3)';
const pos = p => [p.lat, p.lng];
const segName = p => (SEGMENTS[p.commercialSegment] || SEGMENTS.outro)[0];
const segIcon = p => (SEGMENTS[p.commercialSegment] || SEGMENTS.outro)[1];
function toast(msg, icon = 'ri-checkbox-circle-fill') {
  const t = $('#toast'); t.querySelector('i').className = icon; t.querySelector('span').textContent = msg;
  t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 2600);
}
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function waNumber(p) {
  let d = String(p.whatsapp || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d;
}
function linksFrom(p) {
  const txt = (p.description || '') + ' ' + (p.crmNotes || '');
  const out = [];
  const web = txt.match(/Website:\s*(https?:\/\/\S+)/i); if (web) out.push(['ri-global-line', 'Site', web[1]]);
  const ig = txt.match(/Instagram:\s*(https?:\/\/\S+)/i); if (ig) out.push(['ri-instagram-line', 'Instagram', ig[1]]);
  return out.filter(l => /^https?:\/\//.test(l[2]));
}

/* =========================================================
   CLASSIFICAÇÃO (mesma regra do app clássico)
   ========================================================= */
function classify(p) {
  const t = ((p.subCategory || '') + ' ' + (p.name || '') + ' ' + (p.description || '')).toLowerCase();
  if (/automotiv|veicular|lava[\s-]?jato|lava[\s-]?r[aá]pido|est[eé]tica automotiva|polimento|detalhamento automotivo/.test(t)) return 'lava_jato';
  if (/odonto|dentist|implante|ortodont|clareamento|est[eé]tica|harmoniza[cç]|botox|laser|cirurgia pl[aá]stica|dermatolog/.test(t)) return 'odonto_estetica';
  if (/[oó]tica|[oó]culos|lente|relojoaria|joalheria|joia|semijoia|alian[cç]a/.test(t)) return 'otica_joia';
  if (/roupa|moda|boutique|confec[cç]|vestu[aá]rio|cal[cç]ado|sapato|tenis|lingerie/.test(t)) return 'moda_calcados';
  if (/oficina mec[aâ]nica|auto[\s-]?center|pneu|alinhamento|auto[\s-]?pe[cç]as|moto[\s-]?pe[cç]as|funilaria|manuten[cç][aã]o e repara[cç][aã]o de ve[ií]culos/.test(t)) return 'auto_center';
  if (/celular|smartphone|iphone|assist[eê]ncia t[eé]cnica|computador|inform[aá]tica/.test(t)) return 'celulares_tech';
  if (/m[oó]veis|planejado|colch[aã]o|material para constru[cç]|materiais de constru|tinta|ilumina[cç]/.test(t)) return 'moveis_construcao';
  if (/a[cç]ougue|casa de carnes|carnes|frigor[ií]fico/.test(t)) return 'acougue_carnes';
  if (/hortifruti|sacol[aã]o|varej[aã]o|frutas|verduras/.test(t)) return 'hortifruti_sacolao';
  if (/veterin[aá]ri|pet[\s-]?shop|casa de ra[cç]|banho e tosa|animais dom[eé]sticos/.test(t)) return 'pet_vet';
  if (/sal[aã]o de beleza|cabeleireir|barbearia|barber|manicure|sobrancelha/.test(t)) return 'beleza_estetica';
  if (/farm[aá]cia|drogaria|manipula[cç]|produtos farmac[eê]uticos/.test(t) && !p.isChain) return 'farmacia_saude';
  if (/adega|bebida|distribuidora de bebida|dep[oó]sito de bebida/.test(t)) return 'adega';
  if (/\bbar\b|boteco|pub|choperia|chopp|cervej|espet/.test(t)) return 'bar';
  if (/padaria|panific|confeitaria|bolo|caf[eé]|p[aã]o/.test(t)) return 'padaria';
  if (/supermercado|mini[\s-]?mercado|mercearia|emp[oó]rio|armaz[eé]m/.test(t)) return 'mercado_bairro';
  if (/restaurante|pizz|lanche|lanchonete|hamburg|churrasc|pastel|comida|marmita|gastronomia|sushi|japones|a[cç]a[ií]|sorvete|rotisseria/.test(t)) return 'restaurante';
  return 'outro';
}
function segmentFromCnae(code) {
  const c = String(code || '').replace(/\D/g, '');
  if (c.startsWith('9602501')) return 'beleza_estetica';
  if (c.startsWith('4520005')) return 'lava_jato';
  if (c.startsWith('4771')) return 'farmacia_saude';
  if (c.startsWith('4789004') || c.startsWith('7500')) return 'pet_vet';
  if (c.startsWith('4722')) return 'acougue_carnes';
  if (c.startsWith('4724')) return 'hortifruti_sacolao';
  if (c.startsWith('4723')) return 'adega';
  if (c.startsWith('4721')) return 'padaria';
  if (c.startsWith('4712')) return 'mercado_bairro';
  if (c.startsWith('5611204')) return 'bar';
  if (c.startsWith('4772')) return 'beleza_estetica';
  if (['4741', '4742', '4743', '4744', '4759', '3101', '2512', '2391'].some(x => c.startsWith(x))) return 'moveis_construcao';
  if (c.startsWith('454')) return 'auto_center';
  if (c.startsWith('863') || c.startsWith('8650') || c.startsWith('9602')) return 'odonto_estetica';
  if (c.startsWith('4774') || c.startsWith('4783')) return 'otica_joia';
  if (c.startsWith('4781') || c.startsWith('4782')) return 'moda_calcados';
  if (c.startsWith('4520') || c.startsWith('453')) return 'auto_center';
  if (c.startsWith('4751') || c.startsWith('4752')) return 'celulares_tech';
  if (c.startsWith('4754')) return 'moveis_construcao';
  if (c.startsWith('5611')) return 'restaurante';
  return null;
}

// Motos, scooters e bikes elétricas: não há CNAE próprio, então vale o nome ou a lista de data/motos-eletricas.js
// (scripts/motos_eletricas.py, com a mesma regra). Segmento trocado à mão neste aparelho é respeitado.
const ELETRICA_RE = /\b(motos?|motinhas?|motocicletas?|scooters?|bikes?|bicicletas?|triciclos?|mobilidade)\b.{0,12}\beletric|\beletric\w* (motos?|bikes?|scooters?)\b|\be[ -]?bikes?\b|\bevolt ?x\b|\bvoltz\b|autopropelid|\bscooters?\b/;
function markEletrica(p) {
  const pelonome = ELETRICA_RE.test(norm(p.name));
  if (S.extras[p.id]?.segManual || !(pelonome || (p.eletrico && p.eletrico !== 'secundario'))) return;
  p.commercialSegment = 'moto_eletrica';
  if (pelonome) p.isChain = false; // "Atacadão ... Motos Elétricas" não é a rede Atacadão
}
function enrich(p) {
  if (!p) return p;
  if (p.isFromGoogle === undefined) p.isFromGoogle = !String(p.id).startsWith('cnpj_');
  if (p.isFromCnpj === undefined) p.isFromCnpj = Boolean(String(p.id).startsWith('cnpj_') || p.cnpj);
  p.crmStage = p.crmStage || p.crmStatus || 'lead';
  if (!STAGES[p.crmStage]) p.crmStage = 'lead';
  p.isChain = p.isChain || CHAIN_RE.test(p.name || '');
  if (!p.commercialSegment || p.commercialSegment === 'novo_cnpj' || !SEGMENTS[p.commercialSegment]) p.commercialSegment = classify(p);
  markEletrica(p);
  p.isHighTicket = HIGH_TICKET.includes(p.commercialSegment);
  p.lat = Number(p.lat); p.lng = Number(p.lng);
  if (!p.city) p.city = cityFromCoords(p.lat, p.lng) || 'franca';
  const rv = String(p.description || '').match(/(\d[\d.]*)\s*avalia/);
  p._reviews = rv ? Number(rv[1].replace(/\./g, '')) : 0;
  indexSearch(p);
  return p;
}
function indexSearch(p) {
  p._q = norm([p.name, p.razaoSocial, p.address, p.neighborhood, p.subCategory, p.cnpj, p.cnae, segName(p),
    (p.socios || []).map(s => s.nome).join(' '), p.phone, p.cardMachine].join(' '));
}

/* =========================================================
   EXTRAS DA V2 (histórico local, motivo de perda, faturamento)
   ========================================================= */
const ex = id => (S.extras[id] ||= { history: [] });
const saveExtras = debounce(() => writeJSON(EXTRAS_KEY, S.extras), 300);
function lastContact(p) {
  const h = S.extras[p.id]?.history || [];
  const t = h.filter(e => e.type !== 'create').reduce((m, e) => Math.max(m, e.t), 0);
  const v = p.visitedAt ? Date.parse(p.visitedAt) : 0;
  return Math.max(t, v || 0) || null;
}

/* =========================================================
   POTENCIAL (0–100): vale a pena bater nessa porta hoje?
   ========================================================= */
function score(p) {
  let s = 30;
  if (p._pot) s += Math.round((p._pot.pts - 55) / 2);
  if (p.isHighTicket) s += 15;
  else if (['acougue_carnes', 'pet_vet', 'beleza_estetica', 'farmacia_saude', 'restaurante', 'padaria', 'mercado_bairro', 'adega', 'bar', 'lava_jato'].includes(p.commercialSegment)) s += 8;
  const tpv = S.extras[p.id]?.tpv || 0;
  if (tpv) s += Math.min(20, tpv / 10);
  else if (p.capitalSocial) s += p.capitalSocial >= 100000 ? 10 : p.capitalSocial >= 30000 ? 6 : 2;
  if (p._reviews) s += Math.min(10, Math.log10(p._reviews + 1) * 4);
  if (EXPENSIVE_MACHINES.includes(p.cardMachine)) s += 10;
  if (waNumber(p)) s += 4;
  if (p.crmStage === 'negotiating') s += 15;
  if (p.followUpDate && dayDiff(p.followUpDate) <= 0) s += 10;
  if (p.crmStage === 'closed') s -= 30;
  if (p.crmStage === 'rejected') s -= 15;
  if (p.isGhostSuspect) s -= 35;
  if (p.isChain) s -= 30;
  const lc = lastContact(p); if (lc && Date.now() - lc < 3 * DAY) s -= 10;
  return Math.max(1, Math.min(99, Math.round(s)));
}
function rescore(p) { p._pot = machinePotential(p); p._score = score(p); }

/* =========================================================
   CARREGAMENTO DOS DADOS
   ========================================================= */
async function loadDefaults() {
  let list = window.DEFAULT_PLACES_DATA || window.DEFAULT_PLACES;
  if (!Array.isArray(list) || !list.length) {
    try { const r = await fetch('data/default-places.json'); if (r.ok) list = await r.json(); } catch (e) { list = []; }
  }
  return Array.isArray(list) ? list : [];
}
function overlayLocal(map) {
  const saved = readJSON(STORAGE_KEY, []);
  if (!Array.isArray(saved)) return;
  saved.forEach(sp => {
    if (!sp || !sp.id) return;
    S.touched.add(sp.id);
    const base = map.get(sp.id);
    if (base) {
      map.set(sp.id, {
        ...base,
        visited: sp.visited ?? base.visited, visitedAt: sp.visitedAt || base.visitedAt,
        crmStage: sp.crmStage || base.crmStage, crmNotes: sp.crmNotes || base.crmNotes,
        cardMachine: sp.cardMachine || base.cardMachine,
        followUpDate: sp.followUpDate ?? base.followUpDate, followUpTime: sp.followUpTime ?? base.followUpTime,
        followUpNotes: sp.followUpNotes || base.followUpNotes,
        name: sp.name || base.name, phone: sp.phone ?? base.phone, whatsapp: sp.whatsapp ?? base.whatsapp,
        address: sp.address || base.address, lat: sp.lat ?? base.lat, lng: sp.lng ?? base.lng,
        commercialSegment: sp.commercialSegment || base.commercialSegment, description: sp.description ?? base.description
      });
    } else map.set(sp.id, sp);
  });
}
// Palavras que identificam a rua, tolerando abreviações ("R. Mal. Deodoro" x "RUA MARECHAL DEODORO")
const STREET_STOP = new Set(['rua', 'avenida', 'av', 'r', 'doutor', 'dr', 'praca', 'travessa', 'rodovia', 'alameda', 'professor', 'professora', 'prof', 'coronel', 'cel', 'padre', 'pe',
  'de', 'da', 'do', 'das', 'dos', 'e', 'y', 'jardim', 'vila', 'parque', 'marechal', 'mal', 'presidente', 'pres', 'general', 'major', 'capitao']);
function streetTokens(s) {
  return new Set(norm(s).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(t => t.length >= 3 && !STREET_STOP.has(t) && !/^\d+$/.test(t)));
}
function placeStreet(addr) {
  for (const pt of String(addr || '').split(' - ')) { const m = pt.match(/^\s*(.+?),\s*\d{1,5}\b/); if (m) return m[1]; }
  return '';
}
function sameStreet(a, b) {
  const ta = streetTokens(a), tb = streetTokens(b); if (!ta.size || !tb.size) return false;
  const [small, big] = ta.size <= tb.size ? [ta, tb] : [tb, ta];
  const common = [...small].filter(t => big.has(t)).length;
  return common > 0 && common === small.size && (small.size >= 2 || big.size <= 2);
}
const FAIXA_PORTE = { MEI: 'até R$ 81 mil/ano (MEI)', ME: 'até R$ 360 mil/ano (ME)', EPP: 'R$ 360 mil a R$ 4,8 milhões/ano (EPP)' };
function mergeCnpj() {
  const eletricas = new Map((window.MOTOS_ELETRICAS || []).map(c => [c.cnpj, c]));
  const list = (Array.isArray(window.DEFAULT_CNPJ_DATA) ? window.DEFAULT_CNPJ_DATA : []).map(c => {
    const e = eletricas.get(c.cnpj); if (!e) return c;
    eletricas.delete(c.cnpj); return { ...c, eletrico: e.eletrico, outras: e.outras, n_outras: e.n_outras, telefone2: e.telefone2, matched_lead_id: c.matched_lead_id || e.matched_lead_id };
  });
  list.push(...eletricas.values());
  const byName = new Map();
  S.places.forEach(p => { if (p.name) byName.set(norm(p.name).trim(), p); });
  list.forEach(c => {
    // CNPJ pode ter letras (formato alfanumérico da Receita desde jul/2026)
    const digits = String(c.cnpj || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
    const fmt = c.cnpj_formatted || digits.replace(/^(\w{2})(\w{3})(\w{3})(\w{4})(\w{2})$/, '$1.$2.$3/$4-$5');
    const ghostCount = c.ghost_count_at_address || 1;
    const ghostReason = c.ghost_reason || (c.is_ghost_suspect
      ? `⚠️ ALERTA: ${ghostCount} empresas registradas exatamente neste mesmo endereço (${c.logradouro || ''}, ${c.numero || ''} - ${c.bairro || ''}). Possível empresa fantasma, escritório virtual ou endereço fiscal.`
      : '');
    const dossier = {
      cnpj: fmt, razaoSocial: c.razao_social, capitalSocial: Number(c.capital_social) || 0, socios: c.socios || [],
      faixaReceitaEstimada: c.faixa_receita_estimada || FAIXA_PORTE[c.porte] || 'acima de R$ 4,8 milhões/ano ou não enquadrada',
      situacao: c.situacao || 'ATIVA', porte: c.porte,
      cnae: c.cnae_principal ? `${c.cnae_principal} - ${c.cnae_descricao || ''}` : '', dataAbertura: c.data_abertura,
      simples: c.simples_nacional, naturezaJuridica: c.natureza_juridica, email: c.email,
      isGhostSuspect: !!c.is_ghost_suspect, ghostReason, ghostCount
    };
    if (c.eletrico) Object.assign(dossier, { eletrico: c.eletrico, telefone2: c.telefone2, outrasAtividades: c.outras, nOutras: c.n_outras });
    // Só junta o CNPJ a um local existente se for na mesma rua: redes e filiais têm o mesmo nome em endereços diferentes.
    let match = (c.matched_lead_id && S.byId.get(c.matched_lead_id)) || byName.get(norm(c.nome_fantasia).trim()) || byName.get(norm(c.razao_social).trim());
    const confirmed = match && match.cnpj === fmt; // lead já registrado com este CNPJ (ex.: MEI no endereço do dono)
    if (match && !confirmed && !(c.logradouro && sameStreet(c.logradouro, placeStreet(match.address)))) match = null;
    if (match && !confirmed && match.cnpj) match = null;
    if (match) {
      Object.assign(match, dossier, { isFromCnpj: true });
      if (ELETRICA_RE.test(norm(match.name))) delete match.eletrico; // o nome na fachada já confirma
      enrich(match);
      return;
    }
    const id = 'cnpj_' + digits;
    if (S.byId.has(id)) { enrich(Object.assign(S.byId.get(id), dossier)); return; }
    const hasCoords = typeof c.lat === 'number' && typeof c.lng === 'number';
    const p = {
      id, isFromGoogle: false, isFromCnpj: true,
      // MEI: a razão social começa com o CNPJ ("68.634.398 GABRIELA ..."); mostra só o nome
      name: c.nome_fantasia || String(c.razao_social || '').replace(/^\d{2}\.\d{3}\.\d{3}\s+/, ''), subCategory: c.cnae_descricao || 'Receita Federal',
      address: c.endereco_completo || `${c.logradouro || ''}, ${c.numero || 'S/N'}${c.complemento ? ' ' + c.complemento : ''} - ${c.bairro || ''}, ${CITIES[cityFromReceita(c.municipio)].n} - SP`,
      city: cityFromReceita(c.municipio),
      neighborhood: c.bairro || '', lat: hasCoords ? c.lat : CITIES[cityFromReceita(c.municipio)].c[0], lng: hasCoords ? c.lng : CITIES[cityFromReceita(c.municipio)].c[1],
      geoApprox: !hasCoords || APPROX_GEOCODE.includes(c.geocode_method), geocodeMethod: c.geocode_method,
      noMap: !hasCoords || c.geocode_method === 'city_center_fallback',
      phone: c.telefone || '', whatsapp: (c.telefone || '').replace(/\D/g, ''),
      commercialSegment: segmentFromCnae(c.cnae_principal) || undefined,
      crmStage: 'lead', visited: false, tags: ['Receita Federal'], ...dossier
    };
    enrich(p);
    S.places.push(p); S.byId.set(id, p);
  });
}
function rebuildIndex() { S.byId = new Map(S.places.map(p => [p.id, p])); }

async function loadAll() {
  const defaults = await loadDefaults();
  const map = new Map();
  defaults.forEach(p => { if (p && p.id) { map.set(p.id, p); S.defaultsIds.add(p.id); } });
  overlayLocal(map);
  S.places = [...map.values()].map(enrich);
  rebuildIndex();
  mergeCnpj();
  S.places.forEach(rescore);
}

function persist(p) {
  if (p) S.touched.add(p.id);
  const out = S.places.filter(x => S.touched.has(x.id) || !S.defaultsIds.has(x.id) && !String(x.id).startsWith('cnpj_'));
  // Remove campos internos (_q, _score…) antes de salvar
  writeJSON(STORAGE_KEY, out.map(x => Object.fromEntries(Object.entries(x).filter(([k]) => !k.startsWith('_')))));
}

/* =========================================================
   NUVEM (Supabase via CloudSync)
   ========================================================= */
const Cloud = {
  get on() { return !!(window.CloudSync && CloudSync.isConfigured && CloudSync.currentUser); },
  setDot(state) { const d = $('#syncDot'); d.className = 'sync ' + (state || ''); },
  async init() {
    if (!window.CloudSync) return;
    CloudSync.init();
    CloudSync.onAuthChange((ev, user) => { if (ev === 'SIGNED_IN' || ev === 'INITIAL_SESSION') this.onUser(user); });
    CloudSync.onLeadUpdate(lead => this.onRemote(lead));
    if (CloudSync.currentUser) this.onUser(CloudSync.currentUser);
  },
  _handled: null,
  async onUser(user) {
    if (!user || this._handled === user.id) { renderUser(); return; }
    this._handled = user.id;
    S.user = user;
    renderUser();
    try {
      const ap = await CloudSync.checkUserApproval(user);
      S.role = ap.role;
      if (!ap.isApproved) {
        await CloudSync.logout();
        alert('Sua conta está aguardando aprovação ou teve o acesso revogado pelo administrador.');
        location.href = 'login.html';
        return;
      }
    } catch (e) { /* mantém */ }
    renderUser();
    await this.pull(false);
  },
  async pull(feedback = true) {
    if (!this.on) { if (feedback) toast('Entre na sua conta para sincronizar.', 'ri-information-line'); return; }
    this.setDot('busy');
    if (feedback) toast('Buscando sua carteira na nuvem…', 'ri-loader-4-line');
    try {
      const leads = await CloudSync.fetchAllLeads();
      if (leads !== null) {
        // A carteira do usuário é definida pela permissão na nuvem (mesma regra do app clássico)
        this.detectExtrasCols(leads);
        S.places = leads.map(enrich);
        const pending = S.places.filter(p => this.mergeExtras(p));
        rebuildIndex();
        mergeCnpj();
        S.places.forEach(rescore);
        persist();
        renderAll();
        if (feedback) toast(`Nuvem sincronizada: ${leads.length} leads na sua carteira.`, 'ri-cloud-line');
        // Valores preenchidos neste aparelho antes da migração: envia para a nuvem
        if (this.extrasCols && pending.length) pending.forEach(p => this.save(p));
      }
      this.setDot('on');
    } catch (e) {
      console.warn(e); this.setDot('');
      if (feedback) toast('Não foi possível sincronizar com a nuvem.', 'ri-error-warning-line');
    }
  },
  async push() {
    if (!this.on) return toast('Entre na sua conta para subir a base.', 'ri-information-line');
    if (!confirm(`Subir ${S.places.length} locais para a nuvem? Toda a equipe passa a ver os mesmos dados.`)) return;
    this.setDot('busy');
    try {
      await CloudSync.bulkUploadPlaces(S.places, (u, t) => toast(`Enviando ${u} de ${t}…`, 'ri-upload-cloud-2-line'));
      toast(`Base enviada: ${S.places.length} locais.`);
    } catch (e) { alert('Erro ao enviar para a nuvem: ' + (e.message || e)); }
    this.setDot(this.on ? 'on' : '');
  },
  // undefined = ainda não sabemos; true = colunas da migration_v2_campos_comerciais.sql existem; false = não existem
  extrasCols: undefined,
  detectExtrasCols(leads) {
    if (!leads || !leads.length) return;
    this.extrasCols = leads.some(l => l.lostReason !== undefined || l.cardMonthlyRevenueK !== undefined);
    if (!this.extrasCols) this.warnMigration();
    renderUser();
  },
  warnMigration() {
    if (this._warned) return; this._warned = true;
    console.warn('[CityMap v2] Colunas lost_reason / card_monthly_revenue_k não existem em public.leads. Rode migration_v2_campos_comerciais.sql no Supabase. Até lá, motivo da perda e faturamento ficam só neste aparelho.');
  },
  // Copia os campos da nuvem para os extras locais. Retorna true se o aparelho tem valor que a nuvem ainda não tem.
  mergeExtras(p) {
    const hasR = p.lostReason !== undefined, hasT = p.cardMonthlyRevenueK !== undefined;
    let localOnly = false;
    if (hasR || hasT) {
      const e = S.extras[p.id];
      if (hasR) { if (p.lostReason) ex(p.id).lostReason = p.lostReason; else if (e?.lostReason && p.crmStage === 'rejected') localOnly = true; }
      if (hasT) { if (p.cardMonthlyRevenueK != null) ex(p.id).tpv = p.cardMonthlyRevenueK; else if (e?.tpv) localOnly = true; }
      saveExtras();
    }
    delete p.lostReason; delete p.cardMonthlyRevenueK;
    return localOnly;
  },
  save(p) {
    if (!this.on) return;
    const run = async () => {
      if (this.extrasCols !== false && CloudSync.client) {
        const e = S.extras[p.id] || {};
        const row = {
          ...CloudSync.mapToDb(p),
          lost_reason: p.crmStage === 'rejected' ? (e.lostReason || null) : null,
          card_monthly_revenue_k: e.tpv || null,
          updated_by_email: CloudSync.currentUser.email,
          user_id: CloudSync.currentUser.id
        };
        const { error } = await CloudSync.client.from('leads').upsert(row, { onConflict: 'id' });
        if (!error) { if (!this.extrasCols) { this.extrasCols = true; renderUser(); } return; }
        if (/lost_reason|card_monthly_revenue_k/.test(error.message || '')) { this.extrasCols = false; this.warnMigration(); renderUser(); }
        else { console.warn('Falha ao sincronizar lead', error); return; }
      }
      // Sem as colunas novas: grava como o app clássico (os dois campos ficam só no aparelho)
      await CloudSync.updateLead(p);
    };
    run().catch(e => console.warn('Falha ao sincronizar lead', e));
  },
  async log(p, ev) {
    if (!this.on || !CloudSync.client) return false;
    try {
      const { error } = await CloudSync.client.from('lead_interactions').insert({
        lead_id: p.id, user_id: CloudSync.currentUser.id, user_email: CloudSync.currentUser.email, action_type: ev.type,
        previous_value: ev.prev ?? null, new_value: ev.next ?? null, details: [ev.txt, ev.body].filter(Boolean).join(' — ')
      });
      return !error;
    } catch (e) { return false; }
  },
  async history(id) {
    if (!this.on || !CloudSync.client) return null;
    try {
      const { data, error } = await CloudSync.client.from('lead_interactions').select('*').eq('lead_id', id).order('created_at', { ascending: false }).limit(100);
      return error ? null : data;
    } catch (e) { return null; }
  },
  onRemote(lead) {
    if (!lead || !lead.id) return;
    const cur = S.byId.get(lead.id);
    if (cur) {
      if (lead.lostReason !== undefined || lead.cardMonthlyRevenueK !== undefined) {
        const e = ex(lead.id);
        if (lead.lostReason !== undefined) { if (lead.lostReason) e.lostReason = lead.lostReason; else delete e.lostReason; }
        if (lead.cardMonthlyRevenueK !== undefined) { if (lead.cardMonthlyRevenueK != null) e.tpv = lead.cardMonthlyRevenueK; else delete e.tpv; }
        saveExtras();
      }
      delete lead.lostReason; delete lead.cardMonthlyRevenueK;
      Object.keys(lead).forEach(k => { if (lead[k] !== undefined && lead[k] !== null && lead[k] !== '') cur[k] = lead[k]; });
      ['followUpDate', 'followUpTime'].forEach(k => { if (lead[k] === null) cur[k] = null; });
      enrich(cur); rescore(cur);
    } else {
      Cloud.mergeExtras(lead);
      const p = enrich(lead); rescore(p); S.places.push(p); S.byId.set(p.id, p);
    }
    S.cloudEvents.delete(lead.id);
    renderAll();
    if (lead.updatedByEmail && S.user && lead.updatedByEmail !== S.user.email) toast(`${lead.name} atualizado por ${lead.updatedByEmail}`, 'ri-flashlight-line');
  }
};

/* =========================================================
   AÇÕES SOBRE UM LEAD
   ========================================================= */
function addEvent(p, ev) {
  const e = { t: Date.now(), by: S.user?.email || null, ...ev };
  ex(p.id).history.push(e);
  saveExtras();
  Cloud.log(p, e).then(ok => { if (ok) { e.cloud = true; saveExtras(); refreshHistory(p.id); } });
}
async function refreshHistory(id) {
  S.cloudEvents.delete(id);
  if (S.sel !== id || !Cloud.on) return;
  const rows = await Cloud.history(id);
  if (rows) { S.cloudEvents.set(id, rows); if (S.sel === id) renderAll(); }
}
function commit(p, { skipCloud = false } = {}) {
  enrich(p); rescore(p); persist(p);
  if (!skipCloud) Cloud.save(p);
  renderAll();
}
function setStage(p, stage) {
  if (!STAGES[stage] || p.crmStage === stage) return;
  const prev = p.crmStage;
  addEvent(p, { type: 'status_change', txt: `Etapa: ${STAGES[prev].n} → ${STAGES[stage].n}`, prev, next: stage });
  p.crmStage = stage;
  p.visited = stage !== 'lead';
  if (p.visited && !p.visitedAt) p.visitedAt = new Date().toISOString();
  if (stage !== 'rejected' && S.extras[p.id]) delete S.extras[p.id].lostReason;
  if (stage === 'closed' || stage === 'rejected') { p.followUpDate = null; p.followUpTime = null; }
  commit(p);
  toast(`${p.name} → ${STAGES[stage].n}`);
}
function setFollowUp(p, date, time) {
  p.followUpDate = date || null; p.followUpTime = date ? (time || '10:00') : null;
  addEvent(p, date ? { type: 'follow_up', txt: `Retorno agendado: ${fuLabel(p)}` } : { type: 'follow_up', txt: 'Retorno concluído' });
  commit(p);
}
function checkIn(p) {
  const d = S.meReal ? km(S.me, pos(p)) : null;
  addEvent(p, { type: 'visit', txt: 'Check-in de visita', body: d == null ? 'Sem GPS no momento do check-in' : `GPS a ${fmtD(d)} do local${d > 0.3 ? ' (longe do endereço cadastrado)' : ''}` });
  p.visited = true; p.visitedAt = new Date().toISOString();
  commit(p);
  toast('Visita registrada. Atualize a etapa e o próximo passo.');
}
function fuLabel(p) {
  if (!p.followUpDate) return null;
  const d = dayDiff(p.followUpDate), t = p.followUpTime ? ' ' + p.followUpTime.slice(0, 5) : '';
  if (d < 0) return `Atrasado ${-d}d`;
  if (d === 0) return 'Hoje' + t;
  if (d === 1) return 'Amanhã' + t;
  const [y, m, dd] = p.followUpDate.split('-').map(Number);
  return new Date(y, m - 1, dd).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' }) + t;
}

/* =========================================================
   FILTRAGEM
   ========================================================= */
function base(opts = {}) {
  const q = norm(S.q).trim();
  const terms = q ? q.split(/\s+/) : [];
  const ageMatch = p => { const a = companyAge(p); return a != null && [...S.age].some(id => { const r = AGES.find(x => x[0] === id); return r && a >= r[2] && a < r[3]; }); };
  const segs = [...S.seg], subSegs = new Set([...S.sub].map(k => k.split(':')[0]));
  const subOk = (p, sg) => !subSegs.has(sg) || S.sub.has(sg + ':' + subOf(p, sg));
  return S.places.filter(p => {
    if (!isFinite(p.lat) || !isFinite(p.lng)) return false;
    if (S.onlyRoute && S.route.length && !S.route.includes(p.id)) return false;
    if (S.hideChains && p.isChain) return false;
    if (S.hideGhost && p.isGhostSuspect) return false;
    if (S.onlyWa && !waNumber(p)) return false;
    if (S.onlyHigh && !p.isHighTicket) return false;
    if (S.city.size && !S.city.has(p.city)) return false;
    if (segs.length ? !segs.some(sg => inSeg(p, sg) && subOk(p, sg)) : !subOk(p, p.commercialSegment)) return false;
    if (S.months.size && !S.months.has(ymOf(p))) return false;
    if (S.mac.size && !S.mac.has(p.cardMachine || 'Não informado')) return false;
    if (S.src.size) {
      const k = p.isFromGoogle && p.isFromCnpj ? 'both' : p.isFromCnpj ? 'cnpj' : 'google';
      if (!S.src.has(k)) return false;
    }
    if (S.cap.size && !S.cap.has(capBand(p))) return false;
    if (S.pot.size && !S.pot.has(p._pot?.lvl)) return false;
    if (S.porte.size && !S.porte.has(PORTE_KEY(p.porte))) return false;
    if (S.age.size && !ageMatch(p)) return false;
    if (S.onlyExact && (p.geoApprox || p.noMap)) return false;
    if (!opts.ignoreRadius && S.radius && (p.noMap || km(S.me, pos(p)) > S.radius)) return false;
    if (terms.length && !terms.every(t => p._q.includes(t))) return false;
    return true;
  });
}
function byStage(arr, stage) {
  if (stage === 'fu') return arr.filter(p => p.followUpDate);
  if (stage === 'all') return arr;
  return arr.filter(p => p.crmStage === stage);
}
const SORTS = {
  score: (a, b) => b._score - a._score || (a._d - b._d) || 0,
  dist: (a, b) => (a._d - b._d) || 0,
  name: (a, b) => a.name.localeCompare(b.name, 'pt-BR'),
  capital: (a, b) => (b.capitalSocial || 0) - (a.capitalSocial || 0) || b._score - a._score,
  newest: (a, b) => String(b.dataAbertura || '').localeCompare(String(a.dataAbertura || '')),
  rating: (a, b) => (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0) || b._reviews - a._reviews,
  stale: (a, b) => (lastContact(a) || 0) - (lastContact(b) || 0) || b._score - a._score,
  fu: (a, b) => (a.followUpDate || '9999') .localeCompare(b.followUpDate || '9999') || (a.followUpTime || '').localeCompare(b.followUpTime || '')
};
function filtered() {
  const arr = byStage(base(), S.stage);
  arr.forEach(p => { p._d = p.noMap ? Infinity : km(S.me, pos(p)); });
  return arr.sort(SORTS[S.sort] || SORTS.score);
}

/* =========================================================
   LISTA
   ========================================================= */
function renderSeg(b) {
  const c = { lead: 0, negotiating: 0, fu: 0, closed: 0, rejected: 0, all: b.length };
  b.forEach(p => { c[p.crmStage]++; if (p.followUpDate) c.fu++; });
  const items = [['lead', 'Visitar'], ['negotiating', 'Negoc.'], ['fu', 'Retorno'], ['closed', 'Clientes'], ['rejected', 'Perdidos'], ['all', 'Todos']];
  $('#stageSeg').innerHTML = items.map(([k, n]) => `<button class="${S.stage === k ? 'on' : ''}" data-k="${k}" title="${n}: ${c[k]}">${n}<span class="n">${c[k] > 999 ? (c[k] / 1000).toFixed(1).replace('.', ',') + 'k' : c[k]}</span></button>`).join('');
}
function activeFilterChips() {
  const out = [];
  S.city.forEach(v => out.push(['city', v, CITIES[v]?.n || v]));
  S.seg.forEach(v => out.push(['seg', v, SEGMENTS[v]?.[0] || v]));
  S.sub.forEach(v => { const [sg, k] = v.split(':'); out.push(['sub', v, subName(sg, k)]); });
  if (S.months.size) out.push(['opened', 'all', 'Aberta em ' + monthsLabel()]);
  S.mac.forEach(v => out.push(['mac', v, v]));
  S.src.forEach(v => out.push(['src', v, { google: 'Só Google', cnpj: 'Só Receita', both: 'Google + Receita' }[v]]));
  S.cap.forEach(v => out.push(['cap', v, 'Capital ' + (CAP_NAME[v] || v)]));
  S.pot.forEach(v => out.push(['pot', v, 'Maquininha: ' + POT[v][0]]));
  S.porte.forEach(v => out.push(['porte', v, (PORTES.find(x => x[0] === v) || [v, v])[1]]));
  S.age.forEach(v => out.push(['age', v, (AGES.find(x => x[0] === v) || [v, v])[1]]));
  if (S.onlyExact) out.push(['flag', 'onlyExact', 'Local exato']);
  if (S.onlyWa) out.push(['flag', 'onlyWa', 'Com WhatsApp']);
  if (S.onlyHigh) out.push(['flag', 'onlyHigh', 'Alto valor']);
  if (S.hideGhost) out.push(['flag', 'hideGhost', 'Sem fantasmas']);
  if (!S.hideChains) out.push(['flag', 'hideChains', 'Com redes']);
  return out;
}
function renderChips() {
  const act = activeFilterChips();
  let html = `<button class="chip filter" id="openFilters"><i class="ri-equalizer-line"></i>Filtros${act.length ? ` · ${act.length}` : ''}</button>`;
  if (S.route.length) html += `<button class="chip ${S.onlyRoute ? 'on' : ''}" data-flag="onlyRoute"><i class="ri-route-line"></i>Só a rota</button>`;
  if (act.length) html += act.map(([t, v, n]) => `<button class="chip on" data-rm="${t}|${esc(v)}">${esc(n)} <i class="ri-close-line x"></i></button>`).join('');
  else html += `<button class="chip" data-eletricas><i class="ri-e-bike-2-line"></i>Motos elétricas</button>` + ['odonto_estetica', 'otica_joia', 'moda_calcados', 'auto_center', 'celulares_tech', 'moveis_construcao']
    .map(k => `<button class="chip" data-add="seg|${k}"><i class="${SEGMENTS[k][1]}"></i>${SEGMENTS[k][0]}</button>`).join('');
  $('#quickChips').innerHTML = html;
}
function newTag(p) {
  if (!p.dataAbertura) return '';
  const dias = Math.floor((Date.now() - Date.parse(p.dataAbertura)) / DAY);
  if (!(dias >= 0 && dias <= 90)) return '';
  return `<span class="tag new" title="Aberta em ${fmtDate(p.dataAbertura)}"><i class="ri-sparkling-line"></i>${dias < 1 ? 'Abriu hoje' : dias === 1 ? 'Abriu ontem' : dias < 31 ? `Nova · ${dias} dias` : `Nova · ${Math.round(dias / 30)} ${Math.round(dias / 30) > 1 ? 'meses' : 'mês'}`}</span>`;
}
function cardHTML(p) {
  const fu = fuLabel(p), late = p.followUpDate && dayDiff(p.followUpDate) < 0, ri = S.route.indexOf(p.id);
  return `<div class="card ${S.sel === p.id ? 'sel' : ''}" data-id="${esc(p.id)}">
    <div class="ic"><i class="${segIcon(p)}"></i></div>
    <div style="min-width:0">
      <h3>${esc(p.name)}</h3>
      <div class="sub">${esc(segName(p))}${SUBTYPES[p.commercialSegment] && subOf(p) !== 'outros' ? ' · ' + esc(subName(p.commercialSegment, subOf(p))) : ''}${p.neighborhood ? ' · ' + esc(p.neighborhood) : ''}</div>
      <div class="row">
        <span class="tag st-${p.crmStage}">${STAGES[p.crmStage].n}</span>
        ${fu ? `<span class="tag ${late ? 'st-rejected' : 'st-fu'}"><i class="ri-alarm-line"></i>${esc(fu)}</span>` : ''}
        ${ri > -1 ? `<span class="tag ghost"><i class="ri-route-line"></i>${ri + 1}</span>` : ''}
        ${p.cardMachine ? `<span class="tag ghost">${esc(p.cardMachine)}</span>` : ''}
        ${p._pot ? `<span class="tag pot pot-${p._pot.lvl}" title="Potencial de uso de maquininha: ${POT[p._pot.lvl][0]}"><i class="ri-bank-card-line"></i>${POT[p._pot.lvl][0]}</span>` : ''}
        ${newTag(p)}
        ${p.isFromCnpj ? `<span class="tag ghost" title="Tem dados da Receita Federal">CNPJ${PORTE_KEY(p.porte) === 'MEI' ? ' · MEI' : ''}</span>` : ''}
        ${p.isGhostSuspect ? `<span class="tag ghost" title="Suspeita de empresa fantasma"><i class="ri-ghost-line"></i></span>` : ''}
        ${p.geoApprox ? `<span class="tag ghost" title="Localização aproximada"><i class="ri-map-pin-range-line"></i></span>` : ''}
      </div>
    </div>
    <div class="right">
      <div class="score" style="--v:${p._score};--c:${scoreColor(p._score)}" title="Potencial ${p._score}/100"><span>${p._score}</span></div>
      <span class="dist">${p.noMap ? 'sem local' : fmtD(p._d)}</span>
    </div></div>`;
}
let lastList = [];
function renderList() {
  const arr = filtered();
  lastList = arr;
  const where = S.radius ? ` em ${fmtD(S.radius)}${S.meReal ? '' : ' do centro'}` : '';
  $('#countTxt').textContent = `${arr.length.toLocaleString('pt-BR')} ${arr.length === 1 ? 'local' : 'locais'}${where}`;
  $('#sheetOpenN').textContent = arr.length.toLocaleString('pt-BR');
  if (!arr.length) {
    const hint = S.radius ? `<button class="btn sm" data-act="clearRadius" style="margin-top:12px">Ver toda a cidade</button>` : `<button class="btn sm" data-act="resetFilters" style="margin-top:12px">Limpar filtros</button>`;
    $('#list').innerHTML = `<div class="empty"><i class="ri-search-eye-line"></i>Nenhum local com esses filtros.<br>${hint}</div>`;
  } else {
    $('#list').innerHTML = arr.slice(0, S.listLimit).map(cardHTML).join('') +
      (arr.length > S.listLimit ? `<button class="more-btn" data-act="more">Mostrar mais ${Math.min(80, arr.length - S.listLimit)} de ${arr.length - S.listLimit}</button>` : '');
  }
  renderMarkers(arr);
}

/* =========================================================
   MAPA
   ========================================================= */
let map, cluster, pinned, selMarker, meMarker, meCircle, radiusCircle, routeLine;
const tiles = {};
let curTile = 'base';
const markers = new Map();

function initMap() {
  // cidade escolhida antes: abre nela se você não estiver lá
  const cidadeSalva = S.city.size === 1 ? [...S.city][0] : null;
  const inicio = cidadeSalva && cityFromCoords(S.me[0], S.me[1]) !== cidadeSalva ? CITIES[cidadeSalva].c : S.me;
  map = L.map('map', { zoomControl: false, preferCanvas: false }).setView(inicio, inicio === S.me ? 15 : 14);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  tiles.base = L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', { maxZoom: 19, className: 'soft-tiles', attribution: '© OpenStreetMap' });
  tiles.sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: '© Esri' });
  tiles.base.addTo(map);
  cluster = L.markerClusterGroup({
    // De perto continua agrupando, mas só o que se sobrepõe (mesmo prédio ou vizinhos colados)
    showCoverageOnHover: false, maxClusterRadius: z => z >= 18 ? 26 : z === 17 ? 34 : z === 16 ? 52 : 70, chunkedLoading: true, spiderfyOnMaxZoom: true,
    iconCreateFunction: c => {
      const n = c.getChildCount(), cls = n >= 100 ? 'lg' : n >= 20 ? 'md' : n < 10 ? 'sm' : '';
      const sz = n >= 100 ? 52 : n >= 20 ? 44 : n < 10 ? 28 : 38;
      // anel com a proporção de potencial de maquininha (verde alto, laranja médio, cinza baixo)
      const k = { alto: 0, medio: 0, baixo: 0 };
      c.getAllChildMarkers().forEach(m => { k[m.options.pot || 'baixo']++; });
      const a = k.alto / n * 360, b = a + k.medio / n * 360;
      const ring = `conic-gradient(${POT.alto[1]} 0 ${a}deg, ${POT.medio[1]} ${a}deg ${b}deg, ${POT.baixo[1]} ${b}deg 360deg)`;
      return L.divIcon({ html: `<div class="cl ${cls}" style="--ring:${ring}" title="${k.alto} alto · ${k.medio} médio · ${k.baixo} baixo"><span>${n >= 1000 ? (n / 1000).toFixed(1) + 'k' : n}</span></div>`, className: '', iconSize: [sz, sz] });
    }
  });
  map.addLayer(cluster);
  pinned = L.layerGroup().addTo(map);
  const legend = L.control({ position: 'bottomleft' });
  legend.onAdd = () => {
    const d = L.DomUtil.create('div', 'map-legend');
    d.innerHTML = '<b>Empresas da Receita</b>' + Object.values(POT).map(([n, c]) => `<span><i class="d" style="background:${c}"></i>Maquininha: ${n}</span>`).join('') +
      '<span><i class="d" style="background:#94a3b8;opacity:.6;border-style:dashed"></i>Local aproximado</span><span><i class="ri-map-pin-2-fill" style="color:var(--lead)"></i>Google / em andamento</span>';
    return d;
  };
  legend.addTo(map);
  meMarker = L.marker(S.me, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }), zIndexOffset: 2000, interactive: false });
  map.on('contextmenu', e => openPlaceModal(null, e.latlng));
  setTimeout(() => map.invalidateSize(), 200);
}
function pinIcon(p) {
  const sel = S.sel === p.id, ri = S.route.indexOf(p.id);
  if (!p.isFromGoogle && p.crmStage === 'lead' && !sel && ri < 0 && !p.followUpDate) {
    const lvl = p._pot?.lvl || 'baixo';
    return L.divIcon({ className: '', html: `<div class="dotpin pot-${lvl} ${p.geoApprox ? 'approx' : ''}" style="--pc:${POT[lvl][1]}"></div>`, iconSize: [20, 20], iconAnchor: [10, 10] });
  }
  const sz = sel ? 34 : 26;
  const fu = p.followUpDate && p.crmStage !== 'closed' ? `<span class="fu ${dayDiff(p.followUpDate) < 0 ? 'late' : ''}"></span>` : '';
  const html = `<div class="pin ${sel ? 'sel' : ''} ${p.geoApprox ? 'approx' : ''}" style="background:var(${STAGES[p.crmStage].c})"><i class="${segIcon(p)}"></i>${ri > -1 ? `<span class="n">${ri + 1}</span>` : ''}${fu}</div>`;
  return L.divIcon({ className: '', html, iconSize: [sz, sz], iconAnchor: [sz / 2, sz] });
}
let markerSig = '';
const MAP_FEW = 80;        // até aqui o mapa não fica poluído: mostra tudo
const MAP_PINNED_MAX = 150; // acima disso, negociações, retornos e clientes também entram nos grupos
const inProgress = p => p.crmStage === 'negotiating' || p.crmStage === 'closed' || !!p.followUpDate;
function isBest(p) {
  return p.isFromGoogle || p.crmStage !== 'lead' || !!p.followUpDate || (p._pot?.lvl === 'alto' && !p.geoApprox);
}
// Quem busca, filtra por potencial ou por mês de abertura já escolheu o que quer ver
function mapFocused(n) { return n <= MAP_FEW || !!S.q.trim() || S.pot.size > 0 || S.months.size > 0 || (S.onlyRoute && S.route.length > 0); }
function idHash(p) { if (p._h === undefined) { let h = 7; for (const c of String(p.id)) h = (h * 31 + c.charCodeAt(0)) | 0; p._h = h; } return p._h; }
function renderMapMode(best, total, focused) {
  const n = v => v.toLocaleString('pt-BR');
  const all = S.mapAll || focused;
  $('#mapMode').innerHTML =
    `<button class="${all ? '' : 'on'}" data-m="best" ${focused ? 'disabled' : ''} title="${focused ? 'Com esta busca ou filtro o mapa já mostra tudo' : 'Google, potencial alto com local exato e leads em andamento'}"><i class="ri-star-line"></i>Melhores${all ? '' : ` <small>${n(best)}</small>`}</button>` +
    `<button class="${all ? 'on' : ''}" data-m="all" title="Todas as empresas da lista que têm local no mapa">Todos${all ? ` <small>${n(total)}</small>` : ''}</button>`;
}
function renderMarkers(arr) {
  // CNPJs sem endereço localizável ficam só na lista (antes empilhavam no centro da cidade)
  const mapped = arr.filter(p => !p.noMap), route = new Set(S.route), focused = mapFocused(mapped.length);
  const best = mapped.filter(p => isBest(p) || route.has(p.id));
  const show = S.mapAll || focused ? mapped : best;
  renderMapMode(best.length, mapped.length, focused);
  // Não depende da ordem da lista: reordenar não redesenha o mapa nem fecha um grupo aberto
  const sig = show.length + '|' + S.route.join(',') + '|' + show.reduce((h, p) => (h + Math.imul(idHash(p), p.crmStage.length * 2 + (p.followUpDate ? 1 : 0) + 1)) | 0, 0);
  if (sig !== markerSig) {
    markerSig = sig;
    cluster.clearLayers(); pinned.clearLayers(); markers.clear();
    const pinWork = show.filter(inProgress).length <= MAP_PINNED_MAX;
    const ms = [];
    show.forEach(p => {
      const m = L.marker(pos(p), { icon: pinIcon(p), title: p.name, pot: p._pot?.lvl, zIndexOffset: route.has(p.id) ? 500 : 0 });
      m.on('click', () => select(p.id, false));
      markers.set(p.id, m);
      if (route.has(p.id) || (pinWork && inProgress(p))) pinned.addLayer(m); else ms.push(m);
    });
    cluster.addLayers(ms);
  }
  drawSelected();
  if (radiusCircle) { map.removeLayer(radiusCircle); radiusCircle = null; }
  if (S.radius) radiusCircle = L.circle(S.me, { radius: S.radius * 1000, color: '#0284c7', weight: 1.5, fillOpacity: .04, dashArray: '4 4', interactive: false }).addTo(map);
}
// O lead aberto sempre aparece, mesmo dentro de um grupo ou fora dos "Melhores"
function drawSelected() {
  if (selMarker) { map.removeLayer(selMarker); selMarker = null; }
  const p = S.sel && S.byId.get(S.sel);
  if (!p || p.noMap) return;
  selMarker = L.marker(pos(p), { icon: pinIcon(p), title: p.name, zIndexOffset: 1500 }).addTo(map);
}
function refreshPin(id) { const m = markers.get(id), p = S.byId.get(id); if (m && p) m.setIcon(pinIcon(p)); }
function isMobile() { return window.innerWidth <= 900; }
function renderRadius() {
  const opts = [[null, 'Cidade'], [0.5, '500 m'], [1, '1 km'], [2, '2 km'], [5, '5 km']];
  $('#radiusCtl').innerHTML = '<i class="ri-radar-line" title="Raio a partir de você"></i>' + opts.map(([v, n]) => `<button class="${S.radius === v ? 'on' : ''}" data-r="${v}">${n}</button>`).join('');
}

/* GPS */
function startGps() {
  if (!navigator.geolocation || S.gpsWatch != null) return;
  S.gpsWatch = navigator.geolocation.watchPosition(pos_ => {
    const { latitude, longitude, accuracy } = pos_.coords;
    const first = !S.meReal;
    S.me = [latitude, longitude]; S.meReal = true;
    writeJSON(COORDS_KEY, S.me);
    meMarker.setLatLng(S.me); if (!map.hasLayer(meMarker)) meMarker.addTo(map);
    if (meCircle) meCircle.setLatLng(S.me).setRadius(accuracy);
    else meCircle = L.circle(S.me, { radius: accuracy, color: '#0284c7', weight: 0, fillOpacity: .08, interactive: false }).addTo(map);
    $('#locBtn').classList.add('on', 'pulse');
    if (first) { if (!S.city.size || S.city.has(cityFromCoords(S.me[0], S.me[1]))) map.setView(S.me, Math.max(map.getZoom(), 15)); renderAll(); }
    else throttledGpsRender();
  }, err => {
    console.warn('GPS', err.message);
    $('#locBtn').classList.remove('pulse');
    if (err.code === 1) { navigator.geolocation.clearWatch(S.gpsWatch); S.gpsWatch = null; }
  }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
}
const throttledGpsRender = debounce(() => { if (S.radius || S.sort === 'dist') renderList(); else renderRadiusOnly(); }, 4000);
function renderRadiusOnly() { if (radiusCircle) radiusCircle.setLatLng(S.me); }

/* =========================================================
   DETALHE
   ========================================================= */
async function select(id, fly = true) {
  const p = S.byId.get(id); if (!p) return;
  const prev = S.sel; S.sel = id;
  if (prev) refreshPin(prev);
  refreshPin(id);
  drawSelected();
  if (fly) map.flyTo(pos(p), Math.max(map.getZoom(), 17), { duration: .5 });
  else if (window.innerWidth <= 900) map.panTo(pos(p));
  renderDetail(p);
  $('#detail').classList.add('open');
  $$('.card.sel').forEach(c => c.classList.remove('sel'));
  $(`.card[data-id="${CSS.escape(id)}"]`)?.classList.add('sel');
  if (Cloud.on && !S.cloudEvents.has(id)) {
    const rows = await Cloud.history(id);
    if (rows) { S.cloudEvents.set(id, rows); if (S.sel === id) renderDetail(p); }
  }
}
function closeDetail() {
  $('#detail').classList.remove('open');
  const prev = S.sel; S.sel = null; if (prev) refreshPin(prev);
  drawSelected();
  $$('.card.sel').forEach(c => c.classList.remove('sel'));
}
const EV_STYLE = {
  visit: ['var(--brand)', 'Check-in de visita'], status_change: ['var(--neg)', 'Mudança de etapa'], note_added: ['var(--fu)', 'Anotação'],
  follow_up: ['var(--fu)', 'Retorno'], card_machine_update: ['var(--ink-2)', 'Maquininha'], call: ['var(--won)', 'Ligação'],
  whatsapp: ['var(--won)', 'WhatsApp'], lost_reason: ['var(--lost)', 'Motivo da perda'], assignment: ['var(--ink-3)', 'Atribuição'],
  info: ['var(--ink-3)', 'Informação'], create: ['var(--ink-3)', 'Cadastro']
};
function timelineFor(p) {
  const local = (S.extras[p.id]?.history || []);
  const cloud = S.cloudEvents.get(p.id);
  let evs;
  if (cloud) {
    evs = cloud.filter(r => r.action_type !== 'lead_update').map(r => {
      const [txt, ...rest] = String(r.details || '').split(' — ');
      return { t: Date.parse(r.created_at), type: r.action_type, txt: txt || EV_STYLE[r.action_type]?.[1] || r.action_type, body: rest.join(' — '), by: r.user_email };
    });
    evs = evs.concat(local.filter(e => !e.cloud));
  } else evs = [...local];
  return evs.sort((a, b) => b.t - a.t);
}
function renderDetail(p) {
  const e = S.extras[p.id] || {};
  const fu = fuLabel(p), late = p.followUpDate && dayDiff(p.followUpDate) < 0, inRoute = S.route.includes(p.id);
  const wa = waNumber(p), d = km(S.me, pos(p));
  const tl = timelineFor(p);
  const links = linksFrom(p);
  const notes = (p.crmNotes || '').replace(/(Website|Instagram):\s*\S+/gi, '').trim();
  const src = p.isFromGoogle && p.isFromCnpj ? 'Google + Receita' : p.isFromCnpj ? 'Receita Federal' : 'Google Maps';
  $('#detail').innerHTML = `
  <div class="d-head">
    <div class="d-top">
      <div>
        <h2>${esc(p.name)}</h2>
        <div class="sub">${esc(segName(p))}${p.subCategory && norm(p.subCategory) !== norm(segName(p)) ? ' · ' + esc(p.subCategory) : ''}</div>
      </div>
      <div class="btns">
        <button class="icon-btn" data-act="edit" aria-label="Editar" title="Editar"><i class="ri-pencil-line"></i></button>
        <button class="icon-btn" data-act="close" aria-label="Fechar" title="Fechar (Esc)"><i class="ri-close-line"></i></button>
      </div>
    </div>
    <div class="d-tags">
      <span class="tag" style="background:${scoreColor(p._score)};color:#fff" title="Potencial calculado pelo segmento, porte, avaliações, maquininha e etapa">Potencial ${p._score}</span>
      ${p.rating ? `<span class="tag ghost"><i class="ri-star-fill" style="color:#f59e0b"></i>${esc(p.rating)}${p._reviews ? ` (${p._reviews.toLocaleString('pt-BR')})` : ''}</span>` : ''}
      <span class="tag ghost"><i class="ri-map-pin-line"></i>${p.noMap ? 'sem local no mapa' : fmtD(d) + (S.meReal ? '' : ' do centro')}</span>
      <span class="tag ghost">${src}</span>
    </div>
    <div class="actions">
      <a class="act wa ${wa ? '' : 'off'}" data-act="wa" href="${wa ? `https://wa.me/${wa}?text=${encodeURIComponent(`Olá! Tudo bem? Falo sobre maquininha de cartão para a ${p.name}. Posso te mostrar uma proposta com taxa menor?`)}` : '#'}" target="_blank" rel="noopener"><i class="ri-whatsapp-line"></i>WhatsApp</a>
      <a class="act ${p.phone ? '' : 'off'}" data-act="call" href="${p.phone ? 'tel:' + esc(String(p.phone).replace(/[^\d+]/g, '')) : '#'}"><i class="ri-phone-line"></i>Ligar</a>
      <button class="act ${inRoute ? 'on' : ''}" data-act="route"><i class="ri-route-line"></i>${inRoute ? 'Na rota' : '+ Rota'}</button>
      <button class="act" data-act="checkin"><i class="ri-map-pin-user-line"></i>Check-in</button>
    </div>
  </div>
  <div class="d-body">
    <div class="sec">
      <div class="sec-t">Etapa no funil</div>
      <div class="stages">${Object.entries(STAGES).map(([k, s]) => `<button class="${k} ${p.crmStage === k ? 'on' : ''}" data-stage="${k}"><i class="${s.i}"></i>${s.n}</button>`).join('')}</div>
      ${p.crmStage === 'rejected' ? `<div class="lost-reason"><span class="lbl">Por que perdeu?</span>${LOST_REASONS.map(r => `<button class="chip ${e.lostReason === r ? 'on' : ''}" data-lost="${esc(r)}">${esc(r)}</button>`).join('')}</div>` : ''}
    </div>
    ${p.crmStage !== 'closed' ? `<div class="sec">
      <div class="sec-t">Próximo passo</div>
      ${fu ? `<div class="next-current ${late ? 'late' : ''}"><i class="ri-alarm-line"></i>${esc(fu)}<button class="btn sm" data-fu="done"><i class="ri-check-line"></i>Concluir</button></div>` : ''}
      <div class="next">
        ${[['Hoje 16h', 0, '16:00'], ['Amanhã 10h', 1, '10:00'], ['Em 3 dias', 3, '10:00'], ['Próx. semana', 7, '10:00']].map(([n, dd, t]) => `<button class="chip" data-fu="${dd}|${t}">${n}</button>`).join('')}
      </div>
      <div class="grid2" style="margin-top:10px">
        <div class="field"><label>Data</label><input type="date" data-fu-date value="${esc(p.followUpDate || '')}"></div>
        <div class="field"><label>Hora</label><input type="time" data-fu-time value="${esc((p.followUpTime || '').slice(0, 5))}"></div>
      </div>
    </div>` : ''}
    <div class="sec">
      <div class="sec-t">Comercial</div>
      <div class="grid2">
        <div class="field"><label>Maquininha atual</label><select data-f="machine"><option value="">Não informado</option>${MACHINES.map(m => `<option ${m === p.cardMachine ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
        <div class="field"><label>Faturamento no cartão/mês</label><select data-f="tpv">${TPV_OPTIONS.map(([v, n]) => `<option value="${v}" ${v === (e.tpv || 0) ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      </div>
    </div>
    <div class="sec">
      <div class="sec-t">Histórico <span class="faint">último contato ${rel(lastContact(p))}</span></div>
      <div class="note-box"><textarea id="noteIn" rows="2" placeholder="O que aconteceu? (Ctrl+Enter salva)"></textarea><button class="btn primary" data-act="note" aria-label="Salvar anotação"><i class="ri-send-plane-fill"></i></button></div>
      <div class="timeline">
        ${tl.map(ev => { const st = EV_STYLE[ev.type] || EV_STYLE.info; return `<div class="ev" style="--c:${st[0]}"><div class="t">${esc(ev.txt || st[1])}</div><div class="m">${fmtDateTime(ev.t)}${ev.by && ev.by !== S.user?.email ? ' · ' + esc(ev.by) : ''}</div>${ev.body ? `<div class="body">${esc(ev.body)}</div>` : ''}</div>`; }).join('')}
        ${notes ? `<div class="ev"><div class="t">Notas do cadastro</div><div class="body">${esc(notes)}</div></div>` : ''}
        ${!tl.length && !notes ? '<p class="faint" style="font-size:13px;margin-left:-22px">Nenhuma interação registrada ainda.</p>' : ''}
      </div>
    </div>
    <div class="sec">
      <div class="sec-t">Contato e endereço</div>
      ${p.geoApprox ? `<div class="warnbox"><i class="ri-error-warning-line"></i><span>Localização aproximada (${APPROX_LABEL[p.geocodeMethod] || 'sem número exato'}). Confirme o endereço antes de ir; o "Como chegar" usa o endereço escrito.</span></div>` : ''}
      <dl class="kv">
        <dt>Endereço</dt><dd>${esc(p.address || '—')} <a href="https://www.google.com/maps/dir/?api=1&destination=${p.geoApprox && p.address ? encodeURIComponent(p.address) : p.lat + ',' + p.lng}" target="_blank" rel="noopener" style="color:var(--brand);font-weight:600;white-space:nowrap">Como chegar ›</a></dd>
        ${p.phone ? `<dt>Telefone</dt><dd>${esc(p.phone)}</dd>` : ''}
        ${p.telefone2 && p.telefone2 !== p.phone ? `<dt>Telefone 2</dt><dd>${esc(p.telefone2)}</dd>` : ''}
        ${p.email ? `<dt>E-mail</dt><dd>${esc(p.email)}</dd>` : ''}
        ${links.map(([i, n, u]) => `<dt>${n}</dt><dd><a href="${esc(u)}" target="_blank" rel="noopener" style="color:var(--brand)"><i class="${i}"></i> ${esc(u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40))}</a></dd>`).join('')}
      </dl>
      ${p.photo && /^https:\/\//.test(p.photo) ? `<img class="photo" src="${esc(p.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
    </div>
    ${p._pot ? `<div class="sec">
      <div class="sec-t">Potencial de maquininha</div>
      <div class="potbox pot-${p._pot.lvl}"><b><i class="ri-bank-card-line"></i> ${POT[p._pot.lvl][0]}</b><span>${p._pot.why.map(esc).join(' · ')}</span></div>
    </div>` : ''}
    ${p.isFromCnpj && p.cnpj ? `<div class="sec">
      <div class="sec-t">Dossiê Receita Federal</div>
      ${p.isGhostSuspect ? `<div class="warnbox"><i class="ri-ghost-line"></i><span>Suspeita de empresa fantasma${p.ghostReason ? ': ' + esc(p.ghostReason) : ''}${p.ghostCount > 1 ? ` (${p.ghostCount} CNPJs no mesmo endereço)` : ''}.</span></div>` : ''}
      <dl class="kv">
        <dt>CNPJ</dt><dd class="mono">${esc(p.cnpj)}</dd>
        ${p.razaoSocial ? `<dt>Razão social</dt><dd>${esc(p.razaoSocial)}</dd>` : ''}
        ${p.situacao ? `<dt>Situação</dt><dd>${esc(p.situacao)}</dd>` : ''}
        ${p.porte ? `<dt>Porte</dt><dd>${esc(p.porte)}${p.simples ? ' · Simples' : ''}</dd>` : ''}
        ${p.capitalSocial ? `<dt>Capital social</dt><dd>${money(p.capitalSocial)} <small class="faint">(${esc(CAP_NAME[capBand(p)])})</small></dd>` : ''}
        ${p.faixaReceitaEstimada ? `<dt>Receita estimada</dt><dd>${esc(p.faixaReceitaEstimada)}</dd>` : ''}
        ${p.dataAbertura ? `<dt>Abertura</dt><dd>${esc(fmtDate(p.dataAbertura))}</dd>` : ''}
        ${p.cnae ? `<dt>CNAE</dt><dd>${esc(p.cnae)}</dd>` : ''}
        ${p.outrasAtividades?.length ? `<dt>Também faz</dt><dd>${p.outrasAtividades.map(esc).join('<br>')}${p.nOutras > p.outrasAtividades.length ? `<br><small class="faint">e mais ${p.nOutras - p.outrasAtividades.length}</small>` : ''}</dd>` : ''}
      </dl>
      ${(p.socios || []).length ? `<div style="margin-top:10px">${p.socios.slice(0, 8).map(s => `<div class="socio"><span class="av">${esc(String(s.nome || '?').split(' ').filter(Boolean).map(x => x[0]).slice(0, 2).join(''))}</span><span>${esc(s.nome)}<br><small class="faint">${esc(s.qualificacao || 'Sócio')}${s.desde ? ' desde ' + esc(String(s.desde).slice(0, 4)) : ''}</small></span></div>`).join('')}</div>` : ''}
    </div>` : ''}
  </div>`;
}

/* =========================================================
   ROTA
   ========================================================= */
const stopPos = id => { const p = S.byId.get(id); return p ? pos(p) : null; };
function routeLen(ids, start = S.me) {
  let p = start, t = 0;
  ids.forEach(id => { const q = stopPos(id); if (q) { t += km(p, q); p = q; } });
  return t;
}
function optimize() {
  let rest = S.route.filter(id => S.byId.has(id)), p = S.me, out = [];
  while (rest.length) {
    let bi = 0, bd = Infinity;
    rest.forEach((id, i) => { const d = km(p, stopPos(id)); if (d < bd) { bd = d; bi = i; } });
    const id = rest.splice(bi, 1)[0]; out.push(id); p = stopPos(id);
  }
  // 2-opt: desfaz cruzamentos
  let improved = true, guard = 0;
  while (improved && guard++ < 50) {
    improved = false;
    for (let i = 0; i < out.length - 1; i++) for (let k = i + 1; k < out.length; k++) {
      const n = [...out.slice(0, i), ...out.slice(i, k + 1).reverse(), ...out.slice(k + 1)];
      if (routeLen(n) + 1e-9 < routeLen(out)) { out = n; improved = true; }
    }
  }
  S.route = out;
}
async function fetchRoadGeometry() {
  S.routeGeom = null;
  if (S.route.length < 1 || S.route.length > 24) return;
  const pts = [S.me, ...S.route.map(stopPos)].map(([la, ln]) => `${ln.toFixed(6)},${la.toFixed(6)}`).join(';');
  const key = S.route.join(',');
  try {
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${pts}?overview=full&geometries=geojson`);
    const j = await r.json();
    if (j.code === 'Ok' && S.route.join(',') === key) {
      S.routeGeom = { coords: j.routes[0].geometry.coordinates.map(([a, b]) => [b, a]), km: j.routes[0].distance / 1000, min: j.routes[0].duration / 60 };
      renderRoute();
    }
  } catch (e) { /* mantém linha reta */ }
}
function routeChanged() { S.routeGeom = null; renderAll(); fetchRoadGeometry(); }
function renderRoute() {
  const n = S.route.length;
  $('#routebar').classList.toggle('show', n > 0);
  if (!n) { S.onlyRoute = false; }
  const dist = S.routeGeom ? S.routeGeom.km : routeLen(S.route) * 1.3;
  const min = S.routeGeom ? S.routeGeom.min + n * 10 : dist * 2.5 + n * 10;
  $('#rbCount').textContent = `${S.routeName ? S.routeName + ' · ' : ''}${n} ${n === 1 ? 'parada' : 'paradas'}`;
  $('#rbDist').textContent = `${S.routeGeom ? '' : '~'}${dist.toFixed(1).replace('.', ',')} km · ~${Math.round(min / 5) * 5} min com visitas`;
  if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
  if (n) {
    const coords = S.routeGeom ? S.routeGeom.coords : [S.me, ...S.route.map(stopPos).filter(Boolean)];
    routeLine = L.polyline(coords, S.routeGeom ? { color: '#0d9488', weight: 5, opacity: .75 } : { color: '#0d9488', weight: 4, opacity: .8, dashArray: '1 8', lineCap: 'round' }).addTo(map);
  }
}
function toggleRoute(id) {
  if (S.route.includes(id)) S.route = S.route.filter(x => x !== id);
  else { S.route.push(id); if (S.route.length === 1) S.routeName = ''; }
  routeChanged();
}
function openInGoogleMaps(ids = S.route) {
  const stops = ids.map(stopPos).filter(Boolean);
  if (!stops.length) return;
  const max = 10;
  if (stops.length > max) toast(`O Google Maps aceita ${max} paradas por vez. Abrindo as ${max} primeiras.`, 'ri-information-line');
  const s = stops.slice(0, max).map(([a, b]) => `${a.toFixed(6)},${b.toFixed(6)}`);
  const origin = S.meReal ? `&origin=${S.me[0].toFixed(6)},${S.me[1].toFixed(6)}` : '';
  const url = `https://www.google.com/maps/dir/?api=1${origin}&destination=${s[s.length - 1]}${s.length > 1 ? '&waypoints=' + encodeURIComponent(s.slice(0, -1).join('|')) : ''}&travelmode=driving`;
  window.open(url, '_blank', 'noopener');
}
const getRoutes = () => { const r = readJSON(ROUTES_KEY, []); return Array.isArray(r) ? r : []; };
function saveRoute() {
  if (!S.route.length) return;
  const name = prompt('Nome da rota:', S.routeName || `Rota ${new Date().toLocaleDateString('pt-BR')} (${S.route.length} paradas)`);
  if (name === null) return;
  const routes = getRoutes();
  const obj = {
    id: 'route_' + Date.now(), name: name.trim() || 'Rota sem nome', createdAt: new Date().toISOString(),
    stops: S.route.map(id => { const p = S.byId.get(id); return { id: p.id, name: p.name, lat: p.lat, lng: p.lng, address: p.address }; }),
    totalDistanceKm: S.routeGeom ? S.routeGeom.km : routeLen(S.route)
  };
  routes.unshift(obj);
  if (writeJSON(ROUTES_KEY, routes)) { S.routeName = obj.name; renderRoute(); toast('Rota salva em "Rotas".'); }
}
function smartRoute() {
  const statuses = $$('#smStatus .chip.on').map(b => b.dataset.v);
  const qty = Number($('#smQty .chip.on')?.dataset.v || 10);
  const maxKm = Number($('#smDist .chip.on')?.dataset.v || 3);
  if (!statuses.length) return toast('Escolha pelo menos um status.', 'ri-information-line');
  const prevOnly = S.onlyRoute; S.onlyRoute = false;
  const cand = base({ ignoreRadius: true }).filter(p => !p.isGhostSuspect && (
    statuses.includes(p.crmStage) && p.crmStage !== 'closed' ||
    statuses.includes('fu') && p.followUpDate && dayDiff(p.followUpDate) <= 0
  )).map(p => ({ p, d: km(S.me, pos(p)) })).filter(x => x.d <= maxKm);
  S.onlyRoute = prevOnly;
  if (!cand.length) return toast('Nenhum lead encontrado com esses critérios. Aumente a distância.', 'ri-information-line');
  // Equilíbrio entre potencial e distância: cada km "custa" 10 pontos de potencial
  cand.sort((a, b) => (b.p._score - b.d * 10) - (a.p._score - a.d * 10));
  S.route = cand.slice(0, qty).map(x => x.p.id);
  S.routeName = '';
  optimize();
  closePops();
  routeChanged();
  const b = L.latLngBounds([S.me, ...S.route.map(stopPos)]);
  map.fitBounds(b, { padding: [60, 60] });
  toast(`Rota com ${S.route.length} paradas de maior potencial em até ${maxKm} km.`);
  if (!S.meReal) toast('Sem GPS: a rota parte do centro da cidade.', 'ri-information-line');
}

/* =========================================================
   FUNIL (KANBAN)
   ========================================================= */
function renderBoard() {
  const arr = base();
  const COL_LIMIT = 60;
  $('#board').innerHTML = Object.entries(STAGES).map(([k, s]) => {
    const items = arr.filter(p => p.crmStage === k).sort((a, b) => b._score - a._score);
    const tpv = items.reduce((t, p) => t + (S.extras[p.id]?.tpv || 0), 0);
    return `<div class="col" data-stage="${k}">
      <div class="col-h"><span class="bar" style="background:var(${s.c})"></span><div>${s.n}<small>${tpv ? `~R$ ${tpv.toLocaleString('pt-BR')} mil/mês em cartão` : `${items.filter(p => p.isHighTicket).length} de alto valor`}</small></div><span class="n">${items.length.toLocaleString('pt-BR')}</span></div>
      <div class="col-b">${items.slice(0, COL_LIMIT).map(p => `<div class="kcard" draggable="true" data-id="${esc(p.id)}">
        <h4>${esc(p.name)}</h4><div class="sub">${esc(segName(p))}${p.neighborhood ? ' · ' + esc(p.neighborhood) : ''}</div>
        <div class="row"><span>${p.followUpDate ? `<span class="tag ${dayDiff(p.followUpDate) < 0 ? 'st-rejected' : 'st-fu'}">${esc(fuLabel(p))}</span>` : esc(p.cardMachine || '')}${k === 'rejected' && S.extras[p.id]?.lostReason ? `<span class="tag ghost">${esc(S.extras[p.id].lostReason)}</span>` : ''}</span>
        <span class="score sm" style="--v:${p._score};--c:${scoreColor(p._score)}"><span>${p._score}</span></span></div>
      </div>`).join('')}${items.length > COL_LIMIT ? `<div class="col-more">+${(items.length - COL_LIMIT).toLocaleString('pt-BR')} (use a busca ou os filtros)</div>` : ''}</div></div>`;
  }).join('');
}

/* =========================================================
   AGENDA
   ========================================================= */
function renderAgenda() {
  const items = S.places.filter(p => p.followUpDate).sort((a, b) => (a.followUpDate + (a.followUpTime || '')).localeCompare(b.followUpDate + (b.followUpTime || '')));
  const groups = [
    ['late', 'Atrasados', p => dayDiff(p.followUpDate) < 0, 'ri-error-warning-line'],
    ['today', 'Hoje', p => dayDiff(p.followUpDate) === 0, 'ri-sun-line'],
    ['tom', 'Amanhã', p => dayDiff(p.followUpDate) === 1, 'ri-calendar-line'],
    ['week', 'Próximos 7 dias', p => { const d = dayDiff(p.followUpDate); return d > 1 && d <= 7; }, 'ri-calendar-2-line'],
    ['later', 'Mais adiante', p => dayDiff(p.followUpDate) > 7, 'ri-calendar-todo-line']
  ];
  const html = groups.map(([k, n, f, i]) => {
    const g = items.filter(f); if (!g.length) return '';
    const canRoute = k === 'late' || k === 'today';
    return `<div class="ag-group ag-${k}"><h3><i class="${i}"></i>${n} · ${g.length}${canRoute && g.length > 1 ? ` <button class="btn sm" style="margin-left:auto" data-routeall="${k}"><i class="ri-route-line"></i>Rota com todos</button>` : ''}</h3>${g.map(p => {
      const lastNote = timelineFor(p).find(e => e.body)?.body || p.followUpNotes || '';
      const [y, m, d] = p.followUpDate.split('-').map(Number);
      return `<div class="ag-item"><div class="time">${esc((p.followUpTime || '—').slice(0, 5))}<small>${new Date(y, m - 1, d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}</small></div>
      <div style="min-width:0"><h4>${esc(p.name)}</h4><div class="muted" style="font-size:12px">${p.neighborhood ? esc(p.neighborhood) + ' · ' : ''}<span class="tag st-${p.crmStage}">${STAGES[p.crmStage].n}</span>${p.phone ? ` · <span style="white-space:nowrap">${esc(p.phone)}</span>` : ''}</div>${lastNote ? `<div class="note">${esc(lastNote)}</div>` : ''}</div>
      <div class="acts"><button class="btn sm" data-open="${esc(p.id)}"><i class="ri-map-pin-line"></i>Ver</button><button class="btn sm" data-addroute="${esc(p.id)}" title="Adicionar à rota"><i class="ri-route-line"></i></button><button class="btn sm" data-done="${esc(p.id)}" title="Marcar como feito"><i class="ri-check-line"></i></button></div></div>`;
    }).join('')}</div>`;
  }).join('');
  $('#agenda').innerHTML = html || '<div class="empty"><i class="ri-calendar-check-line"></i>Nenhum retorno agendado.<br><span style="font-size:13px">Agende pelo painel do lead, em "Próximo passo".</span></div>';
}

/* =========================================================
   ROTAS SALVAS
   ========================================================= */
function renderRoutes() {
  const routes = getRoutes();
  $('#routesList').innerHTML = routes.length ? routes.map(r => `
    <div class="rt-item"><div class="ic"><i class="ri-route-line"></i></div>
      <div style="min-width:0"><h4>${esc(r.name)}</h4><div class="muted" style="font-size:12px">${(r.stops || []).length} paradas${r.totalDistanceKm ? ` · ~${Number(r.totalDistanceKm).toFixed(1).replace('.', ',')} km` : ''}${r.createdAt ? ' · ' + new Date(r.createdAt).toLocaleDateString('pt-BR') : ''}</div></div>
      <div class="acts"><button class="btn sm primary" data-load="${esc(r.id)}"><i class="ri-map-2-line"></i>Abrir</button><button class="btn sm" data-gmaps="${esc(r.id)}"><i class="ri-navigation-line"></i>Google Maps</button><button class="btn sm danger" data-del="${esc(r.id)}" aria-label="Excluir"><i class="ri-delete-bin-line"></i></button></div>
    </div>`).join('') : '<div class="empty"><i class="ri-route-line"></i>Nenhuma rota salva ainda.<br><span style="font-size:13px">Monte uma rota no mapa (+ Rota ou Rota inteligente) e toque em Salvar.</span></div>';
}
function loadRoute(id, thenGo) {
  const r = getRoutes().find(x => x.id === id); if (!r) return;
  const ids = (r.stops || []).map(s => s.id).filter(x => S.byId.has(x));
  if (!ids.length) return toast('As paradas desta rota não estão na sua base atual.', 'ri-error-warning-line');
  if (thenGo) return openInGoogleMaps(ids);
  S.route = ids; S.routeName = r.name; S.onlyRoute = true;
  go('map'); routeChanged();
  map.fitBounds(L.latLngBounds(ids.map(stopPos)), { padding: [60, 60] });
  if (ids.length < (r.stops || []).length) toast(`${(r.stops || []).length - ids.length} paradas não estão mais na base.`, 'ri-information-line');
}

/* =========================================================
   DESEMPENHO
   ========================================================= */
function visitDays() {
  // Dias com visita: check-ins da v2 + visitedAt (app clássico)
  const byDay = new Map();
  const add = (t, id) => { const k = isoLocal(new Date(t)); if (!byDay.has(k)) byDay.set(k, new Set()); byDay.get(k).add(id); };
  Object.entries(S.extras).forEach(([id, e]) => (e.history || []).forEach(ev => { if (ev.type === 'visit') add(ev.t, id); }));
  S.places.forEach(p => { if (p.visitedAt) { const t = Date.parse(p.visitedAt); if (t) add(t, p.id); } });
  return byDay;
}
function renderDash() {
  const P = S.places.filter(p => !p.isChain);
  const c = k => P.filter(p => p.crmStage === k).length;
  const visited = P.filter(p => p.visited || p.crmStage !== 'lead').length;
  const won = c('closed'), neg = c('negotiating'), lost = c('rejected');
  const conv = visited ? Math.round(won / visited * 100) : 0;
  const late = P.filter(p => p.followUpDate && dayDiff(p.followUpDate) < 0 && p.crmStage !== 'closed').length;
  const days = visitDays();
  const last7 = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); const k = isoLocal(d); return [d, days.get(k)?.size || 0]; });
  const week = last7.reduce((t, [, v]) => t + v, 0);
  $('#dashLede').textContent = `${P.length.toLocaleString('pt-BR')} estabelecimentos na sua carteira${S.user ? ' · ' + S.user.email : ' · modo local'}`;
  $('#kpis').innerHTML = [
    ['ri-walk-line', 'Visitados', visited.toLocaleString('pt-BR'), `${week} nos últimos 7 dias`, week ? 'up' : ''],
    ['ri-hand-coin-line', 'Em negociação', neg, late ? `${late} retornos atrasados` : 'nenhum retorno atrasado', late ? 'down' : 'up'],
    ['ri-checkbox-circle-line', 'Clientes', won, `${lost} perdidos`, ''],
    ['ri-percent-line', 'Conversão', conv + '%', 'visitados → clientes', conv >= 20 ? 'up' : '']
  ].map(([i, l, v, d, cl]) => `<div class="kpi"><div class="l"><i class="${i}"></i>${l}</div><div class="v">${v}</div><div class="d ${cl}">${d}</div></div>`).join('');
  const steps = [['Carteira', P.length, 'var(--ink-3)'], ['Visitados', visited, 'var(--lead)'], ['Negociação+', neg + won, 'var(--neg)'], ['Clientes', won, 'var(--won)']];
  $('#funnel').innerHTML = steps.map(([n, v, col]) => `<div class="funnel-row"><span>${n}</span><div class="track"><div class="fill" style="width:${Math.max(3, v / (P.length || 1) * 100)}%;background:${col}">${P.length ? (v / P.length * 100).toFixed(v / P.length < .1 ? 1 : 0).replace('.', ',') : 0}%</div></div><b>${v.toLocaleString('pt-BR')}</b></div>`).join('');
  const mx = Math.max(S.goal, ...last7.map(x => x[1]), 1);
  $('#weekGoal').textContent = `meta ${S.goal}/dia`;
  $('#week').innerHTML = last7.map(([d, v]) => `<div><b>${v || ''}</b><span><u style="bottom:${S.goal / mx * 100}%"></u><em style="height:${v / mx * 100}%"></em></span>${d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}</div>`).join('');
  const hbars = (obj, color, empty) => {
    const e = Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const m = Math.max(1, ...e.map(x => x[1]));
    return e.length ? e.map(([k, v]) => `<div class="hbar"><span title="${esc(k)}">${esc(k)}</span><div class="track"><div class="fill" style="width:${v / m * 100}%;background:${color}"></div></div><b>${v}</b></div>`).join('') : `<p class="faint" style="font-size:13px">${empty}</p>`;
  };
  const mc = {}; P.filter(p => p.crmStage !== 'closed' && p.cardMachine).forEach(p => mc[p.cardMachine] = (mc[p.cardMachine] || 0) + 1);
  $('#machines').innerHTML = hbars(mc, 'var(--ink-2)', 'Registre a maquininha nas visitas para ver de quem você está tirando clientes.');
  const lr = {}; P.filter(p => p.crmStage === 'rejected').forEach(p => { const r = S.extras[p.id]?.lostReason || 'Não informado'; lr[r] = (lr[r] || 0) + 1; });
  $('#lostReasons').innerHTML = hbars(lr, 'var(--lost)', 'Nenhuma perda registrada.');
  const ws = {}; P.filter(p => p.crmStage === 'closed').forEach(p => { const n = segName(p); ws[n] = (ws[n] || 0) + 1; });
  $('#wonSeg').innerHTML = hbars(ws, 'var(--won)', 'Nenhum cliente fechado ainda.');
  const cs = {};
  P.forEach(p => { if (!(p.visited || p.crmStage !== 'lead')) return; const n = segName(p); cs[n] ||= [0, 0]; cs[n][0]++; if (p.crmStage === 'closed') cs[n][1]++; });
  const conv2 = Object.fromEntries(Object.entries(cs).filter(([, v]) => v[0] >= 3).map(([k, v]) => [k + ` (${v[1]}/${v[0]})`, Math.round(v[1] / v[0] * 100)]));
  $('#convSeg').innerHTML = hbars(conv2, 'var(--brand)', 'Precisa de pelo menos 3 visitas por segmento.').replace(/<b>(\d+)<\/b>/g, '<b>$1%</b>');
}

/* =========================================================
   FILTROS (popover)
   ========================================================= */
function renderFilterPop() {
  const b = S.places;
  const cityCount = {}; b.forEach(p => { cityCount[p.city] = (cityCount[p.city] || 0) + 1; });
  $('#fCity').innerHTML = Object.entries(CITIES).filter(([k]) => cityCount[k]).map(([k, c]) =>
    `<button class="chip ${S.city.has(k) ? 'on' : ''}" data-t="city" data-v="${k}"><i class="ri-building-2-line"></i>${c.n} <b>${cityCount[k].toLocaleString('pt-BR')}</b></button>`).join('');
  const segCount = {}; b.forEach(p => { segCount[p.commercialSegment] = (segCount[p.commercialSegment] || 0) + 1; if (p.commercialSegment !== 'moto_eletrica' && inSeg(p, 'moto_eletrica')) segCount.moto_eletrica = (segCount.moto_eletrica || 0) + 1; });
  $('#fSeg').innerHTML = Object.entries(SEGMENTS).filter(([k]) => segCount[k]).map(([k, [n, i]]) => `<button class="chip ${S.seg.has(k) ? 'on' : ''}" data-t="seg" data-v="${k}"><i class="${i}"></i>${n} <b>${segCount[k]}</b></button>`).join('');
  // subtipos dos segmentos escolhidos
  $('#fSub').innerHTML = [...S.seg].filter(sg => SUBTYPES[sg]).map(sg => {
    const c = {}; b.forEach(p => { if (inSeg(p, sg)) { const k = subOf(p, sg); c[k] = (c[k] || 0) + 1; } });
    const opts = [...SUBTYPES[sg].map(x => [x[0], x[1]]), ['outros', 'Outros']].filter(([k]) => c[k]);
    return `<div class="subbox"><div class="subh"><i class="${SEGMENTS[sg][1]}"></i>Tipo de ${esc(SEGMENTS[sg][0])}</div><div class="chips">${opts.map(([k, n]) =>
      `<button class="chip ${S.sub.has(sg + ':' + k) ? 'on' : ''}" data-t="sub" data-v="${sg}:${k}">${esc(n)} <b>${c[k].toLocaleString('pt-BR')}</b></button>`).join('')}</div></div>`;
  }).join('');
  // grade de meses de abertura
  const porMes = {}; b.forEach(p => { const k = ymOf(p); if (k) porMes[k] = (porMes[k] || 0) + 1; });
  const anos = Object.keys(porMes).map(k => +k.slice(0, 4)), anoMax = new Date().getFullYear(), anoMin = Math.max(Math.min(...anos), anoMax - 30);
  S.monthYear = Math.min(anoMax, Math.max(anoMin, S.monthYear));
  const y = S.monthYear, nSel = [...S.months].reduce((t, k) => t + (porMes[k] || 0), 0);
  const quick = [[3, 'Últimos 3 meses'], [6, 'Últimos 6'], [12, 'Últimos 12']].map(([n, t]) => {
    const ks = lastMonths(n), on = S.months.size === n && ks.every(k => S.months.has(k));
    return `<button class="chip ${on ? 'on' : ''}" data-mq="${n}">${t}</button>`; }).join('');
  $('#fOpened').innerHTML = `<div class="mq">${quick}</div>
    <div class="mpick">
      <div class="mhead"><button class="mnav" data-my="-1" ${y <= anoMin ? 'disabled' : ''} aria-label="Ano anterior"><i class="ri-arrow-left-s-line"></i></button>
        <b>${y}</b><button class="mnav" data-my="1" ${y >= anoMax ? 'disabled' : ''} aria-label="Próximo ano"><i class="ri-arrow-right-s-line"></i></button></div>
      <div class="mgrid">${MES.map((m, i) => { const k = y + '-' + String(i + 1).padStart(2, '0'), c = porMes[k] || 0;
        return `<button class="mcell ${S.months.has(k) ? 'on' : ''}" data-ym="${k}" ${c ? '' : 'disabled'}><span>${m}</span><small>${c ? c.toLocaleString('pt-BR') : '–'}</small></button>`; }).join('')}</div>
    </div>`;
  $('#fOpenedHint').innerHTML = S.months.size ? `<b>${nSel.toLocaleString('pt-BR')}</b> empresas abertas em ${monthsLabel()} · <a href="#" data-mclear>limpar</a>` : 'Toque nos meses para ver só as empresas abertas neles.';
  $('#fMac').innerHTML = [...MACHINES, 'Não informado'].map(m => `<button class="chip ${S.mac.has(m) ? 'on' : ''}" data-t="mac" data-v="${esc(m)}">${esc(m)}</button>`).join('');
  $('#fSrc').innerHTML = [['google', 'Só Google'], ['cnpj', 'Só Receita'], ['both', 'Google + Receita']].map(([k, n]) => `<button class="chip ${S.src.has(k) ? 'on' : ''}" data-t="src" data-v="${k}">${n}</button>`).join('');
  const cnt = (fn) => { const o = {}; b.forEach(p => { const k = fn(p); if (k) o[k] = (o[k] || 0) + 1; }); return o; };
  const chips = (t, list, counts) => list.filter(([k]) => counts[k]).map(([k, n]) => `<button class="chip ${S[t].has(k) ? 'on' : ''}" data-t="${t}" data-v="${k}">${n} <b>${counts[k].toLocaleString('pt-BR')}</b></button>`).join('');
  $('#fPot').innerHTML = chips('pot', Object.entries(POT).map(([k, [n, c]]) => [k, `<i class="dotc" style="background:${c}"></i>${n}`]), cnt(p => p._pot?.lvl));
  $('#fCap').innerHTML = chips('cap', [...CAPITAL_RANGES.map(r => [r[0], r[1]]), ['cx', 'Não informado']], cnt(p => p.isFromCnpj ? capBand(p) : null));
  $('#fPorte').innerHTML = chips('porte', PORTES, cnt(p => PORTE_KEY(p.porte)));
  $('#fAge').innerHTML = chips('age', AGES.map(r => [r[0], r[1]]), cnt(p => { const a = companyAge(p); return a == null ? null : (AGES.find(r => a >= r[2] && a < r[3]) || [])[0]; }));
  $('#fExact').checked = S.onlyExact;
  $('#fChains').checked = S.hideChains; $('#fGhost').checked = S.hideGhost; $('#fWa').checked = S.onlyWa; $('#fHigh').checked = S.onlyHigh;
  $('#fCount').textContent = byStage(base(), S.stage).length.toLocaleString('pt-BR');
}
// Cidade escolhida: o mapa vai até ela; o raio (contado a partir de você) só vale se você estiver nela
function cityChanged() {
  savePrefs();
  const ks = [...S.city];
  if (!ks.length || !map) return;
  if (S.radius && !ks.includes(cityFromCoords(S.me[0], S.me[1]))) { S.radius = null; savePrefs(); toast('Raio desligado: você está fora da cidade escolhida.', 'ri-information-line'); }
  map.stop(); // troca rápida de cidade: cancela a animação anterior
  if (ks.length === 1) map.flyTo(CITIES[ks[0]].c, 14, { duration: .6 });
  else map.flyToBounds(ks.map(k => CITIES[k].c), { padding: [60, 60], duration: .6 });
}
function resetFilters() {
  S.city.clear(); S.seg.clear(); S.sub.clear(); S.months.clear(); S.mac.clear(); S.src.clear(); S.cap.clear(); S.pot.clear(); S.porte.clear(); S.age.clear();
  S.hideChains = true; S.hideGhost = false; S.onlyWa = false; S.onlyHigh = false; S.onlyRoute = false; S.onlyExact = false;
  S.q = ''; $('#search').value = '';
  renderAll();
}
function placePop(pop, anchor) {
  if (window.innerWidth <= 900 || !anchor) return;
  const r = anchor.getBoundingClientRect();
  pop.style.top = Math.min(r.bottom + 8, window.innerHeight - 300) + 'px';
  if (pop.id === 'smartPop') { pop.style.left = 'auto'; pop.style.right = (window.innerWidth - r.left + 8) + 'px'; pop.style.top = r.top + 'px'; }
  else pop.style.left = r.left + 'px';
}
function closePops() { $$('.pop.open').forEach(p => p.classList.remove('open')); }

/* =========================================================
   MODAL: NOVO / EDITAR LOCAL
   ========================================================= */
function openPlaceModal(id, latlng) {
  const p = id ? S.byId.get(id) : null;
  $('#pmTitle').textContent = p ? 'Editar local' : 'Novo local';
  $('#pmId').value = p ? p.id : '';
  $('#pmName').value = p?.name || '';
  $('#pmSeg').innerHTML = Object.entries(SEGMENTS).map(([k, [n]]) => `<option value="${k}" ${p?.commercialSegment === k ? 'selected' : ''}>${n}</option>`).join('');
  if (!p) $('#pmSeg').value = 'outro';
  $('#pmMachine').innerHTML = '<option value="">Não informado</option>' + MACHINES.map(m => `<option ${p?.cardMachine === m ? 'selected' : ''}>${m}</option>`).join('');
  $('#pmAddr').value = p?.address || '';
  const ll = p ? [p.lat, p.lng] : latlng ? [latlng.lat, latlng.lng] : (S.meReal ? S.me : ['', '']);
  $('#pmLat').value = ll[0] === '' ? '' : Number(ll[0]).toFixed(6);
  $('#pmLng').value = ll[1] === '' ? '' : Number(ll[1]).toFixed(6);
  $('#pmPhone').value = p?.phone || '';
  $('#pmWa').value = p?.whatsapp || '';
  $('#pmDesc').value = p?.description || '';
  $('#placeModal').classList.add('open');
  setTimeout(() => $('#pmName').focus(), 50);
  if (!p && latlng) reverseGeocode(latlng.lat, latlng.lng);
}
async function geocode() {
  const q = $('#pmAddr').value.trim(); if (!q) return toast('Digite o endereço primeiro.', 'ri-information-line');
  $('#pmGeo').disabled = true;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(Object.values(CITIES).some(c => norm(q).includes(norm(c.n))) ? q : q + `, ${CITIES[[...S.city][0] || cityFromCoords(S.me[0], S.me[1]) || 'franca'].n} - SP`)}`, { headers: { 'Accept-Language': 'pt-BR' } });
    const j = await r.json();
    if (j[0]) { $('#pmLat').value = (+j[0].lat).toFixed(6); $('#pmLng').value = (+j[0].lon).toFixed(6); toast('Coordenadas encontradas.'); map.setView([+j[0].lat, +j[0].lon], 17); }
    else toast('Endereço não encontrado. Clique com o botão direito no mapa para marcar o ponto.', 'ri-error-warning-line');
  } catch (e) { toast('Falha ao buscar o endereço.', 'ri-error-warning-line'); }
  $('#pmGeo').disabled = false;
}
async function reverseGeocode(lat, lng) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`, { headers: { 'Accept-Language': 'pt-BR' } });
    const j = await r.json();
    if (j.display_name && !$('#pmAddr').value) $('#pmAddr').value = j.display_name.split(',').slice(0, 4).join(',').trim();
  } catch (e) { /* opcional */ }
}
function savePlaceForm(e) {
  e.preventDefault();
  const id = $('#pmId').value;
  const lat = parseFloat($('#pmLat').value), lng = parseFloat($('#pmLng').value);
  if (!isFinite(lat) || !isFinite(lng)) return toast('Informe latitude e longitude (ou use Localizar).', 'ri-error-warning-line');
  const seg = $('#pmSeg').value;
  const data = {
    name: $('#pmName').value.trim(), commercialSegment: seg, category: SEG_CATEGORY[seg] || 'comercio', subCategory: SEGMENTS[seg][0],
    cardMachine: $('#pmMachine').value, address: $('#pmAddr').value.trim(), lat, lng,
    phone: $('#pmPhone').value.trim(), whatsapp: $('#pmWa').value.replace(/\D/g, ''), description: $('#pmDesc').value.trim()
  };
  let p;
  if (id && S.byId.get(id).commercialSegment !== seg) ex(id).segManual = true;
  if (id) { p = S.byId.get(id); Object.assign(p, data); addEvent(p, { type: 'info', txt: 'Cadastro editado' }); }
  else {
    p = { id: 'custom_' + Date.now(), isFromGoogle: false, isFromCnpj: false, crmStage: 'lead', visited: false, tags: ['Cadastro manual'], createdAt: new Date().toISOString(), ...data };
    S.places.push(p); S.byId.set(p.id, p);
    addEvent(p, { type: 'create', txt: 'Local cadastrado manualmente' });
  }
  $('#placeModal').classList.remove('open');
  commit(p);
  select(p.id);
  toast(id ? 'Local atualizado.' : 'Local cadastrado.');
}

/* =========================================================
   TOPO, USUÁRIO, NAVEGAÇÃO
   ========================================================= */
function renderTop() {
  const due = S.places.filter(p => p.followUpDate && dayDiff(p.followUpDate) <= 0 && p.crmStage !== 'closed');
  const late = due.some(p => dayDiff(p.followUpDate) < 0);
  $('#todayFu').textContent = due.length;
  $('#todayFuPill').classList.toggle('late', late);
  $('#agendaDot').textContent = due.length; $('#agendaDot').hidden = !due.length;
  const v = visitDays().get(todayStr())?.size || 0;
  $('#visitsToday').textContent = v; $('#visitsGoal').textContent = S.goal;
  $('#visitsMeter').style.width = Math.min(100, v / S.goal * 100) + '%';
}
function renderUser() {
  const u = S.user;
  const ini = u ? (u.email || '?').slice(0, 2).toUpperCase() : 'L';
  $('#avatar').childNodes[0].nodeValue = ini; $('#avatar2').textContent = ini;
  $('#userEmail').textContent = u ? u.email : 'Modo local';
  const roles = { master: 'Administrador master', supervisor: 'Supervisor', agent: 'Vendedor' };
  $('#userRole').textContent = u ? (roles[S.role] || 'Conectado à nuvem') : 'Sem login · dados só neste aparelho';
  $('#mAdmin').hidden = !(u && window.CloudSync && (CloudSync.isAdmin(u) || S.role === 'master'));
  Cloud.setDot(Cloud.on ? 'on' : '');
  $('#mMigrNote').hidden = !(Cloud.on && Cloud.extrasCols === false);
}
const TITLES = { map: 'Mapa & Leads', pipeline: 'Funil de vendas', agenda: 'Agenda', routes: 'Rotas salvas', dash: 'Desempenho' };
let curView = 'map';
function go(v) {
  curView = v;
  $$('.nav-btn[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  $$('.view').forEach(s => s.classList.toggle('active', s.id === 'view-' + v));
  $('#viewTitle').textContent = TITLES[v];
  closePops();
  renderAll();
  if (v === 'map') setTimeout(() => map.invalidateSize(), 50);
}
function renderAll() {
  if (!S.ready) return;
  savePrefs(); // toda troca de filtro passa por aqui
  const b = base();
  renderSeg(b); renderChips(); renderRadius();
  if (curView === 'map') renderList();
  renderRoute(); renderTop();
  if (curView === 'pipeline') renderBoard();
  if (curView === 'agenda') renderAgenda();
  if (curView === 'routes') renderRoutes();
  if (curView === 'dash') renderDash();
  if (S.sel && $('#detail').classList.contains('open')) {
    const p = S.byId.get(S.sel);
    if (p) { const scroll = $('#detail .d-body')?.scrollTop || 0; renderDetail(p); const db = $('#detail .d-body'); if (db) db.scrollTop = scroll; }
    else closeDetail();
  }
  if ($('#filtersPop').classList.contains('open')) renderFilterPop();
}

/* =========================================================
   EVENTOS
   ========================================================= */
function bind() {
  $$('.nav-btn[data-view]').forEach(b => b.onclick = () => go(b.dataset.view));
  $('#themeBtn').onclick = () => {
    const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('citymap_v2_theme', d.dataset.theme);
    $('#themeBtn i').className = d.dataset.theme === 'dark' ? 'ri-sun-line' : 'ri-moon-line';
  };
  $('#themeBtn i').className = document.documentElement.dataset.theme === 'dark' ? 'ri-sun-line' : 'ri-moon-line';

  const onSearch = debounce(() => { S.listLimit = 80; renderAll(); }, 160);
  $('#search').addEventListener('input', e => { S.q = e.target.value; onSearch(); });
  $('#search').addEventListener('keydown', e => { if (e.key === 'Enter' && lastList[0]) { if (curView !== 'map') go('map'); select(lastList[0].id); } });
  document.addEventListener('keydown', e => {
    const tag = document.activeElement?.tagName;
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) { e.preventDefault(); $('#search').focus(); }
    if (e.key === 'Escape') {
      if ($('#placeModal').classList.contains('open')) $('#placeModal').classList.remove('open');
      else if ($('.pop.open')) closePops();
      else closeDetail();
    }
  });

  $('#sort').value = S.sort;
  $('#sort').onchange = e => { S.sort = e.target.value; savePrefs(); renderList(); };
  $('#stageSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.stage = b.dataset.k; S.listLimit = 80; if (S.stage === 'fu' && S.sort === 'score') { S.sort = 'fu'; $('#sort').value = 'fu'; } savePrefs(); renderAll(); $('#list').scrollTop = 0; };
  $('#quickChips').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'openFilters') { const pop = $('#filtersPop'); const open = !pop.classList.contains('open'); closePops(); if (open) { renderFilterPop(); placePop(pop, b); pop.classList.add('open'); } return; }
    if (b.dataset.flag === 'onlyRoute') { S.onlyRoute = !S.onlyRoute; }
    if (b.dataset.add) { const [t, v] = b.dataset.add.split('|'); S[t].add(v); }
    if (b.dataset.eletricas !== undefined) { S.seg.add('moto_eletrica'); S.sub.add('moto_eletrica:confirmada'); S.sub.add('moto_eletrica:provavel'); }
    if (b.dataset.rm) {
      const [t, v] = b.dataset.rm.split('|');
      if (t === 'flag') S[v] = v === 'hideChains';
      else if (t === 'opened') S.months.clear();
      else { S[t].delete(v); if (t === 'seg') [...S.sub].forEach(k => k.startsWith(v + ':') && S.sub.delete(k)); if (t === 'city') savePrefs(); }
    }
    S.listLimit = 80; renderAll();
  };
  $('#filtersPop').addEventListener('click', e => {
    const b = e.target.closest('.chip[data-t]');
    if (b) {
      const s = S[b.dataset.t], v = b.dataset.v;
      if (s.has(v)) { s.delete(v); if (b.dataset.t === 'seg') [...S.sub].forEach(k => k.startsWith(v + ':') && S.sub.delete(k)); } else s.add(v);
      if (b.dataset.t === 'city') cityChanged();
      S.listLimit = 80; renderAll(); return;
    }
    const ym = e.target.closest('[data-ym]'), my = e.target.closest('[data-my]'), mq = e.target.closest('[data-mq]'), mc = e.target.closest('[data-mclear]');
    if (my) { S.monthYear += +my.dataset.my; renderFilterPop(); return; }
    if (mc) { e.preventDefault(); S.months.clear(); S.listLimit = 80; renderAll(); return; }
    if (ym) { const k = ym.dataset.ym; S.months.has(k) ? S.months.delete(k) : S.months.add(k); }
    if (mq) { const ks = lastMonths(+mq.dataset.mq), on = S.months.size === ks.length && ks.every(k => S.months.has(k)); S.months = new Set(on ? [] : ks); S.monthYear = new Date().getFullYear(); }
    if (ym || mq) { newestFirst(); S.listLimit = 80; renderAll(); }
  });
  // ao filtrar por data de abertura, a lista passa a mostrar as mais novas primeiro
  function newestFirst() { if (S.months.size && S.sort === 'score') { S.sort = 'newest'; $('#sort').value = 'newest'; savePrefs(); } }
  [['#fChains', 'hideChains'], ['#fGhost', 'hideGhost'], ['#fWa', 'onlyWa'], ['#fHigh', 'onlyHigh'], ['#fExact', 'onlyExact']].forEach(([sel, k]) => $(sel).onchange = e => { S[k] = e.target.checked; renderAll(); });
  $('#fReset').onclick = () => resetFilters();
  $('#fClose').onclick = () => closePops();
  $('#fX').onclick = () => closePops();
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('.pop') && !e.target.closest('#openFilters,#smartBtn,#userBtn')) closePops();
  });

  $('#mapMode').onclick = e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    S.mapAll = b.dataset.m === 'all'; savePrefs(); renderList();
  };
  $('#radiusCtl').onclick = e => {
    const ctl = $('#radiusCtl');
    // No celular o raio fica recolhido (só o valor atual); o primeiro toque abre as opções.
    if (isMobile() && !ctl.classList.contains('open')) { ctl.classList.add('open'); return; }
    ctl.classList.remove('open');
    const b = e.target.closest('button'); if (!b) return;
    S.radius = b.dataset.r === 'null' ? null : +b.dataset.r; S.listLimit = 80; savePrefs(); renderAll();
    if (radiusCircle) map.fitBounds(radiusCircle.getBounds(), { padding: [30, 30] });
    if (S.radius && !S.meReal) toast('Sem GPS: o raio é medido a partir do centro da cidade.', 'ri-information-line');
  };
  $('#list').onclick = e => {
    const a = e.target.closest('[data-act]');
    if (a) { if (a.dataset.act === 'more') { S.listLimit += 80; renderList(); } if (a.dataset.act === 'clearRadius') { S.radius = null; savePrefs(); renderAll(); } if (a.dataset.act === 'resetFilters') resetFilters(); return; }
    const c = e.target.closest('.card'); if (c) select(c.dataset.id);
  };
  $('#locBtn').onclick = () => { if (S.meReal) map.flyTo(S.me, 17); else { toast('Aguardando o GPS… verifique a permissão de localização.', 'ri-information-line'); startGps(); } };
  $('#tileBtn').onclick = () => { map.removeLayer(tiles[curTile]); curTile = curTile === 'base' ? 'sat' : 'base'; tiles[curTile].addTo(map); $('#tileBtn').classList.toggle('on', curTile === 'sat'); };
  $('#addBtn').onclick = () => openPlaceModal(null, map.getCenter());
  $('#smartBtn').onclick = e => { const pop = $('#smartPop'); const open = !pop.classList.contains('open'); closePops(); if (open) { placePop(pop, e.currentTarget); pop.classList.add('open'); } };
  ['#smStatus', '#smQty', '#smDist'].forEach(sel => $(sel).onclick = e => {
    const b = e.target.closest('.chip'); if (!b) return;
    if (sel === '#smStatus') b.classList.toggle('on');
    else { $$(sel + ' .chip').forEach(x => x.classList.remove('on')); b.classList.add('on'); }
  });
  $('#smGo').onclick = smartRoute;
  $('#smCancel').onclick = closePops;

  $('#rbOpt').onclick = () => { const before = routeLen(S.route); optimize(); routeChanged(); toast(`Ordem otimizada: ${before.toFixed(1)} → ${routeLen(S.route).toFixed(1)} km em linha reta.`); };
  $('#rbSave').onclick = saveRoute;
  $('#rbGo').onclick = () => openInGoogleMaps();
  $('#rbClear').onclick = () => { S.route = []; S.routeName = ''; S.onlyRoute = false; routeChanged(); };

  // Painel do lead
  $('#detail').addEventListener('click', e => {
    const p = S.byId.get(S.sel); if (!p) return;
    const t = e.target.closest('button,a'); if (!t) return;
    if (t.dataset.stage) return setStage(p, t.dataset.stage);
    if (t.dataset.lost) { const r = t.dataset.lost; ex(p.id).lostReason = r; addEvent(p, { type: 'lost_reason', txt: 'Motivo da perda: ' + r }); saveExtras(); return commit(p); }
    if (t.dataset.fu) {
      if (t.dataset.fu === 'done') return setFollowUp(p, null);
      const [d, tm] = t.dataset.fu.split('|'); setFollowUp(p, addDays(+d), tm); return toast('Retorno agendado: ' + fuLabel(p), 'ri-alarm-line');
    }
    const a = t.dataset.act; if (!a) return;
    if (a === 'close') return closeDetail();
    if (a === 'edit') return openPlaceModal(p.id);
    if (a === 'route') return toggleRoute(p.id);
    if (a === 'checkin') return checkIn(p);
    if (a === 'note') return addNote(p);
    if (a === 'wa') { addEvent(p, { type: 'whatsapp', txt: 'Mensagem de WhatsApp iniciada' }); setTimeout(() => commit(p, { skipCloud: true }), 0); }
    if (a === 'call') { addEvent(p, { type: 'call', txt: 'Ligação iniciada' }); setTimeout(() => commit(p, { skipCloud: true }), 0); }
  });
  $('#detail').addEventListener('keydown', e => { if (e.target.id === 'noteIn' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); const p = S.byId.get(S.sel); if (p) addNote(p); } });
  $('#detail').addEventListener('change', e => {
    const p = S.byId.get(S.sel); if (!p) return;
    const el = e.target;
    if (el.dataset.f === 'machine') { const prev = p.cardMachine; p.cardMachine = el.value; addEvent(p, { type: 'card_machine_update', txt: `Maquininha: ${prev || 'não informado'} → ${el.value || 'não informado'}`, prev, next: el.value }); commit(p); }
    if (el.dataset.f === 'tpv') { const v = +el.value; if (v) ex(p.id).tpv = v; else if (S.extras[p.id]) delete S.extras[p.id].tpv; saveExtras(); commit(p); }
    if (el.hasAttribute('data-fu-date')) { if (el.value) setFollowUp(p, el.value, $('#detail [data-fu-time]').value || '10:00'); else setFollowUp(p, null); }
    if (el.hasAttribute('data-fu-time') && p.followUpDate) { p.followUpTime = el.value; commit(p); }
  });

  // Funil: arrastar e soltar
  let dragId = null;
  const board = $('#board');
  board.addEventListener('dragstart', e => { const c = e.target.closest('.kcard'); if (!c) return; dragId = c.dataset.id; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
  board.addEventListener('dragend', e => { e.target.closest('.kcard')?.classList.remove('dragging'); $$('.col').forEach(c => c.classList.remove('over')); });
  board.addEventListener('dragover', e => { const col = e.target.closest('.col'); if (!col) return; e.preventDefault(); $$('.col').forEach(c => c.classList.toggle('over', c === col)); });
  board.addEventListener('drop', e => { e.preventDefault(); const col = e.target.closest('.col'); $$('.col').forEach(c => c.classList.remove('over')); if (!col || !dragId) return; const p = S.byId.get(dragId); dragId = null; if (p) setStage(p, col.dataset.stage); });
  board.addEventListener('click', e => { const c = e.target.closest('.kcard'); if (c) { go('map'); select(c.dataset.id); } });

  // Agenda
  $('#agenda').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.open) { go('map'); select(b.dataset.open); }
    if (b.dataset.addroute) { if (!S.route.includes(b.dataset.addroute)) { S.route.push(b.dataset.addroute); routeChanged(); } toast('Adicionado à rota.', 'ri-route-line'); }
    if (b.dataset.done) { const p = S.byId.get(b.dataset.done); if (p) { setFollowUp(p, null); toast('Retorno concluído.'); } }
    if (b.dataset.routeall) {
      const f = b.dataset.routeall === 'late' ? d => d < 0 : d => d === 0;
      const ids = S.places.filter(p => p.followUpDate && f(dayDiff(p.followUpDate))).map(p => p.id);
      S.route = [...new Set([...S.route, ...ids])]; optimize(); S.onlyRoute = true; go('map'); routeChanged();
      map.fitBounds(L.latLngBounds([S.me, ...S.route.map(stopPos)]), { padding: [60, 60] });
    }
  });
  $('#todayFuPill').onclick = () => go('agenda');
  $('#visitsPill').onclick = () => setGoal();

  // Rotas salvas
  $('#routesList').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.load) loadRoute(b.dataset.load);
    if (b.dataset.gmaps) loadRoute(b.dataset.gmaps, true);
    if (b.dataset.del && confirm('Excluir esta rota salva?')) { writeJSON(ROUTES_KEY, getRoutes().filter(r => r.id !== b.dataset.del)); renderRoutes(); toast('Rota excluída.'); }
  });

  // Modal de local
  $('#placeForm').addEventListener('submit', savePlaceForm);
  $('#placeModal').addEventListener('click', e => { if (e.target.id === 'placeModal' || e.target.closest('[data-close]')) $('#placeModal').classList.remove('open'); });
  $('#pmGeo').onclick = geocode;

  // Menu do usuário
  $('#userBtn').onclick = () => { const m = $('#userMenu'); const open = !m.classList.contains('open'); closePops(); if (open) m.classList.add('open'); };
  $('#mSyncDown').onclick = () => { closePops(); Cloud.pull(true); };
  $('#mSyncUp').onclick = () => { closePops(); Cloud.push(); };
  $('#mExport').onclick = () => { closePops(); exportBackup(); };
  $('#mGoal').onclick = () => { closePops(); setGoal(); };
  $('#mLogout').onclick = async () => {
    closePops();
    try { if (window.CloudSync) await CloudSync.logout(); } catch (e) { /* segue */ }
    localStorage.removeItem(STORAGE_KEY);
    location.href = 'login.html';
  };

  // Mobile: gaveta da lista — arrasta pelo puxador até a altura que quiser (fica salva) e o X fecha de vez.
  const lp = $('#listPanel'), vm = $('#view-map'), SHEET_KEY = 'citymap_v2_sheet', MINI_H = 84;
  const sheetMax = () => vm.clientHeight - 6;
  function setSheet(h, { save = true, anim = true } = {}) {
    if (!isMobile()) return;
    h = Math.round(Math.max(MINI_H, Math.min(sheetMax(), h)));
    lp.style.transition = anim ? '' : 'none';
    lp.style.height = h + 'px';
    vm.style.setProperty('--sheet', (lp.classList.contains('closed') ? 0 : h) + 'px');
    lp.classList.toggle('mini', h <= MINI_H + 16);
    lp.classList.toggle('full', h >= sheetMax() - 8);
    if (save) localStorage.setItem(SHEET_KEY, JSON.stringify({ h: h / vm.clientHeight, closed: lp.classList.contains('closed') }));
    setTimeout(() => map.invalidateSize(), 260);
  }
  function closeSheet(closed) {
    lp.classList.toggle('closed', closed);
    $('#sheetOpen').classList.toggle('show', closed);
    setSheet(parseFloat(lp.style.height) || MINI_H);
  }
  if (isMobile()) {
    const sv = readJSON(SHEET_KEY, null);
    setSheet(sv ? sv.h * vm.clientHeight : MINI_H, { save: false, anim: false });
    if (sv?.closed) closeSheet(true);
  }
  // arrastar: segue o dedo; ao soltar fica onde parou (encosta no mínimo ou na tela cheia quando chega perto)
  let drag = null;
  $('#grab').addEventListener('pointerdown', e => {
    if (!isMobile() || e.target.closest('#sheetClose')) return;
    drag = { y: e.clientY, h: lp.getBoundingClientRect().height, moved: false };
    $('#grab').setPointerCapture(e.pointerId);
    lp.style.transition = 'none';
  });
  $('#grab').addEventListener('pointermove', e => {
    if (!drag) return;
    const dy = drag.y - e.clientY;
    if (Math.abs(dy) > 4) drag.moved = true;
    if (drag.moved) setSheet(drag.h + dy, { save: false, anim: false });
  });
  const endDrag = e => {
    if (!drag) return;
    const d = drag; drag = null;
    let h = parseFloat(lp.style.height);
    if (!d.moved) h = h <= MINI_H + 16 ? vm.clientHeight * 0.45 : h >= sheetMax() - 8 ? MINI_H : sheetMax(); // toque: mini -> metade -> cheia -> mini
    else if (h < MINI_H + 50) h = MINI_H;
    else if (h > sheetMax() - 60) h = sheetMax();
    setSheet(h);
  };
  $('#grab').addEventListener('pointerup', endDrag);
  $('#grab').addEventListener('pointercancel', endDrag);
  $('#sheetClose').onclick = e => { e.stopPropagation(); closeSheet(true); };
  $('#sheetOpen').onclick = () => { closeSheet(false); if (lp.classList.contains('mini')) setSheet(vm.clientHeight * 0.45); };
  map.on('dragstart', () => { if (isMobile()) $('#radiusCtl').classList.remove('open'); });
  map.on('click', () => { if (isMobile()) $('#radiusCtl').classList.remove('open'); });
  lp.addEventListener('click', e => { if (e.target.closest('.list-head') && lp.classList.contains('mini')) setSheet(vm.clientHeight * 0.45); });
  window.addEventListener('resize', debounce(() => {
    if (!isMobile()) { lp.style.height = ''; lp.classList.remove('mini', 'full', 'closed'); vm.style.removeProperty('--sheet'); $('#sheetOpen').classList.remove('show'); }
    else setSheet(parseFloat(lp.style.height) || MINI_H, { save: false, anim: false });
  }, 150));

  window.addEventListener('resize', debounce(() => map.invalidateSize(), 200));
  setInterval(() => { if (curView === 'map') renderTop(); }, 60000);
}
function addNote(p) {
  const v = $('#noteIn').value.trim(); if (!v) return;
  addEvent(p, { type: 'note_added', txt: 'Anotação', body: v });
  commit(p, { skipCloud: true });
  toast('Anotação salva no histórico.');
}
function setGoal() {
  const v = prompt('Meta diária de visitas:', S.goal);
  const n = parseInt(v, 10);
  if (n > 0 && n < 200) { S.goal = n; savePrefs(); renderAll(); }
}
function exportBackup() {
  const data = { exportedAt: new Date().toISOString(), version: 'v2', places: S.places.filter(p => S.touched.has(p.id) || !S.defaultsIds.has(p.id) && !String(p.id).startsWith('cnpj_')).map(p => Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith('_')))), extras: S.extras, routes: getRoutes() };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `citymap-backup-${todayStr()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Backup exportado (${data.places.length} locais editados).`, 'ri-download-2-line');
}

/* =========================================================
   INICIALIZAÇÃO
   ========================================================= */
async function boot() {
  initMap();
  bind();
  if (readJSON(COORDS_KEY, null)) meMarker.addTo(map);
  try { await loadAll(); } catch (e) { console.error('Falha ao carregar base', e); toast('Erro ao carregar a base de dados.', 'ri-error-warning-line'); }
  S.ready = true;
  renderUser();
  renderAll();
  startGps();
  Cloud.init();
}
document.addEventListener('DOMContentLoaded', boot);
})();
