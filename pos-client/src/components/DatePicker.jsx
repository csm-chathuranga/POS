import { useState, useEffect, useRef } from 'react';

const DAYS   = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

export default function DatePicker({ value, onChange, isDark, placeholder = 'Pick a date' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const today  = new Date();
  const parsed = value ? new Date(value + 'T00:00:00') : null;
  const [view, setView] = useState(() => {
    const d = parsed || today;
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  useEffect(() => {
    if (open && parsed) setView({ year: parsed.getFullYear(), month: parsed.getMonth() });
  }, [open]);

  useEffect(() => {
    const handler = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  function prevMonth() {
    setView(v => v.month === 0 ? { year: v.year - 1, month: 11 } : { year: v.year, month: v.month - 1 });
  }
  function nextMonth() {
    setView(v => v.month === 11 ? { year: v.year + 1, month: 0 } : { year: v.year, month: v.month + 1 });
  }

  const firstDow    = new Date(view.year, view.month, 1).getDay();
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  function select(day) {
    if (!day) return;
    const y = view.year, m = String(view.month + 1).padStart(2, '0'), d = String(day).padStart(2, '0');
    onChange(`${y}-${m}-${d}`);
    setOpen(false);
  }

  function isSelected(day) {
    if (!day || !parsed) return false;
    return parsed.getFullYear() === view.year && parsed.getMonth() === view.month && parsed.getDate() === day;
  }
  function isToday(day) {
    return day && today.getFullYear() === view.year && today.getMonth() === view.month && today.getDate() === day;
  }

  const displayVal = parsed
    ? parsed.toLocaleDateString('en-LK', { day: '2-digit', month: 'short', year: 'numeric' })
    : placeholder;

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(o => !o)}
        className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 min-w-[150px] ${
          isDark ? 'bg-[#1f1f1f] border-[#2a2a2a] text-white' : 'border-slate-200 text-slate-700 bg-white'
        }`}>
        <svg className="w-4 h-4 shrink-0 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <rect x="3" y="4" width="18" height="18" rx="2" strokeWidth={2}/>
          <path strokeLinecap="round" strokeWidth={2} d="M16 2v4M8 2v4M3 10h18"/>
        </svg>
        <span className={parsed ? '' : isDark ? 'text-slate-500' : 'text-slate-400'}>{displayVal}</span>
        {parsed && (
          <span onClick={e => { e.stopPropagation(); onChange(''); }}
            className="ml-auto text-slate-400 hover:text-red-400 leading-none text-base">&times;</span>
        )}
      </button>

      {open && (
        <div className={`absolute z-50 mt-1 rounded-xl border shadow-2xl p-3 w-64 ${isDark ? 'bg-[#141414] border-[#2a2a2a]' : 'bg-white border-slate-200'}`}>
          {/* Month nav */}
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={prevMonth}
              className={`w-7 h-7 flex items-center justify-center rounded-lg text-lg ${isDark ? 'hover:bg-[#1f1f1f] text-slate-400' : 'hover:bg-slate-100 text-slate-500'}`}>‹</button>
            <span className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-800'}`}>{MONTHS[view.month]} {view.year}</span>
            <button type="button" onClick={nextMonth}
              className={`w-7 h-7 flex items-center justify-center rounded-lg text-lg ${isDark ? 'hover:bg-[#1f1f1f] text-slate-400' : 'hover:bg-slate-100 text-slate-500'}`}>›</button>
          </div>
          {/* Day headers */}
          <div className="grid grid-cols-7 mb-1">
            {DAYS.map(d => (
              <div key={d} className={`text-center text-[10px] font-semibold py-0.5 ${isDark ? 'text-slate-600' : 'text-slate-400'}`}>{d}</div>
            ))}
          </div>
          {/* Day cells */}
          <div className="grid grid-cols-7 gap-y-0.5">
            {cells.map((day, i) => (
              <button key={i} type="button" onClick={() => select(day)} disabled={!day}
                className={`h-8 w-full rounded-lg text-xs font-semibold transition-colors ${
                  !day ? '' :
                  isSelected(day) ? 'bg-blue-600 text-white' :
                  isToday(day)
                    ? isDark ? 'bg-blue-900/40 text-blue-400' : 'bg-blue-50 text-blue-600 font-bold'
                    : isDark ? 'text-slate-300 hover:bg-[#1f1f1f]' : 'text-slate-700 hover:bg-slate-100'
                }`}>
                {day || ''}
              </button>
            ))}
          </div>
          {/* Today shortcut */}
          <button type="button"
            onClick={() => { const t = new Date(); setView({ year: t.getFullYear(), month: t.getMonth() }); select(t.getDate()); }}
            className={`mt-2 w-full text-xs font-semibold py-1.5 rounded-lg transition-colors ${isDark ? 'text-blue-400 hover:bg-[#1f1f1f]' : 'text-blue-600 hover:bg-blue-50'}`}>
            Today
          </button>
        </div>
      )}
    </div>
  );
}
