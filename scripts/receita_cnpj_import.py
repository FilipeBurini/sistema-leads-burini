"""
Importa empresas das cidades atendidas (scripts/cidades.py) dos DADOS ABERTOS DO CNPJ (Receita Federal), grátis e sem limite de consultas.

Fonte: compartilhamento público da Receita (SERPRO), atualizado todo mês:
  https://arquivos.receitafederal.gov.br/index.php/s/YggdBLfdninEJX9   (pastas AAAA-MM)

Etapas (cada uma pode ser rodada sozinha):
  1. baixar    Baixa os .zip do mês (≈7 GB) para data/receita/<mes>/ (fora do Git). Retoma downloads parados.
  2. filtrar   Lê os .zip sem descompactar e guarda só as cidades atendidas + empresas ativas + CNAEs dos
               nichos (scripts/nichos.py), juntando razão social, porte, MEI/Simples e sócios.
               Resultado: data/receita/<cidade>-<mes>.json (uma leitura serve para todas as cidades)
  3. importar  Cruza com a base (não duplica CNPJ, liga ao lead certo) e grava em
               data/cnpj-leads.json/.js e na tabela cnpj_leads do Supabase.
               Depois rode: python scripts/geocode_cnpj_leads.py

Uso:
  python scripts/receita_cnpj_import.py --mes 2026-11 baixar filtrar
  python scripts/receita_cnpj_import.py --mes 2026-11 importar [--cidade orlandia] [--etapa auto] [--novas-desde 2026-01-01] [--sem-supabase]
  python scripts/receita_cnpj_import.py --mes 2026-11 resumo
"""
import argparse
import csv
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from base64 import b64encode
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from nichos import ETAPAS, ORDEM  # noqa: E402
import cidades  # noqa: E402

SHARE = "YggdBLfdninEJX9"
WEBDAV = "https://arquivos.receitafederal.gov.br/public.php/webdav"
RAW_DIR = os.path.join(BASE, "data", "receita")
UF = "SP"

ARQUIVOS = (["Municipios.zip", "Cnaes.zip", "Naturezas.zip", "Qualificacoes.zip", "Simples.zip"]
            + [f"Estabelecimentos{i}.zip" for i in range(10)]
            + [f"Empresas{i}.zip" for i in range(10)]
            + [f"Socios{i}.zip" for i in range(10)])

PORTE = {"00": "Não informado", "01": "ME", "03": "EPP", "05": "Demais"}
csv.field_size_limit(10 ** 7)


def cnae_digits(c):
    return re.sub(r"\D", "", c)


def cnae_fmt(d):
    return f"{d[0:4]}-{d[4]}/{d[5:7]}" if len(d) == 7 else d


# CNAE (7 dígitos) -> etapa
CNAE_ETAPA = {cnae_digits(c): k for k in ORDEM for c, _ in ETAPAS[k]["cnaes"]}


def norm_cnpj(v):
    """CNPJ só com letras/números (a partir de jul/2026 existe CNPJ alfanumérico)."""
    return re.sub(r"[^0-9A-Za-z]", "", str(v or "")).upper()


def fmt_cnpj(c):
    c = norm_cnpj(c).zfill(14)
    return f"{c[0:2]}.{c[2:5]}.{c[5:8]}/{c[8:12]}-{c[12:14]}"


def data_iso(v):
    v = (v or "").strip()
    return f"{v[0:4]}-{v[4:6]}-{v[6:8]}" if len(v) == 8 and v != "00000000" else None


def rows(zip_path):
    """Lê o CSV de dentro do .zip (latin-1, separado por ';') sem descompactar no disco."""
    with zipfile.ZipFile(zip_path) as z:
        for name in z.namelist():
            with z.open(name) as fh:
                yield from csv.reader(io.TextIOWrapper(fh, encoding="latin-1", newline=""), delimiter=";")


