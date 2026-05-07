/**
 * Sofia Transit Proxy Server
 * Proxies requests to gtfs.sofiatraffic.bg and handles:
 *   - CORS (browser can't call the GTFS endpoints directly)
 *   - GTFS Static ZIP parsing → JSON (routes, stops, stop_times, trips, calendar)
 *   - GTFS-RT protobuf decoding → JSON (trip-updates, vehicle-positions, alerts)
 *
 * Usage:
 *   npm install express cors node-fetch adm-zip gtfs-realtime-bindings csv-parse
 *   node server.js
 *
 * Then point your React app at http://localhost:3001
 */

const express = require("express");
const cors = require("cors");
const fetch = require("node-fetch");
const AdmZip = require("adm-zip");
const { parse } = require("csv-parse/sync");
const GtfsRealtimeBindings = require("gtfs-realtime-bindings");

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// ─── GTFS base URLs ───────────────────────────────────────────────────────────
const GTFS_BASE = "https://gtfs.sofiatraffic.bg/api/v1";
const STATIC_URL = `${GTFS_BASE}/static`;          // ZIP download
const TRIP_UPDATES_URL = `${GTFS_BASE}/trip-updates`;      // GTFS-RT protobuf
const VEHICLE_POS_URL = `${GTFS_BASE}/vehicle-positions`;  // GTFS-RT protobuf
const ALERTS_URL = `${GTFS_BASE}/alerts`;                  // GTFS-RT protobuf (may exist)

// ─── In-memory GTFS static cache ─────────────────────────────────────────────
let staticCache = null;
let staticFetchedAt = null;
const STATIC_TTL_MS = 6 * 60 * 60 * 1000; // re-download every 6 hours

async function fetchAndParseStaticGTFS() {
  if (staticCache && staticFetchedAt && Date.now() - staticFetchedAt < STATIC_TTL_MS) {
    return staticCache;
  }

  console.log("[GTFS Static] Downloading ZIP from", STATIC_URL);
  const resp = await fetch(STATIC_URL);
  if (!resp.ok) throw new Error(`Failed to fetch static GTFS: ${resp.status}`);

  const buffer = await resp.buffer();
  const zip = new AdmZip(buffer);

  function readCSV(filename) {
    const entry = zip.getEntry(filename);
    if (!entry) return [];
    const text = entry.getData().toString("utf8");
    return parse(text, { columns: true, skip_empty_lines: true, bom: true });
  }

  const data = {
    agency:       readCSV("agency.txt"),
    routes:       readCSV("routes.txt"),
    trips:        readCSV("trips.txt"),
    stops:        readCSV("stops.txt"),
    stop_times:   readCSV("stop_times.txt"),
    calendar:     readCSV("calendar.txt"),
    calendar_dates: readCSV("calendar_dates.txt"),
    shapes:       readCSV("shapes.txt"),
  };

  // Build lookup maps for fast access
  data.stopsById = Object.fromEntries(data.stops.map(s => [s.stop_id, s]));
  data.routesById = Object.fromEntries(data.routes.map(r => [r.route_id, r]));
  data.tripsById = Object.fromEntries(data.trips.map(t => [t.trip_id, t]));

  // Group stop_times by stop_id for fast stop lookup
  data.stopTimesByStop = {};
  for (const st of data.stop_times) {
    if (!data.stopTimesByStop[st.stop_id]) data.stopTimesByStop[st.stop_id] = [];
    data.stopTimesByStop[st.stop_id].push(st);
  }

  // Group stop_times by trip_id
  data.stopTimesByTrip = {};
  for (const st of data.stop_times) {
    if (!data.stopTimesByTrip[st.trip_id]) data.stopTimesByTrip[st.trip_id] = [];
    data.stopTimesByTrip[st.trip_id].push(st);
  }

  staticCache = data;
  staticFetchedAt = Date.now();
  console.log(`[GTFS Static] Parsed: ${data.routes.length} routes, ${data.stops.length} stops, ${data.trips.length} trips`);
  return data;
}

// ─── GTFS-RT helper ──────────────────────────────────────────────────────────
async function fetchGtfsRt(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`GTFS-RT fetch failed: ${resp.status} ${url}`);
  const buffer = await resp.buffer();
  const feed = GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(
    new Uint8Array(buffer)
  );
  return GtfsRealtimeBindings.transit_realtime.FeedMessage.toObject(feed, {
    longs: String,
    enums: String,
    defaults: true,
  });
}

