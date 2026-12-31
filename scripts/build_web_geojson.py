"""Build lightweight web GeoJSON and static SVG map for Stage 5 (GitHub Pages).

Reads:
  - data/raw/wards_delhi_2022_gsdl.shp.zip   (252 polygons, CC BY 4.0)
  - data/delhi_ward_heat_ranking_2022_2026.csv (252 ranked rows)

Writes:
  - data/delhi_wards_2022_heat.geojson       (simplified RFC 7946 GeoJSON)
  - images/delhi_ward_heat_map_2022_2026.svg (side-by-side GitHub README map)

Uses Python's standard library only — no extra packages required.
"""

from __future__ import annotations

import csv
import html
import json
import math
import struct
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHP_ZIP = ROOT / "data" / "raw" / "wards_delhi_2022_gsdl.shp.zip"
RANK_CSV = ROOT / "data" / "delhi_ward_heat_ranking_2022_2026.csv"
OUT_GEOJSON = ROOT / "data" / "delhi_wards_2022_heat.geojson"
OUT_SVG = ROOT / "images" / "delhi_ward_heat_map_2022_2026.svg"

SIMPLIFY_TOL_DEG = 0.00018  # ~20 m at Delhi's latitude
MCD_NAME = "Municipal Corporation of Delhi"


def read_dbf(data: bytes) -> list[dict[str, str]]:
    """Parse active rows from a dBASE (.dbf) byte buffer."""
    _, _, _, _, num_rec, hdr_len, rec_len = struct.unpack("<BBBBIHH", data[:12])
    fields = []
    pos = 32
    while pos < hdr_len and data[pos] != 0x0D:
        fd = data[pos : pos + 32]
        name = fd[:11].split(b"\x00", 1)[0].decode("ascii", "replace")
        flen = fd[16]
        fields.append((name, flen))
        pos += 32

    rows = []
    rec_pos = hdr_len
    for _ in range(num_rec):
        rec = data[rec_pos : rec_pos + rec_len]
        rec_pos += rec_len
        if rec[:1] == b"*":
            continue
        off = 1
        row = {}
        for name, flen in fields:
            row[name] = rec[off : off + flen].decode("utf-8", "replace").strip()
            off += flen
        rows.append(row)
    return rows


def read_shp_polygons(data: bytes) -> list[list[list[tuple[float, float]]]]:
    """Parse Shapefile Polygon (type 5) records into lists of closed rings."""
    records = []
    pos = 100  # skip 100-byte main file header
    total_len = len(data)
    while pos < total_len:
        _, content_words = struct.unpack(">ii", data[pos : pos + 8])
        content_start = pos + 8
        content_end = content_start + content_words * 2
        shape_type = struct.unpack("<i", data[content_start : content_start + 4])[0]
        if shape_type == 0:
            records.append([])
        elif shape_type == 5:
            num_parts, num_points = struct.unpack(
                "<ii", data[content_start + 36 : content_start + 44]
            )
            parts_start = content_start + 44
            parts = list(
                struct.unpack(f"<{num_parts}i", data[parts_start : parts_start + 4 * num_parts])
            )
            pts_start = parts_start + 4 * num_parts
            flat = struct.unpack(
                f"<{num_points * 2}d", data[pts_start : pts_start + 16 * num_points]
            )
            pts = [(flat[i], flat[i + 1]) for i in range(0, len(flat), 2)]
            rings = []
            for p_idx, start_i in enumerate(parts):
                end_i = parts[p_idx + 1] if p_idx + 1 < num_parts else num_points
                ring = pts[start_i:end_i]
                if len(ring) >= 4:
                    if ring[0] != ring[-1]:
                        ring.append(ring[0])
                    rings.append(ring)
            records.append(rings)
        else:
            raise ValueError(f"Unsupported shapefile type: {shape_type}")
        pos = content_end
    return records


def signed_area(ring: list[tuple[float, float]]) -> float:
    """Positive = counter-clockwise (CCW), negative = clockwise (CW)."""
    area = 0.0
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        area += x1 * y2 - x2 * y1
    return area * 0.5


def point_in_ring(pt: tuple[float, float], ring: list[tuple[float, float]]) -> bool:
    """Ray-casting point-in-polygon check."""
    x, y = pt
    inside = False
    n = len(ring) - 1
    for i in range(n):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        if (y1 > y) != (y2 > y):
            x_intersect = (x2 - x1) * (y - y1) / (y2 - y1) + x1
            if x < x_intersect:
                inside = not inside
    return inside


