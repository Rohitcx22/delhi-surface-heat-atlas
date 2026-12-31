# Data Dictionary & Reproducibility Guide (v2)

Documents every column in [`data/delhi_ward_heat_ranking_2022_2026.csv`](../data/delhi_ward_heat_ranking_2022_2026.csv) (252 rows × 30 columns) and its compact counterpart in [`data/delhi_wards_2022_heat.geojson`](../data/delhi_wards_2022_heat.geojson).

## CSV Columns (30 Fields)

| Column | Type | Unit / Range | Description |
| --- | --- | --- | --- |
| `rank_hottest_all_252` | int | `1–252` | Rank by `lst_5yr_C` descending across all 252 areas (`1` = hottest land). |
| `rank_hottest_mcd_250` | int / blank | `1–250` | Same rank among the 250 MCD wards only; blank for NDMC & Delhi Cantt. |
| `rank_greenest_all_252` | int | `1–252` | Rank by `ndvi_5yr` descending across all 252 areas (`1` = greenest). |
| `rank_exposure_mcd_250` | int / blank | `1–250` | Screening rank by `excess_heat_person_score` descending (MCD only). |
| `ward_no` | int / blank | `1–250` | Official 2022 MCD ward number; blank for NDMC & Delhi Cantt. |
| `area_name` | string | — | MCD `WardName`, or local body name for NDMC / Delhi Cantonment Board. |
| `local_body` | string | — | `Municipal Corporation of Delhi`, `New Delhi Municipal Council`, or `Delhi Cantonment Board`. |
| `zone_2022` | string | — | Raw GSDL zone string (12 MCD zones + `NEW DELHI` + `DELHI CANTT`). |
| `ac_no`, `ac_name` | int/str | — | Assembly Constituency number & name (MCD wards only). |
| `total_pop` | int / blank | people | Population reported in GSDL's 2022 MCD delimitation file (sum across 250 MCD wards: **16,419,787**). **Note:** GSDL does not publish a census/reference year for this attribute, and it is blank for NDMC & Delhi Cantt. |
| `lst_5yr_C` | float | °C | 5-summer (Apr–Jun 2022–2026) mean daytime land surface temperature (land pixels only). |
| `lst_2022_C`–`lst_2026_C` | float | °C | Individual summer (Apr–Jun) pixel-wise median LST averaged over each ward's land pixels. |
| `ndvi_5yr`, `ndvi_2026` | float | `-1` to `1` | Scaled Landsat vegetation greenness (`(SR_B5 - SR_B4)/(SR_B5 + SR_B4)`). Not tree canopy cover. |
| `persist_hot_pct` | float | `0–100%` | % of ward land in Delhi's top-20% hottest land pixels in at least **4 of 5 summers**. `0.0%` means no land met that threshold. |
| `lst_p10_C`, `lst_p90_C` | float | °C | 10th and 90th percentile of 5-year mean LST *inside* the ward (within-ward inequality). |
| `lst_spread_p90_p10` | float | °C | `lst_p90_C - lst_p10_C` — internal temperature gap inside each ward. |
| `pct_gt44` | float | `0–100%` | % of ward land with 5-year mean LST ≥ 44.0 °C. |
| `pct_built` | float | `0–100%` | % of ward land classified as Built-up (`Map = 50`) in ESA WorldCover v200. |
| `pct_tree` | float | `0–100%` | % of ward land classified as Tree cover (`Map = 10`) in ESA WorldCover v200. |
| `pct_crop_bare` | float | `0–100%` | % of ward land classified as Cropland (`40`) or Bare/sparse vegetation (`60`) in ESA WorldCover v200. |
| `lst_builtup_5yr_C` | float | °C | 5-year mean daytime LST measured **only on ESA WorldCover Built-up pixels** inside the ward. |
| `lst_residual_C` | float | °C | `lst_5yr_C` minus OLS prediction from `ndvi_5yr` (`LST = -9.967 × NDVI + 44.78`, `R² = 0.399`). Positive = warmer than greenness alone predicts (association, not causation). |
| `excess_heat_person_score` | int / blank | person-°C | Transparent screening score: `round(total_pop × max(0, lst_5yr_C − 42.39))` for MCD wards. Blank for NDMC & Delhi Cantt. **Not** a health or vulnerability index. |

## Raw Inputs (`data/raw/` — Gitignored)

Because `data/raw/` is excluded by `.gitignore` to keep the repository lightweight, here are the exact raw inputs and SHA-256 prefixes used to build the published outputs:

| File | Bytes | SHA-256 (first 16 hex) | Source / Script |
| --- | ---: | --- | --- |
| `wards_delhi_2022_gsdl.shp.zip` | 3,323,662 | `ce5ce9408b6b6ece` | [Bharatlas `wards_delhi`](https://bharatlas.com/view/wards_delhi) (GSDL, CC BY 4.0) |
| `delhi_ward_heat_raw_2022_2026.csv` | 45,925 | `2b171400b6787bb4` | `gee/stage4_ward_ranking.js` |
| `delhi_ward_v2_means.csv` | 56,599 | `0293ce9a0497d455` | `gee/stage4_v2_enrichment.js` |
| `delhi_ward_v2_spread.csv` | 20,880 | `aadac89a0b0aa22a` | `gee/stage4_v2_enrichment.js` |

## Upstream Licences

- **USGS Landsat 8 & 9 C2 T1 L2:** Public Domain
- **geoBoundaries ADM1 v6.0.0:** CC BY 4.0 (William & Mary geoLab)
- **ESA WorldCover v200 (2021, 10 m):** CC BY 4.0
- **GSDL 2022 Delhi Wards via Bharatlas:** CC BY 4.0
- **OpenStreetMap tiles:** ODbL / © OpenStreetMap contributors
- **Leaflet 1.9.4 (self-hosted in `web/vendor/`):** BSD-2-Clause
