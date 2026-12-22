import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import SearchableSelect from '../../components/SearchableSelect';
import JsBarcode from 'jsbarcode';
import { Link, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  useGetProductsQuery,
  useDeleteProductMutation,
  useUpdateProductMutation,
  useGetCategoriesQuery,
} from '../../features/products/productsApi';
import { selectToken } from '../../features/auth/authSlice';
import { getApiUrl } from '../../config/runtimeConfig';
import { useLocale } from '../../contexts/LocaleContext';
import { useConnectivity } from '../../contexts/ConnectivityContext';
import { useTheme } from '../../contexts/ThemeContext';
import { getLocalProducts, getLocalCategories } from '../../services/cacheSync';
import ConfirmModal from '../../components/ConfirmModal';

const SAMPLE_CSV_HEADERS = 'name,barcode,selling_price,cost_price,wholesale_price,stock_qty,alert_qty,unit';
const SAMPLE_CSV_ROW     = 'Sample Product,123456,100.00,70.00,80.00,50,5,pcs';

function printBarcode(product, qty = 1, shopName = '') {
  const code = product.barcode || String(product.id).padStart(6, '0');
  const isEan13 = /^\d{13}$/.test(code);
  const isEan8  = /^\d{8}$/.test(code);
  const fmt = isEan13 ? 'EAN13' : isEan8 ? 'EAN8' : 'CODE128';

  // Pre-render barcode SVG client-side — fall back to CODE128 if EAN check digit is invalid
  const svgNode = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  try {
    JsBarcode(svgNode, code, { format: fmt, width: 1.0, height: 16, displayValue: false, margin: 0 });
  } catch {
    JsBarcode(svgNode, code, { format: 'CODE128', width: 1.0, height: 16, displayValue: false, margin: 0 });
  }
  const svgHtml = svgNode.outerHTML;

  const css = `
    @page { size: 30mm 20mm; margin: 0; }
    *{box-sizing:border-box;margin:0;padding:0}
    .label{
      width:30mm;height:20mm;overflow:hidden;
      font-family:Arial,sans-serif;text-align:center;
      padding:1mm;padding-top:2mm;
      display:flex;flex-direction:column;align-items:center;justify-content:center;
      page-break-after:always;
    }
    svg{display:block;width:22mm;height:auto}
    p{font-size:4pt;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;width:26mm}
    .shop{font-weight:bold;font-size:6pt;text-transform:uppercase;letter-spacing:0.03em}
    .name{font-weight:bold;font-size:7pt}
    .price{font-weight:bold;font-size:8pt;color:#000}
    .orig{font-size:6pt;text-decoration:line-through;text-decoration-thickness:0.5px;font-weight:normal;color:#000}
  `;

  const labelInner = `
    ${shopName ? `<p class="shop">${shopName.replace(/</g,'&lt;')}</p>` : ''}
    ${svgHtml}
    <p class="name">${(product.name_si || product.name).replace(/</g,'&lt;')}</p>
    ${product.our_price && Number(product.our_price) !== Number(product.selling_price || 0)
      ? `<p class="orig">Rs. ${Number(product.selling_price||0).toFixed(2)}</p>
         <p class="price">Rs. ${Number(product.our_price).toFixed(2)}</p>`
      : `<p class="price">Rs. ${Number(product.selling_price||0).toFixed(2)}</p>`
    }
  `;

  const count = Math.max(1, qty);
  // All copies embedded as divs in one document — avoids driver-level copies which
  // some label printers process one-by-one causing severe delays on large qty.
  const combinedHtml = `<!DOCTYPE html><html><head><title>Barcode</title><style>${css}</style></head><body>
    ${Array(count).fill(`<div class="label">${labelInner}</div>`).join('')}
  </body></html>`;

  if (window.electronAPI?.printBarcode) {
    return window.electronAPI.printBarcode(combinedHtml, { copies: 1 })
      .then(r => { if (r && !r.success) alert('Barcode print failed: ' + (r.error || 'unknown')); })
      .catch(err => alert('Barcode print error: ' + err.message));
  }

  // Browser fallback
  const win = window.open('', '_blank', 'width=380,height=260');
  if (!win) return Promise.resolve();
  win.document.open();
  win.document.write(combinedHtml.replace('</head>', '<script>setTimeout(()=>window.print(),300)</script></head>'));
  win.document.close();
  return Promise.resolve();
}