def perp_dist(
    pt: tuple[float, float], a: tuple[float, float], b: tuple[float, float]
) -> float:
    dx = b[0] - a[0]
    dy = b[1] - a[1]
    if dx == 0.0 and dy == 0.0:
        return math.hypot(pt[0] - a[0], pt[1] - a[1])
    t = ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    return math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dy))


def dp_open(pts: list[tuple[float, float]], tol: float) -> list[tuple[float, float]]:
    """Iterative Douglas-Peucker simplification for an open polyline."""
    n = len(pts)
    if n <= 2:
        return pts

    keep = [False] * n
    keep[0] = True
    keep[-1] = True
    stack = [(0, n - 1)]

    while stack:
        lo, hi = stack.pop()
        if hi <= lo + 1:
            continue
        max_d = -1.0
        idx = lo
        a, b = pts[lo], pts[hi]
        for i in range(lo + 1, hi):
            d = perp_dist(pts[i], a, b)
            if d > max_d:
                max_d = d
                idx = i
        if max_d > tol:
            keep[idx] = True
            stack.append((lo, idx))
            stack.append((idx, hi))

    return [pts[i] for i in range(n) if keep[i]]


def simplify_ring(ring: list[tuple[float, float]], tol: float) -> list[tuple[float, float]]:
    """Split a closed ring at the vertex farthest from start before DP.

    Simplifying a closed ring directly from index 0 to n-1 distorts geometry
    because the chord connects two adjacent vertices. Splitting at the farthest
    point avoids that artifact.
    """
    pts = ring[:-1]
    n = len(pts)
    if n < 5:
        return ring

    p0 = pts[0]
    split_idx = max(range(1, n), key=lambda i: (pts[i][0] - p0[0]) ** 2 + (pts[i][1] - p0[1]) ** 2)
    if split_idx == 0 or split_idx == n - 1:
        return ring

    first_half = dp_open(pts[: split_idx + 1], tol)
    second_half = dp_open(pts[split_idx:] + [p0], tol)
    simplified = first_half[:-1] + second_half[:-1]
    if len(simplified) < 3:
        return ring
    simplified.append(simplified[0])
    return simplified


def round_ring(ring: list[tuple[float, float]], digits: int = 5) -> list[list[float]]:
    out = [[round(x, digits), round(y, digits)] for x, y in ring]
    # Collapse consecutive duplicate points after rounding
    dedup = [out[0]]
    for pt in out[1:]:
        if pt != dedup[-1]:
            dedup.append(pt)
    if dedup[0] != dedup[-1]:
        dedup.append(dedup[0])
    if len(dedup) < 4:
        return [[round(x, digits), round(y, digits)] for x, y in ring]
    return dedup


def rings_to_geojson_geom(rings: list[list[tuple[float, float]]]) -> dict:
    """Group ESRI Shapefile rings into valid RFC 7946 Polygon / MultiPolygon."""
    exteriors = []
    holes = []
    for r in rings:
        a = signed_area(r)
        if a < 0:
            exteriors.append((abs(a), r))
        elif a > 0:
            holes.append(r)

    # Fallback if shapefile had non-standard winding
    if not exteriors:
        exteriors = [(abs(signed_area(r)), r) for r in rings]
        holes = []

    # Sort exteriors smallest-first so holes attach to the tightest enclosing ring
    exteriors.sort(key=lambda item: item[0])
    groups = [[ext] for _, ext in exteriors]

    for hole in holes:
        test_pt = hole[0]
        attached = False
        for grp in groups:
            if point_in_ring(test_pt, grp[0]):
                grp.append(hole)
                attached = True
                break
        if not attached:
            # Rare winding anomaly: treat as standalone exterior
            groups.append([hole])

    polys = []
    for grp in groups:
        ext = simplify_ring(grp[0], SIMPLIFY_TOL_DEG)
        if signed_area(ext) < 0:
            ext = list(reversed(ext))  # RFC 7946: exterior MUST be CCW
        if abs(signed_area(ext)) <= 0.0:
            ext = grp[0] if signed_area(grp[0]) > 0 else list(reversed(grp[0]))
        poly_coords = [round_ring(ext)]
        for h in grp[1:]:
            hs = simplify_ring(h, SIMPLIFY_TOL_DEG)
            if signed_area(hs) > 0:
                hs = list(reversed(hs))  # RFC 7946: hole MUST be CW
            poly_coords.append(round_ring(hs))
        polys.append(poly_coords)

    # Assert Delhi bounding box sanity (lon 76.8–77.4, lat 28.4–28.9)
    for poly in polys:
        for ring in poly:
            for lon, lat in ring:
                if not (76.8 <= lon <= 77.4 and 28.4 <= lat <= 28.9):
                    raise ValueError(f"Coordinate out of Delhi bounds: ({lon}, {lat})")

    if len(polys) == 1:
        return {"type": "Polygon", "coordinates": polys[0]}
    return {"type": "MultiPolygon", "coordinates": polys}


