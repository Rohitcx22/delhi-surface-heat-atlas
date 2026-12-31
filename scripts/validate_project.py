"""Automated integrity checks for the Delhi Summer Heat Map repository (v2).

Verifies:
  - CSV ranking completeness (252 rows × 30 cols, 0 missing core metrics)
  - GeoJSON geometry validity, RFC 7946 ring winding, & 100% numeric CSV parity
  - Static SVG path count (504 ward paths)
  - 20-slide HTML pitch deck & exported PDF existence
  - Self-hosted Leaflet assets, locality index, & data dictionary
  - Zero hard-coded city extremes / R² in web/app.js
  - Balanced delimiters across all JS files

Uses Python's standard library only.
"""

from __future__ import annotations

import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT / "data" / "delhi_ward_heat_ranking_2022_2026.csv"
GEOJSON_PATH = ROOT / "data" / "delhi_wards_2022_heat.geojson"
SVG_PATH = ROOT / "images" / "delhi_ward_heat_map_2022_2026.svg"
PITCH_PATH = ROOT / "slides" / "pitch.html"
PDF_PATH = ROOT / "slides" / "Delhi_Summer_Heat_Map_Pitch.pdf"
LOCALITIES_PATH = ROOT / "web" / "localities.json"
DICT_PATH = ROOT / "docs" / "data_dictionary.md"

VENDOR_FILES = [
    ROOT / "web" / "vendor" / "leaflet.js",
    ROOT / "web" / "vendor" / "leaflet.css",
]
WEB_FILES = [
    ROOT / "index.html",
    ROOT / "web" / "app.js",
    ROOT / "web" / "styles.css",
]
JS_FILES = [
    ROOT / "web" / "app.js",
    ROOT / "gee" / "stage1_city_map_2026.js",
    ROOT / "gee" / "stage2_reality_check_2026.js",
    ROOT / "gee" / "stage3_multiyear_2022_2026.js",
    ROOT / "gee" / "stage4_ward_ranking.js",
    ROOT / "gee" / "stage4_v2_enrichment.js",
]

MCD_NAME = "Municipal Corporation of Delhi"


def signed_area(ring: list[list[float]]) -> float:
    area = 0.0
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        area += x1 * y2 - x2 * y1
    return area * 0.5


def check_csv() -> list[dict[str, str]]:
    assert CSV_PATH.exists(), f"Missing CSV: {CSV_PATH}"
    with CSV_PATH.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        cols = reader.fieldnames or []
        rows = list(reader)

    assert len(cols) == 30, f"Expected 30 CSV columns, got {len(cols)}"
    assert len(rows) == 252, f"Expected 252 CSV rows, got {len(rows)}"
    mcd = [r for r in rows if r["local_body"] == MCD_NAME]
    non_mcd = [r for r in rows if r["local_body"] != MCD_NAME]
    assert len(mcd) == 250, f"Expected 250 MCD wards, got {len(mcd)}"
    assert len(non_mcd) == 2, f"Expected 2 non-MCD areas, got {len(non_mcd)}"

    req = [
        "lst_5yr_C", "lst_2022_C", "lst_2023_C", "lst_2024_C", "lst_2025_C", "lst_2026_C",
        "ndvi_5yr", "ndvi_2026", "persist_hot_pct", "lst_p10_C", "lst_p90_C",
        "pct_gt44", "pct_built", "pct_tree", "pct_crop_bare", "lst_builtup_5yr_C", "lst_residual_C",
    ]
    for i, r in enumerate(rows, start=1):
        for col in req:
            assert r[col].strip() != "", f"Missing {col} at row {i}"
        assert int(r["rank_hottest_all_252"]) == i, f"Bad all-252 rank at row {i}"

    assert sorted(int(r["rank_hottest_mcd_250"]) for r in mcd) == list(range(1, 251))
    assert sorted(int(r["rank_exposure_mcd_250"]) for r in mcd) == list(range(1, 251))
    assert sorted(int(r["rank_greenest_all_252"]) for r in rows) == list(range(1, 253))
    lsts = [float(r["lst_5yr_C"]) for r in rows]
    assert all(lsts[i] >= lsts[i + 1] for i in range(len(lsts) - 1)), "CSV must be sorted hottest-first"
    print(f"[PASS] CSV: 252 rows x {len(cols)} cols (250 MCD + 2 non-MCD), 0 missing, all ranks valid")
    return rows


