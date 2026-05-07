import { useState, useEffect, useRef, useCallback } from "react";

const API = "http://localhost:3001/api";
const SOFIA_CENTER = [42.6977, 23.3219];
const VEHICLE_REFRESH_MS = 15000;

// ── Storage helpers ───────────────────────────────────────────────────────────
const LS = {
  get: (k, def) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch { return def; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

// ── Route type helpers ────────────────────────────────────────────────────────
const ROUTE_COLORS = { 0: "#e63b3b", 1: "#2563eb", 2: "#7c3aed", 3: "#16a34a", 11: "#d97706", 800: "#d97706" };
const ROUTE_LABELS = { 0: "Tram", 1: "Metro", 2: "Rail", 3: "Bus", 11: "Trolley", 800: "Trolley" };
const routeColor = (t) => ROUTE_COLORS[Number(t)] || "#64748b";
const routeLabel = (t) => ROUTE_LABELS[Number(t)] || "Transit";

function fmtMins(m) {
  if (m === undefined || m === null) return "–";
  if (m <= 0) return "Now";
  return `${m} min`;
}

// ── Tiny UI atoms ─────────────────────────────────────────────────────────────
function Badge({ type, name }) {
  return (
    <span style={{
      background: routeColor(type), color: "#fff", borderRadius: 5, padding: "2px 8px",
      fontSize: 11, fontWeight: 700, letterSpacing: 0.4, display: "inline-block", whiteSpace: "nowrap",
    }}>
      {routeLabel(type)} {name}
    </span>
  );
}

function IconBtn({ icon, title, active, onClick, danger }) {
  return (
    <button title={title} onClick={onClick} style={{
      background: active ? (danger ? "#fee2e2" : "#dbeafe") : "transparent",
      border: "none", borderRadius: 8, padding: "6px 8px", cursor: "pointer",
      color: active ? (danger ? "#dc2626" : "#2563eb") : "var(--muted)",
      fontSize: 16, lineHeight: 1, transition: "all .15s", flexShrink: 0,
    }}>{icon}</button>
  );
}

// ── Arrival row ───────────────────────────────────────────────────────────────
function ArrivalRow({ a }) {
  const urgent = a.minutes_until !== undefined && a.minutes_until <= 2;
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 10,
      padding: "9px 16px", borderBottom: "1px solid var(--border)",
      background: urgent ? "rgba(220,38,38,.05)" : "transparent",
    }}>
      <Badge type={a.route_type} name={a.route_short_name} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {a.trip_headsign || "–"}
        </div>
        <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 1 }}>
          {a.arrival_time}
          {a.delay_seconds > 0 && <span style={{ color: "#ef4444", marginLeft: 6 }}>+{Math.round(a.delay_seconds / 60)} min late</span>}
          {a.is_realtime && <span style={{ color: "#16a34a", marginLeft: 6 }}>● Live</span>}
        </div>
      </div>
      <div style={{ fontSize: 20, fontWeight: 800, color: urgent ? "#dc2626" : "var(--accent)", minWidth: 56, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
        {fmtMins(a.minutes_until)}
      </div>
    </div>
  );
}

