import { describe, expect, it } from 'vitest';
import type { CaptureStore, StoredFile } from '../storage/types';
import { importFiles } from './files';

class MemoryStore implements CaptureStore {
  files = new Map<string, StoredFile>();
  async list() { return [...this.files.values()]; }
  async put(f: StoredFile) { this.files.set(f.id, f); }
  async remove(id: string) { this.files.delete(id); }
  async clear() { this.files.clear(); }
}

const CSV = [
  'WigleWifi-1.6,appRelease=v1.17,brand=Bruce',
  'MAC,SSID,AuthMode,FirstSeen,Channel,Frequency,RSSI,CurrentLatitude,CurrentLongitude,AltitudeMeters,AccuracyMeters,RCOIs,MfgrId,Type',
  'AA:BB:CC:00:00:01,Net,[WPA2_PSK],2026-12-03 00:18:35,1,2412,-50,-27.5,-64.2,180,5,,,WIFI',
].join('\n');
const gzip = async (s: string) =>
  new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
const NO_FIX = CSV.replace('-27.5,-64.2', '0.000000,0.000000');

describe('importFiles', () => {
  it('stores WiGLE CSVs, gunzips .gz, and dedupes by content', async () => {
    const store = new MemoryStore();
    const r = await importFiles([
      new File([CSV], 'a.csv'),
      new File([await gzip(CSV)], 'a-copy.csv.gz'), // same content once decompressed
      new File([CSV + '\n'], 'b.csv'),
    ], store, new Set());
    expect(r.added.map((c) => c.name)).toEqual(['a.csv', 'b.csv']);
    expect(r.duplicates).toEqual(['a-copy.csv.gz']);
    expect(store.files.size).toBe(2);
    expect([...store.files.values()][0].id).toMatch(/^[0-9a-f]{64}$/);

    const again = await importFiles([new File([await gzip(CSV + '\n')], 'b.csv.gz')], store, new Set(store.files.keys()));
    expect(again.added).toEqual([]);
    expect(again.duplicates).toEqual(['b.csv.gz']);
  });

  it('rejects other files with a reason and ignores dotfiles', async () => {
    const store = new MemoryStore();
    const r = await importFiles([
      new File(['# Alert MAC addresses\n'], 'alert.txt'),
      new File([NO_FIX], 'nofix.csv'),
      new File(['x'], 'photo.jpg'),
      new File([CSV], '._a.csv'),
    ], store, new Set());
    expect(r.added).toEqual([]);
    expect(r.rejected).toEqual([
      { name: 'alert.txt', reason: 'not a WiGLE CSV' },
      { name: 'nofix.csv', reason: 'no rows with a GPS fix' },
      { name: 'photo.jpg', reason: 'not a CSV file' },
    ]);
    expect(store.files.size).toBe(0);
  });
});