# ---------------------------------------------------------------- 1. baixar
def baixar(mes):
    pasta = os.path.join(RAW_DIR, mes)
    os.makedirs(pasta, exist_ok=True)
    auth = "Basic " + b64encode(f"{SHARE}:".encode()).decode()
    for nome in ARQUIVOS:
        destino = os.path.join(pasta, nome)
        url = f"{WEBDAV}/{mes}/{nome}"
        head = urllib.request.Request(url, method="HEAD", headers={"Authorization": auth})
        with urllib.request.urlopen(head, timeout=60) as r:
            total = int(r.headers.get("Content-Length") or 0)
        feito = os.path.getsize(destino) if os.path.exists(destino) else 0
        if total and feito == total:
            print(f"✓ {nome} já baixado ({total / 1e6:.0f} MB)")
            continue
        for tentativa in range(5):
            feito = os.path.getsize(destino) if os.path.exists(destino) else 0
            headers = {"Authorization": auth}
            if feito:
                headers["Range"] = f"bytes={feito}-"
            try:
                req = urllib.request.Request(url, headers=headers)
                with urllib.request.urlopen(req, timeout=120) as r, open(destino, "ab" if feito else "wb") as f:
                    t0, ultimo = time.time(), 0
                    while True:
                        bloco = r.read(1 << 20)
                        if not bloco:
                            break
                        f.write(bloco)
                        feito += len(bloco)
                        if time.time() - ultimo > 15:
                            ultimo = time.time()
                            print(f"   {nome}: {feito / 1e6:.0f}/{total / 1e6:.0f} MB", flush=True)
                break
            except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
                print(f"   ⚠ {nome}: {e} — retomando ({tentativa + 1}/5)", flush=True)
                time.sleep(10)
        if total and os.path.getsize(destino) != total:
            sys.exit(f"Download incompleto de {nome}. Rode 'baixar' de novo para retomar.")
        print(f"✓ {nome} ({total / 1e6:.0f} MB)", flush=True)


# ---------------------------------------------------------------- 2. filtrar
def filtrar(mes):
    pasta = os.path.join(RAW_DIR, mes)
    p = lambda n: os.path.join(pasta, n)  # noqa: E731

    nomes = {c["receita"]: k for k, c in cidades.CIDADES.items()}
    cod_cidade = {r[0]: nomes[r[1].strip().upper()] for r in rows(p("Municipios.zip")) if r[1].strip().upper() in nomes}
    cnaes = {r[0]: r[1] for r in rows(p("Cnaes.zip"))}
    naturezas = {r[0]: r[1] for r in rows(p("Naturezas.zip"))}
    qualif = {r[0]: r[1] for r in rows(p("Qualificacoes.zip"))}
    print(f"Cidades (código da Receita): {cod_cidade}. {len(CNAE_ETAPA)} CNAEs de nichos.")

    estab = {}
    for i in range(10):
        n = 0
        for r in rows(p(f"Estabelecimentos{i}.zip")):
            if len(r) < 28 or r[20] not in cod_cidade or r[19] != UF or r[5] != "02":
                continue
            principal = r[11]
            secundarias = [c for c in r[12].split(",") if c]
            etapa = CNAE_ETAPA.get(principal)
            via_secundaria = False
            if not etapa:
                etapa = next((CNAE_ETAPA[c] for c in secundarias if c in CNAE_ETAPA), None)
                via_secundaria = bool(etapa)
            if not etapa:
                continue
            cnpj = norm_cnpj(r[0] + r[1] + r[2])
            tels = [f"({d}) {t}" for d, t in ((r[21], r[22]), (r[23], r[24])) if t.strip()] + [None, None]
            estab[cnpj] = {
                "cnpj": cnpj, "basico": r[0], "matriz": r[3] == "1", "cidade": cod_cidade[r[20]],
                "nome_fantasia": r[4].strip() or None,
                "data_abertura": data_iso(r[10]),
                "cnae": principal, "cnaes_secundarios": secundarias, "etapa": etapa,
                "via_secundaria": via_secundaria,
                "logradouro": " ".join(x for x in (r[13].strip(), r[14].strip()) if x),
                "numero": r[15].strip(), "complemento": r[16].strip() or None,
                "bairro": r[17].strip(), "cep": r[18].strip(),
                "telefone": tels[0], "telefone2": tels[1] if tels[1] != tels[0] else None, "email": (r[27].strip().lower() or None),
            }
            n += 1
        print(f"Estabelecimentos{i}: +{n} (total {len(estab)})", flush=True)

    basicos = {e["basico"] for e in estab.values()}
    empresas = {}
    for i in range(10):
        for r in rows(p(f"Empresas{i}.zip")):
            if r[0] in basicos:
                empresas[r[0]] = r
    print(f"Empresas: {len(empresas)} encontradas", flush=True)

    simples = {}
    for r in rows(p("Simples.zip")):
        if r[0] in basicos:
            simples[r[0]] = (r[1] == "S", r[4] == "S")
    print(f"Simples/MEI: {len(simples)} encontradas", flush=True)

    socios = defaultdict(list)
    for i in range(10):
        for r in rows(p(f"Socios{i}.zip")):
            if r[0] in basicos and len(socios[r[0]]) < 6:
                socios[r[0]].append({
                    "nome": r[2].strip(), "tipo": {"1": "PJ", "2": "PF"}.get(r[1], "Estrangeiro"),
                    "documento": r[3].strip(), "qualificacao": qualif.get(r[4], r[4]),
                    "desde": data_iso(r[5]),
                })
    print(f"Sócios: {sum(len(v) for v in socios.values())} de {len(socios)} empresas", flush=True)

    saida = []
    for e in estab.values():
        emp = empresas.get(e["basico"])
        try:
            capital = float((emp[4] if emp else "0").replace(".", "").replace(",", "."))
        except ValueError:
            capital = 0.0
        simp, mei = simples.get(e["basico"], (False, False))
        e.update({
            "razao_social": emp[1].strip() if emp else "",
            "natureza_juridica": naturezas.get(emp[2], emp[2]) if emp else None,
            "capital_social": capital,
            "porte": "MEI" if mei else PORTE.get(emp[5] if emp else "00", "Não informado"),
            "simples_nacional": simp, "mei": mei,
            "cnae_descricao": cnaes.get(e["cnae"], ""),
            "socios": socios.get(e["basico"], []),
        })
        saida.append(e)

    for k in cidades.CIDADES:
        lista = [e for e in saida if e["cidade"] == k]
        destino = os.path.join(RAW_DIR, f"{k}-{mes}.json")
        with open(destino, "w", encoding="utf-8") as f:
            json.dump(lista, f, ensure_ascii=False)
        print(f"\n✔ {len(lista)} empresas de {cidades.CIDADES[k]['nome']} nos nichos salvas em {destino}")
        resumo(mes, k)


