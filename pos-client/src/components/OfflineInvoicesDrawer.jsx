import { useEffect, useState, useCallback } from 'react';
import { getAllOfflineItems, clearOfflineQueue } from '../services/offlineQueue';

function fmt(n) {
  return parseFloat(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDateTime(s) {
  const d = new Date(s);
  return d.toLocaleDateString('en-LK', { day: '2-digit', month: 'short', year: 'numeric' }) +
    ' · ' + d.toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' });
}

const STATUS_STYLES = {
  pending: 'bg-amber-100 text-amber-700',
  synced:  'bg-green-100 text-green-700',
  failed:  'bg-red-100 text-red-700',
};

function invoiceNo(item) {
  return 'OFFLINE-' + item.client_id.slice(8).toUpperCase();
}

function buildPrintHtml(item, settings, user) {
  const p = item.payload || {};
  const items = p.items || [];
  const currency = settings?.currency || 'Rs.';

  const rows = items.map((it, idx) => {
    const qty = Number(it.qty || 0);
    const unit = parseFloat(it.unit_price || 0);
    const origPrice = parseFloat(it.original_price || 0) || unit;
    const lineDiscount = parseFloat(it.discount || 0);
    const originalLineTotal = qty * unit;
    const reducedLineTotal = Math.max(0, originalLineTotal - lineDiscount);
    const ourUnit = qty > 0 ? Math.max(0, reducedLineTotal / qty) : unit;
    return `
      <div class="item-row">
        <div class="item-name">${idx + 1}) ${it.product_name || it.name}</div>
      </div>
      <div class="item-data">
        <span class="orig-col orig-light">${fmt(origPrice)}</span>
        <span class="our-col">${fmt(ourUnit)}</span>
        <span class="disc-col">${lineDiscount > 0 ? fmt(lineDiscount) : '-'}</span>
        <span class="qty-col">${qty}</span>
        <span class="line-col">${fmt(reducedLineTotal)}</span>
      </div>
    `;
  }).join('');

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${invoiceNo(item)}</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    html, body { font-family:Arial, Helvetica, sans-serif; font-size:11px; font-weight:500; width:72mm; max-width:72mm; color:#000; word-break:break-word; overflow-wrap:break-word; }
    body { padding:4mm 2mm; }
    .shop-name { font-size:18px; font-weight:600; text-align:center; text-transform:uppercase; letter-spacing:0.05em; margin-bottom:3px; color:#000; word-break:break-word; }
    .shop-meta { font-size:13px; font-weight:500; text-align:center; color:#000; line-height:1.6; word-break:break-word; }
    .divider { border:none; border-top:2px solid #000; margin:8px 0; }
    .row { display:flex; justify-content:space-between; gap:6px; padding:3px 0; font-size:11px; color:#000; }
    .row .label { color:#000; font-weight:500; flex-shrink:0; }
    .row .value { font-weight:500; color:#000; text-align:right; min-width:0; word-break:break-word; }
    .col-header { display:grid; grid-template-columns:repeat(5,1fr); gap:4px; font-weight:600; padding:4px 0 3px; border-top:2px solid #000; border-bottom:2px solid #000; margin:6px 0; font-size:10.5px; color:#000; text-align:center; line-height:1.3; align-items:center; }
    .col-header span { word-break:break-word; }
    .item-row { display:flex; justify-content:space-between; align-items:flex-start; gap:6px; font-weight:500; padding-top:5px; color:#000; }
    .item-name { flex:1; min-width:0; word-break:break-word; overflow-wrap:break-word; }
    .item-data { display:grid; grid-template-columns:repeat(5,1fr); gap:4px; text-align:right; padding:2px 0 5px; font-size:10.5px; font-weight:500; color:#000; border-bottom:1px dotted #999; margin-bottom:3px; }
    .qty-col,.orig-col,.our-col,.disc-col,.line-col { text-align:right; white-space:nowrap; }
    .orig-light { font-weight:500; }
    .total-row { display:flex; justify-content:space-between; align-items:baseline; gap:6px; font-weight:700; font-size:15px; padding:6px 0 4px; border-top:2px solid #000; margin-top:4px; color:#000; }
    .total-val { color:#000; flex-shrink:0; }
    .paid-row { display:flex; justify-content:space-between; gap:6px; padding:3px 0; font-weight:500; font-size:11px; color:#000; }
    .footer { text-align:center; margin-top:10px; font-size:10px; color:#000; font-weight:500; line-height:1.8; word-break:break-word; }
    .powered-by { font-size:9px; font-weight:500; }
    @media print {
      html, body { overflow:visible !important; height:auto !important; font-size:9pt !important; font-weight:500 !important; }
      @page { margin:0; size:72mm auto; }
      body { padding:2mm 1mm; width:72mm !important; }
      .total-row { font-size:13pt !important; font-weight:900 !important; }
    }
  </style></head>
  <body>
    ${settings?.shop_logo ? `<img class="logo" src="${settings.shop_logo}" alt="logo" style="width:80px;height:80px;object-fit:contain;margin:0 auto 8px;display:block;border-radius:50%;">` : ''}
    <div class="shop-name">${settings?.shop_name || 'LMUC POS'}</div>
    ${(settings?.address || settings?.phone) ? `<div class="shop-meta">${settings.address ? settings.address + '<br>' : ''}${settings.phone || ''}</div>` : ''}
    <hr class="divider">
    <div class="row"><span class="label">Invoice</span><span class="value">${invoiceNo(item)}</span></div>
    <div class="row"><span class="label">Date</span><span class="value">${fmtDateTime(item.created_at)}</span></div>
    <div class="row"><span class="label">Cashier</span><span class="value">${user?.name || '—'}</span></div>
    <div class="col-header"><span>RETAIL<br>PRICE</span><span>OUR<br>PRICE</span><span>DISC</span><span>QTY</span><span>TOTAL</span></div>
    ${rows}
    <hr class="divider">
    ${parseFloat(p.discount) > 0 ? `<div class="row"><span class="label">Discount</span><span class="value">- ${fmt(p.discount)}</span></div>` : ''}
    <div class="total-row"><span>Grand Total</span><span class="total-val">${currency} ${fmt(p.total)}</span></div>
    ${parseFloat(p.paid) > 0 ? `<div class="paid-row"><span>Cash Paid</span><span>${fmt(p.paid)}</span></div>` : ''}
    <hr class="divider">
    <div class="footer">
      ${settings?.receipt_footer || 'Thank you for shopping with us!'}
      <br><span class="powered-by">Powered by lumac.lk</span>
    </div>
  </body></html>`;
}

export default function OfflineInvoicesDrawer({ open, onClose, onSync, syncing, settings, user }) {
  const [items, setItems]     = useState([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [printingId, setPrintingId] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    getAllOfflineItems()
      .then(all => setItems(all))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { if (open) load(); }, [open, load]);
  // Refresh the list once a background sync finishes
  useEffect(() => { if (open && !syncing) load(); }, [syncing, open, load]);

  useEffect(() => {
    if (!open) return;
    const handler = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  async function handlePrint(item) {
    setPrintingId(item.id);
    try {
      const html = buildPrintHtml(item, settings, user);
      if (window.electronAPI?.printReceiptHtml) {
        const r = await window.electronAPI.printReceiptHtml(html, { paperSize: '80mm' });
        if (r && !r.success) alert('Print failed: ' + (r.error || 'unknown error'));
      } else {
        const win = window.open('', '_blank', 'width=400,height=700,scrollbars=yes');
        if (win) { win.document.write(html); win.document.close(); win.onload = () => win.print(); }
      }
    } catch (err) {
      alert('Print error: ' + err.message);
    } finally {
      setPrintingId(null);
    }
  }

  const pendingCount = items.filter(i => i.status === 'pending').length;

  return (
    <>
      <div
        onClick={onClose}
        className={`fixed inset-0 bg-black/30 z-40 transition-opacity duration-200 ${open ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      />

      <div className={`fixed top-0 right-0 h-full w-[480px] max-w-full bg-white shadow-2xl z-50 flex flex-col
        transition-transform duration-300 ease-in-out
        ${open ? 'translate-x-0' : 'translate-x-full'}`}>

        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="font-bold text-slate-800 text-base">Offline Queue</h2>
            {pendingCount > 0 && (
              <span className="bg-amber-500 text-white text-xs font-bold rounded-full px-1.5 py-0.5 min-w-[20px] text-center">
                {pendingCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {pendingCount > 0 && (
              <button onClick={onSync} disabled={syncing}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 0 0 4.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 0 1-15.357-2m15.357 2H15"/>
                </svg>
                {syncing ? 'Syncing…' : 'Sync Now'}
              </button>
            )}
            <button
              onClick={async () => {
                if (!window.confirm('Clear all offline queue items? This cannot be undone.')) return;
                await clearOfflineQueue();
                load();
              }}
              title="Clear all queue"
              className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors text-xs font-bold px-2">
              Clear
            </button>
            <button onClick={load} title="Refresh"
              className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/>
              </svg>
            </button>
            <button onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
              </svg>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading && !items.length ? (
            <div className="flex items-center justify-center h-32 text-slate-400 text-sm">Loading…</div>
          ) : items.length === 0 ? (
            <div className="flex items-center justify-center h-32 text-slate-400 text-sm">No pending items</div>
          ) : (
            <div className="px-3 py-3 space-y-1.5">
              {items.map(item => {
                const p = item.payload || {};
                const isOpen = expanded === item.id;
                const isSale = item.type === 'sale';

                const TYPE_LABELS = {
                  sale: 'Sale', category_create: 'Category', category_edit: 'Category',
                  product_create: 'Product', product_edit: 'Product',
                  customer_create: 'Customer', customer_edit: 'Customer',
                  supplier_create: 'Supplier', supplier_edit: 'Supplier',
                };
                const isEdit = item.type?.endsWith('_edit');
                const typeLabel = TYPE_LABELS[item.type] || item.type;

                return (
                  <div key={item.id} className="rounded-xl border border-slate-100 overflow-hidden">
                    <button onClick={() => setExpanded(isOpen ? null : item.id)}
                      className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-slate-50 transition-colors text-left">
                      <div className="min-w-0">
                        {isSale ? (
                          <p className="font-mono text-sm font-bold text-slate-800 truncate">{invoiceNo(item)}</p>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 uppercase tracking-wide shrink-0">
                              {typeLabel} {isEdit ? 'Edit' : 'New'}
                            </span>
                            <p className="text-sm font-semibold text-slate-800 truncate">{p.name || '—'}</p>
                          </div>
                        )}
                        <p className="text-xs text-slate-400 mt-0.5">{fmtDateTime(item.created_at)}</p>
                      </div>
                      <div className="text-right shrink-0 pl-2">
                        {isSale && <p className="font-bold text-sm text-slate-800">Rs. {fmt(p.total)}</p>}
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full capitalize ${STATUS_STYLES[item.status] || 'bg-slate-100 text-slate-600'}`}>
                          {item.status}
                        </span>
                      </div>
                    </button>

                    {isOpen && (
                      <div className="px-3 pb-3 pt-1 border-t border-slate-100 bg-slate-50/60">
                        {isSale ? (
                          <>
                            {(p.items || []).map((it, idx) => (
                              <div key={idx} className="flex justify-between text-xs py-1">
                                <span className="text-slate-600 truncate pr-2">{it.qty} × {it.product_name || it.name}</span>
                                <span className="font-semibold text-slate-700 shrink-0">{fmt(it.total)}</span>
                              </div>
                            ))}
                            <div className="flex justify-between text-xs pt-2 mt-1 border-t border-slate-200">
                              <span className="text-slate-500 font-semibold">Subtotal</span>
                              <span className="font-bold text-slate-700">{fmt(p.subtotal)}</span>
                            </div>
                            {parseFloat(p.discount) > 0 && (
                              <div className="flex justify-between text-xs">
                                <span className="text-slate-500 font-semibold">Discount</span>
                                <span className="font-bold text-red-500">- {fmt(p.discount)}</span>
                              </div>
                            )}
                            <div className="flex justify-between text-xs font-black text-slate-900 pt-1">
                              <span>Grand Total</span><span>{fmt(p.total)}</span>
                            </div>
                            {item.status === 'failed' && item.error && (
                              <p className="text-[11px] text-red-500 mt-2 break-words">{item.error}</p>
                            )}
                            <button onClick={() => handlePrint(item)} disabled={printingId === item.id}
                              className="w-full mt-3 flex items-center justify-center gap-1.5 py-2 bg-slate-800 text-white rounded-lg text-xs font-bold hover:bg-slate-700 disabled:opacity-60 transition-colors">
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2m-12 0h12v6H6z"/>
                              </svg>
                              {printingId === item.id ? 'Printing…' : 'Print'}
                            </button>
                          </>
                        ) : (
                          <>
                            {Object.entries(p).filter(([k]) => k !== 'client_id').map(([k, v]) => (
                              <div key={k} className="flex justify-between text-xs py-0.5">
                                <span className="text-slate-400 capitalize">{k.replace(/_/g, ' ')}</span>
                                <span className="text-slate-700 font-medium truncate max-w-[60%] text-right">{String(v ?? '—')}</span>
                              </div>
                            ))}
                            {item.status === 'failed' && item.error && (
                              <p className="text-[11px] text-red-500 mt-2 break-words">{item.error}</p>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
