import { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate } from 'react-router-dom';
import { printVanTripSummary } from '../../lib/buildReceiptHtml';
import {
  useGetVanTripQuery, useGetSettlementQuery, useGetVanTripsQuery,
  useAddDailyRecordMutation, useAddRefillMutation, useUnloadTripMutation, useReopenTripMutation, useUpdateVanTripMutation, useUpdateLoadMutation, useDeleteLoadMutation,
  useDeleteVanTripMutation, useCreateTransferMutation,
} from '../../features/van-sales/vanSalesApi';
import { useGetProductsQuery } from '../../features/products/productsApi';
import { useTheme } from '../../contexts/ThemeContext';
import DatePicker from '../../components/DatePicker';

const fmt  = n => Number(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2 });
const fmtD = d => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const today = () => new Date().toISOString().slice(0, 10);

// ── Product Picker ─────────────────────────────────────────────────────────────

function ProductPicker({ value, onSelect, afterSelect }) {
  const [q, setQ]       = useState(value || '');
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState(null);
  const inputRef = useRef(null);
  const lastKey  = useRef(0);
  const scanBuf  = useRef('');
  const { data } = useGetProductsQuery({ active: 1, limit: 500 });
  const products = data?.data || [];

  const filtered = q.trim()
    ? products.filter(p =>
        p.name.toLowerCase().includes(q.toLowerCase()) ||
        (p.barcode && p.barcode.toLowerCase().includes(q.toLowerCase()))
      ).slice(0, 12)
    : products.slice(0, 10);

  useEffect(() => {
    const h = e => { if (inputRef.current && !inputRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  function openDropdown() {
    if (inputRef.current) setRect(inputRef.current.getBoundingClientRect());
    setOpen(true);
  }

  function pick(p) {
    setQ(p.name);
    setOpen(false);
    scanBuf.current = '';
    onSelect({ variant_name: p.name, unit_price: p.selling_price || 0, unit_cost: p.cost_price || 0 });
    afterSelect?.();
  }

  function handleKeyDown(e) {
    const now = Date.now();
    const gap = now - lastKey.current;
    lastKey.current = now;

    if (e.key === 'Enter') {
      e.preventDefault();
      const buf = scanBuf.current;
      scanBuf.current = '';
      if (buf.length > 2) {
        const match =
          products.find(p => p.barcode && p.barcode === buf) ||
          products.find(p => p.name.toLowerCase().includes(buf.toLowerCase()));
        if (match) { pick(match); return; }
      }
      if (filtered.length > 0) pick(filtered[0]);
      return;
    }

    if (e.key.length === 1) {
      if (gap < 80) scanBuf.current += e.key;
      else scanBuf.current = e.key;
    }
  }

  return (
    <div ref={inputRef}>
      <input value={q}
        onChange={e => { setQ(e.target.value); openDropdown(); onSelect({ variant_name: e.target.value }); }}
        onFocus={openDropdown}
        onKeyDown={handleKeyDown}
        placeholder="Search product or scan barcode…"
        className="w-full border border-slate-200 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
      />
      {open && filtered.length > 0 && rect && createPortal(
        <div style={{ position: 'fixed', top: rect.bottom + 4, left: rect.left, width: rect.width, zIndex: 9999 }}
          className="bg-white border border-slate-200 rounded-xl shadow-2xl max-h-52 overflow-y-auto">
          {filtered.map(p => (
            <button key={p.id} type="button" onMouseDown={() => pick(p)}
              className="w-full text-left px-3 py-2.5 text-sm hover:bg-blue-50 flex items-center justify-between gap-2">
              <span className="font-medium text-slate-800 truncate">{p.name}</span>
              <span className="text-xs text-slate-400 shrink-0">Rs.{fmt(p.selling_price)}</span>
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}

// ── Daily Modal ────────────────────────────────────────────────────────────────

function DailyModal({ tripId, existing, onClose }) {
  const init = existing || {};
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [date, setDate]         = useState(init.date || today());
  const [handover, setHandover] = useState(init.cash_handover ?? '');
  const [notes, setNotes]       = useState(init.notes || '');
  const [err, setErr]           = useState('');
  const [save, { isLoading }]   = useAddDailyRecordMutation();

  async function handleSubmit(e) {
    e.preventDefault(); setErr('');
    try {
      await save({ id: tripId, date, advance_given: 0, cash_handover: handover || 0, notes }).unwrap();
      onClose();
    } catch (ex) { setErr(ex?.data?.error || 'Failed to save'); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="bg-gradient-to-r from-blue-600 to-blue-500 px-6 py-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-white text-lg">{existing ? 'Edit Record' : 'Daily Record'}</h2>
              <p className="text-blue-100 text-xs mt-0.5">Record daily cash handover</p>
            </div>
            <button onClick={onClose} className="text-white/70 hover:text-white text-2xl font-bold leading-none w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10">&times;</button>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {err && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{err}</p>}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Date *</label>
            <DatePicker value={date} onChange={v => setDate(v)} isDark={isDark} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Cash In (Rs.)</label>
            <input type="number" value={handover} onChange={e => setHandover(e.target.value)}
              onFocus={e => e.target.select()}
              min="0" step="0.01" placeholder="0.00"
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none text-right tabular-nums" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Notes</label>
            <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional note…"
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={isLoading}
              className="flex-1 px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 disabled:opacity-60">
              {isLoading ? 'Saving…' : 'Save Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Refill Modal ───────────────────────────────────────────────────────────────

const EMPTY_ITEM = { variant_name: '', quantity: '', unit_price: '', unit_cost: '' };

function RefillModal({ tripId, existingItems: seedItems, onClose }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [date, setDate]   = useState(today());
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState(
    seedItems.length
      ? seedItems.map(v => ({ variant_name: v.variant_name, quantity: '', unit_price: v.unit_price || '', unit_cost: v.unit_cost || '' }))
      : [{ ...EMPTY_ITEM }]
  );
  const [err, setErr]         = useState('');
  const [save, { isLoading }] = useAddRefillMutation();
  const qtyRefs = useRef([]);

  const { data: productsData } = useGetProductsQuery({ active: 1, limit: 500 });
  const stockMap = useMemo(() => {
    const m = {};
    for (const p of productsData?.data || []) m[p.name] = parseFloat(p.stock_qty) || 0;
    return m;
  }, [productsData]);

  function setItem(i, k, v) { setItems(prev => prev.map((x, idx) => idx === i ? { ...x, [k]: v } : x)); }
  function setItemFromProduct(i, p) { setItems(prev => prev.map((x, idx) => idx === i ? { ...x, ...p } : x)); }

  const overStockItems = items.filter(x => {
    if (!x.variant_name?.trim() || !x.quantity) return false;
    const avail = stockMap[x.variant_name];
    return avail !== undefined && Number(x.quantity) > avail;
  });

  async function handleSubmit(e) {
    e.preventDefault(); setErr('');
    const valid = items.filter(x => x.variant_name?.trim() && x.quantity);
    if (!valid.length) return setErr('Add at least one item');
    try {
      await save({ id: tripId, date, notes, items: valid }).unwrap();
      onClose();
    } catch (ex) { setErr(ex?.data?.error || 'Failed to save'); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-5 shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-white text-lg">Add Refill</h2>
              <p className="text-amber-100 text-xs mt-0.5">Record additional stock loaded to van</p>
            </div>
            <button onClick={onClose} className="text-white/70 hover:text-white text-2xl font-bold leading-none w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10">&times;</button>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1">
            {err && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{err}</p>}
            {overStockItems.length > 0 && (
              <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                <p className="text-xs font-bold text-red-600 mb-1">⚠ Insufficient warehouse stock:</p>
                {overStockItems.map(x => (
                  <p key={x.variant_name} className="text-xs text-red-500">
                    {x.variant_name}: requested <strong>{x.quantity}</strong>, available <strong>{stockMap[x.variant_name] ?? 0}</strong>
                  </p>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Date *</label>
                <DatePicker value={date} onChange={v => setDate(v)} isDark={isDark} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Notes</label>
                <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional…"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Items</span>
                <button type="button" onClick={() => setItems(p => [...p, { ...EMPTY_ITEM }])}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
                  Add Row
                </button>
              </div>
              <div className="grid grid-cols-[1fr_110px_120px_28px] gap-2 text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2 px-1">
                <span>Product / Variant</span><span className="text-right">Qty (Avail)</span><span className="text-right">Selling Price</span><span></span>
              </div>
              <div className="space-y-2">
                {items.map((item, i) => {
                  const avail = item.variant_name ? stockMap[item.variant_name] : undefined;
                  const over  = avail !== undefined && Number(item.quantity) > avail;
                  return (
                    <div key={i} className={`grid grid-cols-[1fr_110px_120px_28px] gap-2 items-center rounded-xl px-2 py-1 ${over ? 'bg-red-50' : ''}`}>
                      <ProductPicker value={item.variant_name} onSelect={p => setItemFromProduct(i, p)}
                        afterSelect={() => qtyRefs.current[i]?.focus()} />
                      <div className="flex flex-col items-end gap-0.5">
                        <input ref={el => qtyRefs.current[i] = el}
                          type="number" value={item.quantity} onChange={e => setItem(i, 'quantity', e.target.value)}
                          min="0" placeholder="0"
                          className={`w-full border rounded-lg px-2 py-1.5 text-sm focus:ring-2 outline-none text-right ${over ? 'border-red-400 focus:ring-red-400 bg-red-50 text-red-700' : 'border-slate-200 focus:ring-blue-500'}`} />
                        {avail !== undefined && (
                          <span className={`text-[10px] tabular-nums font-medium ${over ? 'text-red-500' : 'text-slate-400'}`}>
                            avail: {avail}
                          </span>
                        )}
                      </div>
                      <input type="number" value={item.unit_price} onChange={e => setItem(i, 'unit_price', e.target.value)}
                        min="0" step="0.01" placeholder="0.00" className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none text-right" />
                      {items.length > 1
                        ? <button type="button" onClick={() => setItems(p => p.filter((_, idx) => idx !== i))}
                            className="text-slate-300 hover:text-red-500 font-bold text-xl leading-none">&times;</button>
                        : <span />}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2 shrink-0">
            <button type="button" onClick={onClose} className="px-5 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={isLoading}
              className="px-6 py-2.5 bg-amber-500 text-white text-sm font-semibold rounded-xl hover:bg-amber-600 disabled:opacity-60">
              {isLoading ? 'Saving…' : 'Save Refill'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Unload Modal ───────────────────────────────────────────────────────────────

function UnloadModal({ trip, onClose, onDone }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const variantNames = [...new Set(
    (trip.loads || []).flatMap(l => (l.items || []).map(i => i.variant_name))
  )];
  const [date, setDate]         = useState(today());
  const [items, setItems]       = useState(variantNames.map(v => ({ variant_name: v, qty_returned: '', qty_damaged: '', qty_carry_forward: '' })));
  const [err, setErr]           = useState('');
  const [unload, { isLoading }] = useUnloadTripMutation();

  function setField(i, k, v) { setItems(prev => prev.map((x, idx) => idx === i ? { ...x, [k]: v } : x)); }

  async function handleSubmit(e) {
    e.preventDefault(); setErr('');
    const valid = items.filter(x => x.qty_returned !== '' || x.qty_carry_forward !== '');
    if (!valid.length) return setErr('Enter at least one returned or carry-forward quantity');
    try {
      await unload({ id: trip.id, date, items: valid }).unwrap();
      onDone();
    } catch (ex) { setErr(ex?.data?.error || 'Failed to unload'); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="bg-gradient-to-r from-red-600 to-rose-500 px-6 py-5 shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-white text-lg">Unload Van</h2>
              <p className="text-red-100 text-xs mt-0.5">Record returned stock & close this trip</p>
            </div>
            <button onClick={onClose} className="text-white/70 hover:text-white text-2xl font-bold leading-none w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10">&times;</button>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1">
            {err && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{err}</p>}
            <div className="flex items-start gap-3 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3">
              <svg className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126z"/>
              </svg>
              <p className="text-xs text-amber-700">Enter <strong>Returned</strong> qty for items going back to warehouse. Use <strong className="text-cyan-700">Keep in Freezer</strong> for items staying in the van for the next trip.</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Unload Date *</label>
              <DatePicker value={date} onChange={v => setDate(v)} isDark={isDark} />
            </div>
            <div className="space-y-2">
              <div className="grid grid-cols-[1fr_100px_80px_100px] gap-2 text-xs font-semibold uppercase tracking-wide px-1">
                <span className="text-slate-400">Variant</span>
                <span className="text-right text-green-600">↩ To Warehouse</span>
                <span className="text-right text-red-400">Damaged</span>
                <span className="text-right text-cyan-600">🧊 Freezer</span>
              </div>
              {items.map((item, i) => (
                <div key={i} className="grid grid-cols-[1fr_100px_80px_100px] gap-2 items-center bg-slate-50 rounded-xl px-3 py-2">
                  <span className="text-sm font-medium text-slate-700 truncate">{item.variant_name}</span>
                  <input type="number" value={item.qty_returned} onChange={e => setField(i, 'qty_returned', e.target.value)}
                    min="0" placeholder="0"
                    className="border-2 border-green-300 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-green-400 outline-none text-right bg-green-50 text-green-700 font-semibold" />
                  <input type="number" value={item.qty_damaged} onChange={e => setField(i, 'qty_damaged', e.target.value)}
                    min="0" placeholder="0"
                    className="border border-red-100 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-red-400 outline-none text-right bg-white text-red-600" />
                  <input type="number" value={item.qty_carry_forward} onChange={e => setField(i, 'qty_carry_forward', e.target.value)}
                    min="0" placeholder="0"
                    className="border border-cyan-200 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-cyan-400 outline-none text-right bg-cyan-50 text-cyan-700 font-semibold" />
                </div>
              ))}
            </div>
            <p className="text-[11px] text-cyan-600 bg-cyan-50 border border-cyan-100 rounded-lg px-3 py-2">
              🧊 Items in <strong>Freezer</strong> will appear in the next trip for this van — no warehouse return.
            </p>
          </div>
          <div className="px-6 py-4 border-t border-slate-100 flex gap-2 shrink-0">
            <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={isLoading}
              className="flex-1 px-5 py-2.5 bg-red-600 text-white text-sm font-semibold rounded-xl hover:bg-red-700 disabled:opacity-60">
              {isLoading ? 'Processing…' : 'Confirm & Close Trip'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Tab: Stock ─────────────────────────────────────────────────────────────────

function StockTab({ trip, onEditLoad, onDeleteLoad }) {
  const variantMap = {};
  for (const load of trip.loads || []) {
    for (const item of load.items || []) {
      const k = item.variant_name;
      if (!variantMap[k]) variantMap[k] = { initial: 0, refills: 0, transfers_in: 0, from_freezer: 0, unit_price: Number(item.unit_price) };
      if (load.type === 'initial')         variantMap[k].initial += item.quantity;
      else if (load.type === 'transfer')   variantMap[k].transfers_in += item.quantity;
      else if (load.type === 'carry_forward') variantMap[k].from_freezer += item.quantity;
      else                                 variantMap[k].refills += item.quantity;
    }
  }
  const transferOutMap = {};
  for (const tr of trip.transfer_outs || []) {
    for (const item of tr.items || []) {
      transferOutMap[item.variant_name] = (transferOutMap[item.variant_name] || 0) + item.quantity;
    }
  }
  const returnMap = {};
  const damageMap = {};
  for (const u of trip.unload_items || []) {
    returnMap[u.variant_name] = (returnMap[u.variant_name] || 0) + u.qty_returned;
    damageMap[u.variant_name] = (damageMap[u.variant_name] || 0) + (u.qty_damaged || 0);
  }

  const carryFwdMap = {};
  for (const u of trip.unload_items || []) {
    if (u.qty_carry_forward) carryFwdMap[u.variant_name] = (carryFwdMap[u.variant_name] || 0) + u.qty_carry_forward;
  }

  const rows = Object.entries(variantMap).map(([name, d]) => {
    const total          = d.initial + d.refills + d.transfers_in + d.from_freezer;
    const returned       = returnMap[name] ?? null;
    const damaged        = damageMap[name] ?? null;
    const transferred    = transferOutMap[name] || 0;
    const carried_forward = carryFwdMap[name] || 0;
    const sold           = returned !== null ? Math.max(0, total - returned - (damaged || 0) - transferred - carried_forward) : null;
    return { name, initial: d.initial, refills: d.refills, transfers_in: d.transfers_in, from_freezer: d.from_freezer, total, returned, damaged, transferred, carried_forward, sold, unit_price: d.unit_price };
  });

  const totalTransferOut = Object.values(transferOutMap).reduce((s, v) => s + v, 0);
  const totalCarryFwd    = Object.values(carryFwdMap).reduce((s, v) => s + v, 0);
  const totalSold = rows.reduce((s, r) => s + (r.sold ?? 0), 0);
  const hasTransfers = (trip.transfer_outs || []).length > 0 || rows.some(r => r.transfers_in > 0);
  const hasFreezer   = rows.some(r => r.from_freezer > 0 || r.carried_forward > 0);

  return (
    <div className="space-y-5">
      {rows.length > 0 && (
        <div className={`grid gap-3 grid-cols-2 sm:grid-cols-${hasTransfers || hasFreezer ? '4' : '3'}`}>
          <div className="bg-blue-600 rounded-xl p-3 text-center">
            <div className="text-xl font-bold text-white tabular-nums">{rows.reduce((s, r) => s + r.total, 0)}</div>
            <div className="text-xs text-blue-200 mt-0.5">Total Loaded</div>
          </div>
          <div className="bg-emerald-500 rounded-xl p-3 text-center">
            <div className="text-xl font-bold text-white tabular-nums">{totalSold || '—'}</div>
            <div className="text-xs text-emerald-100 mt-0.5">Units Sold</div>
          </div>
          {hasTransfers && (
            <div className="bg-purple-600 rounded-xl p-3 text-center">
              <div className="text-xl font-bold text-white tabular-nums">{totalTransferOut || '—'}</div>
              <div className="text-xs text-purple-200 mt-0.5">Transferred Out</div>
            </div>
          )}
          {hasFreezer && (
            <div className="bg-cyan-600 rounded-xl p-3 text-center">
              <div className="text-xl font-bold text-white tabular-nums">{totalCarryFwd || '—'}</div>
              <div className="text-xs text-cyan-200 mt-0.5">🧊 In Freezer</div>
            </div>
          )}
          <div className="bg-slate-700 rounded-xl p-3 text-center">
            <div className="text-xl font-bold text-white tabular-nums">{rows.reduce((s, r) => s + (r.returned ?? 0), 0) || '—'}</div>
            <div className="text-xs text-slate-400 mt-0.5">Returned</div>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl overflow-hidden border border-slate-200">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="bg-slate-800 text-xs font-semibold text-slate-300 uppercase tracking-wide">
              <th className="text-left px-4 py-3">Variant</th>
              <th className="text-right px-4 py-3">Initial</th>
              <th className="text-right px-4 py-3">Refills</th>
              {hasFreezer   && <th className="text-right px-4 py-3 text-cyan-400">🧊 Freezer</th>}
              {hasTransfers && <th className="text-right px-4 py-3 text-purple-400">Xfr In</th>}
              <th className="text-right px-4 py-3">Total</th>
              {hasTransfers && <th className="text-right px-4 py-3 text-purple-400">Xfr Out</th>}
              {hasFreezer   && <th className="text-right px-4 py-3 text-cyan-400">In Freezer</th>}
              <th className="text-right px-4 py-3">Returned</th>
              <th className="text-right px-4 py-3 text-red-400">Damaged</th>
              <th className="text-right px-4 py-3 text-blue-400">Sold</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {rows.map(r => (
              <tr key={r.name} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-semibold text-slate-800">{r.name}</td>
                <td className="px-4 py-3 text-right text-slate-500">{r.initial}</td>
                <td className="px-4 py-3 text-right text-amber-600 font-medium">{r.refills || '—'}</td>
                {hasFreezer   && <td className="px-4 py-3 text-right text-cyan-600 font-medium">{r.from_freezer || '—'}</td>}
                {hasTransfers && <td className="px-4 py-3 text-right text-purple-500 font-medium">{r.transfers_in || '—'}</td>}
                <td className="px-4 py-3 text-right font-bold text-slate-700">{r.total}</td>
                {hasTransfers && <td className="px-4 py-3 text-right text-purple-600 font-medium">{r.transferred || '—'}</td>}
                {hasFreezer   && <td className="px-4 py-3 text-right text-cyan-600 font-medium">{r.carried_forward || '—'}</td>}
                <td className="px-4 py-3 text-right text-slate-400">{r.returned ?? '—'}</td>
                <td className="px-4 py-3 text-right text-red-500 font-medium">{r.damaged || '—'}</td>
                <td className="px-4 py-3 text-right font-bold text-blue-600">{r.sold ?? '—'}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={9} className="px-4 py-10 text-center text-slate-400 text-xs">No items loaded yet</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {(trip.loads || []).length > 0 && (
        <div>
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3">Load History</h3>
          <div className="space-y-2">
            {(trip.loads || []).map(load => (
              <div key={load.id} className="border border-slate-100 rounded-xl p-4">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                      load.type === 'initial'       ? 'bg-blue-600 text-white' :
                      load.type === 'transfer'      ? 'bg-purple-600 text-white' :
                      load.type === 'carry_forward' ? 'bg-cyan-600 text-white' :
                      'bg-amber-500 text-white'
                    }`}>
                      {load.type === 'initial' ? 'Initial Load' : load.type === 'transfer' ? 'Transfer In' : load.type === 'carry_forward' ? '🧊 From Freezer' : 'Refill'}
                    </span>
                    <span className="text-sm text-slate-500">{fmtD(load.date)}</span>
                    {load.notes && <span className="text-xs text-slate-400 ml-1">{load.notes}</span>}
                  </div>
                  {(onEditLoad || onDeleteLoad) && load.type !== 'transfer' && load.type !== 'carry_forward' && (
                    <div className="flex items-center gap-1.5">
                      {onEditLoad && (
                        <button onClick={() => onEditLoad(load)}
                          className="flex items-center gap-1.5 text-xs px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-semibold transition-colors">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                          Edit
                        </button>
                      )}
                      {onDeleteLoad && (
                        <button onClick={() => onDeleteLoad(load)}
                          className="flex items-center gap-1.5 text-xs px-3 py-1.5 bg-red-500 text-white rounded-lg hover:bg-red-600 font-semibold transition-colors">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                          Delete
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {(load.items || []).map((item, i) => (
                    <span key={i} className="text-xs bg-slate-50 border border-slate-100 rounded-lg px-3 py-1.5">
                      <span className="font-semibold text-slate-700">{item.variant_name}</span>
                      <span className="text-slate-400 ml-1.5">× {item.quantity}</span>
                      {item.unit_price > 0 && <span className="text-slate-300 ml-1.5">@ Rs.{fmt(item.unit_price)}</span>}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(trip.transfer_outs || []).length > 0 && (
        <div>
          <h3 className="text-xs font-bold text-purple-500 uppercase tracking-wide mb-3">Transferred Out</h3>
          <div className="space-y-2">
            {trip.transfer_outs.map(tr => (
              <div key={tr.id} className="border border-purple-100 bg-purple-50/50 rounded-xl p-4">
                <div className="flex items-center gap-2 mb-2.5">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-purple-600 text-white">Transfer Out</span>
                  <span className="text-sm text-slate-500">{fmtD(tr.date)}</span>
                  <span className="text-xs text-slate-400">→ Trip #{tr.to_trip_id}</span>
                  {tr.notes && <span className="text-xs text-slate-400 ml-1">{tr.notes}</span>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {(tr.items || []).map((item, i) => (
                    <span key={i} className="text-xs bg-white border border-purple-100 rounded-lg px-3 py-1.5">
                      <span className="font-semibold text-purple-700">{item.variant_name}</span>
                      <span className="text-purple-400 ml-1.5">× {item.quantity}</span>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Tab: Daily ─────────────────────────────────────────────────────────────────

function DailyTab({ trip, onAdd, onEdit }) {
  const records       = trip.daily_records || [];
  const totalHandover = records.reduce((s, r) => s + Number(r.cash_handover), 0);

  return (
    <div className="space-y-4">
      {records.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-slate-700 rounded-xl p-3 text-center">
            <div className="text-xl font-bold text-white tabular-nums">{records.length}</div>
            <div className="text-xs text-slate-400 mt-0.5">Days Recorded</div>
          </div>
          <div className="bg-emerald-500 rounded-xl p-3 text-center">
            <div className="text-sm font-bold text-white tabular-nums">{fmt(totalHandover)}</div>
            <div className="text-xs text-emerald-100 mt-0.5">Total Cash In</div>
          </div>
        </div>
      )}

      {records.length === 0 ? (
        <div className="text-center py-14 text-slate-400">
          <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-3">
            <svg className="w-5 h-5 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
            </svg>
          </div>
          <p className="text-sm font-medium text-slate-500">No daily records yet</p>
          {trip.status === 'active' && <p className="text-xs mt-1">Add today's cash handover</p>}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl overflow-hidden border border-slate-200">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="bg-slate-800 text-xs font-semibold text-slate-300 uppercase tracking-wide">
                <th className="text-left px-4 py-3">Date</th>
                <th className="text-right px-4 py-3">Cash In</th>
                <th className="text-left px-4 py-3">Notes</th>
                {trip.status === 'active' && <th className="px-4 py-3 w-12"></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {records.map(r => {
                return (
                  <tr key={r.id} className="hover:bg-slate-50/50">
                    <td className="px-4 py-3 font-medium text-slate-700">{fmtD(r.date)}</td>
                    <td className="px-4 py-3 text-right text-green-600 font-medium">{fmt(r.cash_handover)}</td>
                    <td className="px-4 py-3 text-slate-400 text-xs">{r.notes || '—'}</td>
                    {trip.status === 'active' && (
                      <td className="px-4 py-3">
                        <button onClick={() => onEdit(r)} className="text-xs text-slate-400 hover:text-blue-600 font-medium hover:underline">Edit</button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-bold text-slate-700 text-sm border-t-2 border-slate-200">
                <td className="px-4 py-3">Total</td>
                <td className="px-4 py-3 text-right text-green-700">{fmt(totalHandover)}</td>
                <td colSpan={trip.status === 'active' ? 2 : 1}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {trip.status === 'active' && (
        <button onClick={onAdd}
          className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl transition-colors w-1/2 justify-center shadow-sm mx-auto">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
          Add Daily Record
        </button>
      )}
    </div>
  );
}

// ── Tab: Settlement ────────────────────────────────────────────────────────────

function SettlementTab({ tripId }) {
  const { data: s, isLoading, error } = useGetSettlementQuery(tripId);

  if (isLoading) return <div className="text-center py-14 text-slate-400 text-sm">Loading settlement…</div>;
  if (error)     return <div className="text-center py-14 text-red-500 text-sm">{error?.data?.error || 'Failed to load'}</div>;
  if (!s)        return null;

  const balanceOwed = s.balance >= 0;

  return (
    <div className="space-y-5">
      {/* Financial summary cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="bg-blue-600 text-white rounded-xl p-4">
          <div className="text-xs font-semibold text-blue-200 uppercase tracking-wide mb-1">Gross Sales</div>
          <div className="text-lg font-bold tabular-nums">Rs. {fmt(s.gross_sales)}</div>
        </div>
        <div className="bg-green-50 border border-green-100 rounded-xl p-4">
          <div className="text-xs font-semibold text-green-500 uppercase tracking-wide mb-1">Cash Collected</div>
          <div className="text-lg font-bold text-green-700 tabular-nums">Rs. {fmt(s.total_cash)}</div>
        </div>
        <div className={`rounded-xl p-4 border ${balanceOwed ? 'bg-red-50 border-red-100' : 'bg-emerald-50 border-emerald-100'}`}>
          <div className={`text-xs font-semibold uppercase tracking-wide mb-1 ${balanceOwed ? 'text-red-400' : 'text-emerald-500'}`}>
            {balanceOwed ? 'Variance' : 'Owed to Driver'}
          </div>
          <div className={`text-lg font-bold tabular-nums ${balanceOwed ? 'text-red-700' : 'text-emerald-700'}`}>
            Rs. {fmt(Math.abs(s.balance))}
          </div>
        </div>
      </div>

      {/* Variants table */}
      {(() => {
        const hasCF = s.variants.some(v => v.carried_forward > 0);
        return (
          <div className="overflow-x-auto rounded-xl overflow-hidden border border-slate-200">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="bg-slate-800 text-xs font-semibold text-slate-300 uppercase tracking-wide">
                  <th className="text-left px-4 py-3">Variant</th>
                  <th className="text-right px-4 py-3">Loaded</th>
                  <th className="text-right px-4 py-3">Returned</th>
                  <th className="text-right px-4 py-3 text-red-400">Damaged</th>
                  {hasCF && <th className="text-right px-4 py-3 text-cyan-400">🧊 Freezer</th>}
                  <th className="text-right px-4 py-3">Sold</th>
                  <th className="text-right px-4 py-3">Unit Price</th>
                  <th className="text-right px-4 py-3 text-blue-400">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {s.variants.map(v => (
                  <tr key={v.name} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-800">{v.name}</td>
                    <td className="px-4 py-3 text-right text-slate-500">{v.loaded}</td>
                    <td className="px-4 py-3 text-right text-slate-400">{v.returned}</td>
                    <td className="px-4 py-3 text-right text-red-500 font-medium">{v.damaged || '—'}</td>
                    {hasCF && <td className="px-4 py-3 text-right text-cyan-600 font-medium">{v.carried_forward || '—'}</td>}
                    <td className="px-4 py-3 text-right font-bold text-blue-600">{v.sold}</td>
                    <td className="px-4 py-3 text-right text-slate-500">{fmt(v.unit_price)}</td>
                    <td className="px-4 py-3 text-right font-bold text-slate-800">{fmt(v.sales_value)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold text-slate-700 border-t-2 border-slate-200">
                  <td className="px-4 py-3" colSpan={hasCF ? 7 : 6}>Total</td>
                  <td className="px-4 py-3 text-right text-blue-700">{fmt(s.gross_sales)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        );
      })()}
    </div>
  );
}

// ── Trip Summary Modal ─────────────────────────────────────────────────────────

const API_BASE_VS = typeof window !== 'undefined' ? (window.__RUNTIME_CONFIG__?.API_URL || 'http://localhost:8000') : 'http://localhost:8000';

function TripSummaryModal({ trip, onClose }) {
  const { data: s, isLoading } = useGetSettlementQuery(trip.id);
  const [info, setInfo]        = useState(null);
  const [printing, setPrinting] = useState(false);
  const dailyRecords = trip.daily_records || [];
  const totalCash    = dailyRecords.reduce((sum, r) => sum + Number(r.cash_handover), 0);
  const balanceOwed  = (s?.balance ?? 0) >= 0;

  useEffect(() => {
    fetch(`${API_BASE_VS}/api/settings/public`)
      .then(r => r.json()).then(setInfo).catch(() => {});
  }, []);

  async function handlePrint() {
    if (!s || printing) return;
    setPrinting(true);
    await printVanTripSummary(trip, s, info);
    setPrinting(false);
  }

  return createPortal(
    <>
      {/* ── Screen modal ── */}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:hidden">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
          <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-6 py-5 shrink-0 flex items-center justify-between">
            <div>
              <h2 className="font-bold text-white text-lg">Trip Summary</h2>
              <p className="text-slate-300 text-xs mt-0.5">
                {trip.driver_name} · {trip.vehicle_no || '—'} · {fmtD(trip.start_date)}{trip.end_date ? ` – ${fmtD(trip.end_date)}` : ''}
              </p>
            </div>
            <button onClick={onClose} className="text-white/70 hover:text-white text-2xl font-bold w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10">&times;</button>
          </div>

          <div className="overflow-y-auto flex-1 p-6 space-y-5">
            {isLoading ? (
              <div className="text-center py-10 text-slate-400 text-sm">Loading…</div>
            ) : s ? (
              <>
                {/* Financial cards */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-blue-600 text-white rounded-xl p-4 text-center">
                    <div className="text-xs font-semibold text-blue-200 uppercase tracking-wide mb-1">Gross Sales</div>
                    <div className="text-lg font-bold tabular-nums">Rs. {fmt(s.gross_sales)}</div>
                  </div>
                  <div className="bg-green-50 border border-green-100 rounded-xl p-4 text-center">
                    <div className="text-xs font-semibold text-green-500 uppercase tracking-wide mb-1">Cash Collected</div>
                    <div className="text-lg font-bold text-green-700 tabular-nums">Rs. {fmt(s.total_cash)}</div>
                  </div>
                  <div className={`rounded-xl p-4 border text-center ${balanceOwed ? 'bg-red-50 border-red-100' : 'bg-emerald-50 border-emerald-100'}`}>
                    <div className={`text-xs font-semibold uppercase tracking-wide mb-1 ${balanceOwed ? 'text-red-400' : 'text-emerald-500'}`}>
                      {balanceOwed ? 'Variance' : 'Owed to Driver'}
                    </div>
                    <div className={`text-lg font-bold tabular-nums ${balanceOwed ? 'text-red-700' : 'text-emerald-700'}`}>
                      Rs. {fmt(Math.abs(s.balance))}
                    </div>
                  </div>
                </div>

                {/* Stock table */}
                <div>
                  <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Stock Summary</h3>
                  <div className="overflow-x-auto rounded-xl overflow-hidden border border-slate-200">
                    <table className="w-full text-sm tabular-nums">
                      <thead>
                        <tr className="bg-slate-800 text-xs font-semibold text-slate-300 uppercase tracking-wide">
                          <th className="text-left px-4 py-3">Variant</th>
                          <th className="text-right px-4 py-3">Loaded</th>
                          <th className="text-right px-4 py-3">Returned</th>
                          <th className="text-right px-4 py-3 text-red-400">Damaged</th>
                          <th className="text-right px-4 py-3">Sold</th>
                          <th className="text-right px-4 py-3">Unit Price</th>
                          <th className="text-right px-4 py-3 text-blue-400">Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {s.variants.map(v => (
                          <tr key={v.name}>
                            <td className="px-4 py-3 font-semibold text-slate-800">{v.name}</td>
                            <td className="px-4 py-3 text-right text-slate-500">{v.loaded}</td>
                            <td className="px-4 py-3 text-right text-slate-400">{v.returned}</td>
                            <td className="px-4 py-3 text-right text-red-500">{v.damaged || '—'}</td>
                            <td className="px-4 py-3 text-right font-bold text-blue-600">{v.sold}</td>
                            <td className="px-4 py-3 text-right text-slate-500">{fmt(v.unit_price)}</td>
                            <td className="px-4 py-3 text-right font-bold text-slate-800">{fmt(v.sales_value)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-100 font-bold text-slate-700 border-t-2 border-slate-200">
                          <td className="px-4 py-3" colSpan={6}>Total</td>
                          <td className="px-4 py-3 text-right text-blue-700">{fmt(s.gross_sales)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                {/* Daily records */}
                {dailyRecords.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Daily Cash Collections</h3>
                    <div className="overflow-hidden rounded-xl border border-slate-200">
                      <table className="w-full text-sm tabular-nums">
                        <thead>
                          <tr className="bg-slate-800 text-xs font-semibold text-slate-300 uppercase tracking-wide">
                            <th className="text-left px-4 py-3">Date</th>
                            <th className="text-right px-4 py-3">Cash In</th>
                            <th className="text-left px-4 py-3">Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {dailyRecords.map(r => (
                            <tr key={r.id}>
                              <td className="px-4 py-3 font-medium text-slate-700">{fmtD(r.date)}</td>
                              <td className="px-4 py-3 text-right text-green-600 font-semibold">Rs. {fmt(r.cash_handover)}</td>
                              <td className="px-4 py-3 text-slate-400 text-xs">{r.notes || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-100 font-bold text-slate-700 border-t-2 border-slate-200">
                            <td className="px-4 py-3">Total</td>
                            <td className="px-4 py-3 text-right text-green-700">Rs. {fmt(totalCash)}</td>
                            <td></td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )}
              </>
            ) : null}
          </div>

          <div className="px-6 py-4 border-t border-slate-100 flex gap-2 shrink-0">
            <button onClick={onClose}
              className="flex-1 px-4 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">
              Close
            </button>
            <button onClick={handlePrint} disabled={printing || !s}
              className="flex-1 px-4 py-2.5 bg-slate-800 text-white text-sm font-semibold rounded-xl hover:bg-slate-900 disabled:opacity-60 flex items-center justify-center gap-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4H7v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/>
              </svg>
              {printing ? 'Printing…' : 'Print Summary'}
            </button>
          </div>
        </div>
      </div>
    </>,
    document.body
  );
}

// ── Main ───────────────────────────────────────────────────────────────────────

const TABS = [
  {
    key: 'stock', label: 'Stock',
    icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10"/></svg>,
  },
  {
    key: 'daily', label: 'Daily Records',
    icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>,
  },
  {
    key: 'settlement', label: 'Settlement',
    icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>,
  },
];

function EditLoadModal({ load, existingItems, onClose, onSave }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [date, setDate]   = useState(load.date || today());
  const [notes, setNotes] = useState(load.notes || '');
  const [items, setItems] = useState(
    (load.items || []).length
      ? load.items.map(i => ({ variant_name: i.variant_name, quantity: String(i.quantity), unit_price: String(i.unit_price || ''), unit_cost: String(i.unit_cost || '') }))
      : [{ ...EMPTY_ITEM }]
  );
  const [err, setErr]   = useState('');
  const [saving, setSaving] = useState(false);
  const qtyRefs = useRef([]);

  function setItem(i, k, v) { setItems(prev => prev.map((x, idx) => idx === i ? { ...x, [k]: v } : x)); }
  function setItemFromProduct(i, p) { setItems(prev => prev.map((x, idx) => idx === i ? { ...x, ...p } : x)); }

  async function handleSubmit(e) {
    e.preventDefault(); setErr(''); setSaving(true);
    const valid = items.filter(x => x.variant_name?.trim() && x.quantity);
    if (!valid.length) { setErr('Add at least one item'); setSaving(false); return; }
    try { await onSave({ date, notes, items: valid }); onClose(); }
    catch (ex) { setErr(ex?.data?.error || 'Failed to save'); setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="bg-gradient-to-r from-blue-600 to-blue-700 px-6 py-5 shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-white text-lg">Edit {load.type === 'initial' ? 'Initial Load' : 'Refill'}</h2>
              <p className="text-blue-200 text-xs mt-0.5">Adjust items — stock will be recalculated</p>
            </div>
            <button onClick={onClose} className="text-white/70 hover:text-white text-2xl font-bold leading-none w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10">&times;</button>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1">
            {err && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{err}</p>}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Date *</label>
                <DatePicker value={date} onChange={v => setDate(v)} isDark={isDark} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Notes</label>
                <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional…"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Items</span>
                <button type="button" onClick={() => setItems(p => [...p, { ...EMPTY_ITEM }])}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
                  Add Row
                </button>
              </div>
              <div className="grid grid-cols-[1fr_90px_130px_28px] gap-2 text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2 px-1">
                <span>Product / Variant</span><span className="text-right">Qty</span><span className="text-right">Selling Price</span><span></span>
              </div>
              <div className="space-y-2">
                {items.map((item, i) => (
                  <div key={i} className="grid grid-cols-[1fr_90px_130px_28px] gap-2 items-center">
                    <ProductPicker value={item.variant_name} onSelect={p => setItemFromProduct(i, p)}
                      afterSelect={() => qtyRefs.current[i]?.focus()} />
                    <input ref={el => qtyRefs.current[i] = el}
                      type="number" value={item.quantity} onChange={e => setItem(i, 'quantity', e.target.value)}
                      min="0" placeholder="0" className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none text-right" />
                    <input type="number" value={item.unit_price} onChange={e => setItem(i, 'unit_price', e.target.value)}
                      min="0" step="0.01" placeholder="0.00" className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none text-right" />
                    {items.length > 1
                      ? <button type="button" onClick={() => setItems(p => p.filter((_, idx) => idx !== i))}
                          className="text-slate-300 hover:text-red-500 font-bold text-xl leading-none">&times;</button>
                      : <span />}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2 shrink-0">
            <button type="button" onClick={onClose} className="px-5 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={saving}
              className="px-6 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 disabled:opacity-60">
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Transfer Modal ─────────────────────────────────────────────────────────────

function TransferModal({ trip, onClose }) {
  const { data: allTrips = [] } = useGetVanTripsQuery();
  const [createTransfer, { isLoading }] = useCreateTransferMutation();

  const destinations = allTrips.filter(t => t.status === 'active' && String(t.id) !== String(trip.id));

  // Build transferable variants from loaded items
  const variantMap = {};
  for (const load of trip.loads || []) {
    if (load.type === 'transfer') continue; // skip transfer-in loads
    for (const item of load.items || []) {
      if (!variantMap[item.variant_name]) variantMap[item.variant_name] = { unit_price: Number(item.unit_price) };
    }
  }
  const variants = Object.entries(variantMap).map(([name, d]) => ({ name, unit_price: d.unit_price }));

  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [toTripId, setToTripId] = useState('');
  const [date, setDate]         = useState(today());
  const [notes, setNotes]       = useState('');
  const [qtys, setQtys]         = useState({});
  const [err, setErr]           = useState('');

  const items = variants.filter(v => Number(qtys[v.name]) > 0).map(v => ({
    variant_name: v.name, quantity: Number(qtys[v.name]), unit_price: v.unit_price,
  }));

  async function handleSubmit(e) {
    e.preventDefault(); setErr('');
    if (!toTripId) return setErr('Select a destination trip');
    if (!items.length) return setErr('Enter quantity for at least one item');
    try {
      await createTransfer({ from_trip_id: trip.id, to_trip_id: toTripId, date, notes, items }).unwrap();
      onClose();
    } catch (ex) { setErr(ex?.data?.error || 'Failed to create transfer'); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-5 shrink-0" style={{ background: 'linear-gradient(135deg, #4c1d95 0%, #7c3aed 100%)' }}>
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-white text-lg">Transfer Stock</h2>
              <p className="text-purple-200 text-xs mt-0.5">Move stock to another active van trip</p>
            </div>
            <button onClick={onClose} className="text-white/70 hover:text-white text-2xl font-bold leading-none w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10">&times;</button>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1">
            {err && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{err}</p>}

            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Destination Trip *</label>
              {destinations.length === 0 ? (
                <p className="text-sm text-amber-600 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">No other active trips available</p>
              ) : (
                <select value={toTripId} onChange={e => setToTripId(e.target.value)} required
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-purple-500 outline-none">
                  <option value="">Select destination trip…</option>
                  {destinations.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.driver_name}{t.vehicle_no ? ` (${t.vehicle_no})` : ''} — Trip #{t.id}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Date *</label>
                <DatePicker value={date} onChange={v => setDate(v)} isDark={isDark} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Notes</label>
                <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional…"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-purple-500 outline-none" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Quantities to Transfer</label>
              {variants.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-4">No items loaded in this trip</p>
              ) : (
                <div className="space-y-2">
                  {variants.map(v => (
                    <div key={v.name} className="flex items-center gap-3 bg-slate-50 rounded-xl px-4 py-2.5">
                      <span className="flex-1 text-sm font-medium text-slate-700 truncate">{v.name}</span>
                      <input
                        type="number"
                        value={qtys[v.name] || ''}
                        onChange={e => setQtys(prev => ({ ...prev, [v.name]: e.target.value }))}
                        onFocus={e => e.target.select()}
                        min="0" placeholder="0"
                        className="w-20 border border-slate-200 rounded-lg px-2 py-1.5 text-sm text-right focus:ring-2 focus:ring-purple-500 outline-none bg-white"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="px-6 py-4 border-t border-slate-100 flex gap-2 shrink-0">
            <button type="button" onClick={onClose} className="flex-1 px-5 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={isLoading || destinations.length === 0}
              className="flex-1 px-6 py-2.5 text-white text-sm font-semibold rounded-xl disabled:opacity-60 transition-colors"
              style={{ background: 'linear-gradient(135deg, #4c1d95, #7c3aed)' }}>
              {isLoading ? 'Transferring…' : 'Confirm Transfer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditTripModal({ trip, onClose, onSave }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [form, setForm] = useState({ driver_name: trip.driver_name || '', vehicle_no: trip.vehicle_no || '', start_date: trip.start_date || '', notes: trip.notes || '' });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setErr('');
    try { await onSave(form); }
    catch (ex) { setErr(ex?.data?.error || 'Failed to save'); setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-800">Edit Trip</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl font-bold leading-none">&times;</button>
        </div>
        <form onSubmit={handleSubmit} className="px-6 py-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1">Driver Name *</label>
            <input value={form.driver_name} onChange={e => setForm(f => ({ ...f, driver_name: e.target.value }))} required
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1">Vehicle No</label>
            <input value={form.vehicle_no} onChange={e => setForm(f => ({ ...f, vehicle_no: e.target.value }))}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1">Start Date</label>
            <DatePicker value={form.start_date} onChange={v => setForm(f => ({ ...f, start_date: v }))} isDark={isDark} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1">Notes</label>
            <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none resize-none" />
          </div>
          {err && <p className="text-xs text-red-600">{err}</p>}
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="flex-1 px-4 py-2 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={saving} className="flex-1 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 disabled:opacity-60">
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function VanSalesShow() {
  const { id }    = useParams();
  const navigate  = useNavigate();
  const { data: trip, isLoading } = useGetVanTripQuery(id);

  const [tab, setTab]               = useState('stock');
  const [dailyModal, setDailyModal] = useState(false);
  const [editRecord, setEditRecord] = useState(null);
  const [refillModal, setRefillModal] = useState(false);
  const [unloadModal, setUnloadModal] = useState(false);
  const [reopen, { isLoading: reopening }] = useReopenTripMutation();
  const [updateTrip] = useUpdateVanTripMutation();
  const [updateLoad] = useUpdateLoadMutation();
  const [deleteLoad] = useDeleteLoadMutation();
  const [deleteTrip, { isLoading: deleting }] = useDeleteVanTripMutation();
  const [reopenConfirm, setReopenConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [editModal, setEditModal] = useState(false);
  const [editLoad, setEditLoad] = useState(null);
  const [summaryModal, setSummaryModal] = useState(false);
  const [transferModal, setTransferModal] = useState(false);

  if (isLoading) return (
    <div className="flex h-screen items-center justify-center bg-slate-50">
      <div className="text-slate-400 text-sm flex items-center gap-2">
        <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
        Loading trip…
      </div>
    </div>
  );
  if (!trip) return <div className="flex h-screen items-center justify-center text-red-500 text-sm">Trip not found</div>;

  // Build deduplicated list of loaded variants with their most-recent price
  const existingItemsMap = {};
  for (const load of trip.loads || []) {
    for (const item of load.items || []) {
      existingItemsMap[item.variant_name] = { variant_name: item.variant_name, unit_price: item.unit_price, unit_cost: item.unit_cost };
    }
  }
  const existingItems = Object.values(existingItemsMap);

  const totalDays     = (trip.daily_records || []).length;
  const totalAdvances = (trip.daily_records || []).reduce((s, r) => s + Number(r.advance_given), 0);
  const totalCash     = (trip.daily_records || []).reduce((s, r) => s + Number(r.cash_handover), 0);
  const isActive      = trip.status === 'active';

  return (
    <div className="flex h-full min-h-screen bg-slate-100">
      {/* ── Sidebar ── */}
      <aside className="w-60 shrink-0 flex flex-col" style={{ background: 'linear-gradient(180deg, #0f4c5c 0%, #0a3545 100%)' }}>
        {/* Back button */}
        <div className="px-4 pt-4 pb-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
          <button onClick={() => navigate('/van-sales')}
            className="flex items-center gap-2 px-4 py-2.5 text-white text-sm font-bold rounded-xl transition-colors w-full" style={{ background: 'rgba(255,255,255,0.12)' }}
            onMouseEnter={e => e.currentTarget.style.background='rgba(255,255,255,0.22)'}
            onMouseLeave={e => e.currentTarget.style.background='rgba(255,255,255,0.12)'}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7"/>
            </svg>
            Back
          </button>
        </div>

        {/* Driver card */}
        <div className="px-4 py-4" style={{ borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500 flex items-center justify-center text-white font-bold text-sm shrink-0 shadow-lg">
              {(trip.driver_name || '?')[0].toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="font-bold text-white text-sm truncate">{trip.driver_name}</div>
              {trip.vehicle_no && <div className="text-xs font-medium" style={{ color: 'rgba(255,255,255,0.5)' }}>{trip.vehicle_no}</div>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${
              isActive ? 'bg-green-500 text-white' : 'bg-slate-500 text-white'
            }`}>{trip.status}</span>
            <span className="text-xs text-white/50">{fmtD(trip.start_date)}</span>
          </div>
        </div>

        {/* Quick stats */}
        <div className="px-4 py-3 grid grid-cols-2 gap-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
          <div className="rounded-xl p-2.5 text-center" style={{ background: 'rgba(255,255,255,0.08)' }}>
            <div className="text-xs text-white/50 mb-0.5">Days</div>
            <div className="text-xl font-bold text-white tabular-nums">{totalDays}</div>
          </div>
          <div className="rounded-xl p-2.5 text-center bg-green-600">
            <div className="text-xs text-green-200 mb-0.5">Cash In</div>
            <div className="text-sm font-bold text-white tabular-nums">{fmt(totalCash)}</div>
          </div>
        </div>

        {/* Tab nav */}
        <nav className="flex-1 p-3 space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider px-3 py-2" style={{ color: 'rgba(255,255,255,0.35)' }}>View</p>
          {TABS.map(t => {
            const locked = t.key === 'settlement' && !(!isActive);
            return (
              <button key={t.key}
                onClick={() => !locked && setTab(t.key)}
                disabled={locked}
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  tab === t.key
                    ? 'bg-blue-500 text-white shadow-md'
                    : locked
                      ? 'cursor-not-allowed'
                      : 'text-white hover:bg-white/10'
                }`}
                style={{ color: locked ? 'rgba(255,255,255,0.25)' : undefined }}>
                <span>{t.icon}</span>
                <span>{t.label}</span>
                {locked && (
                  <span className="ml-auto">
                    <svg className="w-3.5 h-3.5" style={{ color: 'rgba(255,255,255,0.25)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
                    </svg>
                  </span>
                )}
              </button>
            );
          })}
        </nav>

      </aside>

      {/* ── Main content ── */}
      <main className="flex-1 min-w-0 overflow-y-auto">
        {/* Top bar */}
        <div className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-base font-bold text-slate-900">
              {tab === 'stock' ? 'Stock Overview' : tab === 'daily' ? 'Daily Records' : 'Trip Settlement'}
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              {fmtD(trip.start_date)}{trip.end_date ? ` — ${fmtD(trip.end_date)}` : ' · ongoing'}
            </p>
          </div>

          {isActive ? (
            <div className="flex items-center gap-2 shrink-0">
              <button onClick={() => setEditModal(true)}
                className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 text-slate-700 text-sm font-semibold rounded-xl hover:bg-slate-50 transition-all shadow-sm">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                Edit
              </button>
              <button onClick={() => setDeleteConfirm(true)}
                className="flex items-center gap-2 px-4 py-2.5 bg-white border border-red-200 text-red-500 text-sm font-semibold rounded-xl hover:bg-red-50 transition-all shadow-sm">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                Delete
              </button>
              <button onClick={() => setTransferModal(true)}
                className="flex items-center gap-2 px-4 py-2.5 text-white text-sm font-semibold rounded-xl transition-all shadow-sm"
                style={{ background: 'linear-gradient(135deg,#4c1d95,#7c3aed)' }}>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/></svg>
                Transfer
              </button>
              <button onClick={() => setRefillModal(true)}
                className="flex items-center gap-2 px-4 py-2.5 bg-amber-500 text-white text-sm font-semibold rounded-xl hover:bg-amber-600 transition-all shadow-sm">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                Refill
              </button>
              <button onClick={() => setUnloadModal(true)}
                className="flex items-center gap-2 px-4 py-2.5 bg-red-500 text-white text-sm font-semibold rounded-xl hover:bg-red-600 transition-all shadow-sm">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                Unload
              </button>
              <button onClick={() => setDailyModal(true)}
                className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 shadow-sm transition-all">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
                Daily Record
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs font-semibold bg-red-100 text-red-600 px-3 py-1.5 rounded-full">Trip Closed</span>
              <button onClick={() => setEditModal(true)}
                className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 text-slate-700 text-sm font-semibold rounded-xl hover:bg-slate-50 transition-all shadow-sm">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                Edit
              </button>
              <button onClick={() => setSummaryModal(true)}
                className="flex items-center gap-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold rounded-xl transition-all shadow-sm">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4H7v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/>
                </svg>
                Print Summary
              </button>
              <button
                onClick={() => setReopenConfirm(true)}
                disabled={reopening}
                className="flex items-center gap-1.5 px-3 py-2 bg-green-600 text-white text-xs font-semibold rounded-xl hover:bg-green-700 disabled:opacity-60 transition-all shadow-sm">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                {reopening ? 'Reopening…' : 'Reopen Trip'}
              </button>
            </div>
          )}
        </div>

        <div className="p-6">
          {tab === 'stock'      && <StockTab trip={trip} onEditLoad={setEditLoad} onDeleteLoad={async load => { if (confirm(`Delete this ${load.type === 'initial' ? 'initial load' : 'refill'}? Stock will be restored.`)) { try { await deleteLoad(load.id).unwrap(); } catch (ex) { alert(ex?.data?.error || 'Failed to delete'); } } }} />}
          {tab === 'daily'      && <DailyTab trip={trip} onAdd={() => setDailyModal(true)} onEdit={r => setEditRecord(r)} />}
          {tab === 'settlement' && !isActive && <SettlementTab tripId={id} />}
        </div>
      </main>

      {dailyModal    && <DailyModal tripId={id} onClose={() => setDailyModal(false)} />}
      {editRecord    && <DailyModal tripId={id} existing={editRecord} onClose={() => setEditRecord(null)} />}
      {refillModal   && <RefillModal tripId={id} existingItems={existingItems} onClose={() => setRefillModal(false)} />}
      {transferModal && <TransferModal trip={trip} onClose={() => setTransferModal(false)} />}
      {unloadModal && <UnloadModal trip={trip} onClose={() => setUnloadModal(false)} onDone={() => { setUnloadModal(false); setTab('settlement'); setSummaryModal(true); }} />}
      {summaryModal && <TripSummaryModal trip={trip} onClose={() => setSummaryModal(false)} />}

      {deleteConfirm && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden">
            <div className="bg-red-600 px-6 py-4">
              <h2 className="font-bold text-white text-lg">Delete Trip?</h2>
              <p className="text-red-100 text-xs mt-0.5">This action cannot be undone</p>
            </div>
            <div className="px-6 py-5 space-y-3">
              <p className="text-sm text-slate-600">
                Trip for <strong>{trip.driver_name}</strong>
                {trip.vehicle_no && <> ({trip.vehicle_no})</>} will be permanently deleted along with all load records, daily records, and stock movements.
              </p>
              <div className="flex gap-2 pt-1">
                <button onClick={() => setDeleteConfirm(false)}
                  className="flex-1 px-4 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">
                  Cancel
                </button>
                <button
                  disabled={deleting}
                  onClick={async () => {
                    try {
                      await deleteTrip(id).unwrap();
                      navigate('/van-sales');
                    } catch (e) { alert(e?.data?.error || 'Failed to delete trip'); }
                  }}
                  className="flex-1 px-4 py-2.5 bg-red-600 text-white text-sm font-semibold rounded-xl hover:bg-red-700 disabled:opacity-60">
                  {deleting ? 'Deleting…' : 'Yes, Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {editModal && createPortal(
        <EditTripModal trip={trip} onClose={() => setEditModal(false)} onSave={async body => { await updateTrip({ id: trip.id, ...body }).unwrap(); setEditModal(false); }} />,
        document.body
      )}

      {editLoad && createPortal(
        <EditLoadModal load={editLoad} onClose={() => setEditLoad(null)} onSave={body => updateLoad({ id: editLoad.id, ...body }).unwrap()} />,
        document.body
      )}

      {reopenConfirm && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden">
            <div className="bg-green-600 px-6 py-4">
              <h2 className="font-bold text-white text-lg">Reopen Trip?</h2>
              <p className="text-green-100 text-xs mt-0.5">This will reverse the unload and re-activate the trip</p>
            </div>
            <div className="px-6 py-5 space-y-3">
              <p className="text-sm text-slate-600">
                The unload records will be deleted and stock will be re-deducted as if the van is still out.
                You can then redo the unload correctly.
              </p>
              <div className="flex gap-2 pt-1">
                <button onClick={() => setReopenConfirm(false)}
                  className="flex-1 px-4 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">
                  Cancel
                </button>
                <button
                  disabled={reopening}
                  onClick={async () => {
                    try {
                      await reopen(id).unwrap();
                      setReopenConfirm(false);
                    } catch (e) { alert(e?.data?.error || 'Failed to reopen'); }
                  }}
                  className="flex-1 px-4 py-2.5 bg-green-600 text-white text-sm font-semibold rounded-xl hover:bg-green-700 disabled:opacity-60">
                  {reopening ? 'Reopening…' : 'Yes, Reopen'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
