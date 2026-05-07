/**
 * Sofia Transit — Full React App
 *
 * Requires the Node.js proxy (server.js) running at http://localhost:3001
 *
 * Features:
 *   • Stop search with autocomplete
 *   • Arrival board per stop (real-time + scheduled)
 *   • Live vehicle map (Leaflet.js)
 *   • Route browser with stop list
 *
 * Stack: React hooks + Leaflet (loaded via CDN in index.html) + CSS vars
 *
 * To embed in your own app:
 *   1. npm install react react-dom leaflet
 *   2. Add Leaflet CSS to index.html:
 *      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
 *      <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
 */

import { useState, useEffect, useRef, useCallback } from "react";

// ─── Config ───────────────────────────────────────────────────────────────────
const API = "http://localhost:3001/api";
const SOFIA_CENTER = [42.6977, 23.3219];
const VEHICLE_REFRESH_MS = 15000;

// ─── Helpers ──────────────────────────────────────────────────────────────────
const routeTypeLabel = (t) => {
  const types = { 0: "Tram", 1: "Metro", 2: "Rail", 3: "Bus", 11: "Trolley", 800: "Trolley" };
  return types[Number(t)] || "Transit";
};
const routeTypeColor = (t) => {
  const c = { 0: "#e63b3b", 1: "#2563eb", 2: "#7c3aed", 3: "#16a34a", 11: "#d97706", 800: "#d97706" };
  return c[Number(t)] || "#64748b";
};
const fmt = (secs) => {
  if (secs === undefined || secs === null) return "";
  if (secs <= 0) return "Now";
  if (secs < 60) return `${secs}s`;
  return `${Math.round(secs / 60)} min`;
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function Badge({ type, name }) {
  const color = routeTypeColor(type);
  return (
    <span style={{
      display: "inline-block",
      background: color,
      color: "#fff",
      borderRadius: 4,
      padding: "1px 7px",
      fontSize: 11,
      fontWeight: 700,
      letterSpacing: 0.5,
      marginRight: 4,
    }}>
      {routeTypeLabel(type)} {name}
    </span>
  );
}

function ArrivalRow({ arrival }) {
  const minUntil = arrival.minutes_until;
  const urgent = minUntil !== undefined && minUntil <= 3;
  return (
    <div style={{
      display: "flex",
      alignItems: "center",
      gap: 12,
      padding: "10px 16px",
      borderBottom: "1px solid var(--border)",
      background: urgent ? "rgba(220,38,38,0.06)" : "transparent",
      transition: "background 0.2s",
    }}>
      <Badge type={arrival.route_type} name={arrival.route_short_name} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {arrival.trip_headsign || "—"}
        </div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
          {arrival.arrival_time}
          {arrival.delay_seconds ? ` · +${Math.round(arrival.delay_seconds / 60)} min delay` : ""}
          {arrival.is_realtime && <span style={{ color: "#16a34a", marginLeft: 6 }}>● Live</span>}
        </div>
      </div>
      <div style={{
        fontSize: 18,
        fontWeight: 800,
        color: urgent ? "#dc2626" : "var(--accent)",
        minWidth: 60,
        textAlign: "right",
        fontVariantNumeric: "tabular-nums",
      }}>
        {minUntil !== undefined ? fmt(minUntil * 60) : arrival.arrival_time}
      </div>
    </div>
  );
}

// ─── Stop Arrivals Panel ──────────────────────────────────────────────────────

function StopPanel({ stop, onClose }) {
  const [arrivals, setArrivals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [useRealtime, setUseRealtime] = useState(true);

  const load = useCallback(async () => {
    try {
      setError(null);
      const endpoint = useRealtime ? "realtime" : "arrivals";
      const r = await fetch(`${API}/stops/${stop.stop_id}/${endpoint}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setArrivals(await r.json());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [stop.stop_id, useRealtime]);

  useEffect(() => {
    setLoading(true);
    load();
    const interval = setInterval(load, 30000);
    return () => clearInterval(interval);
  }, [load]);

  return (
    <div style={{
      position: "fixed",
      bottom: 0,
      left: 0,
      right: 0,
      maxHeight: "55vh",
      background: "var(--surface)",
      borderTop: "2px solid var(--accent)",
      borderRadius: "16px 16px 0 0",
      boxShadow: "0 -8px 40px rgba(0,0,0,0.18)",
      zIndex: 1000,
      display: "flex",
      flexDirection: "column",
      animation: "slideUp 0.25s ease-out",
    }}>
      {/* Header */}
      <div style={{
        display: "flex",
        alignItems: "center",
        padding: "14px 16px 10px",
        borderBottom: "1px solid var(--border)",
        gap: 10,
      }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            🚏 {stop.stop_name}
          </div>
          <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
            Stop #{stop.stop_code || stop.stop_id}
          </div>
        </div>
        <button
          onClick={() => setUseRealtime(v => !v)}
          style={{
            fontSize: 11,
            padding: "4px 10px",
            borderRadius: 6,
            border: "1px solid var(--accent)",
            background: useRealtime ? "var(--accent)" : "transparent",
            color: useRealtime ? "#fff" : "var(--accent)",
            cursor: "pointer",
            fontWeight: 600,
          }}
        >
          {useRealtime ? "● Live" : "Schedule"}
        </button>
        <button onClick={onClose} style={{
          background: "var(--border)",
          border: "none",
          borderRadius: 20,
          width: 28,
          height: 28,
          cursor: "pointer",
          fontSize: 14,
          color: "var(--text)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}>✕</button>
      </div>

      {/* Arrivals list */}
      <div style={{ overflowY: "auto", flex: 1 }}>
        {loading && <div style={{ padding: 24, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Loading arrivals…</div>}
        {error && <div style={{ padding: 16, color: "#dc2626", fontSize: 13 }}>Error: {error}</div>}
        {!loading && !error && arrivals.length === 0 && (
          <div style={{ padding: 24, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
            No upcoming arrivals found for the next 2 hours.
          </div>
        )}
        {arrivals.map((a, i) => <ArrivalRow key={i} arrival={a} />)}
      </div>
    </div>
  );
}

// ─── Map Component (Leaflet via window.L) ────────────────────────────────────

function TransitMap({ onStopSelect, selectedStop }) {
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const vehicleLayerRef = useRef(null);
  const stopLayerRef = useRef(null);
  const [vehicles, setVehicles] = useState([]);
  const [mapReady, setMapReady] = useState(false);
  const [showVehicles, setShowVehicles] = useState(true);
  const [showStops, setShowStops] = useState(true);

  // Init Leaflet map
  useEffect(() => {
    if (!window.L || mapInstanceRef.current) return;
    const map = window.L.map(mapRef.current, {
      center: SOFIA_CENTER,
      zoom: 13,
      zoomControl: true,
    });
    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    vehicleLayerRef.current = window.L.layerGroup().addTo(map);
    stopLayerRef.current = window.L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    setMapReady(true);
  }, []);

  // Load stops and draw on map
  useEffect(() => {
    if (!mapReady || !showStops) return;
    const layer = stopLayerRef.current;
    layer.clearLayers();

    fetch(`${API}/stops`)
      .then(r => r.json())
      .then(stops => {
        stops.forEach(stop => {
          if (!stop.stop_lat || !stop.stop_lon) return;
          const marker = window.L.circleMarker([Number(stop.stop_lat), Number(stop.stop_lon)], {
            radius: 5,
            fillColor: "#2563eb",
            color: "#fff",
            weight: 1.5,
            fillOpacity: 0.85,
          });
          marker.bindTooltip(stop.stop_name, { direction: "top", offset: [0, -4] });
          marker.on("click", () => onStopSelect(stop));
          layer.addLayer(marker);
        });
      })
      .catch(() => {});
  }, [mapReady, showStops, onStopSelect]);

  // Hide stop layer when toggled off
  useEffect(() => {
    if (!mapReady) return;
    const map = mapInstanceRef.current;
    if (showStops) stopLayerRef.current.addTo(map);
    else stopLayerRef.current.remove();
  }, [mapReady, showStops]);

  // Fetch and draw live vehicles
  const loadVehicles = useCallback(async () => {
    if (!mapReady || !showVehicles) return;
    try {
      const r = await fetch(`${API}/vehicles`);
      const vList = await r.json();
      setVehicles(vList);
      const layer = vehicleLayerRef.current;
      layer.clearLayers();
      vList.forEach(v => {
        if (!v.latitude || !v.longitude) return;
        const color = v.route_id ? routeTypeColor(3) : "#64748b";
        const icon = window.L.divIcon({
          className: "",
          html: `<div style="
            width:16px;height:16px;background:${color};border:2px solid #fff;
            border-radius:3px;transform:rotate(${v.bearing || 0}deg);
            box-shadow:0 1px 4px rgba(0,0,0,0.3);
          "></div>`,
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        });
        const m = window.L.marker([v.latitude, v.longitude], { icon });
        m.bindPopup(`
          <b>Route ${v.route_id || "?"}</b><br/>
          Vehicle: ${v.vehicle_id || v.id}<br/>
          Speed: ${v.speed ? Math.round(v.speed * 3.6) + " km/h" : "—"}<br/>
          Status: ${v.current_status || "—"}
        `);
        layer.addLayer(m);
      });
    } catch (e) {}
  }, [mapReady, showVehicles]);

  useEffect(() => {
    if (!showVehicles) {
      vehicleLayerRef.current?.clearLayers();
      return;
    }
    loadVehicles();
    const id = setInterval(loadVehicles, VEHICLE_REFRESH_MS);
    return () => clearInterval(id);
  }, [loadVehicles, showVehicles]);

  // Pan to selected stop
  useEffect(() => {
    if (!mapReady || !selectedStop) return;
    mapInstanceRef.current.setView([Number(selectedStop.stop_lat), Number(selectedStop.stop_lon)], 16);
  }, [mapReady, selectedStop]);

  return (
    <div style={{ position: "relative", height: "100%", width: "100%" }}>
      <div ref={mapRef} style={{ height: "100%", width: "100%", background: "#e0e8f0" }} />
      {/* Map controls */}
      <div style={{
        position: "absolute",
        top: 12,
        right: 12,
        zIndex: 900,
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}>
        <MapToggle label={`🚌 Vehicles ${vehicles.length ? `(${vehicles.length})` : ""}`}
          active={showVehicles} onToggle={() => setShowVehicles(v => !v)} />
        <MapToggle label="🚏 Stops" active={showStops} onToggle={() => setShowStops(v => !v)} />
      </div>
      {!mapReady && (
        <div style={{
          position: "absolute", inset: 0, display: "flex",
          alignItems: "center", justifyContent: "center",
          background: "var(--surface)", color: "var(--muted)", fontSize: 13,
        }}>
          Loading map… (Leaflet must be loaded via CDN)
        </div>
      )}
    </div>
  );
}

