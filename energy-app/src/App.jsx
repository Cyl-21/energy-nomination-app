import { useState, useEffect, useCallback, useRef } from "react";
import {
  LineChart, Line, BarChart, Bar, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine
} from "recharts";
import Papa from "papaparse";
import { Upload, Download, RefreshCw, Zap, CloudRain, Wind, Sun, Cloud, Thermometer, TrendingUp, AlertTriangle, CheckCircle, Settings, BarChart2, Table } from "lucide-react";

const LAT = 7.1167;
const LON = 124.8167;
const LOCATION = "Midsayap, North Cotabato";

const HOUR_PROFILE = [0.62,0.58,0.55,0.54,0.56,0.62,0.72,0.85,0.95,1.00,0.98,0.97,0.96,0.95,0.97,0.99,1.00,0.98,0.94,0.89,0.84,0.80,0.74,0.68];
const PEAK_H = new Set([8,9,10,16,17,18,19]);
const DAY_F = [1.0,1.0,1.0,1.0,0.95,0.85,0.78];
const DAY_NAMES = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const FULL_DAYS = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

function hwForecast(series, alpha, beta, gamma, m, steps) {
  if (!series || series.length < m * 2) return null;
  let L = series.slice(0, m).reduce((a, b) => a + b, 0) / m;
  let T = (series.slice(m, m*2).reduce((a,b)=>a+b,0)/m - L) / m;
  let S = series.slice(0, m).map(v => v / (L || 1));
  for (let i = 0; i < series.length; i++) {
    const si = i % m;
    const Lp = L, Tp = T;
    L = alpha * (series[i] / (S[si] || 1)) + (1 - alpha) * (Lp + Tp);
    T = beta * (L - Lp) + (1 - beta) * Tp;
    S[si] = gamma * (series[i] / (L || 1)) + (1 - gamma) * S[si];
  }
  return Array.from({ length: steps }, (_, k) => {
    const si = (series.length + k) % m;
    return Math.max(0, (L + (k + 1) * T) * (S[si] || 1));
  });
}

function getWxIcon(code) {
  if (code === 0) return Sun;
  if (code <= 3) return Cloud;
  if (code <= 67) return CloudRain;
  if (code <= 77) return Wind;
  if (code <= 99) return CloudRain;
  return Cloud;
}

function getWxLabel(code) {
  if (code === 0) return "Clear";
  if (code <= 1) return "Mostly clear";
  if (code <= 3) return "Partly cloudy";
  if (code <= 48) return "Foggy";
  if (code <= 67) return "Rainy";
  if (code <= 77) return "Snowy";
  if (code <= 82) return "Showers";
  return "Stormy";
}

