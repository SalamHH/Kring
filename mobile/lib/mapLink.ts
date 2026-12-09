/**
 * The full-screen map (M2 step 12, D16): what a small map passes to `app/map.tsx`. Route params
 * are strings, so the place and the incident travel as numbers in text and are parsed back
 * defensively; anything missing or out of range is left out.
 */
import type { LatLon } from '@/lib/geo';

export interface MapScene {
  place?: { center: LatLon; radiusM: number };
  incident?: { point: LatLon; uncertaintyM: number };
  /** Dashed place outline, as on Hendelse. */
  dashed?: boolean;
  /** The place's name, shown at the top. */
  label?: string;
}

export type MapParams = Partial<Record<'lat' | 'lon' | 'r' | 'ilat' | 'ilon' | 'iu' | 'dashed' | 'label', string>>;

export interface MapLink {
  pathname: '/map';
  params: MapParams;
}

export function mapLink(scene: MapScene): MapLink {
  const params: MapParams = {};
  if (scene.place) {
    params.lat = String(scene.place.center.lat);
    params.lon = String(scene.place.center.lon);
    params.r = String(scene.place.radiusM);
  }
  if (scene.incident) {
    params.ilat = String(scene.incident.point.lat);
    params.ilon = String(scene.incident.point.lon);
    params.iu = String(scene.incident.uncertaintyM);
  }
  if (scene.dashed) params.dashed = '1';
  if (scene.label) params.label = scene.label;
  return { pathname: '/map', params };
}

function num(v: unknown, min: number, max: number): number | null {
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function point(lat: unknown, lon: unknown): LatLon | null {
  const la = num(lat, -85, 85);
  const lo = num(lon, -180, 180);
  return la === null || lo === null ? null : { lat: la, lon: lo };
}

/** The scene from the route's params. */
export function parseMapParams(params: Record<string, unknown>): MapScene {
  const scene: MapScene = {};
  const center = point(params.lat, params.lon);
  const radiusM = num(params.r, 1, 50_000);
  if (center && radiusM !== null) scene.place = { center, radiusM };
  const at = point(params.ilat, params.ilon);
  const uncertaintyM = num(params.iu, 1, 50_000);
  if (at && uncertaintyM !== null) scene.incident = { point: at, uncertaintyM };
  if (params.dashed === '1') scene.dashed = true;
  if (typeof params.label === 'string' && params.label.trim()) scene.label = params.label.trim().slice(0, 60);
  return scene;
}
