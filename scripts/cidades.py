"""
Cidades atendidas pelo CityMap Hub. Cada script recebe --cidade <chave> (padrão: franca).

  chave       chave curta usada nos arquivos (data/osm/<chave>-osm.json, data/receita/<chave>-<mes>.json)
  nome        nome de exibição (app, endereços, buscas no Google Maps)
  receita     nome do município nos arquivos da Receita Federal
  centro      centro da cidade (lat, lng): ponto de partida do mapa e último recurso da geocodificação
  bbox        caixa (sul, oeste, norte, leste): área aceita como "dentro da cidade" e usada para baixar
              ruas e bairros do OpenStreetMap (as caixas das cidades não se sobrepõem)
"""
import math

CIDADES = {
    "franca": {
        "nome": "Franca", "uf": "SP", "receita": "FRANCA",
        "centro": (-20.5386, -47.4009),
        "bbox": (-20.65, -47.50, -20.42, -47.30),
    },
    "sao_joaquim_da_barra": {
        "nome": "São Joaquim da Barra", "uf": "SP", "receita": "SAO JOAQUIM DA BARRA",
        "centro": (-20.5815, -47.8608),
        "bbox": (-20.63, -47.91, -20.53, -47.81),
    },
    "orlandia": {
        "nome": "Orlândia", "uf": "SP", "receita": "ORLANDIA",
        "centro": (-20.7203, -47.8867),
        "bbox": (-20.77, -47.94, -20.67, -47.83),
    },
}
PADRAO = "franca"


def get(chave=None):
    c = dict(CIDADES[chave or PADRAO])
    c["chave"] = chave or PADRAO
    return c


def por_municipio(nome_receita):
    """'SAO JOAQUIM DA BARRA' (campo municipio dos CNPJs) -> chave da cidade."""
    n = (nome_receita or "").strip().upper()
    for k, c in CIDADES.items():
        if c["receita"] == n:
            return k
    return PADRAO if not n else None


def dist_km(a, b):
    dy = (a[0] - b[0]) * 110.574
    dx = (a[1] - b[1]) * 111.320 * math.cos(math.radians((a[0] + b[0]) / 2))
    return math.hypot(dx, dy)


def dentro(chave, lat, lng):
    s, w, n, e = CIDADES[chave]["bbox"]
    try:
        return s <= float(lat) <= n and w <= float(lng) <= e
    except (TypeError, ValueError):
        return False


def de_coordenada(lat, lng):
    """Cidade mais próxima que contém o ponto (ou None)."""
    melhores = [(dist_km((lat, lng), c["centro"]), k) for k, c in CIDADES.items() if dentro(k, lat, lng)]
    return min(melhores)[1] if melhores else None


def osm_path(base, chave, tipo="osm"):
    import os
    return os.path.join(base, "data", "osm", f"{chave}-{tipo}.json")


def bbox_str(chave):
    s, w, n, e = CIDADES[chave]["bbox"]
    return f"{s},{w},{n},{e}"
