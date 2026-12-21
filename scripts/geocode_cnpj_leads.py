"""
=============================================================================
CITYMAP HUB - MOTOR DE GEOCODIFICAÇÃO DE CNPJS (todas as cidades de scripts/cidades.py)
=============================================================================
Corrige a localização de todos os CNPJs para suas coordenadas reais no mapa:
1. Cruza com os 2.384 estabelecimentos verificados do Google Maps por CEP/Rua.
2. Geocodifica novos endereços via API Photon / OpenStreetMap para Franca-SP.
3. Utiliza centroides de bairros como fallback inteligente.
4. Aplica micro-dispersão para CNPJs no mesmo prédio para evitar sobreposição total.
5. Salva lat/lng diretamente em data/cnpj-leads.json e data/cnpj-leads.js.
=============================================================================
"""

import os
import sys
import json
import re
import time
import unicodedata
from bairros import dist_m as bairro_dist
import cidades
import urllib.request
import urllib.parse
from collections import defaultdict

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLACES_PATH = os.path.join(BASE_DIR, "data", "default-places.json")
CNPJ_JSON_PATH = os.path.join(BASE_DIR, "data", "cnpj-leads.json")
CNPJ_JS_PATH = os.path.join(BASE_DIR, "data", "cnpj-leads.js")
CACHE_PATH = os.path.join(BASE_DIR, "data", "geocode-cache.json")

# Coordenadas reais de centroides dos bairros de Franca - SP
NEIGHBORHOOD_CENTROIDS = {
    "CENTRO": (-20.5386, -47.4009),
    "CIDADE NOVA": (-20.5310, -47.4080),
    "ESTACAO": (-20.5480, -47.4120),
    "BAIRRO DA ESTACAO": (-20.5480, -47.4120),
    "SAO JOSE": (-20.5450, -47.4020),
    "BAIRRO SAO JOSE": (-20.5450, -47.4020),
    "VILA APARECIDA": (-20.5360, -47.3910),
    "VILA SANTOS DUMONT": (-20.5420, -47.3820),
    "VILA CHICO JULIO": (-20.5220, -47.4110),
    "VILA NOVA": (-20.5250, -47.4050),
    "VILA SANTA CRUZ": (-20.5340, -47.4130),
    "PROLONGAMENTO VILA SANTA CRUZ": (-20.5340, -47.4150),
    "VILA INDUSTRIAL": (-20.5490, -47.4250),
    "PARQUE VICENTE LEPORACE I": (-20.4950, -47.4180),
    "PARQUE VICENTE LEPORACE": (-20.4950, -47.4180),
    "PARQUE LEPORACE": (-20.4950, -47.4180),
    "JARDIM PAULISTANO": (-20.5520, -47.3750),
    "SAO MIGUEL": (-20.5420, -47.4320),
    "JARDIM REDENTOR": (-20.5580, -47.3820),
    "JARDIM PIRATININGA": (-20.5590, -47.4050),
    "JARDIM PIRATININGA II": (-20.5620, -47.4070),
    "JARDIM VENEZA": (-20.5490, -47.4040),
    "RESIDENCIAL AMAZONAS": (-20.5650, -47.3920),
    "ESPLANADA PRIMO MENEGHETTI": (-20.5180, -47.3720),
    "PRIMO MENEGHETTI": (-20.5180, -47.3720),
    "JARDIM FRANCANO": (-20.5280, -47.4180),
    "RESIDENCIAL JARDIM VERA CRUZ": (-20.5530, -47.4280),
    "VERA CRUZ": (-20.5530, -47.4280),
    "SAO JOAQUIM": (-20.5210, -47.3990),
    "PARQUE PROGRESSO": (-20.5580, -47.3880),
    "JARDIM ALVORADA": (-20.5650, -47.3950),
    "JARDIM CAMBUI": (-20.4810, -47.4050),
    "JARDIM MARAMBAIA": (-20.4790, -47.4080),
    "JARDIM AEROPORTO": (-20.5750, -47.3680),
    "AEROPORTO": (-20.5750, -47.3680),
    "JARDIM PETRAGLIA": (-20.5180, -47.3820),
    "JARDIM PAINEIRAS": (-20.5120, -47.3910),
    "JARDIM PAINEIRA": (-20.5120, -47.3910),
    "JARDIM LUIZA": (-20.5050, -47.4020),
    "SANTO AGOSTINHO": (-20.5360, -47.3790),
    "JARDIM NOEMIA": (-20.5480, -47.3850),
    "PARQUE DAS ESMERALDAS": (-20.5390, -47.3680),
    "JARDIM PLANALTO": (-20.5290, -47.3880),
    "JARDIM DO EDEN": (-20.5150, -47.3700),
    "RESIDENCIAL SANTA BARBARA": (-20.5050, -47.3850),
    "VILA FORMOSA": (-20.5320, -47.3980),
    "JARDIM CONSOLACAO": (-20.5410, -47.3950),
    "JARDIM FLORIDA": (-20.5520, -47.3910),
    "RESIDENCIAL PARAISO": (-20.5500, -47.3980),
    "JARDIM DERMINIO": (-20.5280, -47.4120)
}

