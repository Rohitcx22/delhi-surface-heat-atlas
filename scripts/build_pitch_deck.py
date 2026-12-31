"""Build an interactive 20-slide HTML pitch & technical walkthrough deck.

Reads:
  - data/delhi_ward_heat_ranking_2022_2026.csv (252 ranked Delhi areas)

Writes:
  - slides/pitch.html (20-slide 16:9 interactive deck + speaker notes + PDF print CSS)

Uses Python's standard library only.
"""

from __future__ import annotations

import csv
import html
import json
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT / "data" / "delhi_ward_heat_ranking_2022_2026.csv"
OUT_HTML = ROOT / "slides" / "pitch.html"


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


def build_pipeline_svg() -> str:
    steps = [
        ("1", "Landsat 8 & 9", "151 scenes\n2022–2026", "#1e3a5f"),
        ("2", "Cloud Mask", "QA_PIXEL bits\n0–5 + RADSAT", "#2c5f8a"),
        ("3", "LST & NDVI", "Scale first,\nthen °C & NDVI", "#2c7bb6"),
        ("4", "Summer Median", "Apr–Jun pass\ncomposite", "#1b7837"),
        ("5", "Persistence", "Top 20% in\n4–5 of 5 yrs", "#d97706"),
        ("6", "Ward Means", "252 areas,\nno water", "#d7191c"),
        ("7", "Web Map", "GitHub Pages\n$0 hosting", "#0f172a"),
    ]
    w, h = 1140, 220
    box_w, box_h = 136, 134
    gap = 29
    x0 = 6
    y0 = 42
    elems = []
    for idx, (num, title, desc, color) in enumerate(steps):
        x = x0 + idx * (box_w + gap)
        lines = desc.split("\n")
        elems.append(f'''
          <rect x="{x}" y="{y0}" width="{box_w}" height="{box_h}" rx="12" fill="{color}" />
          <circle cx="{x + 26}" cy="{y0 + 26}" r="14" fill="rgba(255,255,255,0.2)" />
          <text x="{x + 26}" y="{y0 + 31}" text-anchor="middle" font-size="14" font-weight="700" fill="#ffffff">{num}</text>
          <text x="{x + box_w/2}" y="{y0 + 68}" text-anchor="middle" font-size="15" font-weight="700" fill="#ffffff">{html.escape(title)}</text>
          <text x="{x + box_w/2}" y="{y0 + 92}" text-anchor="middle" font-size="12" fill="rgba(255,255,255,0.88)">{html.escape(lines[0])}</text>
          <text x="{x + box_w/2}" y="{y0 + 109}" text-anchor="middle" font-size="12" fill="rgba(255,255,255,0.88)">{html.escape(lines[1])}</text>
        ''')
        if idx < len(steps) - 1:
            ax1 = x + box_w + 4
            ax2 = x + box_w + gap - 6
            ay = y0 + box_h / 2
            elems.append(
                f'<line x1="{ax1}" y1="{ay}" x2="{ax2}" y2="{ay}" stroke="#64748b" stroke-width="3" marker-end="url(#arrowHead)" />'
            )
    return f'''<svg viewBox="0 0 {w} {h}" class="chart-svg" role="img" aria-label="7-step data pipeline diagram">
      <defs>
        <marker id="arrowHead" markerWidth="10" markerHeight="10" refX="7" refY="3.5" orient="auto">
          <polygon points="0 0, 8 3.5, 0 7" fill="#64748b" />
        </marker>
      </defs>
      {''.join(elems)}
    </svg>'''


def build_spots_bar_svg() -> str:
    spots = [
        ("Lodhi Garden", 38.08, 0.572, "Cool"),
        ("Yamuna Biodiversity Park", 38.59, 0.502, "Cool"),
        ("Central Ridge Forest", 40.05, 0.489, "Cool"),
        ("Bawana Industrial Area", 45.18, 0.282, "Hot"),
        ("Chandni Chowk (Old Delhi)", 45.24, 0.146, "Hot"),
        ("IGI Airport (Tarmac)", 46.99, 0.210, "Hot"),
    ]
    median = 43.81
    lo, hi = 35.0, 49.0
    left, right = 265, 1020
    plot_w = right - left
    bar_h, row_gap = 40, 16
    y_start = 42

    def sx(v: float) -> float:
        return left + (v - lo) / (hi - lo) * plot_w

    parts = []
    # Grid ticks
    for t in [36, 38, 40, 42, 44, 46, 48]:
        x = sx(t)
        parts.append(
            f'<line x1="{x:.1f}" y1="26" x2="{x:.1f}" y2="{y_start + len(spots)*(bar_h+row_gap)}" stroke="#e2e8f0" stroke-width="1"/>'
            f'<text x="{x:.1f}" y="{y_start + len(spots)*(bar_h+row_gap) + 22}" text-anchor="middle" font-size="12" fill="#64748b">{t} °C</text>'
        )

    for i, (name, lst, ndvi, kind) in enumerate(spots):
        y = y_start + i * (bar_h + row_gap)
        bw = sx(lst) - left
        col = "#2c7bb6" if kind == "Cool" else "#d7191c"
        diff = lst - median
        sign = "+" if diff >= 0 else "−"
        parts.append(
            f'<text x="{left - 14}" y="{y + 25}" text-anchor="end" font-size="14" font-weight="600" fill="#1e293b">{html.escape(name)}</text>'
            f'<rect x="{left}" y="{y}" width="{bw:.1f}" height="{bar_h}" rx="6" fill="{col}" opacity="0.9"/>'
            f'<text x="{left + bw + 10:.1f}" y="{y + 25}" font-size="13.5" font-weight="700" fill="#0f172a">{lst:.2f} °C <tspan font-weight="500" fill="#64748b">({sign}{abs(diff):.2f} • NDVI {ndvi:.3f})</tspan></text>'
        )

    mx = sx(median)
    parts.append(
        f'<line x1="{mx:.1f}" y1="20" x2="{mx:.1f}" y2="{y_start + len(spots)*(bar_h+row_gap) + 2}" stroke="#0f172a" stroke-width="2.5" stroke-dasharray="6,4"/>'
        f'<text x="{mx:.1f}" y="15" text-anchor="middle" font-size="12.5" font-weight="700" fill="#0f172a">Delhi land median: 43.81 °C</text>'
    )
    return f'<svg viewBox="0 0 1160 415" class="chart-svg" role="img" aria-label="Surface temperature of 6 Delhi reality-check spots">{"".join(parts)}</svg>'


def build_multiyear_line_svg() -> str:
    years = [2022, 2023, 2024, 2025, 2026]
    p50 = [43.31, 41.31, 44.56, 40.44, 43.81]
    p80 = [45.81, 43.56, 47.69, 42.44, 46.81]
    p95 = [49.06, 46.81, 50.44, 45.81, 49.69]

    lo, hi = 39.0, 52.0
    left, right, top, bottom = 78, 1020, 48, 305
    pw, ph = right - left, bottom - top

    def sx(i: int) -> float:
        return (left + 36) + (i / (len(years) - 1)) * (pw - 56)

    def sy(v: float) -> float:
        return bottom - ((v - lo) / (hi - lo)) * ph

    elems = []
    # Horizontal grid lines
    for t in [40, 42, 44, 46, 48, 50, 52]:
        y = sy(t)
        elems.append(
            f'<line x1="{left}" y1="{y:.1f}" x2="{right}" y2="{y:.1f}" stroke="#e2e8f0" stroke-width="1"/>'
            f'<text x="{left - 12}" y="{y + 4:.1f}" text-anchor="end" font-size="12.5" fill="#64748b">{t} °C</text>'
        )

    # Year labels
    for i, yr in enumerate(years):
        x = sx(i)
        elems.append(
            f'<line x1="{x:.1f}" y1="{top}" x2="{x:.1f}" y2="{bottom}" stroke="#f1f5f9" stroke-width="1"/>'
            f'<text x="{x:.1f}" y="{bottom + 26}" text-anchor="middle" font-size="14" font-weight="700" fill="#1e293b">{yr}</text>'
        )

    # Fixed 45°C warning line
    y45 = sy(45.0)
    elems.append(
        f'<line x1="{left}" y1="{y45:.1f}" x2="{right}" y2="{y45:.1f}" stroke="#64748b" stroke-width="1.8" stroke-dasharray="7,5"/>'
        f'<text x="{right + 10}" y="{y45 + 4:.1f}" font-size="11.5" font-weight="600" fill="#475569">Fixed 45 °C</text>'
    )

    def draw_series(vals: list[float], color: str, label: str, dashed: bool = False, offset_y: float = -12) -> None:
        pts = " ".join(f"{sx(i):.1f},{sy(v):.1f}" for i, v in enumerate(vals))
        dash_attr = 'stroke-dasharray="6,4"' if dashed else ""
        elems.append(f'<polyline points="{pts}" fill="none" stroke="{color}" stroke-width="3.5" {dash_attr}/>')
        for i, v in enumerate(vals):
            x, y = sx(i), sy(v)
            elems.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5.5" fill="{color}" stroke="#ffffff" stroke-width="2"/>')
            elems.append(
                f'<text x="{x:.1f}" y="{y + offset_y:.1f}" text-anchor="middle" font-size="12" font-weight="700" fill="{color}">{v:.2f}°</text>'
            )
        ly = sy(vals[-1])
        elems.append(f'<text x="{right + 10}" y="{ly + 4:.1f}" font-size="12" font-weight="700" fill="{color}">{html.escape(label)}</text>')

    draw_series(p95, "#7f1d1d", "p95 (Extreme)", dashed=True, offset_y=-11)
    draw_series(p80, "#d7191c", "p80 (Top-20%)", offset_y=-11)
    draw_series(p50, "#e67e22", "p50 (Median)", offset_y=19)

    return f'<svg viewBox="0 0 1140 350" class="chart-svg" role="img" aria-label="2022 to 2026 Delhi summer surface temperature percentiles">{"".join(elems)}</svg>'


