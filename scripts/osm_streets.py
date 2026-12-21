"""
Ruas de Franca do OpenStreetMap (baixadas uma vez pelo Overpass) para posicionar endereços sem
consultar serviços externos a cada empresa.

  data/osm/franca-osm.json   ruas com traçado (+ alguns endereços com número)
                             baixe de novo com: python scripts/osm_streets.py --baixar

Como posiciona um endereço "Rua X, 1234":
  1. acha a rua (mesmas palavras do nome, tolerando abreviações);
  2. com 2+ pontos conhecidos da rua (Google Maps, OSM), ajusta número x distância ao longo da rua
     e calcula onde fica o 1234 (a numeração em Franca segue a metragem);
  3. sem calibração, encaixa na rua o ponto do CEP (se houver) ou usa o meio da rua (aproximado).
"""
import json
import math
import os
import sys
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cidades  # noqa: E402

BASE = os.path.dirname(HERE)
OSM_PATH = cidades.osm_path(BASE, "franca")


def query(chave):
    bb = cidades.bbox_str(chave)
    return (f'[out:json][timeout:240];(way["highway"]["name"]({bb});'
            f'node["addr:housenumber"]["addr:street"]({bb});way["addr:housenumber"]["addr:street"]({bb}););out geom;')

M_LAT = 110_574.0
M_LNG = 111_320.0 * math.cos(math.radians(20.54))


def overpass(q, destino, timeout=300):
    """Baixa do Overpass tentando os servidores públicos em sequência."""
    import time
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    erro = None
    for tentativa in range(4):
        for url in ("https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter",
                    "https://maps.mail.ru/osm/tools/overpass/api/interpreter"):
            try:
                req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(),
                                             headers={"User-Agent": "CityMapHub/2.2"})
                with urllib.request.urlopen(req, timeout=timeout) as r:
                    dados = r.read()
                json.loads(dados)  # resposta válida?
                with open(destino, "wb") as f:
                    f.write(dados)
                print(f"✔ {destino} ({len(dados) / 1e6:.1f} MB) via {url.split('/')[2]}")
                return
            except Exception as e:  # noqa: BLE001
                erro = e
                print(f"  {url.split('/')[2]}: {e}")
        time.sleep(20 * (tentativa + 1))
    raise RuntimeError(f"Overpass indisponível: {erro}")


def baixar(chave="franca"):
    overpass(query(chave), cidades.osm_path(BASE, chave))


def xy(lat, lng):
    return lng * M_LNG, lat * M_LAT


def latlng(x, y):
    return y / M_LAT, x / M_LNG


class Chain:
    """Trecho contínuo de uma rua (vias OSM de mesmo nome emendadas pelas pontas)."""

    def __init__(self, pts):
        self.pts = pts  # [(x, y)]
        self.cum = [0.0]
        for a, b in zip(pts, pts[1:]):
            self.cum.append(self.cum[-1] + math.dist(a, b))
        self.length = self.cum[-1]

    def project(self, p):
        """(distância ao longo da rua, distância perpendicular) do ponto p."""
        best = (float("inf"), 0.0)
        for i, (a, b) in enumerate(zip(self.pts, self.pts[1:])):
            seg = self.cum[i + 1] - self.cum[i]
            if seg == 0:
                continue
            t = max(0.0, min(1.0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / seg ** 2))
            q = (a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]))
            d = math.dist(p, q)
            if d < best[0]:
                best = (d, self.cum[i] + t * seg)
        return best[1], best[0]

    def point_at(self, s):
        s = max(0.0, min(self.length, s))
        for i in range(len(self.pts) - 1):
            if self.cum[i + 1] >= s:
                seg = self.cum[i + 1] - self.cum[i] or 1
                t = (s - self.cum[i]) / seg
                a, b = self.pts[i], self.pts[i + 1]
                return a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])
        return self.pts[-1]


def chain_ways(ways):
    """Emenda vias que compartilham pontas, formando trechos contínuos."""
    ways = [list(w) for w in ways if len(w) >= 2]
    chains = []
    while ways:
        cur = ways.pop()
        grew = True
        while grew:
            grew = False
            for i, w in enumerate(ways):
                if w[0] == cur[-1]:
                    cur += w[1:]
                elif w[-1] == cur[-1]:
                    cur += w[::-1][1:]
                elif w[-1] == cur[0]:
                    cur = w[:-1] + cur
                elif w[0] == cur[0]:
                    cur = w[::-1][:-1] + cur
                else:
                    continue
                ways.pop(i)
                grew = True
                break
        chains.append(Chain(cur))
    return chains


