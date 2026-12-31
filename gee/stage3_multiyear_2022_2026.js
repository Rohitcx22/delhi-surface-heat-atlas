// =============================================================================
// Delhi Heat Map — Stage 3: Multi-Year Persistence (April–June 2022–2026)
// =============================================================================
// Run this script in the Google Earth Engine Code Editor:
//   https://code.earthengine.google.com
//
// Goal: Repeat our April–June median analysis for five summers (2022–2026)
// to see which Delhi hot spots PERSIST year after year rather than being a
// one-summer fluke.
//
// How "persistent hot spot" is defined:
//   - Each summer, we find Delhi's 80th percentile land surface temperature
//     (the top 20% hottest land pixels THAT summer). Using a relative cutoff
//     each year avoids distorting results when one summer is cooler/rainier
//     or hotter than another.
//   - A land pixel is marked PERSISTENT if it lands in the top 20% in at
//     least 4 of the 5 summers (2022–2026).
//
// Cost check: Everything runs for FREE under a non-commercial Earth Engine
// registration. Do NOT enable Google Cloud Billing or run Cloud exports.
//
// Verified dataset IDs (checked in Stage 1):
//   - Boundary:  WM/geoLab/geoBoundaries/600/ADM1
//   - Landsat 8: LANDSAT/LC08/C02/T1_L2
//   - Landsat 9: LANDSAT/LC09/C02/T1_L2
// =============================================================================


// -----------------------------------------------------------------------------
// 1. Load Delhi's boundary and reuse Stage 1's cloud-masking function
// -----------------------------------------------------------------------------
var delhi = ee.FeatureCollection('WM/geoLab/geoBoundaries/600/ADM1')
  .filter(ee.Filter.eq('shapeGroup', 'IND'))
  .filter(ee.Filter.stringContains('shapeName', 'Delhi'));

function prepLandsat(image) {
  var qa = image.select('QA_PIXEL');
  var badPixelBits = (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4) | (1 << 5);
  var clearMask = qa.bitwiseAnd(badPixelBits).eq(0);
  var satMask = image.select('QA_RADSAT').eq(0);
  var thermalValidMask = image.select('ST_B10').mask();

  // Scale optical bands FIRST (because of the -0.2 offset), then compute NDVI.
  var optical = image.select(['SR_B4', 'SR_B5'])
    .multiply(0.0000275)
    .add(-0.2);
  var ndvi = optical.normalizedDifference(['SR_B5', 'SR_B4']).rename('NDVI');

  // Scale thermal band ST_B10 to degrees Celsius.
  var lstC = image.select('ST_B10')
    .multiply(0.00341802)
    .add(149.0)
    .subtract(273.15)
    .rename('LST_C');

  // Keep water flag (QA_PIXEL Bit 7: 1 = water, 0 = land).
  var isWater = qa.bitwiseAnd(1 << 7).neq(0).rename('isWater');

  return ee.Image.cat([lstC, ndvi, isWater])
    .updateMask(clearMask.and(satMask).and(thermalValidMask))
    .copyProperties(image, ['system:time_start']);
}


// -----------------------------------------------------------------------------
// 2. Build one Apr–Jun median composite + top-20% flag for each year 2022–2026
// -----------------------------------------------------------------------------
var YEARS = [2022, 2023, 2024, 2025, 2026];
var annualImages = [];
var yearFeatures = [];