// ── Reusable stop search input ────────────────────────────────────────────────
function StopSearchInput({ value, onChange, onSelect, placeholder }) {
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const timer = useRef(null);
  const wrapRef = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const search = (v) => {
    onChange(v);
    clearTimeout(timer.current);
    if (!v.trim()) { setResults([]); setOpen(false); return; }
    timer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`${API}/stops?q=${encodeURIComponent(v)}`);
        const d = await r.json();
        setResults(d.slice(0, 8));
        setOpen(true);
      } catch {}
      setLoading(false);
    }, 220);
  };

  return (
    <div ref={wrapRef} style={{ position: "relative", flex: 1 }}>
      <div style={{ display: "flex", alignItems: "center", background: "var(--surface)", border: "2px solid var(--border)", borderRadius: 10, padding: "0 10px", gap: 6 }}>
        <span style={{ color: "var(--muted)", fontSize: 14 }}>🔍</span>
        <input value={value} onChange={e => search(e.target.value)} onFocus={() => results.length && setOpen(true)}
          placeholder={placeholder || "Search stops…"}
          style={{ border: "none", outline: "none", background: "transparent", padding: "10px 0", fontSize: 13, color: "var(--text)", width: "100%" }} />
        {loading && <span style={{ fontSize: 11, color: "var(--muted)" }}>⏳</span>}
        {value && <button onClick={() => { onChange(""); setResults([]); setOpen(false); }} style={{ border: "none", background: "none", color: "var(--muted)", cursor: "pointer", fontSize: 14, padding: 0 }}>✕</button>}
      </div>
      {open && results.length > 0 && (
        <div style={{
          position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 9999,
          background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10,
          boxShadow: "0 8px 32px rgba(0,0,0,.18)", overflow: "hidden",
        }}>
          {results.map(s => (
            <button key={s.stop_id} onClick={() => { onSelect(s); setOpen(false); onChange(s.stop_name); }} style={{
              display: "block", width: "100%", textAlign: "left", padding: "9px 14px",
              border: "none", borderBottom: "1px solid var(--border)", background: "transparent",
              cursor: "pointer", color: "var(--text)", fontSize: 13,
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

// ── Arrival slide-up panel ────────────────────────────────────────────────────
function StopPanel({ stop, onClose, favStops, toggleFavStop }) {
  const [arrivals, setArrivals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [live, setLive] = useState(true);

  const load = useCallback(async () => {
    try {
      setError(null);
      const r = await fetch(`${API}/stops/${stop.stop_id}/${live ? "realtime" : "arrivals"}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setArrivals(await r.json());
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [stop.stop_id, live]);

  useEffect(() => { setLoading(true); load(); const id = setInterval(load, 30000); return () => clearInterval(id); }, [load]);

  const isFav = favStops.some(s => s.stop_id === stop.stop_id);

  return (
    <div style={{
      position: "fixed", bottom: 0, left: 0, right: 0, maxHeight: "58vh",
      background: "var(--surface)", borderTop: "2px solid var(--accent)",
      borderRadius: "18px 18px 0 0", boxShadow: "0 -8px 40px rgba(0,0,0,.2)",
      zIndex: 1000, display: "flex", flexDirection: "column",
      animation: "slideUp .22s ease-out",
    }}>
      <div style={{ display: "flex", alignItems: "center", padding: "13px 16px 10px", borderBottom: "1px solid var(--border)", gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            🚏 {stop.stop_name}
          </div>
          <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>Stop #{stop.stop_code || stop.stop_id}</div>
        </div>
        <IconBtn icon={isFav ? "⭐" : "☆"} title={isFav ? "Remove favourite" : "Save stop"} active={isFav} onClick={() => toggleFavStop(stop)} />
        <button onClick={() => setLive(v => !v)} style={{
          fontSize: 11, padding: "4px 10px", borderRadius: 6,
          border: "1px solid var(--accent)", background: live ? "var(--accent)" : "transparent",
          color: live ? "#fff" : "var(--accent)", cursor: "pointer", fontWeight: 700,
        }}>{live ? "● Live" : "Schedule"}</button>
        <button onClick={onClose} style={{
          background: "var(--border)", border: "none", borderRadius: 20,
          width: 28, height: 28, cursor: "pointer", fontSize: 13, color: "var(--text)",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>✕</button>
      </div>
      <div style={{ overflowY: "auto", flex: 1 }}>
        {loading && <div style={{ padding: 24, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Loading…</div>}
        {error && <div style={{ padding: 16, color: "#dc2626", fontSize: 13 }}>⚠ {error}</div>}
        {!loading && !error && arrivals.length === 0 && (
          <div style={{ padding: 24, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>No upcoming arrivals in the next 2 hours.</div>
        )}
        {arrivals.map((a, i) => <ArrivalRow key={i} a={a} />)}
      </div>
    </div>
  );
}

// ── Map tab ───────────────────────────────────────────────────────────────────
function MapTab({ onStopSelect, selectedStop }) {
  const mapRef = useRef(null);
  const mapInst = useRef(null);
  const vLayer = useRef(null);
  const sLayer = useRef(null);
  const [ready, setReady] = useState(false);
  const [vCount, setVCount] = useState(0);
  const [showV, setShowV] = useState(true);
  const [showS, setShowS] = useState(true);

  useEffect(() => {
    if (!window.L || mapInst.current) return;
    const map = window.L.map(mapRef.current, { center: SOFIA_CENTER, zoom: 13 });
    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OSM contributors", maxZoom: 19,
    }).addTo(map);
    vLayer.current = window.L.layerGroup().addTo(map);
    sLayer.current = window.L.layerGroup().addTo(map);
    mapInst.current = map;
    setReady(true);
  }, []);

  // Stops
  useEffect(() => {
    if (!ready) return;
    sLayer.current.clearLayers();
    if (!showS) return;
    fetch(`${API}/stops`).then(r => r.json()).then(stops => {
      stops.forEach(s => {
        if (!s.stop_lat || !s.stop_lon) return;
        const m = window.L.circleMarker([+s.stop_lat, +s.stop_lon], {
          radius: 7, fillColor: "#2563eb", color: "#ffffff", weight: 2.5, fillOpacity: 0.95,
        });
        m.bindTooltip(
          `<div style="font-weight:700;font-size:13px;">${s.stop_name}</div><div style="font-size:11px;color:#64748b;margin-top:2px;">Stop #${s.stop_code || s.stop_id} · Click for arrivals</div>`,
          { direction: "top", offset: [0, -8], opacity: 1 }
        );
        m.on("click", () => onStopSelect(s));
        sLayer.current.addLayer(m);
      });
    }).catch(() => {});
  }, [ready, showS, onStopSelect]);

  // Vehicles
  const loadVehicles = useCallback(async () => {
    if (!ready || !showV) return;
    try {
      const [list, routes] = await Promise.all([
        fetch(`${API}/vehicles`).then(r => r.json()),
        fetch(`${API}/routes`).then(r => r.json()).catch(() => []),
      ]);
      const routeMap = Object.fromEntries(routes.map(x => [x.route_id, x]));
      setVCount(list.length);
      vLayer.current.clearLayers();
      list.forEach(v => {
        if (!v.latitude || !v.longitude) return;
        const route = routeMap[v.route_id] || {};
        const rName = route.route_short_name || v.route_id || "?";
        const rType = route.route_type;
        const color = routeColor(rType);
        const bearing = v.bearing || 0;
        const icon = window.L.divIcon({
          className: "",
          html: `<div style="position:relative;width:34px;height:34px;display:flex;align-items:center;justify-content:center;">
            <div style="position:absolute;inset:0;background:${color};border:2.5px solid #fff;border-radius:7px;box-shadow:0 2px 10px rgba(0,0,0,.4);transform:rotate(${bearing}deg);"></div>
            <span style="position:relative;z-index:1;color:#fff;font-size:${rName.length > 2 ? "9" : "11"}px;font-weight:800;text-shadow:0 1px 2px rgba(0,0,0,.5);letter-spacing:-0.3px;">${rName}</span>
          </div>`,
          iconSize: [34, 34], iconAnchor: [17, 17],
        });
        const marker = window.L.marker([v.latitude, v.longitude], { icon });
        marker.bindPopup(`
          <div style="font-family:system-ui;min-width:150px;">
            <div style="font-size:16px;font-weight:800;color:${color};margin-bottom:5px;">${routeLabel(rType)} ${rName}</div>
            ${route.route_long_name ? `<div style="font-size:12px;color:#475569;margin-bottom:4px;">${route.route_long_name}</div>` : ""}
            <div style="font-size:11px;color:#94a3b8;line-height:1.8;">
              <div>Vehicle ID: ${v.vehicle_id || v.id}</div>
              ${v.speed ? `<div>Speed: ${Math.round(v.speed * 3.6)} km/h</div>` : ""}
              ${v.current_status ? `<div>Status: ${v.current_status}</div>` : ""}
            </div>
            <div style="margin-top:6px;font-size:11px;font-weight:700;color:#16a34a;">● Broadcasting live</div>
          </div>
        `);
        vLayer.current.addLayer(marker);
      });
    } catch {}
  }, [ready, showV]);

  useEffect(() => {
    if (!showV) { vLayer.current?.clearLayers(); setVCount(0); return; }
    loadVehicles();
    const id = setInterval(loadVehicles, VEHICLE_REFRESH_MS);
    return () => clearInterval(id);
  }, [loadVehicles, showV]);

  useEffect(() => {
    if (!ready || !selectedStop?.stop_lat) return;
    mapInst.current.setView([+selectedStop.stop_lat, +selectedStop.stop_lon], 16);
  }, [ready, selectedStop]);

  return (
    <div style={{ position: "relative", height: "100%", width: "100%" }}>
      <div ref={mapRef} style={{ height: "100%", width: "100%" }} />
      <div style={{ position: "absolute", top: 10, right: 10, zIndex: 900, display: "flex", flexDirection: "column", gap: 6 }}>
        {[
          { label: `🚌 ${vCount ? `${vCount} vehicles` : "Vehicles"}`, active: showV, toggle: () => setShowV(v => !v) },
          { label: "🚏 Stops", active: showS, toggle: () => setShowS(v => !v) },
        ].map(({ label, active, toggle }) => (
          <button key={label} onClick={toggle} style={{
            background: active ? "var(--accent)" : "var(--surface)", color: active ? "#fff" : "var(--text)",
            border: "1px solid var(--border)", borderRadius: 8, padding: "7px 13px",
            fontSize: 12, fontWeight: 600, cursor: "pointer", boxShadow: "0 2px 8px rgba(0,0,0,.12)",
          }}>{label}</button>
        ))}
      </div>
    </div>
  );
}

// ── Route planner ─────────────────────────────────────────────────────────────
function PlannerTab() {
  const [fromQ, setFromQ] = useState("");
  const [toQ, setToQ] = useState("");
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const plan = async () => {
    if (!from || !to) return;
    setLoading(true); setError(null); setResult(null);
    try {
      const [fromArrivals, routes] = await Promise.all([
        fetch(`${API}/stops/${from.stop_id}/realtime`).then(r => r.json()),
        fetch(`${API}/routes`).then(r => r.json()),
      ]);
      const routeMap = Object.fromEntries(routes.map(r => [r.route_id, r]));
      const candidates = [];
      for (const arr of fromArrivals) {
        if (!arr.route_id || candidates.length >= 5) break;
        try {
          const stops = await fetch(`${API}/routes/${arr.route_id}/stops`).then(r => r.json());
          const fromIdx = stops.findIndex(s => s.stop_id === from.stop_id);
          const toIdx = stops.findIndex(s => s.stop_id === to.stop_id);
          if (fromIdx !== -1 && toIdx !== -1 && toIdx > fromIdx) {
            const stopCount = toIdx - fromIdx;
            const route = routeMap[arr.route_id] || {};
            candidates.push({
              route_id: arr.route_id,
              route_short_name: route.route_short_name || arr.route_short_name,
              route_long_name: route.route_long_name || "",
              route_type: route.route_type ?? arr.route_type,
              minutes_until: arr.minutes_until,
              trip_headsign: arr.trip_headsign,
              stop_count: stopCount,
              est_travel_mins: Math.round(stopCount * 1.5),
              is_realtime: arr.is_realtime,
            });
          }
        } catch {}
      }
      setResult({ candidates, from_stop: from, to_stop: to });
    } catch (e) { setError(e.message); }
    setLoading(false);
  };

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", overflowY: "auto" }}>
      <div style={{ padding: 16, borderBottom: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text)" }}>🗺 Route Planner</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 26, height: 26, borderRadius: "50%", background: "#16a34a", color: "#fff", fontSize: 12, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>A</div>
          <StopSearchInput value={fromQ} onChange={setFromQ} onSelect={s => setFrom(s)} placeholder="From stop…" />
        </div>
        {/* Swap button */}
        <div style={{ display: "flex", justifyContent: "center" }}>
          <button onClick={() => { const tf = fromQ, ts = toQ, ff = from, fs = to; setFromQ(ts); setToQ(tf); setFrom(fs); setTo(ff); }} style={{
            border: "1px solid var(--border)", background: "var(--bg)", borderRadius: 8, padding: "4px 14px", cursor: "pointer", fontSize: 13, color: "var(--muted)",
          }}>⇅ Swap</button>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 26, height: 26, borderRadius: "50%", background: "#dc2626", color: "#fff", fontSize: 12, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>B</div>
          <StopSearchInput value={toQ} onChange={setToQ} onSelect={s => setTo(s)} placeholder="To stop…" />
        </div>
        <button onClick={plan} disabled={!from || !to || loading} style={{
          padding: "12px", borderRadius: 10, border: "none",
          background: from && to ? "var(--accent)" : "var(--border)",
          color: from && to ? "#fff" : "var(--muted)", fontWeight: 700, fontSize: 14,
          cursor: from && to ? "pointer" : "not-allowed",
        }}>
          {loading ? "Searching…" : "Find Route"}
        </button>
      </div>
      <div style={{ flex: 1, padding: 16 }}>
        {error && <div style={{ color: "#dc2626", fontSize: 13, marginBottom: 12 }}>⚠ {error}</div>}
        {result && (
          <>
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontWeight: 600, color: "var(--text)" }}>{result.from_stop.stop_name}</span>
              <span>→</span>
              <span style={{ fontWeight: 600, color: "var(--text)" }}>{result.to_stop.stop_name}</span>
            </div>
            {result.candidates.length === 0 ? (
              <div style={{ padding: "24px 0", textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
                <div style={{ fontSize: 28, marginBottom: 8 }}>🔍</div>
                No direct service found between these stops right now.<br />
                <span style={{ fontSize: 12 }}>Try stops on the same corridor or browse Routes.</span>
              </div>
            ) : result.candidates.map((c, i) => (
              <div key={i} style={{ background: "var(--bg)", borderRadius: 12, padding: 14, marginBottom: 10, border: "1px solid var(--border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                  <Badge type={c.route_type} name={c.route_short_name} />
                  {c.is_realtime && <span style={{ fontSize: 10, color: "#16a34a", fontWeight: 700 }}>● Live</span>}
                  <span style={{ fontSize: 11, color: "var(--muted)", marginLeft: "auto" }}>Direct · 0 transfers</span>
                </div>
                {c.trip_headsign && <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", marginBottom: 6 }}>{c.trip_headsign}</div>}
                <div style={{ display: "flex", gap: 14, fontSize: 12, color: "var(--muted)", flexWrap: "wrap" }}>
                  <span>⏱ ~{c.est_travel_mins} min travel</span>
                  <span>🚏 {c.stop_count} stops</span>
                  <span>🕐 Departs in <b style={{ color: "var(--text)" }}>{fmtMins(c.minutes_until)}</b></span>
                </div>
                <div style={{ marginTop: 10, padding: "8px 10px", background: "var(--surface)", borderRadius: 8, fontSize: 12, color: "var(--muted)", borderLeft: "3px solid #60a5fa", lineHeight: 1.7 }}>
                  🚶 Walk to <b style={{ color: "var(--text)" }}>{result.from_stop.stop_name}</b>
                  <span style={{ margin: "0 4px", color: "var(--accent)" }}>→</span>
                  Board {routeLabel(c.route_type)} <b style={{ color: routeColor(c.route_type) }}>{c.route_short_name}</b>
                  <span style={{ margin: "0 4px", color: "var(--accent)" }}>→</span>
                  Alight at <b style={{ color: "var(--text)" }}>{result.to_stop.stop_name}</b>
                </div>
              </div>
            ))}
          </>
        )}
        {!result && !loading && (
          <div style={{ padding: "40px 0", textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
            <div style={{ fontSize: 32, marginBottom: 10 }}>🚌</div>
            Search for a direct route between two stops.<br />
            <span style={{ fontSize: 12 }}>Shows live departures + estimated travel time.</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Favourites tab ────────────────────────────────────────────────────────────
function FavouritesTab({ favStops, favRoutes, onStopSelect, toggleFavStop, toggleFavRoute }) {
  const [arrivals, setArrivals] = useState({});

  useEffect(() => {
    favStops.forEach(async s => {
      try {
        const r = await fetch(`${API}/stops/${s.stop_id}/realtime`);
        const d = await r.json();
        setArrivals(prev => ({ ...prev, [s.stop_id]: d.slice(0, 3) }));
      } catch {}
    });
  }, [favStops]);

  if (!favStops.length && !favRoutes.length) {
    return (
      <div style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "var(--muted)", fontSize: 13, padding: 32, textAlign: "center" }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>⭐</div>
        <div style={{ fontWeight: 700, color: "var(--text)", marginBottom: 6, fontSize: 15 }}>No favourites yet</div>
        Tap ☆ on any stop or route to save it here.
      </div>
    );
  }

  return (
    <div style={{ height: "100%", overflowY: "auto" }}>
      {favStops.length > 0 && (
        <>
          <div style={{ padding: "12px 16px 6px", fontSize: 11, fontWeight: 700, color: "var(--muted)", letterSpacing: 0.8, textTransform: "uppercase" }}>Saved Stops</div>
          {favStops.map(s => (
            <div key={s.stop_id} style={{ borderBottom: "1px solid var(--border)" }}>
              <div style={{ display: "flex", alignItems: "center", padding: "10px 16px", gap: 8 }}>
                <button onClick={() => onStopSelect(s)} style={{ flex: 1, textAlign: "left", border: "none", background: "transparent", cursor: "pointer", color: "var(--text)", fontSize: 14, fontWeight: 600 }}>
                  🚏 {s.stop_name}
                </button>
                <span style={{ fontSize: 11, color: "var(--muted)" }}>#{s.stop_code || s.stop_id}</span>
                <IconBtn icon="⭐" title="Remove" active danger onClick={() => toggleFavStop(s)} />
              </div>
              {(arrivals[s.stop_id] || []).map((a, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 16px 5px 32px", borderTop: "1px solid var(--border)" }}>
                  <Badge type={a.route_type} name={a.route_short_name} />
                  <span style={{ fontSize: 12, color: "var(--muted)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.trip_headsign}</span>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "var(--accent)", minWidth: 40, textAlign: "right" }}>{fmtMins(a.minutes_until)}</span>
                </div>
              ))}
            </div>
          ))}
        </>
      )}
      {favRoutes.length > 0 && (
        <>
          <div style={{ padding: "12px 16px 6px", fontSize: 11, fontWeight: 700, color: "var(--muted)", letterSpacing: 0.8, textTransform: "uppercase" }}>Saved Routes</div>
          {favRoutes.map(r => (
            <div key={r.route_id} style={{ display: "flex", alignItems: "center", padding: "12px 16px", borderBottom: "1px solid var(--border)", gap: 10 }}>
              <Badge type={r.route_type} name={r.route_short_name} />
              <span style={{ flex: 1, fontSize: 13, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.route_long_name}</span>
              <IconBtn icon="⭐" title="Remove" active danger onClick={() => toggleFavRoute(r)} />
            </div>
          ))}
        </>
      )}
    </div>
  );
}

// ── Routes browser ────────────────────────────────────────────────────────────
function RoutesTab({ onStopSelect, favRoutes, toggleFavRoute }) {
  const [routes, setRoutes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [routeStops, setRouteStops] = useState([]);
  const [loadingStops, setLoadingStops] = useState(false);
  const [filter, setFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");

  useEffect(() => {
    fetch(`${API}/routes`).then(r => r.json()).then(d => { setRoutes(d); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  const selectRoute = async (route) => {
    if (selected?.route_id === route.route_id) { setSelected(null); setRouteStops([]); return; }
    setSelected(route); setLoadingStops(true);
    try { setRouteStops(await fetch(`${API}/routes/${route.route_id}/stops`).then(r => r.json())); } catch {}
    setLoadingStops(false);
  };

  const TYPES = [["all", "All"], ["3", "Bus"], ["0", "Tram"], ["1", "Metro"], ["11", "Trolley"]];
  const filtered = routes.filter(r =>
    (typeFilter === "all" || String(r.route_type) === typeFilter) &&
    (r.route_short_name + r.route_long_name).toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ padding: "10px 12px", borderBottom: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 8 }}>
        <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filter routes…" style={{
          padding: "8px 12px", border: "1px solid var(--border)", borderRadius: 8,
          background: "var(--bg)", color: "var(--text)", fontSize: 13, outline: "none", width: "100%",
        }} />
        <div style={{ display: "flex", gap: 5 }}>
          {TYPES.map(([val, label]) => (
            <button key={val} onClick={() => setTypeFilter(val)} style={{
              flex: 1, padding: "5px 0", border: "none", borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: "pointer",
              background: typeFilter === val ? "var(--accent)" : "var(--bg)",
              color: typeFilter === val ? "#fff" : "var(--muted)",
            }}>{label}</button>
          ))}
        </div>
      </div>
      <div style={{ overflowY: "auto", flex: 1 }}>
        {loading && <div style={{ padding: 24, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Loading routes…</div>}
        {filtered.map(route => {
          const isFav = favRoutes.some(r => r.route_id === route.route_id);
          const open = selected?.route_id === route.route_id;
          return (
            <div key={route.route_id}>
              <div style={{ display: "flex", alignItems: "center", padding: "10px 14px", borderBottom: "1px solid var(--border)", gap: 8, background: open ? "rgba(37,99,235,.05)" : "transparent" }}>
                <button onClick={() => selectRoute(route)} style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, border: "none", background: "transparent", cursor: "pointer", textAlign: "left", minWidth: 0 }}>
                  <Badge type={route.route_type} name={route.route_short_name} />
                  <span style={{ fontSize: 13, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{route.route_long_name}</span>
                </button>
                <IconBtn icon={isFav ? "⭐" : "☆"} title={isFav ? "Unsave" : "Save"} active={isFav} onClick={() => toggleFavRoute(route)} />
                <span style={{ color: "var(--muted)", fontSize: 11, flexShrink: 0 }}>{open ? "▲" : "▼"}</span>
              </div>
              {open && (
                <div style={{ background: "var(--bg)", paddingLeft: 12, borderBottom: "1px solid var(--border)" }}>
                  {loadingStops && <div style={{ padding: 10, color: "var(--muted)", fontSize: 12 }}>Loading stops…</div>}
                  {routeStops.map((s, i) => (
                    <button key={i} onClick={() => onStopSelect(s)} style={{
                      display: "flex", alignItems: "center", width: "100%",
                      padding: "7px 8px", border: "none", borderBottom: "1px solid var(--border)",
                      background: "transparent", cursor: "pointer", gap: 8, textAlign: "left",
                    }}>
                      <span style={{ color: "var(--muted)", fontSize: 10, minWidth: 22, textAlign: "right" }}>{s.stop_sequence}</span>
                      <span style={{ fontSize: 13, color: routeColor(route.route_type) }}>→</span>
                      <span style={{ fontSize: 13, color: "var(--text)" }}>{s.stop_name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Main app ──────────────────────────────────────────────────────────────────
const TABS = [["map", "🗺", "Map"], ["planner", "🔄", "Planner"], ["routes", "📋", "Routes"], ["favourites", "⭐", "Saved"]];

export default function SofiaTransit() {
  const [tab, setTab] = useState("map");
  const [selectedStop, setSelectedStop] = useState(null);
  const [searchQ, setSearchQ] = useState("");
  const [favStops, setFavStops] = useState(() => LS.get("fav_stops", []));
  const [favRoutes, setFavRoutes] = useState(() => LS.get("fav_routes", []));

  const toggleFavStop = (stop) => setFavStops(prev => {
    const next = prev.some(s => s.stop_id === stop.stop_id) ? prev.filter(s => s.stop_id !== stop.stop_id) : [...prev, stop];
    LS.set("fav_stops", next); return next;
  });
  const toggleFavRoute = (route) => setFavRoutes(prev => {
    const next = prev.some(r => r.route_id === route.route_id) ? prev.filter(r => r.route_id !== route.route_id) : [...prev, route];
    LS.set("fav_routes", next); return next;
  });

  const handleStopSelect = (stop) => { setSelectedStop(stop); setTab("map"); };

  const favCount = favStops.length + favRoutes.length;

  return (
    <>
      <style>{`
        :root{--bg:#f0f4f8;--surface:#fff;--border:#e2e8f0;--text:#1e293b;--muted:#64748b;--accent:#2563eb;}
        @media(prefers-color-scheme:dark){:root{--bg:#0f172a;--surface:#1e293b;--border:#334155;--text:#f1f5f9;--muted:#94a3b8;--accent:#60a5fa;}}
        *{box-sizing:border-box;margin:0;padding:0;}
        body{font-family:'Segoe UI',system-ui,sans-serif;background:var(--bg);color:var(--text);height:100vh;overflow:hidden;}
        @keyframes slideUp{from{transform:translateY(100%)}to{transform:translateY(0)}}
        ::-webkit-scrollbar{width:4px}::-webkit-scrollbar-thumb{background:var(--border);border-radius:2px}
        .leaflet-popup-content-wrapper{border-radius:12px!important;box-shadow:0 4px 24px rgba(0,0,0,.18)!important;}
        .leaflet-popup-content{margin:12px 16px!important;}
        .leaflet-tooltip{border-radius:8px!important;border:1px solid rgba(0,0,0,.1)!important;box-shadow:0 2px 12px rgba(0,0,0,.15)!important;padding:6px 10px!important;font-family:'Segoe UI',system-ui,sans-serif!important;}
      `}</style>
      <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
        {/* Header */}
        <header style={{ background: "var(--surface)", borderBottom: "1px solid var(--border)", padding: "8px 14px", display: "flex", alignItems: "center", gap: 10, zIndex: 100, boxShadow: "0 1px 6px rgba(0,0,0,.06)" }}>
          <span style={{ fontWeight: 900, fontSize: 15, color: "var(--accent)", whiteSpace: "nowrap", letterSpacing: -0.5 }}>🚌 Sofia</span>
          <StopSearchInput value={searchQ} onChange={setSearchQ} onSelect={s => { handleStopSelect(s); setSearchQ(s.stop_name); }} placeholder="Search stops…" />
        </header>

        {/* Tabs */}
        <nav style={{ display: "flex", background: "var(--surface)", borderBottom: "1px solid var(--border)" }}>
          {TABS.map(([id, icon, label]) => (
            <button key={id} onClick={() => setTab(id)} style={{
              flex: 1, padding: "8px 0", border: "none", position: "relative",
              borderBottom: tab === id ? "2px solid var(--accent)" : "2px solid transparent",
              background: "transparent", color: tab === id ? "var(--accent)" : "var(--muted)",
              fontWeight: tab === id ? 700 : 400, fontSize: 11, cursor: "pointer",
              display: "flex", flexDirection: "column", alignItems: "center", gap: 1,
            }}>
              <span style={{ fontSize: 17 }}>{icon}</span>
              <span>{label}</span>
              {id === "favourites" && favCount > 0 && (
                <span style={{
                  position: "absolute", top: 4, right: "50%", marginRight: -22,
                  background: "var(--accent)", color: "#fff", borderRadius: 10,
                  fontSize: 9, padding: "1px 5px", fontWeight: 700,
                }}>{favCount}</span>
              )}
            </button>
          ))}
        </nav>

        {/* Content */}
        <div style={{ flex: 1, overflow: "hidden", position: "relative" }}>
          <div style={{ display: tab === "map" ? "block" : "none", height: "100%" }}>
            <MapTab onStopSelect={setSelectedStop} selectedStop={selectedStop} />
          </div>
          {tab === "planner" && <PlannerTab />}
          {tab === "routes" && <RoutesTab onStopSelect={handleStopSelect} favRoutes={favRoutes} toggleFavRoute={toggleFavRoute} />}
          {tab === "favourites" && <FavouritesTab favStops={favStops} favRoutes={favRoutes} onStopSelect={handleStopSelect} toggleFavStop={toggleFavStop} toggleFavRoute={toggleFavRoute} />}
        </div>

        {/* Arrival panel */}
        {selectedStop && tab === "map" && (
          <StopPanel stop={selectedStop} onClose={() => setSelectedStop(null)} favStops={favStops} toggleFavStop={toggleFavStop} />
        )}
      </div>
    </>
  );
}
