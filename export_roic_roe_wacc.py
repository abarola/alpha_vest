"""Export public profitability and cost-of-capital metrics (ROIC, ROE, WACC).

Run after portfolio_as_company_analysis; also called by the portfolio publisher.
Strictly excludes personal portfolio weights, quantities, and balances.
No network calls or changes to financial calculations.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import os
from pathlib import Path
import re
import tempfile

SITE = Path(__file__).resolve().parent
DEFAULT_SOURCE = (
    SITE.parent
    / "Portfolio_analysis/company_analysis/financial_statement"
    / "Output/portfolio_as_company/portfolio_company_roic_roe_wacc.csv"
)
DEFAULT_OUTPUT = SITE / "data/roic_roe_wacc.json"


def _clean_float(raw, ndigits: int = 4) -> float | None:
    if raw is None or raw == "":
        return None
    try:
        val = float(raw)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(val):
        return None
    return round(val, ndigits)


def _clean_int(raw) -> int | None:
    if raw is None or raw == "":
        return None
    try:
        val = float(raw)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(val):
        return None
    return int(round(val))


def _clean_iso_date(raw) -> str | None:
    if raw is None:
        return None
    text = str(raw).strip()
    if re.match(r"^\d{4}-\d{2}-\d{2}$", text):
        return text
    if re.match(r"^\d{8}$", text):
        return f"{text[:4]}-{text[4:6]}-{text[6:8]}"
    return None


def _resolve_details_url(ticker: str, stocks_dir: Path) -> str | None:
    if not ticker or not stocks_dir.is_dir():
        return None
    for name in (f"{ticker}-US.html", f"{ticker.replace('.', '-')}-US.html", f"{ticker}.html"):
        if (stocks_dir / name).is_file():
            return f"stocks/{name}"
    return None


def build_roic_roe_wacc_payload(rows: list[dict], *, stocks_dir: Path | None = None) -> dict:
    """Build strictly public ROIC/ROE/WACC JSON payload (no personal weights)."""
    stocks_root = Path(stocks_dir) if stocks_dir is not None else SITE / "stocks"
    companies: list[dict] = []
    wacc_dates: list[str] = []
    period_dates: list[str] = []

    for row in rows:
        ticker = str(row.get("ticker") or "").strip()
        if not ticker:
            continue
        roic = _clean_float(row.get("roic"), 4)
        roe = _clean_float(row.get("roe"), 4)
        wacc = _clean_float(row.get("wacc"), 4)
        spread = _clean_float(row.get("roic_minus_wacc"), 4)
        if spread is None and roic is not None and wacc is not None:
            spread = round(roic - wacc, 4)
        above_wacc: bool | None = None
        if spread is not None:
            above_wacc = spread > 0
        elif str(row.get("roic_above_wacc_flag") or "").strip().lower() in ("true", "false"):
            above_wacc = str(row.get("roic_above_wacc_flag")).strip().lower() == "true"

        wacc_date = _clean_iso_date(row.get("wacc_snapshot_date"))
        roic_period_end = _clean_iso_date(row.get("roic_period_end_date"))
        if wacc_date:
            wacc_dates.append(wacc_date)
        if roic_period_end:
            period_dates.append(roic_period_end)

        companies.append(
            {
                "ticker": ticker,
                "roic": roic,
                "roicFiscalYear": _clean_int(row.get("roic_fiscal_year")),
                "roicPeriodEnd": roic_period_end,
                "roe": roe,
                "roeFiscalYear": _clean_int(row.get("roe_fiscal_year")),
                "wacc": wacc,
                "waccDate": wacc_date,
                "spread": spread,
                "aboveWacc": above_wacc,
                "beta": _clean_float(row.get("beta"), 3),
                "costOfEquity": _clean_float(row.get("cost_of_equity"), 4),
                "detailsUrl": _resolve_details_url(ticker, stocks_root),
            }
        )

    if not companies:
        raise ValueError("ROIC/ROE/WACC source produced no companies")

    # Sort by ROIC - WACC spread descending (nulls last per L003)
    companies.sort(
        key=lambda c: (
            c["spread"] is None,
            -(c["spread"] if c["spread"] is not None else 0.0),
            c["ticker"],
        )
    )

    as_of = max(wacc_dates) if wacc_dates else (max(period_dates) if period_dates else None)
    return {
        "schemaVersion": 1,
        "asOf": as_of,
        "source": "Financial statements (annual ROIC/ROE) and WACC snapshot",
        "companies": companies,
    }


def export(source: Path = DEFAULT_SOURCE, destination: Path = DEFAULT_OUTPUT, *, stocks_dir: Path | None = None) -> dict:
    with Path(source).open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    if not rows:
        raise ValueError("ROIC/ROE/WACC source is empty")
    payload = build_roic_roe_wacc_payload(rows, stocks_dir=stocks_dir)

    target = Path(destination)
    target.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(payload, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    fd, tmp_name = tempfile.mkstemp(prefix=".roic_wacc_", suffix=".json", dir=str(target.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(serialized)
        tmp_path.chmod(0o644)
        os.replace(tmp_path, target)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise
    return payload


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    result = export(args.source, args.output)
    print(f"Exported {len(result['companies'])} companies to {args.output}")
