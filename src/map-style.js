// Το δικό μας σχέδιο χάρτη (MAP_ENABLED): χρώματα, δρόμοι, σήματα και η πινέζα της βάσης. Μόνο δεδομένα και SVG/canvas,
// χωρίς αιτήματα: τα στοιχεία των δρόμων και τα γράμματα τα φέρνει το src/map-ui.js (TILES). Φορτώνεται μόνο μαζί με αυτό.
export const LAYERS = ['buildings', 'metro', 'parking', 'tools'];
export const LAYERS_ON = {buildings: true, metro: true, parking: false, tools: false};
// Κάθε σχέδιο είναι μόνο χρώματα: έδαφος, κτίρια, πάρκα, νερό, δρόμοι από τον μικρό στον μεγάλο, γράμματα, σήματα.
export const LOOKS = {
  blue:  {land: '#ECEDE8', build: '#DFE1DA', edge: '#D2D5CC', park: '#CFE0CB', water: '#BFD3EC', path: '#DADCD4', small: '#FFFFFF', mid: '#D9E0F6', big: '#A9B8EA', top: '#7C92DD', line: '#C6CBD9', rail: '#A7ACB8', ink: '#1A1D21', dim: '#5E646B', halo: '#F7F7F4', mark: '#2140A8', on: '#FFFFFF'},
  warm:  {land: '#F3EFE6', build: '#E7E0D2', edge: '#DAD1BF', park: '#D3DFBF', water: '#B9D6DB', path: '#E2DACA', small: '#FFFFFF', mid: '#FBE7BE', big: '#F6C975', top: '#EFA83C', line: '#D9C9A8', rail: '#B3A893', ink: '#2A241A', dim: '#6B6252', halo: '#FBF8F1', mark: '#2140A8', on: '#FFFFFF'},
  night: {land: '#181B20', build: '#22262D', edge: '#2B3038', park: '#1E2D26', water: '#1B2C45', path: '#2A2E35', small: '#343A44', mid: '#3F4A6B', big: '#5468A8', top: '#7B90DC', line: '#13151A', rail: '#4A4F59', ink: '#EDEEEA', dim: '#A2A8AE', halo: '#14161A', mark: '#8FA6F2', on: '#15171A'},
};
const TOOLS = '#0B6E6E', REG = ['Noto Sans Regular'], BOLD = ['Noto Sans Bold'];
const w = (...stops) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];
const ROADS = {
  small: [['minor', 'service', 'track'], w(12, .4, 14, 2.6, 16, 9, 18, 26)],
  mid: [['tertiary'], w(9, .3, 11, .6, 14, 5, 16, 14, 18, 34)],
  big: [['secondary', 'primary'], w(9, .7, 11, 1.4, 14, 7, 16, 18, 18, 42)],
  top: [['trunk', 'motorway'], w(9, 1.2, 11, 2, 14, 8.5, 16, 21, 18, 46)],
};
const wider = e => [...e.slice(0, 3), ...e.slice(3).map((v, i) => i % 2 ? v + 1.8 : v)];
const is = list => ['match', ['get', 'class'], list, true, false];
const shop = ['match', ['get', 'subclass'], ['hardware', 'doityourself', 'paint', 'electrical', 'bathroom_furnishing'], true, false];
const NAME = ['coalesce', ['get', 'name:el'], ['get', 'name']];
const EMPTY = {type: 'FeatureCollection', features: []};

