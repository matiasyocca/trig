import { NotWigleError, parseWigleCsv } from '../core/wigle';
import type { Capture } from '../core/types';
import type { CaptureStore, StoredFile } from '../storage/types';

const ACCEPTED = /\.(csv|txt|log|gz|wiglecsv)$/i;
const MAX_BYTES = 256 * 1024 * 1024;

export interface ImportReport {
  added: Capture[];
  duplicates: string[];
  rejected: { name: string; reason: string }[];
}

/**
 * Files from a drop, walking into dropped folders. Must be called synchronously from the drop
 * handler: DataTransfer items stop being readable once the handler returns.
 */
export function filesFromDrop(dt: DataTransfer): Promise<File[]> {
  const entries = [...dt.items].filter((i) => i.kind === 'file').map((i) => i.webkitGetAsEntry?.() ?? null);
  if (!entries.length || entries.some((e) => !e)) return Promise.resolve([...dt.files]);
  const out: File[] = [];
  return Promise.all(entries.map((e) => walk(e!, out))).then(() => out);
}

async function walk(entry: FileSystemEntry, out: File[]): Promise<void> {
  if (entry.isFile) {
    out.push(await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej)));
  } else if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      await Promise.all(batch.map((e) => walk(e, out)));
    }
  }
}

async function readText(file: File): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (head[0] === 0x1f && head[1] === 0x8b) {
    return new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }
  return file.text();
}

async function contentId(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // crypto.subtle only exists in secure contexts (https, localhost); fall back to FNV-1a 64-bit
  let h = 0xcbf29ce484222325n;
  for (const b of bytes) h = BigInt.asUintN(64, (h ^ BigInt(b)) * 0x100000001b3n);
  return 'fnv-' + h.toString(16).padStart(16, '0');
}

/** Reads, validates and stores files. Files that aren't WiGLE CSVs or have no GPS fix are rejected. */
export async function importFiles(files: File[], store: CaptureStore, known: ReadonlySet<string>): Promise<ImportReport> {
  const report: ImportReport = { added: [], duplicates: [], rejected: [] };
  const seen = new Set(known);
  for (const file of files) {
    if (file.name.startsWith('.')) continue; // .DS_Store, macOS "._" resource forks on FAT cards
    if (!ACCEPTED.test(file.name)) { report.rejected.push({ name: file.name, reason: 'not a CSV file' }); continue; }
    if (file.size > MAX_BYTES) { report.rejected.push({ name: file.name, reason: 'larger than 256 MB' }); continue; }
    try {
      const text = await readText(file);
      const id = await contentId(text);
      if (seen.has(id)) { report.duplicates.push(file.name); continue; }
      const name = file.name.replace(/\.gz$/i, '');
      const capture = parseWigleCsv(text, id, name);
      if (!capture.sightings.length) {
        report.rejected.push({ name: file.name, reason: 'no rows with a GPS fix' });
        continue;
      }
      const stored: StoredFile = { id, name, size: file.size, lastModified: file.lastModified, addedAt: Date.now(), text };
      await store.put(stored);
      seen.add(id);
      report.added.push(capture);
    } catch (err) {
      const reason = err instanceof NotWigleError ? 'not a WiGLE CSV' : `couldn't read it (${(err as Error).message})`;
      report.rejected.push({ name: file.name, reason });
    }
  }
  return report;
}
