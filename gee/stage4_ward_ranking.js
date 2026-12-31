// =============================================================================
// Delhi Heat Map — Stage 4: Ward Ranking (250 MCD Wards + NDMC + Delhi Cantt)
// =============================================================================
// Run this script in the Google Earth Engine Code Editor:
//   https://code.earthengine.google.com
//
// Prerequisite: Upload `wards_delhi_2022_gsdl.shp.zip` once under Assets -> NEW
// -> Shape files, named `delhi_wards_2022`, so its Asset ID is:
//   projects/dhm-519407/assets/delhi_wards_2022
//
// Ward Boundary Source & Licence:
//   Geospatial Delhi Ltd (GSDL), Govt of NCT of Delhi, via Bharatlas
//   (`wards_delhi`, 2022 delimitation: 250 MCD wards + NDMC + Delhi Cantt = 252)
//   Licence: CC BY 4.0 (credit GSDL)
//
// Cost check: Everything runs for FREE under a non-commercial Earth Engine
// registration. Do NOT enable Google Cloud Billing and do NOT use
// Export.table.toCloudStorage.
// =============================================================================


// -----------------------------------------------------------------------------
// 1. Load uploaded 2022 ward boundaries + Delhi ADM1 outline (for p80 cutoff)
// -----------------------------------------------------------------------------
// Forking this repo? Replace the asset ID below with your own GEE project ID
// after uploading `wards_delhi_2022_gsdl.shp.zip` under Assets -> NEW.
var WARD_ASSET_ID = 'projects/dhm-519407/assets/delhi_wards_2022';
var wards = ee.FeatureCollection(WARD_ASSET_ID);

// Use the exact same ADM1 boundary from Stage 3 to compute each year's city-wide
// top-20% (p80) cutoff consistently.
var delhi = ee.FeatureCollection('WM/geoLab/geoBoundaries/600/ADM1')
  .filter(ee.Filter.eq('shapeGroup', 'IND'))
  .filter(ee.Filter.stringContains('shapeName', 'Delhi'));

print('Total ward/area polygons loaded (expect 252):', wards.size());


// -----------------------------------------------------------------------------
// 2. Cloud masking, scaling, and LST/NDVI helper (unchanged from Stages 1–3)
// -----------------------------------------------------------------------------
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
// 3. Build 2022–2026 summer composites and land-only ward metrics stack
// -----------------------------------------------------------------------------
var YEARS = [2022, 2023, 2024, 2025, 2026];
var annualImages = [];
var comp2026 = null;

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

  var comp = l8.merge(l9).map(prepLandsat).median().clip(delhi);
  var landMaskY = comp.select('isWater').lt(0.5);
  var landOnlyLST = comp.select('LST_C').updateMask(landMaskY);

  var p80Dict = landOnlyLST.reduceRegion({
    reducer: ee.Reducer.percentile([80]),
    geometry: delhi.geometry(),
    scale: 100,
    maxPixels: 1e8,
    bestEffort: true,
    tileScale: 4
  });
  var p80 = ee.Number(p80Dict.get('LST_C'));
  var hotFlag = landOnlyLST.gte(p80).rename('hot_flag');

  annualImages.push(
    comp.select(['LST_C', 'NDVI', 'isWater']).addBands(hotFlag).set('year', year)
  );

  if (year === 2026) {
    comp2026 = comp;
  }
}

var annualCol = ee.ImageCollection.fromImages(annualImages);

// Water pixels (like the Yamuna River) are excluded from every ward average.
var landMask5Yr = annualCol.select('isWater').mean().lt(0.5);

var lst5YrMean = annualCol.select('LST_C').mean()
  .updateMask(landMask5Yr).rename('lst_5yr_C');
var ndvi5YrMean = annualCol.select('NDVI').mean()
  .updateMask(landMask5Yr).rename('ndvi_5yr');

var lst2026 = comp2026.select('LST_C')
  .updateMask(landMask5Yr).rename('lst_2026_C');
var ndvi2026 = comp2026.select('NDVI')
  .updateMask(landMask5Yr).rename('ndvi_2026');

var hotYears = annualCol.select('hot_flag').sum().toInt()
  .updateMask(landMask5Yr);