class Streets:
    def __init__(self, same_street, street_tokens, chave="franca"):
        self.same_street = same_street
        self.street_tokens = street_tokens
        with open(cidades.osm_path(BASE, chave), encoding="utf-8") as f:
            els = json.load(f)["elements"]
        by_name, self.addr_points = {}, []
        for e in els:
            tags = e.get("tags", {})
            if e["type"] == "way" and "highway" in tags and e.get("geometry"):
                pts = [xy(g["lat"], g["lon"]) for g in e["geometry"]]
                by_name.setdefault(tags["name"], []).append(pts)
            elif "addr:housenumber" in tags:
                g = e.get("geometry", [None])[0] if e["type"] == "way" else {"lat": e["lat"], "lon": e["lon"]}
                num = "".join(ch for ch in tags["addr:housenumber"] if ch.isdigit())[:5]
                if g and num:
                    self.addr_points.append((tags["addr:street"], int(num), g["lat"], g["lon"]))
        self.streets = {name: chain_ways(ways) for name, ways in by_name.items()}
        self.by_token = {}
        for name in self.streets:
            for t in street_tokens(name):
                self.by_token.setdefault(t, set()).add(name)
        self._find_cache = {}
        self._cal = {}
        self._near = {}

    def find_all(self, street):
        if street in self._find_cache:
            return self._find_cache[street]
        cands = set()
        for t in self.street_tokens(street):
            cands |= self.by_token.get(t, set())
        found = [n for n in cands if self.same_street(street, n)]
        tk = self.street_tokens(street)
        found.sort(key=lambda n: (-len(tk & self.street_tokens(n)), n))  # mais palavras em comum primeiro; empate: ordem fixa
        self._find_cache[street] = found
        return found

    def find(self, street, perto_de=None):
        """Nome da rua no OSM. Com perto_de (centro do bairro), entre ruas de mesmo nome
        escolhe a que passa mais perto do bairro."""
        found = self.find_all(street)
        if not found:
            return None
        if perto_de is None or len(found) == 1:
            return found[0]
        key = (street, round(perto_de[0], 3), round(perto_de[1], 3))
        if key not in self._near:
            p = xy(*perto_de)
            self._near[key] = min(found, key=lambda n: min(c.project(p)[1] for c in self.streets[n]))
        return self._near[key]

    def _calibrate(self, name, refs, max_off):
        """Por rua (com cache): trecho escolhido, pontos (numero, metragem) e reta número x metragem."""
        key = (name, hash(tuple(refs)))
        if key in self._cal:
            return self._cal[key]
        chains = self.streets[name]
        sample = refs[:40]
        if sample:
            chain = min(chains, key=lambda c: sum(c.project(xy(la, ln))[1] for _, la, ln in sample) / len(sample))
        else:
            chain = max(chains, key=lambda c: c.length)
        pts = []
        for n, la, ln in refs:
            s, off = chain.project(xy(la, ln))
            if off <= max_off and n:
                pts.append((n, s))
        fit = None
        if len({n for n, _ in pts}) >= 2:
            k = len(pts)
            mn, ms = sum(n for n, _ in pts) / k, sum(s for _, s in pts) / k
            var = sum((n - mn) ** 2 for n, _ in pts)
            b = sum((n - mn) * (s - ms) for n, s in pts) / var if var else 0
            if 0.3 <= abs(b) <= 3:
                fit = (mn, ms, b)
        self._cal[key] = (chain, pts, fit)
        return self._cal[key]

    def locate(self, street, num=None, refs=(), hint=None, bairro=None, max_off=60):
        """refs: [(numero, lat, lng)] conhecidos nesta rua; hint: ponto do CEP ou do bairro;
        bairro: centro do bairro (escolhe entre ruas de mesmo nome). Retorna (lat, lng, metodo) ou None."""
        name = self.find(street, bairro or hint)
        if not name:
            return None
        refs = list(refs)
        chain, pts, fit = self._calibrate(name, refs, max_off)
        if not refs and hint and len(self.streets[name]) > 1:
            chain = min(self.streets[name], key=lambda c: c.project(xy(*hint))[1])
        if num and fit:
            mn, ms, b = fit
            s = ms + b * (num - mn)
            if -50 <= s <= chain.length + 50:
                return (*latlng(*chain.point_at(s)), "osm_street_calibrated")
        elif num and pts:
            # 1 ponto conhecido: numeração = metragem; o sentido é o que deixa o ponto conhecido coerente
            n0, s0 = pts[0]
            sign = 1 if abs(n0 - s0) <= abs(n0 - (chain.length - s0)) else -1
            s = s0 + sign * (num - n0)
            if -50 <= s <= chain.length + 50:
                return (*latlng(*chain.point_at(s)), "osm_street_1ref")
        hint_s = None
        if hint:
            s, off = chain.project(xy(*hint))
            if off <= 1500:
                hint_s = s
        if num and num <= chain.length + 50:
            # sem ponto conhecido: numeração = metragem; o CEP indica de qual ponta a rua começa
            cands = [num, chain.length - num]
            s = min(cands, key=lambda c: abs(c - hint_s)) if hint_s is not None else cands[0]
            return (*latlng(*chain.point_at(s)), "osm_street_cep" if hint_s is not None else "osm_street_middle")
        if hint_s is not None:
            return (*latlng(*chain.point_at(hint_s)), "osm_street_cep")
        return (*latlng(*chain.point_at(chain.length / 2)), "osm_street_middle")


if __name__ == "__main__":
    if "--baixar" in sys.argv:
        # python scripts/osm_streets.py --baixar [orlandia ...]   (sem cidade: todas)
        alvo = [a for a in sys.argv[1:] if a in cidades.CIDADES] or list(cidades.CIDADES)
        for k in alvo:
            baixar(k)
