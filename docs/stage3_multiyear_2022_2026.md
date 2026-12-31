# Stage 3: Multi-Year Persistence (April–June 2022–2026)

This document records the 5-summer Landsat 8 & 9 analysis (**April–June, 2022–2026**) testing which Delhi surface hot spots **persist year after year** rather than appearing in a single unusual summer.

## Method: Relative Top-20% Persistence

- For each summer (`YYYY-04-01` to `YYYY-07-01`, end-exclusive), we built a cloud-masked, pixel-wise **median** composite and calculated Delhi's **80th percentile (`p80`)** land surface temperature (excluding water pixels).
- Each land pixel got a flag of `1` if it landed in the **top 20% hottest land pixels that summer**, or `0` otherwise.
- Summing those five flags gives a `0–5` count per pixel:
  - **Persistent hot spot:** `4` or `5` summers in the top 20%.
  - **Chronic every-summer hot spot:** all `5` of `5` summers in the top 20%.

## Per-Year Summary (Apr–Jun, Land Only)

| Year | Landsat 8 | Landsat 9 | Total Scenes | Median LST (`p50`) | Top-20% Cutoff (`p80`) | `p95` LST | Median NDVI |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **2022** | 16 | 15 | 31 | **43.31 °C** | **45.81 °C** | 49.06 °C | 0.256 |
| **2023** | 15 | 14 | 29 | **41.31 °C** | **43.56 °C** | 46.81 °C | 0.303 |
| **2024** | 16 | 15 | 31 | **44.56 °C** | **47.69 °C** | 50.44 °C | 0.240 |
| **2025** | 16 | 15 | 31 | **40.44 °C** | **42.44 °C** | 45.81 °C | 0.279 |
| **2026** | 14 | 15 | 29 | **43.81 °C** | **46.81 °C** | 49.69 °C | 0.275 |

> **Why a relative top-20% cutoff mattered:** Across these five summers, the city-wide `p80` cutoff swung by **5.25 °C**—from **`42.44 °C`** in cooler 2025 to **`47.69 °C`** in hotter, drier 2024 (median NDVI `0.240`). In fact, 2025's **95th percentile** (`45.81 °C`) merely matched 2022's **80th percentile** (`45.81 °C`). A fixed cutoff like `> 45 °C` would have barely flagged anything in 2025 while flagging massive portions of Delhi in 2024.

## 5-Year Persistence Area Breakdown (Delhi Land Only)

| Category | Area (km²) | % of Delhi Land |
| --- | ---: | ---: |
| Total Delhi land analysed | **1,484.63** | 100.0% |
| **Never in top 20% (`0 of 5` summers)** | **990.29** | **66.7%** |
| **Persistent hot spots (`4–5 of 5` summers)** | **205.50** | **13.8%** |
| — *of which chronic (`5 of 5` summers)* | *127.42* | *8.6%* |

Two-thirds (`66.7%`) of Delhi's land **never** entered the top 20% even once across 2022–2026, whereas **`8.6%`** (`127.42 km²`) stayed in the hottest 20% **every single summer**.

## Which Hot Spots Persist? (HYBRID Map Inspection)

1. **Far southwest Delhi (largest contiguous `5/5` solid red cluster):**
   - Centered around **Jaffarpur Kalan**, **Issapur**, **Kazipur**, **Dhansa** (southern edge), and **Mitraon** (northeastern edge), extending north toward **Jharoda Kalan** and **Dichaon Kalan**, immediately outside the built-up towns of **Najafgarh** and **Kair**.
   - *Key nuance:* Much of this vast persistent red patch is flat, open rural/agricultural land that sits dry and bare after the spring harvest in April–June. Bare exposed soil heats up intensely during the daytime—showing why **hottest surface ≠ most vulnerable residential neighbourhood**.
2. **Western / northwestern border east of Bahadurgarh:**
   - Solid red (`5/5`) and orange (`4/5`) stretch around **Kanjhawala**, **Tikri Kalan**, and along the **Mundka / Nangloi** corridor (NH-9 / Highway 344M)—a mix of open land, industrial/freight yards, and sparse-canopy peri-urban belts.
   - Nearby dense residential areas to the east (**Karala, Begum Pur, Rohini, Sultanpuri, Mangolpuri, Paschim Vihar**) stay largely outside the persistent top-20% zone.
3. **IGI Airport (distinct solid red `5/5` rectangular tarmac cluster):**
   - Wide concrete aprons, runways, and taxiways in southwest-central Delhi persist every summer.
4. **Smaller scattered pockets:**
   - Minor red/orange pockets in **north/northwest Delhi** (near Highway 344P) and **southeast Delhi** (near Highway 148NA / Noida border).

## 5-Year Stability Check: Our 6 Stage 2 Spots

| Location (300 m circle) | 5-Yr Mean LST (°C) | 5-Yr Mean NDVI | Median Hot Years (of 5) | Persistent Area % (4–5/5) |
| --- | ---: | ---: | ---: | ---: |
| **Lodhi Garden** | **37.35** | **0.546** | **0 / 5** | **0.0%** |
| **Yamuna Biodiversity Park** | **38.35** | **0.442** | **0 / 5** | **0.0%** |
| **Central Ridge Forest** | **40.29** | **0.444** | **0 / 5** | **0.0%** |
| **Bawana Industrial Area** | **43.48** | **0.255** | **0 / 5** | **0.0%** |
| **Chandni Chowk (Old Delhi)** | **44.24** | **0.138** | **1 / 5** | **0.0%** |
| **IGI Airport (Tarmac)** | **46.20** | **0.212** | **4 / 5** | **52.4%** |

*Takeaway:* All three green spots stayed comfortably out of the top 20% in all five summers. **Bawana Industrial Area** (`0/5`, `0.0%` persistent) and **Chandni Chowk** (`1/5`, `0.0%` persistent) are warm, low-greenery urban zones, yet only **IGI Airport** among the six checked spots stayed persistently inside Delhi's hottest 20% land pixels (`4/5` summers, `52.4%` persistent area).

## Method & Data Notes

- Script: [`gee/stage3_multiyear_2022_2026.js`](../gee/stage3_multiyear_2022_2026.js)
- Licence: CC BY 4.0 for this write-up and derived summary tables (MIT for code).