def is_within_franca(lat, lng):
    return -20.65 <= lat <= -20.42 and -47.50 <= lng <= -47.30

def clean_digits(val):
    return re.sub(r"\D", "", str(val or ""))

def norm_text(s):
    if not s:
        return ""
    norm = unicodedata.normalize('NFKD', str(s)).encode('ASCII', 'ignore').decode('utf-8').upper()
    norm = re.sub(r"[^A-Z0-9\s]", " ", norm)
    return " ".join(norm.split())

def norm_street(s):
    if not s:
        return ""
    norm = unicodedata.normalize('NFKD', str(s)).encode('ASCII', 'ignore').decode('utf-8').lower()
    norm = re.sub(r"\b(rua|avenida|av|r|doutor|dr|praca|travessa|rodovia|alameda|professora|prof|coronel|cel|padre|pe)\b", "", norm)
    return " ".join(re.sub(r"[^a-z0-9]", " ", norm).split())

NUMEROS = {"um": 1, "uma": 1, "dois": 2, "duas": 2, "tres": 3, "quatro": 4, "cinco": 5, "seis": 6, "sete": 7,
           "oito": 8, "nove": 9, "dez": 10, "onze": 11, "doze": 12, "treze": 13, "quatorze": 14, "catorze": 14,
           "quinze": 15, "dezesseis": 16, "dezasseis": 16, "dezessete": 17, "dezoito": 18, "dezenove": 19,
           "vinte": 20, "trinta": 30, "quarenta": 40, "cinquenta": 50, "sessenta": 60, "setenta": 70,
           "oitenta": 80, "noventa": 90, "cem": 100, "cento": 100, "duzentos": 200, "trezentos": 300}
TIPOS_RUA = {"rua": "rua", "r": "rua", "avenida": "av", "av": "av", "alameda": "al", "al": "al",
             "travessa": "tv", "tv": "tv", "praca": "pc", "pca": "pc", "rodovia": "rod", "estrada": "est", "viela": "vl"}


def rua_numerada(s):
    """'RUA 04' / 'Rua Quatro' -> 'rua:4'; 'Avenida Vinte e Dois-A' -> 'av:22a'; 'Avenida I' -> 'av:i'.
    Nessas cidades (ex.: Orlândia) Rua 4, Avenida 4 e Alameda 4 são ruas diferentes. None se o nome não é só número/letra."""
    t = re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()).split()
    if len(t) < 2 or t[0] not in TIPOS_RUA:
        return None
    tipo, resto = TIPOS_RUA[t[0]], [x for x in t[1:] if x not in ("e", "de", "n", "no")]
    total, letras, viu_num = 0, "", False
    for x in resto:
        if x.isdigit():
            total += int(x); viu_num = True
        elif re.fullmatch(r"\d+[a-z]", x):
            total += int(x[:-1]); letras += x[-1]; viu_num = True
        elif x in NUMEROS:
            total += NUMEROS[x]; viu_num = True
        elif len(x) == 1:
            letras += x
        else:
            return None
    if not viu_num and not letras:
        return None
    return f"{tipo}:{total if viu_num else ''}{letras}"


