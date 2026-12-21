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
sys.path.insert(0, HERE)
import cidades  # noqa: E402


def query(chave):
    bb = cidades.bbox_str(chave)
    return (f'[out:json][timeout:180];(node["place"~"neighbourhood|suburb|quarter"]({bb});'
            f'way["place"~"neighbourhood|suburb|quarter"]({bb});relation["place"~"neighbourhood|suburb|quarter"]({bb});'
            f'way["landuse"="residential"]["name"]({bb}););out center tags;')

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


def baixar(chave="franca"):
    from osm_streets import overpass
    overpass(query(chave), cidades.osm_path(BASE, chave, "bairros"), timeout=240)


def bairro_google(address, cidade="Franca"):
    m = re.search(r",\s*\d+[^-]*-\s*([^,]+),\s*" + re.escape(cidade), address or "")
    return m.group(1) if m else None


GENERICOS = {"jardim", "vila", "parque", "residencial", "conjunto", "loteamento", "habitacional", "condominio",
             "chacara", "chacaras", "recreio", "i", "ii", "iii", "iv", "v"}


class Bairros:
    def __init__(self, places, cidade="franca"):
        nome = cidades.CIDADES[cidade]["nome"]
        osm_bairros = cidades.osm_path(BASE, cidade, "bairros")
        pts = defaultdict(list)
        for p in places:
            b = bairro_google(p.get("address"), nome)
            if b and p.get("lat") and p.get("lng"):
                pts[chave(b)].append((float(p["lat"]), float(p["lng"])))
        self.centro = {}
        for k, v in pts.items():
            if len(v) >= 3:  # mediana resiste a um local errado
                self.centro[k] = (statistics.median(x for x, _ in v), statistics.median(y for _, y in v))
        self.n_google = len(self.centro)
        if os.path.exists(osm_bairros):
            with open(osm_bairros, encoding="utf-8") as f:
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
        alvo = [a for a in sys.argv[1:] if a in cidades.CIDADES] or list(cidades.CIDADES)
        for k in alvo:
            baixar(k)