// 100 for persistent hot-spot pixels (4–5 of 5 summers in top 20%), else 0.
// Averaging this band inside each ward gives the % of that ward's land area.
var persistPctBand = hotYears.gte(4).multiply(100)
  .updateMask(landMask5Yr).rename('persist_hot_pct');

var wardStack = ee.Image.cat([
  lst5YrMean,
  ndvi5YrMean,
  lst2026,
  ndvi2026,
  persistPctBand
]).clip(wards);


// -----------------------------------------------------------------------------
// 4. Average all 5 metrics inside each of the 252 ward/area polygons
// -----------------------------------------------------------------------------
var wardStatsRaw = wardStack.reduceRegions({
  collection: wards,
  reducer: ee.Reducer.mean(),
  scale: 100,
  tileScale: 4
});

// Create a clean `area_name` field: WardName for MCD wards, and local_body
// for NDMC & Delhi Cantonment (whose WardName is blank in the GSDL shapefile).
var wardStats = wardStatsRaw.map(function(f) {
  var localBody = ee.String(f.get('local_body'));
  var isMcd = localBody.equals('Municipal Corporation of Delhi');
  var areaName = ee.String(ee.Algorithms.If(isMcd, f.get('WardName'), localBody));
  return f.set('area_name', areaName);
});


// -----------------------------------------------------------------------------
// 5. Render the Ward Choropleth Map + Click-a-Ward Inspector
// -----------------------------------------------------------------------------
Map.setOptions('ROADMAP');
Map.centerObject(wards, 10);

var lstChoropleth = ee.Image().float().paint(wardStats, 'lst_5yr_C');
Map.addLayer(
  lstChoropleth,
  {min: 39, max: 47, palette: ['#2c7bb6', '#abd9e9', '#ffffbf', '#fdae61', '#d7191c']},
  'Ward 5-Yr Mean Surface Temp (°C, 2022–2026)',
  true,
  0.85
);

var ndviChoropleth = ee.Image().float().paint(wardStats, 'ndvi_5yr');
Map.addLayer(
  ndviChoropleth,
  {min: 0.10, max: 0.50, palette: ['#d7c7a3', '#f7f7d4', '#b8e186', '#4dac26', '#1b7837']},
  'Ward 5-Yr Mean Greenness (NDVI, 2022–2026)',
  false,
  0.85
);

var persistChoropleth = ee.Image().float().paint(wardStats, 'persist_hot_pct');
Map.addLayer(
  persistChoropleth,
  {min: 0, max: 60, palette: ['#f7f7f7', '#fee090', '#fdae61', '#f46d43', '#b30000']},
  'Ward Persistent Hot Spot Area (%, 4–5 of 5 yrs)',
  false,
  0.85
);

var wardOutlines = ee.Image().byte().paint({
  featureCollection: wardStats,
  color: 1,
  width: 1
});
Map.addLayer(
  wardOutlines,
  {palette: ['#222222']},
  'Delhi Ward Boundaries (250 MCD + NDMC + Cantt)',
  true
);

// Compact Click-a-Ward Inspector panel in the bottom-left corner.
var inspectorTitle = ui.Label('Click any ward to inspect', {
  fontWeight: 'bold',
  fontSize: '12px',
  margin: '0 0 4px 0'
});
var inspectorBody = ui.Label('Waiting for a click on the map...', {
  fontSize: '11px',
  whiteSpace: 'pre',
  margin: '0'
});
var inspectorPanel = ui.Panel({
  widgets: [inspectorTitle, inspectorBody],
  style: {
    position: 'bottom-left',
    padding: '8px 10px',
    width: '270px'
  }
});
Map.add(inspectorPanel);

