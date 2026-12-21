#!/usr/bin/env python3
"""Pre-render the stock-details template with the public dashboard workbook.

Run with --symbol AAPL:US for one page, or --all-from-rankings for the whole
configured set. The template defines metric units and comparison rules used by
both this generator and the browser XLSX fallback.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path
from statistics import median
from typing import Any

from bs4 import BeautifulSoup, Tag
from openpyxl import load_workbook


def sanitize_symbol_for_filename(symbol: str) -> str:
    s = re.sub(r"[:/\\\s]+", "-", symbol.strip().upper())
    return re.sub(r"[^A-Z0-9._-]", "", s) or "SYMBOL"


def numeric(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        return None
    try:
        number = float(value)
    except ValueError:
        return None
    return number if math.isfinite(number) else None


def capex_outflow(row: dict[str, Any]) -> float | None:
    capex = numeric(row.get("capex"))
    if capex is None or (capex == -1 and row.get("capex_one_unit_verified") is not True):
        return None
    return -capex


def metric_value(row: dict[str, Any], card: Tag) -> tuple[float | None, str | None]:
    raw = numeric(row.get(card["data-metric"]))
    if raw is None:
        return None, "missing"

    value = raw + float(card.get("data-offset", 0))
    minimum = card.get("data-minimum")
    if minimum == "positive" and value <= 0:
        return None, "unusable"
    if minimum not in (None, "positive") and value < float(minimum):
        return None, "unusable"

    for field in card.get("data-positive", "").split():
        if field == "capex_outflow":
            if "capex" not in row:
                continue
            number = capex_outflow(row)
        elif field in row:
            number = numeric(row[field])
        else:
            continue
        if number is None or number <= 0:
            return None, "unusable"

    field = card.get("data-present")
    if field in row and numeric(row[field]) is None:
        return None, "unusable"
    return value, None


def format_parts(value: float, unit: str) -> tuple[str, float, str]:
    units = {
        "percent": (100, "%", 2),
        "percentage-points": (100, " pp", 2),
        "points": (100, " pts", 2),
        "multiple": (1, "×", 2),
        "billions": (1e-9, " billion", 2),
        "years": (1, " year" if value == 1 else " years", 0 if value % 1 == 0 else 1),
        "product": (1, "", 2),
    }
    scale, suffix, decimals = units[unit]
    amount = f"{value * scale:.{decimals}f}"
    return amount.lstrip("-") if float(amount) == 0 else amount, scale, suffix


def format_value(value: float | None, unit: str) -> str:
    if value is None:
        return "—"
    amount, _, suffix = format_parts(value, unit)
    return amount + suffix


def comparison(
    value: float | None, result: str | None, typical: float | None, card: Tag, band: float
) -> str:
    if value is None:
        return result or "missing"
    direction = card.get("data-direction")
    if not direction:
        return "scenario"
    if typical is None:
        return "no-benchmark"

    delta = value - typical
    unit = card["data-unit"]
    if format_value(value, unit) == format_value(typical, unit) or abs(delta) <= abs(typical) * band:
        return "similar"
    return "better" if (delta > 0) == (direction == "higher") else "worse"


RESULT_LABELS = {
    "better": "Better than typical",
    "similar": "Similar to typical",
    "worse": "Worse than typical",
    "missing": "Data unavailable",
    "unusable": "Comparison unavailable",
    "no-benchmark": "Benchmark unavailable",
    "scenario": "Scenario estimate",
}


def result_label(result: str, value: float | None, typical: float | None, unit: str) -> str:
    label = RESULT_LABELS[result]
    if result not in {"better", "worse"}:
        return label
    assert value is not None and typical is not None
    amount, scale, _ = format_parts(value, unit)
    benchmark_amount, _, _ = format_parts(typical, unit)
    delta = (float(amount) - float(benchmark_amount)) / scale
    gap = format_value(abs(delta), "percentage-points" if unit == "percent" else unit)
    return f"{label} · {gap} {'higher' if delta > 0 else 'lower'}"


def screen_label(value: float | None, card: Tag) -> str:
    if value is None:
        result = "Unavailable"
    else:
        target = float(card["data-target"])
        passes = {
            "at-least": value >= target,
            "equal": value == target,
            "above": value > target,
            "below": value < target,
        }
        result = "Meets target" if passes[card["data-screen"]] else "Misses target"
    return f'{result} · Graham-style target is {card["data-target-label"]}.'


def read_xlsx_rows(xlsx_path: Path) -> list[dict[str, Any]]:
    wb = load_workbook(xlsx_path, data_only=True, read_only=True)
    try:
        rows = wb[wb.sheetnames[0]].iter_rows(values_only=True)
        headers = [str(value).strip() if value is not None else "" for value in next(rows, ())]
        return [dict(zip(headers, values)) for values in rows]
    finally:
        wb.close()


def row_symbol(row: dict[str, Any]) -> str:
    for field, value in row.items():
        if field.lower() in {"symbol", "ticker", "tick", "tic"} and isinstance(value, str) and value.strip():
            return value.strip().upper()
    return ""


def compute_medians(rows: list[dict[str, Any]], template: BeautifulSoup) -> dict[str, float | None]:
    medians = {}
    for card in template.select("[data-metric][data-direction]"):
        values = [value for row in rows if (value := metric_value(row, card)[0]) is not None]
        medians[card["data-metric"]] = median(values) if values else None
    return medians


def find_stock_row(rows: list[dict[str, Any]], symbol: str) -> dict[str, Any] | None:
    exact = next((row for row in rows if row_symbol(row) == symbol), None)
    if exact or ":" in symbol:
        return exact
    return next((row for row in rows if row_symbol(row).split(":", 1)[0] == symbol), None)


def render_html(
    template_html: str,
    symbol: str,
    stock_data: dict[str, Any],
    medians: dict[str, float | None],
    asset_prefix: str = "",
    *,
    company_count: int,
) -> str:
    soup = BeautifulSoup(template_html, "html.parser")
    soup.title.string = f"{symbol} Financial Analysis | BayesDemon"
    soup.find(id="stock-symbol-header").string = symbol
    soup.body["data-stock-symbol"] = symbol
    soup.body["data-prerendered"] = "1"
    signals_link = soup.find(id="stock-signals-link")
    if signals_link is not None:
        base_sym = symbol.split(":", 1)[0]
        signals_link["href"] = f"index.html?ticker={base_sym}#portfolio"

    fiscal_year = numeric(stock_data.get("fiscal_year_number"))
    period = "Annual company data" if fiscal_year is None else f"Fiscal year {fiscal_year:g}"
    date = re.match(r"^\d{4}-\d{2}-\d{2}(?=$|[ T])", str(stock_data.get("period_end_date", "")))
    soup.find(id="stock-period").string = f"{period} · Period ended {date[0]}" if date else period
    soup.find(id="stock-cohort").string = f"{company_count:,} companies in the dashboard."
    soup.find(id="stock-data-status").decompose()
    soup.noscript.decompose()

    for asset, attribute in (("link", "href"), ("script", "src"), ("a", "href")):
        for tag in soup.find_all(asset, attrs={attribute: True}):
            href = tag[attribute]
            if asset == "script" and href.split("?", 1)[0] in {
                "js/xlsx.full.min.js", "js/stock_details_page.js"
            }:
                tag.decompose()
            elif href and not href.startswith(("#", "/", "../")) and ":" not in href.split("/", 1)[0]:
                tag[attribute] = f"{asset_prefix}{href}"

    band = float(soup.main["data-median-band"])
    for card in soup.select("[data-metric]"):
        field = card["data-metric"]
        unit = card["data-unit"]
        value, reason = metric_value(stock_data, card)
        typical = medians.get(field)
        result = comparison(value, reason, typical, card, band)
        card["data-result"] = result

        card.select_one("[data-value]").string = format_value(value, unit)
        benchmark = card.select_one("[data-median]")
        if benchmark is not None:
            benchmark.string = format_value(typical, unit)
        card.select_one("[data-comparison]").string = result_label(result, value, typical, unit)

        screen = card.select_one(".stock-screen")
        if screen is not None:
            screen.string = screen_label(value, card)
            del screen["hidden"]

    for summary in soup.select("[data-summary]"):
        group = soup.find(id=summary["data-summary"])
        results = Counter(card["data-result"] for card in group.select("[data-metric][data-direction]"))
        kinds = ("better", "similar", "worse")
        results["unavailable"] = sum(count for result, count in results.items() if result not in kinds)
        summary.string = " · ".join(f"{results[result]} {result}" for result in (*kinds, "unavailable") if results[result])

    return str(soup)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Pre-render stock-details.html for SEO"
    )
    parser.add_argument(
        "--symbol", default="AAPL", help="Ticker to render (default: AAPL)"
    )
    parser.add_argument(
        "--all-from-rankings",
        action="store_true",
        help="Generate pages for every symbol found in rank_companies JSON",
    )
    parser.add_argument(
        "--rankings-json",
        default="rank_companies/rank_companies.json",
        help="Rankings JSON path (default: rank_companies/rank_companies.json)",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Optional limit for batch mode (useful for quick tests)",
    )
    parser.add_argument(
        "--no-clean",
        action="store_true",
        help="Do not delete stale HTML files in the output directory during batch mode",
    )
    parser.add_argument(
        "--template",
        default="stock-details.html",
        help="Template HTML file (default: stock-details.html)",
    )
    parser.add_argument(
        "--xlsx",
        default="data/financials_analysis_dashboard_offset_0.xlsx",
        help="XLSX data file (default: data/financials_analysis_dashboard_offset_0.xlsx)",
    )
    parser.add_argument(
        "--out",
        default=None,
        help="Output HTML path. If omitted, uses --out-dir/<SYMBOL>.html",
    )
    parser.add_argument(
        "--out-dir",
        default="stocks",
        help="Output directory relative to site root (default: stocks)",
    )
    args = parser.parse_args()

    # VS Code / IDE convenience: when you click “Run Python File”, no CLI args
    # are provided. In that case, default to batch generation from rankings.
    if len(sys.argv) == 1:
        args.all_from_rankings = True

    root = Path(__file__).resolve().parent
    template_path = (root / args.template).resolve()
    xlsx_path = (root / args.xlsx).resolve()

    if not template_path.exists():
        raise SystemExit(f"Template not found: {template_path}")
    if not xlsx_path.exists():
        raise SystemExit(f"XLSX not found: {xlsx_path}")

    template_html = template_path.read_text(encoding="utf-8")

    # Load and precompute all data once (fast for batch mode)
    rows = [row for row in read_xlsx_rows(xlsx_path) if row_symbol(row)]
    medians = compute_medians(rows, BeautifulSoup(template_html, "html.parser"))

    # Compute how many levels deep the output folder is relative to the site root.
    # This lets us write asset URLs like ../styles.css for /stocks/*.html.
    out_dir_path = (root / str(args.out_dir).strip()).resolve()
    asset_prefix = ""
    try:
        rel_parent = out_dir_path.relative_to(root)
        depth = len(rel_parent.parts)
        if depth > 0:
            asset_prefix = "../" * depth
    except ValueError:
        asset_prefix = ""

    def write_one(symbol: str) -> bool:
        sym = str(symbol).strip().upper()
        if not sym:
            return False

        safe_sym = sanitize_symbol_for_filename(sym)
        out_path = (
            Path(args.out)
            if args.out and not args.all_from_rankings
            else (out_dir_path / f"{safe_sym}.html")
        )
        out_path.parent.mkdir(parents=True, exist_ok=True)

        stock_row = find_stock_row(rows, sym)
        if stock_row is None:
            return False

        rendered = render_html(
            template_html, sym, stock_row, medians, asset_prefix, company_count=len(rows)
        )
        out_path.write_text(rendered, encoding="utf-8")
        print(f"Wrote: {out_path}")
        return True

    if args.all_from_rankings:
        rankings_path = (root / args.rankings_json).resolve()
        if not rankings_path.exists():
            raise SystemExit(f"Rankings JSON not found: {rankings_path}")

        raw = json.loads(rankings_path.read_text(encoding="utf-8"))
        if not isinstance(raw, list):
            raise SystemExit("Rankings JSON must be a list of objects")

        symbols: list[str] = []
        for obj in raw:
            if isinstance(obj, dict) and "symbol" in obj:
                symbols.append(str(obj["symbol"]))

        # Unique, stable order
        seen: set[str] = set()
        unique_symbols: list[str] = []
        for s in symbols:
            key = str(s).strip().upper()
            if not key or key in seen:
                continue
            seen.add(key)
            unique_symbols.append(key)

        if args.limit is not None:
            unique_symbols = unique_symbols[: max(0, args.limit)]

        # In batch mode, keep the /stocks folder in sync with the JSON:
        # delete any existing HTML files that no longer correspond to a symbol.
        expected_files = {
            f"{sanitize_symbol_for_filename(sym)}.html" for sym in unique_symbols
        }
        if not args.no_clean:
            out_dir_path.mkdir(parents=True, exist_ok=True)
            deleted = 0
            kept = 0
            for p in out_dir_path.glob("*.html"):
                # Only manage files directly under the output directory.
                if p.name in expected_files:
                    kept += 1
                    continue
                try:
                    p.unlink()
                    deleted += 1
                except OSError:
                    # If a file can't be deleted, just skip it.
                    pass
            if deleted:
                print(
                    f"Cleaned: removed {deleted} stale HTML file(s) from {out_dir_path}"
                )

        print(f"Batch prerender: {len(unique_symbols)} symbols → {out_dir_path}")

        ok = 0
        missing = 0
        for sym in unique_symbols:
            if write_one(sym):
                ok += 1
            else:
                missing += 1

        print(f"Done. Generated: {ok}. Missing in XLSX: {missing}.")
        # The homepage uses the sitemap as its directory of static company pages.
        if out_dir_path == root / "stocks" and args.limit is None:
            from generate_sitemap import build_sitemap_xml

            sitemap = build_sitemap_xml(root, "https://bayesdemon.com/", include_lastmod=True)
            (root / "sitemap.xml").write_text(sitemap, encoding="utf-8")
        return 1 if missing else 0

    # Single-symbol mode
    symbol = str(args.symbol).strip().upper()
    if not symbol:
        raise SystemExit("--symbol is required")

    if write_one(symbol):
        return 0
    raise SystemExit(f"Symbol not found in XLSX: {symbol}")


if __name__ == "__main__":
    raise SystemExit(main())