def resumo(mes, cidade=cidades.PADRAO):
    with open(os.path.join(RAW_DIR, f"{cidade}-{mes}.json"), encoding="utf-8") as f:
        dados = json.load(f)
    print(f"\n{len(dados)} empresas ativas de {cidades.CIDADES[cidade]['nome']} nos nichos (data/receita/{cidade}-{mes}.json)")
    por = Counter(d["etapa"] for d in dados)
    pri = Counter(d["etapa"] for d in dados if not d["via_secundaria"])
    mei = Counter(d["etapa"] for d in dados if d["mei"] and not d["via_secundaria"])
    tel = Counter(d["etapa"] for d in dados if d["telefone"] and not d["via_secundaria"])
    print(f"{'etapa':16} {'total':>7} {'CNAE principal':>15} {'  MEI':>6} {'c/ telefone':>12}")
    for k in ORDEM:
        print(f"{k:16} {por[k]:7} {pri[k]:15} {mei[k]:6} {tel[k]:12}")


# ---------------------------------------------------------------- 3. importar
SITUACAO = {"01": "NULA", "02": "ATIVA", "03": "SUSPENSA", "04": "INAPTA", "08": "BAIXADA"}


def limpar_inativos(mes, upload=True):
    """Confere na Receita a situação de TODOS os CNPJs da base e tira os que não estão ativos
    (baixados, inaptos, suspensos, nulos). Leads do Google ligados a eles perdem o CNPJ."""
    import fichario_cnpj_manager as fm
    import cnpj_frontend

    pasta = os.path.join(RAW_DIR, mes)
    nomes = {c["receita"]: k for k, c in cidades.CIDADES.items()}
    cod_cidade = {r[0]: nomes[r[1].strip().upper()] for r in rows(os.path.join(pasta, "Municipios.zip")) if r[1].strip().upper() in nomes}
    with open(cnpj_frontend.JSON_PATH, encoding="utf-8") as f:
        base = json.load(f)
    cidade_de = {norm_cnpj(r["cnpj"]): cidades.por_municipio(r.get("municipio")) for r in base}
    alvo = {norm_cnpj(r["cnpj"]) for r in base}
    situacao = {}
    for i in range(10):
        for r in rows(os.path.join(pasta, f"Estabelecimentos{i}.zip")):
            if len(r) > 20:
                c = norm_cnpj(r[0] + r[1] + r[2])
                if c in alvo:
                    situacao[c] = (r[5], data_iso(r[6]), cod_cidade.get(r[20]) == cidade_de.get(c))
        print(f"Estabelecimentos{i}: {len(situacao)}/{len(alvo)} conferidos", flush=True)

    sair, mudou_cidade, sumiu = [], [], []
    for r in base:
        c = norm_cnpj(r["cnpj"])
        st = situacao.get(c)
        if st is None:
            sumiu.append(r)  # não está no arquivo da Receita: mantém, mas avisa
        elif st[0] != "02":
            r["situacao"] = SITUACAO.get(st[0], st[0])
            r["data_situacao"] = st[1]
            sair.append(r)
        elif not st[2]:
            mudou_cidade.append(r)
    sair_set = {norm_cnpj(r["cnpj"]) for r in sair + mudou_cidade}
    print(f"\nInativos: {len(sair)} " + str(Counter(r['situacao'] for r in sair)) +
          f" · mudaram de cidade: {len(mudou_cidade)} · não encontrados na Receita: {len(sumiu)}")
    if not sair_set:
        return
    with open(os.path.join(RAW_DIR, f"removidos-{mes}.json"), "w", encoding="utf-8") as f:
        json.dump(sair + mudou_cidade, f, ensure_ascii=False)  # cópia de segurança do que saiu

    if upload:
        lista = sorted(sair_set)
        for i in range(0, len(lista), 100):
            filtro = ",".join(lista[i:i + 100])
            req = urllib.request.Request(f"{fm.SUPABASE_URL}/rest/v1/cnpj_leads?cnpj=in.({filtro})", method="DELETE",
                                         headers={**fm.HEADERS_SUPABASE, "Prefer": "return=minimal"})
            urllib.request.urlopen(req, timeout=60).close()
        # leads do Google ligados a CNPJ baixado: tira o CNPJ (a empresa pode ter mudado de CNPJ)
        ligados = [r for r in sair + mudou_cidade if r.get("matched_lead_id")]
        for r in ligados:
            q = urllib.parse.quote(str(r["matched_lead_id"]))
            req = urllib.request.Request(f"{fm.SUPABASE_URL}/rest/v1/leads?id=eq.{q}&cnpj=eq.{urllib.parse.quote(r['cnpj_formatted'])}",
                                         method="PATCH", data=json.dumps({"cnpj": None}).encode(),
                                         headers={**fm.HEADERS_SUPABASE, "Prefer": "return=minimal"})
            urllib.request.urlopen(req, timeout=30).close()
        print(f"✔ Supabase: {len(lista)} CNPJs removidos; {len(ligados)} leads perderam o CNPJ inativo")

    places_path = os.path.join(BASE, "data", "default-places.json")
    with open(places_path, encoding="utf-8") as f:
        places = json.load(f)
    fmt_sair = {fmt_cnpj(c) for c in sair_set}
    for p in places:
        if p.get("cnpj") in fmt_sair:
            p["cnpj"] = None
    with open(places_path, "w", encoding="utf-8") as f:
        json.dump(places, f, ensure_ascii=False, indent=2)
    with open(os.path.join(BASE, "data", "default-places.js"), "w", encoding="utf-8") as f:
        f.write("window.DEFAULT_PLACES_DATA = window.DEFAULT_PLACES = " + json.dumps(places, ensure_ascii=False) + ";")
    restante = [r for r in base if norm_cnpj(r["cnpj"]) not in sair_set]
    cnpj_frontend.gravar(restante)
    print(f"✔ Base local: {len(base)} -> {len(restante)} CNPJs (cópia do que saiu em data/receita/removidos-{mes}.json)")


