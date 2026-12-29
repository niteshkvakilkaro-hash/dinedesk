import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, BookmarkPlus, ChevronLeft, ChevronRight, Columns3, Download, FileSpreadsheet, Lock, LockOpen, ReceiptText, Search, Undo2, X } from 'lucide-react';
import { api, ApiError, downloadFile } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { useTabParam } from '@/lib/urlParams';
import { useSession } from '@/hooks/useSession';
import { accessFrom } from '@/features/dashboard/navigation';
import { Alert, Badge, Dialog, EmptyState, ErrorState, Field, SkeletonRows, Spinner, toast, Toggle } from '@/components/ui';
import { StickyActions } from '@/components/StickyActions';
import { BillDialog, type BillTarget } from '@/features/pos/BillDialog';
import { shiftDate, todayIn } from '@/features/reservations/api';
import { fyOf, fyPresets } from '@/lib/fy';
import { intlLocale } from '@/i18n/locale';

type Status = '' | 'paid' | 'unpaid' | 'void' | 'refunded';
interface Filters { period: string; from: string; to: string; q: string; status: Status; mode: string }
interface Row {
  id: number; number: string; kind: 'tax_invoice' | 'bill'; status: 'paid' | 'unpaid' | 'void'; business_date: string; issued_at: string;
  buyer: { name: string | null; phone: string | null; gstin: string | null } | null; table: string | null;
  taxable_value: string; tax: string; discount: string; total: string; paid: string; credited: string; modes: string[];
}
interface Register {
  rows: Row[];
  meta: { page: number; per_page: number; total: number; last_page: number };
  summary: { count: number; void: number; unpaid: number; total: string; paid: string; credited: string; tax: string; by_mode: { mode: string; count: number; amount: string }[] };
}

const MODES = ['cash', 'upi', 'card', 'online', 'gift_card', 'app', 'other'];
const OPTIONAL = ['customer', 'table', 'modes', 'taxable', 'tax'] as const;
type Col = (typeof OPTIONAL)[number];
const VIEWS_KEY = 'dd_bill_views';
const COLS_KEY = 'dd_bill_cols';

function readJson<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** A period name → dates (business-local today). */
function periodRange(period: string, today: string): { from: string; to: string } | null {
  const fy = Object.fromEntries(fyPresets(today).map((p) => [p.key, p]));
  switch (period) {
    case 'today': return { from: today, to: today };
    case 'yesterday': return { from: shiftDate(today, -1), to: shiftDate(today, -1) };
    case 'week': return { from: shiftDate(today, -6), to: today };
    case 'month': return { from: `${today.slice(0, 8)}01`, to: today };
    case 'thisFy': return { from: fy.thisFy.from, to: fy.thisFy.to };
    case 'lastFy': return { from: fy.lastFy.from, to: fy.lastFy.to };
    default: return null;
  }
}

