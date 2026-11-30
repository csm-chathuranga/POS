import { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { useGetVanTripsQuery, useGetVanTripQuery, useCreateVanTripMutation, useDeleteVanTripMutation, useGetVansQuery, useCreateVanMutation, useUpdateVanMutation, useDeleteVanMutation, useGetTransfersQuery, useCreateTransferMutation, useDeleteTransferMutation, useGetVanStockQuery, useGetCarryForwardQuery } from '../../features/van-sales/vanSalesApi';
import { useGetProductsQuery } from '../../features/products/productsApi';
import { useGetEmployeesQuery } from '../../features/employees/employeesApi';
import { useGetCategoriesQuery } from '../../features/categories/categoriesApi';

const fmt  = n => Number(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2 });
const fmtD = d => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

// ── Product picker input (supports barcode scanner) ───────────────────────────

function ProductPicker({ value, onSelect, afterSelect, placeholder = 'Search product…' }) {
  const [q, setQ]       = useState(value || '');
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState(null);
  const inputRef  = useRef(null);
  const lastKey   = useRef(0);  // timestamp of last keydown
  const scanBuf   = useRef(''); // characters accumulated during fast scan

  const { data } = useGetProductsQuery({ active: 1, limit: 500 });
  const products = data?.data || [];

  const filtered = q.trim().length > 0
    ? products.filter(p =>
        p.name.toLowerCase().includes(q.toLowerCase()) ||
        (p.barcode && p.barcode.toLowerCase().includes(q.toLowerCase()))
      ).slice(0, 12)
    : products.slice(0, 10);

  useEffect(() => {
    function handler(e) {
      if (inputRef.current && !inputRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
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
        // barcode scanner fired — find by exact barcode first, then name substring
        const match =
          products.find(p => p.barcode && p.barcode === buf) ||
          products.find(p => p.name.toLowerCase().includes(buf.toLowerCase()));
        if (match) { pick(match); return; }
      }
      // regular keyboard Enter — pick top result
      if (filtered.length > 0) pick(filtered[0]);
      return;
    }

    // accumulate scan buffer only for rapid keystrokes (< 80 ms between chars)
    if (e.key.length === 1) {
      if (gap < 80) scanBuf.current += e.key;
      else scanBuf.current = e.key;
    }
  }

  return (
    <div ref={inputRef}>
      <input
        value={q}
        onChange={e => { setQ(e.target.value); openDropdown(); onSelect({ variant_name: e.target.value }); }}
        onFocus={openDropdown}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className="w-full border border-slate-200 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
      />
      {open && filtered.length > 0 && rect && createPortal(
        <div style={{ position: 'fixed', top: rect.bottom + 4, left: rect.left, width: rect.width, zIndex: 9999 }}
          className="bg-white border border-slate-200 rounded-xl shadow-2xl max-h-52 overflow-y-auto">
          {filtered.map(p => (
            <button key={p.id} type="button" onMouseDown={() => pick(p)}
              className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 flex items-center justify-between gap-2">
              <span className="font-medium text-slate-800 truncate">{p.name}</span>
              <span className="text-xs text-slate-400 shrink-0">Rs. {fmt(p.selling_price)}</span>
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}

// ── Driver picker input ────────────────────────────────────────────────────────

function DriverPicker({ value, onChange }) {
  const [q, setQ]       = useState(value || '');
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState(null);
  const inputRef = useRef(null);
  const { data: employees = [] } = useGetEmployeesQuery();

  const filtered = q.trim().length > 0
    ? employees.filter(e => e.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8)
    : employees.slice(0, 8);

  useEffect(() => {
    function handler(e) {
      if (inputRef.current && !inputRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  function openDropdown() {
    if (inputRef.current) setRect(inputRef.current.getBoundingClientRect());
    setOpen(true);
  }

  function pick(emp) {
    setQ(emp.name);
    setOpen(false);
    onChange(emp.name);
  }

  return (
    <div ref={inputRef}>
      <input
        value={q}
        onChange={e => { setQ(e.target.value); onChange(e.target.value); openDropdown(); }}
        onFocus={openDropdown}
        required
        placeholder="Search employee…"
        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
      />
      {open && filtered.length > 0 && rect && createPortal(
        <div style={{ position: 'fixed', top: rect.bottom + 4, left: rect.left, width: rect.width, zIndex: 9999 }}
          className="bg-white border border-slate-200 rounded-xl shadow-2xl max-h-48 overflow-y-auto">
          {filtered.map(emp => (
            <button key={emp.id} type="button" onMouseDown={() => pick(emp)}
              className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 flex items-center justify-between gap-2">
              <span className="font-medium text-slate-800 truncate">{emp.name}</span>
              {emp.position && <span className="text-xs text-slate-400 shrink-0">{emp.position}</span>}
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}

// ── Van picker input ───────────────────────────────────────────────────────────

function VanPicker({ value, onChange }) {
  const [q, setQ]       = useState(value || '');
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState(null);
  const inputRef = useRef(null);
  const { data: vans = [] } = useGetVansQuery();

  const filtered = q.trim().length > 0
    ? vans.filter(v =>
        v.name.toLowerCase().includes(q.toLowerCase()) ||
        v.vehicle_no.toLowerCase().includes(q.toLowerCase())
      ).slice(0, 8)
    : vans.slice(0, 8);

  useEffect(() => {
    function handler(e) {
      if (inputRef.current && !inputRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  function openDropdown() {
    if (inputRef.current) setRect(inputRef.current.getBoundingClientRect());
    setOpen(true);
  }

  function pick(van) {
    setQ(van.vehicle_no || van.name);
    setOpen(false);
    onChange(van.vehicle_no || van.name);
  }

  return (
    <div ref={inputRef}>
      <input
        value={q}
        onChange={e => { setQ(e.target.value); onChange(e.target.value); openDropdown(); }}
        onFocus={openDropdown}
        placeholder="Select van or type…"
        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
      />
      {open && filtered.length > 0 && rect && createPortal(
        <div style={{ position: 'fixed', top: rect.bottom + 4, left: rect.left, width: rect.width, zIndex: 9999 }}
          className="bg-white border border-slate-200 rounded-xl shadow-2xl max-h-48 overflow-y-auto">
          {filtered.map(van => (
            <button key={van.id} type="button" onMouseDown={() => pick(van)}
              className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 flex items-center justify-between gap-2">
              <span className="font-medium text-slate-800 truncate">{van.name}</span>
              {van.vehicle_no && <span className="text-xs text-slate-400 shrink-0">{van.vehicle_no}</span>}
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}

// ── Create Modal ───────────────────────────────────────────────────────────────

const TILE_COLORS = [
  ['#f472b6','#f43f5e'],
  ['#60a5fa','#2563eb'],
  ['#c084fc','#9333ea'],
  ['#fbbf24','#f97316'],
  ['#34d399','#14b8a6'],
  ['#22d3ee','#3b82f6'],
  ['#a78bfa','#7c3aed'],
  ['#e879f9','#ec4899'],
  ['#a3e635','#22c55e'],
  ['#fb923c','#ef4444'],
  ['#2dd4bf','#06b6d4'],
  ['#818cf8','#4f46e5'],
];

function CreateModal({ onClose }) {
  const navigate = useNavigate();
  const today = new Date().toISOString().slice(0, 10);
  const [driver, setDriver]     = useState('');
  const [vehicle, setVehicle]   = useState('');
  const [date, setDate]         = useState(today);
  const [notes, setNotes]       = useState('');
  const [items, setItems]       = useState([]);
  const [markup, setMarkup]       = useState(10);
  const [err, setErr]             = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [search, setSearch]       = useState('');
  const [selectedCfIds, setSelectedCfIds] = useState([]);
  const [create, { isLoading }]   = useCreateVanTripMutation();

  const { data: productsData } = useGetProductsQuery({ active: 1, limit: 500 });
  const { data: cfItems = [] }  = useGetCarryForwardQuery(vehicle, { skip: !vehicle.trim() });
  const { data: categories = [] } = useGetCategoriesQuery();
  const products = productsData?.data || [];

  const filtered = useMemo(() => products.filter(p => {
    const matchCat = catFilter === 'all' || p.category_id === catFilter;
    const matchSearch = !search || p.name.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchSearch;
  }), [products, catFilter, search]);

  function addProduct(p) {
    setItems(prev => {
      const hit = prev.find(x => x.variant_name === p.name);
      if (hit) return prev.map(x => x.variant_name === p.name ? { ...x, quantity: String(Number(x.quantity) + 1) } : x);
      const base = parseFloat(p.selling_price) || 0;
      return [{ variant_name: p.name, quantity: '1', base_price: base, unit_price: String(base + (parseFloat(markup) || 0)), unit_cost: String(p.cost_price || 0) }, ...prev];
    });
  }

  // Auto-select all carry-forward items when vehicle changes and items load
  useEffect(() => { setSelectedCfIds(cfItems.map(r => r.id)); }, [cfItems]);

  function handleMarkupChange(val) {
    setMarkup(val);
    const m = parseFloat(val) || 0;
    setItems(prev => prev.map(x => ({ ...x, unit_price: String((x.base_price || 0) + m) })));
  }

  function updateItem(name, key, val) {
    setItems(prev => prev.map(x => x.variant_name === name ? { ...x, [key]: val } : x));
  }

  function removeItem(name) {
    setItems(prev => prev.filter(x => x.variant_name !== name));
  }

  async function handleSubmit() {
    setErr('');
    if (!driver) return setErr('Driver name is required');
    const validItems = items.filter(x => x.variant_name && Number(x.quantity) > 0);
    if (!validItems.length) return setErr('Select at least one product with quantity > 0');
    try {
      const payload = { driver_name: driver, vehicle_no: vehicle, start_date: date, notes, items: validItems };
      if (selectedCfIds.length > 0) payload.carry_forward_ids = selectedCfIds;
      const trip = await create(payload).unwrap();
      onClose();
      navigate(`/van-sales/${trip.id}`);
    } catch (ex) {
      setErr(ex?.data?.error || 'Failed to create trip');
    }
  }

  const getQty = name => Number(items.find(x => x.variant_name === name)?.quantity || 0);
  const totalItems = items.reduce((s, x) => s + Number(x.quantity || 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl h-[92vh] flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 shrink-0">
          <h2 className="text-lg font-bold text-slate-800">New Van Trip</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-2xl font-bold leading-none">&times;</button>
        </div>

        <div className="flex flex-1 min-h-0">

          {/* ── Left: product tile grid ───────────────────────── */}
          <div className="flex-1 flex flex-col border-r border-slate-100 min-w-0">

            {/* Search + category tabs */}
            <div className="px-4 pt-3 pb-2 shrink-0 space-y-2 border-b border-slate-100">
              <input value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search products…"
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
              <div className="flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
                <button onClick={() => setCatFilter('all')}
                  className={`shrink-0 px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${catFilter === 'all' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                  All
                </button>
                {categories.map(cat => (
                  <button key={cat.id} onClick={() => setCatFilter(cat.id)}
                    className={`shrink-0 px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${catFilter === cat.id ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Tiles */}
            <div className="flex-1 overflow-y-auto p-3">
              <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2">
                {filtered.map((p, idx) => {
                  const qty = getQty(p.name);
                  const inCart = qty > 0;
                  const color = TILE_COLORS[p.id % TILE_COLORS.length];
                  return (
                    <button key={p.id} type="button" onClick={() => addProduct(p)}
                      className={`relative rounded-xl overflow-hidden text-left transition-all active:scale-95 border-2 ${
                        inCart ? 'border-blue-500 shadow-lg' : 'border-transparent hover:shadow-md'
                      }`}>
                      {/* Image or color header */}
                      {p.image ? (
                        <div className="relative h-20 overflow-hidden">
                          <img src={p.image} alt={p.name} className="w-full h-full object-cover" />
                          {inCart && <div className="absolute inset-0 bg-blue-600/25" />}
                        </div>
                      ) : (
                        <div className="h-20 flex items-center justify-center relative" style={{ background: `linear-gradient(135deg, ${color[0]}, ${color[1]})` }}>
                          <span className="text-white text-3xl font-black drop-shadow-sm select-none">
                            {p.name.charAt(0).toUpperCase()}
                          </span>
                          {inCart && <div className="absolute inset-0 bg-black/15" />}
                        </div>
                      )}
                      {/* Qty badge */}
                      {inCart && (
                        <span className="absolute top-1.5 right-1.5 min-w-[22px] h-[22px] bg-blue-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1 shadow-md">
                          {qty}
                        </span>
                      )}
                      {/* Text */}
                      <div className="p-2 bg-white">
                        <p className="text-[11px] font-semibold text-slate-800 leading-snug line-clamp-2 min-h-[2.4rem]">{p.name}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">Rs. {fmt(p.selling_price)}</p>
                      </div>
                    </button>
                  );
                })}
                {filtered.length === 0 && (
                  <div className="col-span-5 text-center py-16 text-slate-400 text-sm">No products found</div>
                )}
              </div>
            </div>
          </div>

          {/* ── Right: trip details + cart ───────────────────── */}
          <div className="w-96 shrink-0 flex flex-col bg-slate-50/50">
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">

              {err && <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{err}</p>}

              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Driver Name *</label>
                <DriverPicker value={driver} onChange={setDriver} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Vehicle</label>
                <VanPicker value={vehicle} onChange={setVehicle} />
              </div>

              {/* Van Freezer carry-forward items */}
              {cfItems.length > 0 && (
                <div className="bg-cyan-50 border border-cyan-200 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-cyan-700 uppercase tracking-wide">🧊 Items in Van Freezer</span>
                    <span className="text-[10px] text-cyan-500 font-medium">{selectedCfIds.length} of {cfItems.length} selected</span>
                  </div>
                  <p className="text-[11px] text-cyan-600">These were kept from the previous trip. Select items to include in this trip (no warehouse deduction).</p>
                  <div className="space-y-1">
                    {cfItems.map(r => {
                      const checked = selectedCfIds.includes(r.id);
                      return (
                        <label key={r.id} className={`flex items-center gap-2.5 px-3 py-2 rounded-lg cursor-pointer transition-colors ${checked ? 'bg-cyan-100 border border-cyan-300' : 'bg-white border border-slate-200'}`}>
                          <input type="checkbox" checked={checked}
                            onChange={() => setSelectedCfIds(prev => checked ? prev.filter(x => x !== r.id) : [...prev, r.id])}
                            className="accent-cyan-600 w-3.5 h-3.5 shrink-0" />
                          <span className="text-xs font-semibold text-slate-700 flex-1 truncate">{r.variant_name}</span>
                          <span className="text-xs font-bold text-cyan-700 tabular-nums shrink-0">{r.quantity} units</span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button type="button" onClick={() => setSelectedCfIds(cfItems.map(r => r.id))}
                      className="text-[11px] font-semibold text-cyan-700 hover:text-cyan-900">Select All</button>
                    <span className="text-slate-300">·</span>
                    <button type="button" onClick={() => setSelectedCfIds([])}
                      className="text-[11px] font-semibold text-slate-400 hover:text-slate-600">Clear</button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Start Date *</label>
                  <input type="date" value={date} onChange={e => setDate(e.target.value)} required
                    className="w-full border border-slate-200 rounded-lg px-2 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Notes</label>
                  <input value={notes} onChange={e => setNotes(e.target.value)}
                    className="w-full border border-slate-200 rounded-lg px-2 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white" />
                </div>
              </div>

              {/* Markup */}
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide shrink-0">Price Markup (Rs.)</label>
                <input
                  type="number"
                  value={markup}
                  onChange={e => handleMarkupChange(e.target.value)}
                  onFocus={e => e.target.select()}
                  min="0" step="1"
                  className="w-20 border border-slate-200 rounded-lg px-2 py-1.5 text-sm text-right focus:ring-2 focus:ring-blue-500 outline-none bg-white ml-auto"
                />
              </div>

              {/* Cart */}
              <div className="pt-1">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Load Items</span>
                  {totalItems > 0 && (
                    <span className="text-xs font-bold text-blue-600 bg-blue-100 px-2 py-0.5 rounded-full">
                      {totalItems} units
                    </span>
                  )}
                </div>

                {items.length === 0 ? (
                  <div className="text-center py-8 bg-white rounded-xl border border-dashed border-slate-200">
                    <svg className="w-8 h-8 text-slate-200 mx-auto mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 01-1.12-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007z"/>
                    </svg>
                    <p className="text-xs text-slate-400">Tap a product tile to add</p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {items.map((item, idx) => (
                      <div key={item.variant_name} className={`rounded-xl border px-2.5 py-2 ${idx === 0 ? 'bg-green-50 border-green-300' : 'bg-white border-slate-200'}`}>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-700 truncate flex-1 min-w-0">{item.variant_name}</span>
                          <input type="number" value={item.quantity}
                            onChange={e => updateItem(item.variant_name, 'quantity', e.target.value)}
                            onFocus={e => e.target.select()}
                            min="0"
                            placeholder="Qty"
                            className="w-14 border border-slate-200 rounded-lg px-1.5 py-1 text-xs text-right focus:ring-1 focus:ring-blue-500 outline-none shrink-0" />
                          <input type="number" value={item.unit_price}
                            onChange={e => updateItem(item.variant_name, 'unit_price', e.target.value)}
                            onFocus={e => e.target.select()}
                            min="0" step="0.01"
                            placeholder="Price"
                            className="w-20 border border-slate-200 rounded-lg px-1.5 py-1 text-xs text-right focus:ring-1 focus:ring-blue-500 outline-none shrink-0" />
                          <button onClick={() => removeItem(item.variant_name)}
                            className="text-slate-300 hover:text-red-500 text-base font-bold leading-none shrink-0 transition-colors">&times;</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-4 border-t border-slate-200 flex gap-2 shrink-0">
              <button type="button" onClick={onClose}
                className="flex-1 px-4 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-100 bg-white">
                Cancel
              </button>
              <button type="button" onClick={handleSubmit} disabled={isLoading}
                className="flex-1 px-4 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 disabled:opacity-60 transition-colors">
                {isLoading ? 'Opening…' : 'Open Trip'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Sidebar nav ────────────────────────────────────────────────────────────────

const NAV_ITEMS = [
  { key: 'trips',     label: 'Trips',     icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/></svg> },
  { key: 'stock',     label: 'Stock',     icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10"/></svg> },
  { key: 'transfers', label: 'Transfers', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/></svg> },
  { key: 'vans',      label: 'Vans',      icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z"/><path strokeLinecap="round" strokeLinejoin="round" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10l2.25 0M13 16H9m4 0h5m-9-5h9M5 11V7h7v4"/></svg> },
];

// ── Trips list ─────────────────────────────────────────────────────────────────

function DeleteModal({ trip, onConfirm, onClose, isLoading }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="px-6 pt-6 pb-4">
          <div className="w-12 h-12 bg-red-100 rounded-xl flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
            </svg>
          </div>
          <h2 className="text-base font-bold text-slate-800 text-center">Delete Trip?</h2>
          <p className="text-sm text-slate-500 text-center mt-1">
            This will permanently delete the trip for <span className="font-semibold text-slate-700">{trip.driver_name}</span>. This cannot be undone.
          </p>
        </div>
        <div className="px-6 pb-6 flex gap-2">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">
            Cancel
          </button>
          <button onClick={onConfirm} disabled={isLoading}
            className="flex-1 px-4 py-2.5 bg-red-600 text-white text-sm font-semibold rounded-xl hover:bg-red-700 disabled:opacity-60">
            {isLoading ? 'Deleting…' : 'Yes, Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}

function TripsSection({ onNew }) {
  const { data: trips = [], isLoading } = useGetVanTripsQuery();
  const [deleteTrip, { isLoading: isDeleting }] = useDeleteVanTripMutation();
  const defaultFrom = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const [from, setFrom]           = useState(defaultFrom);
  const [to, setTo]               = useState('');
  const [driverFilter, setDriverFilter] = useState('');
  const [vanFilter, setVanFilter]       = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);

  const drivers = useMemo(() => [...new Set(trips.map(t => t.driver_name).filter(Boolean))].sort(), [trips]);
  const vans    = useMemo(() => [...new Set(trips.map(t => t.vehicle_no).filter(Boolean))].sort(), [trips]);

  async function handleDelete() {
    try {
      await deleteTrip(confirmDelete.id).unwrap();
      setConfirmDelete(null);
    } catch (ex) {
      setConfirmDelete(null);
      alert(ex?.data?.error || 'Failed to delete');
    }
  }

  if (isLoading) return <div className="text-center py-16 text-slate-400 text-sm">Loading…</div>;

  const inRange = t => {
    const d = t.start_date?.slice(0, 10);
    if (from && d < from) return false;
    if (to   && d > to)   return false;
    if (driverFilter && t.driver_name !== driverFilter) return false;
    if (vanFilter    && t.vehicle_no  !== vanFilter)    return false;
    return true;
  };

  const active = trips.filter(t => t.status === 'active' && inRange(t));
  const closed = trips.filter(t => t.status === 'closed' && inRange(t));
  const total  = active.length + closed.length;

  return (
    <div className="space-y-5">
      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl px-5 py-3.5 shadow-sm" style={{ background: 'linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%)' }}>
        <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
          <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
          </svg>
        </div>
        <span className="text-xs font-bold text-blue-200 shrink-0">From</span>
        <input type="date" value={from} onChange={e => setFrom(e.target.value)}
          className="rounded-lg px-2.5 py-1.5 text-xs outline-none bg-white/15 text-white border border-white/20 focus:bg-white/25 placeholder-white/50" />
        <span className="text-xs font-bold text-blue-200 shrink-0">To</span>
        <input type="date" value={to} onChange={e => setTo(e.target.value)}
          className="rounded-lg px-2.5 py-1.5 text-xs outline-none bg-white/15 text-white border border-white/20 focus:bg-white/25" />

        {drivers.length > 0 && (
          <select value={driverFilter} onChange={e => setDriverFilter(e.target.value)}
            className="rounded-lg px-2.5 py-1.5 text-xs outline-none bg-white/15 text-white border border-white/20 focus:bg-white/25">
            <option value="" className="text-slate-800">All Drivers</option>
            {drivers.map(d => <option key={d} value={d} className="text-slate-800">{d}</option>)}
          </select>
        )}
        {vans.length > 0 && (
          <select value={vanFilter} onChange={e => setVanFilter(e.target.value)}
            className="rounded-lg px-2.5 py-1.5 text-xs outline-none bg-white/15 text-white border border-white/20 focus:bg-white/25">
            <option value="" className="text-slate-800">All Vans</option>
            {vans.map(v => <option key={v} value={v} className="text-slate-800">{v}</option>)}
          </select>
        )}

        {(from !== defaultFrom || to || driverFilter || vanFilter) && (
          <button onClick={() => { setFrom(defaultFrom); setTo(''); setDriverFilter(''); setVanFilter(''); }}
            className="text-xs text-red-300 hover:text-white font-bold flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/10 transition-colors">
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
            Clear
          </button>
        )}
        <span className="ml-auto text-xs font-bold px-2.5 py-1 rounded-full tabular-nums bg-white/20 text-white">
          {total} trip{total !== 1 ? 's' : ''}
        </span>
      </div>

      {active.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <div className="h-6 w-1 rounded-full bg-green-500"></div>
            <h3 className="text-sm font-bold text-slate-700">Active Trips</h3>
            <span className="text-xs font-bold bg-green-100 text-green-700 px-2 py-0.5 rounded-full">{active.length}</span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
            {active.map(t => <TripCard key={t.id} t={t} onDelete={setConfirmDelete} />)}
          </div>
        </div>
      )}
      {closed.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <div className="h-6 w-1 rounded-full bg-slate-400"></div>
            <h3 className="text-sm font-bold text-slate-700">Closed Trips</h3>
            <span className="text-xs font-bold bg-slate-200 text-slate-600 px-2 py-0.5 rounded-full">{closed.length}</span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
            {closed.map(t => <TripCard key={t.id} t={t} onDelete={setConfirmDelete} />)}
          </div>
        </div>
      )}
      {total === 0 && (
        <div className="text-center py-24">
          <div className="w-20 h-20 rounded-3xl mx-auto mb-5 flex items-center justify-center" style={{ background: 'linear-gradient(135deg,#dbeafe,#e0e7ff)' }}>
            <svg className="w-10 h-10 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z"/>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10l2.25 0M13 16H9m4 0h5m-9-5h9M5 11V7h7v4"/>
            </svg>
          </div>
          <p className="text-lg font-bold text-slate-700 mb-1">{(from || to) ? 'No trips in this date range' : 'No trips yet'}</p>
          <p className="text-sm text-slate-400 mb-5">{(from || to) ? 'Try a different date range' : 'Start your first van delivery trip'}</p>
          {!from && !to && (
            <button onClick={onNew}
              className="px-6 py-2.5 text-sm font-bold rounded-xl text-white shadow-lg transition-all"
              style={{ background: 'linear-gradient(135deg,#2563eb,#4f46e5)' }}>
              + New Trip
            </button>
          )}
        </div>
      )}

      {confirmDelete && (
        <DeleteModal
          trip={confirmDelete}
          isLoading={isDeleting}
          onConfirm={handleDelete}
          onClose={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}

function TripCard({ t, onDelete }) {
  const isActive = t.status === 'active';
  return (
    <Link to={`/van-sales/${t.id}`}
      className={`block rounded-2xl p-4 transition-all group border-0 shadow-sm hover:shadow-md ${
        isActive ? 'text-white' : 'bg-white border-l-4 border-l-slate-300'
      }`}
      style={isActive ? { background: 'linear-gradient(135deg,#2563eb 0%,#4f46e5 100%)' } : {}}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className={`font-bold text-sm ${isActive ? 'text-white' : 'text-slate-800'}`}>{t.driver_name}</span>
            {t.vehicle_no && <span className={`text-xs font-medium ${isActive ? 'text-blue-200' : 'text-slate-400'}`}>{t.vehicle_no}</span>}
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
              isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
            }`}>{t.status}</span>
          </div>
          <div className={`text-xs mb-2 ${isActive ? 'text-blue-200' : 'text-slate-400'}`}>
            {fmtD(t.start_date)}{t.end_date ? ` → ${fmtD(t.end_date)}` : ' · ongoing'}
          </div>
          <div className="flex gap-3">
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg tabular-nums ${isActive ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'}`}>
              {t.summary?.days || 0} days
            </span>
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg tabular-nums ${isActive ? 'bg-green-400/30 text-green-100' : 'bg-green-50 text-green-700'}`}>
              Cash Rs.{fmt(t.summary?.total_cash)}
            </span>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2 shrink-0">
          {isActive && (t.summary?.days || 0) === 0 ? (
            <button onClick={e => { e.preventDefault(); onDelete(t); }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500 hover:bg-red-600 text-white text-xs font-bold rounded-lg transition-colors shadow-sm">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
              </svg>
              Delete
            </button>
          ) : (
            <svg className={`w-4 h-4 ${isActive ? 'text-blue-300' : 'text-slate-300 group-hover:text-slate-400'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/>
            </svg>
          )}
        </div>
      </div>
    </Link>
  );
}

// ── Stock Overview ─────────────────────────────────────────────────────────────

function StockOverviewSection() {
  const { data, isLoading, refetch } = useGetVanStockQuery();
  const [search, setSearch]           = useState('');
  const [showVanDetail, setShowVanDetail] = useState(false);

  if (isLoading) return <div className="text-center py-16 text-slate-400 text-sm">Loading stock…</div>;
  if (!data) return null;

  const { warehouse, vans } = data;

  const warehouseMap = Object.fromEntries(warehouse.map(p => [p.name, p.stock_qty]));
  const allNames = [...new Set([...warehouse.map(p => p.name), ...vans.flatMap(v => Object.keys(v.stock))])].sort();

  const rows = allNames
    .filter(name => !search || name.toLowerCase().includes(search.toLowerCase()))
    .map(name => {
      const wh      = warehouseMap[name] || 0;
      const vanQtys = vans.map(v => v.stock[name] || 0);
      const inVans  = vanQtys.reduce((s, q) => s + q, 0);
      return { name, wh, vanQtys, inVans, grand: wh + inVans };
    })
    .filter(r => r.grand > 0);

  const totWh    = rows.reduce((s, r) => s + r.wh, 0);
  const totVans  = rows.reduce((s, r) => s + r.inVans, 0);
  const totGrand = totWh + totVans;

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl px-5 py-3.5 shadow-sm" style={{ background: 'linear-gradient(135deg, #0f4c5c 0%, #0a3545 100%)' }}>
        <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10"/></svg>
        <span className="text-sm font-bold text-white">Stock Overview</span>
        <span className="text-xs text-teal-200">{vans.length} active van{vans.length !== 1 ? 's' : ''}</span>
        <input value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search product…"
          className="ml-auto rounded-lg px-2.5 py-1.5 text-xs outline-none bg-white/15 text-white border border-white/20 focus:bg-white/25 placeholder-white/50 w-44" />
        <button onClick={refetch} title="Refresh"
          className="p-1.5 rounded-lg hover:bg-white/15 transition-colors text-white/70 hover:text-white">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
        </button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl p-4 text-center border-2 border-green-100 bg-green-50">
          <div className="text-2xl font-bold text-green-700 tabular-nums">{totWh.toLocaleString()}</div>
          <div className="text-xs text-green-500 mt-0.5 font-semibold uppercase tracking-wide">In Warehouse</div>
        </div>
        <button onClick={() => setShowVanDetail(true)}
          className="rounded-2xl p-4 text-center border-2 border-blue-100 bg-blue-50 hover:border-blue-400 hover:bg-blue-100 transition-all group cursor-pointer text-left w-full">
          <div className="text-2xl font-bold text-blue-700 tabular-nums">{totVans.toLocaleString()}</div>
          <div className="text-xs text-blue-500 mt-0.5 font-semibold uppercase tracking-wide">In Vans</div>
          <div className="text-[10px] text-blue-400 mt-1 group-hover:text-blue-600 transition-colors">↗ Click to view per-van breakdown</div>
        </button>
        <div className="rounded-2xl p-4 text-center bg-slate-800">
          <div className="text-2xl font-bold text-white tabular-nums">{totGrand.toLocaleString()}</div>
          <div className="text-xs text-slate-400 mt-0.5 font-semibold uppercase tracking-wide">Grand Total</div>
        </div>
      </div>

      {/* Table */}
      {rows.length === 0 ? (
        <div className="text-center py-20 text-slate-400">
          <svg className="w-10 h-10 mx-auto mb-3 text-slate-200" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10"/></svg>
          <p className="font-semibold text-slate-500">{search ? 'No products match your search' : 'No stock data available'}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-sm">
          <table className="w-full text-sm tabular-nums min-w-max">
            <thead>
              <tr className="bg-slate-800 text-xs font-semibold text-slate-300 uppercase tracking-wide">
                <th className="text-left px-4 py-3 sticky left-0 bg-slate-800 min-w-[180px]">Product</th>
                <th className="text-right px-4 py-3 text-green-400 min-w-[110px]">
                  <div>Warehouse</div>
                  <div className="font-normal normal-case text-green-500 text-[10px]">Store stock</div>
                </th>
                {vans.map(v => (
                  <th key={v.trip_id} className="text-right px-4 py-3 text-blue-300 min-w-[110px]">
                    <div className="truncate max-w-[100px]">{v.driver_name}</div>
                    <div className="font-normal normal-case text-blue-400 text-[10px]">{v.vehicle_no || `Trip #${v.trip_id}`}</div>
                  </th>
                ))}
                <th className="text-right px-4 py-3 text-purple-300 min-w-[110px]">Total in Vans</th>
                <th className="text-right px-4 py-3 text-white min-w-[110px]">Grand Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {rows.map(r => (
                <tr key={r.name} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold text-slate-800 sticky left-0 bg-white hover:bg-slate-50 border-r border-slate-100">{r.name}</td>
                  <td className="px-4 py-3 text-right">
                    <span className={`font-semibold ${r.wh > 0 ? 'text-green-600' : 'text-slate-300'}`}>
                      {r.wh > 0 ? r.wh.toLocaleString() : '—'}
                    </span>
                  </td>
                  {r.vanQtys.map((q, i) => (
                    <td key={i} className="px-4 py-3 text-right">
                      <span className={`font-semibold ${q > 0 ? 'text-blue-600' : 'text-slate-300'}`}>
                        {q > 0 ? q.toLocaleString() : '—'}
                      </span>
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right font-bold text-purple-600">{r.inVans > 0 ? r.inVans.toLocaleString() : '—'}</td>
                  <td className="px-4 py-3 text-right font-bold text-slate-800 bg-slate-50">{r.grand.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-bold text-slate-700 border-t-2 border-slate-300 text-sm">
                <td className="px-4 py-3 sticky left-0 bg-slate-100">Total ({rows.length} products)</td>
                <td className="px-4 py-3 text-right text-green-700">{totWh.toLocaleString()}</td>
                {vans.map((v, i) => (
                  <td key={i} className="px-4 py-3 text-right text-blue-700">
                    {rows.reduce((s, r) => s + r.vanQtys[i], 0).toLocaleString()}
                  </td>
                ))}
                <td className="px-4 py-3 text-right text-purple-700">{totVans.toLocaleString()}</td>
                <td className="px-4 py-3 text-right text-slate-800 bg-slate-200">{totGrand.toLocaleString()}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {showVanDetail && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden">
            {/* Modal header */}
            <div className="px-6 py-5 shrink-0 flex items-center justify-between" style={{ background: 'linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%)' }}>
              <div>
                <h2 className="font-bold text-white text-lg">Stock in Active Vans</h2>
                <p className="text-blue-200 text-xs mt-0.5">
                  {vans.length} van{vans.length !== 1 ? 's' : ''} · {totVans.toLocaleString()} units total
                </p>
              </div>
              <button onClick={() => setShowVanDetail(false)}
                className="text-white/70 hover:text-white text-2xl font-bold leading-none w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10">&times;</button>
            </div>

            {/* Van cards */}
            <div className="overflow-y-auto flex-1 p-5 space-y-3">
              {vans.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm">No active vans</div>
              ) : vans.map(van => {
                const items = Object.entries(van.stock).sort(([a], [b]) => a.localeCompare(b));
                const vanTotal = items.reduce((s, [, q]) => s + q, 0);
                return (
                  <div key={van.trip_id} className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                    {/* Van header */}
                    <div className="flex items-center gap-3 px-4 py-3 bg-slate-800">
                      <div className="w-9 h-9 rounded-xl bg-blue-500 flex items-center justify-center text-white font-bold text-sm shrink-0 shadow">
                        {(van.driver_name || '?')[0].toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-white text-sm">{van.driver_name}</div>
                        <div className="text-xs text-slate-400">{van.vehicle_no || `Trip #${van.trip_id}`}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-lg font-bold text-blue-400 tabular-nums">{vanTotal.toLocaleString()}</div>
                        <div className="text-[10px] text-slate-500 uppercase tracking-wide">units</div>
                      </div>
                    </div>
                    {/* Items */}
                    {items.length === 0 ? (
                      <div className="px-4 py-4 text-xs text-slate-400 text-center bg-white">No stock loaded</div>
                    ) : (
                      <div className="bg-white">
                        {items.map(([name, qty], i) => (
                          <div key={name} className={`flex items-center justify-between px-4 py-2.5 ${i < items.length - 1 ? 'border-b border-slate-100' : ''}`}>
                            <span className="text-sm text-slate-700 font-medium truncate pr-4">{name}</span>
                            <span className="text-sm font-bold text-blue-600 tabular-nums shrink-0">{qty.toLocaleString()}</span>
                          </div>
                        ))}
                        <div className="flex items-center justify-between px-4 py-2 bg-blue-50 border-t border-blue-100">
                          <span className="text-xs font-bold text-blue-600 uppercase tracking-wide">Total</span>
                          <span className="text-sm font-bold text-blue-700 tabular-nums">{vanTotal.toLocaleString()}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 shrink-0">
              <button onClick={() => setShowVanDetail(false)}
                className="w-full px-4 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors">
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

// ── Transfers ──────────────────────────────────────────────────────────────────

function CreateTransferModal({ onClose }) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [fromTripId, setFromTripId] = useState('');
  const [toTripId, setToTripId]     = useState('');
  const [date, setDate]             = useState(todayStr);
  const [notes, setNotes]           = useState('');
  const [qtys, setQtys]             = useState({});
  const [err, setErr]               = useState('');

  const { data: allTrips = [] }  = useGetVanTripsQuery();
  const { data: fromTrip }       = useGetVanTripQuery(fromTripId, { skip: !fromTripId });
  const [createTransfer, { isLoading }] = useCreateTransferMutation();

  const activeTrips = allTrips.filter(t => t.status === 'active');
  const toTrips     = activeTrips.filter(t => String(t.id) !== String(fromTripId));

  const variants = useMemo(() => {
    if (!fromTrip) return [];
    const vm = {};
    for (const load of fromTrip.loads || []) {
      if (load.type === 'transfer') continue;
      for (const item of load.items || []) {
        if (!vm[item.variant_name]) vm[item.variant_name] = { unit_price: Number(item.unit_price), total: 0 };
        vm[item.variant_name].total += item.quantity;
      }
    }
    for (const tr of fromTrip.transfer_outs || []) {
      for (const item of tr.items || []) {
        if (vm[item.variant_name]) vm[item.variant_name].total -= item.quantity;
      }
    }
    return Object.entries(vm).filter(([, d]) => d.total > 0).map(([name, d]) => ({ name, unit_price: d.unit_price, available: d.total }));
  }, [fromTrip]);

  useEffect(() => setQtys({}), [fromTripId]);

  const items = variants
    .filter(v => Number(qtys[v.name]) > 0)
    .map(v => ({ variant_name: v.name, quantity: Number(qtys[v.name]), unit_price: v.unit_price }));

  async function handleSubmit(e) {
    e.preventDefault(); setErr('');
    if (!fromTripId) return setErr('Select a source trip');
    if (!toTripId)   return setErr('Select a destination trip');
    if (!items.length) return setErr('Enter quantity for at least one item');
    for (const item of items) {
      const v = variants.find(x => x.name === item.variant_name);
      if (v && item.quantity > v.available) return setErr(`${item.variant_name}: only ${v.available} available`);
    }
    try {
      await createTransfer({ from_trip_id: fromTripId, to_trip_id: toTripId, date, notes, items }).unwrap();
      onClose();
    } catch (ex) { setErr(ex?.data?.error || 'Failed to create transfer'); }
  }

  const fromLabel = t => `${t.driver_name}${t.vehicle_no ? ` (${t.vehicle_no})` : ''} — Trip #${t.id}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-5 shrink-0" style={{ background: 'linear-gradient(135deg, #4c1d95 0%, #7c3aed 100%)' }}>
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-white text-lg">New Transfer</h2>
              <p className="text-purple-200 text-xs mt-0.5">Move stock between active van trips — no warehouse movement</p>
            </div>
            <button onClick={onClose} className="text-white/70 hover:text-white text-2xl font-bold leading-none w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10">&times;</button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1">
            {err && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{err}</p>}

            {/* From → To */}
            <div className="grid grid-cols-[1fr_40px_1fr] gap-2 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">From Trip *</label>
                <select value={fromTripId} onChange={e => { setFromTripId(e.target.value); setToTripId(''); }} required
                  className="w-full border-2 border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-400 outline-none">
                  <option value="">Select source trip…</option>
                  {activeTrips.map(t => <option key={t.id} value={t.id}>{fromLabel(t)}</option>)}
                </select>
              </div>
              <div className="flex items-center justify-center pb-1">
                <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: 'linear-gradient(135deg,#4c1d95,#7c3aed)' }}>
                  <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M17 8l4 4m0 0l-4 4m4-4H3"/></svg>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">To Trip *</label>
                <select value={toTripId} onChange={e => setToTripId(e.target.value)} required
                  className="w-full border-2 border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-400 outline-none">
                  <option value="">Select destination trip…</option>
                  {toTrips.map(t => <option key={t.id} value={t.id}>{fromLabel(t)}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Date *</label>
                <input type="date" value={date} onChange={e => setDate(e.target.value)} required
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-purple-500 outline-none" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Notes</label>
                <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional…"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-purple-500 outline-none" />
              </div>
            </div>

            {/* Stock table */}
            {fromTripId && (
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                  Source Van Stock
                  {fromTrip && <span className="ml-2 normal-case font-normal text-slate-400">— enter qty to transfer</span>}
                </label>
                {!fromTrip ? (
                  <div className="text-center py-8 text-slate-400 text-sm">Loading stock…</div>
                ) : variants.length === 0 ? (
                  <div className="text-center py-8 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-slate-400 text-sm">No transferable stock in this trip</div>
                ) : (
                  <div className="rounded-xl overflow-hidden border border-slate-200">
                    <div className="grid grid-cols-[1fr_90px_110px] text-xs font-semibold text-slate-400 uppercase tracking-wide px-4 py-2.5 bg-slate-50 border-b border-slate-100">
                      <span>Product</span>
                      <span className="text-right">Available</span>
                      <span className="text-right pr-1">Transfer Qty</span>
                    </div>
                    <div className="divide-y divide-slate-100 bg-white">
                      {variants.map(v => {
                        const qty = Number(qtys[v.name] || 0);
                        const over = qty > v.available;
                        return (
                          <div key={v.name} className={`grid grid-cols-[1fr_90px_110px] items-center px-4 py-2.5 ${over ? 'bg-red-50' : ''}`}>
                            <span className="text-sm font-medium text-slate-700 truncate pr-2">{v.name}</span>
                            <span className={`text-sm text-right tabular-nums font-semibold ${over ? 'text-red-500' : 'text-slate-500'}`}>{v.available}</span>
                            <div className="flex justify-end">
                              <input
                                type="number"
                                value={qtys[v.name] || ''}
                                onChange={e => setQtys(prev => ({ ...prev, [v.name]: e.target.value }))}
                                onFocus={e => e.target.select()}
                                min="0" max={v.available} placeholder="0"
                                className={`w-20 border rounded-lg px-2 py-1.5 text-sm text-right outline-none focus:ring-2 ${over ? 'border-red-300 focus:ring-red-400 bg-red-50' : 'border-slate-200 focus:ring-purple-400'}`}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {items.length > 0 && (
                      <div className="px-4 py-2.5 bg-purple-50 border-t border-purple-100 flex items-center justify-between">
                        <span className="text-xs text-purple-600 font-semibold">{items.length} item{items.length > 1 ? 's' : ''} selected</span>
                        <span className="text-xs text-purple-500">{items.reduce((s, i) => s + i.quantity, 0)} units total</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="px-6 py-4 border-t border-slate-100 flex gap-2 shrink-0">
            <button type="button" onClick={onClose}
              className="flex-1 px-5 py-2.5 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={isLoading}
              className="flex-1 px-6 py-2.5 text-white text-sm font-semibold rounded-xl disabled:opacity-60"
              style={{ background: 'linear-gradient(135deg, #4c1d95, #7c3aed)' }}>
              {isLoading ? 'Transferring…' : 'Confirm Transfer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function TransfersSection() {
  const { data: transfers = [], isLoading } = useGetTransfersQuery();
  const [deleteTransfer, { isLoading: isDeleting }] = useDeleteTransferMutation();
  const [showCreate, setShowCreate] = useState(false);

  async function handleDelete(tr) {
    if (!confirm('Delete this transfer? The stock will be removed from the destination trip.')) return;
    try { await deleteTransfer(tr.id).unwrap(); } catch (ex) { alert(ex?.data?.error || 'Failed'); }
  }

  if (isLoading) return <div className="text-center py-16 text-slate-400 text-sm">Loading…</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-2xl px-5 py-3.5 shadow-sm" style={{ background: 'linear-gradient(135deg, #4c1d95 0%, #7c3aed 100%)' }}>
        <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/></svg>
        <span className="text-sm font-bold text-white">Van-to-Van Transfers</span>
        <span className="ml-2 text-xs font-bold px-2.5 py-1 rounded-full bg-white/20 text-white tabular-nums">{transfers.length} record{transfers.length !== 1 ? 's' : ''}</span>
        <button onClick={() => setShowCreate(true)}
          className="ml-auto flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-white text-purple-700 rounded-xl hover:bg-purple-50 transition-colors shadow-sm">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
          New Transfer
        </button>
      </div>

      {transfers.length === 0 ? (
        <div className="text-center py-24">
          <div className="w-16 h-16 rounded-3xl mx-auto mb-4 flex items-center justify-center" style={{ background: 'linear-gradient(135deg,#ede9fe,#ddd6fe)' }}>
            <svg className="w-8 h-8 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/></svg>
          </div>
          <p className="text-base font-bold text-slate-700 mb-1">No transfers yet</p>
          <p className="text-sm text-slate-400 mb-4">Move stock directly between active van trips</p>
          <button onClick={() => setShowCreate(true)}
            className="px-5 py-2.5 text-sm font-bold rounded-xl text-white shadow-sm"
            style={{ background: 'linear-gradient(135deg,#4c1d95,#7c3aed)' }}>
            + New Transfer
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ background: '#4c1d95' }}>
                <th className="text-left px-4 py-3 font-semibold text-white text-xs uppercase tracking-wide">Date</th>
                <th className="text-left px-4 py-3 font-semibold text-white text-xs uppercase tracking-wide">From</th>
                <th className="text-left px-4 py-3 font-semibold text-white text-xs uppercase tracking-wide">To</th>
                <th className="text-left px-4 py-3 font-semibold text-white text-xs uppercase tracking-wide">Items</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transfers.map(tr => (
                <tr key={tr.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-500 text-xs">{fmtD(tr.date)}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800 text-xs">{tr.from_trip?.driver_name || `Trip #${tr.from_trip_id}`}</div>
                    {tr.from_trip?.vehicle_no && <div className="text-slate-400 text-[11px]">{tr.from_trip.vehicle_no}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800 text-xs">{tr.to_trip?.driver_name || `Trip #${tr.to_trip_id}`}</div>
                    {tr.to_trip?.vehicle_no && <div className="text-slate-400 text-[11px]">{tr.to_trip.vehicle_no}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {(tr.items || []).map((item, i) => (
                        <span key={i} className="text-[11px] bg-purple-50 border border-purple-100 text-purple-700 font-medium px-2 py-0.5 rounded-full">
                          {item.variant_name} ×{item.quantity}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <button onClick={() => handleDelete(tr)} disabled={isDeleting}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-red-500 text-white hover:bg-red-600 rounded-lg transition-colors disabled:opacity-60">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showCreate && <CreateTransferModal onClose={() => setShowCreate(false)} />}
    </div>
  );
}

// ── Vans Management ────────────────────────────────────────────────────────────

function VansSection() {
  const { data: vans = [], isLoading } = useGetVansQuery();
  const [createVan, { isLoading: isCreating }] = useCreateVanMutation();
  const [updateVan, { isLoading: isUpdating }] = useUpdateVanMutation();
  const [deleteVan] = useDeleteVanMutation();
  const [modal, setModal] = useState(null); // null | { mode:'add' } | { mode:'edit', van }

  async function handleSave(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = { name: fd.get('name'), vehicle_no: fd.get('vehicle_no') };
    try {
      if (modal.mode === 'add') await createVan(body).unwrap();
      else await updateVan({ id: modal.van.id, ...body }).unwrap();
      setModal(null);
    } catch (ex) {
      alert(ex?.data?.error || 'Failed to save');
    }
  }

  async function handleDelete(van) {
    if (!confirm(`Remove van "${van.name}"?`)) return;
    try { await deleteVan(van.id).unwrap(); } catch (ex) { alert(ex?.data?.error || 'Failed'); }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button onClick={() => setModal({ mode: 'add' })}
          className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 shadow-sm transition-all">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/>
          </svg>
          Add Van
        </button>
      </div>

      {isLoading ? (
        <div className="text-center py-16 text-slate-400 text-sm">Loading…</div>
      ) : vans.length === 0 ? (
        <div className="text-center py-20 text-slate-400">
          <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg className="w-7 h-7 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z"/>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10l2.25 0M13 16H9m4 0h5m-9-5h9M5 11V7h7v4"/>
            </svg>
          </div>
          <p className="font-semibold text-slate-500">No vans registered yet</p>
          <button onClick={() => setModal({ mode: 'add' })}
            className="mt-4 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700">
            + Add Van
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ background: '#1e3a5f' }}>
                <th className="text-left px-4 py-3 font-semibold text-white text-xs uppercase tracking-wide">Van Name</th>
                <th className="text-left px-4 py-3 font-semibold text-white text-xs uppercase tracking-wide">Vehicle No</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vans.map(van => (
                <tr key={van.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-800">{van.name}</td>
                  <td className="px-4 py-3 text-slate-500">{van.vehicle_no || '—'}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <button onClick={() => setModal({ mode: 'edit', van })}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 rounded-lg transition-colors">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                        Edit
                      </button>
                      <button onClick={() => handleDelete(van)}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-red-500 text-white hover:bg-red-600 rounded-lg transition-colors">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                        Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-800">{modal.mode === 'add' ? 'Add Van' : 'Edit Van'}</h2>
              <button onClick={() => setModal(null)} className="text-slate-400 hover:text-slate-600 text-xl font-bold leading-none">&times;</button>
            </div>
            <form onSubmit={handleSave} className="px-6 py-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1">Van Name *</label>
                <input name="name" defaultValue={modal.van?.name || ''} required
                  placeholder="e.g. Van 01"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1">Vehicle No</label>
                <input name="vehicle_no" defaultValue={modal.van?.vehicle_no || ''}
                  placeholder="e.g. ABC-1234"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setModal(null)}
                  className="flex-1 px-4 py-2 text-sm font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50">
                  Cancel
                </button>
                <button type="submit" disabled={isCreating || isUpdating}
                  className="flex-1 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 disabled:opacity-60">
                  {isCreating || isUpdating ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main ───────────────────────────────────────────────────────────────────────

export default function VanSalesIndex() {
  const [section, setSection] = useState('trips');
  const [showCreate, setShowCreate] = useState(false);

  return (
    <div className="flex h-full min-h-screen bg-slate-100 dark:bg-[#111]">
      {/* Sidebar */}
      <aside className="w-56 shrink-0 flex flex-col bg-white dark:bg-[#1a1a1a] border-r border-slate-200 dark:border-[#2a2a2a]">
        <div className="px-4 py-5 border-b border-slate-200 dark:border-[#2a2a2a]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center shrink-0">
              <svg className="w-5 h-5 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z"/>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10l2.25 0M13 16H9m4 0h5m-9-5h9M5 11V7h7v4"/>
              </svg>
            </div>
            <div>
              <span className="font-bold text-slate-800 dark:text-white text-sm block leading-tight">Van Sales</span>
              <span className="text-slate-400 text-[10px]">Distribution</span>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(item => (
            <button key={item.key} onClick={() => setSection(item.key)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                section === item.key
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#2a2a2a] hover:text-slate-800 dark:hover:text-white'
              }`}>
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      {/* Main content */}
      <main className="flex-1 min-w-0 overflow-y-auto flex flex-col">
        {/* Header */}
        <div className="shrink-0 px-6 py-5 bg-white dark:bg-[#1a1a1a] border-b border-slate-200 dark:border-[#2a2a2a]">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-bold text-slate-800 dark:text-white">
                {section === 'vans' ? 'Van Management' : section === 'transfers' ? 'Van Transfers' : section === 'stock' ? 'Stock Overview' : 'Van Trips'}
              </h1>
              <p className="text-slate-400 text-xs mt-0.5">
                {section === 'vans' ? 'Register and manage your fleet' : section === 'transfers' ? 'Stock moved directly between active vans' : section === 'stock' ? 'Warehouse and active van stock in one view' : 'Track loads, refills and settlements'}
              </p>
            </div>
            {section === 'trips' && (
              <button onClick={() => setShowCreate(true)}
                className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 text-white text-sm font-bold rounded-xl hover:bg-blue-700 shadow-sm transition-all">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/>
                </svg>
                New Trip
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 p-6">
          {section === 'trips'     && <TripsSection onNew={() => setShowCreate(true)} />}
          {section === 'stock'     && <StockOverviewSection />}
          {section === 'transfers' && <TransfersSection />}
          {section === 'vans'      && <VansSection />}
        </div>
      </main>

      {showCreate && <CreateModal onClose={() => setShowCreate(false)} />}
    </div>
  );
}