def lerp_color(val: float, stops: list[tuple[float, str]]) -> str:
    if val <= stops[0][0]:
        return stops[0][1]
    if val >= stops[-1][0]:
        return stops[-1][1]
    for i in range(len(stops) - 1):
        v0, c0 = stops[i]
        v1, c1 = stops[i + 1]
        if v0 <= val <= v1:
            t = (val - v0) / (v1 - v0)
            r0, g0, b0 = int(c0[1:3], 16), int(c0[3:5], 16), int(c0[5:7], 16)
            r1, g1, b1 = int(c1[1:3], 16), int(c1[3:5], 16), int(c1[5:7], 16)
            r = round(r0 + (r1 - r0) * t)
            g = round(g0 + (g1 - g0) * t)
            b = round(b0 + (b1 - b0) * t)
            return f"#{r:02x}{g:02x}{b:02x}"
    return stops[-1][1]


def build_svg(features: list[dict]) -> None:
    """Create a crisp side-by-side static SVG map for the GitHub README."""
    min_lon, max_lon = 1e9, -1e9
    min_lat, max_lat = 1e9, -1e9

    def visit_coords(obj):
        nonlocal min_lon, max_lon, min_lat, max_lat
        if isinstance(obj[0], (int, float)):
            lon, lat = obj[0], obj[1]
            min_lon = min(min_lon, lon)
            max_lon = max(max_lon, lon)
            min_lat = min(min_lat, lat)
            max_lat = max(max_lat, lat)
        else:
            for item in obj:
                visit_coords(item)

    for f in features:
        visit_coords(f["geometry"]["coordinates"])

    mid_lat_rad = math.radians((min_lat + max_lat) * 0.5)
    cos_lat = math.cos(mid_lat_rad)
    geo_w = (max_lon - min_lon) * cos_lat
    geo_h = max_lat - min_lat

    panel_w, panel_h = 520, 480
    scale = min((panel_w - 24) / geo_w, (panel_h - 24) / geo_h)
    draw_w = geo_w * scale
    draw_h = geo_h * scale
    pad_x = (panel_w - draw_w) * 0.5
    pad_y = (panel_h - draw_h) * 0.5

    def project(lon: float, lat: float, ox: float, oy: float) -> tuple[float, float]:
        x = ox + pad_x + (lon - min_lon) * cos_lat * scale
        y = oy + pad_y + (max_lat - lat) * scale
        return x, y

    def geom_path(geom: dict, ox: float, oy: float) -> str:
        polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
        parts = []
        for poly in polys:
            for ring in poly:
                pts = [project(lon, lat, ox, oy) for lon, lat in ring]
                cmd = "M" + "L".join(f"{x:.1f},{y:.1f}" for x, y in pts) + "Z"
                parts.append(cmd)
        return "".join(parts)

    lst_stops = [
        (39.0, "#2c7bb6"),
        (41.0, "#abd9e9"),
        (43.0, "#ffffbf"),
        (45.0, "#fdae61"),
        (47.0, "#d7191c"),
    ]
    ndvi_stops = [
        (0.15, "#d7c7a3"),
        (0.22, "#f7f7d4"),
        (0.30, "#b8e186"),
        (0.38, "#4dac26"),
        (0.45, "#1b7837"),
    ]

    left_paths = []
    right_paths = []
    for f in features:
        p = f["properties"]
        c_lst = lerp_color(p["lst_5yr"], lst_stops)
        c_ndvi = lerp_color(p["ndvi_5yr"], ndvi_stops)
        tip = html.escape(
            f"{p['name']} | 5-yr LST: {p['lst_5yr']:.2f} °C | NDVI: {p['ndvi_5yr']:.3f} | Persist: {p['persist_pct']:.1f}%"
        )
        d_left = geom_path(f["geometry"], 40, 90)
        d_right = geom_path(f["geometry"], 640, 90)
        left_paths.append(
            f'<path d="{d_left}" fill="{c_lst}" stroke="#222" stroke-width="0.45" fill-rule="evenodd"><title>{tip}</title></path>'
        )
        right_paths.append(
            f'<path d="{d_right}" fill="{c_ndvi}" stroke="#222" stroke-width="0.45" fill-rule="evenodd"><title>{tip}</title></path>'
        )

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675" width="1200" height="675" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif">
  <defs>
    <linearGradient id="lstGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#2c7bb6"/>
      <stop offset="25%" stop-color="#abd9e9"/>
      <stop offset="50%" stop-color="#ffffbf"/>
      <stop offset="75%" stop-color="#fdae61"/>
      <stop offset="100%" stop-color="#d7191c"/>
    </linearGradient>
    <linearGradient id="ndviGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#d7c7a3"/>
      <stop offset="23%" stop-color="#f7f7d4"/>
      <stop offset="50%" stop-color="#b8e186"/>
      <stop offset="77%" stop-color="#4dac26"/>
      <stop offset="100%" stop-color="#1b7837"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="675" fill="#f8f9fb"/>

  <text x="600" y="38" text-anchor="middle" font-size="24" font-weight="700" fill="#18212b">Delhi Summer Surface Temperature &amp; Green Cover (2022–2026)</text>
  <text x="600" y="61" text-anchor="middle" font-size="13" fill="#4b5563">Apr–Jun Landsat 8 &amp; 9 medians across 252 areas (250 MCD wards + NDMC + Delhi Cantt)  •  9.20 °C spread  •  Ward-level R² = 0.40</text>

  <rect x="40" y="82" width="520" height="540" rx="10" fill="#ffffff" stroke="#e2e8f0"/>
  <text x="300" y="106" text-anchor="middle" font-size="15" font-weight="600" fill="#1f2937">5-Year Mean Daytime Surface Temp (°C)</text>
  <g>{''.join(left_paths)}</g>
  <rect x="140" y="582" width="320" height="12" rx="3" fill="url(#lstGrad)" stroke="#cbd5e1"/>
  <text x="140" y="610" font-size="11" fill="#374151">≤ 39 °C (coolest)</text>
  <text x="300" y="610" text-anchor="middle" font-size="11" fill="#374151">43 °C</text>
  <text x="460" y="610" text-anchor="end" font-size="11" fill="#374151">≥ 47 °C (hottest)</text>

  <rect x="640" y="82" width="520" height="540" rx="10" fill="#ffffff" stroke="#e2e8f0"/>
  <text x="900" y="106" text-anchor="middle" font-size="15" font-weight="600" fill="#1f2937">5-Year Mean Greenness (NDVI)</text>
  <g>{''.join(right_paths)}</g>
  <rect x="740" y="582" width="320" height="12" rx="3" fill="url(#ndviGrad)" stroke="#cbd5e1"/>
  <text x="740" y="610" font-size="11" fill="#374151">≤ 0.15 (bare / built-up)</text>
  <text x="900" y="610" text-anchor="middle" font-size="11" fill="#374151">0.30</text>
  <text x="1060" y="610" text-anchor="end" font-size="11" fill="#374151">≥ 0.45 (greener)</text>

  <text x="600" y="646" text-anchor="middle" font-size="11.5" fill="#475569">Limits: Daytime (~10:30 AM) surface temperature ≠ air temperature, night-time heat, or social vulnerability. Water pixels excluded from ward averages.</text>
  <text x="600" y="663" text-anchor="middle" font-size="11" fill="#64748b">Sources: USGS Landsat 8 &amp; 9 (Public Domain) • Ward boundaries: GSDL, Govt of NCT of Delhi via Bharatlas (CC BY 4.0) • Output: CC BY 4.0</text>