/** Το style του χάρτη. tiles: {source, glyphs, attribution} (src/map-ui.js). on: ποια σήματα φαίνονται. */
export function styleFor(look, on = LAYERS_ON, tiles){
  const c = LOOKS[look] ?? LOOKS.blue, round = {'line-cap': 'round', 'line-join': 'round'};
  const lay = (id, type, layer, o = {}) => ({id, type, source: 'm', 'source-layer': layer, ...o});
  const vis = k => ({visibility: on[k] ? 'visible' : 'none'});
  const roads = edge => Object.entries(ROADS).map(([k, [cls, width]]) => lay((edge ? 'edge-' : 'road-') + k, 'line', 'transportation', {layout: round, ...(k === 'small' && {minzoom: 12.5}),
    filter: ['all', ['==', ['geometry-type'], 'LineString'], is(cls)], paint: {'line-color': edge ? c.line : c[k], 'line-width': edge ? wider(width) : width}}));
  const street = (id, cls, size, minzoom, font, color) => lay(id, 'symbol', 'transportation_name', {minzoom, filter: is(cls),
    layout: {'symbol-placement': 'line', 'text-field': NAME, 'text-font': font, 'text-size': size, 'symbol-spacing': 320}, paint: {'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': 1.6}});
  const place = (id, cls, size, color, o) => lay(id, 'symbol', 'place', {filter: is(cls), layout: {'text-field': NAME, 'text-font': BOLD, 'text-size': size, 'text-max-width': 7, 'text-padding': 8}, paint: {'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': 2}, ...o});
  const sign = (id, filter, color) => lay(id, 'symbol', 'poi', {minzoom: 13.2, filter, layout: {...vis(id), 'icon-image': id, 'icon-allow-overlap': id === 'metro',
    'text-field': ['step', ['zoom'], '', 14.6, ['coalesce', NAME, '']], 'text-font': BOLD, 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 1.1], 'text-optional': true, 'text-max-width': 8}, paint: {'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': 1.8}});
  return {version: 8, glyphs: tiles.glyphs, sources: {m: {type: 'vector', url: tiles.source, attribution: tiles.attribution}, acc: {type: 'geojson', data: EMPTY}},
    layers: [
      {id: 'land', type: 'background', paint: {'background-color': c.land}},
      lay('green', 'fill', 'landcover', {filter: is(['grass', 'wood', 'farmland']), paint: {'fill-color': c.park}}),
      lay('park', 'fill', 'park', {paint: {'fill-color': c.park}}),
      lay('play', 'fill', 'landuse', {filter: is(['pitch', 'playground', 'stadium', 'cemetery']), paint: {'fill-color': c.park, 'fill-opacity': .7}}),
      lay('water', 'fill', 'water', {paint: {'fill-color': c.water}}),
      lay('river', 'line', 'waterway', {paint: {'line-color': c.water, 'line-width': 2}}),
      lay('square', 'fill', 'transportation', {filter: ['==', ['geometry-type'], 'Polygon'], paint: {'fill-color': c.path, 'fill-opacity': .6}}),
      lay('buildings', 'fill', 'building', {minzoom: 13.5, layout: vis('buildings'), paint: {'fill-color': c.build, 'fill-outline-color': c.edge, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13.5, 0, 14.5, 1]}}),
      lay('path', 'line', 'transportation', {minzoom: 14.5, layout: round, filter: ['all', ['==', ['geometry-type'], 'LineString'], is(['path', 'pedestrian'])], paint: {'line-color': c.path, 'line-width': w(14, 1, 18, 7)}}),
      ...roads(true), ...roads(false),
      lay('rail', 'line', 'transportation', {filter: ['all', is(['rail', 'transit']), ['!=', ['get', 'brunnel'], 'tunnel']], paint: {'line-color': c.rail, 'line-width': 1.6, 'line-dasharray': [3, 2]}}),
      {id: 'acc', type: 'fill', source: 'acc', paint: {'fill-color': c.mark, 'fill-opacity': .14, 'fill-outline-color': c.mark}},
      street('n-small', ['minor', 'service'], w(15, 10.5, 18, 14), 15, REG, c.dim),
      street('n-mid', ['tertiary'], w(14, 11, 18, 15), 14.2, REG, c.ink),
      street('n-big', ['secondary', 'primary', 'trunk', 'motorway'], w(13, 11, 18, 16), 13, BOLD, c.ink),
      sign('parking', ['==', ['get', 'class'], 'parking'], c.dim), sign('tools', shop, TOOLS), sign('metro', ['==', ['get', 'subclass'], 'subway'], c.mark),
      place('area', ['suburb', 'quarter', 'neighbourhood', 'village'], w(11, 11, 15, 16), c.dim, {minzoom: 11.5, maxzoom: 16}),
      place('city', ['city', 'town'], w(9, 13, 14, 20), c.ink, {maxzoom: 13.5}),
    ]};
}

/** Τα δικά μας σήματα: Μ (μετρό), P (πάρκινγκ), κλειδί (σιδηρικά, χρώματα, εργαλεία). */
export function signImage(id, look, doc = document){
  const c = LOOKS[look] ?? LOOKS.blue, k = doc.createElement('canvas'), x = k.getContext('2d');
  k.width = k.height = 44;
  const box = (at, size, r, color) => { x.fillStyle = color; x.beginPath(); x.roundRect ? x.roundRect(at, at, size, size, r) : x.rect(at, at, size, size); x.fill(); };
  box(0, 44, 13, c.halo); box(4, 36, 10, {metro: c.mark, parking: c.dim}[id] ?? TOOLS);
  x.fillStyle = x.strokeStyle = id === 'tools' ? '#FFFFFF' : c.on; x.lineCap = 'round';
  if(id === 'tools'){ x.lineWidth = 5; x.beginPath(); x.moveTo(14, 31); x.lineTo(25, 20); x.stroke(); x.lineWidth = 4.5; x.beginPath(); x.arc(28, 16, 6, .1 * Math.PI, 1.4 * Math.PI); x.stroke(); }
  else { x.font = '700 24px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(id === 'metro' ? 'Μ' : 'P', 22, 23.5); }
  return x.getImageData(0, 0, 44, 44);
}

/** Η πινέζα της βάσης: σκούρο τρισδιάστατο σπιτάκι (πορτοκαλί έχει ΜΟΝΟ η επιλεγμένη δουλειά). Το συνεργείο έχει γκαραζόπορτα, το σπίτι κανονική πόρτα. */
export const housePin = kind => `<span class="home-pin"><svg viewBox="0 0 76 76" aria-hidden="true"><path d="M38 68L70 52l6 5-30 15z" fill="#000" opacity=".22"/><path d="M12 54V31l13-17 13 29v25z" fill="#FFF6E6"/><path d="M38 68V43l26-13v25z" fill="#E3CDA8"/>${kind === 'home'
  ? '<path d="M20 58V43l9 4.5V62.5z" fill="#2140A8"/><circle cx="26.5" cy="54" r="1.2" fill="#FFD06B"/>'
  : '<path d="M16 54.5V38l18 9v16.5z" fill="#2140A8"/><path d="M16 42.5l18 9M16 47l18 9M16 51l18 9" stroke="#8FA6F2" stroke-width="1.5"/>'}<path d="M45 57V47l12-6v10z" fill="#BFE0F5"/><path d="M51 44v10M45 52l12-6" stroke="#FFF6E6" stroke-width="1.6"/><path d="M52 13V2l6-3 4 2v14z" fill="#434C56"/><path d="M58 13V3l4-2v14z" fill="#353D45"/><path d="M24 9L51-4 69 28 40 43z" fill="#56616C"/><path d="M24 9L51-4l2 3.5L26 13z" fill="#7C8894"/><path d="M40 43l29-15v4L40 47z" fill="#434C56"/><path d="M24 9l16 34v4L24.5 15 10 34l-1-3z" fill="#434C56"/></svg></span>`;
