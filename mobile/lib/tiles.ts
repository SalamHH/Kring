/**
 * The map's look and where its tiles come from (spec §8.1). To change the provider or the style,
 * change this file only.
 *
 * `MAP` picks the one the app draws. Since M2 step 12 (#55, D16, decided 2026-12-09) it is
 * `openfreemap`: vector tiles from OpenFreeMap (OpenStreetMap data, OpenMapTiles schema) drawn with
 * Kring's own style below, built from the §7.1 tokens. The Kartverket maps stay as the fallback if
 * OpenFreeMap goes away; switching is this one constant:
 * - `kartverket-grey`: Kartverket's raster WMTS, greyscale layer (the M1 map, D11).
 * - `kartverket-topo`: the same service, colour layer.
 *
 * Tiles are streamed only: never bulk-download, offline-pack, prefetch or re-host them. MapLibre's
 * normal on-device cache is fine.
 */
import type { StyleSpecification } from '@maplibre/maplibre-react-native';

import type { StringKey } from '@/lib/strings';
import { color } from '@/theme/tokens';

export type MapId = 'kartverket-grey' | 'kartverket-topo' | 'openfreemap';

export interface MapProvider {
  id: MapId;
  style: StyleSpecification;
  /** The highest zoom the camera may reach. */
  maxZoom: number;
  /** The short credit drawn on the map, and the a11y label of that link. */
  attribution: StringKey;
  attributionLabel: StringKey;
  /** Where the credit links to. */
  attributionUrl: string;
}

// --- Kartverket (A, and today's map) ---------------------------------------------------------

/** Note `{y}/{x}`: Kartverket's WMTS REST order, not the usual `{x}/{y}`. */
export function kartverketTileUrl(layer: 'topograatone' | 'topo'): string {
  return `https://cache.kartverket.no/v1/wmts/1.0.0/${layer}/default/webmercator/{z}/{y}/{x}.png`;
}

/** The highest zoom the service serves; zoom 19 returns 400. */
export const KARTVERKET_MAX_ZOOM = 18;

export const KARTVERKET_URL = 'https://www.kartverket.no';

function kartverketStyle(layer: 'topograatone' | 'topo'): StyleSpecification {
  return {
    version: 8,
    sources: {
      kartverket: {
        type: 'raster',
        tiles: [kartverketTileUrl(layer)],
        tileSize: 256,
        minzoom: 0,
        maxzoom: KARTVERKET_MAX_ZOOM,
        attribution: '© Kartverket',
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': color.calmTint } },
      { id: 'kartverket', type: 'raster', source: 'kartverket' },
    ],
  };
}

// --- OpenFreeMap (B) ---------------------------------------------------------------------------

/** OpenFreeMap's TileJSON for the whole planet; it names the current weekly build. */
export const OPENFREEMAP_TILEJSON = 'https://tiles.openfreemap.org/planet';
export const OPENFREEMAP_GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

/**
 * Map colours, beside the §7.1 tokens. Land is the page background, so the map reads as part of
 * the page; water and green are soft and cool, so the teal place circle and the brown incident
 * ring stay the strongest colours on screen. No colour here is close to `accent` or `severe`.
 */
export const mapColor = {
  land: '#EFF0EB',
  residential: '#ECEDE7',
  green: '#DCE8D2',
  wood: '#D1E1C6',
  water: '#C6DAE5',
  waterLabel: '#4F6F80',
  building: '#E2E4DE',
  buildingLine: '#D4D8D1',
  roadCasing: '#D0D5CD',
  road: color.surface,
  majorRoad: '#FFFFFF',
  majorCasing: '#BCC3BA',
  motorway: '#F5E8C4',
  motorwayCasing: '#D8C38E',
  rail: '#AEB6AD',
  path: '#BEC5BC',
  label: color.muted,
  roadLabel: color.ink2,
  halo: 'rgba(255, 255, 255, 0.9)',
} as const;

const REGULAR = ['Noto Sans Regular'];
const ITALIC = ['Noto Sans Italic'];
const BOLD = ['Noto Sans Bold'];

const isLine = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false];
const isArea = ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false];
const notTunnel = ['!=', ['get', 'brunnel'], 'tunnel'];

/** Line width by zoom: `w` at zoom 13, where a 1 km place is drawn, and wider closer in. */
function width(w: number) {
  return ['interpolate', ['exponential', 1.5], ['zoom'], 10, w * 0.4, 13, w, 15, w * 2.2, 18, w * 6];
}

function roads(id: string, classes: string[], fill: string, casing: string, w: number, minzoom = 10) {
  const filter = ['all', isLine, notTunnel, ['match', ['get', 'class'], classes, true, false]];
  return [
    {
      id: `${id}-casing`,
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom,
      filter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': casing, 'line-width': width(w + 1) },
    },
    {
      id: id,
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom,
      filter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': fill, 'line-width': width(w) },
    },
  ];
}

const labelPaint = { 'text-color': mapColor.label, 'text-halo-color': mapColor.halo, 'text-halo-width': 1.5 };

