import type { Capture, CaptureMeta, Sighting } from './types';

/** Thrown when a file is not a WiGLE CSV at all (as opposed to one with bad rows). */
export class NotWigleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotWigleError';
  }
}

const MIN_TIME = Date.UTC(2000, 0, 1) / 1000; // earlier means the logger had no clock/GPS time
const HEADER_SEARCH_LINES = 10;

export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
      } else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

/** "2026-12-03 00:18:35" → epoch seconds. WiGLE CSV times are read as UTC (GPS time). */
export function parseWigleTime(s: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(s.trim());
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000;
}

function parsePreHeader(line: string): CaptureMeta {
  const [format, ...pairs] = splitCsvLine(line);
  const kv: Record<string, string> = {};
  for (const p of pairs) {
    const eq = p.indexOf('=');
    if (eq > 0) kv[p.slice(0, eq).trim()] = p.slice(eq + 1).trim();
  }
  return { format: format.trim(), brand: kv.brand, app: kv.appRelease, device: kv.device, model: kv.model };
}

const num = (s: string | undefined) => (s === undefined || s.trim() === '' ? NaN : Number(s));

export function parseWigleCsv(text: string, id: string, name: string): Capture {
  const lines = text.split(/\r?\n/);
  let meta: CaptureMeta = { format: 'WiGLE CSV' };
  let headerAt = -1;
  for (let i = 0; i < Math.min(lines.length, HEADER_SEARCH_LINES); i++) {
    const l = lines[i].replace(/^﻿/, '');
    if (/^WigleWifi/i.test(l)) meta = parsePreHeader(l);
    else if (/^"?MAC"?,/i.test(l)) { headerAt = i; break; }
  }
  if (headerAt < 0) throw new NotWigleError('no WiGLE CSV header row');

  const cols = splitCsvLine(lines[headerAt].replace(/^﻿/, '')).map((c) => c.trim().toLowerCase());
  const at = (n: string) => cols.indexOf(n);
  const iLat = at('currentlatitude'), iLon = at('currentlongitude'), iTime = at('firstseen');
  if (iLat < 0 || iLon < 0 || iTime < 0) throw new NotWigleError('missing latitude, longitude or FirstSeen column');
  const iSsid = at('ssid'), iAuth = at('authmode'), iCh = at('channel'), iFreq = at('frequency'), iRssi = at('rssi');
  const iAlt = at('altitudemeters'), iAcc = at('accuracymeters'), iType = at('type');

  const sightings: Sighting[] = [];
  let skipped = 0;
  for (let i = headerAt + 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const v = splitCsvLine(lines[i]);
    const get = (j: number) => (j < 0 ? '' : (v[j] ?? ''));
    const mac = v[0].trim().toUpperCase();
    const lat = num(v[iLat]), lon = num(v[iLon]), time = parseWigleTime(get(iTime));
    const hasFix = Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0)
      && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
    if (!mac || !hasFix || !(time >= MIN_TIME)) { skipped++; continue; }
    sightings.push({
      mac,
      ssid: get(iSsid),
      auth: get(iAuth).trim(),
      type: (get(iType).trim() || 'WIFI').toUpperCase(),
      time,
      channel: num(get(iCh)) || 0,
      freq: num(get(iFreq)) || 0,
      rssi: Number.isFinite(num(get(iRssi))) ? num(get(iRssi)) : -100,
      lat,
      lon,
      alt: num(get(iAlt)),
      accuracy: num(get(iAcc)),
    });
  }
  sightings.sort((a, b) => a.time - b.time);
  return {
    id,
    name,
    meta,
    sightings,
    skipped,
    start: sightings[0]?.time ?? NaN,
    end: sightings.at(-1)?.time ?? NaN,
  };
}
