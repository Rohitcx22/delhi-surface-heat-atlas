"""Finalize Delhi ward heat ranking CSV (v2) from Earth Engine raw exports.

Reads:
  - data/raw/delhi_ward_heat_raw_2022_2026.csv
  - data/raw/delhi_ward_v2_means.csv
  - data/raw/delhi_ward_v2_spread.csv

Writes:
  - data/delhi_ward_heat_ranking_2022_2026.csv

Computes:
  - Ranks across all 252 areas (hottest, greenest) & 250 MCD wards (hottest, exposure)
  - Within-ward p10–p90 spread (°C)
  - OLS regression residual (lst_5yr_C minus greenness-predicted LST)
  - Transparent screening metric: excess_heat_person_score =
      round(total_pop * max(0, lst_5yr_C - city_median_lst)) for MCD wards
"""

from __future__ import annotations

import csv
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
RAW_BASE = RAW_DIR / "delhi_ward_heat_raw_2022_2026.csv"
RAW_MEANS = RAW_DIR / "delhi_ward_v2_means.csv"
RAW_SPREAD = RAW_DIR / "delhi_ward_v2_spread.csv"
OUT_CSV = ROOT / "data" / "delhi_ward_heat_ranking_2022_2026.csv"

MCD_NAME = "Municipal Corporation of Delhi"


def parse_optional_int(val: str) -> str:
    val = (val or "").strip()
    if val == "":
        return ""
    try:
        return str(int(round(float(val))))
    except ValueError:
        return ""


def row_key(r: dict[str, str]) -> str:
    lb = (r.get("local_body") or "").strip()
    if lb == MCD_NAME:
        return f"MCD:{int(round(float(r['Ward_No'])))}"
    return f"NON:{lb}"