def build_ward_scatter_svg(rows: list[dict[str, str]]) -> str:
    lst_stops = [
        (39.0, "#2c7bb6"),
        (41.0, "#abd9e9"),
        (43.0, "#fdae61"),
        (45.0, "#f46d43"),
        (47.0, "#b30000"),
    ]
    x_lo, x_hi = 0.08, 0.48
    y_lo, y_hi = 38.0, 48.5
    left, right, top, bottom = 78, 1080, 32, 345
    pw, ph = right - left, bottom - top

    def sx(v: float) -> float:
        return left + (v - x_lo) / (x_hi - x_lo) * pw

    def sy(v: float) -> float:
        return bottom - (v - y_lo) / (y_hi - y_lo) * ph

    elems = []
    # Grid
    for tx in [0.10, 0.15, 0.20, 0.25, 0.30, 0.35, 0.40, 0.45]:
        x = sx(tx)
        elems.append(
            f'<line x1="{x:.1f}" y1="{top}" x2="{x:.1f}" y2="{bottom}" stroke="#f1f5f9" stroke-width="1"/>'
            f'<text x="{x:.1f}" y="{bottom + 22}" text-anchor="middle" font-size="12" fill="#64748b">{tx:.2f}</text>'
        )
    for ty in [38, 40, 42, 44, 46, 48]:
        y = sy(ty)
        elems.append(
            f'<line x1="{left}" y1="{y:.1f}" x2="{right}" y2="{y:.1f}" stroke="#e2e8f0" stroke-width="1"/>'
            f'<text x="{left - 12}" y="{y + 4:.1f}" text-anchor="end" font-size="12" fill="#64748b">{ty} °C</text>'
        )

    # Trendline: LST = -9.967 * NDVI + 44.78 (verified Stage 4 GEE output)
    x1, x2 = 0.10, 0.46
    y1, y2 = -9.967 * x1 + 44.78, -9.967 * x2 + 44.78
    elems.append(
        f'<line x1="{sx(x1):.1f}" y1="{sy(y1):.1f}" x2="{sx(x2):.1f}" y2="{sy(y2):.1f}" stroke="#0f172a" stroke-width="2.5" stroke-dasharray="7,5"/>'
    )

    # Dots for all 252 areas
    highlights = {}
    for r in rows:
        ndvi = float(r["ndvi_5yr"])
        lst = float(r["lst_5yr_C"])
        cx, cy = sx(ndvi), sy(lst)
        col = lerp_color(lst, lst_stops)
        is_key = r["ward_no"] in {"126", "197"} or r["local_body"] != "Municipal Corporation of Delhi"
        if is_key:
            highlights[r["area_name"]] = (cx, cy, r)
        elems.append(
            f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{6.5 if is_key else 4.2}" fill="{col}" fill-opacity="{1.0 if is_key else 0.72}" stroke="{"#0f172a" if is_key else "#ffffff"}" stroke-width="{1.8 if is_key else 0.6}"/>'
        )

    # Clean labeled callouts with crisp white halo so text stays legible
    label_offsets = {
        "ISAPUR": (14, -4, "start", "W126 Isapur (47.81 °C)"),
        "PATPAR GANJ": (14, 5, "start", "W197 Patpar Ganj (38.61 °C)"),
        "New Delhi Municipal Council": (-12, 22, "end", "NDMC (40.30 °C, #10 greenest)"),
        "Delhi Cantonment Board": (12, 4, "start", "Delhi Cantt (42.48 °C, 16% persist)"),
    }
    for name, (dx, dy, anchor, text) in label_offsets.items():
        if name in highlights:
            cx, cy, _ = highlights[name]
            elems.append(
                f'<text x="{cx + dx:.1f}" y="{cy + dy:.1f}" text-anchor="{anchor}" font-size="12" font-weight="700" fill="#0f172a" paint-order="stroke" stroke="#ffffff" stroke-width="4" stroke-linejoin="round">{html.escape(text)}</text>'
            )

    # Axis titles
    elems.append(
        f'<text x="{(left + right)/2:.1f}" y="{bottom + 48}" text-anchor="middle" font-size="13.5" font-weight="700" fill="#334155">5-Year Mean Green Cover (NDVI) → Greener</text>'
    )
    elems.append(
        f'<text x="20" y="{(top + bottom)/2:.1f}" text-anchor="middle" font-size="13.5" font-weight="700" fill="#334155" transform="rotate(-90 20 {(top + bottom)/2:.1f})">5-Year Mean Surface Temp (°C)</text>'
    )
    return f'<svg viewBox="0 0 1120 405" class="chart-svg" role="img" aria-label="Scatter plot of NDVI versus surface temperature for all 252 Delhi areas">{"".join(elems)}</svg>'


def build_zones_bar_svg(rows: list[dict[str, str]]) -> str:
    zones: dict[str, list[dict[str, str]]] = {}
    for r in rows:
        zones.setdefault(r["zone_2022"], []).append(r)

    zdata = []
    for z, items in zones.items():
        avg_lst = sum(float(x["lst_5yr_C"]) for x in items) / len(items)
        avg_ndvi = sum(float(x["ndvi_5yr"]) for x in items) / len(items)
        avg_pers = sum(float(x["persist_hot_pct"]) for x in items) / len(items)
        zdata.append((z, len(items), avg_lst, avg_ndvi, avg_pers))
    zdata.sort(key=lambda t: t[2], reverse=True)

    stops = [(40.2, "#2c7bb6"), (41.4, "#abd9e9"), (42.2, "#fdae61"), (43.0, "#f46d43"), (43.8, "#b30000")]
    lo, hi = 39.5, 44.3
    left, right = 235, 970
    pw = right - left
    bar_h, gap = 22, 7
    y0 = 18

    def sx(v: float) -> float:
        return left + (v - lo) / (hi - lo) * pw

    elems = []
    for t in [40, 41, 42, 43, 44]:
        x = sx(t)
        elems.append(
            f'<line x1="{x:.1f}" y1="10" x2="{x:.1f}" y2="{y0 + len(zdata)*(bar_h+gap)}" stroke="#e2e8f0" stroke-width="1"/>'
            f'<text x="{x:.1f}" y="{y0 + len(zdata)*(bar_h+gap) + 19}" text-anchor="middle" font-size="11.5" fill="#64748b">{t} °C</text>'
        )

    for i, (z, cnt, lst, ndvi, pers) in enumerate(zdata):
        y = y0 + i * (bar_h + gap)
        bw = sx(lst) - left
        col = lerp_color(lst, stops)
        label = f"{z} (n={cnt})"
        elems.append(
            f'<text x="{left - 12}" y="{y + 15}" text-anchor="end" font-size="12.5" font-weight="600" fill="#1e293b">{html.escape(label)}</text>'
            f'<rect x="{left}" y="{y}" width="{bw:.1f}" height="{bar_h}" rx="4" fill="{col}"/>'
            f'<text x="{left + bw + 8:.1f}" y="{y + 15}" font-size="12" font-weight="700" fill="#0f172a">{lst:.2f} °C <tspan font-weight="500" fill="#64748b">• NDVI {ndvi:.3f} • {pers:.1f}% persist</tspan></text>'
        )

    return f'<svg viewBox="0 0 1160 455" class="chart-svg" role="img" aria-label="Average surface temperature across Delhi 14 zones and local bodies">{"".join(elems)}</svg>'


def make_table_rows(subset: list[dict[str, str]]) -> str:
    trs = []
    for r in subset:
        prefix = f"W{r['ward_no']} " if r["ward_no"] else ""
        trs.append(
            f"<tr>"
            f"<td><strong>#{r['rank_hottest_all_252']}</strong></td>"
            f"<td><strong>{html.escape(prefix + r['area_name'])}</strong><br/><span class='tbl-sub'>{html.escape(r['zone_2022'])}</span></td>"
            f"<td class='num'><strong>{r['lst_5yr_C']} °C</strong></td>"
            f"<td class='num'>{r['ndvi_5yr']}</td>"
            f"<td class='num'>{r['persist_hot_pct']}%</td>"
            f"</tr>"
        )
    return "".join(trs)


