import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useGetSalesQuery, useDeleteSaleMutation } from '../../features/sales/salesApi';
import { useSelector } from 'react-redux';
import { selectRole } from '../../features/auth/authSlice';
import { useLocale } from '../../contexts/LocaleContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useConnectivity } from '../../contexts/ConnectivityContext';
import { getLocalSales } from '../../services/cacheSync';
import ConfirmModal from '../../components/ConfirmModal';
import DatePicker from '../../components/DatePicker';

const ALL_COLS = [
  { key: 'datetime',  label: 'Date / Time' },
  { key: 'customer',  label: 'Customer' },
  { key: 'cashier',   label: 'Cashier' },
  { key: 'method',    label: 'Payment' },
  { key: 'status',    label: 'Status' },
];
const DEFAULT_COLS = ALL_COLS.map(c => c.key);

export default function SalesIndex() {
  const role = useSelector(selectRole);
  const canDelete = ['admin', 'custom'].includes(String(role).trim().toLowerCase());
  const navigate = useNavigate();
  const { isOnline } = useConnectivity();
  const [offlineSales, setOfflineSales] = useState([]);
  useEffect(() => {
    if (!isOnline) getLocalSales().then(setOfflineSales);
  }, [isOnline]);

  // Barcode scanner: fast keystrokes → navigate to POS with barcode pre-loaded
  const barcodeRef  = useRef('');
  const barcodeTimer = useRef(null);
  const lastKey      = useRef(0);
  useEffect(() => {
    const onKey = e => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (e.key === 'Enter') {
        const bc = barcodeRef.current.trim();
        barcodeRef.current = '';
        clearTimeout(barcodeTimer.current);
        if (bc.length >= 3) navigate('/sales/create', { state: { barcode: bc } });
        return;
      }
      if (e.key.length !== 1) return;
      const now = Date.now();
      const gap = now - lastKey.current;
      lastKey.current = now;
      if (gap > 500) barcodeRef.current = '';
      barcodeRef.current += e.key;
      clearTimeout(barcodeTimer.current);
      barcodeTimer.current = setTimeout(() => { barcodeRef.current = ''; }, 500);
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); clearTimeout(barcodeTimer.current); };
  }, [navigate]);
  const { t } = useLocale();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [search, setSearch] = useState('');
  const [date, setDate]     = useState('');
  const [page, setPage]     = useState(1);
  const [applied, setApplied] = useState({});

  const [visibleCols, setVisibleCols] = useState(() => {
    try { return JSON.parse(localStorage.getItem('sales_cols') || 'null') || DEFAULT_COLS; }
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
      localStorage.setItem('sales_cols', JSON.stringify(next));
      return next;
    });
  }
  const col = key => visibleCols.includes(key);

  const { data, isLoading } = useGetSalesQuery({ ...applied, page }, { skip: !isOnline });
  const [deleteSale] = useDeleteSaleMutation();
  const [confirmDelete, setConfirmDelete] = useState(null);

  const rows = isOnline ? (data?.data || []) : offlineSales.filter(s => {
    if (applied.search && !s.invoice_no?.toLowerCase().includes(applied.search.toLowerCase())) return false;
    if (applied.date && !s.created_at?.startsWith(applied.date)) return false;
    return true;
  });

  useEffect(() => {
    if (search.length === 0) { setApplied(a => ({ ...a, search: '' })); setPage(1); return; }
    if (search.length < 3) return;
    const timer = setTimeout(() => { setApplied(a => ({ ...a, search })); setPage(1); }, 400);
    return () => clearTimeout(timer);
  }, [search]);

  function handleSearch(e) {
    e.preventDefault();
    if (search.length === 0 || search.length >= 3) { setApplied({ search, date }); setPage(1); }
  }

  function handleDelete(id, inv) {
    setConfirmDelete({ id, inv });
  }

  async function confirmDeleteAction() {
    const { id } = confirmDelete;
    setConfirmDelete(null);
    await deleteSale(id);
  }

  const fmt = n => 'Rs. ' + Number(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2 });
  const fmtDate = s => new Date(s).toLocaleDateString('en-LK');
  const fmtTime = s => new Date(s).toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' });

  const statusBadge = status => {
    const cls = { completed: 'bg-green-100 text-green-700', held: 'bg-yellow-100 text-yellow-700', returned: 'bg-red-100 text-red-700' };
    return <span className={`text-xs px-2 py-0.5 rounded-full font-semibold capitalize ${cls[status] || 'bg-slate-100 text-slate-600'}`}>{status}</span>;
  };

  const METHOD_STYLE = {
    cash:   'bg-green-100 text-green-700',
    card:   'bg-blue-100 text-blue-700',
    qr:     'bg-purple-100 text-purple-700',
    credit: 'bg-red-100 text-red-600',
  };
  const payMethod = payments => {
    if (!payments?.length) return <span className="text-slate-400">—</span>;
    const methods = [...new Set(payments.map(p => p.method))];
    return (
      <span className="flex flex-wrap gap-1 justify-center">
        {methods.map(m => (
          <span key={m} className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${METHOD_STYLE[m] || 'bg-slate-100 text-slate-600'}`}>
            {m}
          </span>
        ))}
      </span>
    );
  };

  return (
    <div className="p-3 sm:p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className={`text-xl font-bold ${isDark ? 'text-white' : 'text-slate-800'}`}>{t('page.sales')}</h1>
        <Link to="/sales/create" className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
          {t('btn.new_sale')}
        </Link>
      </div>

      {!isOnline && (
        <div className="flex items-center gap-2 px-4 py-2 bg-amber-50 border border-amber-200 rounded-lg text-amber-700 text-sm font-medium">
          <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
          Offline — showing cached data (read only)
        </div>
      )}

      {/* Filters */}
      <form onSubmit={handleSearch} className={`rounded-xl p-4 shadow-sm border flex flex-wrap gap-3 items-end ${isDark ? 'bg-[#141414] border-[#2a2a2a]' : 'bg-white border-slate-100'}`}>
        <div className="flex-1 min-w-40">
          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('th.invoice')}</label>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="INV-0001"
            className={`w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white placeholder-slate-600' : 'border-slate-200'}`} />
          {search.length > 0 && search.length < 3 && (
            <p className={`text-[11px] mt-1 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>Type {3 - search.length} more character{3 - search.length > 1 ? 's' : ''}…</p>
          )}
        </div>
        <div>
          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('th.date')}</label>
          <DatePicker value={date} onChange={v => { setDate(v); if (!v) { setApplied(a => ({ ...a, date: '' })); setPage(1); } }} isDark={isDark} />
        </div>
        <button type="submit" className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-lg hover:bg-emerald-700 transition-colors">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z"/></svg>
          {t('btn.search')}
        </button>
        {Object.values(applied).some(Boolean) && (
          <button type="button" onClick={() => { setApplied({}); setSearch(''); setDate(''); setPage(1); }}
            className={`flex items-center gap-2 px-4 py-2 border text-sm rounded-lg transition-colors ${isDark ? 'border-[#2a2a2a] text-slate-400 hover:bg-[#1f1f1f]' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
            {t('btn.clear')}
          </button>
        )}
      </form>

      {/* Mobile cards */}
      <div className="md:hidden space-y-2">
        {isLoading && <div className="p-8 text-center text-slate-400 text-sm bg-white rounded-xl border border-slate-100">{t('lbl.loading')}</div>}
        {!isLoading && !rows.length && (
          <div className="p-8 text-center text-slate-400 text-sm bg-white rounded-xl border border-slate-100">{t('lbl.no_results')}</div>
        )}
        {rows.map(s => (
          <Link key={s.id} to={`/sales/${s.id}`}
            className="block bg-white rounded-xl border border-slate-100 shadow-sm p-4 hover:border-blue-200 hover:shadow-md transition-all active:scale-[0.99]">
            {/* Top row: invoice + status */}
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-blue-600 font-bold text-sm">{s.invoice_no}</span>
              {statusBadge(s.status)}
            </div>
            {/* Middle: date + total */}
            <div className="flex items-center justify-between mb-2">
              <div>
                <p className="text-xs text-slate-500">{fmtDate(s.created_at)} · {fmtTime(s.created_at)}</p>
                <div className="flex gap-1 mt-0.5">{payMethod(s.payments)}</div>
              </div>
              <span className="text-base font-extrabold text-slate-800">{fmt(s.total)}</span>
            </div>
            {/* Bottom: customer + cashier + delete */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-50">
              <div className="flex gap-3 text-xs text-slate-500">
                <span>{s.customer?.name || '—'}</span>
                <span className="text-slate-300">|</span>
                <span>{s.user?.name || '—'}</span>
              </div>
              {canDelete && (
                <button
                  onClick={e => { e.preventDefault(); e.stopPropagation(); handleDelete(s.id, s.invoice_no); }}
                  className="text-xs text-red-400 hover:text-red-600 font-medium px-2 py-0.5 hover:bg-red-50 rounded transition-colors">
                  {t('btn.delete')}
                </button>
              )}
            </div>
          </Link>
        ))}
        {data && data.last_page > 1 && (
          <div className="flex items-center justify-between px-2 py-2 text-sm text-slate-500">
            <span>{data.total} {t('nav.sales')}</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50">{'‹'}</button>
              <span className="px-2 py-1">{page} / {data.last_page}</span>
              <button disabled={page >= data.last_page} onClick={() => setPage(p => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50">{'›'}</button>
            </div>
          </div>
        )}
      </div>

      {/* Desktop table */}
      <div className={`hidden md:block rounded-b-xl shadow-sm border overflow-hidden ${isDark ? 'bg-[#141414] border-[#2a2a2a]' : 'bg-white border-slate-100'}`}>
        {/* MUI-style table toolbar */}
        <div className={`flex items-center justify-between px-4 py-2 border-b ${isDark ? 'border-[#2a2a2a]' : 'border-slate-200'}`}>
          <span className={`text-xs font-medium ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
            {rows.length} {t('nav.sales')}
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
                  <button onClick={() => { setVisibleCols(DEFAULT_COLS); localStorage.setItem('sales_cols', JSON.stringify(DEFAULT_COLS)); }}
                    className={`w-full text-xs font-medium py-1 rounded-lg transition-colors ${isDark ? 'text-blue-400 hover:bg-[#1f1f1f]' : 'text-blue-600 hover:bg-blue-50'}`}>
                    Show all columns
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        {isLoading ? <div className={`p-8 text-center text-sm ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{t('lbl.loading')}</div> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className={`border-b text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] border-[#2a2a2a] text-slate-400' : 'bg-slate-200 border-slate-300 text-slate-600'}`}>
              <tr>
                <th className="px-4 py-3 text-left font-semibold">{t('th.invoice')}</th>
                {col('datetime') && <th className="px-4 py-3 text-left font-semibold">{t('lbl.date_time')}</th>}
                {col('customer') && <th className="px-4 py-3 text-left font-semibold">{t('lbl.customer')}</th>}
                {col('cashier')  && <th className="px-4 py-3 text-left font-semibold">{t('lbl.cashier')}</th>}
                <th className="px-4 py-3 text-right font-semibold">{t('th.total')}</th>
                {col('method')   && <th className="px-4 py-3 text-center font-semibold">{t('th.method')}</th>}
                {col('status')   && <th className="px-4 py-3 text-center font-semibold">{t('th.status')}</th>}
                <th className="px-4 py-3 text-right font-semibold">{t('th.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(s => (
                <tr key={s.id} className={`border-b transition-colors ${isDark ? 'odd:bg-[#141414] even:bg-[#181818] hover:bg-[#1f2937] border-[#1f1f1f]' : 'odd:bg-white even:bg-slate-50 hover:bg-blue-50 border-slate-100'}`}>
                  <td className="px-4 py-3 font-mono text-blue-500 font-semibold">{s.invoice_no}</td>
                  {col('datetime') && <td className={`px-4 py-3 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    <p>{fmtDate(s.created_at)}</p>
                    <p className={`text-xs ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{fmtTime(s.created_at)}</p>
                  </td>}
                  {col('customer') && <td className={`px-4 py-3 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>{s.customer?.name || '—'}</td>}
                  {col('cashier')  && <td className={`px-4 py-3 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>{s.user?.name || '—'}</td>}
                  <td className={`px-4 py-3 text-right font-semibold ${isDark ? 'text-white' : 'text-slate-800'}`}>{fmt(s.total)}</td>
                  {col('method')   && <td className={`px-4 py-3 text-center ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{payMethod(s.payments)}</td>}
                  {col('status')   && <td className="px-4 py-3 text-center">{statusBadge(s.status)}</td>}
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Link to={`/sales/${s.id}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                        {t('btn.view')}
                      </Link>
                      {canDelete && isOnline && (
                        <button onClick={() => handleDelete(s.id, s.invoice_no)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0 1 16.138 21H7.862a2 2 0 0 1-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v3M4 7h16"/></svg>
                          {t('btn.delete')}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={3 + visibleCols.length} className={`px-4 py-8 text-center ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{t('lbl.no_results')}</td></tr>
              )}
            </tbody>
          </table></div>
        )}
        {data && data.last_page > 1 && (
          <div className={`flex items-center justify-between px-4 py-3 border-t text-sm ${isDark ? 'border-[#2a2a2a] text-slate-500' : 'border-slate-100 text-slate-500'}`}>
            <span>{data.total} {t('nav.sales')}</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className={`px-3 py-1 rounded border disabled:opacity-40 ${isDark ? 'border-[#2a2a2a] hover:bg-[#1f1f1f]' : 'border-slate-200 hover:bg-slate-50'}`}>{'‹'}</button>
              <span className="px-2 py-1">{page} / {data.last_page}</span>
              <button disabled={page >= data.last_page} onClick={() => setPage(p => p + 1)} className={`px-3 py-1 rounded border disabled:opacity-40 ${isDark ? 'border-[#2a2a2a] hover:bg-[#1f1f1f]' : 'border-slate-200 hover:bg-slate-50'}`}>{'›'}</button>
            </div>
          </div>
        )}
      </div>

      {confirmDelete && (
        <ConfirmModal
          message={`Delete sale ${confirmDelete.inv}?`}
          onConfirm={confirmDeleteAction}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}