def load_indexed(path: Path) -> dict[str, dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    if len(rows) != 252:
        raise ValueError(f"Expected 252 rows in {path.name}, found {len(rows)}")
    return {row_key(r): r for r in rows}


def ols_fit(xs: list[float], ys: list[float]) -> tuple[float, float, float]:
    mx = statistics.mean(xs)
    my = statistics.mean(ys)
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    den = sum((x - mx) ** 2 for x in xs)
    slope = num / den
    intercept = my - slope * mx
    ss_res = sum((y - (slope * x + intercept)) ** 2 for x, y in zip(xs, ys))
    ss_tot = sum((y - my) ** 2 for y in ys)
    r2 = 1.0 - (ss_res / ss_tot)
    return slope, intercept, r2


def main() -> None:
    base_idx = load_indexed(RAW_BASE)
    means_idx = load_indexed(RAW_MEANS)
    spread_idx = load_indexed(RAW_SPREAD)

    if set(base_idx) != set(means_idx) or set(base_idx) != set(spread_idx):
        raise ValueError("Key mismatch between base, v2 means, and v2 spread CSVs")

    cleaned = []
    for k, r in base_idx.items():
        m = means_idx[k]
        s = spread_idx[k]
        lb = (r.get("local_body") or "").strip()
        is_mcd = lb == MCD_NAME
        area_name = (r.get("area_name") or "").strip() or (
            (r.get("WardName") or "").strip() if is_mcd else lb
        )

        lst_5yr = float(r["lst_5yr_C"])
        ndvi_5yr = float(r["ndvi_5yr"])
        p10 = float(s["p10"])
        p90 = float(s["p90"])
        pop_str = parse_optional_int(r.get("TotalPop", "")) if is_mcd else ""

        cleaned.append(
            {
                "ward_no": parse_optional_int(r.get("Ward_No", "")) if is_mcd else "",
                "area_name": area_name,
                "local_body": lb,
                "zone_2022": (r.get("Zone2022") or "").strip(),
                "ac_no": parse_optional_int(r.get("AC_No", "")) if is_mcd else "",
                "ac_name": (r.get("AC_Name") or "").strip() if is_mcd else "",
                "total_pop": pop_str,
                "lst_5yr_C": lst_5yr,
                "lst_2022_C": float(m["lst_2022_C"]),
                "lst_2023_C": float(m["lst_2023_C"]),
                "lst_2024_C": float(m["lst_2024_C"]),
                "lst_2025_C": float(m["lst_2025_C"]),
                "lst_2026_C": float(r["lst_2026_C"]),
                "ndvi_5yr": ndvi_5yr,
                "ndvi_2026": float(r["ndvi_2026"]),
                "persist_hot_pct": float(r["persist_hot_pct"]),
                "lst_p10_C": p10,
                "lst_p90_C": p90,
                "lst_spread_p90_p10": p90 - p10,
                "pct_gt44": float(m["pct_gt44"]),
                "pct_built": float(m["pct_built"]),
                "pct_tree": float(m["pct_tree"]),
                "pct_crop_bare": float(m["pct_crop_bare"]),
                "lst_builtup_5yr_C": float(m["lst_builtup_5yr_C"]),
            }
        )

    # Dynamic city median & OLS regression across all 252 areas
    city_median = statistics.median(r["lst_5yr_C"] for r in cleaned)
    slope, intercept, r2 = ols_fit(
        [r["ndvi_5yr"] for r in cleaned],
        [r["lst_5yr_C"] for r in cleaned],
    )

    for r in cleaned:
        pred = slope * r["ndvi_5yr"] + intercept
        r["lst_residual_C"] = r["lst_5yr_C"] - pred
        if r["local_body"] == MCD_NAME and r["total_pop"]:
            pop = int(r["total_pop"])
            excess = max(0.0, r["lst_5yr_C"] - city_median)
            r["excess_heat_person_score"] = int(round(pop * excess))
        else:
            r["excess_heat_person_score"] = None

    # Ranks
    by_green = sorted(cleaned, key=lambda x: (-x["ndvi_5yr"], x["area_name"]))
    for rank, row in enumerate(by_green, start=1):
        row["rank_greenest_all_252"] = rank

    by_exp = sorted(
        [x for x in cleaned if x["excess_heat_person_score"] is not None],
        key=lambda x: (-x["excess_heat_person_score"], -x["lst_5yr_C"], x["area_name"]),
    )
    for rank, row in enumerate(by_exp, start=1):
        row["rank_exposure_mcd_250"] = str(rank)
    for row in cleaned:
        if row["excess_heat_person_score"] is None:
            row["rank_exposure_mcd_250"] = ""

    cleaned.sort(key=lambda x: (-x["lst_5yr_C"], -x["lst_2026_C"], x["area_name"]))
    mcd_rank = 0
    for rank, row in enumerate(cleaned, start=1):
        row["rank_hottest_all_252"] = rank
        if row["local_body"] == MCD_NAME:
            mcd_rank += 1
            row["rank_hottest_mcd_250"] = str(mcd_rank)
        else:
            row["rank_hottest_mcd_250"] = ""

    fieldnames = [
        "rank_hottest_all_252",
        "rank_hottest_mcd_250",
        "rank_greenest_all_252",
        "rank_exposure_mcd_250",
        "ward_no",
        "area_name",
        "local_body",
        "zone_2022",
        "ac_no",
        "ac_name",
        "total_pop",
        "lst_5yr_C",
        "lst_2022_C",
        "lst_2023_C",
        "lst_2024_C",
        "lst_2025_C",
        "lst_2026_C",
        "ndvi_5yr",
        "ndvi_2026",
        "persist_hot_pct",
        "lst_p10_C",
        "lst_p90_C",
        "lst_spread_p90_p10",
        "pct_gt44",
        "pct_built",
        "pct_tree",
        "pct_crop_bare",
        "lst_builtup_5yr_C",
        "lst_residual_C",
        "excess_heat_person_score",
    ]

    OUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    with OUT_CSV.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for row in cleaned:
            writer.writerow(
                {
                    **row,
                    "lst_5yr_C": f"{row['lst_5yr_C']:.2f}",
                    "lst_2022_C": f"{row['lst_2022_C']:.2f}",
                    "lst_2023_C": f"{row['lst_2023_C']:.2f}",
                    "lst_2024_C": f"{row['lst_2024_C']:.2f}",
                    "lst_2025_C": f"{row['lst_2025_C']:.2f}",
                    "lst_2026_C": f"{row['lst_2026_C']:.2f}",
                    "ndvi_5yr": f"{row['ndvi_5yr']:.3f}",
                    "ndvi_2026": f"{row['ndvi_2026']:.3f}",
                    "persist_hot_pct": f"{row['persist_hot_pct']:.1f}",
                    "lst_p10_C": f"{row['lst_p10_C']:.2f}",
                    "lst_p90_C": f"{row['lst_p90_C']:.2f}",
                    "lst_spread_p90_p10": f"{row['lst_spread_p90_p10']:.2f}",
                    "pct_gt44": f"{row['pct_gt44']:.1f}",
                    "pct_built": f"{row['pct_built']:.1f}",
                    "pct_tree": f"{row['pct_tree']:.1f}",
                    "pct_crop_bare": f"{row['pct_crop_bare']:.1f}",
                    "lst_builtup_5yr_C": f"{row['lst_builtup_5yr_C']:.2f}",
                    "lst_residual_C": f"{row['lst_residual_C']:.2f}",
                    "excess_heat_person_score": (
                        "" if row["excess_heat_person_score"] is None else str(row["excess_heat_person_score"])
                    ),
                }
            )

    print(f"Wrote {OUT_CSV} (252 rows, {len(fieldnames)} cols)")
    print(f"City median LST: {city_median:.2f} C | OLS: LST = {slope:.3f} * NDVI + {intercept:.2f} (R^2 = {r2:.3f})")
    print("\nTop 5 Hottest LAND (all 252):")
    for r in cleaned[:5]:
        print(f"  #{r['rank_hottest_all_252']} W{r['ward_no']} {r['area_name']}: {r['lst_5yr_C']:.2f} C (built-up {r['lst_builtup_5yr_C']:.2f} C, {r['pct_crop_bare']:.1f}% crop/bare, {r['pct_built']:.1f}% built)")
    print("\nTop 5 People Exposure (MCD pop x excess heat above median):")
    for r in by_exp[:5]:
        print(f"  #{r['rank_exposure_mcd_250']} W{r['ward_no']} {r['area_name']}: score={r['excess_heat_person_score']:,} (pop={int(r['total_pop']):,}, LST={r['lst_5yr_C']:.2f} C, built-up={r['lst_builtup_5yr_C']:.2f} C)")


if __name__ == "__main__":
    main()
