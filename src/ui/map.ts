import * as L from 'leaflet';
import { MarkerClusterGroup, type MarkerCluster } from 'leaflet.markercluster';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import type { Analysis, Network } from '../core/analyze';
import { SECURITY, TYPE_LABELS } from '../core/security';
import type { LatLng } from '../core/types';
import { dateTime, esc, signalBars, time } from './format';

export const BASEMAPS = ['Dark', 'Streets', 'Satellite'] as const;
export type Basemap = (typeof BASEMAPS)[number];

// Esri tiles need no API key and no Referer. OSM and CARTO refuse some requests (403 /
// "API key required") depending on how the page is served, so they're avoided here.
// Requested with CORS (Esri allows any origin) so the service worker can keep them for offline use: it can't
// store the opaque responses of plain <img> requests.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const STREET_ATTR = 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors, and the GIS User Community';
function tileLayer(name: Basemap): L.TileLayer {
  switch (name) {
    case 'Dark':
      return L.tileLayer(`${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19, attribution: STREET_ATTR, className: 'dark-tiles', crossOrigin: true });
    case 'Streets':
      return L.tileLayer(`${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19, attribution: STREET_ATTR, crossOrigin: true });
    case 'Satellite':
      return L.tileLayer(`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
        { maxZoom: 19, maxNativeZoom: 18, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics', crossOrigin: true });
  }
}

interface NetMarker extends L.Marker {
  net: Network;
}

// One CSS class per security bucket, so marker icons don't need inline styles.
document.head.insertAdjacentHTML('beforeend',
  `<style>${SECURITY.map((s, k) => `.ap.s${k}{--c:${s.color}}`).join('')}</style>`);

const locallyAdministered = (mac: string) => (parseInt(mac.slice(0, 2), 16) & 2) === 2;

const COPY_ICON = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>';

function popup(n: Network): string {
  const name = n.ssid ? esc(n.ssid) : '<span class="hidden-ssid">hidden network</span>';
  const span = n.last > n.first ? ` – ${time(n.last)}` : '';
  const wifi = n.type === 'WIFI';
  const sec = SECURITY[n.sec];
  // the raw AuthMode adds detail ("WPA2_WPA3_PSK"), unless it only restates the bucket ("[OPEN]")
  const auth = n.auth && n.auth.replace(/[[\]]/g, '').toUpperCase() !== sec.short.toUpperCase() ? `<span>${esc(n.auth)}</span>` : '';
  const kind = wifi ? `<b>${esc(sec.short)}</b>${auth}` : `<b>${esc(TYPE_LABELS[n.type] ?? n.type)}</b>`;
  return `<div class="pop">
    <div class="pop-sec"><span class="dot" style="--c:${sec.color}"></span>${kind}</div>
    <div class="ssid">${name}</div>
    <dl>
      <dt>${wifi ? 'BSSID' : 'Address'}</dt>
      <dd>${esc(n.mac)}<button class="copy" data-copy="${esc(n.mac)}" aria-label="Copy ${wifi ? 'BSSID' : 'address'}">${COPY_ICON}</button></dd>
      ${n.channel ? `<dt>Channel</dt><dd>${n.channel}${n.freq ? ` · ${n.freq} MHz` : ''}</dd>` : ''}
      <dt>Best signal</dt><dd>${n.rssi} dBm${signalBars(n.rssi)}</dd>
      <dt>Seen</dt><dd>${n.sightings === 1 ? 'once' : `${n.sightings}×`} · drive${n.drives.length > 1 ? 's' : ''} ${n.drives.map((d) => d + 1).join(', ')}</dd>
      <dt>When</dt><dd>${dateTime(n.first)}${span}</dd>
      <dt>Position</dt><dd>${n.lat.toFixed(5)}, ${n.lon.toFixed(5)}</dd>
    </dl>
    <p class="note">Placed where its signal was strongest.${wifi && locallyAdministered(n.mac)
      ? ' Locally administered BSSID: usually a secondary SSID on a router, a mesh node or a phone hotspot.' : ''}</p>
  </div>`;
}

function clusterIcon(c: MarkerCluster<NetMarker>): L.DivIcon {
  const ms = c.getAllChildMarkers();
  const n = ms.length;
  const counts = SECURITY.map(() => 0);
  for (const m of ms) counts[m.net.sec]++;
  let acc = 0;
  const stops = counts
    .map((v, k) => {
      if (!v) return null;
      const from = acc;
      acc += (v / n) * 360;
      return `${SECURITY[k].color} ${from}deg ${acc}deg`;
    })
    .filter(Boolean)
    .join(',');
  const s = Math.min(58, Math.round(26 + 5 * Math.log2(n)));
  return L.divIcon({
    html: `<div class="cl" style="width:${s}px;height:${s}px;background:conic-gradient(${stops})"><span>${n}</span></div>`,
    className: '',
    iconSize: [s, s],
  });
}

const ICON = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/>',
};
const icon = (paths: string, size = 16) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

/** A Leaflet control holding plain HTML; clicks and scrolls on it don't reach the map. */
function htmlControl(map: L.Map, position: L.ControlPosition, className: string, html: string): HTMLElement {
  const el = L.DomUtil.create('div', `leaflet-control ${className}`);
  el.innerHTML = html;
  L.DomEvent.disableClickPropagation(el);
  L.DomEvent.disableScrollPropagation(el);
  const Ctl = L.Control.extend({ onAdd: () => el });
  new Ctl({ position }).addTo(map);
  return el;
}

export class MapView {
  readonly map: L.Map;
  onSelect: (n: Network | null) => void = () => {};
  onBasemap: (b: Basemap) => void = () => {};
  onFit: () => void = () => {};
  /** Pixels at the bottom covered by other UI (the phone's bottom sheet), kept clear when fitting and opening popups. */
  bottomInset: () => number = () => 0;

  private cluster: MarkerClusterGroup<NetMarker>;
  private markers: NetMarker[] = [];
  private route = L.layerGroup();
  private routeParts: { drive: number; layer: L.Layer }[] = [];
  private trackBounds = new Map<string, L.LatLngBounds>();
  private base?: L.TileLayer;
  private notice: HTMLElement;
  private basemaps: HTMLElement;

  constructor(el: HTMLElement) {
    this.map = L.map(el, { zoomControl: false, maxZoom: 19, preferCanvas: true, worldCopyJump: true }).setView([20, 0], 2);
    this.basemaps = htmlControl(this.map, 'topright', 'basemaps',
      `<button class="layers-btn" aria-label="Basemap" aria-expanded="false">${icon(ICON.layers, 18)}</button>
       <div class="seg" role="group" aria-label="Basemap">${BASEMAPS.map((b) => `<button data-k="${b}" aria-pressed="false">${b}</button>`).join('')}</div>`);
    this.basemaps.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const k = t.closest<HTMLElement>('[data-k]')?.dataset.k as Basemap | undefined;
      const open = !k && !!t.closest('.layers-btn') && !this.basemaps.classList.contains('open');
      this.basemaps.classList.toggle('open', open);
      this.basemaps.querySelector('.layers-btn')!.setAttribute('aria-expanded', String(open));
      if (k) this.onBasemap(k);
    });
    const nav = htmlControl(this.map, 'bottomright', 'nav',
      `<button class="zoom" data-do="in" aria-label="Zoom in">${icon(ICON.plus)}</button>
       <button class="zoom" data-do="out" aria-label="Zoom out">${icon(ICON.minus)}</button>
       <button data-do="fit" aria-label="Fit all captures">${icon(ICON.fit)}</button>`);
    nav.addEventListener('click', (e) => {
      const what = (e.target as HTMLElement).closest<HTMLElement>('[data-do]')?.dataset.do;
      if (what === 'in') this.map.zoomIn();
      else if (what === 'out') this.map.zoomOut();
      else if (what === 'fit') this.onFit();
    });
    L.control.scale({ position: 'bottomleft', imperial: false }).addTo(this.map);
    this.notice = L.DomUtil.create('div', 'tile-notice', this.map.getContainer());
    this.route.addTo(this.map);
    this.cluster = new MarkerClusterGroup<NetMarker>({
      maxClusterRadius: 42,
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: true,
      chunkedLoading: true,
      spiderLegPolylineOptions: { weight: 1, color: '#8b95a0', opacity: 0.5 },
      iconCreateFunction: clusterIcon,
    });
    // markercluster 2 ships typings for Leaflet 2; at runtime it supports the Leaflet 1.9 used here
    this.map.addLayer(this.cluster as unknown as L.Layer);
    // Back online: fetch the tiles that failed while offline.
    window.addEventListener('online', () => {
      this.notice.style.display = 'none';
      this.base?.redraw();
    });
  }

  setBasemap(name: Basemap): void {
    this.basemaps.querySelectorAll<HTMLElement>('[data-k]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === name)));
    if (this.base) this.map.removeLayer(this.base);
    const layer = tileLayer(name);
    let ok = 0, failed = 0;
    this.notice.style.display = 'none';
    // Offline, cached tiles load next to missing ones: keep the notice until the connection is back.
    layer.on('tileload', () => { ok++; if (navigator.onLine) this.notice.style.display = 'none'; });
    layer.on('tileerror', () => {
      if (!navigator.onLine) {
        this.notice.textContent = "Offline: only map areas you've viewed before are shown.";
        this.notice.style.display = 'block';
      } else if (++failed >= 4 && !ok) {
        this.notice.textContent = `${name} map tiles aren't loading (blocked or offline). Try another basemap.`;
        this.notice.style.display = 'block';
      }
    });
    this.base = layer.addTo(this.map);
    layer.bringToBack();
  }

  /** Rebuilds markers and route for a new analysis. Call `show` afterwards to put them on the map. */
  setData(a: Analysis): void {
    this.cluster.clearLayers();
    this.route.clearLayers();
    this.markers = a.networks.map((n) => {
      const m = L.marker([n.lat, n.lon], {
        icon: L.divIcon({ className: `ap s${n.sec}`, iconSize: [12, 12] }),
        keyboard: false,
        title: n.ssid || n.mac,
      }) as NetMarker;
      m.net = n;
      m.bindPopup(() => {
        const p = m.getPopup()!;
        p.options.autoPanPaddingTopLeft = L.point(16, 76);
        const inset = this.bottomInset();
        p.options.autoPanPaddingBottomRight = L.point(16, 16 + inset + (inset ? 56 : 0)); // + the fit button above the sheet
        return popup(n);
      }, { maxWidth: 340 });
      m.on('popupopen', () => { m.getElement()?.classList.add('sel'); this.onSelect(n); });
      m.on('popupclose', () => { m.getElement()?.classList.remove('sel'); this.onSelect(null); });
      return m;
    });

    this.routeParts = [];
    this.trackBounds.clear();
    for (const t of a.tracks) {
      const g = L.layerGroup();
      const tip = `Drive ${t.drive + 1} · ${time(t.start)}–${time(t.end)} · ${t.sightings} sightings`;
      if (t.points.length > 1) {
        L.polyline(t.points, { color: '#0b0e11', weight: 6, opacity: 0.55, interactive: false }).addTo(g);
        L.polyline(t.points, { color: '#e8ecef', weight: 2.5, opacity: 0.7, lineJoin: 'round' }).bindTooltip(tip, { sticky: true }).addTo(g);
      }
      for (const p of t.points) {
        L.circleMarker(p, { radius: 2.5, color: '#0b0e11', weight: 1, fillColor: '#e8ecef', fillOpacity: 0.9 }).bindTooltip(tip).addTo(g);
      }
      this.routeParts.push({ drive: t.drive, layer: g });
      this.trackBounds.set(t.captureId, L.latLngBounds(t.points));
    }
    for (const gap of a.gaps) {
      const line = L.polyline(gap.points, { color: '#e8ecef', weight: 1.5, opacity: 0.45, dashArray: '3 6' })
        .bindTooltip('Not recording (between captures)', { sticky: true });
      this.routeParts.push({ drive: gap.drive, layer: line });
    }
  }

  show(visible: readonly Network[], drives: ReadonlySet<number>, showRoute: boolean): void {
    this.cluster.clearLayers();
    this.cluster.addLayers(visible.map((n) => this.markers[n.index]));
    this.route.clearLayers();
    if (showRoute) for (const p of this.routeParts) if (drives.has(p.drive)) this.route.addLayer(p.layer);
  }

  fit(bounds: [LatLng, LatLng] | null): void {
    if (bounds) this.map.fitBounds(bounds, { paddingTopLeft: [30, 30], paddingBottomRight: [30, 30 + this.bottomInset()], maxZoom: 17 });
  }

  fitCapture(id: string): void {
    const b = this.trackBounds.get(id);
    if (b?.isValid()) this.map.fitBounds(b, { paddingTopLeft: [40, 40], paddingBottomRight: [40, 40 + this.bottomInset()], maxZoom: 18 });
  }

  focus(n: Network): void {
    const m = this.markers[n.index];
    if (m) this.cluster.zoomToShowLayer(m, () => m.openPopup());
  }

  resize(): void {
    this.map.invalidateSize();
  }
}
