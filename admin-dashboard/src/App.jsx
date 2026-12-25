import { useCallback, useEffect, useState } from "react";

async function api(method, path, body) {
  const res = await fetch(`/api/admin${path}`, {
    method,
    headers: method === "GET" ? {} : { "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status });
  return data;
}

const peso = (n) => `₱${n.toLocaleString("en-PH")}`;
const duration = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}h ` : "") + `${Math.floor(s / 60) % 60}m`;
const input = "w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 focus:border-emerald-400 focus:outline-none";
const primary = "rounded-lg bg-emerald-600 px-4 py-2 font-semibold hover:bg-emerald-500 disabled:opacity-50";
const small = "rounded-md border border-gray-600 px-2 py-1 text-xs hover:bg-gray-700";

function Card({ title, action, children }) {
  return (
    <section className="rounded-2xl border border-gray-700/60 bg-gray-800/60 p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-semibold text-gray-300">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Login({ onDone }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api("POST", "/login", { password });
      onDone();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-gray-700/60 bg-gray-800/60 p-8">
        <h1 className="text-2xl font-bold">SANI-ZS PisoWiFi</h1>
        <label className="block space-y-1 text-sm text-gray-400">
          <span>Owner password</span>
          <input className={`${input} text-base text-white`} type="password" autoComplete="current-password" autoFocus required
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button className={`${primary} w-full`}>Sign in</button>
      </form>
    </main>
  );
}

function Stat({ label, value, tone = "" }) {
  return (
    <div className="rounded-2xl border border-gray-700/60 bg-gray-800/60 p-5">
      <div className="text-sm text-gray-400">{label}</div>
      <div className={`mt-1 text-3xl font-bold ${tone}`}>{value}</div>
    </div>
  );
}

function Week({ days }) {
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
    return { name: d.toLocaleDateString("en-PH", { weekday: "short" }), pesos: days.find((x) => x.day === day)?.pesos || 0 };
  });
  const most = Math.max(1, ...week.map((d) => d.pesos));
  return (
    <div className="flex h-44 items-end gap-3">
      {week.map((d, i) => (
        <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1 text-xs text-gray-400">
          <span className="text-gray-200">{d.pesos ? peso(d.pesos) : ""}</span>
          <div className="w-full max-w-12 rounded-t bg-emerald-500" style={{ height: `${(d.pesos / most) * 75}%`, minHeight: 2 }} />
          <span>{d.name}</span>
        </div>
      ))}
    </div>
  );
}

function Settings({ settings, act }) {
  const [form, setForm] = useState({ rate: settings.rate, down: settings.downKbps / 1000, up: settings.upKbps / 1000 });
  const field = (key, label, props) => (
    <label className="block space-y-1 text-sm text-gray-400">
      <span>{label}</span>
      <input className={`${input} text-white`} type="number" required value={form[key]} {...props}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );
  const save = (e) => {
    e.preventDefault();
    act("Settings saved.", () => api("PUT", "/settings", {
      rate: Number(form.rate), downKbps: Math.round(form.down * 1000), upKbps: Math.round(form.up * 1000),
    }));
  };
  return (
    <form onSubmit={save} className="space-y-3">
      {field("rate", "Minutes per ₱1", { min: 1, max: 1440 })}
      {field("down", "Download limit per device (Mbps, 0 = none)", { min: 0, step: "0.1" })}
      {field("up", "Upload limit per device (Mbps, 0 = none)", { min: 0, step: "0.1" })}
      <button className={primary}>Save</button>
    </form>
  );
}

const TONES = { connected: "bg-emerald-500/20 text-emerald-300", paused: "bg-yellow-500/20 text-yellow-300", disconnected: "bg-gray-600/40 text-gray-300" };

function Devices({ devices, act }) {
  const change = (mac, action, body) => act("Updated.", () => api("POST", `/devices/${mac}/${action}`, body));
  const askTime = (mac) => {
    const answer = prompt("Minutes to add (use a minus sign to take time away):", "30");
    if (answer !== null) change(mac, "time", { minutes: Number(answer) });
  };
  if (!devices.length) return <p className="text-sm text-gray-400">No devices yet. They appear after their first coin.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-gray-400"><tr>{["Device", "Status", "Time left", ""].map((h) => <th key={h} className="pb-2 pr-4 font-medium">{h}</th>)}</tr></thead>
        <tbody>
          {devices.map((d) => (
            <tr key={d.mac} className="border-t border-gray-700/60">
              <td className="py-2 pr-4 font-mono">{d.mac}</td>
              <td className="pr-4"><span className={`rounded-full px-2 py-0.5 text-xs ${TONES[d.status]}`}>{d.status}</span></td>
              <td className="pr-4">{duration(d.seconds)}</td>
              <td className="space-x-2 whitespace-nowrap text-right">
                <button className={small} onClick={() => askTime(d.mac)}>Change time</button>
                {d.status === "connected" && <button className={small} onClick={() => change(d.mac, "pause")}>Pause</button>}
                {d.status === "paused" && <button className={small} onClick={() => change(d.mac, "resume")}>Resume</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Router({ router }) {
  if (router.demo) return <span className="text-yellow-300">Demo: no router connected</span>;
  if (router.ok) return <span className="text-emerald-300">● Router connected</span>;
  return <span className="text-red-400">● Router problem{router.error ? `: ${router.error}` : ""}</span>;
}

export default function App() {
  const [data, setData] = useState(null);
  const [signedOut, setSignedOut] = useState(false);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await api("GET", "/overview"));
      setSignedOut(false);
      setMessage((m) => (m?.offline ? null : m));
    } catch (error) {
      if (error.status === 401) setSignedOut(true);
      else setMessage({ text: "Can't reach the server. Trying again…", bad: true, offline: true });
    }
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 10_000);
    return () => clearInterval(timer);
  }, [load]);

  const act = async (done, run) => {
    try {
      await run();
      setMessage({ text: done });
    } catch (error) {
      setMessage({ text: error.message, bad: true });
    }
    load();
  };

  if (signedOut) return <Login onDone={load} />;
  if (!data) return <main className="grid min-h-screen place-items-center text-gray-400">{message?.text || "Loading…"}</main>;

  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 md:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">SANI-ZS PisoWiFi</h1>
          <p className="text-sm"><Router router={data.router} /></p>
        </div>
        <button className={small} onClick={() => act("", () => api("POST", "/logout"))}>Sign out</button>
      </header>
      {message?.text && <p role="status" className={`text-sm ${message.bad ? "text-red-400" : "text-emerald-300"}`}>{message.text}</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Today" value={peso(data.today)} tone="text-emerald-300" />
        <Stat label="All time" value={peso(data.total)} />
        <Stat label="Online now" value={data.online} />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2"><Card title="Last 7 days"><Week days={data.days} /></Card></div>
        <Card title="Settings"><Settings settings={data.settings} act={act} /></Card>
      </div>
      <Card title="Devices"><Devices devices={data.devices} act={act} /></Card>
      <Card title="Latest sales" action={<a className={small} href="/api/admin/sales.csv">Download all (CSV)</a>}>
        {data.sales.length === 0 && <p className="text-sm text-gray-400">No coins yet.</p>}
        <ul className="divide-y divide-gray-700/60 text-sm">
          {data.sales.map((s) => (
            <li key={s.id} className="flex flex-wrap justify-between gap-x-4 py-2">
              <span className="text-gray-400">{s.time}</span>
              <span className="font-mono">{s.mac || "Nobody pressed Insert Coin"}</span>
              <span><b>{peso(s.pesos)}</b> · {s.minutes} min</span>
            </li>
          ))}
        </ul>
      </Card>
    </main>
  );
}
