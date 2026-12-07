import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useGetPurchasesQuery, useDeletePurchaseMutation } from '../../features/purchases/purchasesApi';
import { useSelector } from 'react-redux';
import { selectRole } from '../../features/auth/authSlice';
import { useLocale } from '../../contexts/LocaleContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useConnectivity } from '../../contexts/ConnectivityContext';
import { getLocalPurchases } from '../../services/cacheSync';
import ConfirmModal from '../../components/ConfirmModal';

export default function PurchasesIndex() {
  const role = useSelector(selectRole);
  const canManage = ['admin', 'manager', 'custom'].includes(String(role || '').toLowerCase());
  const navigate = useNavigate();
  const { t } = useLocale();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const { isOnline } = useConnectivity();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [offlinePurchases, setOfflinePurchases] = useState([]);

  useEffect(() => {
    if (!isOnline) getLocalPurchases().then(setOfflinePurchases);
  }, [isOnline]);

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [search]);

  const { data, isLoading } = useGetPurchasesQuery(
    { page, ...(debouncedSearch && { search: debouncedSearch }) },
    { skip: !isOnline }
  );
  const [del] = useDeletePurchaseMutation();

  const allRows = isOnline ? (data?.data || []) : offlinePurchases;
  const rows = isOnline ? allRows : allRows.filter(p =>
    !debouncedSearch ||
    p.grn_no?.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
    p.supplier?.name?.toLowerCase().includes(debouncedSearch.toLowerCase())
  );

  const fmt = n => 'Rs. ' + Number(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2 });
  const fmtDate = s => new Date(s).toLocaleDateString('en-LK');

  const [deleteConfirm, setDeleteConfirm] = useState(null); // { id, grn_no }

  function handleDelete(p) {
    setDeleteConfirm({ id: p.id, grn_no: p.grn_no });
  }

  async function confirmDelete() {
    await del(deleteConfirm.id);
    setDeleteConfirm(null);
  }

  const statusBadge = s => {
    const cls = { received: 'bg-green-100 text-green-700', pending: 'bg-yellow-100 text-yellow-700', partial: 'bg-blue-100 text-blue-700' };
    return <span className={`text-xs px-2 py-0.5 rounded-full font-semibold capitalize ${cls[s] || 'bg-slate-100 text-slate-600'}`}>{s}</span>;
  };

  return (
    <>
    {deleteConfirm && (
      <ConfirmModal
        message={`Delete GRN ${deleteConfirm.grn_no}?`}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteConfirm(null)}
      />
    )}
    <div className="p-3 sm:p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className={`text-xl font-bold ${isDark ? 'text-white' : 'text-slate-800'}`}>{t('page.purchases')}</h1>
        {isOnline ? (
          <Link to="/purchases/create" className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
            {t('btn.new_purchase')}
          </Link>
        ) : (
          <span className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-700 text-xs font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Offline – read only
          </span>
        )}
      </div>

      {/* Search bar */}
      <div className="relative max-w-sm">
        <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z"/>
        </svg>
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="GRN number or supplier..."
          className={`w-full pl-9 pr-9 py-2 text-sm border rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent placeholder:text-slate-400 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white' : 'bg-white border-slate-200'}`}
        />
        {search && (
          <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        )}
      </div>

      {/* Mobile cards */}
      <div className="md:hidden space-y-2">
        {isLoading && <div className={`p-8 text-center text-sm rounded-xl border ${isDark ? 'text-slate-500 bg-[#141414] border-[#2a2a2a]' : 'text-slate-400 bg-white border-slate-100'}`}>{t('lbl.loading')}</div>}
        {!isLoading && !rows.length && (
          <div className={`p-8 text-center text-sm rounded-xl border ${isDark ? 'text-slate-500 bg-[#141414] border-[#2a2a2a]' : 'text-slate-400 bg-white border-slate-100'}`}>{t('pur.no_purchases')}</div>
        )}
        {rows.map(p => (
          <Link key={p.id} to={`/purchases/${p.id}`}
            className={`block rounded-xl border shadow-sm p-4 transition-all active:scale-[0.99] ${isDark ? 'bg-[#141414] border-[#2a2a2a] hover:border-blue-800' : 'bg-white border-slate-100 hover:border-blue-200 hover:shadow-md'}`}>
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-blue-600 font-bold text-sm">{p.grn_no}</span>
              <div className="flex items-center gap-1.5">
                {statusBadge(p.status)}
                {p.returns?.length > 0 && (
                  <span className="text-xs px-2 py-0.5 rounded-full font-semibold bg-orange-100 text-orange-700">Return</span>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between mb-2">
              <div>
                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{fmtDate(p.purchase_date)}</p>
                <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{p.supplier?.name || t('lbl.all')} · {p.user?.name}</p>
              </div>
              <div className="text-right">
                <p className={`text-base font-extrabold ${isDark ? 'text-white' : 'text-slate-800'}`}>{fmt(p.total)}</p>
                <p className={`text-xs ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{t('th.paid')}: {fmt(p.paid)}</p>
              </div>
            </div>
            {canManage && isOnline && (
              <div className={`pt-2 border-t flex justify-end gap-2 ${isDark ? 'border-[#2a2a2a]' : 'border-slate-50'}`}>
                <button onClick={e => { e.preventDefault(); e.stopPropagation(); navigate(`/purchases/${p.id}?print=1`); }}
                  className={`text-xs font-medium px-2 py-0.5 rounded transition-colors flex items-center gap-1 ${isDark ? 'text-slate-400 hover:text-slate-200 hover:bg-[#1f1f1f]' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-100'}`}>
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>
                  Print
                </button>
                <button onClick={e => { e.preventDefault(); e.stopPropagation(); handleDelete(p); }}
                  className="text-xs text-red-400 hover:text-red-600 font-medium px-2 py-0.5 hover:bg-red-900/20 rounded transition-colors">
                  {t('btn.delete')}
                </button>
              </div>
            )}
          </Link>
        ))}
        {data && data.last_page > 1 && (
          <div className={`flex items-center justify-between px-2 py-2 text-sm ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            <span>{data.total} {t('nav.purchases')}</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className={`px-3 py-1.5 rounded-lg border disabled:opacity-40 ${isDark ? 'border-[#2a2a2a] hover:bg-[#1f1f1f]' : 'border-slate-200 hover:bg-slate-50'}`}>{'‹'}</button>
              <span className="px-2 py-1">{page} / {data.last_page}</span>
              <button disabled={page >= data.last_page} onClick={() => setPage(p => p + 1)} className={`px-3 py-1.5 rounded-lg border disabled:opacity-40 ${isDark ? 'border-[#2a2a2a] hover:bg-[#1f1f1f]' : 'border-slate-200 hover:bg-slate-50'}`}>{'›'}</button>
            </div>
          </div>
        )}
      </div>

      {/* Desktop table */}
      <div className={`hidden md:block rounded-b-xl shadow-sm border overflow-hidden ${isDark ? 'bg-[#141414] border-[#2a2a2a]' : 'bg-white border-slate-100'}`}>
        {isLoading ? <div className={`p-8 text-center text-sm ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{t('lbl.loading')}</div> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className={`border-b text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] border-[#2a2a2a] text-slate-400' : 'bg-slate-200 border-slate-300 text-slate-600'}`}>
              <tr>
                <th className="px-4 py-3 text-left font-semibold">{t('pur.grn')}</th>
                <th className="px-4 py-3 text-left font-semibold">{t('th.date')}</th>
                <th className="px-4 py-3 text-left font-semibold">{t('pur.supplier')}</th>
                <th className="px-4 py-3 text-left font-semibold">{t('lbl.cashier')}</th>
                <th className="px-4 py-3 text-right font-semibold">{t('th.total')}</th>
                <th className="px-4 py-3 text-right font-semibold">{t('th.paid')}</th>
                <th className="px-4 py-3 text-center font-semibold">{t('th.status')}</th>
                {canManage && <th className="px-4 py-3 text-right font-semibold">{t('th.actions')}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map(p => (
                <tr key={p.id} className={`border-b transition-colors ${isDark ? 'odd:bg-[#141414] even:bg-[#181818] hover:bg-[#1f2937] border-[#1f1f1f]' : 'odd:bg-white even:bg-slate-50 hover:bg-blue-50 border-slate-100'}`}>
                  <td className="px-4 py-3 font-mono font-semibold text-blue-600">
                    <Link to={`/purchases/${p.id}`} className="hover:underline">{p.grn_no}</Link>
                  </td>
                  <td className={`px-4 py-3 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{fmtDate(p.purchase_date)}</td>
                  <td className={`px-4 py-3 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>{p.supplier?.name || t('lbl.all')}</td>
                  <td className={`px-4 py-3 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{p.user?.name}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${isDark ? 'text-white' : 'text-slate-800'}`}>{fmt(p.total)}</td>
                  <td className={`px-4 py-3 text-right ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{fmt(p.paid)}</td>
                  <td className="px-4 py-3 text-center">
                    <div className="inline-flex items-center gap-1.5">
                      {statusBadge(p.status)}
                      {p.returns?.length > 0 && (
                        <span className="text-xs px-2 py-0.5 rounded-full font-semibold bg-orange-100 text-orange-700">
                          Return
                        </span>
                      )}
                    </div>
                  </td>
                  {canManage && isOnline && (
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button onClick={() => navigate(`/purchases/${p.id}?print=1`)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-600 text-white text-xs font-medium hover:bg-slate-700 transition-colors">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>
                          Print
                        </button>
                        <button onClick={() => handleDelete(p)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-600 text-white text-xs font-medium hover:bg-red-700 transition-colors">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0 1 16.138 21H7.862a2 2 0 0 1-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v3M4 7h16"/></svg>
                          {t('btn.delete')}
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={canManage && isOnline ? 8 : 7} className={`px-4 py-8 text-center ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{t('pur.no_purchases')}</td></tr>
              )}
            </tbody>
          </table></div>
        )}
        {data && data.last_page > 1 && (
          <div className={`flex items-center justify-between px-4 py-3 border-t text-sm ${isDark ? 'border-[#2a2a2a] text-slate-400' : 'border-slate-100 text-slate-500'}`}>
            <span>{data.total} {t('nav.purchases')}</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className={`px-3 py-1 rounded border disabled:opacity-40 ${isDark ? 'border-[#2a2a2a] hover:bg-[#1f1f1f]' : 'border-slate-200 hover:bg-slate-50'}`}>{'‹'}</button>
              <span className="px-2 py-1">{page} / {data.last_page}</span>
              <button disabled={page >= data.last_page} onClick={() => setPage(p => p + 1)} className={`px-3 py-1 rounded border disabled:opacity-40 ${isDark ? 'border-[#2a2a2a] hover:bg-[#1f1f1f]' : 'border-slate-200 hover:bg-slate-50'}`}>{'›'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
    </>
  );
}