def ligar(cidade=cidades.PADRAO, upload=True):
    """Liga CNPJs já importados a leads do Google que chegaram depois (mesma cidade, mesma rua,
    mesmo nome ou telefone). O lead ganha CNPJ, CNAE, abertura e a nota da Receita."""
    import fichario_cnpj_manager as fm
    import cnpj_frontend

    cid = cidades.get(cidade)
    with open(cnpj_frontend.JSON_PATH, encoding="utf-8") as f:
        base = json.load(f)
    alvo = [r for r in base if cidades.por_municipio(r.get("municipio")) == cidade and not r.get("matched_lead_id")]
    m = fm.FicharioManager(cidade=cid["nome"], uf=cid["uf"])
    m.load_existing_leads()
    usados = {r["matched_lead_id"] for r in base if r.get("matched_lead_id")}
    ligados, leads = [], []
    for r in alvo:
        c = norm_cnpj(r["cnpj"])
        lead, tipo = m.match_with_existing_lead(c, r.get("razao_social"), r.get("nome_fantasia"), r.get("telefone"),
                                                r.get("logradouro"), outra_rua=r.get("porte") == "MEI")
        if not lead or lead["id"] in usados:
            continue
        usados.add(lead["id"])
        lead["cnpj"] = fmt_cnpj(c)
        lead["cnae"] = r.get("cnae_principal")
        if r.get("data_abertura"):
            lead["data_abertura"] = r["data_abertura"]
        socios = ", ".join(s["nome"] for s in (r.get("socios") or [])[:3]) or "Não listados"
        nota = (f"\n🏢 [Receita Federal]: Porte: {r.get('porte')} | Sócios: {socios} | "
                f"CNPJ: {fmt_cnpj(c)} | CNAE: {r.get('cnae_principal')}")
        if nota not in (lead.get("crm_notes") or ""):
            lead["crm_notes"] = ((lead.get("crm_notes") or "") + nota).strip()
        r["matched_lead_id"], r["match_type"] = lead["id"], tipo
        ligados.append(r)
        leads.append(lead)
    print(f"{cid['nome']}: {len(ligados)} CNPJs ligados a leads do Google "
          f"({dict(Counter(r['match_type'] for r in ligados))}) de {len(alvo)} sem ligação")
    if not ligados:
        return
    if upload:
        m.update_enriched_leads_in_supabase(leads)
        for r in ligados:
            req = urllib.request.Request(
                f"{fm.SUPABASE_URL}/rest/v1/cnpj_leads?cnpj=eq.{urllib.parse.quote(r['cnpj'])}", method="PATCH",
                data=json.dumps({"matched_lead_id": r["matched_lead_id"], "match_type": r["match_type"]}).encode(),
                headers={**fm.HEADERS_SUPABASE, "Prefer": "return=minimal"})
            urllib.request.urlopen(req, timeout=30).close()
    m.update_local_places(leads)
    cnpj_frontend.gravar(base)
    print("Próximo passo: python scripts/geocode_cnpj_leads.py  (os ligados passam a usar a posição do Google)")