</svg>
"""
    OUT_SVG.parent.mkdir(parents=True, exist_ok=True)
    OUT_SVG.write_text(svg, encoding="utf-8")


def main() -> None:
    with zipfile.ZipFile(SHP_ZIP, "r") as z:
        dbf_name = next(n for n in z.namelist() if n.lower().endswith(".dbf"))
        shp_name = next(n for n in z.namelist() if n.lower().endswith(".shp"))
        dbf_rows = read_dbf(z.read(dbf_name))
        shp_polys = read_shp_polygons(z.read(shp_name))

    if len(dbf_rows) != len(shp_polys) or len(dbf_rows) != 252:
        raise ValueError(f"Expected 252 matching shapefile rows, got dbf={len(dbf_rows)}, shp={len(shp_polys)}")

    with RANK_CSV.open("r", encoding="utf-8", newline="") as f:
        csv_rows = list(csv.DictReader(f))

    by_ward_no = {}
    by_local_body = {}
    for row in csv_rows:
        if row["local_body"] == MCD_NAME:
            by_ward_no[int(row["ward_no"])] = row
        else:
            by_local_body[row["local_body"]] = row

    features = []
    geom_counts = {"Polygon": 0, "MultiPolygon": 0}
    matched = 0

    for dbf_row, rings in zip(dbf_rows, shp_polys):
        local_body = dbf_row["local_body"].strip()
        if local_body == MCD_NAME:
            wno = int(dbf_row["Ward_No"])
            stats = by_ward_no[wno]
        else:
            stats = by_local_body[local_body]

        geom = rings_to_geojson_geom(rings)
        geom_counts[geom["type"]] += 1

        props = {
            "rank_all": int(stats["rank_hottest_all_252"]),
            "rank_mcd": int(stats["rank_hottest_mcd_250"]) if stats["rank_hottest_mcd_250"] else None,
            "rank_green": int(stats["rank_greenest_all_252"]),
            "rank_exp": int(stats["rank_exposure_mcd_250"]) if stats["rank_exposure_mcd_250"] else None,
            "ward_no": int(stats["ward_no"]) if stats["ward_no"] else None,
            "name": stats["area_name"],
            "local_body": stats["local_body"],
            "zone": stats["zone_2022"],
            "ac_name": stats["ac_name"],
            "pop": int(stats["total_pop"]) if stats["total_pop"] else None,
            "lst_5yr": float(stats["lst_5yr_C"]),
            "lst_yr": [
                float(stats["lst_2022_C"]),
                float(stats["lst_2023_C"]),
                float(stats["lst_2024_C"]),
                float(stats["lst_2025_C"]),
                float(stats["lst_2026_C"]),
            ],
            "lst_2026": float(stats["lst_2026_C"]),
            "ndvi_5yr": float(stats["ndvi_5yr"]),
            "ndvi_2026": float(stats["ndvi_2026"]),
            "persist_pct": float(stats["persist_hot_pct"]),
            "p10": float(stats["lst_p10_C"]),
            "p90": float(stats["lst_p90_C"]),
            "pct_gt44": float(stats["pct_gt44"]),
            "pct_built": float(stats["pct_built"]),
            "pct_tree": float(stats["pct_tree"]),
            "pct_crop_bare": float(stats["pct_crop_bare"]),
            "lst_builtup": float(stats["lst_builtup_5yr_C"]),
            "residual": float(stats["lst_residual_C"]),
            "exposure": int(stats["excess_heat_person_score"]) if stats["excess_heat_person_score"] else None,
        }
        features.append({"type": "Feature", "properties": props, "geometry": geom})
        matched += 1

    if matched != 252:
        raise ValueError(f"Expected 252 joined features, got {matched}")

    # Sort features hottest-first for clean inspection
    features.sort(key=lambda feat: feat["properties"]["rank_all"])

    fc = {
        "type": "FeatureCollection",
        "name": "delhi_wards_2022_heat",
        "features": features,
    }
    OUT_GEOJSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_GEOJSON.write_text(json.dumps(fc, separators=(",", ":")), encoding="utf-8")

    build_svg(features)

    geo_kb = OUT_GEOJSON.stat().st_size / 1024
    svg_kb = OUT_SVG.stat().st_size / 1024
    print(f"Wrote {OUT_GEOJSON} ({geo_kb:.1f} KB)")
    print(f"Wrote {OUT_SVG} ({svg_kb:.1f} KB)")
    print(f"Features matched: {matched}/252 | Geometry counts: {geom_counts}")


if __name__ == "__main__":
    main()