function downloadSampleCSV() {
  const csv  = [SAMPLE_CSV_HEADERS, SAMPLE_CSV_ROW].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = 'products_import_sample.csv';
  a.click(); URL.revokeObjectURL(url);
}

const fmtPrice = n =>
  'Rs. ' + Number(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtStock = (qty, unit) => {
  const n = parseFloat(qty || 0);
  return (Number.isInteger(n) ? n : n.toFixed(2)) + ' ' + (unit || 'pcs');
};

function SortIcon({ col, sortBy, sortDir }) {
  if (sortBy !== col) return <span className="text-slate-300 text-[10px]">⇅</span>;
  return <span className="text-blue-600 text-[10px]">{sortDir === 'asc' ? '▲' : '▼'}</span>;
}

const ALL_COLS = [
  { key: 'image',     label: 'Image' },
  { key: 'barcode',   label: 'Barcode' },
  { key: 'category',  label: 'Category' },
  { key: 'selling',   label: 'Sell Price' },
  { key: 'our_price', label: 'Our Price' },
  { key: 'stock',     label: 'Stock' },
  { key: 'status',    label: 'Status' },
];
const DEFAULT_COLS = ALL_COLS.map(c => c.key);

export default function ProductsIndex() {
  const { t } = useLocale();
  const { isOnline } = useConnectivity();
  const token = useSelector(selectToken);
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const searchRef = useRef(null);
  const [exporting, setExporting] = useState(false);
  const [shopName, setShopName] = useState('');

  useEffect(() => {
    fetch(`${getApiUrl()}/api/settings/public`).then(r => r.json()).then(d => setShopName(d.shop_name || '')).catch(() => {});
  }, []);

  async function handleExport() {
    setExporting(true);
    try {
      const res = await fetch(`${getApiUrl()}/products/export`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const blob = await res.blob();
      const name = res.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'products.csv';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      URL.revokeObjectURL(a.href);
    } finally {
      setExporting(false);
    }
  }

  const [searchParams] = useSearchParams();
  const initLowStock = searchParams.get('low_stock') === 'true';

  // Restore list position (page/filters/sort) when coming back from edit etc.
  const saved = useMemo(() => {
    if (initLowStock) return {};
    try { return JSON.parse(sessionStorage.getItem('products_list_state') || '{}'); } catch { return {}; }
  }, []);
  const [search, setSearch]     = useState(saved.search || '');
  const [catId,  setCatId]      = useState(saved.catId || '');
  const [filter, setFilter]     = useState(initLowStock ? 'low_stock' : (saved.filter || 'all'));
  const [page,   setPage]       = useState(saved.page || 1);
  const [viewAll, setViewAll]   = useState(() => localStorage.getItem('products_viewAll') === 'true');
  const [applied, setApplied]   = useState({ search: saved.search || '', category_id: saved.catId || '', low_stock: initLowStock || saved.filter === 'low_stock', promo: saved.filter === 'promo' });

  const [offlineProducts,   setOfflineProducts]   = useState([]);
  const [offlineCategories, setOfflineCategories] = useState([]);
  const [sortBy,  setSortBy]  = useState(saved.sortBy || '');
  const [sortDir, setSortDir] = useState(saved.sortDir || 'asc');

  useEffect(() => {
    sessionStorage.setItem('products_list_state', JSON.stringify({ page, search, catId, filter, sortBy, sortDir }));
  }, [page, search, catId, filter, sortBy, sortDir]);

  useEffect(() => {
    if (!isOnline) {
      getLocalProducts().then(setOfflineProducts);
      getLocalCategories().then(setOfflineCategories);
    }
  }, [isOnline]);

  const sortParams = sortBy ? { sort_by: sortBy, sort_dir: sortDir } : {};
  const { data, isLoading, isFetching } = useGetProductsQuery(
    viewAll
      ? { page: 1, limit: 9999, active: '1', ...sortParams }
      : {
          active: '1',
          ...(applied.search      ? { search:      applied.search }      : {}),
          ...(applied.category_id ? { category_id: applied.category_id } : {}),
          ...(applied.low_stock   ? { low_stock:   'true' }              : {}),
          ...(applied.promo       ? { promo:       'true' }              : {}),
          ...sortParams,
          page,
        },
    { skip: !isOnline }
  );
  const { data: categories = [] } = useGetCategoriesQuery(undefined, { skip: !isOnline });
  const [deleteProduct]  = useDeleteProductMutation();
  const [updateProduct]  = useUpdateProductMutation();

  const displayCategories = isOnline ? categories : offlineCategories;

  const offlineFiltered = useMemo(() => {
    if (isOnline) return [];
    let result = offlineProducts;
    if (applied.search) {
      const q = applied.search.toLowerCase();
      result = result.filter(p => p.name?.toLowerCase().includes(q) || p.barcode?.includes(applied.search));
    }
    if (applied.category_id) result = result.filter(p => String(p.category_id) === String(applied.category_id));
    if (applied.low_stock)   result = result.filter(p => parseFloat(p.stock_qty) <= parseFloat(p.alert_qty || 0));
    if (applied.promo)       result = result.filter(p => p.promo_price);
    return result;
  }, [isOnline, offlineProducts, applied]);

  const serverRows = isOnline ? (data?.data || []) : offlineFiltered;
  const baseRows = useMemo(() => {
    if (!viewAll || !isOnline) return serverRows;
    let result = serverRows;
    if (applied.search) {
      const q = applied.search.toLowerCase();
      result = result.filter(p => p.name?.toLowerCase().includes(q) || p.barcode?.includes(applied.search));
    }
    if (applied.category_id) result = result.filter(p => String(p.category_id) === String(applied.category_id));
    if (applied.low_stock)   result = result.filter(p => parseFloat(p.stock_qty) <= parseFloat(p.alert_qty || 0));
    if (applied.promo)       result = result.filter(p => p.promo_price);
    return result;
  }, [viewAll, isOnline, serverRows, applied]);
  const rows = baseRows;

  function toggleSort(col) {
    if (sortBy === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortBy(col); setSortDir('asc'); }
    setPage(1);
  }

  const [visibleCols, setVisibleCols] = useState(() => {
    try { return JSON.parse(localStorage.getItem('products_cols') || 'null') || DEFAULT_COLS; }
    catch { return DEFAULT_COLS; }
  });
  const [colsOpen, setColsOpen] = useState(false);
  const colsRef = useRef(null);
  useEffect(() => {
    const h = e => { if (colsRef.current && !colsRef.current.contains(e.target)) setColsOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  function toggleCol(key) {
    setVisibleCols(prev => {
      const next = prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key];
      localStorage.setItem('products_cols', JSON.stringify(next));
      return next;
    });
  }
  const col = key => visibleCols.includes(key);

  const [printModal,   setPrintModal]   = useState(null);  // { product }
  const [printQty,     setPrintQty]     = useState(1);
  const [printingIds,  setPrintingIds]  = useState(new Set());

  function openPrintModal(product) {
    setPrintModal({ product });
    setPrintQty(1);
  }

  async function confirmPrint() {
    const { product } = printModal;
    const qty = Math.max(1, parseInt(printQty) || 1);
    setPrintModal(null);

    let p = product;
    if (!p.barcode) {
      const generated = String(p.id).padStart(6, '0');
      updateProduct({ id: p.id, barcode: generated }); // fire and forget — don't block printing
      p = { ...p, barcode: generated };
    }

    setPrintingIds(prev => new Set(prev).add(p.id));
    try {
      await printBarcode(p, qty, shopName);
    } catch (err) {
      alert('Barcode print failed: ' + err.message);
    } finally {
      setPrintingIds(prev => { const s = new Set(prev); s.delete(p.id); return s; });
    }
  }


  // F1 → focus search
  useEffect(() => {
    const onKey = e => {
      if (e.key === 'F1') { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (search === applied.search) return; // nothing changed (e.g. restored on mount) — keep the page
    if (search.length === 0) {
      setApplied(a => ({ ...a, search: '' }));
      setPage(1);
      return;
    }
    if (search.length < 2) return;
    const timer = setTimeout(() => {
      setApplied(a => ({ ...a, search }));
      setPage(1);
    }, 600);
    return () => clearTimeout(timer);
  }, [search]);

  function applySearch(e) {
    if (e) e.preventDefault();
    if (search.length > 0 && search.length < 2) return;
    setApplied({ search, category_id: catId, low_stock: filter === 'low_stock', promo: filter === 'promo' });
    setPage(1);
  }

  function handleFilterToggle(val) {
    setFilter(val);
    setApplied(a => ({ ...a, low_stock: val === 'low_stock', promo: val === 'promo' }));
    setPage(1);
  }

  const [deleteConfirm, setDeleteConfirm] = useState(null); // { id, name }

  function handleDelete(id, name) {
    setDeleteConfirm({ id, name });
  }

  async function confirmDelete() {
    await deleteProduct(deleteConfirm.id);
    setDeleteConfirm(null);
  }


  return (
    <>
    {deleteConfirm && (
      <ConfirmModal
        message={`Delete "${deleteConfirm.name}"?`}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteConfirm(null)}
      />
    )}
    <div className="p-3 sm:p-6 space-y-4">

      {/* Top toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Search */}
        <div className="relative flex-1 min-w-0 w-full sm:min-w-60">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
            </svg>
          </span>
          <input
            ref={searchRef}
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={t('pos.search_product')}
            className={`w-full pl-9 pr-4 py-2 rounded-lg border text-sm outline-none focus:ring-2 focus:ring-blue-500 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white placeholder-slate-600' : 'bg-white border-slate-200'}`}
          />
          {search.length === 1 && (
            <p className="absolute left-0 top-full mt-1 text-[11px] text-white bg-slate-700 rounded px-2 py-0.5 z-50 whitespace-nowrap shadow">Type 1 more character…</p>
          )}
        </div>

        {/* Category */}
        <div className="w-48">
          <SearchableSelect
            value={catId}
            onChange={val => {
              setCatId(val);
              setApplied(a => ({ ...a, category_id: val }));
              setPage(1);
            }}
            options={displayCategories.map(c => ({ value: String(c.id), label: c.name?.length > 50 ? c.name.slice(0, 50) + '…' : c.name }))}
            placeholder={`${t('lbl.all')} ${t('prod.category')}`}
          />
        </div>

        {/* All / Low Stock / Promo toggle */}
        <div className={`flex rounded-lg border overflow-hidden ${isDark ? 'border-[#2a2a2a] bg-[#141414]' : 'border-slate-200 bg-white'}`}>
          <button
            onClick={() => handleFilterToggle('all')}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              filter === 'all' ? 'bg-blue-600 text-white' : isDark ? 'text-slate-400 hover:bg-[#1f1f1f]' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t('lbl.all')}
          </button>
          <button
            onClick={() => handleFilterToggle('low_stock')}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-l transition-colors ${isDark ? 'border-[#2a2a2a]' : 'border-slate-200'} ${
              filter === 'low_stock' ? 'bg-orange-500 text-white border-orange-500' : isDark ? 'text-slate-400 hover:bg-[#1f1f1f]' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            </svg>
            {t('dash.low_stock')}
          </button>
          <button
            onClick={() => handleFilterToggle('promo')}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-l transition-colors ${isDark ? 'border-[#2a2a2a]' : 'border-slate-200'} ${
              filter === 'promo' ? 'bg-orange-500 text-white border-orange-500' : isDark ? 'text-slate-400 hover:bg-[#1f1f1f]' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 0 1 0 2.828l-7 7a2 2 0 0 1-2.828 0l-7-7A2 2 0 0 1 3 12V7a2 2 0 0 1 2-2z" />
            </svg>
            {t('prod.promo_section')}
          </button>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          {!isOnline && (
            <span className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-700 text-xs font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" /> Offline – add/edit disabled
            </span>
          )}
          <button
            onClick={() => { setViewAll(v => { localStorage.setItem('products_viewAll', String(!v)); return !v; }); setPage(1); }}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg border transition-colors shadow-sm ${viewAll ? 'bg-slate-800 text-white border-slate-800 hover:bg-slate-700' : isDark ? 'bg-[#1f1f1f] text-slate-300 border-[#2a2a2a] hover:bg-[#252525]' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
            </svg>
            {viewAll ? 'Paginated' : 'View All'}
          </button>
          <button
            onClick={handleExport}
            disabled={exporting}
            className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-lg hover:bg-emerald-700 transition-colors shadow-sm disabled:opacity-60"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          {isOnline && (
            <Link
              to="/products/create"
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors shadow-sm"
            >
              <span className="text-lg leading-none">+</span> {t('btn.new_product')}
            </Link>
          )}
        </div>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden space-y-2">
        {(isLoading || isFetching) && (
          <div className={`flex flex-col items-center justify-center py-16 rounded-xl border gap-3 ${isDark ? 'bg-[#141414] border-[#2a2a2a]' : 'bg-white border-slate-100'}`}>
            <svg className="w-8 h-8 animate-spin text-blue-500" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
            </svg>
            <span className="text-sm text-slate-400">{t('lbl.loading')}</span>
          </div>
        )}
        {!isLoading && !isFetching && rows.length === 0 && (
          <div className={`p-8 text-center text-sm rounded-xl border ${isDark ? 'text-slate-500 bg-[#141414] border-[#2a2a2a]' : 'text-slate-400 bg-white border-slate-100'}`}>{isOnline ? t('prod.no_products') : 'No cached products'}</div>
        )}
        {rows.map(p => {
          const isLow = parseFloat(p.stock_qty) <= parseFloat(p.alert_qty);
          return (
            <div key={p.id} className={`rounded-xl border shadow-sm p-4 ${isDark ? 'bg-[#141414] border-[#2a2a2a]' : 'bg-white border-slate-300'}`}>
              <div className="flex gap-3 mb-3">
                {/* Image */}
                {p.image ? (
                  <img src={p.image} alt={p.name} className="w-12 h-12 rounded-lg object-cover border border-slate-100 shrink-0" />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-300 shrink-0">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <rect x="3" y="3" width="18" height="18" rx="2" strokeWidth={1.5}/>
                      <circle cx="8.5" cy="8.5" r="1.5" strokeWidth={1.5}/>
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 15l-5-5L5 21"/>
                    </svg>
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className={`font-semibold truncate ${isDark ? 'text-white' : 'text-slate-800'}`}>{p.name}</p>
                      {p.name_si && <p className={`text-xs truncate ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{p.name_si}</p>}
                    </div>
                    <span className={`shrink-0 text-xs px-2 py-0.5 rounded-full font-semibold ${p.active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                      {p.active ? t('lbl.active') : t('lbl.inactive')}
                    </span>
                  </div>
                  <div className={`flex items-center gap-3 mt-1 text-xs ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                    <span>{p.category?.name || '—'}</span>
                    {p.barcode && <span className="font-mono">{p.barcode}</span>}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between mb-3">
                <div className="flex gap-3 items-center flex-wrap">
                  <div>
                    <p className="text-[10px] text-slate-400 font-semibold uppercase">Sell</p>
                    {p.promo_price ? (
                      <div className="flex items-center gap-1">
                        <span className="font-bold text-orange-500 text-sm">{fmtPrice(p.promo_price)}</span>
                        <span className="text-xs text-slate-400 line-through">{fmtPrice(p.selling_price)}</span>
                      </div>
                    ) : (
                      <span className="font-semibold text-green-600 text-sm">{fmtPrice(p.selling_price)}</span>
                    )}
                  </div>
                  {p.our_price && (
                    <div>
                      <p className="text-[10px] text-slate-400 font-semibold uppercase">Our Price</p>
                      <span className="font-bold text-blue-600 text-sm">{fmtPrice(p.our_price)}</span>
                    </div>
                  )}
                </div>
                <span className={`text-sm font-medium ${isLow ? 'text-red-600' : 'text-slate-700'}`}>
                  {fmtStock(p.stock_qty, p.unit)}
                </span>
              </div>
              <div className={`flex gap-2 pt-2 border-t ${isDark ? 'border-[#2a2a2a]' : 'border-slate-200'}`}>
                <button onClick={() => openPrintModal(p)} disabled={printingIds.has(p.id)}
                  className="flex-1 py-1.5 text-xs font-semibold bg-slate-700 text-white hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-40 flex items-center justify-center gap-1">
                  {printingIds.has(p.id)
                    ? <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
                    : <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6v-8z"/></svg>
                  }
                  {t('btn.print')}
                </button>
                {isOnline && (
                  <Link to={`/products/${p.id}/edit`}
                    className="flex-1 py-1.5 text-xs font-semibold bg-amber-500 text-white hover:bg-amber-600 rounded-lg transition-colors flex items-center justify-center gap-1">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5m-1.414-9.414a2 2 0 1 1 2.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                    {t('btn.edit')}
                  </Link>
                )}
                {isOnline && (
                  <button onClick={() => handleDelete(p.id, p.name)}
                    className="flex-1 py-1.5 text-xs font-semibold bg-red-600 text-white hover:bg-red-700 rounded-lg transition-colors flex items-center justify-center gap-1">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0 1 16.138 21H7.862a2 2 0 0 1-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v3M4 7h16"/></svg>
                    {t('btn.delete')}
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {!viewAll && data && data.last_page > 1 && (
          <div className="flex items-center justify-between px-2 py-2 text-sm text-slate-500">
            <span>{data.total} {t('nav.products')}</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50">{'‹'}</button>
              <span className="px-2 py-1">{page} / {data.last_page}</span>
              <button disabled={page >= data.last_page} onClick={() => setPage(p => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50">{'›'}</button>
            </div>
          </div>
        )}
      </div>

      {/* Desktop table */}
      <div className={`hidden md:block rounded-b-xl shadow-sm border overflow-hidden ${isDark ? 'bg-[#141414] border-[#2a2a2a]' : 'bg-white border-slate-300'}`}>
        {(isLoading || isFetching) ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <svg className="w-8 h-8 animate-spin text-blue-500" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
            </svg>
            <span className={`text-sm ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{t('lbl.loading')}</span>
          </div>
        ) : (
          <>
          {/* MUI-style table toolbar */}
          <div className={`flex items-center justify-between px-4 py-2 border-b ${isDark ? 'border-[#2a2a2a]' : 'border-slate-200'}`}>
            <span className={`text-xs font-medium ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
              {rows.length} {t('nav.products')}
            </span>
            <div ref={colsRef} className="relative">
              <button onClick={() => setColsOpen(o => !o)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  colsOpen
                    ? isDark ? 'bg-blue-900/30 border-blue-700/50 text-blue-400' : 'bg-blue-50 border-blue-300 text-blue-700'
                    : isDark ? 'border-[#2a2a2a] text-slate-400 hover:bg-[#1f1f1f]' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}>
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2"/>
                </svg>
                Columns
                <svg className={`w-3 h-3 transition-transform ${colsOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/>
                </svg>
              </button>
              {colsOpen && (
                <div className={`absolute right-0 z-50 mt-1 rounded-xl border shadow-2xl overflow-hidden w-48 ${isDark ? 'bg-[#141414] border-[#2a2a2a]' : 'bg-white border-slate-200'}`}>
                  <div className={`px-3 py-2 text-[10px] font-bold uppercase tracking-wider border-b ${isDark ? 'text-slate-500 border-[#2a2a2a]' : 'text-slate-400 border-slate-100'}`}>
                    Show / Hide Columns
                  </div>
                  <div className="p-1.5">
                    {ALL_COLS.map(c => (
                      <label key={c.key} className={`flex items-center gap-2.5 px-2 py-1.5 rounded-lg cursor-pointer transition-colors ${isDark ? 'hover:bg-[#1f1f1f]' : 'hover:bg-slate-50'}`}>
                        <input type="checkbox" checked={visibleCols.includes(c.key)} onChange={() => toggleCol(c.key)}
                          className="w-4 h-4 rounded accent-blue-600 cursor-pointer" />
                        <span className={`text-sm ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>{c.label}</span>
                        {visibleCols.includes(c.key)
                          ? <svg className="w-3.5 h-3.5 ml-auto text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                          : <svg className="w-3.5 h-3.5 ml-auto text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/></svg>
                        }
                      </label>
                    ))}
                  </div>
                  <div className={`px-3 py-2 border-t ${isDark ? 'border-[#2a2a2a]' : 'border-slate-100'}`}>
                    <button onClick={() => { setVisibleCols(DEFAULT_COLS); localStorage.setItem('products_cols', JSON.stringify(DEFAULT_COLS)); }}
                      className={`w-full text-xs font-medium py-1 rounded-lg transition-colors ${isDark ? 'text-blue-400 hover:bg-[#1f1f1f]' : 'text-blue-600 hover:bg-blue-50'}`}>
                      Show all columns
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={`border-b ${isDark ? 'bg-[#1a1a1a] border-[#2a2a2a]' : 'bg-slate-200 border-slate-300'}`}>
                <tr>
                  {col('image') && <th className="px-4 py-3 w-10"></th>}
                  <th className={`px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    <button onClick={() => toggleSort('name')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                      {t('th.product')}
                      <SortIcon col="name" sortBy={sortBy} sortDir={sortDir} />
                    </button>
                  </th>
                  {col('barcode')   && <th className={`px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('prod.barcode')}</th>}
                  {col('category')  && <th className={`px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('prod.category')}</th>}
                  {col('selling')   && <th className={`px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    <button onClick={() => toggleSort('selling')} className="flex items-center justify-end gap-1 w-full hover:text-blue-600 transition-colors">
                      {t('prod.sell_price')} <SortIcon col="selling" sortBy={sortBy} sortDir={sortDir} />
                    </button>
                  </th>}
                  {col('our_price') && <th className={`px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    <button onClick={() => toggleSort('our')} className="flex items-center justify-end gap-1 w-full hover:text-blue-600 transition-colors">
                      {t('lbl.our_price')} <SortIcon col="our" sortBy={sortBy} sortDir={sortDir} />
                    </button>
                  </th>}
                  {col('stock')     && <th className={`px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    <button onClick={() => toggleSort('stock')} className="flex items-center justify-end gap-1 w-full hover:text-blue-600 transition-colors">
                      {t('prod.stock')} <SortIcon col="stock" sortBy={sortBy} sortDir={sortDir} />
                    </button>
                  </th>}
                  {col('status')    && <th className={`px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('th.status')}</th>}
                  <th className={`px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('th.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(p => {
                  const isLow = parseFloat(p.stock_qty) <= parseFloat(p.alert_qty);
                  return (
                    <tr key={p.id} className={`border-b transition-colors ${isDark ? 'odd:bg-[#141414] even:bg-[#181818] hover:bg-[#1f2937] border-[#1f1f1f]' : 'odd:bg-white even:bg-slate-50 hover:bg-blue-50 border-slate-300'}`}>
                      {col('image') && <td className="px-4 py-3">
                        {p.image ? (
                          <img src={p.image} alt={p.name} className={`w-9 h-9 rounded-lg object-cover border ${isDark ? 'border-[#2a2a2a]' : 'border-slate-100'}`} />
                        ) : (
                          <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${isDark ? 'bg-[#1f1f1f] border border-[#2a2a2a] text-slate-600' : 'bg-slate-100 border border-slate-200 text-slate-300'}`}>
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <rect x="3" y="3" width="18" height="18" rx="2" strokeWidth={1.5}/>
                              <circle cx="8.5" cy="8.5" r="1.5" strokeWidth={1.5}/>
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 15l-5-5L5 21"/>
                            </svg>
                          </div>
                        )}
                      </td>}
                      <td className="px-4 py-3">
                        <p className={`font-semibold ${isDark ? 'text-white' : 'text-slate-800'}`}>{p.name}</p>
                        {p.name_si && <p className={`text-xs ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{p.name_si}</p>}
                      </td>
                      {col('barcode')   && <td className={`px-4 py-3 font-mono text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{p.barcode || '—'}</td>}
                      {col('category')  && <td className={`px-4 py-3 text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{p.category?.name || '—'}</td>}
                      {col('selling')   && <td className="px-4 py-3 text-right">
                        <span className={`font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>{fmtPrice(p.selling_price)}</span>
                      </td>}
                      {col('our_price') && <td className="px-4 py-3 text-right">
                        {p.our_price
                          ? <span className="font-bold text-orange-500">{fmtPrice(p.our_price)}</span>
                          : <span className={isDark ? 'text-slate-600' : 'text-slate-300'}>—</span>}
                      </td>}
                      {col('stock')     && <td className="px-4 py-3 text-right">
                        <span className={`font-medium ${isLow ? 'text-red-600' : isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                          {fmtStock(p.stock_qty, p.unit)}
                        </span>
                      </td>}
                      {col('status')    && <td className="px-4 py-3 text-center">
                        <span className={`inline-block text-xs px-2.5 py-0.5 rounded-full font-semibold ${p.active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                          {p.active ? t('lbl.active') : t('lbl.inactive')}
                        </span>
                      </td>}
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button onClick={() => openPrintModal(p)} disabled={printingIds.has(p.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-700 text-white text-xs font-medium hover:bg-slate-800 transition-colors disabled:opacity-40">
                            {printingIds.has(p.id)
                              ? <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg>
                              : <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6v-8z"/></svg>
                            }
                            {t('btn.print')}
                          </button>
                          {isOnline && (
                            <Link to={`/products/${p.id}/edit`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-500 text-white text-xs font-medium hover:bg-amber-600 transition-colors">
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5m-1.414-9.414a2 2 0 1 1 2.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                              {t('btn.edit')}
                            </Link>
                          )}
                          {isOnline && (
                            <button onClick={() => handleDelete(p.id, p.name)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-600 text-white text-xs font-medium hover:bg-red-700 transition-colors">
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0 1 16.138 21H7.862a2 2 0 0 1-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v3M4 7h16"/></svg>
                              {t('btn.delete')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr><td colSpan={2 + visibleCols.length} className={`px-4 py-10 text-center ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{t('prod.no_products')}</td></tr>
                )}
              </tbody>
            </table>
          </div>
          </>
        )}
        {!viewAll && data && data.last_page > 1 && (() => {
          const last = data.last_page;
          const pages = [];
          const btnCls = p => `px-3 py-1 rounded-lg border transition-colors ${p === page ? 'bg-blue-600 text-white border-blue-600' : isDark ? 'border-[#2a2a2a] hover:bg-[#1f1f1f]' : 'border-slate-200 hover:bg-slate-50'}`;
          // Build page numbers: always show first, last, current ±2, with '…' gaps
          const visible = new Set([1, last]);
          for (let p = Math.max(1, page - 2); p <= Math.min(last, page + 2); p++) visible.add(p);
          const sorted = [...visible].sort((a, b) => a - b);
          sorted.forEach((p, idx) => {
            if (idx > 0 && p - sorted[idx - 1] > 1) pages.push('…');
            pages.push(p);
          });
          return (
            <div className={`flex items-center justify-between px-4 py-3 border-t text-sm ${isDark ? 'border-[#2a2a2a] text-slate-500' : 'border-slate-300 text-slate-500'}`}>
              <span>{data.total} {t('nav.products')}</span>
              <div className="flex items-center gap-1">
                <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className={`px-3 py-1 rounded-lg border disabled:opacity-40 transition-colors ${isDark ? 'border-[#2a2a2a] hover:bg-[#1f1f1f]' : 'border-slate-200 hover:bg-slate-50'}`}>‹</button>
                {pages.map((p, i) => p === '…'
                  ? <span key={`e${i}`} className="px-2 text-slate-400 select-none">…</span>
                  : <button key={p} onClick={() => setPage(p)} className={btnCls(p)}>{p}</button>
                )}
                <button disabled={page >= last} onClick={() => setPage(p => p + 1)} className={`px-3 py-1 rounded-lg border disabled:opacity-40 transition-colors ${isDark ? 'border-[#2a2a2a] hover:bg-[#1f1f1f]' : 'border-slate-200 hover:bg-slate-50'}`}>›</button>
              </div>
            </div>
          );
        })()}
      </div>
    </div>

    {/* ── Print Barcode Modal ──────────────────────────────────────────── */}
    {printModal && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
           onClick={e => { if (e.target === e.currentTarget) setPrintModal(null); }}>
        <div className={`rounded-2xl shadow-2xl w-72 max-w-[calc(100vw-2rem)] mx-4 p-6 ${isDark ? 'bg-[#141414]' : 'bg-white'}`}>
          <h3 className={`font-bold text-base mb-1 ${isDark ? 'text-white' : 'text-slate-800'}`}>{t('btn.print')} Barcode</h3>
          <p className={`text-sm mb-4 truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{printModal.product.name}</p>

          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Number of copies</label>
          <input
            type="number" min="1" max="100" value={printQty}
            onChange={e => setPrintQty(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') confirmPrint(); }}
            autoFocus
            className={`w-full border-2 rounded-xl px-3 py-2 text-xl font-bold text-center outline-none focus:border-blue-400 mb-5 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white' : 'border-slate-200'}`}
          />

          <div className="flex gap-2">
            <button onClick={() => setPrintModal(null)}
              className={`flex-1 py-2 rounded-xl border text-sm font-semibold transition-colors ${isDark ? 'border-[#2a2a2a] text-slate-400 hover:bg-[#1f1f1f]' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
              {t('btn.cancel')}
            </button>
            <button onClick={confirmPrint}
              className="flex-1 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors">
              {t('btn.print')}
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