Map.onClick(function(coords) {
  inspectorBody.setValue('Loading ward numbers...');
  var pt = ee.Geometry.Point([coords.lon, coords.lat]);
  var clicked = wardStats.filterBounds(pt).first();
  clicked.evaluate(function(feat) {
    if (!feat || !feat.properties) {
      inspectorBody.setValue('Outside Delhi ward boundaries.');
      return;
    }
    var p = feat.properties;
    var label = p.area_name;
    if (p.local_body === 'Municipal Corporation of Delhi' && p.Ward_No) {
      label = 'Ward ' + p.Ward_No + ': ' + p.area_name;
    }
    var text = label + '\n' +
      'Body: ' + p.local_body + '\n' +
      '5-yr Mean LST: ' + Number(p.lst_5yr_C).toFixed(2) + ' °C\n' +
      '2026 Mean LST: ' + Number(p.lst_2026_C).toFixed(2) + ' °C\n' +
      '5-yr Mean NDVI: ' + Number(p.ndvi_5yr).toFixed(3) + '\n' +
      'Persistent Hot Spot: ' + Number(p.persist_hot_pct).toFixed(1) + '%';
    inspectorBody.setValue(text);
  });
});


// -----------------------------------------------------------------------------
// 6. Print Console rankings, ward scatter chart, and free CSV download link
// -----------------------------------------------------------------------------
function formatWardList(fc) {
  return fc.toList(10).map(function(item) {
    var f = ee.Feature(item);
    var localBody = ee.String(f.get('local_body'));
    var isMcd = localBody.equals('Municipal Corporation of Delhi');
    var wardNoSafe = ee.Number(ee.Algorithms.If(isMcd, f.get('Ward_No'), 0));
    var prefix = ee.String(ee.Algorithms.If(
      isMcd,
      ee.String('W').cat(wardNoSafe.format('%d')).cat(' '),
      ee.String('')
    ));
    return prefix.cat(ee.String(f.get('area_name')))
      .cat(' (').cat(ee.String(f.get('Zone2022'))).cat(')')
      .cat(' | 5-yr LST: ').cat(ee.Number(f.get('lst_5yr_C')).format('%.2f')).cat(' °C')
      .cat(' | 2026: ').cat(ee.Number(f.get('lst_2026_C')).format('%.2f')).cat(' °C')
      .cat(' | NDVI: ').cat(ee.Number(f.get('ndvi_5yr')).format('%.3f'))
      .cat(' | persist: ').cat(ee.Number(f.get('persist_hot_pct')).format('%.1f')).cat('%');
  });
}

print('Top 10 Hottest Areas (5-yr mean, 2022–2026):',
  formatWardList(wardStats.sort('lst_5yr_C', false).limit(10)));

print('Top 10 Coolest Areas (5-yr mean, 2022–2026):',
  formatWardList(wardStats.sort('lst_5yr_C', true).limit(10)));

print('Non-MCD Areas (NDMC & Delhi Cantonment):',
  formatWardList(wardStats.filter(
    ee.Filter.neq('local_body', 'Municipal Corporation of Delhi')
  )));

// Ward-level scatter chart (one dot per ward/area = 252 dots)
var wardChart = ui.Chart.feature.byFeature(wardStats, 'ndvi_5yr', 'lst_5yr_C')
  .setChartType('ScatterChart')
  .setOptions({
    title: 'Delhi Wards: 5-Yr Surface Temp vs. Greenness (2022–2026, n=252)',
    hAxis: {title: 'Ward Mean Greenness (NDVI)'},
    vAxis: {title: 'Ward Mean Surface Temperature (°C)'},
    pointSize: 4,
    dataOpacity: 0.65,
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
print(wardChart);

// Free direct CSV download URL (no geometry → small table, no Cloud billing!)
var csvSelectors = [
  'Ward_No', 'area_name', 'WardName', 'local_body', 'Zone2022',
  'AC_No', 'AC_Name', 'TotalPop', 'SC_Pop',
  'lst_5yr_C', 'ndvi_5yr', 'lst_2026_C', 'ndvi_2026', 'persist_hot_pct'
];

var csvUrl = wardStats.getDownloadURL({
  format: 'csv',
  selectors: csvSelectors,
  filename: 'delhi_ward_heat_raw_2022_2026'
});
print('Free CSV Download Link (click to save):', csvUrl);

// Optional alternative backup (Google Drive, free — do NOT use toCloudStorage!):
// Export.table.toDrive({
//   collection: wardStats,
//   description: 'delhi_ward_heat_raw_2022_2026',
//   fileFormat: 'CSV',
//   selectors: csvSelectors
// });
