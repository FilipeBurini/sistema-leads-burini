"""
Importa estabelecimentos de uma cidade (scripts/cidades.py) do Google Maps via Apify (actor compass/crawler-google-places),
por etapa de nichos (scripts/nichos.py), e alimenta o sistema sem duplicar.

Requisitos (variáveis de ambiente, NUNCA no código):
  APIFY_TOKEN            token da sua conta Apify
  SUPABASE_SERVICE_KEY   chave secreta do Supabase (opcional: sem ela só atualiza os arquivos locais)

Uso:
  python scripts/apify_google_maps.py --etapa auto            (12 locais por termo, ~US$ 0,05 por termo)
  python scripts/apify_google_maps.py --cidade orlandia --etapa todas --por-termo 6   (todos os nichos numa execução)
  python scripts/apify_google_maps.py --listar
  python scripts/apify_google_maps.py --reimportar data/apify/auto.json   (sem gastar créditos)

O resultado bruto fica em data/apify/<etapa>.json (fora do Git).
"""
import argparse
import importlib.util
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from nichos import ETAPAS, ORDEM  # noqa: E402
import cidades  # noqa: E402

ACTOR = "compass~crawler-google-places"
PRECO_LOCAL_USD = 0.004   # plano gratuito: US$ 0,004 por local
API = "https://api.apify.com/v2"
RAW_DIR = os.path.join(BASE, "data", "apify")


