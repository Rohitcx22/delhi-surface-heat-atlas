// =============================================================================
// Delhi Heat Map — Stage 1: City Map (April–June 2026)
// =============================================================================
// Run this script in the Google Earth Engine Code Editor:
//   https://code.earthengine.google.com
//
// Cost check: Everything in this script runs for FREE under a non-commercial
// Earth Engine registration. Do NOT enable Google Cloud Billing and do NOT
// export to Google Cloud Storage.
//
// Verified dataset IDs (check them in the Code Editor search bar before running):
//   - Boundary:  WM/geoLab/geoBoundaries/600/ADM1
//   - Landsat 8: LANDSAT/LC08/C02/T1_L2
//   - Landsat 9: LANDSAT/LC09/C02/T1_L2
//
// Outputs when you click "Run":
//   1. Map layer: Surface Temperature (°C) — Apr–Jun 2026 (water kept visible)
//   2. Map layer: Greenness (NDVI) — Apr–Jun 2026 (toggled off by default)
//   3. Map layer: Delhi boundary outline
//   4. Console:   Boundary check, image counts, land-only percentiles, and
//                 a Temperature vs. NDVI scatter chart (land-only pixels)
// =============================================================================


// -----------------------------------------------------------------------------
// 1. Load Delhi's boundary and verify it matched the right region
// -----------------------------------------------------------------------------
// geoBoundaries ADM1 holds state / union-territory boundaries worldwide.
// We filter to India ('IND') and any shapeName containing 'Delhi'.
var delhi = ee.FeatureCollection('WM/geoLab/geoBoundaries/600/ADM1')
  .filter(ee.Filter.eq('shapeGroup', 'IND'))
  .filter(ee.Filter.stringContains('shapeName', 'Delhi'));

// Print diagnostic checks so you can confirm we grabbed NCT of Delhi (~1,484 km²).
print('Matched boundary names:', delhi.aggregate_array('shapeName'));
print('Matched feature count (should be 1):', delhi.size());
print('Boundary area (sq km, expect ~1,484):', delhi.geometry().area().divide(1e6));


// -----------------------------------------------------------------------------
// 2. Define the summer 2026 date window and load Landsat 8 & 9
// -----------------------------------------------------------------------------
// IMPORTANT: In Earth Engine, filterDate(start, end) includes `start` and
// EXCLUDES `end`. So '2026-07-01' means up through June 30, 2026.
var START_DATE = '2026-04-01';
var END_DATE   = '2026-07-01';

// Load Landsat 8 and Landsat 9 Collection 2, Tier 1, Level 2 imagery.
// Tier 1, Level 2 gives us atmospherically corrected surface reflectance (SR_*)
// and land surface temperature (ST_B10).
var l8Raw = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2')
  .filterBounds(delhi)
  .filterDate(START_DATE, END_DATE);

var l9Raw = ee.ImageCollection('LANDSAT/LC09/C02/T1_L2')
  .filterBounds(delhi)
  .filterDate(START_DATE, END_DATE);

// Print how many scenes overlapped Delhi in Apr–Jun 2026.
print('Landsat 8 scenes found:', l8Raw.size());
print('Landsat 9 scenes found:', l9Raw.size());

// Combine both satellites (doubles how often we get a clear view of Delhi).
var mergedRaw = l8Raw.merge(l9Raw);
print('Total combined scenes (L8 + L9):', mergedRaw.size());


// -----------------------------------------------------------------------------
// 3. Clean clouds, apply official scale factors, and compute LST & NDVI
// -----------------------------------------------------------------------------
// This function runs on every single satellite image in our collection.
function prepLandsat(image) {
  // --- A. Cloud & quality mask (QA_PIXEL bitmask) ---
  // QA_PIXEL stores yes/no flags inside individual bits of a 16-bit integer:
  //   Bit 0 = Fill (no data outside the satellite swath)
  //   Bit 1 = Dilated Cloud (edges around clouds)
  //   Bit 2 = Cirrus (high thin clouds)
  //   Bit 3 = Cloud
  //   Bit 4 = Cloud Shadow
  //   Bit 5 = Snow
  //   Bit 7 = Water (we keep this as a flag instead of masking it out here!)
  var qa = image.select('QA_PIXEL');
  var badPixelBits = (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4) | (1 << 5);
  var clearMask = qa.bitwiseAnd(badPixelBits).eq(0);

  // Also exclude radiometrically saturated pixels (QA_RADSAT == 0 means OK).
  var satMask = image.select('QA_RADSAT').eq(0);

  // Keep the thermal band's own valid-pixel mask so missing thermal pixels
  // never sneak into our composite.
  var thermalValidMask = image.select('ST_B10').mask();

  // --- B. Scale optical bands FIRST, then compute NDVI ---
  // Landsat Collection 2 stores reflectance as packed integers. Official formula:
  //   reflectance = raw_value * 0.0000275 + (-0.2)
  // We MUST apply this before calculating NDVI because of the -0.2 offset!
  var optical = image.select(['SR_B4', 'SR_B5'])
    .multiply(0.0000275)
    .add(-0.2);

  // NDVI = (NIR - Red) / (NIR + Red) = (SR_B5 - SR_B4) / (SR_B5 + SR_B4)
  // Higher NDVI (closer to +1) = denser, healthier green vegetation.
  // Built-up/bare areas are near 0.0–0.2; water is typically negative.
  var ndvi = optical.normalizedDifference(['SR_B5', 'SR_B4']).rename('NDVI');

  // --- C. Scale thermal band ST_B10 to Celsius ---
  // Official USGS Collection 2 Level-2 formula for surface temperature:
  //   Kelvin  = raw_ST_B10 * 0.00341802 + 149.0
  //   Celsius = Kelvin - 273.15
  var lstC = image.select('ST_B10')
    .multiply(0.00341802)
    .add(149.0)
    .subtract(273.15)
    .rename('LST_C');

  // --- D. Record water flag from QA_PIXEL Bit 7 ---
  // Value is 1 for water, 0 for land. We keep water visible on the maps
  // (like the Yamuna River) and filter it out later for charts & statistics.
  var isWater = qa.bitwiseAnd(1 << 7).neq(0).rename('isWater');

  // Combine our 3 bands, apply the masks, and preserve the image timestamp.
  return ee.Image.cat([lstC, ndvi, isWater])
    .updateMask(clearMask.and(satMask).and(thermalValidMask))
    .copyProperties(image, ['system:time_start']);
}

