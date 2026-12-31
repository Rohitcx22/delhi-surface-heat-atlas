// =============================================================================
// Delhi Heat Map — Stage 2: Reality Check (April–June 2026)
// =============================================================================
// Run this script in the Google Earth Engine Code Editor:
//   https://code.earthengine.google.com
//
// Goal: Compare 6 well-known Delhi locations (3 expected cool, 3 expected hot)
// against high-resolution satellite imagery and their measured 2026 surface
// temperature, greenness (NDVI), and water fraction.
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
// 1. Load Delhi's boundary and summer 2026 Landsat 8 & 9 imagery
// -----------------------------------------------------------------------------
var delhi = ee.FeatureCollection('WM/geoLab/geoBoundaries/600/ADM1')
  .filter(ee.Filter.eq('shapeGroup', 'IND'))
  .filter(ee.Filter.stringContains('shapeName', 'Delhi'));

var START_DATE = '2026-04-01';
var END_DATE   = '2026-07-01'; // end date is exclusive → includes June 30

var l8Raw = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2')
  .filterBounds(delhi)
  .filterDate(START_DATE, END_DATE);

var l9Raw = ee.ImageCollection('LANDSAT/LC09/C02/T1_L2')
  .filterBounds(delhi)
  .filterDate(START_DATE, END_DATE);

var mergedRaw = l8Raw.merge(l9Raw);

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

var composite = mergedRaw.map(prepLandsat).median().clip(delhi);


// -----------------------------------------------------------------------------
// 2. Compute Delhi's land-only median temperature as the city baseline
// -----------------------------------------------------------------------------
var landMask = composite.select('isWater').lt(0.5);
var landOnlyLST = composite.select('LST_C').updateMask(landMask);

var delhiStats = landOnlyLST.reduceRegion({
  reducer: ee.Reducer.median(),
  geometry: delhi.geometry(),
  scale: 100,
  maxPixels: 1e8,
  bestEffort: true
});
var delhiMedianLST = ee.Number(delhiStats.get('LST_C'));
print('Delhi land-only median LST (°C, Apr–Jun 2026):', delhiMedianLST);


// -----------------------------------------------------------------------------
// 3. Define 6 reality-check spots (300 m radius circles)
// -----------------------------------------------------------------------------
// Coordinates are [longitude, latitude] — note longitude comes FIRST in GEE!
var spotDefs = [
  {name: 'Central Ridge Forest',      expected: 'Cool', lon: 77.1675, lat: 28.6195},
  {name: 'Lodhi Garden',              expected: 'Cool', lon: 77.2197, lat: 28.5931},
  {name: 'Yamuna Biodiversity Park',  expected: 'Cool', lon: 77.2147, lat: 28.7342},
  {name: 'IGI Airport (Tarmac)',      expected: 'Hot',  lon: 77.1000, lat: 28.5562},
  {name: 'Bawana Industrial Area',    expected: 'Hot',  lon: 77.0463, lat: 28.8055},
  {name: 'Chandni Chowk (Old Delhi)', expected: 'Hot',  lon: 77.2310, lat: 28.6560}
];

var spots = ee.FeatureCollection(spotDefs.map(function(s) {
  var circle = ee.Geometry.Point([s.lon, s.lat]).buffer(300);
  return ee.Feature(circle, {
    name: s.name,
    expected: s.expected,
    lon: s.lon,
    lat: s.lat
  });
}));


// -----------------------------------------------------------------------------
// 4. Measure LST, NDVI, water %, and difference vs. Delhi median for each spot
// -----------------------------------------------------------------------------
// We sample `composite` (not `landOnly`) at scale: 30 so any ponds/wetlands
// inside a park are reflected honestly, and we report water_pct alongside.
var spotStats = spots.map(function(f) {
  var med = composite.select(['LST_C', 'NDVI']).reduceRegion({
    reducer: ee.Reducer.median(),
    geometry: f.geometry(),
    scale: 30,
    maxPixels: 1e6
  });

  var waterDict = composite.select('isWater').multiply(100).reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: f.geometry(),
    scale: 30,
    maxPixels: 1e6
  });

  var lst = ee.Number(med.get('LST_C'));
  var ndvi = ee.Number(med.get('NDVI'));
  var waterPct = ee.Number(waterDict.get('isWater'));
  var diff = lst.subtract(delhiMedianLST);

  return f.set({
    LST_C: lst,
    NDVI: ndvi,
    water_pct: waterPct,
    diff_from_median_C: diff
  });
});


// -----------------------------------------------------------------------------
// 5. Display Satellite basemap + semi-transparent overlays + 6 spot circles
// -----------------------------------------------------------------------------
Map.setOptions('SATELLITE');
Map.centerObject(delhi, 10);

