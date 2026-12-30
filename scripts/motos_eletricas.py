"""
Empresas do ramo de motos e bikes -> data/motos-eletricas.js (segmento "Motos & Bikes" do app).

Não existe CNAE só de moto elétrica. O que a EvoltX (referência do ramo) usa é 4541-2/03 (motos novas), o mesmo das
concessionárias comuns, junto com 4763-6/03 (bicicletas). Por isso cada empresa recebe um nível:
  sim         o nome diz: moto elétrica, mobilidade elétrica, e-bike, autopropelido, EvoltX, Voltz...
  provavel    o nome não diz, mas ela vende moto nova E bicicleta e abriu de 2020 para cá: precisa conferir
  moto        CNAE principal de venda de motos (4541-2/01, 4541-2/03 ou 4541-2/04)
  bike        CNAE principal de bicicletas (4763-6/03)
  secundario  motos novas só como atividade secundária; continua no segmento dela. Lojas de carro (4511/4512) ficam fora:
              quase todas têm esse CNAE por padrão.

Uso (depois de baixar e filtrar o mês em receita_cnpj_import.py):
  python scripts/motos_eletricas.py --mes 2026-12
"""
import argparse
import json
import os
import re
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cidades  # noqa: E402
from cnpj_frontend import enxuto  # noqa: E402
from geocode_cnpj_leads import CNPJGeocoder, norm_street, norm_text  # noqa: E402
from receita_cnpj_import import rows  # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.path.join(BASE, "data", "motos-eletricas.js")
MOTO_NOVA = {"4541201", "4541203"}
BICICLETA = {"4763603", "4649403"}
VENDE_MOTO = MOTO_NOVA | {"4541204"}
DESDE = "2020-01-01"
# A mesma regra está em app-v2.js (ELETRICA_RE)
NOME = re.compile(r"\b(MOTOS?|MOTINHAS?|MOTOCICLETAS?|SCOOTERS?|BIKES?|BICICLETAS?|TRICICLOS?|MOBILIDADE)\b.{0,12}\bELETRIC"
                  r"|\bELETRIC\w* (MOTOS?|BIKES?|SCOOTERS?)\b|\bE ?BIKES?\b|\bEVOLT ?X\b|\bVOLTZ\b|AUTOPROPELID|\bSCOOTERS?\b")
MARCA_ECO = re.compile(r"\bECO ?(SPEED|MOTOS?|BIKES?|MOB)")


def nivel(d):
    ramo = {d["cnae"], *d["cnaes_secundarios"]}
    if not ramo & (VENDE_MOTO | BICICLETA):
        return None
    razao, fantasia = norm_text(d["razao_social"]), norm_text(d["nome_fantasia"])
    if NOME.search(fantasia) or (NOME.search(razao) and not fantasia):
        return "sim"
    if NOME.search(razao) or MARCA_ECO.search(f"{razao} | {fantasia}"):
        return "provavel"  # razão social de elétrica, mas a fachada tem outro nome
    recente = "PECAS" not in razao and (d["data_abertura"] or "") >= DESDE
    if recente and ((d["cnae"] in MOTO_NOVA and ramo & BICICLETA) or (d["cnae"] in BICICLETA and ramo & MOTO_NOVA)):
        return "provavel"
    if d["cnae"] in VENDE_MOTO:
        return "moto"
    if d["cnae"] == "4763603":
        return "bike"
    return "secundario" if ramo & MOTO_NOVA and d["cnae"][:4] not in ("4511", "4512") else None


RAMO_GOOGLE = re.compile(r"\b(MOTOS?|MOTOCICLETAS?|SCOOTERS?|BIKES?|BICICLETAS?|BICICLETARIA|CICLES?)\b")
GENERICAS = set("LTDA COMERCIO COMERCIAL FRANCA ORLANDIA MOTOS MOTO BIKE BIKES SHOP PECAS ACESSORIOS LOJA VEICULOS SERVICOS "
                "SILVA SANTOS OLIVEIRA SOUZA MODAS MULTIMARCAS".split())


def lead_google(d, places):
    """Local do Google na mesma rua e número: do ramo de motos/bikes ou com uma palavra própria do nome em comum."""
    rua = set(norm_street(d["logradouro"]).split())
    proprias = {w for w in norm_text(f"{d['razao_social']} {d['nome_fantasia'] or ''}").split() if len(w) >= 4} - GENERICAS
    for p in places:
        end = p.get("address") or ""
        if not d["numero"] or not re.search(rf",\s*{re.escape(d['numero'])}\b", end) or not rua & set(norm_street(end).split()):
            continue
        nome = norm_text(p.get("name"))
        do_ramo = d["cnae"] in VENDE_MOTO | BICICLETA and RAMO_GOOGLE.search(f"{nome} | {norm_text(p.get('subCategory'))}")
        if NOME.search(nome) or do_ramo or proprias & set(nome.split()):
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

    nomes_cnae = {r[0]: r[1] for r in rows(os.path.join(a.pasta, a.mes, "Cnaes.zip"))}

    saida = []
    for chave, cid in cidades.CIDADES.items():
        with open(os.path.join(a.pasta, f"{chave}-{a.mes}.json"), encoding="utf-8") as f:
            dados = json.load(f)
        regs = []
        for d in dados:
            n = nivel(d)
            if n:
                c = re.sub(r"(\d{4})(\d)(\d\d)", r"\1-\2/\3", d["cnae"])
                regs.append({**d, "eletrico": n, "cnae_principal": c,
                             "cnae_descricao": nomes_cnae.get(d["cnae"], d.get("cnae_descricao")), "telefone": celular(d["telefone"]),
                             "municipio": cid["receita"],
                             "matched_lead_id": lead_google(d, places)})
        # um local do Google só pode ser de uma empresa
        donos = Counter(r["matched_lead_id"] for r in regs)
        for r in regs:
            if donos[r["matched_lead_id"]] > 1 and r["eletrico"] != "sim":
                r["matched_lead_id"] = None
        if regs:
            CNPJGeocoder(chave, places, regs, base.cache).run(salvar=False)
        for r in regs:
            print(f"{r['eletrico']:11}{r['cnpj']}  {r['nome_fantasia'] or r['razao_social']} · {r['logradouro']}, {r['numero']}"
                  f" · {cid['nome']} · {r.get('geocode_method')} · google={r['matched_lead_id']}")
        for r in regs:
            # atividades secundárias, com as de moto e bicicleta na frente
            sec = sorted(r["cnaes_secundarios"], key=lambda x: x[:4] != "4541" and x not in BICICLETA)
            extra = {"eletrico": r["eletrico"], "complemento": r.get("complemento"), "telefone2": celular(r.get("telefone2")),
                     "outras": [nomes_cnae[x] for x in sec if x in nomes_cnae][:8], "n_outras": len(sec)}
            saida.append({**enxuto(r), **{k: v for k, v in extra.items() if v}})

    with open(SAIDA, "w", encoding="utf-8") as f:
        f.write("window.MOTOS_ELETRICAS = ")
        json.dump(saida, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";")
    print(f"\n✔ {len(saida)} empresas em data/motos-eletricas.js: {dict(Counter(r['eletrico'] for r in saida))}")


if __name__ == "__main__":
    main()