for (var i = 0; i < YEARS.length; i++) {
  var year = YEARS[i];
  var startDate = year + '-04-01';
  var endDate   = year + '-07-01'; // end date is exclusive → includes June 30

  var l8 = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2')
    .filterBounds(delhi)
    .filterDate(startDate, endDate);

  var l9 = ee.ImageCollection('LANDSAT/LC09/C02/T1_L2')
    .filterBounds(delhi)
    .filterDate(startDate, endDate);

  var merged = l8.merge(l9);
  var l8Count = l8.size();
  var l9Count = l9.size();
  var totalCount = merged.size();

  // Pixel-wise median across all clear Apr–Jun passes for this year.
  var comp = merged.map(prepLandsat).median().clip(delhi);

  // Land-only copy for computing THIS year's city-wide percentiles.
  var landMaskY = comp.select('isWater').lt(0.5);
  var landOnlyY = comp.select(['LST_C', 'NDVI']).updateMask(landMaskY);

  var pcts = landOnlyY.reduceRegion({
    reducer: ee.Reducer.percentile([50, 80, 95]),
    geometry: delhi.geometry(),
    scale: 100,
    maxPixels: 1e8,
    bestEffort: true,
    tileScale: 4
  });

  var lstMed = ee.Number(pcts.get('LST_C_p50'));
  var p80    = ee.Number(pcts.get('LST_C_p80'));
  var lstP95 = ee.Number(pcts.get('LST_C_p95'));
  var ndviMed = ee.Number(pcts.get('NDVI_p50'));

  // 1 if this land pixel was in the hottest 20% in this summer, 0 otherwise.
  var hotFlag = landOnlyY.select('LST_C').gte(p80).rename('hot_flag');

  annualImages.push(
    comp.select(['LST_C', 'NDVI', 'isWater'])
      .addBands(hotFlag)
      .set('year', year)
  );

  yearFeatures.push(ee.Feature(null, {
    year: year,
    year_str: String(year),
    l8_scenes: l8Count,
    l9_scenes: l9Count,
    total_scenes: totalCount,
    lst_median: lstMed,
    lst_p80: p80,
    lst_p95: lstP95,
    ndvi_median: ndviMed
  }));
}

var yearFC = ee.FeatureCollection(yearFeatures);
var annualCol = ee.ImageCollection.fromImages(annualImages);


// -----------------------------------------------------------------------------
// 3. Combine all 5 summers into 5-year averages and hot-spot persistence
// -----------------------------------------------------------------------------
// A pixel counts as land if it was land in more than half of the 5 summers.
var landMask5Yr = annualCol.select('isWater').mean().lt(0.5);

var lst5YrMean  = annualCol.select('LST_C').mean().clip(delhi).rename('LST_5yr_C');
var ndvi5YrMean = annualCol.select('NDVI').mean().clip(delhi).rename('NDVI_5yr');

// Count how many of the 5 summers (0 to 5) each land pixel was in the top 20%.
var hotYears = annualCol.select('hot_flag')
  .sum()
  .toInt()
  .updateMask(landMask5Yr)
  .clip(delhi)
  .rename('hot_years');

// Persistent hot spots = top 20% in at least 4 of the 5 summers (4 or 5).
var persistentHot = hotYears.updateMask(hotYears.gte(4)).rename('persistent_hot');


// -----------------------------------------------------------------------------
// 4. Calculate persistence area breakdown (sq km & % of Delhi land)
// -----------------------------------------------------------------------------
var pixelAreaKm2 = ee.Image.pixelArea().divide(1e6);

var areaStack = ee.Image.cat([
  pixelAreaKm2.updateMask(landMask5Yr).rename('total_land_km2'),
  pixelAreaKm2.updateMask(hotYears.gte(4)).rename('persistent_4to5_km2'),
  pixelAreaKm2.updateMask(hotYears.eq(5)).rename('chronic_5of5_km2'),
  pixelAreaKm2.updateMask(hotYears.eq(0)).rename('never_hot_0of5_km2')
]);

var areaDict = areaStack.reduceRegion({
  reducer: ee.Reducer.sum(),
  geometry: delhi.geometry(),
  scale: 100,
  maxPixels: 1e8,
  bestEffort: true,
  tileScale: 4
});

var totalKm2   = ee.Number(areaDict.get('total_land_km2'));
var persistKm2 = ee.Number(areaDict.get('persistent_4to5_km2'));
var chronicKm2 = ee.Number(areaDict.get('chronic_5of5_km2'));
var neverKm2   = ee.Number(areaDict.get('never_hot_0of5_km2'));