var prepared = mergedRaw.map(prepLandsat);


// -----------------------------------------------------------------------------
// 4. Build the summer 2026 median composite
// -----------------------------------------------------------------------------
// For each pixel, median() picks the middle value across all clear Apr–Jun
// scenes. This ignores stray missed cloud edges or one-off haze spikes.
var composite = prepared.median().clip(delhi);

// Separate land-only copy for statistics and the scatter chart.
// Water is cool AND has negative NDVI, so including it would distort the
// relationship between greenery and surface temperature.
var landMask = composite.select('isWater').lt(0.5);
var landOnly = composite.select(['LST_C', 'NDVI']).updateMask(landMask);


// -----------------------------------------------------------------------------
// 5. Display the maps (with water visible for orientation)
// -----------------------------------------------------------------------------
Map.centerObject(delhi, 10);

// Color palette: blue (cooler) → pale yellow → orange → red (hotter)
var lstVis = {
  min: 37,
  max: 51,
  palette: ['#2c7bb6', '#abd9e9', '#ffffbf', '#fdae61', '#d7191c']
};

// Color palette: tan/cream (bare/built-up) → light green → dark green (lush)
var ndviVis = {
  min: 0.0,
  max: 0.6,
  palette: ['#d7c7a3', '#f7f7d4', '#b8e186', '#4dac26', '#1b7837']
};

Map.addLayer(
  composite.select('LST_C'),
  lstVis,
  'Surface Temperature (°C) — Apr–Jun 2026',
  true  // visible on load
);

Map.addLayer(
  composite.select('NDVI'),
  ndviVis,
  'Greenness (NDVI) — Apr–Jun 2026',
  false // toggle this ON in the "Layers" menu at the top right of the map
);

// Paint a crisp dark outline around Delhi so the boundary is easy to see.
var delhiOutline = ee.Image().byte().paint({
  featureCollection: delhi,
  color: 1,
  width: 2
});
Map.addLayer(
  delhiOutline,
  {palette: ['#111111']},
  'Delhi Boundary (geoBoundaries ADM1)',
  true
);


// -----------------------------------------------------------------------------
// 6. Sanity-check summary statistics (land pixels only)
// -----------------------------------------------------------------------------
// Computing 5th, 50th (median), and 95th percentiles lets you quickly verify
// that the numbers look realistic for Delhi in April–June.
// We use scale: 100 because Landsat's thermal sensor has ~100 m native resolution
// (even though USGS resamples ST_B10 to a 30 m grid).
var stats = landOnly.reduceRegion({
  reducer: ee.Reducer.percentile([5, 50, 95]),
  geometry: delhi.geometry(),
  scale: 100,
  maxPixels: 1e8,
  bestEffort: true
});
print('Land-only percentiles (Apr–Jun 2026):', stats);


// -----------------------------------------------------------------------------
// 7. Scatter chart: Surface Temperature vs. Greenness (land pixels only)
// -----------------------------------------------------------------------------
// Sample 1,500 random land pixels across Delhi at 100 m resolution.
var samples = landOnly.sample({
  region: delhi,
  scale: 100,
  numPixels: 1500,
  seed: 42,          // fixed seed so you get the same sample every time you run
  geometries: false  // we only need NDVI & LST_C values, not point shapes
});

var scatterChart = ui.Chart.feature.byFeature(samples, 'NDVI', 'LST_C')
  .setChartType('ScatterChart')
  .setOptions({
    title: 'Delhi Surface Temperature vs. Greenness (Apr–Jun 2026, land only)',
    hAxis: {
      title: 'Greenness (NDVI)',
      viewWindow: {min: -0.1, max: 0.7}
    },
    vAxis: {
      title: 'Surface Temperature (°C)',
      viewWindow: {min: 25, max: 55}
    },
    pointSize: 3,
    dataOpacity: 0.45,
    colors: ['#d7191c'],
    legend: {position: 'top'},
    trendlines: {
      0: {
        type: 'linear',
        color: '#222222',
        lineWidth: 2,
        opacity: 0.85,
        showR2: true,
        visibleInLegend: true
      }
    }
  });

print(scatterChart);