export const kringStyle = {
  version: 8,
  name: 'Kring',
  glyphs: OPENFREEMAP_GLYPHS,
  sources: {
    openmaptiles: { type: 'vector', url: OPENFREEMAP_TILEJSON },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': mapColor.land } },
    {
      id: 'residential',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      filter: ['all', isArea, ['match', ['get', 'class'], ['residential', 'suburb', 'neighbourhood'], true, false]],
      paint: { 'fill-color': mapColor.residential },
    },
    {
      id: 'wood',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['all', isArea, ['==', ['get', 'class'], 'wood']],
      paint: { 'fill-color': mapColor.wood },
    },
    {
      id: 'grass',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['all', isArea, ['match', ['get', 'class'], ['grass', 'farmland'], true, false]],
      paint: { 'fill-color': mapColor.green },
    },
    {
      id: 'landuse-green',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      filter: ['all', isArea, ['match', ['get', 'class'], ['cemetery', 'pitch', 'playground', 'stadium'], true, false]],
      paint: { 'fill-color': mapColor.green },
    },
    {
      id: 'park',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'park',
      filter: isArea,
      paint: { 'fill-color': mapColor.green },
    },
    {
      id: 'water',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'water',
      filter: ['all', isArea, notTunnel],
      paint: { 'fill-color': mapColor.water },
    },
    {
      id: 'waterway',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'waterway',
      filter: ['all', isLine, notTunnel],
      paint: { 'line-color': mapColor.water, 'line-width': width(0.8) },
    },
    {
      id: 'building',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 13,
      paint: { 'fill-color': mapColor.building, 'fill-outline-color': mapColor.buildingLine },
    },
    {
      id: 'path',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 14,
      filter: ['all', isLine, notTunnel, ['==', ['get', 'class'], 'path']],
      paint: { 'line-color': mapColor.path, 'line-width': 1, 'line-dasharray': [2, 2] },
    },
    ...roads('minor', ['minor', 'service', 'track'], mapColor.road, mapColor.roadCasing, 1.2, 12),
    ...roads('major', ['primary', 'secondary', 'tertiary'], mapColor.majorRoad, mapColor.majorCasing, 2.2),
    ...roads('motorway', ['motorway', 'trunk'], mapColor.motorway, mapColor.motorwayCasing, 2.6, 6),
    {
      id: 'rail',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['all', isLine, notTunnel, ['match', ['get', 'class'], ['rail', 'transit'], true, false]],
      paint: { 'line-color': mapColor.rail, 'line-width': 1.2 },
    },
    {
      id: 'water-name',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'water_name',
      layout: { 'text-field': ['get', 'name'], 'text-font': ITALIC, 'text-size': 12 },
      paint: { ...labelPaint, 'text-color': mapColor.waterLabel },
    },
    {
      id: 'road-name',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'transportation_name',
      minzoom: 12,
      filter: [
        'any',
        ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary', 'trunk'], true, false],
        ['all', ['>=', ['zoom'], 14], ['==', ['get', 'class'], 'minor']],
      ],
      layout: {
        'symbol-placement': 'line',
        'text-field': ['get', 'name'],
        'text-font': REGULAR,
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 17, 13],
      },
      paint: { ...labelPaint, 'text-color': mapColor.roadLabel },
    },
    {
      id: 'place-name',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      filter: ['match', ['get', 'class'], ['suburb', 'quarter', 'neighbourhood', 'village', 'hamlet'], true, false],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': REGULAR,
        'text-size': ['match', ['get', 'class'], ['suburb', 'village'], 13, 11.5],
        'text-max-width': 8,
      },
      paint: labelPaint,
    },
    {
      id: 'town-name',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      filter: ['match', ['get', 'class'], ['city', 'town'], true, false],
      layout: { 'text-field': ['get', 'name'], 'text-font': BOLD, 'text-size': 14 },
      paint: { ...labelPaint, 'text-color': color.ink2 },
    },
  ],
} as StyleSpecification;

// --- The providers -----------------------------------------------------------------------------

export const providers: Record<MapId, MapProvider> = {
  'kartverket-grey': {
    id: 'kartverket-grey',
    style: kartverketStyle('topograatone'),
    maxZoom: KARTVERKET_MAX_ZOOM,
    attribution: 'map.attribution',
    attributionLabel: 'map.attributionLabel',
    attributionUrl: KARTVERKET_URL,
  },
  'kartverket-topo': {
    id: 'kartverket-topo',
    style: kartverketStyle('topo'),
    maxZoom: KARTVERKET_MAX_ZOOM,
    attribution: 'map.attribution',
    attributionLabel: 'map.attributionLabel',
    attributionUrl: KARTVERKET_URL,
  },
  openfreemap: {
    id: 'openfreemap',
    style: kringStyle,
    maxZoom: 18,
    attribution: 'map.attributionOsm',
    attributionLabel: 'map.attributionOsmLabel',
    attributionUrl: OSM_COPYRIGHT_URL,
  },
};

/** The map the app draws. */
export const MAP: MapId = 'openfreemap';

export const map: MapProvider = providers[MAP];