var persistenceSummary = ee.Dictionary({
  total_land_km2: totalKm2,
  persistent_4to5_km2: persistKm2,
  persistent_4to5_pct: persistKm2.divide(totalKm2).multiply(100),
  chronic_5of5_km2: chronicKm2,
  chronic_5of5_pct: chronicKm2.divide(totalKm2).multiply(100),
  never_hot_0of5_km2: neverKm2,
  never_hot_0of5_pct: neverKm2.divide(totalKm2).multiply(100)
});


// -----------------------------------------------------------------------------
// 5. Re-check our 6 Stage 2 spots across all 5 summers (2022–2026)
// -----------------------------------------------------------------------------
var spotDefs = [
  {name: 'Central Ridge Forest',      lon: 77.1675, lat: 28.6195},
  {name: 'Lodhi Garden',              lon: 77.2197, lat: 28.5931},
  {name: 'Yamuna Biodiversity Park',  lon: 77.2147, lat: 28.7342},
  {name: 'IGI Airport (Tarmac)',      lon: 77.1000, lat: 28.5562},
  {name: 'Bawana Industrial Area',    lon: 77.0463, lat: 28.8055},
  {name: 'Chandni Chowk (Old Delhi)', lon: 77.2310, lat: 28.6560}
];

var spots = ee.FeatureCollection(spotDefs.map(function(s) {
  return ee.Feature(ee.Geometry.Point([s.lon, s.lat]).buffer(300), {name: s.name});
}));

// % of land pixels inside each 300 m circle that are persistent hot spots (4–5/5).
var persistPctBand = hotYears.gte(4).multiply(100).rename('persist_pct');
var spotStack = ee.Image.cat([lst5YrMean, ndvi5YrMean, hotYears]);

var spot5YrStats = spots.map(function(f) {
  var med = spotStack.reduceRegion({
    reducer: ee.Reducer.median(),
    geometry: f.geometry(),
    scale: 30,
    maxPixels: 1e6
  });
  var pctDict = persistPctBand.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: f.geometry(),
    scale: 30,
    maxPixels: 1e6
  });
  return f.set({
    lst_5yr: med.get('LST_5yr_C'),
    ndvi_5yr: med.get('NDVI_5yr'),
    hot_years_med: med.get('hot_years'),
    persist_pct: pctDict.get('persist_pct')
  });
});


// -----------------------------------------------------------------------------
// 6. Display maps on HYBRID basemap (satellite photos + place labels)
// -----------------------------------------------------------------------------
Map.setOptions('HYBRID');
Map.centerObject(delhi, 10);

Map.addLayer(
  lst5YrMean,
  {min: 37, max: 51, palette: ['#2c7bb6', '#abd9e9', '#ffffbf', '#fdae61', '#d7191c']},
  '5-Year Mean Surface Temp (°C, 2022–2026)',
  false,
  0.7
);

Map.addLayer(
  ndvi5YrMean,
  {min: 0.0, max: 0.6, palette: ['#d7c7a3', '#f7f7d4', '#b8e186', '#4dac26', '#1b7837']},
  '5-Year Mean Greenness (NDVI, 2022–2026)',
  false,
  0.7
);

Map.addLayer(
  hotYears,
  {min: 0, max: 5, palette: ['#f7f7f7', '#fee090', '#fdae61', '#f46d43', '#d73027', '#800026']},
  'Hot Years Count (0–5 summers in top 20%)',
  false,
  0.75
);