function MapToggle({ label, active, onToggle }) {
  return (
    <button onClick={onToggle} style={{
      background: active ? "var(--accent)" : "var(--surface)",
      color: active ? "#fff" : "var(--text)",
      border: "1px solid var(--border)",
      borderRadius: 8,
      padding: "6px 12px",
      fontSize: 12,
      fontWeight: 600,
      cursor: "pointer",
      boxShadow: "0 2px 8px rgba(0,0,0,0.12)",
      backdropFilter: "blur(4px)",
    }}>{label}</button>
  );
}

// ─── Stop Search ──────────────────────────────────────────────────────────────

function StopSearch({ onSelect }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const timerRef = useRef(null);

  const search = (val) => {
    clearTimeout(timerRef.current);
    setQ(val);
    if (!val.trim()) { setResults([]); setOpen(false); return; }
    timerRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`${API}/stops?q=${encodeURIComponent(val)}`);
        const data = await r.json();
        setResults(data.slice(0, 8));
        setOpen(true);
      } catch {}
      setLoading(false);
    }, 250);
  };

  return (
    <div style={{ position: "relative" }}>
      <div style={{
        display: "flex",
        alignItems: "center",
        background: "var(--surface)",
        border: "2px solid var(--border)",
        borderRadius: 12,
        padding: "0 12px",
        gap: 8,
        transition: "border-color 0.2s",
      }}>
        <span style={{ fontSize: 16, color: "var(--muted)" }}>🔍</span>
        <input
          value={q}
          onChange={e => search(e.target.value)}
          onFocus={() => results.length && setOpen(true)}
          placeholder="Search bus stops…"
          style={{
            border: "none",
            outline: "none",
            background: "transparent",
            padding: "12px 0",
            fontSize: 14,
            color: "var(--text)",
            width: "100%",
          }}
        />
        {loading && <span style={{ fontSize: 12, color: "var(--muted)", animation: "spin 1s linear infinite" }}>⏳</span>}
        {q && <button onClick={() => { setQ(""); setResults([]); setOpen(false); }} style={{
          border: "none", background: "none", color: "var(--muted)", cursor: "pointer", fontSize: 16, padding: 0,
        }}>✕</button>}
      </div>
      {open && results.length > 0 && (
        <div style={{
          position: "absolute",
          top: "calc(100% + 4px)",
          left: 0,
          right: 0,
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 10,
          boxShadow: "0 8px 32px rgba(0,0,0,0.15)",
          zIndex: 9000,
          overflow: "hidden",
        }}>
          {results.map((s) => (
            <button key={s.stop_id} onClick={() => { onSelect(s); setOpen(false); setQ(s.stop_name); }} style={{
              display: "block",
              width: "100%",
              textAlign: "left",
              padding: "10px 14px",
              border: "none",
              borderBottom: "1px solid var(--border)",
              background: "transparent",
              cursor: "pointer",
              color: "var(--text)",
              fontSize: 13,
            }}
              onMouseEnter={e => e.currentTarget.style.background = "var(--bg)"}
              onMouseLeave={e => e.currentTarget.style.background = "transparent"}
            >
              <span style={{ fontWeight: 600 }}>{s.stop_name}</span>
              <span style={{ color: "var(--muted)", marginLeft: 8, fontSize: 11 }}>#{s.stop_code || s.stop_id}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Routes Panel ─────────────────────────────────────────────────────────────

function RoutesPanel({ onStopSelect }) {
  const [routes, setRoutes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [routeStops, setRouteStops] = useState([]);
  const [loadingStops, setLoadingStops] = useState(false);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    fetch(`${API}/routes`).then(r => r.json()).then(d => {
      setRoutes(d);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const selectRoute = async (route) => {
    if (selected?.route_id === route.route_id) { setSelected(null); setRouteStops([]); return; }
    setSelected(route);
    setLoadingStops(true);
    try {
      const r = await fetch(`${API}/routes/${route.route_id}/stops`);
      setRouteStops(await r.json());
    } catch {}
    setLoadingStops(false);
  };

  const filtered = routes.filter(r =>
    (r.route_short_name + r.route_long_name).toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--border)" }}>
        <input
          value={filter}
          onChange={e => setFilter(e.target.value)}
          placeholder="Filter routes…"
          style={{
            width: "100%",
            padding: "8px 12px",
            border: "1px solid var(--border)",
            borderRadius: 8,
            background: "var(--bg)",
            color: "var(--text)",
            fontSize: 13,
            outline: "none",
            boxSizing: "border-box",
          }}
        />
      </div>
      <div style={{ overflowY: "auto", flex: 1 }}>
        {loading && <div style={{ padding: 24, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Loading routes…</div>}
        {filtered.map(route => (
          <div key={route.route_id}>
            <button onClick={() => selectRoute(route)} style={{
              display: "flex",
              alignItems: "center",
              width: "100%",
              padding: "10px 16px",
              border: "none",
              borderBottom: "1px solid var(--border)",
              background: selected?.route_id === route.route_id ? "rgba(37,99,235,0.08)" : "transparent",
              cursor: "pointer",
              gap: 10,
              textAlign: "left",
            }}>
              <Badge type={route.route_type} name={route.route_short_name} />
              <span style={{ fontSize: 13, color: "var(--text)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {route.route_long_name}
              </span>
              <span style={{ color: "var(--muted)", fontSize: 12 }}>{selected?.route_id === route.route_id ? "▲" : "▼"}</span>
            </button>
            {selected?.route_id === route.route_id && (
              <div style={{ background: "var(--bg)", paddingLeft: 16, borderBottom: "1px solid var(--border)" }}>
                {loadingStops && <div style={{ padding: 10, color: "var(--muted)", fontSize: 12 }}>Loading stops…</div>}
                {routeStops.map((s, i) => (
                  <button key={i} onClick={() => onStopSelect(s)} style={{
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                    padding: "6px 8px",
                    border: "none",
                    borderBottom: "1px solid var(--border)",
                    background: "transparent",
                    cursor: "pointer",
                    gap: 8,
                    textAlign: "left",
                  }}>
                    <span style={{ color: "var(--muted)", fontSize: 10, minWidth: 20, textAlign: "right" }}>{s.stop_sequence}</span>
                    <span style={{ fontSize: 12, color: "var(--accent)" }}>→</span>
                    <span style={{ fontSize: 12, color: "var(--text)" }}>{s.stop_name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────────

export default function SofiaTransit() {
  const [selectedStop, setSelectedStop] = useState(null);
  const [tab, setTab] = useState("map"); // "map" | "routes"
  const [cacheStatus, setCacheStatus] = useState(null);

  useEffect(() => {
    fetch(`${API}/cache/status`)
      .then(r => r.json())
      .then(setCacheStatus)
      .catch(() => {});
  }, []);

  const handleStopSelect = (stop) => {
    setSelectedStop(stop);
    setTab("map");
  };

  return (
    <>
      <style>{`
        :root {
          --bg: #f0f4f8;
          --surface: #ffffff;
          --border: #e2e8f0;
          --text: #1e293b;
          --muted: #64748b;
          --accent: #2563eb;
        }
        @media (prefers-color-scheme: dark) {
          :root {
            --bg: #0f172a;
            --surface: #1e293b;
            --border: #334155;
            --text: #f1f5f9;
            --muted: #94a3b8;
            --accent: #60a5fa;
          }
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'Segoe UI', system-ui, sans-serif; background: var(--bg); color: var(--text); height: 100vh; overflow: hidden; }
        @keyframes slideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-thumb { background: var(--border); border-radius: 2px; }
      `}</style>

      <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
        {/* Top Bar */}
        <header style={{
          background: "var(--surface)",
          borderBottom: "1px solid var(--border)",
          padding: "10px 16px",
          display: "flex",
          alignItems: "center",
          gap: 12,
          zIndex: 100,
          boxShadow: "0 1px 8px rgba(0,0,0,0.06)",
        }}>
          <div style={{ fontWeight: 800, fontSize: 16, color: "var(--accent)", whiteSpace: "nowrap", letterSpacing: -0.5 }}>
            🚌 Sofia Transit
          </div>
          <div style={{ flex: 1 }}>
            <StopSearch onSelect={handleStopSelect} />
          </div>
          {cacheStatus && !cacheStatus.cached && (
            <div style={{ fontSize: 11, color: "#d97706", whiteSpace: "nowrap" }}>⚠ Proxy offline</div>
          )}
        </header>

        {/* Tab Bar */}
        <div style={{
          display: "flex",
          background: "var(--surface)",
          borderBottom: "1px solid var(--border)",
        }}>
          {[["map", "🗺 Map"], ["routes", "📋 Routes"]].map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} style={{
              flex: 1,
              padding: "10px 0",
              border: "none",
              borderBottom: tab === id ? "2px solid var(--accent)" : "2px solid transparent",
              background: "transparent",
              color: tab === id ? "var(--accent)" : "var(--muted)",
              fontWeight: tab === id ? 700 : 400,
              fontSize: 13,
              cursor: "pointer",
              transition: "all 0.15s",
            }}>{label}</button>
          ))}
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflow: "hidden", position: "relative" }}>
          {tab === "map" && (
            <TransitMap onStopSelect={setSelectedStop} selectedStop={selectedStop} />
          )}
          {tab === "routes" && (
            <RoutesPanel onStopSelect={handleStopSelect} />
          )}
        </div>

        {/* Stop Arrival Panel */}
        {selectedStop && (
          <StopPanel stop={selectedStop} onClose={() => setSelectedStop(null)} />
        )}
      </div>
    </>
  );
}
