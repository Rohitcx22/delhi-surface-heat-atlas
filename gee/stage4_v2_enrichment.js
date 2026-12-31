// =============================================================================
// Delhi Heat Map v2 — Stage 4 Enrichment (Annual LST, Inequality & Land Cover)
// =============================================================================
// Run this script in the Google Earth Engine Code Editor:
//   https://code.earthengine.google.com
//
// Adds THREE v2 dimensions to our existing 252 Delhi areas:
//   1. Annual summer median surface temp (2022, 2023, 2024, 2025, 2026)
//   2. Within-ward heat inequality (10th–90th percentile LST + % land >= 44 °C)
//   3. Land-cover context from ESA WorldCover v200 (10 m, CC BY 4.0):
//      - % Built-up (class 50)
//      - % Tree cover (class 10)
//      - % Cropland or bare/sparse soil (classes 40 & 60)
//      - Built-up-only 5-year mean LST (°C)
//
// Cost check: Everything runs for FREE under a non-commercial Earth Engine
// registration. Do NOT enable Google Cloud Billing or use toCloudStorage.
// =============================================================================

var WARD_ASSET_ID = 'projects/dhm-519407/assets/delhi_wards_2022';
var wards = ee.FeatureCollection(WARD_ASSET_ID);

var delhi = ee.FeatureCollection('WM/geoLab/geoBoundaries/600/ADM1')
  .filter(ee.Filter.eq('shapeGroup', 'IND'))
  .filter(ee.Filter.stringContains('shapeName', 'Delhi'));

// Verified ESA WorldCover v200 (2021 global 10 m land cover, CC BY 4.0)
var wc = ee.ImageCollection('ESA/WorldCover/v200').first().select('Map').clip(wards);

function prepLandsat(image) {
  var qa = image.select('QA_PIXEL');
  var badPixelBits = (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4) | (1 << 5);
  var clearMask = qa.bitwiseAnd(badPixelBits).eq(0);
  var satMask = image.select('QA_RADSAT').eq(0);
  var thermalValidMask = image.select('ST_B10').mask();

  var lstC = image.select('ST_B10')
    .multiply(0.00341802)
    .add(149.0)
    .subtract(273.15)
    .rename('LST_C');

  var isWater = qa.bitwiseAnd(1 << 7).neq(0).rename('isWater');

  return ee.Image.cat([lstC, isWater])
    .updateMask(clearMask.and(satMask).and(thermalValidMask));
}

// Build 5 annual April–June median images
var YEARS = [2022, 2023, 2024, 2025, 2026];
var annualImages = [];
var annualBands = [];

for (var i = 0; i < YEARS.length; i++) {
  var year = YEARS[i];
  var l8 = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2')
    .filterBounds(delhi)
    .filterDate(year + '-04-01', year + '-07-01');
  var l9 = ee.ImageCollection('LANDSAT/LC09/C02/T1_L2')
    .filterBounds(delhi)
    .filterDate(year + '-04-01', year + '-07-01');

  var comp = l8.merge(l9).map(prepLandsat).median().clip(delhi);
  annualImages.push(comp.set('year', year));
  annualBands.push(comp.select('LST_C').rename('lst_' + year + '_C'));
}

var annualCol = ee.ImageCollection.fromImages(annualImages);
var landMask5Yr = annualCol.select('isWater').mean().lt(0.5);
var lst5YrMean = annualCol.select('LST_C').mean().updateMask(landMask5Yr);

// Mask annual bands to land pixels only
var annualLandStack = ee.Image.cat(annualBands).updateMask(landMask5Yr);

// Inequality: % of ward land with 5-year mean LST >= 44 °C
var pctGt44 = lst5YrMean.gte(44).multiply(100).rename('pct_gt44');

// Land cover composition (over Delhi land pixels)
var pctTree = wc.eq(10).multiply(100).updateMask(landMask5Yr).rename('pct_tree');
var pctBuilt = wc.eq(50).multiply(100).updateMask(landMask5Yr).rename('pct_built');
var pctCropBare = wc.eq(40).or(wc.eq(60)).multiply(100).updateMask(landMask5Yr).rename('pct_crop_bare');

// Built-up-only 5-year LST (helps separate dry farmland from dense urban heat)
var lstBuiltup = lst5YrMean.updateMask(wc.eq(50)).rename('lst_builtup_5yr_C');

var enrichMeanStack = ee.Image.cat([
  annualLandStack,
  pctGt44,
  pctTree,
  pctBuilt,
  pctCropBare,
  lstBuiltup
]).clip(wards);

// 1. Ward means for annual LST, >44 °C share, land-cover shares & built-up LST
var wardMeans = enrichMeanStack.reduceRegions({
  collection: wards,
  reducer: ee.Reducer.mean(),
  scale: 100,
  tileScale: 4
});

// 2. Within-ward 10th & 90th percentile 5-year LST spread
var wardSpread = lst5YrMean.reduceRegions({
  collection: wards,
  reducer: ee.Reducer.percentile([10, 90]),
  scale: 100,
  tileScale: 4
});

// Sanity-check key reference areas in Console
var checkFilter = ee.Filter.or(
  ee.Filter.inList('Ward_No', [126, 197]),
  ee.Filter.neq('local_body', 'Municipal Corporation of Delhi')
);
print('v2 Enrichment Sample — Means (Isapur, Patpar Ganj, NDMC, Cantt):',
  wardMeans.filter(checkFilter).select([
    'Ward_No', 'WardName', 'local_body',
    'lst_2022_C', 'lst_2024_C', 'lst_2025_C', 'lst_2026_C',
    'pct_gt44', 'pct_built', 'pct_tree', 'pct_crop_bare', 'lst_builtup_5yr_C'
  ]));
print('v2 Enrichment Sample — Spread (p10 / p90):',
  wardSpread.filter(checkFilter).select(['Ward_No', 'WardName', 'local_body', 'p10', 'p90']));

print('Total areas in wardMeans (expect 252):', wardMeans.size());
print('Total areas in wardSpread (expect 252):', wardSpread.size());

// Free direct CSV download URLs (no geometry -> tiny tables!)
var meansUrl = wardMeans.getDownloadURL({
  format: 'csv',
  selectors: [
    'Ward_No', 'WardName', 'local_body',
    'lst_2022_C', 'lst_2023_C', 'lst_2024_C', 'lst_2025_C', 'lst_2026_C',
    'pct_gt44', 'pct_tree', 'pct_built', 'pct_crop_bare', 'lst_builtup_5yr_C'
  ],
  filename: 'delhi_ward_v2_means'
});

var spreadUrl = wardSpread.getDownloadURL({
  format: 'csv',
  selectors: ['Ward_No', 'WardName', 'local_body', 'p10', 'p90'],
  filename: 'delhi_ward_v2_spread'
});

print('V2 Means CSV Download Link:', meansUrl);
print('V2 Spread CSV Download Link:', spreadUrl);