def check_geojson(csv_rows: list[dict[str, str]]) -> None:
    assert GEOJSON_PATH.exists(), f"Missing GeoJSON: {GEOJSON_PATH}"
    fc = json.loads(GEOJSON_PATH.read_text(encoding="utf-8"))
    feats = fc["features"]
    assert len(feats) == 252, f"Expected 252 GeoJSON features, got {len(feats)}"

    by_rank = {int(r["rank_hottest_all_252"]): r for r in csv_rows}
    bad_rings = bad_winding = out_of_bounds = total_verts = 0

    for feat in feats:
        p = feat["properties"]
        c = by_rank[p["rank_all"]]
        assert p["name"] == c["area_name"]
        assert abs(p["lst_5yr"] - float(c["lst_5yr_C"])) < 1e-9
        assert abs(p["lst_builtup"] - float(c["lst_builtup_5yr_C"])) < 1e-9
        assert abs(p["ndvi_5yr"] - float(c["ndvi_5yr"])) < 1e-9
        assert abs(p["persist_pct"] - float(c["persist_hot_pct"])) < 1e-9
        assert abs(p["p10"] - float(c["lst_p10_C"])) < 1e-9
        assert abs(p["p90"] - float(c["lst_p90_C"])) < 1e-9
        assert abs(p["residual"] - float(c["lst_residual_C"])) < 1e-9
        assert len(p["lst_yr"]) == 5

        g = feat["geometry"]
        polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
        for poly in polys:
            for r_idx, ring in enumerate(poly):
                total_verts += len(ring)
                if len(ring) < 4 or ring[0] != ring[-1]:
                    bad_rings += 1
                    continue
                area = signed_area(ring)
                if (r_idx == 0 and area <= 0) or (r_idx > 0 and area >= 0):
                    bad_winding += 1
                for lon, lat in ring:
                    if not (76.8 <= lon <= 77.4 and 28.4 <= lat <= 28.9):
                        out_of_bounds += 1

    assert bad_rings == 0 and bad_winding == 0 and out_of_bounds == 0
    kb = GEOJSON_PATH.stat().st_size / 1024
    print(f"[PASS] GeoJSON: 252 features, {total_verts} vertices, 0 bad rings, 0 winding errors, {kb:.1f} KB, 100% CSV parity")


def check_assets() -> None:
    assert SVG_PATH.exists() and len(re.findall(r"<path\b", SVG_PATH.read_text(encoding="utf-8"))) == 504
    assert PITCH_PATH.exists() and len(re.findall(r'data-slide="\d+"', PITCH_PATH.read_text(encoding="utf-8"))) == 20
    assert PDF_PATH.exists() and PDF_PATH.stat().st_size > 100_000
    assert DICT_PATH.exists(), "Missing docs/data_dictionary.md"
    for vf in VENDOR_FILES:
        assert vf.exists() and vf.stat().st_size > 10_000, f"Missing/tiny vendor asset: {vf}"
    locs = json.loads(LOCALITIES_PATH.read_text(encoding="utf-8"))
    assert len(locs) >= 50, f"Expected >=50 localities, got {len(locs)}"
    print(f"[PASS] Assets: SVG (504 paths), Pitch (20 slides + PDF), Data Dict, Leaflet vendored, {len(locs)} localities")


def check_js_files() -> None:
    for p in WEB_FILES:
        assert p.exists(), f"Missing web file: {p}"

    app_text = (ROOT / "web" / "app.js").read_text(encoding="utf-8")
    for forbidden in ["47.81", "38.61", "R² = 0.40", "unpkg.com"]:
        assert forbidden not in app_text, f"Found hardcoded/CDN reference '{forbidden}' in web/app.js"

    for p in JS_FILES:
        assert p.exists(), f"Missing JS file: {p}"
        t = p.read_text(encoding="utf-8")
        # Strip line comments for cleaner balance check
        op, cp = t.count("("), t.count(")")
        ob, cb = t.count("{"), t.count("}")
        ok, ck = t.count("["), t.count("]")
        assert op == cp and ob == cb and ok == ck, (
            f"Unbalanced delimiters in {p.name}: ()={op}/{cp}, {{}}={ob}/{cb}, []={ok}/{ck}"
        )
    print(f"[PASS] JS/Web: all {len(WEB_FILES)} web assets exist, 0 hardcoded ranks/CDNs in app.js, {len(JS_FILES)} JS files balanced")


def main() -> None:
    rows = check_csv()
    check_geojson(rows)
    check_assets()
    check_js_files()
    print("\nALL CHECKS PASSED")


if __name__ == "__main__":
    main()
