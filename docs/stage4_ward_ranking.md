# Stage 4: Ward Ranking (250 MCD Wards + NDMC + Delhi Cantonment)

This document records the licence audit, methodology, and verified rankings for **252 Delhi areas** averaged across five April–June summers (**2022–2026**) with water pixels excluded.

## Ward Boundary Source & Licence Audit

| Field | Details |
| --- | --- |
| **Dataset** | `wards_delhi` — Delhi Wards (2022 delimitation) |
| **Primary Source** | Geospatial Delhi Ltd (GSDL), Govt of NCT of Delhi (`gsdl.org.in/arcgis/rest/services/MCD/MCD_data/MapServer/5`) |
| **Publisher / Format** | Bharatlas (`https://bharatlas.com/view/wards_delhi`) — Shapefile (`GCS_WGS_1984`), `3.32 MB` |
| **Coverage** | **252 polygons:** **250 MCD wards** (December 2022 delimitation) + **New Delhi Municipal Council (NDMC)** (1 polygon) + **Delhi Cantonment Board** (1 polygon) |
| **Licence** | **CC BY 4.0** (credit GSDL); `local_body` added by Bharatlas (CC0) |
| **Compatibility** | Fully compatible with our project's dual licence (**MIT** for code, **CC BY 4.0** for derived data/maps/docs) — no Share-Alike or ODbL change required! |

*Note:* NDMC and Delhi Cantonment are included as single unsubdivided polygons because GSDL does not publish ward-level subdivisions for those two bodies. Their `Ward_No`, `WardName`, and `TotalPop` fields are blank in the source shapefile, so they are listed separately below and excluded from `rank_hottest_mcd_250`.

## Headline Results (`n = 252` Areas, 0 Missing Values)

