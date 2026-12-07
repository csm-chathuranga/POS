import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCreatePurchaseMutation } from '../../features/purchases/purchasesApi';
import { useGetSuppliersQuery } from '../../features/suppliers/suppliersApi';
import { api } from '../../app/baseApi';
import { useLocale } from '../../contexts/LocaleContext';
import { useTheme } from '../../contexts/ThemeContext';
import DatePicker from '../../components/DatePicker';

const searchApi = api.injectEndpoints({
  endpoints: build => ({
    searchProducts: build.query({ query: q => `/products/search?q=${encodeURIComponent(q)}` }),
  }),
  overrideExisting: false,
});

const today = () => new Date().toISOString().slice(0, 10);
const emptyItem = (p = null) => ({
  product_id:    p?.id     ?? '',
  product_name:  p?.name   ?? '',
  qty:           1,
  free_qty:      0,
  cost_price:    p?.cost_price ?? '',
  selling_price: p?.selling_price ?? '',
});

export default function PurchaseCreate() {
  const navigate = useNavigate();
  const { t } = useLocale();
  const [create, { isLoading }] = useCreatePurchaseMutation();
  const { data: suppliers = [] } = useGetSuppliersQuery();

  const [form, setForm] = useState({
    supplier_id: '', purchase_date: today(), status: 'received', paid: '', due_date: '', note: '', discount: '',
  });
  const [items, setItems]     = useState([]);
  const [search, setSearch]   = useState('');
  const [results, setResults] = useState([]);
  const [activeIdx, setActiveIdx] = useState(-1);

  useEffect(() => {
    const onKey = e => {
      if (e.key === 'F1') { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [err, setErr]         = useState('');
  const searchRef = useRef(null);
  const qtyRefs   = useRef({});
  const [trigger] = searchApi.useLazySearchProductsQuery();

  // ── Inline return state ──────────────────────────────────────────────────────
  const [returnOpen,    setReturnOpen]    = useState(false);
  const [returnType,    setReturnType]    = useState('damaged');
  const [returnItems,   setReturnItems]   = useState([]);
  const [returnSearch,  setReturnSearch]  = useState('');
  const [returnResults, setReturnResults] = useState([]);
  const [triggerReturn] = searchApi.useLazySearchProductsQuery();

  async function doSearch(q) {
    if (!q.trim()) { setResults([]); setActiveIdx(-1); return; }
    const r = await trigger(q);
    setResults(r.data || []);
    setActiveIdx(-1);
  }

  function addProduct(p) {
    setItems(prev => {
      const existing = prev.findIndex(i => i.product_id === p.id);
      if (existing >= 0) {
        return prev.map((item, idx) => idx === existing ? { ...item, qty: item.qty + 1 } : item);
      }
      return [...prev, emptyItem(p)];
    });
    setSearch('');
    setResults([]);
    setActiveIdx(-1);
    setTimeout(() => {
      const el = qtyRefs.current[p.id];
      if (el) { el.focus(); el.select(); }
    }, 0);
  }

  function removeItem(i) { setItems(prev => prev.filter((_, idx) => idx !== i)); }

  function updateItem(i, field, value) {
    setItems(prev => prev.map((item, idx) => idx === i ? { ...item, [field]: value } : item));
  }

  
  const subtotal   = items.reduce((sum, i) => sum + (parseFloat(i.cost_price) || 0) * (parseFloat(i.qty) || 0), 0);
  const discount   = Math.min(parseFloat(form.discount || 0), subtotal);
  const grandTotal = Math.max(0, subtotal - discount);
  const fmt = n => Number(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2 });

  async function handleSubmit(e) {
    e.preventDefault();
    setErr('');
    if (!form.supplier_id) return setErr('Please select a supplier');
    if (!items.length) return setErr(t('pur.add_row'));
    try {
      const payload = { ...form, subtotal, discount, total: grandTotal, items };
      if (returnItems.length > 0) {
        payload.return_items = returnItems.map(i => ({
          product_id: i.product_id, product_name: i.product_name,
          qty: parseFloat(i.qty), cost_price: parseFloat(i.cost_price) || 0,
        }));
        payload.return_type = returnType;
      }
      await create(payload).unwrap();
      navigate('/purchases');
    } catch (e) { setErr(e?.data?.error || t('lbl.error')); }
  }

  const set = f => e => setForm(p => ({ ...p, [f]: e.target.value }));
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <div className="p-3 sm:p-6 max-w-4xl mx-auto space-y-5">
      <h1 className={`text-xl font-bold ${isDark ? 'text-white' : 'text-slate-800'}`}>{t('pur.grn')}</h1>
      {err && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">{err}</p>}

      {/* Header */}
      <div className={`rounded-xl p-5 shadow-sm border grid grid-cols-2 md:grid-cols-4 gap-4 ${isDark ? 'bg-[#141414] border-[#2a2a2a]' : 'bg-white border-slate-100'}`}>
        <div>
          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('pur.supplier')}</label>
          <select value={form.supplier_id} onChange={set('supplier_id')}
            className={`w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white' : 'border-slate-200'}`}>
            <option value="">{t('pur.select_supplier')}</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('th.date')}</label>
          <DatePicker value={form.purchase_date} onChange={v => setForm(p => ({ ...p, purchase_date: v }))} isDark={isDark} />
        </div>
        <div>
          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('th.status')}</label>
          <select value={form.status} onChange={set('status')}
            className={`w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white' : 'border-slate-200'}`}>
            <option value="received">Received</option>
            <option value="pending">{t('lbl.pending')}</option>
            <option value="partial">Partial</option>
          </select>
        </div>
        <div>
          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('th.paid')}</label>
          <input type="number" min="0" step="0.01" value={form.paid} onChange={set('paid')} placeholder="0.00"
            className={`w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white' : 'border-slate-200'}`} />
        </div>
        <div>
          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('pur.due_date')}</label>
          <DatePicker value={form.due_date} onChange={v => setForm(p => ({ ...p, due_date: v }))} isDark={isDark} />
        </div>
        <div className="col-span-2 md:col-span-4">
          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('lbl.note')}</label>
          <input value={form.note} onChange={set('note')} placeholder={t('pur.optional_note')}
            className={`w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white placeholder-slate-600' : 'border-slate-200'}`} />
        </div>
      </div>

      {/* Product search */}
      <div className={`rounded-xl p-5 shadow-sm border space-y-3 ${isDark ? 'bg-[#141414] border-[#2a2a2a]' : 'bg-white border-slate-100'}`}>
        <h2 className={`text-sm font-bold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>{t('pur.items_title')}</h2>
        <div className="relative">
          <input ref={searchRef} value={search}
            onChange={e => { setSearch(e.target.value); doSearch(e.target.value); }}
            placeholder={t('pos.search_product')}
            className={`w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white placeholder-slate-600' : 'border-slate-200'}`}
            onKeyDown={e => {
              if (!results.length) return;
              if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, results.length - 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, 0)); }
              else if (e.key === 'Enter') { e.preventDefault(); if (activeIdx >= 0) addProduct(results[activeIdx]); }
              else if (e.key === 'Escape') { setResults([]); setActiveIdx(-1); }
            }} />
          {results.length > 0 && (
            <div className={`absolute z-20 left-0 right-0 mt-1 rounded-xl shadow-lg border max-h-60 overflow-y-auto ${isDark ? 'bg-[#141414] border-[#2a2a2a]' : 'bg-white border-slate-200'}`}>
              {results.map((p, idx) => (
                <button key={p.id} type="button" onClick={() => addProduct(p)}
                  className={`w-full text-left px-4 py-2.5 border-b last:border-0 ${isDark ? 'border-[#2a2a2a] hover:bg-[#1f1f1f]' : 'border-slate-100 hover:bg-blue-50'} ${idx === activeIdx ? (isDark ? 'bg-[#1f1f1f]' : 'bg-blue-50') : ''}`}>
                  <p className={`font-medium text-sm ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>{p.name}</p>
                  <p className="text-xs text-slate-400">Cost: Rs.{parseFloat(p.cost_price).toFixed(2)} | Stock: {p.stock_qty}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Items table */}
        {items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={`text-xs uppercase tracking-wider ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
                <tr>
                  <th className="text-left py-2 px-2 font-semibold">{t('th.product')}</th>
                  <th className="text-right py-2 px-2 font-semibold w-24">{t('th.qty')}</th>
                  <th className="text-right py-2 px-2 font-semibold w-20">Free</th>
                  <th className="text-right py-2 px-2 font-semibold w-28">{t('pur.unit_price')}</th>
                  <th className="text-right py-2 px-2 font-semibold w-28">{t('th.price')}</th>
                  <th className="text-right py-2 px-2 font-semibold w-28">{t('th.total')}</th>
                  <th className="w-8"></th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-[#2a2a2a]' : 'divide-slate-100'}`}>
                {items.map((item, i) => (
                  <tr key={i}>
                    <td className={`py-2 pr-3 font-medium ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>{item.product_name}</td>
                    <td className="py-2 pr-2">
                      <input type="number" min="0.001" step="0.001" value={item.qty}
                        ref={el => { if (el) qtyRefs.current[item.product_id] = el; }}
                        onChange={e => updateItem(i, 'qty', e.target.value)}
                        onFocus={e => e.target.select()}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); searchRef.current?.focus(); } }}
                        className={`w-full rounded border px-2 py-1 text-sm text-right outline-none focus:ring-1 focus:ring-blue-500 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white' : 'border-slate-200'}`} />
                    </td>
                    <td className="py-2 pr-2">
                      <input type="number" min="0" step="0.001" value={item.free_qty}
                        onChange={e => updateItem(i, 'free_qty', e.target.value)}
                        onFocus={e => e.target.select()}
                        className="w-full rounded border border-green-200 bg-green-50 px-2 py-1 text-sm text-right outline-none focus:ring-1 focus:ring-green-500" />
                    </td>
                    <td className="py-2 pr-2">
                      <input type="number" min="0" step="0.01" value={item.cost_price}
                        onChange={e => updateItem(i, 'cost_price', e.target.value)}
                        onFocus={e => e.target.select()}
                        className={`w-full rounded border px-2 py-1 text-sm text-right outline-none focus:ring-1 focus:ring-blue-500 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white' : 'border-slate-200'}`} />
                    </td>
                    <td className="py-2 pr-2">
                      <input type="number" min="0" step="0.01" value={item.selling_price}
                        onChange={e => updateItem(i, 'selling_price', e.target.value)}
                        onFocus={e => e.target.select()}
                        className={`w-full rounded border px-2 py-1 text-sm text-right outline-none focus:ring-1 focus:ring-blue-500 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white' : 'border-slate-200'}`} />
                    </td>
                    <td className={`py-2 text-right font-semibold pr-2 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {fmt((parseFloat(item.cost_price) || 0) * (parseFloat(item.qty) || 0))}
                    </td>
                    <td className="py-2">
                      <button type="button" onClick={() => removeItem(i)}
                        className="text-red-400 hover:text-red-600 transition-colors">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className={`border-t-2 ${isDark ? 'border-[#2a2a2a]' : 'border-slate-200'}`}>
                  <td colSpan={5} className={`pt-3 text-right text-sm pr-2 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>{t('lbl.subtotal')}</td>
                  <td className={`pt-3 text-right text-sm font-semibold pr-2 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Rs. {fmt(subtotal)}</td>
                  <td></td>
                </tr>
                <tr>
                  <td colSpan={5} className="pt-1 text-right text-sm text-slate-500 pr-2">Discount</td>
                  <td className="pt-1 pr-2">
                    <input type="number" min="0" step="0.01" value={form.discount}
                      onChange={set('discount')} placeholder="0.00"
                      onFocus={e => e.target.select()}
                      className={`w-full rounded border px-2 py-1 text-sm text-right outline-none focus:ring-1 focus:ring-blue-500 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white' : 'border-slate-200'}`} />
                  </td>
                  <td></td>
                </tr>
                <tr>
                  <td colSpan={5} className="pt-2 text-right font-bold text-slate-700 pr-2">{t('pur.grand_total')}</td>
                  <td className="pt-2 text-right font-bold text-slate-800 pr-2">Rs. {fmt(grandTotal)}</td>
                  <td></td>
                </tr>
                {parseFloat(form.paid) > 0 && (
                  <>
                    <tr>
                      <td colSpan={5} className="pt-1 text-right text-sm text-slate-500 pr-2">{t('th.paid')}</td>
                      <td className="pt-1 text-right text-sm font-semibold text-green-600 pr-2">Rs. {fmt(form.paid)}</td>
                      <td></td>
                    </tr>
                    <tr>
                      <td colSpan={5} className="pt-1 text-right text-sm text-slate-500 pr-2">{t('lbl.balance')}</td>
                      <td className="pt-1 text-right text-sm font-semibold text-red-500 pr-2">Rs. {fmt(Math.max(0, grandTotal - parseFloat(form.paid)))}</td>
                      <td></td>
                    </tr>
                  </>
                )}
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* ── Inline Return Items ─────────────────────────────────────────────── */}
      <div className="bg-white rounded-xl shadow-sm border border-orange-100">
        <button type="button" onClick={() => setReturnOpen(o => !o)}
          className="w-full flex items-center justify-between px-5 py-3 text-sm font-semibold text-orange-700 hover:bg-orange-50 rounded-xl transition-colors">
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6"/>
            </svg>
            Return Items to Supplier (Damaged / Expired)
            {returnItems.length > 0 && (
              <span className="bg-orange-100 text-orange-700 text-xs font-bold px-2 py-0.5 rounded-full">{returnItems.length}</span>
            )}
          </span>
          <svg className={`w-4 h-4 transition-transform ${returnOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/>
          </svg>
        </button>
        {returnOpen && (
          <div className="px-5 pb-5 space-y-3 border-t border-orange-100">
            <div className="flex items-center gap-3 pt-3">
              <label className="text-xs font-semibold text-slate-600 shrink-0">Return Type</label>
              <select value={returnType} onChange={e => setReturnType(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-orange-400">
                <option value="damaged">Damaged</option>
                <option value="expired">Expired</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="relative">
              <input value={returnSearch}
                onChange={async e => {
                  setReturnSearch(e.target.value);
                  if (e.target.value.trim()) {
                    const r = await triggerReturn(e.target.value);
                    setReturnResults(r.data || []);
                  } else { setReturnResults([]); }
                }}
                placeholder="Search product to return…"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-orange-400"
              />
              {returnResults.length > 0 && (
                <div className="absolute z-20 left-0 right-0 mt-1 bg-white rounded-xl shadow-lg border border-slate-200 max-h-48 overflow-y-auto">
                  {returnResults.map(p => (
                    <button key={p.id} type="button"
                      onClick={() => {
                        if (!returnItems.find(i => i.product_id === p.id))
                          setReturnItems(prev => [...prev, { product_id: p.id, product_name: p.name, qty: '1', cost_price: String(p.cost_price || '0') }]);
                        setReturnSearch(''); setReturnResults([]);
                      }}
                      className="w-full text-left px-4 py-2.5 border-b border-slate-100 last:border-0 hover:bg-orange-50 text-sm flex justify-between">
                      <span className="font-medium text-slate-800">{p.name}</span>
                      <span className="text-xs text-slate-400">Rs.{parseFloat(p.cost_price).toFixed(2)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {returnItems.length > 0 && (
              <table className="w-full text-sm">
                <thead className="text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left py-1 px-1 font-semibold">Product</th>
                    <th className="text-right py-1 px-1 font-semibold w-20">Qty</th>
                    <th className="text-right py-1 px-1 font-semibold w-28">Cost Price</th>
                    <th className="w-6"/>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {returnItems.map((item, i) => (
                    <tr key={item.product_id}>
                      <td className="py-1.5 px-1 font-medium text-slate-800">{item.product_name}</td>
                      <td className="py-1.5 px-1">
                        <input type="number" min="0.001" step="0.001" value={item.qty}
                          onChange={e => setReturnItems(p => p.map((it, idx) => idx === i ? { ...it, qty: e.target.value } : it))}
                          onFocus={e => e.target.select()}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-sm text-right outline-none focus:ring-1 focus:ring-orange-400" />
                      </td>
                      <td className="py-1.5 px-1">
                        <input type="number" min="0" step="0.01" value={item.cost_price}
                          onChange={e => setReturnItems(p => p.map((it, idx) => idx === i ? { ...it, cost_price: e.target.value } : it))}
                          onFocus={e => e.target.select()}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-sm text-right outline-none focus:ring-1 focus:ring-orange-400" />
                      </td>
                      <td className="py-1.5 px-1 text-center">
                        <button type="button" onClick={() => setReturnItems(p => p.filter((_, idx) => idx !== i))}
                          className="text-red-400 hover:text-red-600">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      <div className="flex justify-end gap-3">
        <button type="button" onClick={() => navigate('/purchases')}
          className={`px-5 py-2 rounded-lg border text-sm font-medium transition-colors ${isDark ? 'border-[#2a2a2a] text-slate-400 hover:bg-[#1f1f1f]' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
          {t('btn.cancel')}
        </button>
        <button type="button" disabled={isLoading || !items.length} onClick={handleSubmit}
          className="px-5 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60 transition-colors">
          {isLoading ? t('lbl.loading') : t('pur.save_purchase')}
        </button>
      </div>
    </div>
  );
}