// Visible on load so persistent hot spots jump straight off the satellite map.
Map.addLayer(
  persistentHot,
  {min: 4, max: 5, palette: ['#ff7f00', '#b30000']},
  'Persistent Hot Spots (4–5 of 5 summers)',
  true,
  0.75
);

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
// 7. Add a compact legend for Persistent Hot Spots (bottom-left of map)
// -----------------------------------------------------------------------------
function makeLegendRow(colorHex, labelText) {
  var box = ui.Label('', {
    backgroundColor: colorHex,
    padding: '7px 10px',
    margin: '0 8px 0 0',
    border: '1px solid #333333'
  });
  var text = ui.Label(labelText, {
    fontSize: '12px',
    margin: '2px 0 0 0'
  });
  return ui.Panel({
    widgets: [box, text],
    layout: ui.Panel.Layout.Flow('horizontal'),
    style: {margin: '3px 0'}
  });
}

var legendPanel = ui.Panel({
  widgets: [
    ui.Label('Persistent Hot Spots (2022–2026)', {
      fontWeight: 'bold',
      fontSize: '12px',
      margin: '0 0 4px 0'
    }),
    makeLegendRow('#ff7f00', '4 of 5 summers in top 20%'),
    makeLegendRow('#b30000', 'All 5 summers (2022–2026) in top 20%')
  ],
  style: {
    position: 'bottom-left',
    padding: '8px 10px'
  }
});
Map.add(legendPanel);


// -----------------------------------------------------------------------------
// 8. Print Console tables, formatted summaries, and 2022–2026 trend chart
// -----------------------------------------------------------------------------
var yearSummaryList = yearFC.toList(10).map(function(item) {
  var f = ee.Feature(item);
  return ee.String(f.get('year_str'))
    .cat(' | L8: ').cat(ee.Number(f.get('l8_scenes')).format('%d'))
    .cat(' | L9: ').cat(ee.Number(f.get('l9_scenes')).format('%d'))
    .cat(' | total: ').cat(ee.Number(f.get('total_scenes')).format('%d'))
    .cat(' | med LST: ').cat(ee.Number(f.get('lst_median')).format('%.2f')).cat(' °C')
    .cat(' | p80 cutoff: ').cat(ee.Number(f.get('lst_p80')).format('%.2f')).cat(' °C')
    .cat(' | p95: ').cat(ee.Number(f.get('lst_p95')).format('%.2f')).cat(' °C')
    .cat(' | med NDVI: ').cat(ee.Number(f.get('ndvi_median')).format('%.3f'));
});
print('Per-Year Summary (Apr–Jun 2022–2026, land only):', yearSummaryList);

var yearChart = ui.Chart.feature.byFeature(
  yearFC,
  'year_str',
  ['lst_median', 'lst_p80']
)
  .setChartType('LineChart')
  .setOptions({
    title: 'Delhi Summer Surface Temp: Median vs. Top-20% Cutoff (2022–2026)',
    hAxis: {title: 'Summer Year'},
    vAxis: {title: 'Land Surface Temperature (°C)'},
    series: {
      0: {color: '#fdae61', labelInLegend: 'City Median (p50)'},
      1: {color: '#b30000', labelInLegend: 'Top-20% Hot Cutoff (p80)'}
    },
    lineWidth: 3,
    pointSize: 6,
    legend: {position: 'top'}
  });
print(yearChart);

print('5-Year Persistence Area Breakdown (Delhi land only):', persistenceSummary);

var spot5YrSummary = spot5YrStats.toList(10).map(function(item) {
  var f = ee.Feature(item);
  return ee.String(f.get('name'))
    .cat(' | 5-yr mean LST: ').cat(ee.Number(f.get('lst_5yr')).format('%.2f')).cat(' °C')
    .cat(' | 5-yr mean NDVI: ').cat(ee.Number(f.get('ndvi_5yr')).format('%.3f'))
    .cat(' | med hot yrs: ').cat(ee.Number(f.get('hot_years_med')).format('%.0f')).cat('/5')
    .cat(' | persistent area: ').cat(ee.Number(f.get('persist_pct')).format('%.1f')).cat('%');
});
print('6-Spot 5-Year Persistence Check (2022–2026):', spot5YrSummary);
