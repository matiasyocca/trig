import { describe, expect, it } from 'vitest';
import { analyze, haversine } from './analyze';
import type { Capture, Sighting } from './types';

const T0 = Date.UTC(2026, 0, 1, 12) / 1000;

function sighting(mac: string, t: number, lat: number, lon: number, rssi: number, auth = '[WPA2_PSK]', ssid = mac): Sighting {
  return { mac, ssid, auth, type: 'WIFI', time: T0 + t, channel: 1, freq: 2412, rssi, lat, lon, alt: 0, accuracy: 1 };
}

function capture(id: string, sightings: Sighting[]): Capture {
  const s = [...sightings].sort((a, b) => a.time - b.time);
  return { id, name: `${id}.csv`, meta: { format: 'test' }, sightings: s, skipped: 0, start: s[0].time, end: s.at(-1)!.time };
}

describe('analyze', () => {
  const a = capture('a', [
    sighting('N1', 0, 0, 0, -80),
    sighting('N2', 10, 0, 0.001, -60, '[OPEN]'),
    sighting('N1', 20, 0, 0.002, -55), // stronger: N1 should be placed here
  ]);
  const b = capture('b', [sighting('N3', 120, 0, 0.004, -70)]); // 100 s after a: same drive
  const c = capture('c', [sighting('N1', 7200, 1, 1, -90)]); // two hours later: new drive

  const r = analyze([c, a, b]);

  it('dedupes networks and places each at its strongest sighting', () => {
    expect(r.networks.map((n) => n.mac)).toEqual(['N1', 'N2', 'N3']);
    const n1 = r.networks[0];
    expect([n1.lat, n1.lon, n1.rssi, n1.sightings]).toEqual([0, 0.002, -55, 3]);
    expect(n1.drives).toEqual([0, 1]);
    expect(n1.captures.sort()).toEqual(['a', 'c']);
  });

  it('groups captures into drives by time gap', () => {
    expect(r.drives.map((d) => d.captureIds)).toEqual([['a', 'b'], ['c']]);
    expect(r.drives[0].networks).toBe(3);
    expect(r.sightings).toBe(5);
    expect(r.captures).toBe(3);
  });

  it('bridges captures of the same drive and counts the bridge in the distance', () => {
    expect(r.gaps).toEqual([{ drive: 0, points: [[0, 0.002], [0, 0.004]] }]);
    const expected = haversine([0, 0], [0, 0.004]);
    expect(r.drives[0].distance).toBeCloseTo(expected, 3);
    expect(r.drives[1].distance).toBe(0);
  });

  it('counts security buckets and types', () => {
    expect(r.secCounts[0]).toBe(1); // N2 open
    expect(r.secCounts[3]).toBe(2); // N1, N3 WPA2
    expect(r.typeCounts).toEqual({ WIFI: 3 });
    expect(r.bounds).toEqual([[0, 0], [1, 1]]);
  });

  it('handles no captures', () => {
    const empty = analyze([]);
    expect(empty.networks).toEqual([]);
    expect(empty.bounds).toBeNull();
  });
});

describe('haversine', () => {
  it('is about 111 km per degree of latitude', () => {
    expect(haversine([0, 0], [1, 0])).toBeCloseTo(111195, -1);
  });
});