def importar(mes, etapa=None, desde=None, incluir_mei=True, incluir_secundaria=False, upload=True, maximo=None,
             cidade=cidades.PADRAO):
    import fichario_cnpj_manager as fm  # usa a mesma checagem de duplicidade/ligação a leads
    cid = cidades.get(cidade)

    with open(os.path.join(RAW_DIR, f"{cidade}-{mes}.json"), encoding="utf-8") as f:
        dados = json.load(f)
    sel = [d for d in dados
           if (not etapa or d["etapa"] == etapa)
           and (incluir_secundaria or not d["via_secundaria"])
           and (incluir_mei or not d["mei"])
           and (not desde or (d["data_abertura"] or "") >= desde)]
    sel.sort(key=lambda d: (d["telefone"] is None, d["mei"], -(d["capital_social"] or 0)))
    if maximo:
        sel = sel[:maximo]
    print(f"Selecionadas {len(sel)} empresas da Receita para importar.")

    m = fm.FicharioManager(cidade=cid["nome"], uf=cid["uf"])
    m.load_existing_leads()
    ja = {norm_cnpj(c) for c in m.already_collected_cnpjs}

    novos, enriquecidos = [], []
    for d in sel:
        c = d["cnpj"]
        if c in ja:
            continue
        # Outra rua só para MEI (registrado no endereço do dono); redes e filiais têm o mesmo nome em vários lugares
        lead, tipo = m.match_with_existing_lead(c, d["razao_social"], d["nome_fantasia"], d["telefone"], d["logradouro"],
                                                outra_rua=d["mei"])
        if lead:
            lead["cnpj"] = fmt_cnpj(c)
            lead["cnae"] = cnae_fmt(d["cnae"])
            if d["data_abertura"]:
                lead["data_abertura"] = d["data_abertura"]
            socios = ", ".join(s["nome"] for s in d["socios"][:3]) or "Não listados"
            nota = (f"\n🏢 [Receita Federal]: Porte: {d['porte']} | Sócios: {socios} | "
                    f"CNPJ: {fmt_cnpj(c)} | CNAE: {cnae_fmt(d['cnae'])}")
            if nota not in (lead.get("crm_notes") or ""):
                lead["crm_notes"] = ((lead.get("crm_notes") or "") + nota).strip()
            enriquecidos.append(lead)
        bairro = d["bairro"]
        novos.append({
            "cnpj": c, "cnpj_formatted": fmt_cnpj(c),
            "razao_social": d["razao_social"], "nome_fantasia": d["nome_fantasia"],
            "situacao": "ATIVA", "data_abertura": d["data_abertura"],
            "porte": d["porte"], "capital_social": d["capital_social"],
            "cnae_principal": cnae_fmt(d["cnae"]), "cnae_descricao": d["cnae_descricao"],
            "faixa_receita_estimada": {"MEI": "até R$ 81 mil/ano (MEI)", "ME": "até R$ 360 mil/ano (ME)",
                                       "EPP": "R$ 360 mil a R$ 4,8 milhões/ano (EPP)"}.get(
                d["porte"], "acima de R$ 4,8 milhões/ano ou não enquadrada"),
            "faturamento_estimado_central": 0.0, "funcionarios_estimados": 0,
            "logradouro": d["logradouro"], "numero": d["numero"], "complemento": d["complemento"],
            "bairro": bairro, "cep": d["cep"], "municipio": cid["receita"], "uf": UF,
            "endereco_completo": f"{d['logradouro']}, {d['numero']} - {bairro}, {cid['nome']}-{UF}",
            "telefone": d["telefone"], "email": d["email"], "socios": d["socios"],
            "simples_nacional": d["simples_nacional"], "natureza_juridica": d["natureza_juridica"],
            "matched_lead_id": lead["id"] if lead else None, "match_type": tipo,
            "is_ghost_suspect": False, "ghost_reason": None, "ghost_count_at_address": 1,
        })
        ja.add(c)

    print(f"Novos CNPJs: {len(novos)} · ligados a leads que já existiam: {len(enriquecidos)}")
    if not novos:
        return
    if upload:
        m.save_cnpj_leads_to_supabase(novos)
        m.update_enriched_leads_in_supabase(enriquecidos)
    m.save_local_backup(novos)
    m.update_local_places(enriquecidos)
    print("\nPróximo passo: python scripts/geocode_cnpj_leads.py  (coloca os novos CNPJs no mapa)")


