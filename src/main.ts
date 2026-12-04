import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import { analyze, type Analysis } from './core/analyze';
import type { Capture } from './core/types';
import { parseWigleCsv } from './core/wigle';
import { importFiles, type ImportReport } from './import/files';
import { applyUpdate, install, persistStorage, receiveFiles, setupPwa } from './pwa';
import { IndexedDbStore } from './storage/indexeddb';
import type { CaptureStore, StoredFile } from './storage/types';
import { setupFileInput, toast } from './ui/drop';
import { esc, plural } from './ui/format';
import { BASEMAPS, MapView, type Basemap } from './ui/map';
import { Sidebar, type CaptureInfo } from './ui/sidebar';
// Last, so it overrides leaflet.css (imported by ./ui/map)
import './style.css';

setupPwa();

const store: CaptureStore = new IndexedDbStore();
const mapView = new MapView(document.getElementById('map')!);
let captures: CaptureInfo[] = [];
let analysis: Analysis = analyze([]);

const phone = window.matchMedia('(max-width: 760px)');

const sidebar = new Sidebar({
  filtersChanged: applyFilters,
  pick: (n) => {
    if (phone.matches) sidebar.setSheet(false); // uncover the map before jumping to the network
    mapView.focus(n);
  },
  removeCapture,
  focusCapture: (id) => {
    if (phone.matches) sidebar.setSheet(false);
    mapView.fitCapture(id);
  },
});
mapView.onSelect = (n) => sidebar.setActive(n ? n.index : null, true);
mapView.onBasemap = setBasemap;
mapView.onFit = () => mapView.fit(analysis.bounds);
// The phone's bottom sheet covers 46% of the screen, 88% when expanded (see --sheet in style.css).
mapView.bottomInset = () =>
  phone.matches && !document.body.classList.contains('empty')
    ? Math.round(window.innerHeight * (document.body.classList.contains('sheet-open') ? 0.88 : 0.46))
    : 0;

// Prefixed: on GitHub Pages, localStorage is shared with the account's other sites.
const BASEMAP_KEY = 'trig:basemap';
function setBasemap(name: Basemap) {
  mapView.setBasemap(name);
  localStorage.setItem(BASEMAP_KEY, name);
}
const savedBase = localStorage.getItem(BASEMAP_KEY) as Basemap | null;
setBasemap(savedBase && BASEMAPS.includes(savedBase) ? savedBase : 'Dark');

// Parse results cached per file id (content hash): stored files are parsed once per page load.
const parsed = new Map<string, Capture | Error>();
function toInfo(f: StoredFile): CaptureInfo {
  let result = parsed.get(f.id);
  if (!result) {
    try {
      result = parseWigleCsv(f.text, f.id, f.name);
    } catch (err) {
      result = err as Error;
    }
    parsed.set(f.id, result);
  }
  return result instanceof Error
    ? { id: f.id, name: f.name, size: f.size, error: `can't parse: ${result.message}` }
    : { id: f.id, name: f.name, size: f.size, capture: result };
}

async function reload(fit: boolean) {
  captures = (await store.list()).map(toInfo);
  analysis = analyze(captures.flatMap((c) => (c.capture ? [c.capture] : [])));
  document.body.classList.toggle('empty', captures.length === 0);
  mapView.resize();
  mapView.setData(analysis);
  sidebar.render(analysis, captures);
  applyFilters();
  if (fit) mapView.fit(analysis.bounds);
}

function applyFilters() {
  const visible = sidebar.filter(analysis.networks);
  mapView.show(visible, sidebar.visibleDrives(), sidebar.filters.route);
  sidebar.renderList(visible);
}

function summary(r: ImportReport): string {
  const parts: string[] = [];
  if (r.added.length) {
    const sightings = r.added.reduce((s, c) => s + c.sightings.length, 0);
    parts.push(`<b>Added ${plural(r.added.length, 'capture')}</b> · ${plural(sightings, 'sighting')}`);
  }
  if (r.duplicates.length) parts.push(`${plural(r.duplicates.length, 'file')} already added`);
  if (r.rejected.length) {
    const shown = r.rejected.slice(0, 3).map((x) => `<code>${esc(x.name)}</code>: ${esc(x.reason)}`);
    if (r.rejected.length > 3) shown.push(`and ${r.rejected.length - 3} more`);
    parts.push(`Skipped ${shown.join(', ')}`);
  }
  return parts.join('<br>') || 'No capture files found.';
}

async function addFiles(files: File[]) {
  if (!files.length) return;
  toast(`Reading ${plural(files.length, 'file')}…`, 0);
  try {
    const report = await importFiles(files, store, new Set(captures.map((c) => c.id)));
    for (const c of report.added) parsed.set(c.id, c);
    if (report.added.length) {
      persistStorage();
      await reload(true);
    }
    toast(summary(report));
  } catch (err) {
    toast(`Couldn't add files: ${esc((err as Error).message)}`);
  }
}

async function removeCapture(id: string) {
  await store.remove(id);
  parsed.delete(id);
  await reload(false);
}

async function clearAll() {
  if (!confirm(`Remove all ${captures.length} captures from this browser? The original files aren't touched.`)) return;
  await store.clear();
  parsed.clear();
  await reload(false);
}

const input = setupFileInput(addFiles);
document.addEventListener('click', (e) => {
  const action = (e.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action;
  if (action === 'add-files') input.pickFiles();
  else if (action === 'add-folder') input.pickFolder();
  else if (action === 'clear') clearAll();
  else if (action === 'install') install();
  else if (action === 'update') applyUpdate();
  const copy = (e.target as HTMLElement).closest<HTMLElement>('[data-copy]');
  if (copy) {
    copyText(copy.dataset.copy!).then(() => 'ok', () => 'fail').then((cls) => {
      copy.classList.add(cls);
      setTimeout(() => copy.classList.remove(cls), 1200);
    });
  }
});

/**
 * navigator.clipboard only exists on https/localhost, and can still be refused (permissions, focus);
 * over plain http on the LAN, or when it's refused, fall back to execCommand.
 */
async function copyText(text: string): Promise<void> {
  if (window.isSecureContext && navigator.clipboard) {
    try {
      return await navigator.clipboard.writeText(text);
    } catch { /* fall through */ }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  if (!ok) throw new Error('copy failed');
}

reload(true).then(
  () => receiveFiles(addFiles),
  (err) => toast(`Couldn't open browser storage: ${esc((err as Error).message)}`, 0),
);