- **Spread:** **`9.20 °C`** between Delhi's hottest ward (**Ward 126 Isapur**, `47.81 °C`) and coolest ward (**Ward 197 Patpar Ganj**, `38.61 °C`).
- **Ward-level LST vs. NDVI relationship (`n = 252`):**
  - Equation: **`lst_5yr_C = -9.967 × ndvi_5yr + 44.78`**
  - Fit: **`R² = 0.399`** (closely matches Stage 1's pixel-level `R² = 0.377`!)
  - *Plain English:* Across Delhi's 252 wards, greenness explains about **40%** of the difference in average daytime surface temperature. The remaining **~60%** relates to factors like bare soil, roof materials, shade, urban form, and proximity to water.

## Top 10 Hottest MCD Wards (Ranked by 5-Yr Mean Surface Temp, 2022–2026)

| Rank (All 252) | MCD Rank | Ward | Zone (2022) | 5-Yr LST (°C) | 2026 LST (°C) | 5-Yr NDVI | Persistent Hot Spot % |
| ---: | ---: | --- | --- | ---: | ---: | ---: | ---: |
| **1** | 1 | **W126 Isapur** | Najafgarh Zone | **47.81** | 48.99 | 0.217 | **81.7%** |
| **2** | 2 | **W32 Kanjhawala** | Narela | **45.97** | 47.48 | 0.227 | **52.4%** |
| **3** | 3 | **W125 Chhawala** | Najafgarh Zone | **45.55** | 47.06 | 0.269 | **46.9%** |
| **4** | 4 | **W34 Nangloi** | Narela | **45.37** | 46.30 | 0.243 | **38.4%** |
| **5** | 5 | **W127 Najafgarh** | Najafgarh Zone | **45.31** | 46.54 | 0.265 | **31.0%** |
| **6** | 6 | **W128 Dichaon Kalan** | Najafgarh Zone | **45.07** | 46.09 | 0.269 | **28.5%** |
| **7** | 7 | **W31 Nangal Thakran** | Narela | **45.03** | 47.09 | 0.232 | **25.7%** |
| **8** | 8 | **W133 Mahipalpur** | Najafgarh Zone | **44.54** | 45.16 | 0.267 | **38.1%** |
| **9** | 9 | **W35 Mundka** | Narela | **44.41** | 45.69 | 0.281 | **25.6%** |
| **10** | 10 | **W20 Samaypur Badli** | Civil Line | **44.35** | 46.13 | 0.201 | **20.7%** |

*Notice:* Every ward in the Top 10 hottest sits in the **Najafgarh Zone** (5 wards), **Narela** (4 wards), or **Samaypur Badli** — matching Stage 3's finding that persistent daytime surface heat concentrates along Delhi's western/southwestern rural-peri-urban belt, industrial corridors, and airport edge (W133 Mahipalpur borders IGI Airport).

## Top 10 Coolest MCD Wards (Ranked by 5-Yr Mean Surface Temp, 2022–2026)

| Rank (All 252) | MCD Rank | Ward | Zone (2022) | 5-Yr LST (°C) | 2026 LST (°C) | 5-Yr NDVI | Persistent Hot Spot % |
| ---: | ---: | --- | --- | ---: | ---: | ---: | ---: |
| **243** | 241 | **W189 Zakir Nagar** | Central Zone | **39.86** | 41.19 | 0.363 | 0.0% |
| **244** | 242 | **W201 Lalita Park** | Shahdara South Zone | **39.86** | 40.64 | 0.381 | 0.5% |
| **245** | 243 | **W164 Dakshin Puri** | South Zone | **39.82** | 40.81 | 0.430 | 0.0% |
| **246** | 244 | **W73 Civil Lines** | City S.P.Zone | **39.78** | 41.03 | 0.368 | 0.0% |
| **247** | 245 | **W154 Lado Sarai** | South Zone | **39.46** | 40.17 | 0.458 | 0.0% |
| **248** | 246 | **W172 Chirag Delhi** | South Zone | **39.42** | 40.29 | 0.411 | 0.0% |
| **249** | 247 | **W155 Mehrauli** | South Zone | **39.33** | 40.28 | 0.426 | 0.0% |
| **250** | 248 | **W148 Hauz Khas** | South Zone | **39.07** | 39.94 | 0.436 | 0.0% |
| **251** | 249 | **W150 Green Park** | South Zone | **38.77** | 39.80 | 0.419 | 0.0% |
| **252** | 250 | **W197 Patpar Ganj** | Shahdara South Zone | **38.61** | 39.85 | 0.379 | 0.0% |

*Notice:* **Six of the ten coolest wards** are in **South Zone** (near the Southern Ridge, Sanjay Van, Deer Park, and mature tree-lined neighbourhoods), joined by Yamuna-adjacent **Patpar Ganj**, **Lalita Park**, and **Zakir Nagar**, plus leafy **Civil Lines**.

## Non-MCD Areas (Included for Full Delhi Coverage)

| Rank (All 252) | Area | Greenest Rank (All 252) | 5-Yr LST (°C) | 2026 LST (°C) | 5-Yr NDVI | Persistent Hot Spot % |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| **119** | **Delhi Cantonment Board** | #24 | **42.48** | 43.18 | 0.370 | **16.0%** |
| **234** | **New Delhi Municipal Council (NDMC)** | **#10** | **40.30** | 41.00 | **0.406** | **0.3%** |

*Interesting contrast:* NDMC (Lutyens' Delhi) ranks **#10 greenest** out of 252 areas and sits near the bottom for heat (`#234`, `0.3%` persistent hot spot). Delhi Cantonment is also quite green (`#24` greenest), yet **`16.0%`** of its land is a persistent hot spot—reflecting the sharp contrast between its forested ridges and open/paved areas near IGI Airport.

## How to Check the Map & Table in QGIS (Optional Free Verification)

1. Install free **QGIS Desktop** ([qgis.org](https://qgis.org)).
2. Drag `data/raw/wards_delhi_2022_gsdl.shp.zip` into QGIS to load the 252 ward polygons.
3. Add `data/delhi_ward_heat_ranking_2022_2026.csv` via **Layer → Add Layer → Add Delimited Text Layer** (`No geometry`).
4. Double-click the ward layer → **Joins → +** → join CSV on **`Ward_No`** = **`ward_no`** (note: NDMC and Delhi Cantonment have blank `Ward_No`, so check them separately or match on `Zone2022`).
5. Under **Symbology**, choose **Graduated**, select `lst_5yr_C`, pick a Blue–Yellow–Red color ramp, and click **Classify → OK** to inspect every ward offline.

## Files Produced in Stage 4

- GEE script: [`gee/stage4_ward_ranking.js`](../gee/stage4_ward_ranking.js)
- Finalizer script: [`scripts/finalize_ward_csv.py`](../scripts/finalize_ward_csv.py)
- Final ranked CSV (252 rows, 15 columns): [`data/delhi_ward_heat_ranking_2022_2026.csv`](../data/delhi_ward_heat_ranking_2022_2026.csv)
- Licence: MIT for scripts; CC BY 4.0 for the CSV and this report (crediting GSDL / USGS).
