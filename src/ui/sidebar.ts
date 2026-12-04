import type { Analysis, Network } from '../core/analyze';
import { SECURITY, TYPE_LABELS } from '../core/security';
import type { Capture } from '../core/types';
import { bytes, dateTime, day, dayYear, duration, esc, km, nf, plural, sameDay, signalBars, timeRange } from './format';

const LIST_LIMIT = 400;

export type SortKey = 'rssi' | 'name' | 'time' | 'seen';

/** A stored file and what parsing it gave: a capture, or the reason it couldn't be parsed. */
export interface CaptureInfo {
  id: string;
  name: string;
  size: number;
  capture?: Capture;
  error?: string;
}

/** Filters are kept as exclusions, so new categories from newly added files show up by default. */
export interface Filters {
  hiddenSec: Set<number>;
  hiddenTypes: Set<string>;
  hiddenDrives: Set<number>;
  q: string;
  route: boolean;
  sort: SortKey;
}

export interface SidebarHandlers {
  filtersChanged(): void;
  pick(n: Network): void;
  removeCapture(id: string): void;
  focusCapture(id: string): void;
}

const SORTERS: Record<SortKey, (a: Network, b: Network) => number> = {
  rssi: (a, b) => b.rssi - a.rssi,
  name: (a, b) => Number(!a.ssid) - Number(!b.ssid) || a.ssid.localeCompare(b.ssid, undefined, { sensitivity: 'base' }) || a.mac.localeCompare(b.mac),
  time: (a, b) => a.first - b.first,
  seen: (a, b) => b.sightings - a.sightings || b.rssi - a.rssi,
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class Sidebar {
  readonly filters: Filters = { hiddenSec: new Set(), hiddenTypes: new Set(), hiddenDrives: new Set(), q: '', route: true, sort: 'rssi' };
  private analysis?: Analysis;
  private activeIndex: number | null = null;
  private el = {
    when: $('when'), total: $('total'), totalLabel: $('total-label'), figures: $('figures'), split: $('split'),
    secs: $('secs'), secAll: $('sec-all'), typesSection: $('types-section'), types: $('types'), typesAll: $('types-all'),
    drives: $('drives'), drivesAll: $('drives-all'), route: $('route'),
    q: $<HTMLInputElement>('q'), sort: $<HTMLSelectElement>('sort'), count: $('count'), list: $('list'),
    capLabel: $('captures-label'), captures: $('captures'), storage: $('storage'), manage: $('manage'), manageToggle: $('manage-toggle'),
    handle: $('sheet-handle'), filtersBtn: $('filters-btn'),
  };

  constructor(private h: SidebarHandlers) {
    const { el, filters } = this;

    this.bindToggles(el.secs, el.secAll, filters.hiddenSec, Number, () => SECURITY.map((_, k) => k), () => this.syncSplit());
    this.bindToggles(el.types, el.typesAll, filters.hiddenTypes, String, () => Object.keys(this.analysis?.typeCounts ?? {}));
    this.bindToggles(el.drives, el.drivesAll, filters.hiddenDrives, Number, () => this.analysis?.drives.map((d) => d.index) ?? []);

    el.route.onclick = () => {
      filters.route = !filters.route;
      el.route.setAttribute('aria-checked', String(filters.route));
      h.filtersChanged();
    };
    let debounce: number | undefined;
    el.q.addEventListener('input', () => {
      clearTimeout(debounce);
      debounce = window.setTimeout(() => { filters.q = el.q.value.trim().toLowerCase(); h.filtersChanged(); }, 120);
    });
    document.addEventListener('keydown', (e) => {
      if (document.body.classList.contains('empty')) return;
      if (e.key === '/' && document.activeElement !== el.q && !(document.activeElement instanceof HTMLInputElement)) {
        e.preventDefault();
        el.q.focus();
      }
      if (e.key === 'Escape' && document.activeElement === el.q) {
        el.q.value = ''; filters.q = ''; el.q.blur(); h.filtersChanged();
      }
    });
    el.sort.onchange = () => { filters.sort = el.sort.value as SortKey; this.renderList(this.lastVisible); };

    el.list.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('.row');
      const n = row && this.analysis?.networks[Number(row.dataset.i)];
      if (n) h.pick(n);
    });
    el.captures.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const remove = t.closest<HTMLElement>('[data-remove]');
      if (remove) return h.removeCapture(remove.dataset.remove!);
      const focus = t.closest<HTMLElement>('[data-focus]');
      if (focus) h.focusCapture(focus.dataset.focus!);
    });

    el.manageToggle.onclick = () => {
      const open = el.manage.hidden;
      el.manage.hidden = !open;
      el.manageToggle.setAttribute('aria-expanded', String(open));
      el.manageToggle.textContent = open ? 'Done' : 'Manage';
      if (open) this.setSheet(true);
    };

    // Phone only (the controls are hidden on wider screens): the sheet handle and the filters button.
    el.handle.onclick = () => this.setSheet(!document.body.classList.contains('sheet-open'));
    el.filtersBtn.onclick = () => {
      const open = !document.body.classList.contains('filters-open');
      document.body.classList.toggle('filters-open', open);
      el.filtersBtn.setAttribute('aria-expanded', String(open));
      if (open) this.setSheet(true);
    };
  }

  /** Phone: expands or collapses the bottom sheet. Collapsing also closes the filters. */
  setSheet(open: boolean): void {
    document.body.classList.toggle('sheet-open', open);
    this.el.handle.setAttribute('aria-expanded', String(open));
    this.el.handle.setAttribute('aria-label', open ? 'Collapse list' : 'Expand list');
    if (!open) {
      document.body.classList.remove('filters-open');
      this.el.filtersBtn.setAttribute('aria-expanded', 'false');
    }
  }

  /** Re-renders everything that depends on the set of captures. Drive filters reset: drive numbers change. */
  render(a: Analysis, captures: CaptureInfo[]): void {
    this.analysis = a;
    this.filters.hiddenDrives.clear();
    const { el } = this;

    const kinds = Object.keys(a.typeCounts).length;
    el.total.textContent = nf.format(a.networks.length);
    el.totalLabel.textContent = kinds > 1 ? (a.networks.length === 1 ? 'transmitter' : 'transmitters')
      : (a.networks.length === 1 ? 'network' : 'networks');
    if (a.drives.length) {
      el.when.textContent = sameDay(a.start, a.end) ? dayYear(a.start) : `${day(a.start)} – ${dayYear(a.end)}`;
      el.figures.innerHTML = [
        [nf.format(a.sightings), a.sightings === 1 ? 'sighting' : 'sightings'],
        [nf.format(a.drives.length), a.drives.length === 1 ? 'drive' : 'drives'],
        [km(a.distance), 'km'],
      ].map(([v, l]) => `<span><b>${v}</b> ${l}</span>`).join('');
    } else {
      el.when.textContent = '';
      el.figures.textContent = 'None of the stored files could be read.';
    }

    this.renderCaptures(captures);

    const shown = SECURITY.map((s, k) => ({ s, k, n: a.secCounts[k] })).filter((x) => x.n);
    el.split.innerHTML = shown.map(({ s, k, n }) => `<i data-k="${k}" style="flex-grow:${n};--c:${s.color}"></i>`).join('');
    el.secs.innerHTML = shown.map(({ s, k, n }) => this.option(k, esc(s.short), nf.format(n), s.color, '', '', s.label)).join('');
    this.syncChecks(el.secs, el.secAll, this.filters.hiddenSec, Number);
    this.syncSplit();

    const types = Object.entries(a.typeCounts).sort((x, y) => y[1] - x[1]);
    el.typesSection.hidden = types.length < 2;
    el.types.innerHTML = types.map(([t, n]) => this.option(t, esc(TYPE_LABELS[t] ?? t), nf.format(n), 'var(--text)')).join('');
    this.syncChecks(el.types, el.typesAll, this.filters.hiddenTypes, String);

    el.drives.innerHTML = a.drives.map((d) => this.option(d.index,
      `Drive ${d.index + 1} <span class="muted">· ${day(d.start)}</span>`,
      d.distance < 50 ? 'stationary' : `${km(d.distance)} km`, 'var(--text)',
      `<span class="meta">${timeRange(d.start, d.end)} · ${plural(d.networks, 'network')} · ${duration(d.end - d.start)}</span>`,
      'drive')).join('');
    this.syncChecks(el.drives, el.drivesAll, this.filters.hiddenDrives, Number);
  }

  private renderCaptures(captures: CaptureInfo[]): void {
    const total = captures.reduce((s, c) => s + c.size, 0);
    this.el.capLabel.textContent = `Captures · ${captures.length}`;
    this.el.storage.textContent = this.el.storage.title = `${plural(captures.length, 'capture')} · ${bytes(total)}, in this browser`;
    const sorted = [...captures].sort((a, b) => (a.capture?.start ?? Infinity) - (b.capture?.start ?? Infinity) || a.name.localeCompare(b.name));
    this.el.captures.innerHTML = sorted.map((c) => {
      const cap = c.capture;
      const source = cap?.meta.brand ? ` · ${esc([cap.meta.brand, cap.meta.app].filter(Boolean).join(' '))}` : '';
      const meta = cap ? `${plural(cap.sightings.length, 'sighting')} · ${dateTime(cap.start)}${source}` : esc(c.error ?? 'unreadable');
      return `<div class="cap${cap ? '' : ' broken'}">
        <button class="cap-main" ${cap ? `data-focus="${esc(c.id)}" title="Zoom to this capture"` : ''}>
          <span class="cap-name">${esc(c.name)}</span><span class="cap-meta">${meta}</span></button>
        <button class="cap-x" data-remove="${esc(c.id)}" title="Remove from this browser" aria-label="Remove ${esc(c.name)}">×</button>
      </div>`;
    }).join('');
  }

  visibleDrives(): Set<number> {
    return new Set((this.analysis?.drives ?? []).map((d) => d.index).filter((i) => !this.filters.hiddenDrives.has(i)));
  }

  filter(networks: readonly Network[]): Network[] {
    const f = this.filters;
    const q = f.q, qMac = q.replace(/[:\-\s]/g, '');
    return networks.filter((n) =>
      !f.hiddenSec.has(n.sec) && !f.hiddenTypes.has(n.type) && n.drives.some((d) => !f.hiddenDrives.has(d))
      && (!q || n.ssid.toLowerCase().includes(q) || (qMac.length > 1 && n.mac.replace(/:/g, '').toLowerCase().includes(qMac))));
  }

  private lastVisible: readonly Network[] = [];
  renderList(visible: readonly Network[]): void {
    this.lastVisible = visible;
    const total = this.analysis?.networks.length ?? 0;
    this.el.count.textContent = visible.length === total ? 'Networks' : `${nf.format(visible.length)} of ${nf.format(total)}`;
    if (!visible.length) {
      this.el.list.innerHTML = '<div class="empty-list">No networks match these filters.</div>';
      return;
    }
    const rows = [...visible].sort(SORTERS[this.filters.sort]);
    this.el.list.innerHTML = rows.slice(0, LIST_LIMIT).map((n) => `<button class="row" data-i="${n.index}">
        <span class="dot" style="--c:${SECURITY[n.sec].color}"></span>
        <span><span class="ssid">${n.ssid ? esc(n.ssid) : '<span class="hidden-ssid">hidden</span>'}</span><span class="mac">${esc(n.mac)}${n.channel ? ` · ch ${n.channel}` : ''}</span></span>
        <span class="rssi">${n.rssi} dBm${signalBars(n.rssi)}</span></button>`).join('')
      + (rows.length > LIST_LIMIT ? `<div class="more">+${nf.format(rows.length - LIST_LIMIT)} more. Search or filter to narrow down.</div>` : '');
    this.setActive(this.activeIndex);
  }

  setActive(index: number | null, scroll = false): void {
    this.activeIndex = index;
    this.el.list.querySelectorAll('.row.active').forEach((r) => r.classList.remove('active'));
    if (index === null) return;
    const row = this.el.list.querySelector(`.row[data-i="${index}"]`);
    if (row) {
      row.classList.add('active');
      if (scroll) row.scrollIntoView({ block: 'nearest' });
    }
  }

  private option(k: string | number, name: string, num: string, color: string, extra = '', cls = '', title = ''): string {
    return `<button class="opt ${cls}" role="checkbox" aria-checked="true" data-k="${esc(k)}" style="--c:${color}"${
      title ? ` title="${esc(title)}"` : ''}><span class="box"></span><span class="name">${name}</span><span class="num">${num}</span>${extra}</button>`;
  }

  /** Click toggles; alt/⌘-click shows only that one. "Show all" appears while anything is hidden. */
  private bindToggles<K>(el: HTMLElement, allLink: HTMLElement, hidden: Set<K>, parse: (s: string) => K, all: () => K[], after = () => {}): void {
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.opt');
      if (!b) return;
      const k = parse(b.dataset.k!);
      if (e.altKey || e.metaKey) {
        hidden.clear();
        for (const x of all()) if (x !== k) hidden.add(x);
      } else if (hidden.has(k)) hidden.delete(k);
      else hidden.add(k);
      this.syncChecks(el, allLink, hidden, parse);
      after();
      this.h.filtersChanged();
    });
    allLink.addEventListener('click', () => {
      hidden.clear();
      this.syncChecks(el, allLink, hidden, parse);
      after();
      this.h.filtersChanged();
    });
  }

  private syncChecks<K>(el: HTMLElement, allLink: HTMLElement, hidden: Set<K>, parse: (s: string) => K): void {
    let any = false;
    el.querySelectorAll<HTMLElement>('.opt').forEach((b) => {
      const off = hidden.has(parse(b.dataset.k!));
      any ||= off;
      b.setAttribute('aria-checked', String(!off));
    });
    allLink.hidden = !any;
  }

  private syncSplit(): void {
    this.el.split.querySelectorAll<HTMLElement>('i').forEach((i) => i.classList.toggle('off', this.filters.hiddenSec.has(Number(i.dataset.k))));
  }
}