var lstVis = {
  min: 37,
  max: 51,
  palette: ['#2c7bb6', '#abd9e9', '#ffffbf', '#fdae61', '#d7191c']
};

var ndviVis = {
  min: 0.0,
  max: 0.6,
  palette: ['#d7c7a3', '#f7f7d4', '#b8e186', '#4dac26', '#1b7837']
};

// Semi-transparent so trees, roofs, runways, and wetlands show underneath.
Map.addLayer(
  composite.select('LST_C'),
  lstVis,
  'Surface Temperature (°C) — Apr–Jun 2026',
  true,
  0.65
);

Map.addLayer(
  composite.select('NDVI'),
  ndviVis,
  'Greenness (NDVI) — Apr–Jun 2026',
  false,
  0.7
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

// White outer halo + dark inner ring so the 300 m circles stand out everywhere.
var outerHalo = ee.Image().byte().paint({
  featureCollection: spots,
  color: 1,
  width: 4
}).visualize({palette: ['#ffffff']});

var innerRing = ee.Image().byte().paint({
  featureCollection: spots,
  color: 1,
  width: 2
}).visualize({palette: ['#111111']});

Map.addLayer(
  outerHalo.blend(innerRing),
  {},
  'Reality-Check Spots (300 m radius)',
  true
);


// -----------------------------------------------------------------------------
// 6. Add a zoom dropdown in the top-left corner of the map
// -----------------------------------------------------------------------------
var OVERVIEW_LABEL = 'Overview: All of Delhi';
var dropdownItems = [OVERVIEW_LABEL].concat(spotDefs.map(function(s) {
  return s.name;
}));

var spotSelect = ui.Select({
  items: dropdownItems,
  value: OVERVIEW_LABEL,
  placeholder: 'Jump to a spot...',
  onChange: function(selected) {
    if (selected === OVERVIEW_LABEL) {
      Map.centerObject(delhi, 10);
      return;
    }
    for (var i = 0; i < spotDefs.length; i++) {
      if (spotDefs[i].name === selected) {
        Map.setCenter(spotDefs[i].lon, spotDefs[i].lat, 14);
        return;
      }
    }
  }
});

var controlPanel = ui.Panel({
  widgets: [
    ui.Label('Reality Check — Jump to Spot', {
      fontWeight: 'bold',
      fontSize: '13px',
      margin: '0 0 4px 0'
    }),
    spotSelect,
    ui.Label('Tip: Toggle heat layer in Layers menu to inspect satellite photo.', {
      fontSize: '11px',
      color: '#555555',
      margin: '4px 0 0 0'
    })
  ],
  style: {
    position: 'top-left',
    padding: '8px 10px',
    width: '250px'
  }
});
Map.add(controlPanel);


// -----------------------------------------------------------------------------
// 7. Print summary list, Table, and ColumnChart to the Console
// -----------------------------------------------------------------------------
// Note: we call .toList(10).map(...) because FeatureCollection.map cannot
// return plain ee.String items directly.
var summaryList = spotStats.toList(10).map(function(item) {
  var f = ee.Feature(item);
  var name = ee.String(f.get('name'));
  var expected = ee.String(f.get('expected'));
  var lst = ee.Number(f.get('LST_C')).format('%.2f');
  var diffNum = ee.Number(f.get('diff_from_median_C'));
  var sign = ee.String(ee.Algorithms.If(diffNum.gte(0), '+', ''));
  var diff = sign.cat(diffNum.format('%.2f'));
  var ndvi = ee.Number(f.get('NDVI')).format('%.3f');
  var water = ee.Number(f.get('water_pct')).format('%.1f');
  return name.cat(' | expected: ').cat(expected)
    .cat(' | LST: ').cat(lst).cat(' °C')
    .cat(' | ').cat(diff).cat(' °C vs median')
    .cat(' | NDVI: ').cat(ndvi)
    .cat(' | water: ').cat(water).cat('%');
});
print('6-Spot Reality Check Summary (Apr–Jun 2026):', summaryList);

var tableChart = ui.Chart.feature.byFeature(
  spotStats,
  'name',
  ['LST_C', 'diff_from_median_C', 'NDVI', 'water_pct']
).setChartType('Table');
print('Spot Metrics Table:', tableChart);

var barChart = ui.Chart.feature.byFeature(
  spotStats,
  'name',
  ['LST_C']
)
  .setChartType('ColumnChart')
  .setOptions({
    title: 'Surface Temperature Across 6 Delhi Reality-Check Spots (Apr–Jun 2026)',
    hAxis: {title: 'Location', slantedText: true, slantedTextAngle: 25},
    vAxis: {title: 'Median Surface Temperature (°C)', viewWindow: {min: 30, max: 52}},
    colors: ['#d7191c'],
    legend: {position: 'none'}
  });
print(barChart);