def build_deck(rows: list[dict[str, str]]) -> str:
    hot5 = rows[:5]
    cool5 = list(reversed(rows[-5:]))
    median_lst = statistics.median(float(r["lst_5yr_C"]) for r in rows)

    slides_spec = [
        # 1. Cover
        ("Cover: Delhi Summer Heat Map", "slide-dark slide-cover", f'''
          <div class="cover-pill">Open-Source Civic Climate Project • 2022–2026</div>
          <h1 class="cover-title">Delhi Summer Heat Map</h1>
          <p class="cover-sub">Which parts of Delhi have the hottest surfaces in summer — and how is that related to green cover?</p>
          <div class="badge-row">
            <span class="badge">252 Delhi Areas</span>
            <span class="badge">151 Landsat Scenes</span>
            <span class="badge">$0 Total Cost</span>
            <span class="badge">MIT + CC BY 4.0</span>
          </div>
          <div class="cover-bar"></div>
        ''', "Welcome to the Delhi Summer Heat Map deck. In 20 slides we pitch why neighborhood-level summer surface heat matters, walk through the exact open-source pipeline from satellite orbit to GitHub Pages, and share honest results and limitations."),

        # 2. Problem
        ("The Problem: Uneven Summer Heat", "slide-light", '''
          <div class="eyebrow">01 • Why This Matters</div>
          <h2 class="slide-title">One City Temperature Hides a Massive Gap</h2>
          <div class="two-col">
            <div class="hero-card hero-hot">
              <div class="hero-num">9.20 °C</div>
              <div class="hero-label">Gap between Delhi's coolest &amp; hottest wards</div>
              <p class="hero-note"><strong>W197 Patpar Ganj: 38.61 °C</strong> vs. <strong>W126 Isapur: 47.81 °C</strong> (5-year Apr–Jun mean daytime surface temperature).</p>
            </div>
            <div class="card-stack">
              <div class="mini-card">
                <h3>Weather stations aren't enough</h3>
                <p>Daily forecasts report air temperature from a handful of stations (like Safdarjung or Palam) — hiding block-by-block contrasts between tree-lined colonies, industrial belts, and bare fields.</p>
              </div>
              <div class="mini-card">
                <h3>Residents need local evidence</h3>
                <p>Without open, ward-level maps, communities and students cannot easily see which parts of Delhi stay persistently hot every summer.</p>
              </div>
            </div>
          </div>
        ''', "Weather forecasts give Delhi a single headline temperature, yet satellite imagery reveals a 9.20 °C spread across Delhi's 252 areas in summer daytime surface temperature."),

        # 3. Audience
        ("Who It's Built For", "slide-light", '''
          <div class="eyebrow">02 • Audience &amp; Mission</div>
          <h2 class="slide-title">Built for Four Everyday Audiences</h2>
          <div class="grid-4">
            <div class="info-tile accent-blue">
              <div class="tile-tag">Residents</div>
              <h3>Check your ward</h3>
              <p>Search any neighborhood in seconds, see its heat rank and green cover, and share a direct link with neighbors.</p>
            </div>
            <div class="info-tile accent-green">
              <div class="tile-tag">Students</div>
              <h3>Learn open GIS</h3>
              <p>Every script is commented for beginners — cloud masking, NDVI, multi-year persistence, and Leaflet maps.</p>
            </div>
            <div class="info-tile accent-amber">
              <div class="tile-tag">Local Groups</div>
              <h3>Ground-truth action</h3>
              <p>Identify wards with low green cover and repeat top-20% heat spots to guide community tree-care discussions.</p>
            </div>
            <div class="info-tile accent-red">
              <div class="tile-tag">City Planners</div>
              <h3>Transparent baseline</h3>
              <p>Download clean CSV data for all 252 areas — with open licences and explicit caveats ready for deeper studies.</p>
            </div>
          </div>
          <p class="slide-footnote">No login, no paywall, no black-box scores: every dataset and formula is openly reproducible.</p>
        ''', "Our goal is civic clarity — making satellite heat data simple enough for a friend to use without instructions, yet rigorous enough for students and planners to audit."),

        # 4. Headline Answer
        ("The Headline Answer", "slide-dark", '''
          <div class="eyebrow light">03 • Key Findings at a Glance</div>
          <h2 class="slide-title white">What Five Summers of Data Reveal</h2>
          <div class="grid-3">
            <div class="stat-dark">
              <div class="big-stat hot-grad">9.20 °C</div>
              <div class="stat-sub">Ward spread (2022–2026)</div>
              <p>From <strong>38.61 °C</strong> in W197 Patpar Ganj up to <strong>47.81 °C</strong> in W126 Isapur.</p>
            </div>
            <div class="stat-dark">
              <div class="big-stat green-grad">R² = 0.40</div>
              <div class="stat-sub">Green cover vs. heat (n=252)</div>
              <p>Greenness explains ~40% of ward heat variation — clear link, <em>not</em> the whole story.</p>
            </div>
            <div class="stat-dark">
              <div class="big-stat amber-grad">13.8%</div>
              <div class="stat-sub">Persistent hot-spot land</div>
              <p><strong>205.5 km²</strong> stayed in Delhi's hottest 20% in at least 4 of 5 summers (<strong>8.6%</strong> all 5).</p>
            </div>
          </div>
        ''', "Here are the three headline numbers before we dive into how the pipeline works: a 9.20 °C ward spread, R² = 0.40 linking greenness to surface temperature, and 13.8% of Delhi's land persistently in the hottest fifth."),

        # 5. Pipeline
        ("How It Works: 7-Step Pipeline", "slide-light", f'''
          <div class="eyebrow">04 • Architecture</div>
          <h2 class="slide-title">How It Works: From Orbit to Interactive Web Map</h2>
          <div class="diagram-box">{build_pipeline_svg()}</div>
          <div class="grid-3 compact-top">
            <div class="mini-card">
              <h3>Google Earth Engine (Steps 1–6)</h3>
              <p>Processes 151 Landsat scenes in the cloud for free — zero massive downloads to a laptop.</p>
            </div>
            <div class="mini-card">
              <h3>Python Stdlib (Prep &amp; QA)</h3>
              <p>Validates all 252 rows, simplifies boundaries 46× smaller than raw GeoJSON, and checks geometry integrity.</p>
            </div>
            <div class="mini-card">
              <h3>Leaflet + GitHub Pages (Step 7)</h3>
              <p>Zero-build static site with OpenStreetMap tiles, search, modals, and shareable ward URLs.</p>
            </div>
          </div>
        ''', "The project flows linearly in 7 transparent steps. We built it in 5 disciplined stages so each step was verified before moving to the next."),

        # 6. Verified Data
        ("Verified Open Datasets", "slide-light", '''
          <div class="eyebrow">05 • Data Sources &amp; Licences</div>
          <h2 class="slide-title">100% Open, Verified, Zero-Cost Inputs</h2>
          <table class="deck-table">
            <thead>
              <tr><th>Dataset</th><th>Exact ID / Source</th><th>Role in Project</th><th>Licence</th></tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>USGS Landsat 8</strong><br/><span class="tbl-sub">Collection 2, Tier 1, L2</span></td>
                <td><code>LANDSAT/LC08/C02/T1_L2</code></td>
                <td>Thermal (<code>ST_B10</code>) &amp; optical (<code>SR_B4/B5</code>), 77 scenes</td>
                <td><span class="pill-green">Public Domain</span></td>
              </tr>
              <tr>
                <td><strong>USGS Landsat 9</strong><br/><span class="tbl-sub">Collection 2, Tier 1, L2</span></td>
                <td><code>LANDSAT/LC09/C02/T1_L2</code></td>
                <td>Identical bands; doubles revisit rate, 74 scenes</td>
                <td><span class="pill-green">Public Domain</span></td>
              </tr>
              <tr>
                <td><strong>geoBoundaries ADM1</strong><br/><span class="tbl-sub">v6.0.0 • William &amp; Mary</span></td>
                <td><code>WM/geoLab/geoBoundaries/600/ADM1</code></td>
                <td>NCT of Delhi outline (~1,487 km²) for p80 cutoff</td>
                <td><span class="pill-blue">CC BY 4.0</span></td>
              </tr>
              <tr>
                <td><strong>Delhi Wards (2022)</strong><br/><span class="tbl-sub">GSDL via Bharatlas</span></td>
                <td><code>wards_delhi</code> (2022 delimitation)</td>
                <td>250 MCD wards + NDMC + Delhi Cantt (252 polygons)</td>
                <td><span class="pill-blue">CC BY 4.0</span></td>
              </tr>
            </tbody>
          </table>
          <p class="slide-footnote">Every dataset ID, band, scale factor, and licence was checked directly inside Earth Engine and Bharatlas — zero invented IDs.</p>
        ''', "Notice that every single dataset is free and permissively licensed, matching our dual MIT (code) + CC BY 4.0 (data/maps) repository licence."),

        # 7. Cloud Masking & Physics
        ("Cloud Masking & Scaling Formulas", "slide-light", '''
          <div class="eyebrow">06 • Inside prepLandsat()</div>
          <h2 class="slide-title">Cleaning Clouds &amp; Converting Raw Sensor Numbers</h2>
          <div class="two-col equal">
            <div class="panel-card">
              <h3>Step A: Drop Bad Pixels</h3>
              <p class="panel-lead">Bitwise mask on <code>QA_PIXEL</code> (excludes flags 0–5):</p>
              <ul class="clean-list">
                <li><strong>Bit 0:</strong> Fill (outside satellite swath)</li>
                <li><strong>Bit 1:</strong> Dilated cloud edges</li>
                <li><strong>Bit 2:</strong> High thin cirrus</li>
                <li><strong>Bit 3:</strong> Clouds</li>
                <li><strong>Bit 4:</strong> Cloud shadows</li>
                <li><strong>Bit 5:</strong> Snow</li>
              </ul>
              <p class="panel-note">+ <code>QA_RADSAT == 0</code> drops saturated pixels &amp; preserves <code>ST_B10</code> valid mask.</p>
            </div>
            <div class="panel-card">
              <h3>Step B: Official USGS Formulas</h3>
              <div class="formula-box">
                <div class="formula-label">1. Surface Reflectance (scale FIRST!)</div>
                <code>SR = raw × 0.0000275 − 0.2</code>
              </div>
              <div class="formula-box">
                <div class="formula-label">2. Greenness (NDVI)</div>
                <code>NDVI = (SR_B5 − SR_B4) / (SR_B5 + SR_B4)</code>
              </div>
              <div class="formula-box">
                <div class="formula-label">3. Surface Temperature (°C)</div>
                <code>LST_C = (ST_B10 × 0.00341802 + 149.0) − 273.15</code>
              </div>
              <p class="panel-note">Scaling optical bands <em>before</em> NDVI is critical because of the <strong>−0.2 offset</strong>.</p>
            </div>
          </div>
        ''', "A common beginner bug in Landsat Collection 2 is computing NDVI on unscaled integers, which silently corrupts NDVI because of the -0.2 offset. We scale first, mask clouds/shadows/saturation, and convert Kelvin to Celsius."),

        # 8. Method Choices
        ("Key Scientific Choices", "slide-light", '''
          <div class="eyebrow">07 • Methodological Discipline</div>
          <h2 class="slide-title">Two Small Choices That Keep the Data Honest</h2>
          <div class="two-col equal">
            <div class="panel-card top-amber">
              <h3>Why Pixel-Wise Median?</h3>
              <p class="panel-lead">We combine ~30 clear passes each April–June using <code>.median()</code> instead of <code>.mean()</code>.</p>
              <ul class="clean-list">
                <li><strong>Ignores outliers:</strong> one missed cloud edge or haze spike won't pull the whole summer down.</li>
                <li><strong>Typical summer day:</strong> represents steady surface conditions rather than a single heatwave pass.</li>
                <li><strong>End-exclusive dates:</strong> <code>filterDate('YYYY-04-01', 'YYYY-07-01')</code> captures through June 30 cleanly.</li>
              </ul>
            </div>
            <div class="panel-card top-blue">
              <h3>How We Handle the Yamuna River</h3>
              <p class="panel-lead"><code>QA_PIXEL Bit 7</code> flags water as <code>isWater = 1</code>.</p>
              <ul class="clean-list">
                <li><strong>On city maps:</strong> kept <em>visible</em> so residents immediately orient by the river corridor.</li>
                <li><strong>In charts &amp; ward averages:</strong> <em>excluded</em> (<code>isWater &lt; 0.5</code>).</li>
                <li><strong>Why it matters:</strong> water is cool <em>and</em> has negative NDVI — mixing it in distorts the greenery-heat trendline!</li>
              </ul>
            </div>
          </div>
        ''', "Two tiny decisions prevent huge analytical errors: pixel-wise medians filter stray cloud noise, and separating water pixels prevents the Yamuna River from skewing the NDVI-vs-temperature correlation."),

        # 9. Stage 1 Results
        ("Stage 1: 2026 City Baseline", "slide-light", '''
          <div class="eyebrow">08 • Stage 1 Results (Apr–Jun 2026)</div>
          <h2 class="slide-title">First Sanity Check: One Summer Across All of Delhi</h2>
          <div class="two-col">
            <div class="panel-card">
              <h3>Land-Only Percentiles (29 Scenes)</h3>
              <p class="panel-lead">14 Landsat 8 + 15 Landsat 9 • Area: <strong>1,486.99 km²</strong></p>
              <table class="deck-table compact">
                <thead><tr><th>Metric</th><th class="num">5th pct</th><th class="num">Median</th><th class="num">95th pct</th></tr></thead>
                <tbody>
                  <tr><td><strong>Surface Temp</strong></td><td class="num">39.32 °C</td><td class="num"><strong>43.81 °C</strong></td><td class="num">49.69 °C</td></tr>
                  <tr><td><strong>Greenness (NDVI)</strong></td><td class="num">0.13</td><td class="num"><strong>0.28</strong></td><td class="num">0.56</td></tr>
                </tbody>
              </table>
              <p class="panel-note">Because 90% of Delhi's land sits between 39.3–49.7 °C, we tightened the color scale to <strong>37–51 °C</strong> so neighborhoods pop visually.</p>
            </div>
            <div class="panel-card top-red">
              <h3>1,500-Pixel Scatter Fit (100 m)</h3>
              <div class="formula-box big-eq">
                <code>LST_C = −14.225 × NDVI + 48.296</code>
              </div>
              <div class="inline-metrics">
                <div><span class="im-val">R² = 0.377</span><span class="im-lbl">Variance explained</span></div>
                <div><span class="im-val">−1.4 °C</span><span class="im-lbl">per +0.10 NDVI</span></div>
              </div>
              <p class="panel-note">Greenness correlates strongly with cooler surfaces — and still leaves ~62% to materials, shade, soil moisture, and water.</p>
            </div>
          </div>
        ''', "In Stage 1 we proved our pipeline worked on April–June 2026: realistic Delhi surface temperatures with median 43.81 °C, and a clean downward linear trend showing R² = 0.377."),

        # 10. Stage 2 Reality Check
        ("Stage 2: 6-Spot Reality Check", "slide-light", f'''
          <div class="eyebrow">09 • Stage 2 Ground-Truthing (300 m Circles)</div>
          <h2 class="slide-title">Reality Check: Do Hot &amp; Cool Spots Match Real Places?</h2>
          <div class="chart-card">{build_spots_bar_svg()}</div>
          <div class="takeaway-strip">
            <strong>8.91 °C spread</strong> between <strong>Lodhi Garden</strong> (irrigated trees, 38.08 °C) and <strong>IGI Airport tarmac</strong> (unshaded concrete, 46.99 °C). Bonus insight: <strong>Central Ridge</strong> (40.05 °C) is ~2 °C warmer than Lodhi Garden because natural dry forest has less summer irrigation than manicured parks; <strong>Chandni Chowk</strong> (lowest NDVI 0.146) beats tarmac because narrow lanes cast 10:30 AM shade.
          </div>
        ''', "Before trusting any map, we checked 6 famous Delhi places against Google Satellite imagery. Every expected cool park sat below the city median and every expected hot spot sat above it — with rich real-world nuance."),

        # 11. Stage 3 Multi-Year
        ("Stage 3: 5-Summer Variability", "slide-light", f'''
          <div class="eyebrow">10 • Stage 3 (Apr–Jun 2022–2026)</div>
          <h2 class="slide-title">Why Five Summers Beat One: A 5.25 °C Cutoff Swing</h2>
          <div class="chart-card">{build_multiyear_line_svg()}</div>
          <div class="takeaway-strip">
            2025's <strong>95th percentile</strong> (45.81 °C) only matched 2022's <strong>80th percentile</strong> (45.81 °C) and stayed <strong>1.88 °C cooler</strong> than 2024's top-20% cutoff (47.69 °C). A fixed <code>&gt;45 °C</code> rule would fail across years — so we flag the <strong>top 20% hottest land pixels relative to each summer</strong>.
          </div>
        ''', "Weather swings dramatically year to year. 2024 was brutally hot and dry (median NDVI 0.240), while 2025 was 4.1 °C cooler at the median. Using a relative per-year p80 cutoff makes persistence fair across all five summers."),

        # 12. Persistent Hot Spots
        ("Where Heat Persists (2022–2026)", "slide-dark", '''
          <div class="eyebrow light">11 • Persistent Hot Spots (4–5 of 5 Summers)</div>
          <h2 class="slide-title white">Two-Thirds Stay Cool; 8.6% Bake Every Single Summer</h2>
          <div class="persist-bar-wrap">
            <div class="persist-bar">
              <div class="seg seg-never" style="width:66.7%"><span>66.7% Never in top 20%</span></div>
              <div class="seg seg-some" style="width:19.5%"><span>19.5% 1–3 yrs</span></div>
              <div class="seg seg-four" style="width:5.2%"></div>
              <div class="seg seg-five" style="width:8.6%"><span>8.6%</span></div>
            </div>
            <div class="persist-legend">
              <span><strong>990.3 km²</strong> never top-20%</span>
              <span><strong>288.8 km²</strong> occasional (1–3 summers)</span>
              <span><strong>78.1 km²</strong> 4 of 5 summers</span>
              <span><strong>127.4 km²</strong> all 5 summers</span>
            </div>
          </div>
          <div class="grid-3 compact-top">
            <div class="stat-dark small">
              <div class="zone-chip">SW Fringe</div>
              <h3>Far Southwest Delhi</h3>
              <p><strong>Jaffarpur Kalan, Isapur, Kazipur, Dhansa, Mitraon.</strong> Flat open farmland dry after the spring wheat harvest — proving hot surface ≠ dense slum.</p>
            </div>
            <div class="stat-dark small">
              <div class="zone-chip">West Belt</div>
              <h3>Kanjhawala – Mundka</h3>
              <p><strong>Tikri Kalan, Nangloi, Mundka corridor.</strong> Industrial yards, freight plots &amp; bare land, while nearby Rohini &amp; Paschim Vihar stay cooler.</p>
            </div>
            <div class="stat-dark small">
              <div class="zone-chip">Aviation</div>
              <h3>IGI Airport Tarmac</h3>
              <p>A crisp <strong>5/5 solid red rectangle</strong> every summer. 52.4% of our Terminal 3 circle persists in the top 20% (5-yr mean: <strong>46.20 °C</strong>).</p>
            </div>
          </div>
        ''', "Out of 1,484.63 km² of Delhi land, 66.7% never entered the top 20% once in five years — while 205.5 km² (13.8%) persisted 4–5 summers. Crucially, the single biggest persistent patch is dry post-harvest farmland in far southwest Delhi, NOT dense central neighborhoods."),

        # 13. Full Side-by-Side Map
        ("Stage 4: All 252 Wards Mapped", "slide-light", '''
          <div class="eyebrow">12 • Stage 4 Visual Output</div>
          <h2 class="slide-title">All 252 Delhi Wards: Surface Heat vs. Green Cover</h2>
          <div class="map-frame">
            <img src="../images/delhi_ward_heat_map_2022_2026.svg" alt="Side-by-side map of Delhi 252 wards colored by 5-year mean surface temperature and greenness NDVI" />
          </div>
          <p class="slide-footnote">Direct vector output generated from our 252-ward CSV + GSDL 2022 shapefile (CC BY 4.0). Notice how the blue-green south and central belts mirror the red-tan west and southwest.</p>
        ''', "When we average the 5-year rasters inside all 252 official 2022 boundaries (250 MCD wards plus NDMC and Delhi Cantonment), the mirror image between heat and green cover jumps straight off the page."),

        # 14. Ward Scatter
        ("Ward-Level Relationship", "slide-light", f'''
          <div class="eyebrow">13 • Statistical Check Across Wards (n = 252)</div>
          <h2 class="slide-title">The Cooling Link Holds at Ward Scale: R² = 0.399</h2>
          <div class="chart-card">{build_ward_scatter_svg(rows)}</div>
          <div class="takeaway-strip">
            Linear fit: <strong><code>LST_5yr = −9.967 × NDVI + 44.78</code> (R² = 0.399)</strong> — remarkably consistent with Stage 1's pixel-level <strong>R² = 0.377</strong>. Greenness matters consistently, yet wards with similar NDVI can still differ by 3–4 °C due to open soil, shade, roofs, and river proximity.
          </div>
        ''', "Here is every single one of Delhi's 252 wards plotted against its own 5-year greenness score. Notice the outliers too: Delhi Cantonment has high greenness (0.370) yet pulls warmer because its edge touches IGI Airport."),

        # 15. Top 5 Hottest & Coolest
        ("Hottest vs. Coolest Wards", "slide-light", f'''
          <div class="eyebrow">14 • Ward Rankings (2022–2026 Mean)</div>
          <h2 class="slide-title">The Extremes: Top 5 Hottest vs. Top 5 Coolest Wards</h2>
          <div class="two-col equal">
            <div class="panel-card top-red">
              <h3>🔥 Top 5 Hottest (Najafgarh &amp; Narela)</h3>
              <table class="deck-table compact">
                <thead><tr><th>Rank</th><th>Ward</th><th class="num">LST</th><th class="num">NDVI</th><th class="num">Persist</th></tr></thead>
                <tbody>{make_table_rows(hot5)}</tbody>
              </table>
            </div>
            <div class="panel-card top-blue">
              <h3>🌿 Top 5 Coolest (South &amp; Yamuna)</h3>
              <table class="deck-table compact">
                <thead><tr><th>Rank</th><th>Ward</th><th class="num">LST</th><th class="num">NDVI</th><th class="num">Persist</th></tr></thead>
                <tbody>{make_table_rows(cool5)}</tbody>
              </table>
            </div>
          </div>
          <div class="takeaway-strip">
            <strong>Non-MCD Areas:</strong> <strong>NDMC</strong> ranks <strong>#234</strong> of 252 (40.30 °C, <strong>#10 greenest</strong>, 0.3% persistent). <strong>Delhi Cantonment</strong> ranks <strong>#119</strong> (42.48 °C, #24 greenest, <strong>16.0% persistent</strong> — forested ridge meets airport edge). Median of all 252 areas: <strong>{median_lst:.2f} °C</strong>.
          </div>
        ''', "Every ward in the Top 10 hottest sits in Najafgarh Zone, Narela, or Samaypur Badli. Six of the ten coolest sit in South Zone, joined by Yamuna-adjacent Patpar Ganj and Lalita Park, Zakir Nagar, and leafy Civil Lines."),

        # 16. Zone Averages
        ("14 Zones Compared", "slide-light", f'''
          <div class="eyebrow">15 • Zone-Level Summary (All 252 Areas)</div>
          <h2 class="slide-title">How Delhi's 14 Zones &amp; Local Bodies Compare</h2>
          <div class="chart-card tall">{build_zones_bar_svg(rows)}</div>
        ''', "Rolling up to Delhi's 12 MCD zones plus NDMC and Delhi Cantonment shows a 3.50 °C gap between Narela (43.80 °C) and New Delhi / NDMC (40.30 °C)."),

        # 17. Stage 5 Web Map
        ("Stage 5: Interactive Web Map", "slide-light", '''
          <div class="eyebrow">16 • Product Engineering</div>
          <h2 class="slide-title">A Zero-Build Web Map Anyone Can Use in Seconds</h2>
          <div class="grid-3">
            <div class="panel-card top-blue">
              <h3>46× Smaller Data</h3>
              <p class="panel-lead">Raw GeoJSON was <strong>14.2 MB</strong> — far too slow on phones.</p>
              <p>Our pure-Python closed-ring Douglas-Peucker script trims boundaries (~20 m tolerance) down to <strong>306.9 KB</strong> with valid RFC 7946 winding and <strong>100% CSV parity</strong>.</p>
            </div>
            <div class="panel-card top-green">
              <h3>Thoughtful UX</h3>
              <ul class="clean-list">
                <li>3 layer toggles + live legend</li>
                <li>Smart search (<code>NDMC</code>, <code>Cantt</code>, ward #)</li>
                <li>Full keyboard navigation + ARIA</li>
                <li><strong>Rankings</strong> &amp; <strong>About</strong> modals</li>
                <li>Plain-English ward takeaway</li>
              </ul>
            </div>
            <div class="panel-card top-amber">
              <h3>Built to Share</h3>
              <ul class="clean-list">
                <li>Deep links: <code>#ward=150&amp;layer=ndvi_5yr</code></li>
                <li>One-click <strong>Copy link</strong> button</li>
                <li>Direct <strong>CSV download</strong> (29 KB)</li>
                <li>Free zero-key OpenStreetMap tiles</li>
                <li>Mobile-responsive layout</li>
              </ul>
            </div>
          </div>
          <p class="slide-footnote">No React, no bundler, no server costs — just <code>index.html</code>, CSS, vanilla JS, Leaflet, and GeoJSON hosted free on GitHub Pages.</p>
        ''', "We deliberately avoided complex frameworks so any student or civic volunteer can edit the map in Notepad and host it free on GitHub Pages forever."),

        # 18. Cost, Openness & QA
        ("Open, Verified & $0 End-to-End", "slide-light", '''
          <div class="eyebrow">17 • Engineering Quality &amp; Cost Safety</div>
          <h2 class="slide-title">Zero-Cost Open Stack — and Reproducibly Checked</h2>
          <div class="grid-3">
            <div class="panel-card top-green">
              <div class="big-inline">$0</div>
              <h3>Zero-Cost Stack</h3>
              <p>Non-commercial Google Earth Engine, Public Domain USGS imagery, CC BY 4.0 boundaries &amp; WorldCover, self-hosted Leaflet, and GitHub Pages. Zero Cloud billing enabled.</p>
            </div>
            <div class="panel-card top-blue">
              <div class="big-inline">100%</div>
              <h3>Reproducible Integrity Checks</h3>
              <p><code>scripts/validate_project.py</code> checks 252 CSV rows, 0 missing values, sequential ranks, 0 bad rings, 0 RFC 7946 winding errors, 504 SVG paths, and balanced JS delimiters.</p>
            </div>
            <div class="panel-card top-amber">
              <div class="big-inline">PASS</div>
              <h3>Desktop &amp; Mobile QA</h3>
              <p>Live-tested across desktop and <code>390×844</code> mobile viewports: reclassified layers, bottom sheet, grouped search, keyboard nav, deep links, scatter plot, and OSM tiles — <strong>0 console errors</strong>.</p>
            </div>
          </div>
        ''', "During live QA we caught and fixed real bugs — replacing a watermarked CARTO basemap with OpenStreetMap tiles, self-hosting Leaflet, adding NDMC/locality search, and fixing mobile bottom-sheet usability."),

        # 19. Honest Limitations
        ("Honest Limitations", "slide-light", '''
          <div class="eyebrow">18 • Responsible Science</div>
          <h2 class="slide-title">What This Map Can — and Cannot — Tell You</h2>
          <div class="grid-2x2">
            <div class="limit-card">
              <h3>1. Surface Temp ≠ Air Temp</h3>
              <p>Landsat measures how hot rooftops, asphalt, soil, and tree canopies feel at <strong>~10:30 AM</strong> — not the shaded air temperature people breathe at street level.</p>
            </div>
            <div class="limit-card">
              <h3>2. No Night-Time Heat</h3>
              <p>Daytime satellite passes miss how concrete traps heat overnight — a critical driver of summer health risk when bodies can't cool down.</p>
            </div>
            <div class="limit-card">
              <h3>3. No Vulnerability Index</h3>
              <p>Hot bare farmland in Isapur is very different from a dense low-income neighborhood with tin roofs, outdoor workers, and limited water or cooling.</p>
            </div>
            <div class="limit-card">
              <h3>4. Correlation ≠ Causation</h3>
              <p><code>R² = 0.40</code> shows green cover moves strongly with cooler surfaces, but cannot prove greenery alone causes cooling (materials, density, shade &amp; water also matter).</p>
            </div>
          </div>
          <p class="slide-footnote">These four caveats stay permanently visible in the README, the static SVG map, and the live web app sidebar.</p>
        ''', "Credibility comes from stating clearly what your tool does NOT measure. These limits help residents and planners avoid over-interpreting daytime surface temperature."),

        # 20. Closing / Roadmap
        ("Explore, Fork & Build v2", "slide-dark slide-cover", '''
          <div class="cover-pill">Open Source • Ready for GitHub Pages</div>
          <h2 class="closing-title">Explore Your Ward. Fork the Code. Build v2.</h2>
          <div class="grid-3 compact-top">
            <div class="stat-dark small">
              <div class="step-num">01</div>
              <h3>Publish &amp; Share</h3>
              <p>Push to GitHub → enable <strong>Settings → Pages</strong> (<code>main</code>, <code>/root</code>). Send friends a direct link to their ward.</p>
            </div>
            <div class="stat-dark small">
              <div class="step-num">02</div>
              <h3>Check &amp; Remix</h3>
              <p>Run <code>validate_project.py</code>, inspect all 4 GEE scripts, or load the CSV + shapefile straight into QGIS.</p>
            </div>
            <div class="stat-dark small">
              <div class="step-num">03</div>
              <h3>Ideas for v2</h3>
              <p>Add 2027 imagery each summer, Hindi + English toggle, 2-ward side-by-side compare, or night-time heat datasets.</p>
            </div>
          </div>
          <div class="closing-footer">
            Code: <strong>MIT</strong> • Derived Data &amp; Maps: <strong>CC BY 4.0</strong> • Sources: USGS Landsat 8 &amp; 9 (Public Domain) • GSDL Delhi Wards via Bharatlas (CC BY 4.0)
          </div>
        ''', "Thank you! Everything is ready to publish on GitHub Pages for free. In v2, the community can refresh the dataset every summer, add Hindi localization, or layer night-time heat and vulnerability data."),
    ]

    assert len(slides_spec) == 20, f"Expected 20 slides, got {len(slides_spec)}"

    sections_html = []
    notes_list = []
    titles_list = []
    for i, (title, cls, body, notes) in enumerate(slides_spec, start=1):
        notes_list.append(notes)
        titles_list.append(title)
        sections_html.append(
            f'<section class="slide {cls}" data-slide="{i}" aria-label="Slide {i}: {html.escape(title)}">'
            f'<div class="slide-inner">{body}</div>'
            f'<div class="slide-num-tag">{i} / 20</div>'
            f'</section>'
        )

    notes_json = json.dumps(notes_list, ensure_ascii=False)
    titles_json = json.dumps(titles_list, ensure_ascii=False)

    return f'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Delhi Summer Heat Map — 20-Slide Pitch Deck</title>
  <meta name="description" content="20-slide pitch and technical walkthrough of the open-source Delhi Summer Heat Map (2022–2026)." />
  <link
    rel="icon"
    type="image/svg+xml"
    href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='14' fill='%23d7191c'/%3E%3Ccircle cx='16' cy='16' r='8' fill='%23fdae61'/%3E%3Ccircle cx='16' cy='16' r='3.5' fill='%23ffffbf'/%3E%3C/svg%3E"
  />
  <style>
    :root {{
      --navy: #0f172a;
      --slate: #1e293b;
      --text: #18212b;
      --muted: #52606d;
      --border: #dfe4ea;
      --hot: #d7191c;
      --cool: #2c7bb6;
      --green: #1b7837;
      --amber: #d97706;
      --warn-bg: #fff8e6;
      --warn-border: #f0cf7a;
    }}

    * {{ box-sizing: border-box; }}

    html, body {{
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #0b1120;
      color: var(--text);
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      overflow: hidden;
    }}

    /* Viewport stage */
    .stage {{
      position: fixed;
      inset: 0 0 52px 0;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }}

    .deck-scaler {{
      position: relative;
      width: 1280px;
      height: 720px;
      transform-origin: center center;
      box-shadow: 0 24px 80px rgba(0, 0, 0, 0.55);
      border-radius: 10px;
      overflow: hidden;
    }}

    /* Slides */
    .slide {{
      position: absolute;
      inset: 0;
      width: 1280px;
      height: 720px;
      display: none;
      flex-direction: column;
      justify-content: center;
      padding: 48px 56px 56px 56px;
      overflow: hidden;
    }}

    .slide.is-active {{
      display: flex;
    }}

    .slide-light {{
      background: #f8fafc;
      color: var(--text);
    }}

    .slide-dark {{
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 62%, #24344d 100%);
      color: #f8fafc;
    }}

    .slide-inner {{
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }}

    .slide-num-tag {{
      position: absolute;
      bottom: 18px;
      right: 26px;
      font-size: 13px;
      font-weight: 600;
      opacity: 0.55;
      font-variant-numeric: tabular-nums;
    }}

    /* Typography */
    .eyebrow {{
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.09em;
      text-transform: uppercase;
      color: var(--cool);
      margin-bottom: -6px;
    }}
    .eyebrow.light {{ color: #93c5fd; }}

    .slide-title {{
      margin: 0;
      font-size: 36px;
      font-weight: 800;
      letter-spacing: -0.025em;
      line-height: 1.15;
      color: var(--navy);
    }}
    .slide-title.white {{ color: #ffffff; }}

    .slide-footnote {{
      margin: 0;
      font-size: 14px;
      color: var(--muted);
      line-height: 1.4;
    }}

    /* Cover & Closing */
    .slide-cover .slide-inner {{
      align-items: center;
      text-align: center;
      gap: 22px;
    }}

    .cover-pill {{
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.07em;
      text-transform: uppercase;
      padding: 6px 16px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.22);
      color: #e2e8f0;
    }}

    .cover-title {{
      margin: 0;
      font-size: 68px;
      font-weight: 850;
      letter-spacing: -0.03em;
      line-height: 1.05;
      color: #ffffff;
    }}

    .closing-title {{
      margin: 0;
      font-size: 46px;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: #ffffff;
    }}

    .cover-sub {{
      margin: 0;
      max-width: 820px;
      font-size: 24px;
      line-height: 1.4;
      color: #cbd5e1;
    }}

    .badge-row {{
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      justify-content: center;
      margin-top: 4px;
    }}

    .badge {{
      font-size: 14px;
      font-weight: 700;
      padding: 8px 16px;
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.2);
      color: #f8fafc;
    }}

    .cover-bar {{
      width: 340px;
      height: 8px;
      border-radius: 999px;
      margin-top: 10px;
      background: linear-gradient(90deg, #2c7bb6, #abd9e9, #ffffbf, #fdae61, #d7191c);
    }}

    .closing-footer {{
      font-size: 13.5px;
      color: #cbd5e1;
      margin-top: 10px;
      line-height: 1.5;
    }}

    /* Layout Grids */
    .two-col {{
      display: grid;
      grid-template-columns: 1.05fr 1fr;
      gap: 24px;
      align-items: stretch;
    }}
    .two-col.equal {{ grid-template-columns: 1fr 1fr; }}

    .grid-3 {{
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 20px;
    }}
    .grid-4 {{
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 18px;
    }}
    .grid-2x2 {{
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 18px;
    }}
    .compact-top {{ margin-top: 4px; }}

    /* Cards */
    .card-stack {{
      display: flex;
      flex-direction: column;
      gap: 16px;
      justify-content: center;
    }}

    .hero-card {{
      border-radius: 16px;
      padding: 36px 32px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      color: #ffffff;
    }}
    .hero-hot {{
      background: linear-gradient(145deg, #b30000 0%, #d7191c 58%, #f46d43 100%);
    }}
    .hero-num {{
      font-size: 76px;
      font-weight: 850;
      letter-spacing: -0.03em;
      line-height: 1;
    }}
    .hero-label {{
      font-size: 21px;
      font-weight: 700;
      margin: 12px 0 10px 0;
    }}
    .hero-note {{
      margin: 0;
      font-size: 16px;
      line-height: 1.45;
      color: rgba(255, 255, 255, 0.92);
    }}

    .mini-card, .panel-card, .info-tile {{
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 20px 22px;
      box-shadow: 0 2px 12px rgba(15, 23, 42, 0.05);
    }}
    .mini-card h3, .panel-card h3, .info-tile h3 {{
      margin: 0 0 8px 0;
      font-size: 19px;
      font-weight: 750;
      color: var(--navy);
    }}
    .mini-card p, .panel-card p, .info-tile p {{
      margin: 0;
      font-size: 15px;
      line-height: 1.48;
      color: #334155;
    }}
    .panel-lead {{ margin-bottom: 10px !important; font-weight: 500; }}
    .panel-note {{ margin-top: 12px !important; font-size: 13.5px !important; color: var(--muted) !important; }}

    .top-amber {{ border-top: 5px solid var(--amber); }}
    .top-blue {{ border-top: 5px solid var(--cool); }}
    .top-green {{ border-top: 5px solid var(--green); }}
    .top-red {{ border-top: 5px solid var(--hot); }}

    .accent-blue {{ border-top: 5px solid var(--cool); }}
    .accent-green {{ border-top: 5px solid var(--green); }}
    .accent-amber {{ border-top: 5px solid var(--amber); }}
    .accent-red {{ border-top: 5px solid var(--hot); }}

    .tile-tag {{
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: var(--muted);
      margin-bottom: 8px;
    }}

    .stat-dark {{
      background: rgba(255, 255, 255, 0.07);
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 16px;
      padding: 28px 26px;
      text-align: left;
    }}
    .stat-dark.small {{ padding: 20px 22px; text-align: left; }}
    .stat-dark h3 {{ margin: 8px 0 6px 0; font-size: 19px; color: #ffffff; }}
    .stat-dark p {{ margin: 0; font-size: 15px; line-height: 1.45; color: #cbd5e1; }}

    .big-stat {{
      font-size: 56px;
      font-weight: 850;
      line-height: 1.05;
      letter-spacing: -0.025em;
    }}
    .hot-grad {{ color: #fb7185; }}
    .green-grad {{ color: #4ade80; }}
    .amber-grad {{ color: #fbbf24; }}
    .stat-sub {{
      font-size: 16px;
      font-weight: 700;
      color: #f1f5f9;
      margin: 8px 0 10px 0;
    }}

    .big-inline {{
      font-size: 46px;
      font-weight: 850;
      color: var(--navy);
      line-height: 1;
      margin-bottom: 8px;
    }}

    .step-num {{
      font-size: 28px;
      font-weight: 850;
      color: #fdae61;
    }}

    .zone-chip {{
      display: inline-block;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      padding: 3px 9px;
      border-radius: 999px;
      background: rgba(215, 25, 28, 0.35);
      color: #fecaca;
    }}

    /* Lists & formulas */
    .clean-list {{
      margin: 0;
      padding-left: 20px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      font-size: 15px;
      line-height: 1.42;
      color: #334155;
    }}

    .formula-box {{
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 10px 14px;
      margin-top: 10px;
    }}
    .formula-box.big-eq {{
      text-align: center;
      padding: 16px 14px;
      font-size: 20px;
      font-weight: 700;
    }}
    .formula-label {{
      font-size: 11.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
      margin-bottom: 3px;
    }}
    code {{
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.9em;
      color: #0f172a;
    }}
    .slide-dark code {{
      color: #fde68a;
      background: rgba(255, 255, 255, 0.12);
      padding: 1px 6px;
      border-radius: 4px;
    }}

    .inline-metrics {{
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-top: 16px;
    }}
    .inline-metrics > div {{
      background: #f8fafc;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px;
      text-align: center;
    }}
    .im-val {{ display: block; font-size: 26px; font-weight: 800; color: var(--hot); }}
    .im-lbl {{ display: block; font-size: 12.5px; color: var(--muted); margin-top: 2px; }}

    /* Tables */
    .deck-table {{
      width: 100%;
      border-collapse: collapse;
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
      font-size: 15px;
    }}
    .deck-table.compact {{ font-size: 13.5px; border-radius: 8px; }}
    .deck-table th {{
      text-align: left;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      background: #f1f5f9;
      padding: 12px 14px;
      border-bottom: 1px solid var(--border);
    }}
    .deck-table.compact th {{ padding: 8px 10px; font-size: 11px; }}
    .deck-table td {{
      padding: 12px 14px;
      border-bottom: 1px solid #f1f5f9;
      vertical-align: middle;
    }}
    .deck-table.compact td {{ padding: 8px 10px; }}
    .deck-table .num {{ text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }}
    .tbl-sub {{ font-size: 11.5px; color: var(--muted); }}

    .pill-green {{
      display: inline-block; padding: 3px 10px; border-radius: 999px;
      background: #dcfce7; color: #166534; font-weight: 700; font-size: 12.5px;
    }}
    .pill-blue {{
      display: inline-block; padding: 3px 10px; border-radius: 999px;
      background: #dbeafe; color: #1e40af; font-weight: 700; font-size: 12.5px;
    }}

    /* Charts, diagrams & maps */
    .diagram-box, .chart-card {{
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 16px 20px;
      box-shadow: 0 2px 12px rgba(15, 23, 42, 0.05);
    }}
    .chart-card.tall {{ padding: 10px 18px; }}
    .chart-svg {{ width: 100%; height: auto; display: block; }}

    .map-frame {{
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 12px;
      display: flex;
      justify-content: center;
      box-shadow: 0 2px 12px rgba(15, 23, 42, 0.05);
    }}
    .map-frame img {{
      max-width: 100%;
      max-height: 490px;
      width: auto;
      height: auto;
      display: block;
    }}

    .takeaway-strip {{
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-left: 5px solid var(--cool);
      border-radius: 8px;
      padding: 12px 16px;
      font-size: 14.5px;
      line-height: 1.44;
      color: #1e293b;
    }}

    /* Persistence bar */
    .persist-bar-wrap {{ margin: 8px 0 6px 0; }}
    .persist-bar {{
      display: flex;
      height: 58px;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid rgba(255, 255, 255, 0.25);
    }}
    .seg {{
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 15px;
      font-weight: 800;
      color: #ffffff;
    }}
    .seg-never {{ background: #2c7bb6; }}
    .seg-some {{ background: #64748b; }}
    .seg-four {{ background: #ff7f00; }}
    .seg-five {{ background: #b30000; }}
    .persist-legend {{
      display: flex;
      justify-content: space-between;
      font-size: 13.5px;
      color: #cbd5e1;
      margin-top: 8px;
    }}

    /* Limitations cards */
    .limit-card {{
      background: var(--warn-bg);
      border: 1px solid var(--warn-border);
      border-left: 6px solid var(--amber);
      border-radius: 12px;
      padding: 22px 24px;
    }}
    .limit-card h3 {{
      margin: 0 0 8px 0;
      font-size: 20px;
      color: #451a03;
    }}
    .limit-card p {{
      margin: 0;
      font-size: 15.5px;
      line-height: 1.48;
      color: #5c4308;
    }}

    /* Bottom presenter toolbar */
    .toolbar {{
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      height: 52px;
      background: #0f172a;
      border-top: 1px solid rgba(255, 255, 255, 0.12);
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 18px;
      color: #e2e8f0;
      z-index: 1000;
    }}
    .progress-track {{
      position: fixed;
      left: 0;
      right: 0;
      bottom: 52px;
      height: 3px;
      background: rgba(255, 255, 255, 0.12);
      z-index: 1001;
    }}
    .progress-fill {{
      height: 100%;
      width: 5%;
      background: linear-gradient(90deg, #2c7bb6, #fdae61, #d7191c);
      transition: width 0.2s ease;
    }}
    .tb-group {{ display: flex; align-items: center; gap: 8px; }}
    .tb-btn {{
      background: rgba(255, 255, 255, 0.1);
      color: #f8fafc;
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 6px;
      padding: 6px 12px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
    }}
    .tb-btn:hover {{ background: rgba(255, 255, 255, 0.2); }}
    .tb-counter {{ font-size: 13px; font-weight: 700; min-width: 58px; text-align: center; font-variant-numeric: tabular-nums; }}
    .tb-title {{ font-size: 13px; color: #94a3b8; max-width: 340px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }}

    /* Speaker notes drawer */
    .notes-drawer {{
      position: fixed;
      left: 20px;
      right: 20px;
      bottom: 62px;
      background: rgba(15, 23, 42, 0.96);
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 10px;
      padding: 14px 18px;
      color: #f1f5f9;
      z-index: 1100;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
    }}
    .notes-drawer[hidden] {{ display: none; }}
    .notes-label {{ font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #93c5fd; margin-bottom: 4px; }}
    .notes-text {{ margin: 0; font-size: 14.5px; line-height: 1.5; }}

    /* Grid overview dialog */
    .grid-modal {{
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 12px;
      background: #0f172a;
      color: #f8fafc;
      width: min(960px, 92vw);
      max-height: 82vh;
      padding: 0;
    }}
    .grid-modal::backdrop {{ background: rgba(0, 0, 0, 0.65); }}
    .grid-head {{
      display: flex; justify-content: space-between; align-items: center;
      padding: 14px 18px; border-bottom: 1px solid rgba(255, 255, 255, 0.14);
    }}
    .grid-head h2 {{ margin: 0; font-size: 18px; }}
    .grid-body {{
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px;
      padding: 16px; overflow-y: auto; max-height: calc(82vh - 60px);
    }}
    .grid-item {{
      text-align: left;
      background: rgba(255, 255, 255, 0.07);
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 8px;
      padding: 10px 12px;
      color: #f8fafc;
      cursor: pointer;
    }}
    .grid-item:hover, .grid-item.is-current {{ background: rgba(59, 130, 246, 0.35); border-color: #60a5fa; }}
    .grid-num {{ font-size: 11px; font-weight: 700; color: #93c5fd; margin-bottom: 3px; }}
    .grid-name {{ font-size: 13px; font-weight: 600; line-height: 1.3; }}

    /* Print to 20-page 16:9 widescreen PDF (1280×720 = 13.3333in × 7.5in at 96dpi) */
    @page {{ size: 13.3333in 7.5in; margin: 0; }}
    @media print {{
      html, body {{ overflow: visible; background: #ffffff; height: auto; }}
      .stage {{ position: static; display: block; height: auto; overflow: visible; }}
      .deck-scaler {{ transform: none !important; width: 1280px; height: auto; box-shadow: none; border-radius: 0; overflow: visible; }}
      .slide {{
        position: relative !important;
        display: flex !important;
        width: 1280px;
        height: 720px;
        padding: 48px 56px 56px 56px;
        page-break-after: always;
        break-after: page;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }}
      .slide:last-child {{
        page-break-after: auto;
        break-after: auto;
      }}
      .toolbar, .progress-track, .notes-drawer, .grid-modal {{ display: none !important; }}
    }}
  </style>
</head>
<body>
  <main class="stage">
    <div id="deck-scaler" class="deck-scaler">
      {''.join(sections_html)}
    </div>
  </main>

  <div id="notes-drawer" class="notes-drawer" hidden>
    <div class="notes-label">Speaker Notes</div>
    <p id="notes-text" class="notes-text"></p>
  </div>

  <div class="progress-track"><div id="progress-fill" class="progress-fill"></div></div>
  <nav class="toolbar" aria-label="Slide controls">
    <div class="tb-group">
      <button type="button" class="tb-btn" id="btn-prev">← Prev</button>
      <span id="tb-counter" class="tb-counter">1 / 20</span>
      <button type="button" class="tb-btn" id="btn-next">Next →</button>
      <span id="tb-title" class="tb-title"></span>
    </div>
    <div class="tb-group">
      <button type="button" class="tb-btn" id="btn-grid">Grid (G)</button>
      <button type="button" class="tb-btn" id="btn-notes">Notes (N)</button>
      <button type="button" class="tb-btn" id="btn-print">Print / PDF</button>
      <a class="tb-btn" href="../index.html">Open Web Map</a>
    </div>
  </nav>

  <dialog id="grid-modal" class="grid-modal" aria-label="Slide overview">
    <div class="grid-head">
      <h2>All 20 Slides</h2>
      <button type="button" class="tb-btn" id="btn-close-grid">Close</button>
    </div>
    <div id="grid-body" class="grid-body"></div>
  </dialog>

  <script>
    const SLIDE_NOTES = {notes_json};
    const SLIDE_TITLES = {titles_json};
    const slides = [...document.querySelectorAll('.slide')];
    const total = slides.length;
    const scaler = document.getElementById('deck-scaler');
    const counterEl = document.getElementById('tb-counter');
    const titleEl = document.getElementById('tb-title');
    const progressEl = document.getElementById('progress-fill');
    const notesDrawer = document.getElementById('notes-drawer');
    const notesText = document.getElementById('notes-text');
    const gridModal = document.getElementById('grid-modal');
    const gridBody = document.getElementById('grid-body');

    let current = 0;

    function fitDeck() {{
      const availW = window.innerWidth - 28;
      const availH = window.innerHeight - 52 - 20;
      const scale = Math.min(availW / 1280, availH / 720, 1.35);
      scaler.style.transform = `scale(${{Math.max(0.25, scale)}})`;
    }}

    function showSlide(idx, updateHash = true) {{
      current = Math.max(0, Math.min(total - 1, idx));
      slides.forEach((s, i) => s.classList.toggle('is-active', i === current));
      counterEl.textContent = `${{current + 1}} / ${{total}}`;
      titleEl.textContent = SLIDE_TITLES[current];
      progressEl.style.width = `${{((current + 1) / total) * 100}}%`;
      notesText.textContent = SLIDE_NOTES[current];
      if (updateHash) {{
        history.replaceState(null, '', `#slide=${{current + 1}}`);
      }}
      gridBody.querySelectorAll('.grid-item').forEach((btn, i) => {{
        btn.classList.toggle('is-current', i === current);
      }});
    }}

    function buildGrid() {{
      gridBody.innerHTML = '';
      SLIDE_TITLES.forEach((title, i) => {{
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'grid-item' + (i === current ? ' is-current' : '');
        btn.innerHTML = `<div class="grid-num">Slide ${{i + 1}}</div><div class="grid-name"></div>`;
        btn.querySelector('.grid-name').textContent = title;
        btn.addEventListener('click', () => {{
          showSlide(i);
          gridModal.close();
        }});
        gridBody.appendChild(btn);
      }});
    }}

    document.getElementById('btn-prev').addEventListener('click', () => showSlide(current - 1));
    document.getElementById('btn-next').addEventListener('click', () => showSlide(current + 1));
    document.getElementById('btn-notes').addEventListener('click', () => {{
      notesDrawer.hidden = !notesDrawer.hidden;
    }});
    document.getElementById('btn-grid').addEventListener('click', () => {{
      buildGrid();
      gridModal.showModal();
    }});
    document.getElementById('btn-close-grid').addEventListener('click', () => gridModal.close());
    gridModal.addEventListener('click', (e) => {{
      if (e.target === gridModal) gridModal.close();
    }});
    document.getElementById('btn-print').addEventListener('click', () => window.print());

    document.addEventListener('keydown', (e) => {{
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
      const isInteractive = tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (gridModal.open) {{
        // Never advance slides behind the open Grid overview dialog
        if (e.key === 'g' || e.key === 'G') {{
          gridModal.close();
        }}
        return;
      }}

      if (e.key === ' ' && isInteractive) {{
        // Let focused buttons/links handle Space natively
        return;
      }}

      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {{
        e.preventDefault();
        showSlide(current + 1);
      }} else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {{
        e.preventDefault();
        showSlide(current - 1);
      }} else if (e.key === 'Home') {{
        showSlide(0);
      }} else if (e.key === 'End') {{
        showSlide(total - 1);
      }} else if (e.key === 'n' || e.key === 'N') {{
        if (!isInteractive || tag === 'BUTTON') notesDrawer.hidden = !notesDrawer.hidden;
      }} else if (e.key === 'g' || e.key === 'G') {{
        buildGrid();
        gridModal.showModal();
      }}
    }});

    window.addEventListener('resize', fitDeck);

    // Restore slide from URL hash if present
    const m = window.location.hash.match(/slide=(\\d+)/);
    if (m) {{
      const parsed = parseInt(m[1], 10);
      if (parsed >= 1 && parsed <= total) current = parsed - 1;
    }}

    fitDeck();
    showSlide(current, false);
  </script>
</body>
</html>
'''


def main() -> None:
    with CSV_PATH.open("r", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 252, f"Expected 252 CSV rows, got {len(rows)}"

    html_out = build_deck(rows)
    OUT_HTML.parent.mkdir(parents=True, exist_ok=True)
    OUT_HTML.write_text(html_out, encoding="utf-8")
    kb = OUT_HTML.stat().st_size / 1024
    print(f"Wrote {OUT_HTML} ({kb:.1f} KB, 20 slides)")


if __name__ == "__main__":
    main()