export default function App() {
  const [tab, setTab] = useState("forecast");
  const [selDay, setSelDay] = useState(0);
  const [weather, setWeather] = useState(null);
  const [wxLoading, setWxLoading] = useState(true);
  const [wxError, setWxError] = useState(null);
  const [params, setParams] = useState({ base: 180, peak: 1.8, trend: 2, ci: 90, alpha: 0.3, beta: 0.1, gamma: 0.2, model: "linear" });
  const [hwSeries, setHwSeries] = useState(null);
  const [calProfile, setCalProfile] = useState(null);
  const [calStats, setCalStats] = useState(null);
  const [actuals, setActuals] = useState({});
  const [csvName, setCsvName] = useState(null);
  const fileRef = useRef();

  useEffect(() => {
    fetchWeather();
  }, []);

  async function fetchWeather() {
    setWxLoading(true);
    setWxError(null);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&daily=weathercode,temperature_2m_max,temperature_2m_min&hourly=temperature_2m&timezone=Asia%2FManila&forecast_days=7`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Weather API error");
      const data = await res.json();
      setWeather(data);
    } catch (e) {
      setWxError("Could not load weather. Using estimates.");
      setWeather(null);
    }
    setWxLoading(false);
  }

  function getWxDay(i) {
    if (!weather) {
      const d = new Date(); d.setDate(d.getDate() + i);
      return { label: i === 0 ? "Today" : DAY_NAMES[d.getDay()], temp: 30 + Math.round(Math.random() * 4 - 2), tempMin: 24, code: 1, date: d };
    }
    const d = new Date(weather.daily.time[i]);
    return {
      label: i === 0 ? "Today" : DAY_NAMES[d.getDay()],
      fullDay: FULL_DAYS[d.getDay()],
      temp: Math.round(weather.daily.temperature_2m_max[i]),
      tempMin: Math.round(weather.daily.temperature_2m_min[i]),
      code: weather.daily.weathercode[i],
      date: d,
      dateStr: weather.daily.time[i],
    };
  }

  function getHourlyTemp(dayIdx, h) {
    if (!weather) return 30;
    const idx = dayIdx * 24 + h;
    return weather.hourly?.temperature_2m?.[idx] ?? 30;
  }

  function calcDay(dayIdx) {
    const wx = getWxDay(dayIdx);
    const dow = wx.date.getDay();
    const dayFactor = DAY_F[dow];
    const trendF = 1 + params.trend / 100;
    const z = params.ci >= 99 ? 2.576 : params.ci >= 95 ? 1.960 : params.ci >= 90 ? 1.645 : params.ci >= 85 ? 1.440 : 1.036;

    let noms;
    if (params.model === "hw" && hwSeries && hwSeries.length >= 48) {
      const fc = hwForecast(hwSeries, params.alpha, params.beta, params.gamma, 24, (dayIdx + 1) * 24);
      if (fc) {
        noms = fc.slice(dayIdx * 24, (dayIdx + 1) * 24).map((v, h) => {
          const tempAdj = (getHourlyTemp(dayIdx, h) - 28) * 1.8;
          return Math.max(5, v * dayFactor * trendF + tempAdj);
        });
      }
    }
    if (!noms) {
      noms = HOUR_PROFILE.map((hf, h) => {
        const pf = PEAK_H.has(h) ? params.peak : 1.0;
        const tempAdj = (getHourlyTemp(dayIdx, h) - 28) * 1.8;
        const cp = calProfile ? calProfile[h] : 1.0;
        return Math.max(5, params.base * hf * pf * cp * dayFactor * trendF + tempAdj);
      });
    }
    return noms.map((nom, h) => {
      const sigma = nom * (0.06 + (1 - HOUR_PROFILE[h]) * 0.04);
      const act = actuals[`${dayIdx}_${h}`];
      return {
        h,
        label: `${String(h).padStart(2, "0")}:00`,
        nom: +nom.toFixed(1),
        lo: +(nom - z * sigma).toFixed(1),
        hi: +(nom + z * sigma).toFixed(1),
        peak: PEAK_H.has(h),
        act: act ?? null,
        imb: act != null ? +(act - nom).toFixed(1) : null,
      };
    });
  }

  function handleCSV(e) {
    const file = e.target.files[0];
    if (!file) return;
    Papa.parse(file, {
      header: true, dynamicTyping: true,
      complete(res) {
        const rows = res.data.filter(r => r.demand_mwh != null && !isNaN(r.demand_mwh));
        if (!rows.length) return;
        const byHour = Array.from({ length: 24 }, () => []);
        rows.forEach(r => {
          const dt = new Date(r.datetime);
          if (!isNaN(dt)) byHour[dt.getHours()].push(r.demand_mwh);
        });
        const avgByHour = byHour.map(arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
        const maxAvg = Math.max(...avgByHour.filter(v => v != null));
        setCalProfile(avgByHour.map(v => v != null ? v / maxAvg : 1.0));
        const allVals = rows.map(r => r.demand_mwh);
        const mean = allVals.reduce((a, b) => a + b, 0) / allVals.length;
        setHwSeries(allVals);
        setCalStats({ rows: rows.length, mean: mean.toFixed(1), max: Math.max(...allVals).toFixed(1), min: Math.min(...allVals).toFixed(1) });
        setParams(p => ({ ...p, base: Math.round(mean * 0.6), peak: +Math.min(3.0, Math.max(...allVals) / mean).toFixed(1), model: "hw" }));
        setCsvName(file.name);
      }
    });
  }

  function exportCSV() {
    const pLo = Math.round((100 - params.ci) / 2), pHi = 100 - pLo;
    let csv = `Day,Date,Hour,Nomination_MWh,P${pLo}_Low,P${pHi}_High,Actual_MWh,Imbalance_MWh,Temp_C,Weather\n`;
    for (let di = 0; di < 7; di++) {
      const wx = getWxDay(di);
      calcDay(di).forEach(d => {
        const tempH = getHourlyTemp(di, d.h).toFixed(1);
        csv += `${wx.label},${wx.dateStr || ""},${d.label},${d.nom},${d.lo},${d.hi},${d.act ?? ""},${d.imb ?? ""},${tempH},${getWxLabel(wx.code)}\n`;
      });
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "nomination_7day.csv"; a.click();
  }

  const dayData = calcDay(selDay);
  const total = dayData.reduce((a, b) => a + b.nom, 0);
  const maxH = dayData.reduce((a, b) => b.nom > a.nom ? b : a);
  const minH = dayData.reduce((a, b) => b.nom < a.nom ? b : a);
  const lf = (dayData.reduce((a, b) => a + b.nom, 0) / 24 / maxH.nom * 100).toFixed(1);
  const loggedActuals = Object.keys(actuals).filter(k => k.startsWith(`${selDay}_`)).length;
  const imbTotal = dayData.filter(d => d.imb != null).reduce((a, b) => a + (b.imb || 0), 0);

  return (
    <div style={{ minHeight: "100vh", background: "#0a0f1a", fontFamily: "'Syne', sans-serif", color: "#e8eaf0" }}>
      <div style={{ borderBottom: "1px solid rgba(255,255,255,0.06)", padding: "0 2rem", display: "flex", alignItems: "center", justifyContent: "space-between", height: 60, position: "sticky", top: 0, background: "#0a0f1a", zIndex: 100 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 28, height: 28, background: "linear-gradient(135deg,#00e5b4,#0077ff)", borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Zap size={14} color="#fff" />
          </div>
          <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: "0.02em" }}>NomEngine</span>
          <span style={{ fontSize: 11, color: "#4a5568", fontFamily: "'DM Mono', monospace", marginLeft: 4 }}>{LOCATION}</span>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {wxLoading && <span style={{ fontSize: 11, color: "#4a90e2", fontFamily: "'DM Mono',monospace" }}>fetching weather...</span>}
          {wxError && <span style={{ fontSize: 11, color: "#e2574a", fontFamily: "'DM Mono',monospace" }}>{wxError}</span>}
          {!wxLoading && !wxError && weather && <span style={{ fontSize: 11, color: "#00e5b4", fontFamily: "'DM Mono',monospace" }}>live weather</span>}
          <button onClick={fetchWeather} style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "5px 10px", cursor: "pointer", color: "#8892a4", display: "flex", alignItems: "center", gap: 5, fontSize: 12 }}>
            <RefreshCw size={12} /> Refresh
          </button>
          <button onClick={exportCSV} style={{ background: "#00e5b4", border: "none", borderRadius: 6, padding: "5px 14px", cursor: "pointer", color: "#0a0f1a", fontWeight: 600, fontSize: 12, display: "flex", alignItems: "center", gap: 5, fontFamily: "'Syne',sans-serif" }}>
            <Download size={12} /> Export
          </button>
        </div>
      </div>

      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "1.5rem 1.5rem" }}>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginBottom: "1.5rem" }}>
          {[
            { label: "Total nomination", value: `${Math.round(total).toLocaleString()} MWh`, sub: "24h total", accent: "#00e5b4" },
            { label: "Peak demand", value: `${maxH.nom.toFixed(1)} MWh`, sub: `${maxH.label}`, accent: "#f5a623" },
            { label: "Min demand", value: `${minH.nom.toFixed(1)} MWh`, sub: `${minH.label}`, accent: "#4a90e2" },
            { label: "Load factor", value: `${lf}%`, sub: "avg / peak", accent: "#bd10e0" },
          ].map((m, i) => (
            <div key={i} style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: "1rem 1.1rem" }}>
              <div style={{ fontSize: 11, color: "#4a5568", marginBottom: 6, fontFamily: "'DM Mono',monospace", textTransform: "uppercase", letterSpacing: "0.08em" }}>{m.label}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: m.accent }}>{m.value}</div>
              <div style={{ fontSize: 11, color: "#4a5568", marginTop: 3, fontFamily: "'DM Mono',monospace" }}>{m.sub}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 8, marginBottom: "1.5rem" }}>
          {Array.from({ length: 7 }, (_, i) => {
            const wx = getWxDay(i);
            const WxIcon = getWxIcon(wx.code);
            const active = i === selDay;
            return (
              <button key={i} onClick={() => setSelDay(i)} style={{ background: active ? "rgba(0,229,180,0.12)" : "rgba(255,255,255,0.03)", border: active ? "1px solid #00e5b4" : "1px solid rgba(255,255,255,0.07)", borderRadius: 10, padding: "0.7rem 0.5rem", cursor: "pointer", color: active ? "#00e5b4" : "#8892a4", textAlign: "center", transition: "all 0.15s" }}>
                <div style={{ fontSize: 11, fontFamily: "'DM Mono',monospace", marginBottom: 4 }}>{wx.label}</div>
                <WxIcon size={16} style={{ margin: "2px auto", display: "block" }} />
                <div style={{ fontSize: 16, fontWeight: 700, margin: "4px 0 2px", color: active ? "#00e5b4" : "#e8eaf0" }}>{wx.temp}°</div>
                <div style={{ fontSize: 10, fontFamily: "'DM Mono',monospace", opacity: 0.6 }}>{wx.tempMin ?? "--"}° low</div>
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: 8, marginBottom: "1.2rem", flexWrap: "wrap" }}>
          {[
            { id: "forecast", icon: BarChart2, label: "Forecast" },
            { id: "imbalance", icon: AlertTriangle, label: "Imbalance" },
            { id: "calibrate", icon: Upload, label: "Calibration" },
            { id: "model", icon: Settings, label: "Model" },
          ].map(t => (
            <button key={t.id} onClick={() => setTab(t.id)} style={{ display: "flex", alignItems: "center", gap: 6, background: tab === t.id ? "rgba(0,229,180,0.1)" : "transparent", border: tab === t.id ? "1px solid rgba(0,229,180,0.4)" : "1px solid rgba(255,255,255,0.08)", borderRadius: 8, padding: "6px 14px", cursor: "pointer", color: tab === t.id ? "#00e5b4" : "#8892a4", fontSize: 13, fontFamily: "'Syne',sans-serif", fontWeight: 500 }}>
              <t.icon size={13} />{t.label}
            </button>
          ))}
        </div>

        {tab === "forecast" && (
          <div>
            <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: "1.2rem", marginBottom: "1rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap", gap: 8 }}>
                <div>
                  <span style={{ fontWeight: 600, fontSize: 14 }}>{getWxDay(selDay).fullDay || getWxDay(selDay).label} · 24-hour nomination</span>
                  <span style={{ fontSize: 12, color: "#4a5568", marginLeft: 10, fontFamily: "'DM Mono',monospace" }}>{getWxLabel(getWxDay(selDay).code)} · {getWxDay(selDay).temp}°C high</span>
                </div>
                <div style={{ display: "flex", gap: 14, fontSize: 12, color: "#4a5568" }}>
                  {[["#00e5b4", "Nomination"], ["rgba(0,229,180,0.2)", "CI band"], ["#f5a623", "Actual"]].map(([c, l]) => (
                    <span key={l} style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: c, flexShrink: 0 }} />{l}</span>
                  ))}
                </div>
              </div>
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={dayData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                  <defs>
                    <linearGradient id="nomGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#00e5b4" stopOpacity={0.15} />
                      <stop offset="95%" stopColor="#00e5b4" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="ciGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4a90e2" stopOpacity={0.08} />
                      <stop offset="95%" stopColor="#4a90e2" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                  <XAxis dataKey="label" tick={{ fill: "#4a5568", fontSize: 11, fontFamily: "'DM Mono',monospace" }} tickLine={false} interval={3} />
                  <YAxis tick={{ fill: "#4a5568", fontSize: 11, fontFamily: "'DM Mono',monospace" }} tickLine={false} axisLine={false} tickFormatter={v => `${v}`} />
                  <Tooltip contentStyle={{ background: "#141928", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, fontSize: 12, fontFamily: "'DM Mono',monospace" }} labelStyle={{ color: "#8892a4" }} itemStyle={{ color: "#e8eaf0" }} formatter={(v, n) => [v != null ? `${v} MWh` : "—", n]} />
                  <Area type="monotone" dataKey="hi" stroke="rgba(74,144,226,0.3)" fill="url(#ciGrad)" strokeWidth={1} dot={false} name="P-high" />
                  <Area type="monotone" dataKey="nom" stroke="#00e5b4" fill="url(#nomGrad)" strokeWidth={2.5} dot={false} name="Nomination" />
                  <Area type="monotone" dataKey="lo" stroke="rgba(74,144,226,0.3)" fill="transparent" strokeWidth={1} dot={false} name="P-low" />
                  <Line type="monotone" dataKey="act" stroke="#f5a623" strokeWidth={2} dot={{ fill: "#f5a623", r: 3 }} connectNulls={false} name="Actual" />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: "1.2rem", overflowX: "auto" }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: "0.8rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>Hourly nomination table</span>
                <span style={{ fontSize: 11, color: "#4a5568", fontFamily: "'DM Mono',monospace" }}>MWh</span>
              </div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, fontFamily: "'DM Mono',monospace" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
                    {["Hour","Low","Nomination","High","Actual","Imbalance","Status"].map(h => (
                      <th key={h} style={{ textAlign: "left", padding: "6px 8px", color: "#4a5568", fontWeight: 500 }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dayData.map(d => (
                    <tr key={d.h} style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                      <td style={{ padding: "5px 8px", color: "#8892a4" }}>{d.label}</td>
                      <td style={{ padding: "5px 8px", color: "#4a5568" }}>{d.lo}</td>
                      <td style={{ padding: "5px 8px", fontWeight: 600, color: "#e8eaf0" }}>{d.nom}</td>
                      <td style={{ padding: "5px 8px", color: "#4a5568" }}>{d.hi}</td>
                      <td style={{ padding: "5px 8px" }}>
                        <input type="number" step="0.1" defaultValue={d.act ?? ""} placeholder="—"
                          onBlur={e => {
                            const v = parseFloat(e.target.value);
                            setActuals(a => { const n = { ...a }; if (!isNaN(v) && e.target.value !== "") n[`${selDay}_${d.h}`] = v; else delete n[`${selDay}_${d.h}`]; return n; });
                          }}
                          style={{ width: 72, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 4, padding: "2px 6px", color: "#f5a623", fontFamily: "'DM Mono',monospace", fontSize: 12 }}
                        />
                      </td>
                      <td style={{ padding: "5px 8px", color: d.imb == null ? "#4a5568" : d.imb > 0 ? "#f5a623" : "#00e5b4" }}>{d.imb != null ? (d.imb > 0 ? "+" : "") + d.imb : "—"}</td>
                      <td style={{ padding: "5px 8px" }}>
                        <span style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: d.peak ? "rgba(245,166,35,0.15)" : "rgba(74,144,226,0.15)", color: d.peak ? "#f5a623" : "#4a90e2" }}>{d.peak ? "Peak" : "Off-peak"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "imbalance" && (
          <div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, marginBottom: "1rem" }}>
              {[
                { label: "Hours logged", value: loggedActuals, sub: "of 24", accent: "#4a90e2" },
                { label: "Total imbalance", value: `${imbTotal > 0 ? "+" : ""}${imbTotal.toFixed(1)} MWh`, sub: imbTotal > 0 ? "under-nominated" : "over-nominated", accent: imbTotal > 0 ? "#f5a623" : "#00e5b4" },
                { label: "Mean abs. error", value: loggedActuals > 0 ? `${(dayData.filter(d => d.imb != null).reduce((a, b) => a + Math.abs(b.imb || 0), 0) / loggedActuals).toFixed(1)} MWh` : "—", sub: "per hour", accent: "#bd10e0" },
              ].map((m, i) => (
                <div key={i} style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: "1rem" }}>
                  <div style={{ fontSize: 11, color: "#4a5568", fontFamily: "'DM Mono',monospace", textTransform: "uppercase", marginBottom: 6 }}>{m.label}</div>
                  <div style={{ fontSize: 20, fontWeight: 700, color: m.accent }}>{m.value}</div>
                  <div style={{ fontSize: 11, color: "#4a5568", marginTop: 3, fontFamily: "'DM Mono',monospace" }}>{m.sub}</div>
                </div>
              ))}
            </div>
            <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: "1.2rem", marginBottom: "1rem" }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: "0.8rem" }}>Hourly imbalance · {getWxDay(selDay).label}</div>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={dayData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                  <XAxis dataKey="label" tick={{ fill: "#4a5568", fontSize: 11, fontFamily: "'DM Mono',monospace" }} tickLine={false} interval={3} />
                  <YAxis tick={{ fill: "#4a5568", fontSize: 11, fontFamily: "'DM Mono',monospace" }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ background: "#141928", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, fontSize: 12, fontFamily: "'DM Mono',monospace" }} formatter={(v) => [v != null ? `${v > 0 ? "+" : ""}${v} MWh` : "—", "Imbalance"]} />
                  <ReferenceLine y={0} stroke="rgba(255,255,255,0.15)" />
                  <Bar dataKey="imb" name="Imbalance" radius={[2, 2, 0, 0]}
                    fill="#00e5b4"
                    label={false}
                    isAnimationActive={false}
                    cells={dayData.map((d, i) => <cell key={i} fill={d.imb == null ? "transparent" : d.imb > 0 ? "#f5a623" : "#00e5b4"} />)}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: "1.2rem" }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: "0.8rem" }}>Nominated vs actual · {getWxDay(selDay).label}</div>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={dayData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                  <XAxis dataKey="label" tick={{ fill: "#4a5568", fontSize: 11, fontFamily: "'DM Mono',monospace" }} tickLine={false} interval={3} />
                  <YAxis tick={{ fill: "#4a5568", fontSize: 11, fontFamily: "'DM Mono',monospace" }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ background: "#141928", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, fontSize: 12, fontFamily: "'DM Mono',monospace" }} formatter={(v, n) => [v != null ? `${v} MWh` : "—", n]} />
                  <Line type="monotone" dataKey="nom" stroke="#00e5b4" strokeWidth={2} dot={false} name="Nomination" />
                  <Line type="monotone" dataKey="act" stroke="#f5a623" strokeWidth={2} dot={{ fill: "#f5a623", r: 3 }} connectNulls={false} name="Actual" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {tab === "calibrate" && (
          <div>
            <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: "1.5rem", marginBottom: "1rem" }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8 }}>Upload historical demand CSV</div>
              <div style={{ fontSize: 13, color: "#4a5568", marginBottom: "1rem", fontFamily: "'DM Mono',monospace" }}>Format: datetime,demand_mwh (one row per hour)</div>
              <div onClick={() => fileRef.current.click()} style={{ border: "1px dashed rgba(0,229,180,0.3)", borderRadius: 10, padding: "2rem", textAlign: "center", cursor: "pointer", background: "rgba(0,229,180,0.03)", transition: "all 0.15s" }}>
                <Upload size={24} color="#00e5b4" style={{ margin: "0 auto 10px", display: "block" }} />
                <div style={{ fontSize: 13, color: "#8892a4" }}>{csvName || "Click to upload CSV"}</div>
                <div style={{ fontSize: 11, color: "#4a5568", marginTop: 4, fontFamily: "'DM Mono',monospace" }}>datetime,demand_mwh</div>
              </div>
              <input ref={fileRef} type="file" accept=".csv" style={{ display: "none" }} onChange={handleCSV} />
            </div>
            {calStats && (
              <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: "1.2rem", marginBottom: "1rem" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: "1rem" }}>
                  <CheckCircle size={16} color="#00e5b4" />
                  <span style={{ fontWeight: 600, fontSize: 14, color: "#00e5b4" }}>Calibration successful</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10 }}>
                  {[["Rows", calStats.rows.toLocaleString()], ["Mean", `${calStats.mean} MWh`], ["Peak", `${calStats.max} MWh`], ["Min", `${calStats.min} MWh`]].map(([l, v]) => (
                    <div key={l} style={{ background: "rgba(0,229,180,0.05)", border: "1px solid rgba(0,229,180,0.15)", borderRadius: 8, padding: "0.7rem" }}>
                      <div style={{ fontSize: 11, color: "#4a5568", fontFamily: "'DM Mono',monospace", marginBottom: 4 }}>{l}</div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: "#00e5b4" }}>{v}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {calProfile && (
              <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: "1.2rem" }}>
                <div style={{ fontWeight: 600, fontSize: 14, marginBottom: "0.8rem" }}>Detected hourly load profile</div>
                <ResponsiveContainer width="100%" height={200}>
                  <AreaChart data={calProfile.map((v, h) => ({ h: `${String(h).padStart(2, "0")}:00`, factor: +(v * 100).toFixed(1) }))} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                    <defs>
                      <linearGradient id="cpGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4a90e2" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#4a90e2" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                    <XAxis dataKey="h" tick={{ fill: "#4a5568", fontSize: 11, fontFamily: "'DM Mono',monospace" }} tickLine={false} interval={3} />
                    <YAxis tick={{ fill: "#4a5568", fontSize: 11, fontFamily: "'DM Mono',monospace" }} tickLine={false} axisLine={false} tickFormatter={v => `${v}%`} />
                    <Tooltip contentStyle={{ background: "#141928", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, fontSize: 12, fontFamily: "'DM Mono',monospace" }} formatter={v => [`${v}%`, "Load factor"]} />
                    <Area type="monotone" dataKey="factor" stroke="#4a90e2" fill="url(#cpGrad)" strokeWidth={2} dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {tab === "model" && (
          <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: "1.5rem" }}>
            <div style={{ fontWeight: 600, fontSize: 14, marginBottom: "1.2rem" }}>Model settings</div>
            <div style={{ marginBottom: "1rem" }}>
              <div style={{ fontSize: 11, color: "#4a5568", fontFamily: "'DM Mono',monospace", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Algorithm</div>
              <select value={params.model} onChange={e => setParams(p => ({ ...p, model: e.target.value }))} style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, padding: "8px 12px", color: "#e8eaf0", fontFamily: "'Syne',sans-serif", fontSize: 13 }}>
                <option value="linear">Linear trend + calendar</option>
                <option value="hw">Holt-Winters (triple exponential smoothing)</option>
                <option value="naive">Naive seasonal (last week same hour)</option>
              </select>
            </div>
            {[
              { key: "alpha", label: "Alpha (level) α", min: 0.01, max: 0.99, step: 0.01, fmt: v => v.toFixed(2), show: params.model === "hw" },
              { key: "beta", label: "Beta (trend) β", min: 0.01, max: 0.99, step: 0.01, fmt: v => v.toFixed(2), show: params.model === "hw" },
              { key: "gamma", label: "Gamma (seasonal) γ", min: 0.01, max: 0.99, step: 0.01, fmt: v => v.toFixed(2), show: params.model === "hw" },
              { key: "base", label: "Base load (MWh)", min: 50, max: 500, step: 1, fmt: v => Math.round(v), show: true },
              { key: "peak", label: "Peak multiplier", min: 1.1, max: 3.0, step: 0.1, fmt: v => v.toFixed(1) + "×", show: true },
              { key: "trend", label: "Trend growth (%/yr)", min: -5, max: 10, step: 0.5, fmt: v => v.toFixed(1) + "%", show: true },
              { key: "ci", label: "Confidence interval", min: 70, max: 99, step: 5, fmt: v => Math.round(v) + "%", show: true },
            ].filter(s => s.show).map(s => (
              <div key={s.key} style={{ marginBottom: "0.9rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                  <span style={{ fontSize: 13, color: "#8892a4" }}>{s.label}</span>
                  <span style={{ fontSize: 13, fontWeight: 600, fontFamily: "'DM Mono',monospace", color: "#00e5b4" }}>{s.fmt(params[s.key])}</span>
                </div>
                <input type="range" min={s.min} max={s.max} step={s.step} value={params[s.key]}
                  onChange={e => setParams(p => ({ ...p, [s.key]: +e.target.value }))}
                  style={{ width: "100%", accentColor: "#00e5b4" }}
                />
              </div>
            ))}
            <div style={{ marginTop: "1.2rem", padding: "0.8rem", background: "rgba(0,229,180,0.05)", border: "1px solid rgba(0,229,180,0.15)", borderRadius: 8, fontSize: 12, color: "#4a5568", fontFamily: "'DM Mono',monospace" }}>
              Weather data via Open-Meteo API · Lat {LAT} · Lon {LON} · Free · No API key required
            </div>
          </div>
        )}

        <div style={{ marginTop: "1.5rem", paddingTop: "1rem", borderTop: "1px solid rgba(255,255,255,0.05)", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#2d3748", fontFamily: "'DM Mono',monospace" }}>
          <span>NomEngine · {LOCATION} · Open-Meteo weather</span>
          <span>All calculations run in-browser · no data sent externally</span>
        </div>
      </div>
    </div>
  );
}
