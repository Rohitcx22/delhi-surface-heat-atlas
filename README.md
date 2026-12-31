# Delhi Heat Map (Open Source)

An open-source project exploring one question:

> **Which parts of Delhi have the hottest surfaces in summer, and how is that related to green cover?**

Built for residents, students, local environmental groups, and (eventually) city planners. **Explore the live map:** [rohitcx22.github.io/delhi-surface-heat-altas](https://rohitcx22.github.io/delhi-surface-heat-altas/) — includes a [20-slide pitch &amp; technical walkthrough deck](slides/pitch.html) ([PDF download](slides/Delhi_Summer_Heat_Map_Pitch.pdf)).

![Delhi Summer Surface Temperature and Green Cover Map (2022–2026)](images/delhi_ward_heat_map_2022_2026.svg)

## How the Data Flows

```
Landsat 8 & 9 images
  → remove clouds, shadows, and saturated pixels
  → calculate surface temperature (°C) and greenness (NDVI)
  → combine the summer's images (pixel-wise median)
  → average by ward
  → rank wards
  → publish on a web map
```

## Build Plan (5 Stages)

1. **City map (Apr–Jun 2026)** — *Done*
   - Google Earth Engine script producing a surface temperature map (`37–51 °C` scale), a greenness (NDVI) map, and a temperature-vs-NDVI scatter chart (`29` L8+L9 scenes; median land LST `43.81 °C`; linear fit `LST_C = -14.225 × NDVI + 48.296`, `R² = 0.377`).
2. **Reality check** — *Done (ready for review)*
   - Compared 6 well-known Delhi locations (3 expected cool, 3 expected hot) against satellite imagery and 2026 numbers — see [docs/stage2_reality_check.md](docs/stage2_reality_check.md). Spread: `38.08 °C` (Lodhi Garden) to `46.99 °C` (IGI Airport tarmac).
3. **Several years (2022–2026, Apr–Jun)** — *Done (ready for review)*
   - Analysed 5 summers (`151` total L8+L9 scenes) using a relative per-year top-20% cutoff — see [docs/stage3_multiyear_2022_2026.md](docs/stage3_multiyear_2022_2026.md). **`205.50 km²` (`13.8%` of Delhi land)** persists in the top 20% in at least 4 of 5 summers (`127.42 km²` / `8.6%` in all 5), led by far southwest Delhi, the Kanjhawala–Tikri Kalan–Mundka western belt, and IGI Airport.
4. **Ward ranking** — *Done (ready for review)*
   - Licence-checked **2022 Delhi wards** (`250 MCD + NDMC + Delhi Cantt = 252`, **CC BY 4.0**, GSDL via Bharatlas), averaged 5-year & 2026 land-only metrics per ward, built the GEE ward choropleth map with click inspector, and finalized [data/delhi_ward_heat_ranking_2022_2026.csv](data/delhi_ward_heat_ranking_2022_2026.csv) (`9.20 °C` spread: **W126 Isapur `47.81 °C`** vs **W197 Patpar Ganj `38.61 °C`**; ward-level `R² = 0.399`). See [docs/stage4_ward_ranking.md](docs/stage4_ward_ranking.md).
5. **Web map (v2)** — *Done*
   - Zero-build interactive **Leaflet** web map (self-hosted under `web/vendor/`) with **5 layers** (Surface Temp with `Relative Quintiles` / `Actual °C` toggle, Built-Up Temp, Greenness NDVI, categorical Persistent Heat, and opt-in People Exposure screening lens), full-screen mobile bottom sheet, grouped search with 60 Delhi localities/metro/pincodes + in-browser **"My area"** geolocation, **6 Reality-Check Pins**, ward zoom labels, **All 252 Data Browser** (separating 12 MCD zones from Non-MCD bodies), **linked 252-ward scatter plot & histogram**, **Compare mode (2–4 wards)**, **land-cover bar**, **within-ward p10–p90 inequality**, **5-year sparklines**, **regression residual**, shareable deep links, print fact sheet, and `?embed=1` mode. See [docs/data_dictionary.md](docs/data_dictionary.md).

## Data Sources (Stages 1–4)

| Dataset | ID / Source | Purpose | Licence |
| --- | --- | --- | --- |
| USGS Landsat 8 Collection 2, Tier 1, Level 2 | `LANDSAT/LC08/C02/T1_L2` | Optical bands (`SR_B4`, `SR_B5`) for NDVI and thermal band (`ST_B10`) for surface temperature | Public Domain (USGS) |
| USGS Landsat 9 Collection 2, Tier 1, Level 2 | `LANDSAT/LC09/C02/T1_L2` | Same bands as Landsat 8; doubles revisit frequency when combined | Public Domain (USGS) |
| geoBoundaries ADM1 v6.0.0 | `WM/geoLab/geoBoundaries/600/ADM1` | National Capital Territory of Delhi boundary (Stages 1–3 & city-wide `p80` cutoff) | CC BY 4.0 (William & Mary geoLab) |
| **Delhi Wards (2022)** | Geospatial Delhi Ltd (GSDL), Govt of NCT of Delhi, via [Bharatlas (`wards_delhi`)](https://bharatlas.com/view/wards_delhi) | 250 MCD wards + NDMC + Delhi Cantonment (252 polygons, Stage 4) | CC BY 4.0 (credit GSDL) |
| **ESA WorldCover v200** | `ESA/WorldCover/v200` (10 m, 2021) | Built-up, tree, and cropland/bare context + built-up-only LST (v2) | CC BY 4.0 |

## Limitations — What This Project Cannot Tell You

- **Daytime surface temperature ≠ air temperature.** Landsat measures how hot rooftops, roads, soil, and leaves feel to a satellite sensor (~10:30 AM local overpass time), not the air temperature people breathe at street level.
- **No night-time heat.** Daytime Landsat passes miss how heat stays trapped overnight (a major factor in heat stress).
- **No social or health vulnerability data.** A very hot industrial lot or bare field does not carry the same human risk as a dense, low-income residential neighbourhood with poor cooling access.
- **Correlation ≠ causation.** Comparing temperature and NDVI shows how strongly green cover and surface temperature move together, but cannot prove that greenery alone causes the cooling (building materials, density, shade, and proximity to water also play roles).

## Live Map & Local Preview

The map is published free on **GitHub Pages**: **[rohitcx22.github.io/delhi-surface-heat-altas](https://rohitcx22.github.io/delhi-surface-heat-altas/)**.

### Preview locally
```bash
python -m http.server 8000
```
Then open `http://localhost:8000/` in your browser. *(A tiny local server is needed so `fetch()` can read `data/delhi_wards_2022_heat.geojson`.)*

### How it is deployed
The site deploys directly from the `main` branch root via **Settings → Pages** (**Source: Deploy from a branch**, branch `main`, folder `/ (root)`). Push any update to `main` and it goes live in 1–2 minutes; `data/raw/` is excluded automatically by `.gitignore`.

## Project Structure

```
delhi-heat-map/
├── data/
│   ├── delhi_ward_heat_ranking_2022_2026.csv  # Final ranked table (252 areas)
│   └── delhi_wards_2022_heat.geojson          # Simplified web GeoJSON (252 areas)
├── docs/
│   ├── stage2_reality_check.md      # Stage 2: 6-spot reality check table & notes
│   ├── stage3_multiyear_2022_2026.md # Stage 3: 5-year persistence report & tables
│   └── stage4_ward_ranking.md       # Stage 4: Ward licence audit, rankings & QGIS steps
├── gee/
│   ├── stage1_city_map_2026.js      # Stage 1: Apr–Jun 2026 city map & scatter chart
│   ├── stage2_reality_check_2026.js # Stage 2: 6 Delhi spots vs. satellite imagery
│   ├── stage3_multiyear_2022_2026.js # Stage 3: 2022–2026 persistent hot spots
│   └── stage4_ward_ranking.js       # Stage 4: Ward averages, choropleth & CSV export
├── images/
│   └── delhi_ward_heat_map_2022_2026.svg      # Side-by-side README map
├── scripts/
│   ├── build_pitch_deck.py          # Generates 20-slide pitch deck (slides/pitch.html)
│   ├── build_web_geojson.py         # Converts shapefile + CSV to web GeoJSON & SVG
│   ├── finalize_ward_csv.py         # Cleans, validates, and ranks the 252-ward CSV
│   └── validate_project.py          # Automated CSV/GeoJSON/SVG/JS integrity checks
├── slides/
│   ├── Delhi_Summer_Heat_Map_Pitch.pdf # Exported 20-page 16:9 widescreen PDF
│   └── pitch.html                      # Interactive 20-slide pitch & technical deck
├── web/
│   ├── app.js                       # Leaflet interactive map logic
│   └── styles.css                   # Responsive layout & theme
├── .gitignore
├── index.html                       # GitHub Pages entry page
├── LICENSE                          # MIT (code) + CC BY 4.0 note (derived outputs)
└── README.md
```

Built with AI coding assistance; data pipeline, validation checks, and interpretation reviewed and verified.

## Licence

- **Code:** MIT License (see [LICENSE](LICENSE)).
- **Derived data tables, maps, and write-ups:** CC BY 4.0 (unless a share-alike requirement applies from the ward boundary file chosen in Stage 4).