class CNPJGeocoder:
    def __init__(self, chave="franca", places=None, cnpjs=None, cache=None):
        self.chave = chave
        self.cidade = cidades.get(chave)
        self.places = []
        self.cnpjs = []
        self.cache = {} if cache is None else cache
        self.rejected_matches = 0
        if cache is None:
            self.load_cache()
        if places is None:
            self.load_data()
        else:
            # só locais do Google e CNPJs desta cidade
            self.places = [p for p in places if p.get("lat") and p.get("lng")
                           and cidades.de_coordenada(float(p["lat"]), float(p["lng"])) == chave]
            self.cnpjs = cnpjs

    def dentro(self, lat, lng):
        return cidades.dentro(self.chave, lat, lng)

    def load_cache(self):
        if os.path.exists(CACHE_PATH):
            try:
                with open(CACHE_PATH, "r", encoding="utf-8") as f:
                    self.cache = json.load(f)
                print(f"✔ Cache de geocodificação carregado: {len(self.cache)} endereços em memória.")
            except Exception as e:
                print(f"Aviso ao carregar cache: {e}")

    def save_cache(self):
        try:
            with open(CACHE_PATH, "w", encoding="utf-8") as f:
                json.dump(dict(self.cache), f, ensure_ascii=False, indent=2)
        except Exception as e:
            print(f"Aviso ao salvar cache: {e}")

    def load_data(self):
        with open(PLACES_PATH, "r", encoding="utf-8") as f:
            self.places = json.load(f)
        with open(CNPJ_JSON_PATH, "r", encoding="utf-8") as f:
            self.cnpjs = json.load(f)
        print(f"✔ Carregados {len(self.places)} locais de referência e {len(self.cnpjs)} CNPJs para geocodificação.")

    # ------------------------------------------------------------------
    # Ruas: comparação tolerante a abreviações ("R. Mal. Deodoro" x "RUA MARECHAL DEODORO")
    # ------------------------------------------------------------------
    GENERIC_TOKENS = {"de", "da", "do", "das", "dos", "e", "y", "jardim", "vila", "parque", "marechal", "mal",
                      "presidente", "pres", "general", "gen", "major", "maj", "capitao", "cap", "comendador",
                      "com", "engenheiro", "eng", "conselheiro"}

    @classmethod
    def street_tokens(cls, s):
        k = rua_numerada(s)
        if k:
            return {k}
        return {t for t in norm_street(s).split() if len(t) >= 3 and t not in cls.GENERIC_TOKENS and not t.isdigit()}

    @classmethod
    def same_street(cls, a, b):
        ta, tb = cls.street_tokens(a), cls.street_tokens(b)
        if not ta or not tb:
            return False
        common = ta & tb
        small, big = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
        # Todas as palavras significativas do nome mais curto precisam aparecer no outro;
        # com uma palavra só ("Deodoro"), o outro nome pode ter no máximo duas.
        return bool(common) and common == small and (len(small) >= 2 or len(big) <= 2)

    @staticmethod
    def parse_place_address(addr):
        """Extrai (rua, número, cep) de 'Nome - R. Mal. Deodoro, 1746 - Centro, Franca - SP, 14400-440'."""
        cep_m = re.search(r"14\d{3}-?\d{3}", addr or "")
        cep = clean_digits(cep_m.group(0)) if cep_m else ""
        for pt in (addr or "").split(" - "):
            m = re.match(r"\s*(.+?),\s*(\d{1,5})\b", pt)
            if m and len(norm_street(m.group(1))) >= 3:
                return m.group(1), int(m.group(2)), cep
        return "", None, cep

    def build_reference_indexes(self):
        self.places_by_id = {p["id"]: p for p in self.places if p.get("id")}
        self.places_by_cep = defaultdict(list)   # cep -> [(num, lat, lng)]
        self.street_points = []                   # [(rua, num, lat, lng)]
        for p in self.places:
            lat, lng = p.get("lat"), p.get("lng")
            if not lat or not lng:
                continue
            street, num, cep = self.parse_place_address(p.get("address", ""))
            if cep:
                self.places_by_cep[cep].append((num, lat, lng))
            if street and num:
                self.street_points.append((street, num, lat, lng))
        import bairros as _bairros
        self.bairros = _bairros.Bairros(self.places, self.chave)
        print(f"✔ {len(self.bairros.centro)} bairros com centro conhecido")
        # Ruas do OpenStreetMap (data/osm/franca-osm.json): posiciona pelo número sem consultar serviços externos
        self.streets, self.refs_by_osm = None, defaultdict(list)
        try:
            import osm_streets
            self.streets = osm_streets.Streets(self.same_street, self.street_tokens, self.chave)
            for s, n, la, ln in self.street_points + self.streets.addr_points:
                nm = self.streets.find(s, (la, ln))  # ruas de mesmo nome: a que passa pelo próprio ponto
                if nm and n and self.dentro(la, ln):
                    self.refs_by_osm[nm].append((n, la, ln))
            print(f"✔ {len(self.streets.streets)} ruas do OpenStreetMap; {len(self.refs_by_osm)} com pontos de referência")
        except FileNotFoundError:
            print(f"⚠ Sem data/osm/{self.chave}-osm.json (rode: python scripts/osm_streets.py --baixar {self.chave})")

    def points_on_street(self, logr, perto_de=None):
        nm = self.streets.find(logr, perto_de) if self.streets else None
        if nm:
            return self.refs_by_osm.get(nm, [])
        return [(n, la, ln) for s, n, la, ln in self.street_points if self.same_street(logr, s)]

    def query_photon(self, query):
        """Retorna {lat, lng, street, housenumber} do primeiro resultado do Photon (com cache)."""
        key = "photon2|" + query.strip()
        if key in self.cache:
            return self.cache[key]
        url = f"https://photon.komoot.io/api/?q={urllib.parse.quote(query.strip())}&limit=1&lang=default"
        req = urllib.request.Request(url, headers={"User-Agent": "CityMapHub-Franca/2.1"})
        res = None
        for _ in range(2):
            try:
                with urllib.request.urlopen(req, timeout=10) as resp:
                    data = json.loads(resp.read().decode())
                feats = data.get("features", [])
                if feats:
                    pr = feats[0].get("properties", {})
                    lng, lat = feats[0]["geometry"]["coordinates"]
                    res = {"lat": lat, "lng": lng, "street": pr.get("street") or pr.get("name") or "",
                           "housenumber": pr.get("housenumber") or ""}
                break
            except Exception:
                time.sleep(1)
        time.sleep(0.35)  # uso educado do serviço público
        self.cache[key] = res
        return res

    _nomi_lock = None
    _nomi_last = 0.0

    def query_nominatim(self, street, num=None):
        """Busca estruturada no Nominatim (máx. 1 consulta/s, regra do serviço). Retorna {lat, lng, street, housenumber}."""
        key = f"nomi|{street}|{num or ''}" + ("" if self.chave == "franca" else f"|{self.chave}")
        if key in self.cache:
            return self.cache[key]
        import threading
        if CNPJGeocoder._nomi_lock is None:
            CNPJGeocoder._nomi_lock = threading.Lock()
        params = {"street": f"{num} {street}" if num else street, "city": self.cidade["nome"], "state": "SP",
                  "country": "Brasil", "format": "jsonv2", "addressdetails": "1", "limit": "1"}
        url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(url, headers={"User-Agent": "CityMapHub-Franca/2.1 (geocodificacao de leads)"})
        res, ok = None, False
        with CNPJGeocoder._nomi_lock:
            for _ in range(3):
                wait = 1.1 - (time.time() - CNPJGeocoder._nomi_last)
                if wait > 0:
                    time.sleep(wait)
                CNPJGeocoder._nomi_last = time.time()
                try:
                    with urllib.request.urlopen(req, timeout=15) as resp:
                        data = json.loads(resp.read().decode())
                    ok = True
                    if data:
                        a = data[0].get("address", {})
                        res = {"lat": float(data[0]["lat"]), "lng": float(data[0]["lon"]),
                               "street": a.get("road") or data[0].get("name") or "", "housenumber": a.get("house_number") or ""}
                    break
                except Exception:
                    time.sleep(3)
        if ok:  # só guarda no cache respostas reais (falha de rede não vira "não encontrado")
            self.cache[key] = res
        return res

    online = False  # --online: consulta o Nominatim (1/s) para o que não estiver no cache

    def lookup_osm(self, street, num=None, bairro=""):
        nome = self.cidade["nome"]
        r = self.cache.get("photon2|" + (f"{street}, {num}, {nome}, SP, Brasil" if num else f"{street}, {bairro}, {nome}, SP"))
        if r or not self.online:
            return r or self.cache.get(f"nomi|{street}|{num or ''}" + ("" if self.chave == "franca" else f"|{self.chave}"))
        return self.query_nominatim(street, num)

    LIMITE_BAIRRO_M = 2000  # posição a mais que isso do centro do bairro informado à Receita é descartada

    def geocode_record(self, record):
        """Tenta os métodos do mais preciso ao mais aproximado e só aceita uma posição
        que caia perto do bairro que a empresa informou à Receita."""
        bairro_c = self.bairros.get(record.get("bairro")) if self.bairros else None

        def perto(lat, lng):
            if not self.dentro(lat, lng):
                return False
            return bairro_c is None or bairro_dist(( lat, lng), bairro_c) <= self.LIMITE_BAIRRO_M

        for lat, lng, metodo in self._candidatos(record, bairro_c):
            if perto(lat, lng):
                return lat, lng, metodo
        if bairro_c:
            return bairro_c[0], bairro_c[1], "neighborhood_centroid"
        return self.cidade["centro"][0], self.cidade["centro"][1], "city_center_fallback"

    def _candidatos(self, record, bairro_c):
        logr = record.get("logradouro") or ""
        num_str = clean_digits(record.get("numero") or "")[:5]
        num = int(num_str) if num_str else None
        bairro = norm_text(record.get("bairro") or "")
        cep = clean_digits(record.get("cep") or "")

        # 1. Lead do Google Maps associado: só vale se for na MESMA rua (ou se o lead já tem este CNPJ)
        matched_id = record.get("matched_lead_id")
        if matched_id:
            lead = self.places_by_id.get(matched_id)
            lead_street = self.parse_place_address(lead.get("address", ""))[0] if lead else ""
            confirmed = lead and clean_digits(lead.get("cnpj")) == clean_digits(record.get("cnpj"))
            if lead and lead.get("lat") and lead.get("lng") and (confirmed or (logr and self.same_street(logr, lead_street))):
                yield lead["lat"], lead["lng"], "google_maps_match"
            else:
                record["matched_lead_id_rejeitado"] = matched_id
                record["matched_lead_id"] = None
                self.rejected_matches += 1

        on_street = self.points_on_street(logr, bairro_c) if logr else []
        if bairro_c:  # ruas de mesmo nome em outro bairro não servem de referência
            on_street = [it for it in on_street if bairro_dist((it[1], it[2]), bairro_c) <= 2500]

        # 2. Interpolação entre dois locais verificados da mesma rua (numeração abaixo e acima)
        if num and on_street:
            below = [it for it in on_street if it[0] <= num]
            above = [it for it in on_street if it[0] >= num]
            if below and above:
                lo = max(below, key=lambda it: it[0])
                hi = min(above, key=lambda it: it[0])
                if hi[0] - lo[0] <= 600:
                    t = 0 if hi[0] == lo[0] else (num - lo[0]) / (hi[0] - lo[0])
                    yield lo[1] + (hi[1] - lo[1]) * t, lo[2] + (hi[2] - lo[2]) * t, "street_number_interpolation"
            best = min(on_street, key=lambda it: abs(it[0] - num))
            if abs(best[0] - num) <= 60:
                yield best[1], best[2], "street_number_interpolation"

        cep_hint = None
        if cep in self.places_by_cep:
            items = self.places_by_cep[cep]
            cep_hint = (sum(i[1] for i in items) / len(items), sum(i[2] for i in items) / len(items))
            if bairro_c and bairro_dist(cep_hint, bairro_c) > 2500:
                cep_hint = None
        hint = cep_hint or bairro_c
        osm = self.streets.locate(logr, num, on_street, hint, bairro_c) if (self.streets and logr) else None
        if osm and osm[2] == "osm_street_calibrated":
            yield osm

        # 3. OpenStreetMap (cache do Photon/Nominatim) com número, conferindo a rua
        if logr and num:
            r = self.lookup_osm(logr, num)
            if r and r["housenumber"] and self.same_street(logr, r["street"]):
                yield r["lat"], r["lng"], "photon_exact_address"

        # 3b. Rua do OSM com 1 ponto conhecido, ou pela metragem + CEP (aproximados)
        if osm and osm[2] in ("osm_street_1ref", "osm_street_cep"):
            yield osm

        # 4. Mesmo CEP: o local verificado de numeração mais próxima (aproximado)
        if cep in self.places_by_cep:
            items = self.places_by_cep[cep]
            with_num = [it for it in items if it[0]]
            if num and with_num:
                best = min(with_num, key=lambda it: abs(it[0] - num))
                yield best[1], best[2], "cep_block_match"
            yield (sum(i[1] for i in items) / len(items), sum(i[2] for i in items) / len(items), "cep_block_match")

        # 5. Rua conhecida, número longe (aproximado)
        if on_street:
            best = min(on_street, key=lambda it: abs(it[0] - num)) if num else on_street[0]
            yield best[1], best[2], "street_point_match"

        # 6. Cache do Photon só com a rua e o bairro (aproximado)
        if logr:
            r = (self.lookup_osm(logr, num) if num else None) or self.lookup_osm(logr, None, bairro)
            if r and self.same_street(logr, r["street"]):
                yield r["lat"], r["lng"], "photon_street"

        # 6b. Rua certa sem número calibrado (aproximado)
        if osm and osm[2] == "osm_street_middle":
            yield osm

    BONS = {"google_maps_match", "street_number_interpolation", "osm_street_calibrated", "photon_exact_address", "osm_street_1ref"}

    def _cep_vizinho(self, results):
        """Quem ficou só no centro do bairro/cidade (rua que não existe no mapa, como loteamento novo)
        vai para perto dos vizinhos: CEPs 14408-214 -> 1440821x -> 144082xx (primeiro os bem localizados,
        depois os aproximados) e, por fim, a mediana das outras empresas do mesmo bairro."""
        ruins = ("city_center_fallback", "neighborhood_centroid")
        bons, quaisquer, por_bairro = defaultdict(list), defaultdict(list), defaultdict(list)
        for rec, (lat, lng, m) in zip(self.cnpjs, results):
            cep = clean_digits(rec.get("cep") or "")
            if m in ruins:
                continue
            if len(cep) == 8:
                for k in (7, 6):
                    (bons if m in self.BONS else quaisquer)[cep[:k]].append((lat, lng))
            if rec.get("bairro"):
                por_bairro[norm_text(rec["bairro"])].append((lat, lng))
        for cep, items in self.places_by_cep.items():
            for _, la, ln in items:
                for k in (7, 6):
                    bons[cep[:k]].append((la, ln))

        def mediana(pts):
            return (sorted(x for x, _ in pts)[len(pts) // 2], sorted(y for _, y in pts)[len(pts) // 2])

        out, n = [], 0
        for rec, res in zip(self.cnpjs, results):
            if res[2] in ruins:
                cep = clean_digits(rec.get("cep") or "")
                bairro_c = self.bairros.get(rec.get("bairro")) if self.bairros else None
                fontes = []
                if len(cep) == 8:
                    fontes += [bons.get(cep[:7]), quaisquer.get(cep[:7]), bons.get(cep[:6]), quaisquer.get(cep[:6])]
                fontes.append(por_bairro.get(norm_text(rec.get("bairro") or "")))
                for pts in fontes:
                    if pts and len(pts) >= 2:
                        c = mediana(pts)
                        if self.dentro(*c) and (bairro_c is None or bairro_dist(c, bairro_c) <= self.LIMITE_BAIRRO_M):
                            res = (c[0], c[1], "cep_neighbor")
                            n += 1
                            break
            out.append(res)
        print(f"✔ {n} posicionados pelos vizinhos (CEP ou bairro)")
        return out

    def _geocode_with_progress(self, rec):
        res = self.geocode_record(rec)
        with self._lock:
            self._done += 1
            if self._done % 50 == 0 or self._done == len(self.cnpjs):
                print(f"   [{self._done}/{len(self.cnpjs)}] geocodificados", flush=True)
            if self._done % 200 == 0:
                self.save_cache()
        return res

    def run(self, salvar=True):
        import threading
        self._lock, self._done = threading.Lock(), 0
        self.build_reference_indexes()
        print(f"\n🚀 {self.cidade['nome']}: geocodificação de precisão para {len(self.cnpjs)} CNPJs...")

        stats = defaultdict(int)
        address_groups = defaultdict(list)

        t0 = time.time()
        # Consultas ao Photon em paralelo (3 de cada vez); o resultado volta na ordem original.
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(max_workers=3) as pool:
            results = list(pool.map(self._geocode_with_progress, self.cnpjs))
        results = self._cep_vizinho(results)
        for idx, rec in enumerate(self.cnpjs):
            lat, lng, method = results[idx]
            stats[method] += 1
            
            # Agrupar para micro-dispersão de endereços idênticos
            key = f"{round(lat, 5)}_{round(lng, 5)}"
            address_groups[key].append(rec)
            rec["lat"] = lat
            rec["lng"] = lng
            rec["geocode_method"] = method


        # Aplicar micro-dispersão (apenas 5 a 10 metros) quando 2 ou mais empresas estão no mesmo ponto exato
        dispersed_count = 0
        import math
        for group in address_groups.values():
            if len(group) > 1:
                for i, r in enumerate(group):
                    if i > 0:
                        angle = (2 * math.pi / len(group)) * i
                        radius = 0.00012 * (1 + i // 8)  # ~12 m, abrindo em anéis quando o grupo é grande
                        r["lat"] += radius * math.sin(angle)
                        r["lng"] += radius * math.cos(angle)
                        dispersed_count += 1

        self.save_cache()

        if salvar:  # data/cnpj-leads.json (completo) e data/cnpj-leads.js (enxuto, para o app)
            import cnpj_frontend
            tam = cnpj_frontend.gravar(self.cnpjs)
            print(f"\n✔ data/cnpj-leads.json e .js atualizados ({len(self.cnpjs)} CNPJs, app: {tam / 1e6:.1f} MB)")

        print("\n" + "=" * 65)
        print("📊 RELATÓRIO DE PRECISÃO DA GEOCODIFICAÇÃO DOS CNPJS")
        print("=" * 65)
        print(f"Total de CNPJs geocodificados:             {len(self.cnpjs)}")
        print(f"✔ Coincidência direta Google Maps:         {stats['google_maps_match']}")
        print(f"✔ Quadra exata via CEP (Google Maps):      {stats['cep_block_match']}")
        print(f"✔ Interpolação de número na Rua:           {stats['street_number_interpolation']}")
        print(f"✔ Ponto da Rua verificado:                 {stats['street_point_match']}")
        print(f"✔ Geocodificação OpenStreetMap / Photon:   {stats['photon_exact_address'] + stats['photon_street']}")
        print(f"✔ Rua do OSM calibrada pelo número:        {stats['osm_street_calibrated']}")
        print(f"~ Rua do OSM com 1 ponto conhecido:        {stats['osm_street_1ref']}")
        print(f"~ Rua do OSM pelo CEP / meio da rua:       {stats['osm_street_cep'] + stats['osm_street_middle']}")
        print(f"~ CEPs vizinhos (rua fora do mapa):        {stats['cep_neighbor']}")
        print(f"✔ Centroide do Bairro:                     {stats['neighborhood_centroid']}")
        print(f"⚠️ Centro da Cidade (fallback):            {stats['city_center_fallback']}")
        print(f"✖ Associações a lead de outro endereço desfeitas: {self.rejected_matches}")
        print(f"📍 Empresas no mesmo prédio dispersadas:   {dispersed_count}")
        print(f"⏱️ Tempo total de processamento:           {time.time() - t0:.1f}s")
        print("=" * 65)

if __name__ == "__main__":
    # Cada cidade usa as próprias ruas, bairros e locais do Google; no fim grava tudo junto.
    base = CNPJGeocoder.__new__(CNPJGeocoder)
    base.cache = {}
    base.load_cache()
    base.load_data()
    grupos = defaultdict(list)
    for rec in base.cnpjs:
        grupos[cidades.por_municipio(rec.get("municipio")) or "?"].append(rec)
    if "?" in grupos:
        print(f"⚠ {len(grupos['?'])} CNPJs de cidades fora de scripts/cidades.py ficam como estão")
    for chave in cidades.CIDADES:
        if grupos.get(chave):
            g = CNPJGeocoder(chave, base.places, grupos[chave], base.cache)
            g.online = "--online" in sys.argv
            g.run(salvar=False)
    import cnpj_frontend
    tam = cnpj_frontend.gravar(base.cnpjs)
    print(f"\n✔ data/cnpj-leads.json e .js atualizados ({len(base.cnpjs)} CNPJs, app: {tam / 1e6:.1f} MB)")