// ─── Routes ───────────────────────────────────────────────────────────────────

/** GET /api/stops?q=text  — search stops by name */
app.get("/api/stops", async (req, res) => {
  try {
    const gtfs = await fetchAndParseStaticGTFS();
    const q = (req.query.q || "").toLowerCase();
    let stops = gtfs.stops;
    if (q) stops = stops.filter(s => s.stop_name.toLowerCase().includes(q));
    res.json(stops.slice(0, 100));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** GET /api/stops/:stopId — single stop info */
app.get("/api/stops/:stopId", async (req, res) => {
  try {
    const gtfs = await fetchAndParseStaticGTFS();
    const stop = gtfs.stopsById[req.params.stopId];
    if (!stop) return res.status(404).json({ error: "Stop not found" });
    res.json(stop);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** GET /api/stops/:stopId/arrivals — scheduled arrivals at a stop for today */
app.get("/api/stops/:stopId/arrivals", async (req, res) => {
  try {
    const gtfs = await fetchAndParseStaticGTFS();
    const stopId = req.params.stopId;
    const stopTimes = gtfs.stopTimesByStop[stopId] || [];

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10).replace(/-/g, "");
    const nowSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();

    // Get upcoming arrivals (next 2 hours)
    const upcoming = stopTimes
      .filter(st => {
        // arrival_time can be > 24:00:00 for overnight trips
        const parts = st.arrival_time.split(":").map(Number);
        const secs = parts[0] * 3600 + parts[1] * 60 + parts[2];
        return secs >= nowSeconds && secs <= nowSeconds + 7200;
      })
      .map(st => {
        const trip = gtfs.tripsById[st.trip_id] || {};
        const route = gtfs.routesById[trip.route_id] || {};
        return {
          arrival_time: st.arrival_time,
          departure_time: st.departure_time,
          stop_sequence: st.stop_sequence,
          trip_id: st.trip_id,
          route_id: trip.route_id,
          route_short_name: route.route_short_name || "",
          route_long_name: route.route_long_name || "",
          route_type: route.route_type,
          trip_headsign: trip.trip_headsign || "",
        };
      })
      .sort((a, b) => a.arrival_time.localeCompare(b.arrival_time))
      .slice(0, 20);

    res.json(upcoming);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** GET /api/routes — all routes */
app.get("/api/routes", async (req, res) => {
  try {
    const gtfs = await fetchAndParseStaticGTFS();
    res.json(gtfs.routes);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** GET /api/routes/:routeId/stops — ordered stops for a route (first trip shape) */
app.get("/api/routes/:routeId/stops", async (req, res) => {
  try {
    const gtfs = await fetchAndParseStaticGTFS();
    const routeId = req.params.routeId;
    const trip = gtfs.trips.find(t => t.route_id === routeId);
    if (!trip) return res.status(404).json({ error: "No trips for route" });
    const stopTimes = (gtfs.stopTimesByTrip[trip.trip_id] || [])
      .sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
    const stops = stopTimes.map(st => ({
      ...st,
      ...(gtfs.stopsById[st.stop_id] || {}),
    }));
    res.json(stops);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** GET /api/vehicles — live vehicle positions */
app.get("/api/vehicles", async (req, res) => {
  try {
    const feed = await fetchGtfsRt(VEHICLE_POS_URL);
    const vehicles = (feed.entity || [])
      .filter(e => e.vehicle && e.vehicle.position)
      .map(e => ({
        id: e.id,
        vehicle_id: e.vehicle.vehicle?.id,
        trip_id: e.vehicle.trip?.tripId,
        route_id: e.vehicle.trip?.routeId,
        latitude: e.vehicle.position.latitude,
        longitude: e.vehicle.position.longitude,
        bearing: e.vehicle.position.bearing,
        speed: e.vehicle.position.speed,
        timestamp: e.vehicle.timestamp,
        current_stop_sequence: e.vehicle.currentStopSequence,
        current_status: e.vehicle.currentStatus,
      }));
    res.json(vehicles);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** GET /api/trip-updates — real-time arrival predictions */
app.get("/api/trip-updates", async (req, res) => {
  try {
    const feed = await fetchGtfsRt(TRIP_UPDATES_URL);
    const updates = (feed.entity || [])
      .filter(e => e.tripUpdate)
      .map(e => ({
        id: e.id,
        trip_id: e.tripUpdate.trip?.tripId,
        route_id: e.tripUpdate.trip?.routeId,
        stop_time_updates: (e.tripUpdate.stopTimeUpdate || []).map(u => ({
          stop_id: u.stopId,
          stop_sequence: u.stopSequence,
          arrival_delay: u.arrival?.delay,
          arrival_time: u.arrival?.time,
          departure_delay: u.departure?.delay,
          departure_time: u.departure?.time,
        })),
      }));
    res.json(updates);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/**
 * GET /api/stops/:stopId/realtime — merges static schedule + GTFS-RT trip updates
 * Returns next arrivals with real-time delay applied
 */
app.get("/api/stops/:stopId/realtime", async (req, res) => {
  try {
    const [gtfs, tripUpdatesFeed] = await Promise.all([
      fetchAndParseStaticGTFS(),
      fetchGtfsRt(TRIP_UPDATES_URL).catch(() => ({ entity: [] })),
    ]);

    const stopId = req.params.stopId;

    // Build RT delay map: { trip_id: { stop_id: delay_seconds } }
    const rtDelays = {};
    for (const e of tripUpdatesFeed.entity || []) {
      if (!e.tripUpdate) continue;
      const tid = e.tripUpdate.trip?.tripId;
      if (!tid) continue;
      rtDelays[tid] = {};
      for (const u of e.tripUpdate.stopTimeUpdate || []) {
        rtDelays[tid][u.stopId] = u.arrival?.delay || u.departure?.delay || 0;
      }
    }

    const stopTimes = gtfs.stopTimesByStop[stopId] || [];
    const now = new Date();
    const nowSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();

    const upcoming = stopTimes
      .map(st => {
        const parts = st.arrival_time.split(":").map(Number);
        const scheduledSecs = parts[0] * 3600 + parts[1] * 60 + parts[2];
        const delay = (rtDelays[st.trip_id] || {})[stopId] || 0;
        const realtimeSecs = scheduledSecs + delay;
        const trip = gtfs.tripsById[st.trip_id] || {};
        const route = gtfs.routesById[trip.route_id] || {};
        return {
          arrival_time: st.arrival_time,
          realtime_arrival_secs: realtimeSecs,
          delay_seconds: delay,
          minutes_until: Math.round((realtimeSecs - nowSeconds) / 60),
          trip_id: st.trip_id,
          route_id: trip.route_id,
          route_short_name: route.route_short_name || "",
          route_type: route.route_type,
          trip_headsign: trip.trip_headsign || "",
          is_realtime: !!(rtDelays[st.trip_id] && rtDelays[st.trip_id][stopId] !== undefined),
        };
      })
      .filter(a => a.minutes_until >= 0 && a.minutes_until <= 120)
      .sort((a, b) => a.realtime_arrival_secs - b.realtime_arrival_secs)
      .slice(0, 15);

    res.json(upcoming);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** GET /api/cache/status — shows when static data was last fetched */
app.get("/api/cache/status", (req, res) => {
  res.json({
    cached: !!staticCache,
    fetched_at: staticFetchedAt ? new Date(staticFetchedAt).toISOString() : null,
    routes: staticCache?.routes?.length ?? 0,
    stops: staticCache?.stops?.length ?? 0,
    trips: staticCache?.trips?.length ?? 0,
  });
});

/** POST /api/cache/refresh — force re-download of static GTFS */
app.post("/api/cache/refresh", async (req, res) => {
  staticCache = null;
  try {
    await fetchAndParseStaticGTFS();
    res.json({ ok: true, message: "Static GTFS refreshed" });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Boot ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚌 Sofia Transit Proxy running on http://localhost:${PORT}`);
  console.log(`   Endpoints:`);
  console.log(`     GET  /api/stops?q=<name>`);
  console.log(`     GET  /api/stops/:stopId/arrivals`);
  console.log(`     GET  /api/stops/:stopId/realtime`);
  console.log(`     GET  /api/routes`);
  console.log(`     GET  /api/routes/:routeId/stops`);
  console.log(`     GET  /api/vehicles`);
  console.log(`     GET  /api/trip-updates`);
  console.log(`     GET  /api/cache/status`);
  console.log(`     POST /api/cache/refresh\n`);

  // Warm the cache on startup
  fetchAndParseStaticGTFS().catch(e =>
    console.warn("[GTFS Static] Warm-up failed (will retry on first request):", e.message)
  );
});
