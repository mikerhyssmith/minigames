// Pin Drop's maps: what is sea, land and border, and the way between a place and a map pixel. Each map is a
// plain grid (latitude and longitude evenly spaced, squashed for its middle), so both ways are a division.
import { MAP_DATA } from './map-data';

export type MapId = keyof typeof MAP_DATA;
export const MAP_IDS = Object.keys(MAP_DATA) as MapId[];

export interface MapInfo {
  title: string;
  box: readonly [west: number, east: number, south: number, north: number];
  w: number; // px
  h: number;
  runs: string;
}
export const mapInfo = (id: MapId): MapInfo => MAP_DATA[id];

export interface XY { x: number; y: number }

// Map px, fractional: 0, 0 is the top left corner.
export function project(id: MapId, lat: number, lon: number): XY {
  const { box: [w0, e0, s0, n0], w, h } = mapInfo(id);
  return { x: ((lon - w0) / (e0 - w0)) * w, y: ((n0 - lat) / (n0 - s0)) * h };
}
export function unproject(id: MapId, { x, y }: XY): { lat: number; lon: number } {
  const { box: [w0, e0, s0, n0], w, h } = mapInfo(id);
  return { lat: n0 - (y / h) * (n0 - s0), lon: w0 + (x / w) * (e0 - w0) };
}

const RAD = Math.PI / 180;
export function kmBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const s = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}

// How big a map px is, up and down.
export function kmPerPx(id: MapId): number {
  const { box: [, , s0, n0], h } = mapInfo(id);
  return ((n0 - s0) * 111.2) / h;
}

export type Ground = 's' | 'l' | 'b';
export interface GroundRun { kind: Ground; x: number; y: number; len: number }

// The runs, cut at the ends of rows, for drawing.
export function groundRuns(id: MapId): GroundRun[] {
  const { w, runs } = mapInfo(id);
  const out: GroundRun[] = [];
  let at = 0;
  for (const m of runs.matchAll(/([slb])(\d*)/g)) {
    let left = m[2] ? Number(m[2]) : 1;
    while (left > 0) {
      const x = at % w;
      const len = Math.min(left, w - x);
      out.push({ kind: m[1] as Ground, x, y: Math.floor(at / w), len });
      at += len;
      left -= len;
    }
  }
  return out;
}
