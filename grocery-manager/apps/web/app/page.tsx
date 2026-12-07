'use client';
import { useEffect, useState } from 'react';

const UNITS = ['PIECE', 'G', 'KG', 'ML', 'L', 'TBSP', 'TSP', 'PACK'];

async function api(path: string, opts: any = {}) {
  const isForm = opts.body instanceof FormData;
  const res = await fetch('/api' + path, {
    ...opts,
    headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), Authorization: 'Bearer ' + localStorage.getItem('t'), ...(opts.headers || {}) },
  });
  if (!res.ok) { let m = res.statusText; try { m = (await res.json()).message || m; } catch {} throw new Error(m); }
  return res.json();
}
const daysLeft = (d: string | null) => (d ? Math.ceil((new Date(d).getTime() - Date.now()) / 86400000) : null);

export default function App() {
  const [authed, setAuthed] = useState(false);
  const [tab, setTab] = useState<'list' | 'pantry' | 'recipes'>('list');
  useEffect(() => {
    setAuthed(!!localStorage.getItem('t'));
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
  if (!authed) return <Auth onDone={() => setAuthed(true)} />;
  return (
    <div className="max-w-3xl mx-auto p-4">
      <header className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold">🛒 Smart Grocery</h1>
        <button className="!bg-gray-500" onClick={() => { localStorage.removeItem('t'); setAuthed(false); }}>Logout</button>
      </header>
      <nav className="flex gap-2 mb-4">
        {(['list', 'pantry', 'recipes'] as const).map((t) => (
          <button key={t} className={tab === t ? '' : '!bg-gray-300 !text-gray-800'} onClick={() => setTab(t)}>{t}</button>
        ))}
      </nav>
      {tab === 'list' && <ListTab />}
      {tab === 'pantry' && <PantryTab />}
      {tab === 'recipes' && <RecipesTab />}
      <Household />
    </div>
  );
}

function Auth({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState('login'); const [f, setF] = useState({ email: '', password: '', name: '' }); const [err, setErr] = useState('');
  async function go() {
    try { const r = await api('/auth/' + (mode === 'login' ? 'login' : 'register'), { method: 'POST', body: JSON.stringify(f) }); localStorage.setItem('t', r.token); onDone(); }
    catch (e: any) { setErr(e.message); }
  }
  return (
    <div className="max-w-sm mx-auto mt-20 p-6 bg-white rounded-2xl shadow space-y-3">
      <h1 className="text-xl font-bold">🛒 Smart Grocery — {mode}</h1>
      {mode === 'register' && <input className="w-full" placeholder="Name" onChange={(e) => setF({ ...f, name: e.target.value })} />}
      <input className="w-full" placeholder="Email" onChange={(e) => setF({ ...f, email: e.target.value })} />
      <input className="w-full" type="password" placeholder="Password (min 6)" onChange={(e) => setF({ ...f, password: e.target.value })} />
      {err && <p className="text-red-600 text-sm">{err}</p>}
      <button className="w-full" onClick={go}>{mode}</button>
      <p className="text-sm underline cursor-pointer" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
        {mode === 'login' ? 'Create an account' : 'I have an account'}</p>
    </div>
  );
}

function ListTab() {
  const [entries, setEntries] = useState<any[]>([]); const [text, setText] = useState(''); const [offline, setOffline] = useState(false); const [msg, setMsg] = useState('');
  async function load() {
    try { const j = await api('/list/current'); setEntries(j.entries); localStorage.setItem('list', JSON.stringify(j.entries)); setOffline(false); }
    catch { setEntries(JSON.parse(localStorage.getItem('list') || '[]')); setOffline(true); } // offline cache
  }
  useEffect(() => { load(); const id = setInterval(load, 8000); return () => clearInterval(id); }, []); // polling = shared list sync
  const toggle = async (id: string, checked: boolean) => { await api(`/list/entry/${id}/check`, { method: 'PATCH', body: JSON.stringify({ checked }) }); load(); };
  const add = async () => { if (!text.trim()) return; await api('/list/add', { method: 'POST', body: JSON.stringify({ customText: text }) }); setText(''); load(); };
  const suggest = async () => { const r = await api('/list/suggest', { method: 'POST' }); setMsg(`${r.lowstock.length} low-stock added, ${r.expiring.length} expiring soon`); load(); };
  return (
    <div>
      {offline && <p className="text-amber-700 text-sm mb-2">Offline — showing last saved list</p>}
      <div className="flex gap-2 mb-3">
        <input className="flex-1" value={text} placeholder="Add item…" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button onClick={add}>Add</button><button className="!bg-indigo-600" onClick={suggest}>✨ Suggest</button>
      </div>
      {msg && <p className="text-sm text-indigo-700 mb-2">{msg}</p>}
      <ul className="space-y-2">
        {entries.map((e) => (
          <li key={e.id} className="flex items-center gap-3 p-3 border rounded-xl bg-white">
            <input type="checkbox" checked={e.checked} onChange={(ev) => toggle(e.id, ev.target.checked)} />
            <div className="flex-1">
              <div className={'font-medium ' + (e.checked ? 'line-through opacity-50' : '')}>{e.item?.name || e.customText}</div>
              <div className="text-xs opacity-70">{e.qty || ''} {e.unit || ''} {e.source ? `• ${e.source}` : ''}</div>
            </div>
          </li>
        ))}
        {!entries.length && <li className="opacity-60">List is empty.</li>}
      </ul>
    </div>
  );
}

function PantryTab() {
  const [lots, setLots] = useState<any[]>([]); const [f, setF] = useState({ name: '', qty: '1', unit: 'PIECE', expiryAt: '' });
  const [barcode, setBarcode] = useState(''); const [msg, setMsg] = useState('');
  const load = () => api('/inventory/overview').then(setLots).catch(() => {});
  useEffect(() => { load(); }, []);
  const add = async () => { await api('/inventory/lots', { method: 'POST', body: JSON.stringify({ ...f, qty: +f.qty, expiryAt: f.expiryAt || undefined }) }); setF({ ...f, name: '' }); load(); };
  const use1 = async (id: string) => { await api('/inventory/consume', { method: 'POST', body: JSON.stringify({ lotId: id, qty: 1 }) }); load(); };
  const lookup = async () => { const r = await api('/import/barcode/' + barcode); setF({ ...f, name: r.name, unit: r.unit }); setMsg(`Found: ${r.name} (${r.category})`); };
  const receipt = async (file?: File) => {
    if (!file) return; const fd = new FormData(); fd.append('file', file); fd.append('store', 'Receipt');
    try { const r = await api('/import/receipt', { method: 'POST', body: fd }); setMsg(`Imported ${r.imported} items from receipt`); load(); } catch (e: any) { setMsg(e.message); }
  };
  return (
    <div>
      <div className="p-3 bg-white border rounded-xl mb-3 space-y-2">
        <div className="flex gap-2 flex-wrap">
          <input placeholder="Item name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <input className="w-16" type="number" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
          <select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
          <input type="date" value={f.expiryAt} onChange={(e) => setF({ ...f, expiryAt: e.target.value })} />
          <button onClick={add}>Add stock</button>
        </div>
        <div className="flex gap-2 flex-wrap items-center text-sm">
          <input placeholder="Barcode (try 890123)" value={barcode} onChange={(e) => setBarcode(e.target.value)} />
          <button className="!bg-indigo-600" onClick={lookup}>Lookup</button>
          <label className="underline cursor-pointer">📄 Upload receipt<input type="file" accept="image/*" hidden onChange={(e) => receipt(e.target.files?.[0])} /></label>
        </div>
        {msg && <p className="text-sm text-indigo-700">{msg}</p>}
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        {lots.map((x) => {
          const dl = daysLeft(x.expiryAt);
          const badge = dl === null ? 'bg-gray-200' : dl < 0 ? 'bg-red-500 text-white' : dl <= 3 ? 'bg-amber-400' : 'bg-emerald-200';
          return (
            <div key={x.lotId} className="p-3 border rounded-xl bg-white">
              <div className="font-medium">{x.itemName}</div>
              <div className="text-sm opacity-70">{x.qty} {x.unit}</div>
              <div className="flex items-center justify-between mt-2">
                <span className={`px-2 py-1 text-xs rounded ${badge}`}>{dl === null ? 'No expiry' : dl < 0 ? 'Expired' : `${dl}d left`}</span>
                <button className="!py-0 text-sm" onClick={() => use1(x.lotId)}>Use 1</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RecipesTab() {
  const [rs, setRs] = useState<any[]>([]); const [title, setTitle] = useState(''); const [ing, setIng] = useState('Pasta, 200, G\nTomato, 2, PIECE'); const [msg, setMsg] = useState('');
  const load = () => api('/recipes').then(setRs).catch(() => {});
  useEffect(() => { load(); }, []);
  const save = async () => {
    const ingredients = ing.split('\n').filter(Boolean).map((l) => { const [name, qty, unit] = l.split(',').map((s) => s.trim()); return { name, qty: +qty || 1, unit }; });
    await api('/recipes', { method: 'POST', body: JSON.stringify({ title, ingredients }) }); setTitle(''); load();
  };
  const toList = async (id: string) => { const r = await api('/list/recipe/' + id, { method: 'POST' }); setMsg(`${r.added} missing ingredient(s) added to your list`); };
  return (
    <div>
      <div className="p-3 bg-white border rounded-xl mb-3 space-y-2">
        <input className="w-full" placeholder="Recipe title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea className="w-full" rows={3} value={ing} onChange={(e) => setIng(e.target.value)} />
        <p className="text-xs opacity-60">One ingredient per line: name, qty, unit</p>
        <button onClick={save}>Save recipe</button>
      </div>
      {msg && <p className="text-sm text-indigo-700 mb-2">{msg}</p>}
      {rs.map((r) => (
        <div key={r.id} className="p-3 border rounded-xl bg-white mb-2 flex items-center justify-between">
          <div><div className="font-medium">{r.title}</div><div className="text-xs opacity-70">{r.ingredients.map((i: any) => i.name).join(', ')}</div></div>
          <button onClick={() => toList(r.id)}>Add missing to list</button>
        </div>
      ))}
    </div>
  );
}

function Household() {
  const [h, setH] = useState<any>(null); const [email, setEmail] = useState(''); const [msg, setMsg] = useState('');
  const load = () => api('/households/me').then(setH).catch(() => {});
  useEffect(() => { load(); }, []);
  const invite = async () => { try { await api('/households/invite', { method: 'POST', body: JSON.stringify({ email }) }); setMsg('Added!'); setEmail(''); load(); } catch (e: any) { setMsg(e.message); } };
  return (
    <footer className="mt-8 p-3 border rounded-xl bg-white text-sm">
      <b>👨‍👩‍👧 {h?.name}</b> — {h?.members?.map((m: any) => m.user.name || m.user.email).join(', ')}
      <div className="flex gap-2 mt-2"><input placeholder="Family member's email (must be registered)" className="flex-1" value={email} onChange={(e) => setEmail(e.target.value)} /><button onClick={invite}>Invite</button></div>
      {msg && <p className="mt-1 text-indigo-700">{msg}</p>}
    </footer>
  );
}
