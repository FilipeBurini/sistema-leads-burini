"""
Centro aproximado de cada bairro de Franca, para conferir se um endereço caiu no lugar certo.

Fontes: locais do Google Maps (o endereço traz o bairro) e pontos de bairro do OpenStreetMap
(data/osm/franca-bairros.json; baixe de novo com: python scripts/bairros.py --baixar).
"""
import json
import math
import os
import re
import statistics
import sys
import unicodedata
import urllib.parse
import urllib.request
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.dirname(HERE)
OSM_BAIRROS = os.path.join(BASE, "data", "osm", "franca-bairros.json")
BBOX = "-20.65,-47.50,-20.42,-47.30"
QUERY = (f'[out:json][timeout:180];(node["place"~"neighbourhood|suburb|quarter"]({BBOX});'
         f'way["place"~"neighbourhood|suburb|quarter"]({BBOX});relation["place"~"neighbourhood|suburb|quarter"]({BBOX});'
         f'way["landuse"="residential"]["name"]({BBOX}););out center tags;')

ABREV = {"jd": "jardim", "jdm": "jardim", "vl": "vila", "pq": "parque", "res": "residencial", "cj": "conjunto",
         "conj": "conjunto", "prq": "parque", "chac": "chacara", "lot": "loteamento", "n": "nossa", "sra": "senhora",
         "sta": "santa", "sto": "santo", "dr": "doutor", "prof": "professor"}
ROMANOS = {"1": "i", "2": "ii", "3": "iii", "4": "iv", "5": "v"}


def chave(nome):
    """'JD. PAULISTANO' e 'Jardim Paulistano' viram a mesma chave."""
    s = unicodedata.normalize("NFKD", nome or "").encode("ascii", "ignore").decode().lower()
    toks = [ABREV.get(t, t) for t in re.sub(r"[^a-z0-9 ]", " ", s).split()]
    toks = [ROMANOS.get(t, t) for t in toks if t not in ("de", "da", "do", "dos", "das", "e")]
    return " ".join(toks)


def dist_m(a, b):
    dy = (a[0] - b[0]) * 110_574
    dx = (a[1] - b[1]) * 111_320 * math.cos(math.radians(20.54))
    return math.hypot(dx, dy)


def baixar():
    req = urllib.request.Request("https://overpass-api.de/api/interpreter",
                                 data=urllib.parse.urlencode({"data": QUERY}).encode(),
                                 headers={"User-Agent": "CityMapHub-Franca/2.1"})
    with urllib.request.urlopen(req, timeout=240) as r, open(OSM_BAIRROS, "wb") as f:
        f.write(r.read())


def bairro_google(address):
    m = re.search(r",\s*\d+[^-]*-\s*([^,]+),\s*Franca", address or "")
    return m.group(1) if m else None


GENERICOS = {"jardim", "vila", "parque", "residencial", "conjunto", "loteamento", "habitacional", "condominio",
             "chacara", "chacaras", "recreio", "i", "ii", "iii", "iv", "v"}


class Bairros:
    def __init__(self, places):
        pts = defaultdict(list)
        for p in places:
            b = bairro_google(p.get("address"))
            if b and p.get("lat") and p.get("lng"):
                pts[chave(b)].append((float(p["lat"]), float(p["lng"])))
        self.centro = {}
        for k, v in pts.items():
            if len(v) >= 3:  # mediana resiste a um local errado
                self.centro[k] = (statistics.median(x for x, _ in v), statistics.median(y for _, y in v))
        self.n_google = len(self.centro)
        if os.path.exists(OSM_BAIRROS):
            with open(OSM_BAIRROS, encoding="utf-8") as f:
                for e in json.load(f)["elements"]:
                    nome = e.get("tags", {}).get("name")
                    c = (e.get("lat"), e.get("lon")) if e["type"] == "node" else (
                        e.get("center", {}).get("lat"), e.get("center", {}).get("lon"))
                    if nome and c[0]:
                        self.centro.setdefault(chave(nome), c)
                        if len(v := pts.get(chave(nome), [])) in (1, 2):  # Google com poucos pontos: OSM manda
                            self.centro[chave(nome)] = c
        for k, v in pts.items():
            if k not in self.centro:
                self.centro[k] = (statistics.median(x for x, _ in v), statistics.median(y for _, y in v))
        self._toks = {k: set(k.split()) for k in self.centro}

    def get(self, bairro):
        k = chave(bairro)
        if not k:
            return None
        if k in self.centro:
            return self.centro[k]
        # "JARDIM PAULISTANO II" -> "jardim paulistano"; "PAULISTANO" -> "jardim paulistano"
        tk = set(k.split())
        best, score = None, 0
        for nome, toks in self._toks.items():
            comum = tk & toks - GENERICOS
            if comum and (comum == tk - GENERICOS):
                sc = len(comum) / len(tk | toks)
                if sc > score:
                    best, score = nome, sc
        return self.centro[best] if best and score >= 0.34 else None


if __name__ == "__main__":
    if "--baixar" in sys.argv:
        baixar()
