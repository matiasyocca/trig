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
```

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
src/main.ts    wires store → parse → analyze → UI
```

Adding a backend later: implement `CaptureStore` (`list`/`put`/`remove`/`clear`) against the API and pass it to
`main.ts` in place of `IndexedDbStore`. `src/core` has no browser dependencies, so the server can run the same
parser and analysis.

Map tiles come from Esri, which needs no API key or Referer.

`logs/` is git-ignored: real captures contain precise locations.
