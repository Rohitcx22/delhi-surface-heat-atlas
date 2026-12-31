# Stage 2: Reality Check (April–June 2026)

This document records the final verified **Stage 1** city-wide metrics and the **Stage 2** spot-by-spot reality check comparing 6 well-known Delhi locations (each measured as a **300 m radius circle**) against Google Satellite imagery.

## Final Verified Stage 1 Summary (Apr–Jun 2026)

- **Boundary:** geoBoundaries ADM1 (`WM/geoLab/geoBoundaries/600/ADM1`) → `["Delhi"]`, `1` feature, `1,486.99 km²`
- **Imagery:** `14` Landsat 8 + `15` Landsat 9 = **`29` scenes** (`LANDSAT/LC08/C02/T1_L2`, `LANDSAT/LC09/C02/T1_L2`)
- **Land-only percentiles (water excluded):**
  - Surface Temperature (`LST_C`): p5 **`39.32 °C`** | median **`43.81 °C`** (`43.812 °C`) | p95 **`49.69 °C`**
  - Greenness (`NDVI`): p5 **`0.13`** | median **`0.28`** | p95 **`0.56`**
- **Scatter chart linear fit (1,500 random land pixels at 100 m scale):**
  - Equation: **`LST_C = -14.225 × NDVI + 48.296`**
  - Fit: **`R² = 0.377`**

> **What `R² = 0.377` means in plain English:** Greenness explains roughly **38%** of the variation in daytime surface temperature across Delhi's land pixels. That confirms a clear cooling association with greenery—while showing that the other **~62%** depends on factors like shade, building materials, irrigation/soil moisture, surface albedo, and nearby water. Correlation does not prove greenery alone causes cooling.

## Stage 2: 6-Spot Reality Check Table

Baseline: Delhi land-only median surface temperature = **`43.81 °C`** (`Apr–Jun 2026`).
Spot medians are sampled at `scale: 30` inside a 300 m circle around each coordinate using the full composite (so park ponds/wetlands are included honestly and reported via `water_pct`).

| Location | Coordinates (lat, lon) | Expected | Median LST (°C) | vs. Delhi Median | Median NDVI | Water % |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| **Lodhi Garden** | 28.5931, 77.2197 | Cool | **38.08** | **−5.73 °C** | **0.572** | 0.0% |
| **Yamuna Biodiversity Park** | 28.7342, 77.2147 | Cool | **38.59** | **−5.23 °C** | **0.502** | 0.3% |
| **Central Ridge Forest** | 28.6195, 77.1675 | Cool | **40.05** | **−3.76 °C** | **0.489** | 0.0% |
| **Bawana Industrial Area** | 28.8055, 77.0463 | Hot | **45.18** | **+1.37 °C** | **0.282** | 0.0% |
| **Chandni Chowk (Old Delhi)** | 28.6560, 77.2310 | Hot | **45.24** | **+1.43 °C** | **0.146** | 0.0% |
| **IGI Airport (Tarmac)** | 28.5562, 77.1000 | Hot | **46.99** | **+3.17 °C** | **0.210** | 0.0% |

**Spread between coolest and hottest checked spot:** **8.91 °C** (Lodhi Garden `38.08 °C` vs. IGI Airport `46.99 °C`).

## Explanations for All 6 Spots

1. **Lodhi Garden (`38.08 °C`, −5.73 °C, NDVI `0.572`, water `0.0%`)**
   - Satellite photo check confirmed the 300 m circle sits squarely over dense mature tree canopy and irrigated lawns in central Delhi. Highest NDVI of all six spots: strong shade and moisture evaporation (evapotranspiration) keep daytime surfaces nearly 6 °C below the city median.

2. **Yamuna Biodiversity Park (`38.59 °C`, −5.23 °C, NDVI `0.502`, water `0.3%`)**
   - Restored floodplain woodland, grassland, and wetland margins along the Yamuna corridor. Even with only `0.3%` open water flagged directly inside the 300 m circle, dense vegetation and damp floodplain soils keep the surface over 5 °C cooler than the city median.

3. **Central Ridge Forest (`40.05 °C`, −3.76 °C, NDVI `0.489`, water `0.0%`)**
   - Protected dry-deciduous forest on the rocky Aravalli ridge. It is clearly cooler than the city median (−3.76 °C), yet roughly **2 °C warmer** than Lodhi Garden (`38.08 °C`). Unlike manicured, irrigated lawns in central Delhi, natural summer forest on rocky soil experiences more seasonal dryness and sparser canopy cover.

4. **Bawana Industrial Area (`45.18 °C`, +1.37 °C, NDVI `0.282`, water `0.0%`)**
   - Industrial sheds, paved yards, and exposed surfaces on Delhi's northwestern fringe push surface temperatures above the city median. Its median NDVI (`0.282`) is unexpectedly close to Delhi's city-wide median (`0.275`)—a reminder that a 300 m buffer can catch neighbouring open/semi-vegetated pockets while dry roofs and bare lots still stay hot.

5. **Chandni Chowk / Old Delhi (`45.24 °C`, +1.43 °C, NDVI `0.146`, water `0.0%`)**
   - Has the **lowest NDVI (`0.146`)** of all six spots—dense masonry roofs and virtually no tree cover—and sits `+1.43 °C` above the city median. Yet it measures cooler than open airport tarmac (`46.99 °C`), likely because closely packed buildings cast daytime shadows into narrow lanes during Landsat's ~10:30 AM overpass. *(Important limit: daytime surface temperature does not capture night-time heat retention or indoor thermal discomfort in dense neighbourhoods.)*

6. **IGI Airport / Tarmac (`46.99 °C`, +3.17 °C, NDVI `0.210`, water `0.0%`)**
   - Satellite photo check confirmed the 300 m circle lands directly on Terminal 3's concourse, concrete aprons, and taxiways between the parallel runways. Wide, flat, completely unshaded concrete and asphalt surfaces absorb direct summer sun and record the highest surface temperature of all six spots—nearly **9 °C warmer** than Lodhi Garden.

## Method & Data Notes

- Script: [`gee/stage2_reality_check_2026.js`](../gee/stage2_reality_check_2026.js)
- Licence: CC BY 4.0 for this write-up and derived summary table (MIT for code).
