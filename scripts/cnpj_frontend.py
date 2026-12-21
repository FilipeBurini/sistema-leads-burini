"""
Grava a base de CNPJs em dois formatos:
  data/cnpj-leads.json  base completa (para os scripts; fica fora do Git, a cópia oficial está no Supabase)
  data/cnpj-leads.js    versão enxuta que o app carrega (só os campos que a tela usa, sem vazios)

Com dezenas de milhares de CNPJs, a versão completa ficaria grande demais para o celular.
"""
import json
import os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JSON_PATH = os.path.join(BASE, "data", "cnpj-leads.json")
JS_PATH = os.path.join(BASE, "data", "cnpj-leads.js")

# Campos que o app usa (app-v2.js > mergeCnpj). O resto fica só no JSON completo e no Supabase.
CAMPOS = ["cnpj", "razao_social", "nome_fantasia", "capital_social", "porte", "faixa_receita_estimada",
          "cnae_principal", "cnae_descricao", "data_abertura", "simples_nacional", "natureza_juridica",
          "email", "telefone", "logradouro", "numero", "bairro", "matched_lead_id",
          "is_ghost_suspect", "ghost_count_at_address", "lat", "lng", "geocode_method", "socios", "municipio"]
FAIXA_PADRAO = {"MEI": "até R$ 81 mil/ano (MEI)", "ME": "até R$ 360 mil/ano (ME)",
                "EPP": "R$ 360 mil a R$ 4,8 milhões/ano (EPP)"}


def enxuto(r):
    out = {}
    for k in CAMPOS:
        v = r.get(k)
        if v in (None, "", [], False, 0, 0.0):
            continue
        if k == "ghost_count_at_address" and v == 1:
            continue
        if k == "municipio" and v == "FRANCA":
            continue  # sem o campo, o app entende Franca
        if k == "faixa_receita_estimada" and v == FAIXA_PADRAO.get(r.get("porte")):
            continue  # o app calcula pelo porte
        if k in ("lat", "lng"):
            v = round(float(v), 6)
        if k == "socios":
            v = [{x: s[x] for x in ("nome", "qualificacao", "desde") if s.get(x)} for s in v[:6]]
        out[k] = v
    return out


def gravar(registros):
    with open(JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(registros, f, ensure_ascii=False)
    with open(JS_PATH, "w", encoding="utf-8") as f:
        f.write("window.DEFAULT_CNPJ_DATA = ")
        json.dump([enxuto(r) for r in registros], f, ensure_ascii=False, separators=(",", ":"))
        f.write(";")
    return os.path.getsize(JS_PATH)
