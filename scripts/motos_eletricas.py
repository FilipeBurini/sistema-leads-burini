"""
Lojas de motos, scooters e bikes elétricas -> data/motos-eletricas.js (segmento "Motos elétricas" do app).

Não existe CNAE só de moto elétrica. O que a EvoltX (referência do ramo) usa é 4541-2/03 (motos novas), o mesmo das
concessionárias comuns, junto com 4763-6/03 (bicicletas). Por isso cada empresa recebe um nível:
  sim       o nome diz: moto elétrica, mobilidade elétrica, e-bike, autopropelido, EvoltX, Voltz...
  provavel  o nome não diz, mas ela vende moto nova E bicicleta e abriu de 2020 para cá: precisa conferir

Uso (depois de baixar e filtrar o mês em receita_cnpj_import.py):
  python scripts/motos_eletricas.py --mes 2026-12
"""
import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cidades  # noqa: E402
from cnpj_frontend import enxuto  # noqa: E402
from geocode_cnpj_leads import CNPJGeocoder, norm_street, norm_text  # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.path.join(BASE, "data", "motos-eletricas.js")
MOTO_NOVA = {"4541201", "4541203"}
BICICLETA = {"4763603", "4649403"}
DESDE = "2020-01-01"
# A mesma regra está em app-v2.js (ELETRICA_RE)
NOME = re.compile(r"\b(MOTOS?|MOTINHAS?|MOTOCICLETAS?|SCOOTERS?|BIKES?|BICICLETAS?|TRICICLOS?|MOBILIDADE)\b.{0,12}\bELETRIC"
                  r"|\bELETRIC\w* (MOTOS?|BIKES?|SCOOTERS?)\b|\bE ?BIKES?\b|\bEVOLT ?X\b|\bVOLTZ\b|AUTOPROPELID|\bSCOOTERS?\b")
MARCA_ECO = re.compile(r"\bECO ?(SPEED|MOTOS?|BIKES?|MOB)")


def nivel(d):
    ramo = {d["cnae"], *d["cnaes_secundarios"]}
    if not ramo & (MOTO_NOVA | BICICLETA):
        return None
    razao, fantasia = norm_text(d["razao_social"]), norm_text(d["nome_fantasia"])
    if NOME.search(fantasia) or (NOME.search(razao) and not fantasia):
        return "sim"
    if NOME.search(razao) or MARCA_ECO.search(f"{razao} | {fantasia}"):
        return "provavel"  # razão social de elétrica, mas a fachada tem outro nome
    if "PECAS" in razao or (d["data_abertura"] or "") < DESDE:
        return None
    if (d["cnae"] in MOTO_NOVA and ramo & BICICLETA) or (d["cnae"] in BICICLETA and ramo & MOTO_NOVA):
        return "provavel"
    return None


def lead_google(d, places):
    """Local do Google com nome de moto elétrica na mesma rua e número."""
    rua = set(norm_street(d["logradouro"]).split())
    for p in places:
        end = p.get("address") or ""
        if d["numero"] and re.search(rf",\s*{re.escape(d['numero'])}\b", end) and rua & set(norm_street(end).split()) \
                and NOME.search(norm_text(p.get("name"))):
            return p["id"]
    return None


def celular(tel):
    """A Receita guarda celular antigo sem o nono dígito: '(16) 93787803' -> '(16) 993787803' (senão o WhatsApp não abre)."""
    return re.sub(r"^(\(\d\d\)) ([6-9]\d{7})$", r"\1 9\2", tel or "") or None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--mes", required=True, help="AAAA-MM")
    ap.add_argument("--pasta", default=os.path.join(BASE, "data", "receita"), help="onde estão os arquivos <cidade>-<mes>.json")
    a = ap.parse_args()

    base = CNPJGeocoder.__new__(CNPJGeocoder)
    base.cache = {}
    base.load_cache()
    with open(os.path.join(BASE, "data", "default-places.json"), encoding="utf-8") as f:
        places = json.load(f)

    saida = []
    for chave, cid in cidades.CIDADES.items():
        with open(os.path.join(a.pasta, f"{chave}-{a.mes}.json"), encoding="utf-8") as f:
            dados = json.load(f)
        regs = []
        for d in dados:
            n = nivel(d)
            if n:
                c = re.sub(r"(\d{4})(\d)(\d\d)", r"\1-\2/\3", d["cnae"])
                regs.append({**d, "eletrico": n, "cnae_principal": c, "telefone": celular(d["telefone"]),
                             "municipio": cid["receita"],
                             "matched_lead_id": lead_google(d, places)})
        if regs:
            CNPJGeocoder(chave, places, regs, base.cache).run(salvar=False)
        for r in regs:
            print(f"{r['eletrico']:9}{r['cnpj']}  {r['nome_fantasia'] or r['razao_social']} · {r['logradouro']}, {r['numero']}"
                  f" · {cid['nome']} · {r.get('geocode_method')}")
        saida += [{**enxuto(r), "eletrico": r["eletrico"]} for r in regs]

    with open(SAIDA, "w", encoding="utf-8") as f:
        f.write("window.MOTOS_ELETRICAS = ")
        json.dump(saida, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";")
    print(f"\n✔ {len(saida)} lojas em data/motos-eletricas.js ({sum(r['eletrico'] == 'sim' for r in saida)} pelo nome)")


if __name__ == "__main__":
    main()
