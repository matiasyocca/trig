import { securityOf, SECURITY } from './security';
import type { Capture, LatLng, Sighting } from './types';

export interface Network {
  /** Position in `Analysis.networks`. */
  index: number;
  mac: string;
  ssid: string;
  type: string;
  sec: number;
  auth: string;
  channel: number;
  freq: number;
  /** Strongest RSSI seen; the network is placed where that sighting happened. */
  rssi: number;
  lat: number;
  lon: number;
  first: number;
  last: number;
  sightings: number;
  drives: number[];
  captures: string[];
}

export interface Drive {
  index: number;
  start: number;
  end: number;
  captureIds: string[];
  networks: number;
  sightings: number;
  /** Metres, including straight-line bridges between captures. */
  distance: number;
}

export interface Track {
  drive: number;
  captureId: string;
  start: number;
  end: number;
  sightings: number;
  points: LatLng[];
}

/** Straight segment between consecutive captures of a drive, where the logger wasn't recording. */
export interface Gap {
  drive: number;
  points: [LatLng, LatLng];
}

export interface Analysis {
  networks: Network[];
  drives: Drive[];
  tracks: Track[];
  gaps: Gap[];
  sightings: number;
  captures: number;
  start: number;
  end: number;
  distance: number;
  /** Network count per SECURITY index. */
  secCounts: number[];
  /** Network count per type ("WIFI", "BLE", …). */
  typeCounts: Record<string, number>;
  bounds: [LatLng, LatLng] | null;
}

export interface AnalyzeOptions {
  /** Captures further apart than this start a new drive. */
  driveGapSeconds?: number;
}

export function haversine(a: LatLng, b: LatLng): number {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

interface Acc {
  best: Sighting;
  ssid: string;
  first: number;
  last: number;
  n: number;
  drives: Set<number>;
  captures: Set<string>;
}

export function analyze(captures: readonly Capture[], { driveGapSeconds = 30 * 60 }: AnalyzeOptions = {}): Analysis {
  const scans = captures.filter((c) => c.sightings.length > 0).sort((a, b) => a.start - b.start || a.name.localeCompare(b.name));

  const groups: { start: number; end: number; caps: Capture[] }[] = [];
  for (const c of scans) {
    const g = groups.at(-1);
    if (!g || c.start - g.end > driveGapSeconds) groups.push({ start: c.start, end: c.end, caps: [c] });
    else { g.caps.push(c); g.end = Math.max(g.end, c.end); }
  }

  const accs = new Map<string, Acc>();
  const tracks: Track[] = [];
  const gaps: Gap[] = [];
  const drives: Drive[] = [];
  let sightings = 0;
  let minLat = Infinity, minLon = Infinity, maxLat = -Infinity, maxLon = -Infinity;

  groups.forEach((g, di) => {
    const keys = new Set<string>();
    let distance = 0, driveSightings = 0;
    let prev: Track | undefined;
    for (const c of g.caps) {
      const points: LatLng[] = [];
      for (const s of c.sightings) {
        driveSightings++;
        const key = s.type + ' ' + s.mac;
        keys.add(key);
        const last = points.at(-1);
        if (!last || last[0] !== s.lat || last[1] !== s.lon) points.push([s.lat, s.lon]);
        minLat = Math.min(minLat, s.lat); maxLat = Math.max(maxLat, s.lat);
        minLon = Math.min(minLon, s.lon); maxLon = Math.max(maxLon, s.lon);
        let a = accs.get(key);
        if (!a) {
          a = { best: s, ssid: s.ssid, first: s.time, last: s.time, n: 0, drives: new Set(), captures: new Set() };
          accs.set(key, a);
        }
        a.n++;
        a.drives.add(di);
        a.captures.add(c.id);
        if (!a.ssid && s.ssid) a.ssid = s.ssid;
        a.first = Math.min(a.first, s.time);
        a.last = Math.max(a.last, s.time);
        if (s.rssi > a.best.rssi) a.best = s;
      }
      for (let i = 1; i < points.length; i++) distance += haversine(points[i - 1], points[i]);
      if (prev) {
        const bridge: [LatLng, LatLng] = [prev.points.at(-1)!, points[0]];
        distance += haversine(...bridge);
        gaps.push({ drive: di, points: bridge });
      }
      prev = { drive: di, captureId: c.id, start: c.start, end: c.end, sightings: c.sightings.length, points };
      tracks.push(prev);
    }
    sightings += driveSightings;
    drives.push({ index: di, start: g.start, end: g.end, captureIds: g.caps.map((c) => c.id), networks: keys.size,
      sightings: driveSightings, distance });
  });

  const secCounts = SECURITY.map(() => 0);
  const typeCounts: Record<string, number> = {};
  const networks = [...accs.values()]
    .sort((a, b) => a.first - b.first)
    .map((a, index): Network => {
      const b = a.best;
      const sec = securityOf(b.auth, b.type);
      secCounts[sec]++;
      typeCounts[b.type] = (typeCounts[b.type] ?? 0) + 1;
      return {
        index, mac: b.mac, ssid: b.ssid || a.ssid, type: b.type, sec, auth: b.auth.replace(/^\[|\]$/g, ''),
        channel: b.channel, freq: b.freq, rssi: b.rssi, lat: b.lat, lon: b.lon, first: a.first, last: a.last,
        sightings: a.n, drives: [...a.drives], captures: [...a.captures],
      };
    });

  return {
    networks,
    drives,
    tracks,
    gaps,
    sightings,
    captures: scans.length,
    start: groups[0]?.start ?? NaN,
    end: groups.at(-1)?.end ?? NaN,
    distance: drives.reduce((s, d) => s + d.distance, 0),
    secCounts,
    typeCounts,
    bounds: networks.length ? [[minLat, minLon], [maxLat, maxLon]] : null,
  };
}
