# Sofia Transit Web App

A full-stack web app for Sofia public transport using the official GTFS and GTFS-RT feeds from `gtfs.sofiatraffic.bg`.

## Architecture

```
sofia-transit-proxy/    ← Node.js backend proxy (runs on :3001)
  server.js             ← Express server, GTFS parser, API routes
  package.json

sofia-transit-app/      ← React frontend
  SofiaTransit.jsx      ← Main React component
  index.html            ← Entry point (add Leaflet CDN here)
```

## API Endpoints Used

| Endpoint | Data |
|----------|------|
| `https://gtfs.sofiatraffic.bg/api/v1/static` | GTFS ZIP (routes, stops, timetables) |
| `https://gtfs.sofiatraffic.bg/api/v1/vehicle-positions` | Live vehicle positions (GTFS-RT protobuf) |
| `https://gtfs.sofiatraffic.bg/api/v1/trip-updates` | Real-time arrival delays (GTFS-RT protobuf) |

## Features

- **🔍 Stop Search** — type any stop name, get autocomplete
- **🚏 Arrival Board** — tap any stop to see next arrivals (schedule + real-time merged)
- **🗺 Live Map** — all stops as blue dots + live vehicle positions refreshed every 15s
- **📋 Routes Browser** — browse all bus/tram/trolley/metro routes, see each stop in order
- **🟢 Live indicator** — arrivals show green "Live" badge when GTFS-RT data is available

## Setup

### 1. Backend Proxy

The Sofia Traffic GTFS server doesn't send CORS headers, so a local proxy is required.

```bash
cd sofia-transit-proxy
npm install
npm start
# Proxy runs on http://localhost:3001
```

**Dependencies:**
- `express` — HTTP server
- `cors` — CORS headers for the browser
- `node-fetch` — fetch from GTFS server
- `adm-zip` — unzip the GTFS static ZIP
- `csv-parse` — parse GTFS .txt files (CSV format)
- `gtfs-realtime-bindings` — decode GTFS-RT protobuf binary data

### 2. Frontend (React)

The frontend is a single JSX file. Add it to any React project:

```bash
# In your React project:
npm install leaflet
```

Add to `index.html`:
```html
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
```

Then import and render `SofiaTransit.jsx` in your app.

## How It Works

### GTFS Static (Timetables)
The proxy downloads `gtfs.sofiatraffic.bg/api/v1/static` once and caches it for 6 hours.
The ZIP contains standard GTFS files:
- `stops.txt` — all bus/tram/metro stops with GPS coordinates
- `routes.txt` — all lines (type: 0=tram, 1=metro, 3=bus, 11=trolley)
- `trips.txt` — service runs per route
- `stop_times.txt` — scheduled arrival/departure per stop per trip
- `shapes.txt` — route polylines for map drawing

### GTFS-RT (Live Data)
Fetched fresh on every request:
- **vehicle-positions** → decoded from protobuf → lat/lon/bearing per vehicle
- **trip-updates** → decoded from protobuf → arrival delays per stop

The `/api/stops/:id/realtime` endpoint merges both: it takes scheduled stop_times 
and adds any real-time delay from trip-updates to compute the actual ETA.

## Extending the App

### Add route shapes on the map
```js
// Fetch shapes from proxy (add /api/routes/:id/shape endpoint to server.js)
// Draw as L.polyline on the map
```

### Service alerts
```js
// Add GET /api/alerts proxy endpoint using ALERTS_URL
// Display banners in the UI
```

### Deploy to production
- Deploy `server.js` to any Node.js host (Railway, Render, Fly.io)
- Change `const API = "http://localhost:3001/api"` in SofiaTransit.jsx to your deployed URL
- Set `GTFS_STATIC_TTL` to a longer value to reduce load

## Notes

- The GTFS static ZIP can be large (several MB). The proxy parses it into memory on startup.
- GTFS-RT data is protobuf binary — the `gtfs-realtime-bindings` npm package handles decoding.
- Stop times in GTFS can have hours > 24 (e.g., `25:30:00`) for after-midnight trips.
- Vehicle positions are updated by the SUMC system every ~10–30 seconds.