def main():
    ap = argparse.ArgumentParser(description="Dados abertos do CNPJ (Receita Federal) -> CityMap Hub")
    ap.add_argument("acoes", nargs="+", choices=["baixar", "filtrar", "resumo", "importar", "limpar", "ligar"])
    ap.add_argument("--mes", required=True, help="Pasta do mês na Receita, ex.: 2026-11")
    ap.add_argument("--etapa", choices=ORDEM, help="Importar só uma etapa de nichos")
    ap.add_argument("--novas-desde", help="Importar só empresas abertas a partir desta data (AAAA-MM-DD)")
    ap.add_argument("--sem-mei", action="store_true", help="Não importar MEIs")
    ap.add_argument("--incluir-secundaria", action="store_true",
                    help="Incluir empresas cujo nicho aparece só no CNAE secundário")
    ap.add_argument("--max", type=int, help="Máximo de empresas nesta importação")
    ap.add_argument("--sem-supabase", action="store_true")
    ap.add_argument("--cidade", choices=list(cidades.CIDADES), default=cidades.PADRAO,
                    help="Cidade para importar/resumir (filtrar e limpar valem para todas)")
    a = ap.parse_args()
    for acao in a.acoes:
        if acao == "baixar":
            baixar(a.mes)
        elif acao == "filtrar":
            filtrar(a.mes)
        elif acao == "ligar":
            ligar(a.cidade, not a.sem_supabase)
        elif acao == "limpar":
            limpar_inativos(a.mes, not a.sem_supabase)
        elif acao == "resumo":
            resumo(a.mes, a.cidade)
        else:
            importar(a.mes, a.etapa, a.novas_desde, not a.sem_mei, a.incluir_secundaria,
                     not a.sem_supabase, a.max, a.cidade)


if __name__ == "__main__":
    main()