def load_sync():
    spec = importlib.util.spec_from_file_location("sync_scraper", os.path.join(HERE, "sync-scraper-to-mapeador.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod




def api(method, path, token, body=None, params=None, timeout=60):
    url = f"{API}{path}"
    if params:
        url += "?" + urllib.parse.urlencode(params)
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        sys.exit(f"Apify recusou {method} {path}: HTTP {e.code} - {e.read().decode('utf-8', 'replace')[:500]}")


def saldo_do_mes(token):
    """Quanto da cota mensal do Apify ainda resta (plano gratuito: US$ 5)."""
    d = api("GET", "/users/me/limits", token)["data"]
    limite = d.get("limits", {}).get("maxMonthlyUsageUsd")
    usado = d.get("current", {}).get("monthlyUsageUsd", 0)
    return limite, usado


def run_actor(token, terms, per_term, max_usd, cidade):
    actor_input = {
        "searchStringsArray": terms,
        "locationQuery": f"{cidade['nome']}, São Paulo, Brasil",
        "maxCrawledPlacesPerSearch": per_term,
        "language": "pt-BR",
        # sem skipClosedPlaces: é um filtro cobrado à parte; fechados são descartados em to_rows
        "scrapePlaceDetailPage": False,
        "scrapeContacts": False,
        "maxReviews": 0,
        "maxImages": 0,
    }
    params = {"maxTotalChargeUsd": max_usd} if max_usd else None
    run = api("POST", f"/acts/{ACTOR}/runs", token, actor_input, params)["data"]
    run_id = run["id"]
    print(f"▶ Execução iniciada no Apify: {run_id} ({len(terms)} termos, até {per_term} locais por termo, teto US$ {max_usd})")
    status = run["status"]
    t0 = time.time()
    while status in ("READY", "RUNNING"):
        time.sleep(15)
        run = api("GET", f"/actor-runs/{run_id}", token)["data"]
        status = run["status"]
        print(f"   [{int(time.time() - t0)}s] {status} · itens: {run.get('stats', {}).get('resultCount', '?')}", flush=True)
    usage = run.get("usageTotalUsd")
    print(f"✔ Execução terminou: {status}" + (f" · custo US$ {usage:.3f}" if isinstance(usage, (int, float)) else ""))
    if status not in ("SUCCEEDED", "TIMED-OUT", "ABORTED"):
        sys.exit(f"Execução falhou ({status}). Veja no console do Apify: run {run_id}")
    items, offset = [], 0
    while True:
        chunk = api("GET", f"/datasets/{run['defaultDatasetId']}/items", token,
                    params={"clean": "true", "format": "json", "offset": offset, "limit": 1000})
        items.extend(chunk)
        if len(chunk) < 1000:
            break
        offset += 1000
    return items


def to_rows(items, chave=cidades.PADRAO):
    """Formato do Apify -> formato que o sync-scraper-to-mapeador.py entende."""
    rows, skipped = [], 0
    for it in items:
        loc = it.get("location") or {}
        lat, lng = loc.get("lat"), loc.get("lng")
        if lat is None or lng is None or not cidades.dentro(chave, lat, lng) or it.get("permanentlyClosed"):
            skipped += 1
            continue
        hours = it.get("openingHours") or []
        rows.append({
            "place_id": it.get("placeId") or it.get("cid"),
            "title": it.get("title"),
            "category": it.get("categoryName") or ", ".join(it.get("categories") or []) or "Geral",
            "address": it.get("address") or "",
            "lat": lat, "lng": lng,
            "phone": it.get("phone") or it.get("phoneUnformatted") or "",
            "rating": it.get("totalScore") or "",
            "review_count": it.get("reviewsCount") or "",
            "website": it.get("website") or "",
            "thumbnail": it.get("imageUrl") or "",
            "hours": "; ".join(f"{h.get('day')}: {h.get('hours')}" for h in hours if isinstance(h, dict)),
        })
    print(f"Filtrados {len(rows)} locais em {cidades.CIDADES[chave]['nome']} ({skipped} fora da cidade, fechados ou sem coordenadas).")
    return rows


def main():
    ap = argparse.ArgumentParser(description="Google Maps (Apify) -> CityMap Hub, por etapa de nichos")
    ap.add_argument("--etapa", choices=ORDEM + ["todas"])
    ap.add_argument("--cidade", choices=list(cidades.CIDADES), default=cidades.PADRAO)
    ap.add_argument("--por-termo", type=int, default=12, help="Máximo de locais por termo de busca (padrão 12)")
    ap.add_argument("--teto-usd", type=float, help="Gasto máximo desta execução (padrão: termos x locais x US$ 0,004)")
    ap.add_argument("--reserva-usd", type=float, default=0.25, help="Sobra mínima da cota do mês que nunca é usada (padrão 0,25)")
    ap.add_argument("--reimportar", help="Reprocessa um JSON bruto já baixado, sem gastar créditos")
    ap.add_argument("--sem-supabase", action="store_true", help="Só atualiza os arquivos locais")
    ap.add_argument("--listar", action="store_true", help="Mostra as etapas e os termos")
    a = ap.parse_args()

    if a.listar:
        for k in ORDEM:
            print(f"{k:16} {ETAPAS[k]['nome']}: {', '.join(ETAPAS[k]['maps'])}")
        return

    if a.reimportar:
        with open(a.reimportar, encoding="utf-8") as f:
            items = json.load(f)
        label = os.path.splitext(os.path.basename(a.reimportar))[0]
        if not a.cidade or a.cidade == cidades.PADRAO:  # 'orlandia-todas.json' -> orlandia
            a.cidade = next((k for k in cidades.CIDADES if label.startswith(k + "-")), cidades.PADRAO)
    else:
        if not a.etapa:
            ap.error("informe --etapa (ou --listar / --reimportar)")
        token = os.environ.get("APIFY_TOKEN", "").strip()
        if not token:
            sys.exit("Defina a variável de ambiente APIFY_TOKEN (Apify > Settings > API & Integrations).")
        terms = [t for k in ORDEM for t in ETAPAS[k]["maps"]] if a.etapa == "todas" else ETAPAS[a.etapa]["maps"]
        # o Apify recusa teto abaixo de US$ 0,50; o gasto real continua limitado por locais x preço
        teto = a.teto_usd or max(0.5, round(len(terms) * a.por_termo * PRECO_LOCAL_USD + 0.01, 2))
        limite, usado = saldo_do_mes(token)
        if limite is not None:
            livre = limite - usado - a.reserva_usd
            print(f"Cota do Apify no mês: US$ {usado:.2f} usados de US$ {limite:.2f}")
            if livre < 0.05:
                sys.exit("Cota do mês esgotada (respeitando a reserva). Nada foi gasto.")
            if teto > livre:
                print(f"Teto reduzido de US$ {teto:.2f} para US$ {livre:.2f} para não passar da cota.")
                teto = round(livre, 2)
        items = run_actor(token, terms, a.por_termo, teto, cidades.get(a.cidade))
        os.makedirs(RAW_DIR, exist_ok=True)
        label = a.etapa if a.cidade == cidades.PADRAO else f"{a.cidade}-{a.etapa}"
        with open(os.path.join(RAW_DIR, f"{label}.json"), "w", encoding="utf-8") as f:
            json.dump(items, f, ensure_ascii=False)
        print(f"Resultado bruto salvo em data/apify/{label}.json ({len(items)} itens)")

    sync = load_sync()
    added = sync.sync_rows(to_rows(items, a.cidade), append=True, upload=not a.sem_supabase, label=label)
    print(f"\n🏁 Etapa {label}: +{len(added)} leads novos no sistema.")


if __name__ == "__main__":
    main()
