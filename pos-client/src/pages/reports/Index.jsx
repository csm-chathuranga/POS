import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLocale } from '../../contexts/LocaleContext';
import { useTheme } from '../../contexts/ThemeContext';
import DatePicker from '../../components/DatePicker';
import {
  useGetReportTodayQuery,
  useGetReportDayEndQuery,
  useGetReportMonthlyQuery,
  useGetReportTopProductsQuery,
  useGetReportLowStockQuery,
  useGetReportProfitQuery,
  useGetReportCreditCustomersQuery,
  useGetReportStockSummaryQuery,
  useGetReportRevenueQuery,
  useGetReportStockMovementsQuery,
  useGetReportStockSheetQuery,
} from '../../features/reports/reportsApi';

const isCoop = window.location.hostname.includes('coop');
const methodLabel = (method, locale) => {
  if (method === 'card' && isCoop) return locale === 'si' ? 'මුද්දර' : 'Stamp';
  return method;
};

const fmt     = n => 'Rs. ' + Number(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2 });
const fmtQty  = n => Number(n || 0).toLocaleString('en-LK', { maximumFractionDigits: 2 });
const fmtDate = s => s ? new Date(s + (s.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-LK', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const todayStr   = () => new Date().toISOString().slice(0, 10);
const monthStr   = () => new Date().toISOString().slice(0, 7);
const monthStart = () => new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);

function Spin() {
  return (
    <div className="flex justify-center py-16">
      <svg className="w-6 h-6 animate-spin text-blue-500" fill="none" viewBox="0 0 24 24">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
      </svg>
    </div>
  );
}

function SummaryCard({ label, value, sub, color }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  return (
    <div className={`rounded-xl border shadow-sm px-4 py-3 ${isDark ? 'bg-[#141414] border-[#2a2a2a]' : 'bg-white border-slate-100'}`}>
      <p className={`text-xs font-semibold uppercase tracking-wide mb-1 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{label}</p>
      <p className={`text-xl font-bold ${color || (isDark ? 'text-white' : 'text-slate-800')}`}>{value}</p>
      {sub && <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{sub}</p>}
    </div>
  );
}

function DateRange({ from, to, onFrom, onTo }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <DatePicker value={from} onChange={onFrom} isDark={isDark} />
      <span className={`text-sm ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>to</span>
      <DatePicker value={to} onChange={onTo} isDark={isDark} />
    </div>
  );
}

function TableWrap({ title, children, footer }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  return (
    <div className={`rounded-xl border shadow-sm overflow-hidden ${isDark ? 'bg-[#141414] border-[#2a2a2a]' : 'bg-white border-slate-100'}`}>
      {title && <div className={`px-4 py-3 border-b font-semibold text-sm ${isDark ? 'border-[#2a2a2a] text-slate-300' : 'border-slate-100 text-slate-700'}`}>{title}</div>}
      <div className="overflow-x-auto">{children}</div>
      {footer}
    </div>
  );
}

function Th({ children, right }) {
  return <th className={`px-4 py-2.5 font-semibold ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
}

// ─── Tab: Today's Sales ────────────────────────────────────────────────────────
function SalesToday() {
  const { t, locale } = useLocale();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [date, setDate] = useState(todayStr());
  const [printing, setPrinting] = useState(false);
  const { data, isLoading } = useGetReportDayEndQuery(date);
  const { summary = {}, byPayment = [], sales = [] } = data || {};
  const isToday = date === todayStr();

  function handlePrint() {
    if (!data || printing) return;
    setPrinting(true);

    const paymentRows = byPayment.map(r =>
      `<tr><td>${methodLabel(r.method, locale)}</td><td class="num">${r.count}</td><td class="num">${fmt(r.total)}</td></tr>`
    ).join('') || '<tr><td colspan="3" class="center">No data</td></tr>';

    const saleRows = sales.map(s =>
      `<tr>
        <td class="mono">${s.invoice_no}</td>
        <td>${s.user_name || '—'}</td>
        <td class="num">${fmt(s.total)}</td>
        <td class="num">${fmt(s.paid)}</td>
        <td class="num ${parseFloat(s.balance) > 0 ? 'red' : ''}">${parseFloat(s.balance) > 0 ? fmt(s.balance) : '—'}</td>
      </tr>`
    ).join('') || '<tr><td colspan="5" class="center">No sales</td></tr>';

    const paymentLines = byPayment.map(r =>
      `<div class="row"><span>${methodLabel(r.method, locale)} (${r.count})</span><span>${fmt(r.total)}</span></div>`
    ).join('');

    const n = v => Number(v||0).toLocaleString('en-LK', { minimumFractionDigits: 2 });
    const saleLines = sales.map((s, i) =>
      `<div class="sale-row"><span class="num">${i+1}</span><span class="inv">${s.invoice_no}</span><span class="amt">${n(s.total)}${parseFloat(s.balance)>0?` B:${n(s.balance)}`:''}` +
      `</span></div>`
    ).join('');

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>Daily Sales – ${fmtDate(date)}</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html,body { font-family:'Courier New',Courier,monospace; font-size:13px; font-weight:900; width:72mm; max-width:72mm; color:#000; word-break:break-word; }
  body { padding:5mm 4mm; }
  .title { font-size:15px; font-weight:900; text-align:center; text-transform:uppercase; letter-spacing:.06em; margin-bottom:2px; }
  .center { text-align:center; font-size:11px; margin-bottom:2px; }
  .divider { border:none; border-top:2px solid #000; margin:6px 0; }
  .dashed  { border:none; border-top:1px dashed #000; margin:5px 0; }
  .section { font-size:11px; font-weight:900; text-transform:uppercase; letter-spacing:.06em; margin:6px 0 3px; }
  .row { display:flex; justify-content:space-between; gap:4px; padding:2px 0; font-size:12px; font-weight:900; }
  .row span:last-child { text-align:right; white-space:nowrap; }
  .summary-row { display:flex; justify-content:space-between; gap:4px; padding:2px 0; font-size:13px; font-weight:900; }
  .summary-row span:last-child { text-align:right; }
  .total-row { display:flex; justify-content:space-between; font-size:15px; font-weight:900; padding:4px 0; border-top:2px solid #000; margin-top:4px; }
  .sale-row { display:flex; align-items:baseline; gap:3px; padding:1px 0; font-size:10px; font-weight:700; }
  .sale-row .num { width:12px; flex-shrink:0; color:#777; font-size:9px; }
  .sale-row .inv { flex:1; min-width:0; font-size:10px; }
  .sale-row .amt { white-space:nowrap; text-align:right; font-size:10px; }
  @media print { html,body{overflow:visible!important;height:auto!important;} @page{margin:0;size:72mm auto;} body{padding:3mm 4mm;width:72mm!important;} }
</style></head><body>
  <div class="title">Daily Sales</div>
  <div class="center">${fmtDate(date)}</div>
  <div class="center" style="font-size:10px;">Printed: ${new Date().toLocaleTimeString('en-LK')}</div>
  <hr class="divider">
  <div class="summary-row"><span>Total Bills</span><span>${summary.total_bills ?? 0}</span></div>
  <div class="summary-row"><span>Revenue</span><span>${fmt(summary.total_revenue)}</span></div>
  ${parseFloat(summary.total_discount) > 0 ? `<div class="summary-row"><span>Discount</span><span>${fmt(summary.total_discount)}</span></div>` : ''}
  ${parseFloat(summary.total_balance) > 0 ? `<div class="summary-row"><span>Balance</span><span>${fmt(summary.total_balance)}</span></div>` : ''}
  <hr class="dashed">
  <div class="section">By Payment</div>
  ${paymentLines || '<div class="row"><span>No data</span></div>'}
  <hr class="dashed">
  <div class="section">Sales (${sales.length})</div>
  ${saleLines || '<div style="text-align:center;font-size:11px;padding:6px 0;">No sales</div>'}
  <hr class="divider">
  <div class="total-row"><span>Total Revenue</span><span>${fmt(summary.total_revenue)}</span></div>
</body></html>`;

    try {
      if (window.electronAPI?.printReceiptHtml) {
        window.electronAPI.printReceiptHtml(html, { paperSize: 'A4' }).finally(() => setPrinting(false));
      } else {
        const win = window.open('', '_blank', 'width=900,height=700,scrollbars=yes');
        if (win) { win.document.write(html); win.document.close(); win.onload = () => { win.print(); setPrinting(false); }; }
        else setPrinting(false);
      }
    } catch { setPrinting(false); }
  }

  function handlePrintF9B() {
    if (!data || printing) return;
    setPrinting(true);
    const split = v => {
      const c = Math.round((Number(v) || 0) * 100);
      return [Math.floor(c / 100).toLocaleString('en-LK'), String(c % 100).padStart(2, '0')];
    };
    const money = v => { const [r, c] = split(v); return `<td class="r">${r}</td><td class="r c">${c}</td>`; };
    const blank2 = '<td></td><td class="c"></td>';
    const methods = byPayment.length ? byPayment : [];
    const total = Number(summary.total_revenue) || 0;
    const bal   = Number(summary.total_balance) || 0;
    const mHead = methods.map(m => `<th colspan="2">${methodLabel(m.method, locale)}</th>`).join('');
    const mCells = methods.map(m => money(m.total)).join('');
    const mBlank = methods.map(() => blank2).join('');
    const MIN = 8;
    const saleRows = sales.map((s, i) => `<tr><td class="m">${i + 1}</td><td class="l">${s.invoice_no}</td><td class="l">${s.user_name || ''}</td>${money(s.total)}${money(s.paid)}${money(s.balance)}</tr>`).join('');
    const filler = Array.from({ length: Math.max(MIN - sales.length, 0) }).map(() => `<tr>${'<td>&nbsp;</td>'.repeat(3)}${blank2.repeat(3)}</tr>`).join('');

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>F9B – ${fmtDate(date)}</title>
<style>
  @page { size: A4 landscape; margin: 8mm; }
  * { box-sizing: border-box; }
  body { font-family:'Iskoola Pota','Noto Sans Sinhala','Segoe UI',Arial,sans-serif; font-size:10px; color:#000; margin:0; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .top { display:flex; justify-content:space-between; align-items:flex-start; }
  .ttl { text-align:center; flex:1; } .ttl b { font-size:14px; } .ttl div { font-size:10px; }
  .f { font-size:16px; font-weight:700; min-width:100px; text-align:right; }
  .meta { display:flex; justify-content:space-between; margin:5px 0; font-size:11px; }
  table { width:100%; border-collapse:collapse; margin-bottom:10px; }
  th, td { border:1px solid #000; padding:1px 4px; height:17px; }
  th { background:#d9d9d9; font-size:9px; font-weight:600; height:auto; }
  td.l { text-align:left; } td.r { text-align:right; } td.c { width:34px; text-align:right; } td.m { text-align:center; width:30px; }
  tr { page-break-inside:avoid; } .tot td { font-weight:700; }
  .sec { font-weight:700; margin:4px 0; }
  .foot { display:flex; gap:24px; margin-top:8px; } .foot > div { flex:1; } .line { margin-top:12px; }
</style></head><body>
  <div class="top">
    <div style="min-width:100px">No. ..........</div>
    <div class="ttl"><b>සිල්ලර ගබඩාවේ දෛනික මුදල් වෙළඳාම් වාර්තාව</b><div>Retail Store Daily Cash Transaction Report</div></div>
    <div class="f">F 9B</div>
  </div>
  <div class="meta"><div>දිනය / Date: <b>${fmtDate(date)}</b></div><div>මුද්‍රණය / Printed: ${new Date().toLocaleString('en-LK')}</div></div>

  <table>
    <thead><tr><th style="width:22%">විස්තරය<br>Description</th>${mHead}<th colspan="2">ණය වෙළඳාම<br>Credit</th><th colspan="2">එකතුව<br>Total</th></tr>
    <tr><th></th>${'<th>රු.</th><th>ශත</th>'.repeat(methods.length + 2)}</tr></thead>
    <tbody>
      <tr><td class="l">දිනට මුදල තැන්පත් ණය<br>Today's sales</td>${mCells}${money(bal)}${money(total)}</tr>
      <tr><td class="l">පෙර දිනට මුදල තැන්පත් ණය<br>Previous days</td>${mBlank}${blank2}${blank2}</tr>
      <tr class="tot"><td class="l">අදට දිනට තැන්පත් ණය<br>Cumulative</td>${mBlank}${blank2}${blank2}</tr>
    </tbody>
  </table>

  <div>අද දින මෙම ගබඩාවට ලැබුණු සම්පූර්ණ මුදල මා විසින් නිසියාකාරව මෙහි ඇතුළත් කර ඇති බවත්, එය සනාථ කිරීමට අංක ඉදිරිපත් කරන බවත් සහතික කරමි.<br>I certify that all money received today has been properly recorded.</div>
  <div class="foot">
    <div><div>මුදල් / Cash: රු. ........................</div><div class="line">චෙක්පත් / Cheques: රු. ........................</div></div>
    <div><div>මුදල් අනුමති / Vouchers: රු. ........................</div><div class="line">අත ඉතිරිය / Cash in hand: රු. ........................</div></div>
    <div><div>මුදල් භාරකරුගේ අත්සන / Cashier Signature: ..................</div><div class="line">දිනය / Date: ..................</div></div>
  </div>
</body></html>`;

    try {
      if (window.electronAPI?.printReceiptHtml) {
        window.electronAPI.printReceiptHtml(html, { paperSize: 'A4', landscape: true }).finally(() => setPrinting(false));
      } else {
        const win = window.open('', '_blank', 'width=1100,height=800,scrollbars=yes');
        if (win) { win.document.write(html); win.document.close(); win.onload = () => { win.print(); setPrinting(false); }; }
        else setPrinting(false);
      }
    } catch { setPrinting(false); }
  }

  return (
    <div className="space-y-4">
      {/* Date picker + Print */}
      <div className="flex items-center gap-3 flex-wrap">
        <DatePicker value={date} onChange={v => setDate(v)} isDark={isDark} />
        {!isToday && (
          <button onClick={() => setDate(todayStr())}
            className="px-3 py-1.5 text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors">
            {t('rep.today')}
          </button>
        )}
        {!isToday && (
          <span className="text-xs text-slate-400">{fmtDate(date)}</span>
        )}
        {!isLoading && data && (
          <button onClick={handlePrintF9B} disabled={printing}
            className="ml-auto flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            A4 Print
          </button>
        )}
        {!isLoading && data && (
          <button onClick={handlePrint} disabled={printing}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-700 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors">
            {printing
              ? <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
              : <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>
            }
            {printing ? 'Printing…' : 'Print'}
          </button>
        )}
      </div>

      {isLoading ? <Spin /> : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <SummaryCard label={t('rep.total_sales')}   value={summary.total_bills ?? 0} />
            <SummaryCard label={t('th.revenue')}         value={fmt(summary.total_revenue)} color="text-green-600" />
            <SummaryCard label={t('rep.total_discount')} value={fmt(summary.total_discount)} color="text-orange-500" />
            <SummaryCard label={t('th.balance')}         value={fmt(summary.total_balance)} color={parseFloat(summary.total_balance) > 0 ? 'text-red-500' : 'text-slate-800'} />
          </div>

          <TableWrap title={t('rep.by_method')}>
            <table className="w-full text-sm">
              <thead className={`text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] text-slate-500' : 'bg-slate-50 text-slate-500'}`}>
                <tr><Th>{t('th.method')}</Th><Th right>{t('th.sales_count')}</Th><Th right>{t('th.amount')}</Th></tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-[#1f1f1f]' : 'divide-slate-50'}`}>
                {byPayment.map(r => (
                  <tr key={r.method} className={isDark ? 'hover:bg-[#1a1a1a]' : 'hover:bg-slate-50'}>
                    <td className={`px-4 py-2.5 capitalize font-medium ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>{methodLabel(r.method, locale)}</td>
                    <td className={`px-4 py-2.5 text-right ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{r.count}</td>
                    <td className={`px-4 py-2.5 text-right font-semibold ${isDark ? 'text-white' : 'text-slate-800'}`}>{fmt(r.total)}</td>
                  </tr>
                ))}
                {!byPayment.length && <tr><td colSpan={3} className={`px-4 py-8 text-center ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{t('rep.no_sales')}</td></tr>}
              </tbody>
            </table>
          </TableWrap>

          <TableWrap title={`${t('nav.sales')} (${sales.length})`}>
            <table className="w-full text-sm">
              <thead className={`text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] text-slate-500' : 'bg-slate-50 text-slate-500'}`}>
                <tr><Th>{t('th.invoice')}</Th><Th>{t('th.cashier')}</Th><Th right>{t('th.total')}</Th><Th right>{t('th.cost')}</Th><Th right>{t('th.paid')}</Th><Th right>{t('th.balance')}</Th><Th right>{t('th.profit')}</Th></tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-[#1f1f1f]' : 'divide-slate-50'}`}>
                {sales.map(s => {
                  const profit = parseFloat(s.total) - parseFloat(s.cost || 0);
                  return (
                    <tr key={s.id} className={isDark ? 'hover:bg-[#1a1a1a]' : 'hover:bg-slate-50'}>
                      <td className="px-4 py-2.5 font-mono text-blue-500">{s.invoice_no}</td>
                      <td className={`px-4 py-2.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{s.user_name}</td>
                      <td className="px-4 py-2.5 text-right">{fmt(s.total)}</td>
                      <td className="px-4 py-2.5 text-right text-red-500">{fmt(s.cost)}</td>
                      <td className="px-4 py-2.5 text-right">{fmt(s.paid)}</td>
                      <td className="px-4 py-2.5 text-right text-red-500">{parseFloat(s.balance) > 0 ? fmt(s.balance) : '—'}</td>
                      <td className={`px-4 py-2.5 text-right font-semibold ${profit >= 0 ? 'text-green-600' : 'text-red-500'}`}>{fmt(profit)}</td>
                    </tr>
                  );
                })}
                {!sales.length && <tr><td colSpan={7} className={`px-4 py-8 text-center ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{t('rep.no_sales')}</td></tr>}
              </tbody>
            </table>
          </TableWrap>
        </>
      )}
    </div>
  );
}

// ─── Tab: Day End ──────────────────────────────────────────────────────────────
function DayEnd() {
  const { t, locale } = useLocale();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [date, setDate] = useState(todayStr());
  const { data, isLoading } = useGetReportDayEndQuery(date);
  const { summary = {}, byPayment = [], sales = [] } = data || {};
  return (
    <div className="space-y-4">
      <DatePicker value={date} onChange={v => setDate(v)} isDark={isDark} />

      {isLoading ? <Spin /> : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <SummaryCard label={t('rep.total_sales')}   value={summary.total_bills ?? 0} />
            <SummaryCard label={t('th.revenue')}         value={fmt(summary.total_revenue)} color="text-green-600" />
            <SummaryCard label={t('th.cost')}            value={fmt(summary.total_cost)} color="text-red-500" />
            <SummaryCard label={t('lbl.discount')}       value={fmt(summary.total_discount)} color="text-orange-500" />
            <SummaryCard label={t('th.balance')}         value={fmt(summary.total_balance)} color={parseFloat(summary.total_balance) > 0 ? 'text-red-500' : 'text-slate-800'} />
          </div>

          <TableWrap title={t('rep.by_method')}>
            <table className="w-full text-sm">
              <thead className={`text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] text-slate-500' : 'bg-slate-50 text-slate-500'}`}>
                <tr><Th>{t('th.method')}</Th><Th right>{t('th.sales_count')}</Th><Th right>{t('th.amount')}</Th></tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-[#1f1f1f]' : 'divide-slate-50'}`}>
                {byPayment.map(r => (
                  <tr key={r.method} className={isDark ? 'hover:bg-[#1a1a1a]' : 'hover:bg-slate-50'}>
                    <td className={`px-4 py-2.5 capitalize font-medium ${isDark ? 'text-slate-300' : ''}`}>{methodLabel(r.method, locale)}</td>
                    <td className="px-4 py-2.5 text-right">{r.count}</td>
                    <td className="px-4 py-2.5 text-right font-semibold">{fmt(r.total)}</td>
                  </tr>
                ))}
                {!byPayment.length && <tr><td colSpan={3} className={`px-4 py-6 text-center ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{t('rep.no_sales')}</td></tr>}
              </tbody>
            </table>
          </TableWrap>

          <TableWrap title={`${t('nav.sales')} (${sales.length})`}>
            <table className="w-full text-sm">
              <thead className={`text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] text-slate-500' : 'bg-slate-50 text-slate-500'}`}>
                <tr><Th>{t('th.invoice')}</Th><Th>{t('th.cashier')}</Th><Th right>{t('th.total')}</Th><Th right>{t('th.cost')}</Th><Th right>{t('th.paid')}</Th><Th right>{t('th.balance')}</Th><Th right>{t('th.profit')}</Th></tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-[#1f1f1f]' : 'divide-slate-50'}`}>
                {sales.map(s => {
                  const profit = parseFloat(s.total) - parseFloat(s.cost || 0);
                  return (
                    <tr key={s.id} className={isDark ? 'hover:bg-[#1a1a1a]' : 'hover:bg-slate-50'}>
                      <td className="px-4 py-2.5 font-mono text-blue-500">{s.invoice_no}</td>
                      <td className={`px-4 py-2.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{s.user_name}</td>
                      <td className="px-4 py-2.5 text-right">{fmt(s.total)}</td>
                      <td className="px-4 py-2.5 text-right text-red-500">{fmt(s.cost)}</td>
                      <td className="px-4 py-2.5 text-right">{fmt(s.paid)}</td>
                      <td className="px-4 py-2.5 text-right text-red-500">{parseFloat(s.balance) > 0 ? fmt(s.balance) : '—'}</td>
                      <td className={`px-4 py-2.5 text-right font-semibold ${profit >= 0 ? 'text-green-600' : 'text-red-500'}`}>{fmt(profit)}</td>
                    </tr>
                  );
                })}
                {!sales.length && <tr><td colSpan={7} className={`px-4 py-8 text-center ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{t('rep.no_sales')}</td></tr>}
              </tbody>
            </table>
          </TableWrap>
        </>
      )}
    </div>
  );
}

// ─── Tab: Monthly Summary ──────────────────────────────────────────────────────
function Monthly() {
  const { t } = useLocale();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [month, setMonth] = useState(monthStr());
  const { data, isLoading } = useGetReportMonthlyQuery(month);
  const { byDay = [], summary = {} } = data || {};
  const avgDaily = byDay.length ? parseFloat(summary.total_revenue) / byDay.length : 0;
  return (
    <div className="space-y-4">
      <input type="month" value={month} onChange={e => setMonth(e.target.value)}
        className={`px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white' : 'border-slate-200 text-slate-700'}`} />

      {isLoading ? <Spin /> : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <SummaryCard label={t('rep.total_revenue')} value={fmt(summary.total_revenue)} color="text-green-600" />
            <SummaryCard label={t('rep.total_sales')}   value={summary.total_sales ?? 0} />
            <SummaryCard label="Avg / Day"              value={fmt(avgDaily)} />
          </div>

          <TableWrap title={t('rep.monthly')}>
            <table className="w-full text-sm">
              <thead className={`text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] text-slate-500' : 'bg-slate-50 text-slate-500'}`}>
                <tr><Th>{t('th.date')}</Th><Th right>{t('th.sales_count')}</Th><Th right>{t('lbl.discount')}</Th><Th right>{t('th.revenue')}</Th></tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-[#1f1f1f]' : 'divide-slate-50'}`}>
                {byDay.map(r => (
                  <tr key={r.date} className={isDark ? 'hover:bg-[#1a1a1a]' : 'hover:bg-slate-50'}>
                    <td className={`px-4 py-2.5 ${isDark ? 'text-slate-300' : ''}`}>{fmtDate(r.date)}</td>
                    <td className={`px-4 py-2.5 text-right ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{r.count}</td>
                    <td className="px-4 py-2.5 text-right text-orange-500">{parseFloat(r.discount) > 0 ? fmt(r.discount) : '—'}</td>
                    <td className={`px-4 py-2.5 text-right font-semibold ${isDark ? 'text-white' : ''}`}>{fmt(r.total)}</td>
                  </tr>
                ))}
                {!byDay.length && <tr><td colSpan={4} className={`px-4 py-8 text-center ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{t('rep.no_sales')}</td></tr>}
              </tbody>
              {byDay.length > 0 && (
                <tfoot className={`border-t text-sm font-semibold ${isDark ? 'bg-[#1a1a1a] border-[#2a2a2a]' : 'bg-slate-50 border-slate-200'}`}>
                  <tr>
                    <td className={`px-4 py-2.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('lbl.total')}</td>
                    <td className={`px-4 py-2.5 text-right ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{byDay.reduce((a, r) => a + Number(r.count), 0)}</td>
                    <td className="px-4 py-2.5 text-right text-orange-500">{fmt(byDay.reduce((a, r) => a + parseFloat(r.discount || 0), 0))}</td>
                    <td className="px-4 py-2.5 text-right text-green-600">{fmt(summary.total_revenue)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </TableWrap>
        </>
      )}
    </div>
  );
}

// ─── Tab: Revenue ──────────────────────────────────────────────────────────────
function Revenue() {
  const { t, locale } = useLocale();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [from, setFrom] = useState(monthStart());
  const [to, setTo]     = useState(todayStr());
  const { data, isLoading } = useGetReportRevenueQuery({ from, to });
  const { byDay = [], byPayment = [] } = data || {};
  const totRevenue = byDay.reduce((a, r) => a + parseFloat(r.net_revenue || 0), 0);
  const totCost    = byDay.reduce((a, r) => a + parseFloat(r.total_cost  || 0), 0);
  const totProfit  = byDay.reduce((a, r) => a + parseFloat(r.net_profit  || 0), 0);
  const margin     = totRevenue > 0 ? (totProfit / totRevenue * 100).toFixed(1) + '%' : '0%';
  return (
    <div className="space-y-4">
      <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />

      {isLoading ? <Spin /> : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <SummaryCard label={t('rep.total_revenue')} value={fmt(totRevenue)} color="text-green-600" />
            <SummaryCard label={t('th.cost')}           value={fmt(totCost)} color="text-red-500" />
            <SummaryCard label={t('th.profit')}         value={fmt(totProfit)} color="text-blue-500" />
            <SummaryCard label="Margin"                  value={margin} />
          </div>

          {byPayment.length > 0 && (
            <TableWrap title={t('rep.by_method')}>
              <table className="w-full text-sm">
                <thead className={`text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] text-slate-500' : 'bg-slate-50 text-slate-500'}`}>
                  <tr><Th>{t('th.method')}</Th><Th right>{t('th.amount')}</Th></tr>
                </thead>
                <tbody className={`divide-y ${isDark ? 'divide-[#1f1f1f]' : 'divide-slate-50'}`}>
                  {byPayment.map(r => (
                    <tr key={r.method} className={isDark ? 'hover:bg-[#1a1a1a]' : 'hover:bg-slate-50'}>
                      <td className={`px-4 py-2.5 capitalize font-medium ${isDark ? 'text-slate-300' : ''}`}>{methodLabel(r.method, locale)}</td>
                      <td className={`px-4 py-2.5 text-right font-semibold ${isDark ? 'text-white' : ''}`}>{fmt(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}

          <TableWrap title={t('rep.revenue')}>
            <table className="w-full text-sm">
              <thead className={`text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] text-slate-500' : 'bg-slate-50 text-slate-500'}`}>
                <tr><Th>{t('th.date')}</Th><Th right>{t('th.sales_count')}</Th><Th right>{t('th.revenue')}</Th><Th right>{t('th.cost')}</Th><Th right>{t('th.profit')}</Th></tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-[#1f1f1f]' : 'divide-slate-50'}`}>
                {byDay.map(r => (
                  <tr key={r.date} className={isDark ? 'hover:bg-[#1a1a1a]' : 'hover:bg-slate-50'}>
                    <td className={`px-4 py-2.5 ${isDark ? 'text-slate-300' : ''}`}>{fmtDate(r.date)}</td>
                    <td className={`px-4 py-2.5 text-right ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{r.total_bills}</td>
                    <td className="px-4 py-2.5 text-right">{fmt(r.net_revenue)}</td>
                    <td className="px-4 py-2.5 text-right text-red-400">{fmt(r.total_cost)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-green-600">{fmt(r.net_profit)}</td>
                  </tr>
                ))}
                {!byDay.length && <tr><td colSpan={5} className={`px-4 py-8 text-center ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{t('lbl.no_data')}</td></tr>}
              </tbody>
              {byDay.length > 0 && (
                <tfoot className={`border-t text-sm font-semibold ${isDark ? 'bg-[#1a1a1a] border-[#2a2a2a]' : 'bg-slate-50 border-slate-200'}`}>
                  <tr>
                    <td className={`px-4 py-2.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{t('lbl.total')}</td>
                    <td className={`px-4 py-2.5 text-right ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{byDay.reduce((a, r) => a + Number(r.total_bills), 0)}</td>
                    <td className="px-4 py-2.5 text-right">{fmt(totRevenue)}</td>
                    <td className="px-4 py-2.5 text-right text-red-400">{fmt(totCost)}</td>
                    <td className="px-4 py-2.5 text-right text-green-600">{fmt(totProfit)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </TableWrap>
        </>
      )}
    </div>
  );
}

// ─── Tab: Profit ───────────────────────────────────────────────────────────────
function Profit() {
  const { t } = useLocale();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [from, setFrom] = useState(monthStart());
  const [to, setTo]     = useState(todayStr());
  const { data, isLoading } = useGetReportProfitQuery({ from, to });
  const { items = [], summary = {} } = data || {};
  const marginPct = summary.net_revenue > 0
    ? (summary.net_profit / summary.net_revenue * 100).toFixed(1) + '%' : '0%';
  return (
    <div className="space-y-4">
      <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />

      {isLoading ? <Spin /> : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <SummaryCard label={t('rep.total_sales')}   value={summary.total_bills ?? 0} />
            <SummaryCard label={t('rep.total_revenue')} value={fmt(summary.net_revenue)} color="text-green-600" />
            <SummaryCard label={t('th.cost')}           value={fmt(summary.total_cost)} color="text-red-500" />
            <SummaryCard label={t('th.profit')}         value={fmt(summary.net_profit)} color="text-blue-500" sub={`Margin: ${marginPct}`} />
          </div>

          <TableWrap title={t('rep.profit')}>
            <table className="w-full text-sm">
              <thead className={`text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] text-slate-500' : 'bg-slate-50 text-slate-500'}`}>
                <tr><Th>{t('th.product')}</Th><Th right>{t('th.qty')}</Th><Th right>{t('th.revenue')}</Th><Th right>{t('th.cost')}</Th><Th right>{t('th.profit')}</Th><Th right>එකක ලාභය</Th></tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-[#1f1f1f]' : 'divide-slate-50'}`}>
                {items.map((item, i) => {
                  const perUnit = parseFloat(item.total_qty) > 0 ? parseFloat(item.gross_profit) / parseFloat(item.total_qty) : 0;
                  return (
                  <tr key={i} className={isDark ? 'hover:bg-[#1a1a1a]' : 'hover:bg-slate-50'}>
                    <td className={`px-4 py-2.5 font-medium ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>{item.product_name}</td>
                    <td className={`px-4 py-2.5 text-right ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{fmtQty(item.total_qty)}</td>
                    <td className="px-4 py-2.5 text-right">{fmt(item.net_revenue)}</td>
                    <td className="px-4 py-2.5 text-right text-red-400">{fmt(item.total_cost)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-green-600">{fmt(item.gross_profit)}</td>
                    <td className="px-4 py-2.5 text-right text-blue-500">{fmt(perUnit)}</td>
                  </tr>
                  );
                })}
                {!items.length && <tr><td colSpan={6} className={`px-4 py-8 text-center ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{t('lbl.no_data')}</td></tr>}
              </tbody>
            </table>
          </TableWrap>
        </>
      )}
    </div>
  );
}

// ─── Tab: Top Products ─────────────────────────────────────────────────────────
function TopProducts() {
  const { t } = useLocale();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const { data, isLoading } = useGetReportTopProductsQuery();
  if (isLoading) return <Spin />;
  const { topProducts = [], from, to } = data || {};
  return (
    <div className="space-y-4">
      <p className={`text-sm ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
        {fmtDate(from)} — {fmtDate(to)}
      </p>
      <TableWrap>
        <table className="w-full text-sm">
          <thead className={`text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] text-slate-500' : 'bg-slate-50 text-slate-500'}`}>
            <tr><Th>{t('th.rank')}</Th><Th>{t('th.product')}</Th><Th right>{t('th.qty')}</Th><Th right>{t('th.sales_count')}</Th><Th right>{t('th.revenue')}</Th></tr>
          </thead>
          <tbody className={`divide-y ${isDark ? 'divide-[#1f1f1f]' : 'divide-slate-50'}`}>
            {topProducts.map((p, i) => (
              <tr key={p.product_id} className={isDark ? 'hover:bg-[#1a1a1a]' : 'hover:bg-slate-50'}>
                <td className={`px-4 py-2.5 font-semibold w-10 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{i + 1}</td>
                <td className={`px-4 py-2.5 font-medium ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>{p.product_name}</td>
                <td className="px-4 py-2.5 text-right font-semibold text-blue-500">{fmtQty(p.total_qty)}</td>
                <td className={`px-4 py-2.5 text-right ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{p.sale_count}</td>
                <td className="px-4 py-2.5 text-right">{fmt(p.total_revenue)}</td>
              </tr>
            ))}
            {!topProducts.length && <tr><td colSpan={5} className={`px-4 py-8 text-center ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{t('rep.no_items')}</td></tr>}
          </tbody>
        </table>
      </TableWrap>
    </div>
  );
}

// ─── Tab: Low Stock ────────────────────────────────────────────────────────────
function LowStock() {
  const { t } = useLocale();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const { data, isLoading } = useGetReportLowStockQuery();
  if (isLoading) return <Spin />;
  const products = data?.products || [];

  function handlePrint() {
    const rows = products.map((p, i) => `
      <tr style="background:${i % 2 === 0 ? '#fff' : '#f8fafc'}">
        <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${i + 1}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-weight:600">${p.name}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#64748b">${p.category?.name || '—'}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;color:${parseFloat(p.stock_qty) <= 0 ? '#dc2626' : '#f97316'}">${p.stock_qty} pcs</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;color:#94a3b8">${p.alert_qty} pcs</td>
      </tr>`).join('');

    const win = window.open('', '_blank');
    win.document.write(`<!DOCTYPE html><html><head><title>Low Stock Report</title>
      <style>body{font-family:Arial,sans-serif;padding:20px;color:#1e293b}
      h2{margin:0 0 4px}p{margin:0 0 16px;color:#64748b;font-size:13px}
      table{width:100%;border-collapse:collapse;font-size:13px}
      th{background:#1e293b;color:#fff;padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.05em}
      th:last-child,th:nth-last-child(2){text-align:right}
      @media print{button{display:none}}</style></head>
      <body>
        <h2>Low Stock Report</h2>
        <p>Printed on ${new Date().toLocaleDateString('en-LK', { weekday:'long', year:'numeric', month:'long', day:'numeric' })} &nbsp;·&nbsp; ${products.length} item(s)</p>
        <table>
          <thead><tr><th>#</th><th>Product</th><th>Category</th><th style="text-align:right">Current Stock</th><th style="text-align:right">Alert Qty</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <script>window.onload=()=>{window.print();}<\/script>
      </body></html>`);
    win.document.close();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        {products.length > 0 ? (
          <div className="flex items-center gap-2 px-4 py-3 bg-orange-50 border border-orange-200 rounded-xl text-sm text-orange-700 font-semibold">
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
            </svg>
            {products.length} {t('rep.low_stock_title')}
          </div>
        ) : <div />}
        <button onClick={handlePrint} disabled={!products.length}
          className="flex items-center gap-2 px-4 py-2 bg-slate-800 text-white text-sm font-semibold rounded-lg hover:bg-slate-700 disabled:opacity-40 transition-colors">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6v-8z"/>
          </svg>
          Print
        </button>
      </div>
      <TableWrap>
        <table className="w-full text-sm">
          <thead className={`text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] text-slate-500' : 'bg-slate-50 text-slate-500'}`}>
            <tr><Th>{t('th.product')}</Th><Th>{t('th.category')}</Th><Th right>{t('rep.current_stock')}</Th><Th right>{t('rep.alert_qty')}</Th></tr>
          </thead>
          <tbody className={`divide-y ${isDark ? 'divide-[#1f1f1f]' : 'divide-slate-50'}`}>
            {products.map(p => (
              <tr key={p.id} className={isDark ? 'hover:bg-[#1a1a1a]' : 'hover:bg-slate-50'}>
                <td className={`px-4 py-2.5 font-medium ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>{p.name}</td>
                <td className={`px-4 py-2.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{p.category?.name || '—'}</td>
                <td className={`px-4 py-2.5 text-right font-bold ${parseFloat(p.stock_qty) <= 0 ? 'text-red-600' : 'text-orange-500'}`}>
                  {fmtQty(p.stock_qty)}
                </td>
                <td className={`px-4 py-2.5 text-right ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{fmtQty(p.alert_qty)}</td>
              </tr>
            ))}
            {!products.length && (
              <tr><td colSpan={4} className="px-4 py-8 text-center text-green-600 font-medium">{t('rep.no_low_stock')}</td></tr>
            )}
          </tbody>
        </table>
      </TableWrap>
    </div>
  );
}

// ─── Tab: Stock Summary ────────────────────────────────────────────────────────
function StockSummary() {
  const { t } = useLocale();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [search, setSearch]   = useState('');
  const [applied, setApplied] = useState('');
  const [page, setPage]       = useState(1);
  const [viewAll, setViewAll] = useState(() => localStorage.getItem('stock_summary_viewAll') === 'true');

  const { data, isLoading } = useGetReportStockSummaryQuery(
    viewAll
      ? { limit: 9999, page: 1 }
      : { search: applied, page }
  );

  const allProducts = data?.products?.data || [];
  const products = viewAll
    ? allProducts.filter(p => !search || p.name?.toLowerCase().includes(search.toLowerCase()))
    : allProducts;
  const meta    = data?.products || {};
  const summary = data?.summary  || {};

  function handleSearch() { setApplied(search); setPage(1); }

  function toggleViewAll() {
    setViewAll(v => {
      localStorage.setItem('stock_summary_viewAll', String(!v));
      return !v;
    });
    setSearch('');
    setApplied('');
    setPage(1);
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2 flex-wrap">
        <input value={search} onChange={e => setSearch(e.target.value)}
          disabled={!viewAll}
          placeholder={viewAll ? t('lbl.search') : '—'}
          className={`flex-1 min-w-0 px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
            isDark
              ? `bg-[#1f1f1f] border-[#2a2a2a] text-white placeholder-slate-600 ${!viewAll ? 'opacity-40 cursor-not-allowed' : ''}`
              : `border-slate-200 ${!viewAll ? 'opacity-40 cursor-not-allowed bg-slate-50' : ''}`
          }`} />
        <button onClick={toggleViewAll}
          className={`flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg border transition-colors ${viewAll
            ? 'bg-slate-700 text-white border-slate-600 hover:bg-slate-600'
            : isDark ? 'bg-[#1f1f1f] text-slate-300 border-[#2a2a2a] hover:bg-[#2a2a2a]' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}>
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
          </svg>
          {viewAll ? 'Paginated' : 'View All'}
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <SummaryCard label={t('nav.products')}  value={Number(summary.total_products  || 0).toLocaleString()} />
        <SummaryCard label={t('th.qty')}         value={fmtQty(summary.total_units)} />
        <SummaryCard label={t('th.cost')}        value={fmt(summary.total_cost_value)} />
        <SummaryCard label={t('lbl.retail')}     value={fmt(summary.total_retail_value)} color="text-green-600" />
      </div>

      <TableWrap footer={
        !viewAll && meta.last_page > 1 ? (
          <div className={`flex items-center justify-between px-4 py-3 border-t text-sm ${isDark ? 'border-[#2a2a2a] text-slate-500' : 'border-slate-100 text-slate-500'}`}>
            <span>{meta.total} {t('nav.products')}</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}
                className={`px-3 py-1 rounded border disabled:opacity-40 ${isDark ? 'border-[#2a2a2a] hover:bg-[#1a1a1a] text-slate-400' : 'border-slate-200 hover:bg-slate-50'}`}>‹</button>
              <span className="px-2 py-1">{page} / {meta.last_page}</span>
              <button disabled={page >= meta.last_page} onClick={() => setPage(p => p + 1)}
                className={`px-3 py-1 rounded border disabled:opacity-40 ${isDark ? 'border-[#2a2a2a] hover:bg-[#1a1a1a] text-slate-400' : 'border-slate-200 hover:bg-slate-50'}`}>›</button>
            </div>
          </div>
        ) : viewAll && products.length > 0 ? (
          <div className={`px-4 py-2.5 border-t text-xs text-right ${isDark ? 'border-[#2a2a2a] text-slate-600' : 'border-slate-100 text-slate-400'}`}>
            {products.length} {t('nav.products')}
          </div>
        ) : null
      }>
        {isLoading ? <Spin /> : (
          <table className="w-full text-sm">
            <thead className={`text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] text-slate-500' : 'bg-slate-50 text-slate-500'}`}>
              <tr>
                <Th>{t('th.product')}</Th><Th>{t('th.category')}</Th>
                <Th right>{t('th.stock')}</Th><Th right>{t('th.cost')}</Th>
                <Th right>{t('th.sell_price')}</Th><Th right>{t('th.cost')} Value</Th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? 'divide-[#1f1f1f]' : 'divide-slate-50'}`}>
              {products.map(p => (
                <tr key={p.id} className={isDark ? 'hover:bg-[#1a1a1a]' : 'hover:bg-slate-50'}>
                  <td className={`px-4 py-2.5 font-medium ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>{p.name}</td>
                  <td className={`px-4 py-2.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{p.category?.name || '—'}</td>
                  <td className={`px-4 py-2.5 text-right font-semibold ${parseFloat(p.stock_qty) <= parseFloat(p.alert_qty) ? 'text-orange-500' : isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                    {fmtQty(p.stock_qty)}
                  </td>
                  <td className={`px-4 py-2.5 text-right ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{fmt(p.cost_price)}</td>
                  <td className="px-4 py-2.5 text-right">{fmt(p.selling_price)}</td>
                  <td className={`px-4 py-2.5 text-right font-semibold ${isDark ? 'text-white' : ''}`}>{fmt(parseFloat(p.cost_price) * parseFloat(p.stock_qty))}</td>
                </tr>
              ))}
              {!products.length && <tr><td colSpan={6} className={`px-4 py-8 text-center ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{t('prod.no_products')}</td></tr>}
            </tbody>
          </table>
        )}
      </TableWrap>
    </div>
  );
}

// ─── Tab: Credit Customers ─────────────────────────────────────────────────────
function CreditCustomers() {
  const { t } = useLocale();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const { data, isLoading } = useGetReportCreditCustomersQuery();
  if (isLoading) return <Spin />;
  const { customers = [], totalCredit = 0 } = data || {};
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <SummaryCard label={t('nav.customers')} value={customers.length} />
        <SummaryCard label={t('credit.total')}  value={fmt(totalCredit)} color="text-red-500" />
      </div>
      <TableWrap>
        <table className="w-full text-sm">
          <thead className={`text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] text-slate-500' : 'bg-slate-50 text-slate-500'}`}>
            <tr><Th>{t('th.name')}</Th><Th>{t('th.phone')}</Th><Th right>{t('th.credit')}</Th></tr>
          </thead>
          <tbody className={`divide-y ${isDark ? 'divide-[#1f1f1f]' : 'divide-slate-50'}`}>
            {customers.map(c => (
              <tr key={c.id} className={isDark ? 'hover:bg-[#1a1a1a]' : 'hover:bg-slate-50'}>
                <td className={`px-4 py-2.5 font-medium ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>{c.name}</td>
                <td className={`px-4 py-2.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{c.phone || '—'}</td>
                <td className="px-4 py-2.5 text-right font-semibold text-red-500">{fmt(c.credit_balance)}</td>
              </tr>
            ))}
            {!customers.length && (
              <tr><td colSpan={3} className="px-4 py-8 text-center text-green-600 font-medium">{t('credit.no_credit')}</td></tr>
            )}
          </tbody>
        </table>
      </TableWrap>
    </div>
  );
}

// ─── Tab: Stock Movements ───────────────────────────────────────────────────────
const TYPE_BADGE = {
  in:         'bg-green-100 text-green-700',
  out:        'bg-red-100 text-red-600',
  adjustment: 'bg-yellow-100 text-yellow-700',
  return:     'bg-blue-100 text-blue-700',
};

function StockMovements() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [from, setFrom]   = useState(monthStart());
  const [to, setTo]       = useState(todayStr());
  const [type, setType]   = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage]   = useState(1);

  const { data, isLoading } = useGetReportStockMovementsQuery({ from, to, type, search, page });
  const { data: rows = [], total = 0, last_page = 1 } = data || {};

  const fmtQtySign = (row) => {
    const q = parseFloat(row.qty);
    return (row.type === 'out' ? '−' : '+') + fmtQty(Math.abs(q));
  };

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <DateRange from={from} to={to} onFrom={v => { setFrom(v); setPage(1); }} onTo={v => { setTo(v); setPage(1); }} />
        <select value={type} onChange={e => { setType(e.target.value); setPage(1); }}
          className={`px-3 py-2 text-sm border rounded-lg outline-none focus:ring-2 focus:ring-blue-500 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white' : 'border-slate-200'}`}>
          <option value="all">All types</option>
          <option value="in">In</option>
          <option value="out">Out</option>
          <option value="adjustment">Adjustment</option>
          <option value="return">Return</option>
        </select>
        <input value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search product…"
          className={`px-3 py-2 text-sm border rounded-lg outline-none focus:ring-2 focus:ring-blue-500 w-48 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white placeholder-slate-600' : 'border-slate-200'}`} />
      </div>

      {/* Summary count */}
      <p className={`text-sm ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>{total} movement{total !== 1 ? 's' : ''}</p>

      {isLoading ? <Spin /> : (
        <TableWrap>
          <table className="w-full text-sm">
            <thead className={`text-xs uppercase tracking-wider ${isDark ? 'bg-[#1a1a1a] text-slate-500' : 'bg-slate-50 text-slate-500'}`}>
              <tr>
                <Th>Date</Th>
                <Th>Product</Th>
                <Th>Type</Th>
                <Th right>Qty</Th>
                <Th right>Before</Th>
                <Th right>After</Th>
                <Th>Reference</Th>
                <Th>Note</Th>
                <Th>User</Th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? 'divide-[#1f1f1f]' : 'divide-slate-50'}`}>
              {rows.map(r => (
                <tr key={r.id} className={`transition-colors ${isDark ? 'hover:bg-[#1a1a1a]' : 'hover:bg-slate-50'}`}>
                  <td className={`px-4 py-2.5 text-xs whitespace-nowrap ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{fmtDate(r.created_at)}</td>
                  <td className={`px-4 py-2.5 font-medium ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>{r.product_name}</td>
                  <td className="px-4 py-2.5">
                    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${TYPE_BADGE[r.type] || 'bg-slate-100 text-slate-600'}`}>
                      {r.type}
                    </span>
                  </td>
                  <td className={`px-4 py-2.5 text-right font-bold ${r.type === 'out' ? 'text-red-500' : 'text-green-600'}`}>
                    {fmtQtySign(r)} {r.unit}
                  </td>
                  <td className={`px-4 py-2.5 text-right ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{fmtQty(r.stock_before)}</td>
                  <td className={`px-4 py-2.5 text-right font-semibold ${isDark ? 'text-white' : 'text-slate-700'}`}>{fmtQty(r.stock_after)}</td>
                  <td className={`px-4 py-2.5 text-xs font-mono ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>{r.reference || '—'}</td>
                  <td className={`px-4 py-2.5 text-xs ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{r.note || '—'}</td>
                  <td className={`px-4 py-2.5 text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{r.user_name}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={9} className={`px-4 py-10 text-center ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>No movements found</td></tr>
              )}
            </tbody>
          </table>
          {last_page > 1 && (() => {
            const pages = [];
            const visible = new Set([1, last_page]);
            for (let p = Math.max(1, page - 2); p <= Math.min(last_page, page + 2); p++) visible.add(p);
            const sorted = [...visible].sort((a, b) => a - b);
            sorted.forEach((p, i) => { if (i > 0 && p - sorted[i-1] > 1) pages.push('…'); pages.push(p); });
            return (
              <div className={`flex items-center justify-end gap-1 px-4 py-3 border-t ${isDark ? 'border-[#2a2a2a]' : 'border-slate-100'}`}>
                <button disabled={page <= 1} onClick={() => setPage(p => p-1)} className={`px-3 py-1 rounded border text-sm disabled:opacity-40 ${isDark ? 'border-[#2a2a2a] hover:bg-[#1a1a1a] text-slate-400' : 'border-slate-200 hover:bg-slate-50'}`}>‹</button>
                {pages.map((p, i) => p === '…'
                  ? <span key={`e${i}`} className={`px-2 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>…</span>
                  : <button key={p} onClick={() => setPage(p)} className={`px-3 py-1 rounded border text-sm transition-colors ${p === page ? 'bg-blue-600 text-white border-blue-600' : isDark ? 'border-[#2a2a2a] hover:bg-[#1a1a1a] text-slate-400' : 'border-slate-200 hover:bg-slate-50'}`}>{p}</button>
                )}
                <button disabled={page >= last_page} onClick={() => setPage(p => p+1)} className={`px-3 py-1 rounded border text-sm disabled:opacity-40 ${isDark ? 'border-[#2a2a2a] hover:bg-[#1a1a1a] text-slate-400' : 'border-slate-200 hover:bg-slate-50'}`}>›</button>
              </div>
            );
          })()}
        </TableWrap>
      )}
    </div>
  );
}

// ─── Stock Sheet (in hand / purchase / sold / balance) ───────────────────────
function StockSheet() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [from, setFrom]     = useState(todayStr());
  const [to, setTo]         = useState(todayStr());
  const [search, setSearch] = useState('');
  const { data, isLoading } = useGetReportStockSheetQuery({ from, to, search });
  const rows = data?.data || [];
  const showAdj = rows.some(r => Math.abs(r.adj) > 0.0005);

  const tot = rows.reduce((a, r) => ({
    sold: a.sold + r.sold, balance: a.balance + r.balance, value: a.value + r.value,
    stock: a.stock + r.balance * r.price,
  }), { sold: 0, balance: 0, value: 0, stock: 0 });

  function printPos() {
    if (!rows.length) return;
    const n  = v => Math.abs(v) < 0.0005 ? '-' : fmtQty(v);
    const m  = v => Number(v || 0).toLocaleString('en-LK', { minimumFractionDigits: 2 });
    const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const items = rows.map(r => `
      <div class="item">
        <div class="name">${esc(r.name)} <span class="p">@${m(r.price)}</span></div>
        <div class="cols">
          <span>In ${n(r.in_hand)}</span><span>Pu ${n(r.purchase)}</span>${showAdj ? `<span>Ad ${n(r.adj)}</span>` : ''}<span>Bal ${n(r.balance)}</span><span>Sold ${n(r.sold)}</span>
          <b>${r.value > 0 ? m(r.value) : '-'}</b>
        </div>
      </div>`).join('');
    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Stock Sheet</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html,body { font-family:'Courier New',Courier,monospace; font-size:11px; font-weight:900; width:72mm; max-width:72mm; color:#000; }
  body { padding:5mm 3mm; }
  .title { font-size:15px; text-align:center; text-transform:uppercase; letter-spacing:.06em; }
  .center { text-align:center; font-size:11px; margin-top:2px; }
  hr { border:none; border-top:1px dashed #000; margin:5px 0; }
  .item { padding:3px 0; border-bottom:1px dotted #000; }
  .name { font-size:11px; text-transform:uppercase; }
  .name .p { font-weight:700; font-size:10px; }
  .cols { display:flex; justify-content:space-between; gap:3px; font-size:10px; font-weight:700; margin-top:1px; }
  .cols b { font-weight:900; }
  .total { display:flex; justify-content:space-between; font-size:13px; padding:3px 0; }
  .sign { margin-top:14mm; font-size:9px; display:flex; justify-content:space-between; }
  @media print { html,body{overflow:visible!important;height:auto!important;} @page{margin:0;size:72mm auto;} body{padding:3mm;width:72mm!important;} }
</style></head><body>
  <div class="title">Stock Sheet</div>
  <div class="center">${from === to ? fmtDate(from) : `${fmtDate(from)} - ${fmtDate(to)}`}</div>
  <div class="center" style="font-size:10px;">Printed: ${new Date().toLocaleTimeString('en-LK')}</div>
  <hr>${items}<hr>
  <div class="total"><span>Total Sold</span><span>${fmtQty(tot.sold)}</span></div>
  <div class="total"><span>Total Balance</span><span>${fmtQty(tot.balance)}</span></div>
  <div class="total"><span>Total Value</span><span>${m(tot.value)}</span></div>
  <div class="sign"><span>Manager</span><span>Checked by</span></div>
</body></html>`;
    if (window.electronAPI?.printReceiptHtml) {
      window.electronAPI.printReceiptHtml(html, { paperSize: '72mm' });
    } else {
      const win = window.open('', '_blank', 'width=420,height=700,scrollbars=yes');
      if (win) { win.document.write(html); win.document.close(); win.onload = () => win.print(); }
    }
  }

  const cell = `px-3 py-1.5 text-right border ${isDark ? 'border-[#2a2a2a]' : 'border-slate-300'}`;
  const head = `px-3 py-2 text-center border text-xs font-bold uppercase ${isDark ? 'border-[#2a2a2a]' : 'border-slate-300'}`;
  const dash = n => Math.abs(n) < 0.0005 ? '-' : fmtQty(n);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 items-center print:hidden">
        <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search item…"
          className={`px-3 py-2 text-sm border rounded-lg outline-none focus:ring-2 focus:ring-blue-500 w-48 ${isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white placeholder-slate-600' : 'border-slate-200'}`} />
        <button onClick={() => window.print()}
          className="ml-auto px-4 py-2 text-sm font-semibold rounded-lg border border-blue-600 text-blue-600 hover:bg-blue-50">Print A4</button>
        <button onClick={printPos} disabled={!rows.length}
          className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40">Print POS</button>
      </div>

      <div className="hidden print:block text-center">
        <h2 className="text-lg font-bold">Stock Sheet</h2>
        <p className="text-sm">{from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`}</p>
      </div>

      {isLoading ? <Spin /> : (
        <TableWrap>
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr>
                <th className={`${head} text-left`}>Item</th>
                <th className={head}>Unit</th>
                <th className={head}>Price</th>
                <th className={head}>In Hand</th>
                <th className={head}>Purch</th>
                <th className={head}>Total</th>
                {showAdj && <th className={head}>Adj</th>}
                <th className={head}>Balance</th>
                <th className={head}>Sold</th>
                <th className={head}>Total Value</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} className={r.sold > 0 ? '' : 'opacity-70'}>
                  <td className={`${cell} text-left font-medium uppercase`}>{r.name}</td>
                  <td className={`${cell} text-center`}>{r.unit}</td>
                  <td className={cell}>{Number(r.price).toLocaleString('en-LK', { minimumFractionDigits: 2 })}</td>
                  <td className={cell}>{dash(r.in_hand)}</td>
                  <td className={cell}>{dash(r.purchase)}</td>
                  <td className={cell}>{dash(r.in_hand + r.purchase)}</td>
                  {showAdj && <td className={cell}>{dash(r.adj)}</td>}
                  <td className={`${cell} font-semibold`}>{dash(r.balance)}</td>
                  <td className={`${cell} font-semibold`}>{dash(r.sold)}</td>
                  <td className={`${cell} font-bold`}>{r.value > 0 ? r.value.toLocaleString('en-LK', { minimumFractionDigits: 2 }) : '-'}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={10} className={`px-4 py-10 text-center ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>No stock activity</td></tr>}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="font-bold">
                  <td className={`${cell} text-left`} colSpan={showAdj ? 7 : 6}>TOTAL</td>
                  <td className={cell}>{fmtQty(tot.balance)}</td>
                  <td className={cell}>{fmtQty(tot.sold)}</td>
                  <td className={cell}>{tot.value.toLocaleString('en-LK', { minimumFractionDigits: 2 })}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </TableWrap>
      )}
      {rows.length > 0 && (
        <p className={`text-sm ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
          Closing stock value (at selling price): <b>{fmt(tot.stock)}</b>
        </p>
      )}
      <div className="hidden print:flex justify-between pt-10 text-xs font-semibold uppercase">
        <span>Manager signature</span><span>Assi. manager</span><span>Checked by</span>
      </div>
    </div>
  );
}

// ─── Daily Sales Report ───────────────────────────────────────────────────────
const TAB_ICONS = {
  today:    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2z"/></svg>,
  dayend:   <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z"/></svg>,
  monthly:  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" strokeWidth={2}/><path strokeLinecap="round" strokeWidth={2} d="M16 2v4M8 2v4M3 10h18"/></svg>,
  revenue:  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z"/></svg>,
  profit:   <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"/></svg>,
  top:      <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 0 0 .95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 0 0-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 0 0-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 0 0-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 0 0 .951-.69l1.519-4.674z"/></svg>,
  lowstock: <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>,
  stock:    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>,
  credit:   <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 0 0 3-3V8a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3z"/></svg>,
  stocksheet:<svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"/></svg>,
  movements:<svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4M17 8v12m0 0l4-4m-4 4l-4-4"/></svg>,
  freeitems:<svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v13m0-13V6a4 4 0 00-4-4H5.45a4 4 0 00-3.969 3.545L1 10h5m6-2h3a4 4 0 014 4v1m-4-5V6a4 4 0 014-4h2.55a4 4 0 013.969 3.545L21 10h-5"/></svg>,
};

// ─── Main Page ─────────────────────────────────────────────────────────────────
export default function Reports() {
  const { t } = useLocale();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [tab, setTab] = useState('today');
  const navigate = useNavigate();

  const TABS = [
    { id: 'today',    label: t('rep.today') },
    { id: 'monthly',  label: t('rep.monthly') },
    { id: 'revenue',  label: t('rep.revenue') },
    { id: 'profit',   label: t('rep.profit') },
    { id: 'top',      label: t('rep.top_products') },
    { id: 'lowstock', label: t('rep.low_stock') },
    { id: 'stock',    label: t('rep.stock_summary') },
    { id: 'credit',    label: t('rep.credit') },
    { id: 'movements', label: 'Stock Movements' },
    { id: 'stocksheet', label: 'Stock Sheet' },
    { id: 'freeitems', label: 'නොමිලේ ගැනීම්', link: '/purchases/free-items-report' },
  ];

  return (
    <div className={`flex flex-col md:flex-row h-full ${isDark ? 'bg-[#141414]' : ''}`}>

      {/* Sidebar tabs — vertical on md+, horizontal scroll on mobile */}
      <div className={`print:hidden md:w-52 md:shrink-0 md:border-r border-b md:border-b-0 md:overflow-y-auto ${isDark ? 'border-[#2a2a2a] bg-[#141414]' : 'border-slate-200 bg-white'}`}>
        <div className={`px-4 py-3 md:py-4 border-b hidden md:block ${isDark ? 'border-[#2a2a2a]' : 'border-slate-100'}`}>
          <h1 className={`text-base font-bold ${isDark ? 'text-white' : 'text-slate-800'}`}>{t('nav.reports')}</h1>
        </div>
        {/* Mobile: horizontal scrolling tab strip */}
        <nav className="flex md:hidden overflow-x-auto gap-1 px-2 py-2 scrollbar-none">
          {TABS.map(tb => (
            <button key={tb.id} onClick={() => tb.link ? navigate(tb.link) : setTab(tb.id)}
              className={`shrink-0 flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap
                ${tab === tb.id
                  ? 'bg-blue-600 text-white'
                  : isDark ? 'text-slate-400 bg-[#1f1f1f] hover:bg-[#2a2a2a]' : 'text-slate-600 bg-slate-100 hover:bg-slate-200'}`}>
              {TAB_ICONS[tb.id]}
              {tb.label}
            </button>
          ))}
        </nav>
        {/* Desktop: vertical nav */}
        <nav className="hidden md:block p-2 space-y-0.5">
          {TABS.map(tb => (
            <button key={tb.id} onClick={() => tb.link ? navigate(tb.link) : setTab(tb.id)}
              className={`w-full text-left flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors
                ${tab === tb.id
                  ? 'bg-blue-600 text-white'
                  : isDark ? 'text-slate-400 hover:bg-[#1f1f1f] hover:text-slate-200' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-800'}`}>
              {TAB_ICONS[tb.id]}
              {tb.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Content */}
      <div className={`flex-1 overflow-y-auto p-3 sm:p-6 ${isDark ? 'bg-[#141414]' : ''}`}>
        {tab === 'today'    && <SalesToday />}
        {tab === 'dayend'   && <DayEnd />}
        {tab === 'monthly'  && <Monthly />}
        {tab === 'revenue'  && <Revenue />}
        {tab === 'profit'   && <Profit />}
        {tab === 'top'      && <TopProducts />}
        {tab === 'lowstock' && <LowStock />}
        {tab === 'stock'    && <StockSummary />}
        {tab === 'credit'    && <CreditCustomers />}
        {tab === 'movements' && <StockMovements />}
        {tab === 'stocksheet' && <StockSheet />}
      </div>
    </div>
  );
}