export default function BillsPage() {
  const { t } = useTranslation();
  const session = useSession().data;
  const access = useMemo(() => accessFrom(session), [session]);
  const tabs = ['register', 'notes', ...(access.reports ? (['years'] as const) : []), ...(access.billing ? (['settings'] as const) : [])] as const;
  const [tab, setTab] = useTabParam(['register', 'notes', 'years', 'settings'] as const, 'register');
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight">
            <ReceiptText className="h-7 w-7" aria-hidden="true" /> {t('bills.title')}
          </h1>
          <p className="text-muted">{t('bills.subtitle')}</p>
        </div>
        <div className="flex gap-1 overflow-x-auto rounded-full bg-ink/5 p-1" role="tablist">
          {tabs.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${tab === k ? 'bg-surface shadow' : 'text-muted'}`}>
              {t(`bills.tab.${k}`)}
            </button>
          ))}
        </div>
      </div>
      {tab === 'register' && <RegisterTab canExport={access.reports} />}
      {tab === 'notes' && <NotesTab />}
      {tab === 'years' && access.reports && <YearsTab canLock={access.billing} />}
      {tab === 'settings' && access.billing && <SettingsTab />}
    </div>
  );
}

function RegisterTab({ canExport }: { canExport: boolean }) {
  const { t, i18n } = useTranslation();
  const tz = 'Asia/Kolkata';
  const today = todayIn(tz);
  const [f, setF] = useState<Filters>({ period: 'today', from: today, to: today, q: '', status: '', mode: '' });
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ by: 'number' | 'date' | 'total'; dir: 'asc' | 'desc' }>({ by: 'number', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [cols, setCols] = useState<Col[]>(() => readJson<Col[]>(COLS_KEY, [...OPTIONAL]));
  const [views, setViews] = useState<{ name: string; f: Filters }[]>(() => readJson(VIEWS_KEY, []));
  const [colsOpen, setColsOpen] = useState(false);
  const [open, setOpen] = useState<BillTarget | null>(null);

  // Search waits until typing stops.
  useEffect(() => {
    const id = setTimeout(() => setF((x) => (x.q === q ? x : { ...x, q })), 300);
    return () => clearTimeout(id);
  }, [q]);
  useEffect(() => setPage(1), [f, sort]);
  useEffect(() => localStorage.setItem(COLS_KEY, JSON.stringify(cols)), [cols]);
  useEffect(() => localStorage.setItem(VIEWS_KEY, JSON.stringify(views)), [views]);

  const setPeriod = (period: string) => {
    const r = periodRange(period, today);
    setF((x) => ({ ...x, period, ...(r ?? {}) }));
  };
  const params = { from: f.from, to: f.to, q: f.q || undefined, status: f.status || undefined, mode: f.mode || undefined, sort: sort.by, dir: sort.dir, page, per_page: 25 };
  const reg = useQuery({ queryKey: ['bills', 'register', params], queryFn: async () => (await api.get<Register>('/tenant/bills/register', params)).data, placeholderData: keepPreviousData });
  const r = reg.data;
  const filtered = f.q || f.status || f.mode;
  const show = (c: Col) => cols.includes(c);
  const time = (iso: string) => new Intl.DateTimeFormat(intlLocale(i18n.language), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: tz }).format(new Date(iso));
  const head = (by: 'number' | 'date' | 'total', label: string, right = false) => (
    <th scope="col" className={`px-3 py-2 font-semibold ${right ? 'text-right' : 'text-left'}`} aria-sort={sort.by === by ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={`inline-flex items-center gap-1 ${right ? 'flex-row-reverse' : ''}`} onClick={() => setSort((s) => ({ by, dir: s.by === by && s.dir === 'desc' ? 'asc' : 'desc' }))}>
        {label}
        {sort.by === by && (sort.dir === 'asc' ? <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />)}
      </button>
    </th>
  );
  const exportXlsx = () => void downloadFile('/tenant/bills/export', `bills-${f.from}-to-${f.to}.xlsx`, { from: f.from, to: f.to }).catch((e: Error) => toast.error(e.message));
  const saveView = () => {
    const name = window.prompt(t('bills.views.name'))?.trim();
    if (name) setViews([...views.filter((v) => v.name !== name), { name, f: { ...f, q } }].slice(-8));
  };

  return (
    <div className="space-y-4">
      <div className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          {['today', 'yesterday', 'week', 'month', 'thisFy', 'lastFy'].map((p) => (
            <button key={p} type="button" aria-pressed={f.period === p} onClick={() => setPeriod(p)} className="rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white">
              {p === 'thisFy' || p === 'lastFy' ? t(`fy.${p}`, { fy: fyPresets(today).find((x) => x.key === p)?.fy }) : t(`bills.period.${p}`)}
            </button>
          ))}
          <input type="date" className="field-input !w-auto !py-1.5" aria-label={t('reports.from')} max={f.to} value={f.from} onChange={(e) => e.target.value && setF({ ...f, period: 'custom', from: e.target.value })} />
          <input type="date" className="field-input !w-auto !py-1.5" aria-label={t('reports.to')} min={f.from} max={today} value={f.to} onChange={(e) => e.target.value && setF({ ...f, period: 'custom', to: e.target.value })} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input type="search" className="field-input !py-2 !pl-9" placeholder={t('bills.search')} aria-label={t('bills.search')} value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <select className="field-input !w-auto !py-2" aria-label={t('bills.status')} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Status })}>
            <option value="">{t('bills.anyStatus')}</option>
            {(['paid', 'unpaid', 'void', 'refunded'] as const).map((s) => <option key={s} value={s}>{t(`bills.statusName.${s}`)}</option>)}
          </select>
          <select className="field-input !w-auto !py-2" aria-label={t('bills.mode')} value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>
            <option value="">{t('bills.anyMode')}</option>
            {MODES.map((m) => <option key={m} value={m}>{t(`pos.mode.${m}`)}</option>)}
          </select>
          <div className="relative">
            <button type="button" className="btn-ghost !min-h-10 text-sm" aria-expanded={colsOpen} onClick={() => setColsOpen(!colsOpen)}>
              <Columns3 className="h-4 w-4" aria-hidden="true" /> {t('bills.columns')}
            </button>
            {colsOpen && (
              <div className="absolute right-0 z-20 mt-1 w-52 space-y-1 rounded-xl border border-line bg-surface p-2 shadow-lg">
                {OPTIONAL.map((c) => (
                  <label key={c} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-ink/5">
                    <input type="checkbox" checked={show(c)} onChange={(e) => setCols(e.target.checked ? [...cols, c] : cols.filter((x) => x !== c))} />
                    {t(`bills.col.${c}`)}
                  </label>
                ))}
              </div>
            )}
          </div>
          <button type="button" className="btn-ghost !min-h-10 text-sm" onClick={saveView}>
            <BookmarkPlus className="h-4 w-4" aria-hidden="true" /> {t('bills.views.save')}
          </button>
          {canExport && (
            <button type="button" className="btn-outline !min-h-10 text-sm" onClick={exportXlsx}>
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" /> {t('bills.excel')}
            </button>
          )}
        </div>
        {views.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-sm">
            <span className="text-xs font-semibold text-muted">{t('bills.views.title')}</span>
            {views.map((v) => (
              <span key={v.name} className="inline-flex items-center rounded-full border border-line">
                <button type="button" className="py-1 pl-3 pr-1 font-semibold" onClick={() => { const range = periodRange(v.f.period, today); setF({ ...v.f, ...(range ?? {}) }); setQ(v.f.q); }}>{v.name}</button>
                <button type="button" className="px-1.5 py-1 text-muted" aria-label={t('bills.views.remove', { name: v.name })} onClick={() => setViews(views.filter((x) => x.name !== v.name))}>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {r && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            [t('bills.sum.bills'), String(r.summary.count), t('bills.sum.billsHint', { unpaid: r.summary.unpaid, void: r.summary.void })],
            [t('bills.sum.total'), formatMoney(r.summary.total), t('bills.sum.paid', { amount: formatMoney(r.summary.paid) })],
            [t('bills.sum.tax'), formatMoney(r.summary.tax), 'CGST + SGST'],
            [t('bills.sum.refunds'), formatMoney(r.summary.credited), t('bills.sum.net', { amount: formatMoney(Number(r.summary.total) - Number(r.summary.credited)) })],
          ].map(([label, value, hint]) => (
            <div key={label} className="card p-4">
              <p className="text-xs font-semibold text-muted">{label}</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p>
              <p className="mt-0.5 text-xs text-muted">{hint}</p>
            </div>
          ))}
        </div>
      )}
      {r && r.summary.by_mode.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-sm" aria-label={t('bills.byMode')}>
          {r.summary.by_mode.map((m) => (
            <li key={m.mode}>
              <button type="button" aria-pressed={f.mode === m.mode} onClick={() => setF({ ...f, mode: f.mode === m.mode ? '' : m.mode })} className="rounded-full bg-ink/5 px-3 py-1.5 font-semibold aria-pressed:bg-brand aria-pressed:text-white">
                {t(`pos.mode.${m.mode}`)} · {formatMoney(m.amount)} <span className="font-normal opacity-75">({m.count})</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {reg.isLoading && <SkeletonRows rows={8} />}
      {reg.isError && <ErrorState message={(reg.error as Error).message} onRetry={() => void reg.refetch()} />}
      {r && r.rows.length === 0 && (
        <EmptyState title={filtered ? t('bills.emptyFiltered') : t('bills.empty')}>
          {filtered && (
            <button type="button" className="btn-outline mt-3" onClick={() => { setQ(''); setF({ ...f, q: '', status: '', mode: '' }); }}>
              {t('bills.clearFilters')}
            </button>
          )}
        </EmptyState>
      )}
      {r && r.rows.length > 0 && (
        <div className={`card overflow-x-auto transition-opacity ${reg.isFetching ? 'opacity-70' : ''}`}>
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-line bg-ink/[0.03] text-xs uppercase tracking-wide text-muted">
              <tr>
                {head('number', t('bills.col.number'))}
                {head('date', t('bills.col.date'))}
                {show('customer') && <th scope="col" className="px-3 py-2 text-left font-semibold">{t('bills.col.customer')}</th>}
                {show('table') && <th scope="col" className="px-3 py-2 text-left font-semibold">{t('bills.col.table')}</th>}
                {show('modes') && <th scope="col" className="px-3 py-2 text-left font-semibold">{t('bills.col.modes')}</th>}
                {show('taxable') && <th scope="col" className="px-3 py-2 text-right font-semibold">{t('bills.col.taxable')}</th>}
                {show('tax') && <th scope="col" className="px-3 py-2 text-right font-semibold">{t('bills.col.tax')}</th>}
                {head('total', t('bills.col.total'), true)}
                <th scope="col" className="px-3 py-2 text-left font-semibold">{t('bills.status')}</th>
              </tr>
            </thead>
            <tbody>
              {r.rows.map((b) => (
                <tr key={b.id} className="cursor-pointer border-b border-line last:border-0 hover:bg-brand-soft/40" onClick={() => setOpen({ title: b.number, invoiceId: b.id })}>
                  <td className="px-3 py-2.5">
                    <button type="button" className="font-semibold text-brand-strong underline-offset-2 hover:underline" onClick={(e) => { e.stopPropagation(); setOpen({ title: b.number, invoiceId: b.id }); }}>{b.number}</button>
                    {b.kind === 'tax_invoice' && <span className="ml-1.5 text-[11px] font-semibold text-muted">GST</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-muted">{time(b.issued_at)}</td>
                  {show('customer') && (
                    <td className="max-w-[200px] px-3 py-2.5">
                      <span className="block truncate">{b.buyer?.name || '—'}</span>
                      {(b.buyer?.phone || b.buyer?.gstin) && <span className="block truncate text-xs text-muted">{[b.buyer?.phone, b.buyer?.gstin].filter(Boolean).join(' · ')}</span>}
                    </td>
                  )}
                  {show('table') && <td className="px-3 py-2.5">{b.table ?? '—'}</td>}
                  {show('modes') && <td className="px-3 py-2.5 text-muted">{b.modes.map((m) => t(`pos.mode.${m}`)).join(', ') || '—'}</td>}
                  {show('taxable') && <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(b.taxable_value)}</td>}
                  {show('tax') && <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(b.tax)}</td>}
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                    {formatMoney(b.total)}
                    {Number(b.credited) > 0 && <span className="block text-xs font-semibold text-danger">− {formatMoney(b.credited)}</span>}
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge tone={b.status === 'paid' ? 'paid' : b.status === 'void' ? 'cancelled' : 'pending'}>{t(`pos.status.${b.status}`)}</Badge>
                    {Number(b.credited) > 0 && <Undo2 className="ml-1 inline h-3.5 w-3.5 text-danger" aria-label={t('bills.statusName.refunded')} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.meta.last_page > 1 && (
            <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm">
              <span className="text-muted">{t('bills.pageOf', { page: r.meta.page, pages: r.meta.last_page, total: r.meta.total })}</span>
              <div className="flex gap-1">
                <button type="button" className="btn-ghost !min-h-9 !px-2" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label={t('bills.prev')}>
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button type="button" className="btn-ghost !min-h-9 !px-2" disabled={page >= r.meta.last_page} onClick={() => setPage(page + 1)} aria-label={t('bills.next')}>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      <BillDialog target={open} onClose={() => setOpen(null)} />
    </div>
  );
}

interface Note { id: number; number: string; invoice: { id: number; number: string | null }; reason: string; mode: string; taxable_value: string; cgst: string; sgst: string; total: string; issued_at: string; business_date: string }

function NotesTab() {
  const { t, i18n } = useTranslation();
  const tz = 'Asia/Kolkata';
  const today = todayIn(tz);
  const [range, setRange] = useState({ from: `${today.slice(0, 8)}01`, to: today });
  const [open, setOpen] = useState<BillTarget | null>(null);
  const q = useQuery({ queryKey: ['credit-notes', range], queryFn: async () => (await api.get<Note[]>('/tenant/credit-notes', range)).data });
  const pdf = (n: Note) => void downloadFile(`/tenant/credit-notes/${n.id}/pdf`, `${n.number.replace(/\//g, '-')}.pdf`).catch((e: Error) => toast.error(e.message));
  const date = (d: string) => new Intl.DateTimeFormat(intlLocale(i18n.language), { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${d}T00:00:00`));
  const total = (q.data ?? []).reduce((n, x) => n + Number(x.total), 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" className="field-input !w-auto !py-1.5" aria-label={t('reports.from')} max={range.to} value={range.from} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} />
        <span className="text-muted">–</span>
        <input type="date" className="field-input !w-auto !py-1.5" aria-label={t('reports.to')} min={range.from} max={today} value={range.to} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} />
        {q.data && q.data.length > 0 && <span className="ml-auto text-sm font-semibold">{t('bills.notes.total', { count: q.data.length, amount: formatMoney(total) })}</span>}
      </div>
      <p className="text-sm text-muted">{t('bills.notes.lead')}</p>
      {q.isLoading && <SkeletonRows rows={4} />}
      {q.isError && <ErrorState message={(q.error as Error).message} onRetry={() => void q.refetch()} />}
      {q.data && q.data.length === 0 && <EmptyState title={t('bills.notes.empty')}>{t('bills.notes.emptyHint')}</EmptyState>}
      {q.data && q.data.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-line bg-ink/[0.03] text-xs uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-semibold">{t('bills.notes.number')}</th>
                <th scope="col" className="px-3 py-2 text-left font-semibold">{t('bills.col.date')}</th>
                <th scope="col" className="px-3 py-2 text-left font-semibold">{t('bills.notes.bill')}</th>
                <th scope="col" className="px-3 py-2 text-left font-semibold">{t('bills.notes.reason')}</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">{t('bills.col.tax')}</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">{t('bills.col.total')}</th>
                <th scope="col" className="px-3 py-2"><span className="sr-only">PDF</span></th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((n) => (
                <tr key={n.id} className="border-b border-line last:border-0">
                  <td className="px-3 py-2.5 font-semibold">{n.number}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-muted">{date(n.business_date)}</td>
                  <td className="px-3 py-2.5">
                    <button type="button" className="font-semibold text-brand-strong hover:underline" onClick={() => setOpen({ title: n.invoice.number ?? '', invoiceId: n.invoice.id })}>{n.invoice.number}</button>
                  </td>
                  <td className="max-w-[260px] truncate px-3 py-2.5">{t(`pos.mode.${n.mode}`)} · {n.reason}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(Number(n.cgst) + Number(n.sgst))}</td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums text-danger">− {formatMoney(n.total)}</td>
                  <td className="px-3 py-2.5 text-right">
                    <button type="button" className="btn-ghost !min-h-8 !px-2 text-xs" onClick={() => pdf(n)} aria-label={t('pos.refund.pdf', { number: n.number })}>
                      <Download className="h-3.5 w-3.5" aria-hidden="true" /> PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <BillDialog target={open} onClose={() => setOpen(null)} />
    </div>
  );
}

interface Year { year: string; label: string; from: string; to: string; over: boolean; locked: boolean; locked_at: string | null; locked_by: string | null; unpaid: number }
interface YearSummary {
  year: string;
  locked: boolean;
  months: { month: string; label: string; bills: number; taxable: string; cgst: string; sgst: string; total: string; refunds: string; net: string; expenses: string }[];
  totals: { bills: number; taxable: string; cgst: string; sgst: string; total: string; refunds: string; net: string; expenses: string };
  gst_by_rate: { rate: number; taxable: string; tax: string }[];
  first_bill: string | null; last_bill: string | null; cancelled: number; credit_notes: number;
}

function YearsTab({ canLock }: { canLock: boolean }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const tz = 'Asia/Kolkata';
  const years = useQuery({ queryKey: ['years'], queryFn: async () => (await api.get<Year[]>('/tenant/years')).data });
  const [fy, setFy] = useState(() => fyOf(todayIn(tz)));
  const [confirm, setConfirm] = useState<'lock' | 'unlock' | null>(null);
  const [reason, setReason] = useState('');
  const summary = useQuery({ queryKey: ['years', fy], queryFn: async () => (await api.get<YearSummary>(`/tenant/years/${fy}`)).data, placeholderData: keepPreviousData });
  const act = useMutation<unknown, ApiError, 'lock' | 'unlock'>({
    mutationFn: (what) => api.post(`/tenant/years/${fy}/${what}`, what === 'unlock' ? { reason } : {}),
    onSuccess: (_, what) => {
      toast.success(t(what === 'lock' ? 'bills.years.locked' : 'bills.years.unlocked', { fy }));
      setConfirm(null);
      setReason('');
      void qc.invalidateQueries({ queryKey: ['years'] });
    },
    onError: (e) => toast.error(e.message),
  });
  const y = years.data?.find((x) => x.year === fy);
  const s = summary.data;
  const money = (v: string) => formatMoney(v);
  const lockedOn = y?.locked_at ? new Intl.DateTimeFormat(intlLocale(i18n.language), { dateStyle: 'medium' }).format(new Date(y.locked_at)) : '';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(years.data ?? []).map((x) => (
          <button key={x.year} type="button" aria-pressed={fy === x.year} onClick={() => setFy(x.year)} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white">
            {x.locked && <Lock className="h-3.5 w-3.5" aria-hidden="true" />} {x.label}
          </button>
        ))}
        <button type="button" className="btn-outline ml-auto !min-h-10 text-sm" onClick={() => void downloadFile(`/tenant/years/${fy}/pdf`, `year-summary-FY-${fy}.pdf`).catch((e: Error) => toast.error(e.message))}>
          <Download className="h-4 w-4" aria-hidden="true" /> {t('bills.years.pdf')}
        </button>
      </div>
      {years.isLoading && <SkeletonRows rows={2} />}
      {y && (
        <div className={`card flex flex-wrap items-center gap-3 p-4 ${y.locked ? 'border-success/40' : ''}`}>
          {y.locked ? <Lock className="h-5 w-5 text-success" aria-hidden="true" /> : <LockOpen className="h-5 w-5 text-muted" aria-hidden="true" />}
          <div className="min-w-0 flex-1">
            <p className="font-bold">{y.locked ? t('bills.years.isLocked', { fy: y.year }) : y.over ? t('bills.years.canClose', { fy: y.year }) : t('bills.years.running', { fy: y.year })}</p>
            <p className="text-sm text-muted">
              {y.locked ? t('bills.years.lockedBy', { date: lockedOn, name: y.locked_by ?? '—' }) : y.unpaid > 0 ? t('bills.years.unpaid', { count: y.unpaid }) : t('bills.years.lockHint')}
            </p>
          </div>
          {canLock && !y.locked && y.over && (
            <button type="button" className="btn-primary !min-h-10 text-sm" disabled={y.unpaid > 0} onClick={() => setConfirm('lock')}>
              <Lock className="h-4 w-4" aria-hidden="true" /> {t('bills.years.close')}
            </button>
          )}
          {canLock && y.locked && (
            <button type="button" className="btn-ghost !min-h-10 text-sm" onClick={() => setConfirm('unlock')}>
              <LockOpen className="h-4 w-4" aria-hidden="true" /> {t('bills.years.reopen')}
            </button>
          )}
        </div>
      )}
      {summary.isLoading && <SkeletonRows rows={6} />}
      {s && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              [t('bills.years.net'), money(s.totals.net), t('bills.years.billsCount', { count: s.totals.bills })],
              [t('bills.sum.tax'), formatMoney(Number(s.totals.cgst) + Number(s.totals.sgst)), t('bills.years.afterRefunds')],
              [t('bills.sum.refunds'), money(s.totals.refunds), t('bills.years.notes', { count: s.credit_notes })],
              [t('bills.years.expenses'), money(s.totals.expenses), t('bills.years.cancelled', { count: s.cancelled })],
            ].map(([label, value, hint]) => (
              <div key={label} className="card p-4">
                <p className="text-xs font-semibold text-muted">{label}</p>
                <p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p>
                <p className="mt-0.5 text-xs text-muted">{hint}</p>
              </div>
            ))}
          </div>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-b border-line bg-ink/[0.03] text-xs uppercase tracking-wide text-muted">
                <tr>
                  {['month', 'bills', 'taxable', 'cgst', 'sgst', 'billed', 'refunds', 'net', 'expenses'].map((k, i) => (
                    <th key={k} scope="col" className={`px-3 py-2 font-semibold ${i ? 'text-right' : 'text-left'}`}>{t(`bills.years.col.${k}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.months.map((m) => (
                  <tr key={m.month} className="border-b border-line last:border-0">
                    <td className="px-3 py-2 font-semibold">{new Intl.DateTimeFormat(intlLocale(i18n.language), { month: 'short', year: 'numeric' }).format(new Date(`${m.month}-01T00:00:00`))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{m.bills}</td>
                    {(['taxable', 'cgst', 'sgst', 'total', 'refunds', 'net', 'expenses'] as const).map((k) => (
                      <td key={k} className={`px-3 py-2 text-right tabular-nums ${k === 'net' ? 'font-bold' : ''} ${k === 'refunds' && Number(m[k]) > 0 ? 'text-danger' : ''}`}>{Number(m[k]) ? money(m[k]) : '—'}</td>
                    ))}
                  </tr>
                ))}
                <tr className="bg-ink/[0.03] font-extrabold">
                  <td className="px-3 py-2">{t('bills.years.total')}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.totals.bills}</td>
                  {(['taxable', 'cgst', 'sgst', 'total', 'refunds', 'net', 'expenses'] as const).map((k) => (
                    <td key={k} className="px-3 py-2 text-right tabular-nums">{money(s.totals[k])}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          {s.gst_by_rate.length > 0 && (
            <ul className="flex flex-wrap gap-2 text-xs">
              {s.gst_by_rate.map((g) => (
                <li key={g.rate} className="rounded-full bg-ink/5 px-2.5 py-1">{t('bills.years.rate', { rate: g.rate, taxable: formatMoney(g.taxable), tax: formatMoney(g.tax) })}</li>
              ))}
            </ul>
          )}
        </>
      )}
      <Dialog open={confirm !== null} onClose={() => setConfirm(null)} title={confirm === 'unlock' ? t('bills.years.reopenTitle', { fy }) : t('bills.years.closeTitle', { fy })}>
        <div className="space-y-4">
          <p className="text-sm">{confirm === 'unlock' ? t('bills.years.reopenBody') : t('bills.years.closeBody', { fy })}</p>
          {confirm === 'unlock' && (
            <Field label={t('bills.years.reason')}>{(a) => <input {...a} className="field-input" minLength={5} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setConfirm(null)}>{t('common.cancel')}</button>
            <button type="button" className="btn-primary" disabled={act.isPending || (confirm === 'unlock' && reason.trim().length < 5)} onClick={() => confirm && act.mutate(confirm)}>
              {act.isPending ? <Spinner /> : confirm === 'unlock' ? t('bills.years.reopen') : t('bills.years.close')}
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

interface Settings { prefix: string; header_note: string | null; footer_note: string | null; terms: string | null; show_logo: boolean; attach_excel: boolean; next_number: string }

function SettingsTab() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['billing-settings'], queryFn: async () => (await api.get<Settings>('/tenant/billing/settings')).data });
  const [s, setS] = useState<Settings | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    if (q.data) setS(q.data);
  }, [q.data]);
  const save = useMutation<{ data: Settings }, ApiError>({
    mutationFn: () => api.put<Settings>('/tenant/billing/settings', { prefix: s?.prefix, header_note: s?.header_note || null, footer_note: s?.footer_note || null, terms: s?.terms || null, show_logo: s?.show_logo, attach_excel: s?.attach_excel }),
    onSuccess: (res) => {
      qc.setQueryData(['billing-settings'], res.data);
      setErrors({});
      toast.success(t('common.saved'));
    },
    onError: (e) => setErrors(e.errors ? Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0]])) : { prefix: e.message }),
  });
  if (q.isLoading || !s) return <SkeletonRows rows={5} />;
  if (q.isError) return <ErrorState message={(q.error as Error).message} onRetry={() => void q.refetch()} />;
  const dirty = JSON.stringify(s) !== JSON.stringify(q.data);
  const preview = `${(s.prefix || 'INV').toUpperCase()}/${q.data?.next_number.split('/').slice(1).join('/')}`;
  const up = (patch: Partial<Settings>) => setS({ ...s, ...patch });
  return (
    <form className="max-w-2xl space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <section className="card space-y-4 p-5">
        <h2 className="text-lg font-bold">{t('bills.settings.numbering')}</h2>
        <Field label={t('bills.settings.prefix')} hint={t('bills.settings.prefixHint')} error={errors.prefix}>
          {(a) => <input {...a} className="field-input !w-40 font-mono uppercase" maxLength={8} value={s.prefix} onChange={(e) => up({ prefix: e.target.value.replace(/[^A-Za-z0-9-]/g, '') })} />}
        </Field>
        <p className="text-sm">{t('bills.settings.next')} <span className="rounded-lg bg-brand-soft px-2 py-1 font-mono font-bold text-brand-strong">{preview}</span></p>
      </section>
      <section className="card space-y-4 p-5">
        <h2 className="text-lg font-bold">{t('bills.settings.looks')}</h2>
        <Toggle checked={s.show_logo} onChange={(v) => up({ show_logo: v })} label={t('bills.settings.logo')} hint={t('bills.settings.logoHint')} />
        <Field label={t('bills.settings.header')} optional hint={t('bills.settings.headerHint')} error={errors.header_note}>
          {(a) => <input {...a} className="field-input" maxLength={120} value={s.header_note ?? ''} onChange={(e) => up({ header_note: e.target.value })} />}
        </Field>
        <Field label={t('bills.settings.footer')} optional hint={t('bills.settings.footerHint')} error={errors.footer_note}>
          {(a) => <input {...a} className="field-input" maxLength={160} value={s.footer_note ?? ''} onChange={(e) => up({ footer_note: e.target.value })} />}
        </Field>
        <Field label={t('bills.settings.terms')} optional error={errors.terms}>
          {(a) => <textarea {...a} className="field-input min-h-24" maxLength={500} value={s.terms ?? ''} onChange={(e) => up({ terms: e.target.value })} />}
        </Field>
        <p className="text-xs text-muted">{t('bills.settings.fssai')}</p>
      </section>
      <section className="card space-y-4 p-5">
        <h2 className="text-lg font-bold">{t('bills.settings.email')}</h2>
        <Toggle checked={s.attach_excel} onChange={(v) => up({ attach_excel: v })} label={t('bills.settings.attach')} hint={t('bills.settings.attachHint')} />
      </section>
      {save.isError && !Object.keys(errors).length && <Alert>{save.error.message}</Alert>}
      <StickyActions show={dirty} busy={save.isPending} onCancel={() => { setS(q.data ?? null); setErrors({}); }} />
    </form>
  );
}
