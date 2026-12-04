# trig

A single-page app that maps wardriving captures (named for the survey pillar you triangulate from). Drop WiGLE CSV files (from Bruce, the WiGLE app, or any
logger that writes the WiGLE format) and it plots every network where its signal was strongest, the route
driven, and stats by security type and drive. Captures are stored in the browser (IndexedDB); nothing is
uploaded.

```sh
npm install
npm run dev        # http://localhost:5173, also on the LAN (http://<host>.local:5173)
npm test           # parser, security buckets, analysis, import
npm run build      # typecheck + production build in dist/
npm run preview    # build and serve dist/ (the service worker runs on localhost, not on LAN http)
npm run icons      # re-render public/icons/ after changing the mark (scripts/icons.ts)
```

Live at **https://matiasyocca.github.io/trig/**.

## Install & offline

trig is an installable web app. Chrome and Edge offer it in the address bar (or with the **Install** link in the
footer); on Android use *Install app* in the browser menu; on iOS, Safari's *Share → Add to Home Screen*.

- **Offline**: the app is precached by a service worker (`src/sw/sw.ts`), so it opens with no connection, and your
  captures are already on the device. Map tiles you've viewed are kept too (up to ~3,000, oldest dropped first;
  refreshed after 30 days), so areas you looked at while online still have a basemap. Elsewhere the map is blank and
  says so.
- **Updates**: a new deploy is downloaded in the background; the app offers *Reload* when it's ready.
- **Open with trig** (desktop Chrome/Edge, installed): `.csv`, `.wiglecsv` and `.gz` files can be opened with it
  from the file manager.
- **Share to trig** (Android, installed): share CSV exports from the WiGLE app or a file manager straight into it.
- **Storage**: after the first import trig asks the browser not to evict its data under storage pressure (Firefox
  shows a prompt). Data lives per origin: on GitHub Pages that's `matiasyocca.github.io`, which every Pages site of
  the account shares, so any of them could read it.

## Input

- WiGLE CSV 1.x: an optional `WigleWifi-…` pre-header, then a `MAC,SSID,AuthMode,FirstSeen,…` header.
  Columns are found by name, so older files without `Frequency` work. `.gz` files are decompressed.
- Drop files or whole folders anywhere on the page, or use the file/folder pickers. Files that aren't WiGLE
  CSVs (like Bruce's `alert.txt`) are skipped and reported; the same content added twice is stored once.
- `FirstSeen` is read as UTC (GPS time) and shown in the browser's timezone. Rows without a GPS fix are dropped.
- Captures more than 30 minutes apart start a new drive.

## Layout

```
src/core/      parsing and analysis: pure TypeScript, no DOM, unit-tested
  wigle.ts       WiGLE CSV → Capture
  security.ts    AuthMode → security bucket (Bruce/ESP32 and Android formats)
  analyze.ts     Captures → networks, drives, tracks, gaps, stats
src/storage/   CaptureStore interface + IndexedDB implementation
src/import/    reading dropped files/folders, gunzip, content hashing, validation
src/ui/        Leaflet map, sidebar, drag-and-drop
src/sw/        service worker: app shell, tile cache, share target (own tsconfig, WebWorker types)
src/pwa.ts     registration and updates, install prompt, files opened with or shared to the app
src/main.ts    wires store → parse → analyze → UI
build/         Vite plugin that builds the service worker and its precache list
public/        web app manifest and icons
```

Adding a backend later: implement `CaptureStore` (`list`/`put`/`remove`/`clear`) against the API and pass it to
`main.ts` in place of `IndexedDbStore`. `src/core` has no browser dependencies, so the server can run the same
parser and analysis.

Map tiles come from Esri, which needs no API key or Referer. They're requested with CORS so the service worker can
store them (Esri allows any origin).

## Deploy

`.github/workflows/pages.yml` tests and builds every push and pull request, and deploys `main` to GitHub Pages
(repo Settings → Pages → Source: *GitHub Actions*). The build uses relative URLs (`base: './'`), so it works under
`/trig/` or any other path.

The service worker is built by `build/service-worker.ts`: it emits `dist/sw.js` with the list of every built and
`public/` file and a version hashed from their contents, so each deploy that changes anything is picked up as an
update.

`logs/` is git-ignored: real captures contain precise locations.
