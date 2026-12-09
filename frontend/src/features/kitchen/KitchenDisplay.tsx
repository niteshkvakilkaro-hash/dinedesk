import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ArrowLeft, Bell, BellOff, Bike, Check, ChefHat, Flame, Hourglass, ListChecks, Maximize, Minus, Plus, Printer, RotateCcw, ShoppingBag, Timer, UtensilsCrossed, WifiOff, type LucideIcon } from 'lucide-react';
import { kotSlip, printerPrefs, printSlip, slipDocument } from '@/lib/print';
import { PrinterButton } from '@/components/PrinterSettings';
import { api, ApiError } from '@/lib/api';
import { useLive, useLiveStatus, usePollInterval } from '@/lib/realtime';
import { useCan, useFeature, useSession } from '@/hooks/useSession';
import { toast } from '@/components/ui';
import { playChime, useAlertPrefs } from '@/features/orders/alerts';
import { allDay, clock, kitchenStats, LATE_AFTER, urgency, waitedSeconds, type Urgency } from './board';

interface Ticket {
  id: number;
  number: number;
  order_id: number;
  order_number: number | null;
  status: 'new' | 'preparing' | 'ready' | 'served' | 'cancelled';
  order_type: 'dine_in' | 'takeaway' | 'delivery';
  /** Kitchen station (Tandoor, Bar …); null = the main kitchen. */
  station: string | null;
  table_label: string | null;
  notes: string | null;
  created_at: string;
  started_at: string | null;
  ready_at: string | null;
  served_at: string | null;
  items: { id: number; name: string; variant_name: string | null; addons: string | null; food_type: 'veg' | 'non_veg' | 'egg'; quantity: number; notes: string | null; done: boolean }[];
}

const MAIN = '__main';
const NEXT: Record<string, 'preparing' | 'ready' | 'served' | null> = { new: 'preparing', preparing: 'ready', ready: 'served' };
const DOT = { veg: 'bg-[#2E9A55]', non_veg: 'bg-[#C0392B]', egg: 'bg-[#D69E2E]' };
const TYPE_ICON: Record<Ticket['order_type'], LucideIcon> = { dine_in: UtensilsCrossed, takeaway: ShoppingBag, delivery: Bike };
/** Card band and border for each urgency. */
const TONE: Record<Urgency, { band: string; border: string; bar: string }> = {
  ok: { band: 'bg-[#26211c]', border: 'border-[#3a342e]', bar: 'bg-[#22c55e]' },
  slow: { band: 'bg-[#713f12]', border: 'border-[#f59e0b]', bar: 'bg-[#f59e0b]' },
  late: { band: 'bg-[#7f1d1d]', border: 'border-[#ef4444] kds-late', bar: 'bg-[#ef4444]' },
  done: { band: 'bg-[#14532d]', border: 'border-[#22c55e]', bar: 'bg-[#22c55e]' },
};
const COLUMN_DOT: Record<string, string> = { new: 'bg-[#60a5fa]', preparing: 'bg-[#f59e0b]', ready: 'bg-[#22c55e]' };
const SIZES = [0.85, 1, 1.2, 1.4];

function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function useStored(key: string, initial: string): [string, (v: string) => void] {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) ?? initial;
    } catch {
      return initial;
    }
  });
  const set = (v: string) => {
    setValue(v);
    try {
      localStorage.setItem(key, v);
    } catch {
      /* private mode */
    }
  };
  return [value, set];
}

function TicketCard({ ticket, now, business }: { ticket: Ticket; now: number; business: string }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const print = () =>
    printSlip(
      slipDocument(
        kotSlip({ business, kot: ticket.number, order: ticket.order_number, type: ticket.order_type, table: ticket.table_label, at: new Date(ticket.created_at), notes: ticket.notes, items: ticket.items.map((i) => ({ quantity: i.quantity, name: i.name, detail: [i.variant_name, i.addons].filter(Boolean).join(' · '), notes: i.notes })) }, t, i18n.language ?? 'en'),
        printerPrefs().width,
        `K-${ticket.number}`,
      ),
    );
  const secs = waitedSeconds(ticket.created_at, now);
  const level = urgency(ticket, now);
  const tone = TONE[level];
  const fresh = ticket.status === 'new' && secs < 60;
  const done = ticket.items.filter((i) => i.done).length;
  const TypeIcon = TYPE_ICON[ticket.order_type];
  const move = useMutation<unknown, ApiError, string>({
    mutationFn: (status) => api.post(`/tenant/kitchen/tickets/${ticket.id}/status`, { status }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['kds'] }),
    onError: (e) => toast.error(e.message),
  });
  const tick = useMutation<unknown, ApiError, number>({
    mutationFn: (id) => api.post(`/tenant/kitchen/items/${id}/toggle`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['kds'] }),
  });
  const next = NEXT[ticket.status];

  return (
    <li className={`kds-in flex flex-col overflow-hidden rounded-2xl border-2 bg-[#1a1714] shadow-[0_10px_30px_-12px_rgba(0,0,0,.6)] ${tone.border}`}>
      <div className={`relative px-4 pb-3 pt-3 ${tone.band}`}>
        <div className="flex items-start justify-between gap-2">
          <p className="flex min-w-0 flex-1 items-center gap-2 text-2xl font-black leading-none tracking-tight">
            <TypeIcon className="h-5 w-5 shrink-0 opacity-80" aria-hidden="true" />
            <span className="truncate">{ticket.table_label ?? t(`order.type.${ticket.order_type}`)}</span>
          </p>
          <span className="flex shrink-0 items-center gap-1 rounded-lg bg-black/25 px-2 py-1 font-mono text-xl font-black tabular-nums" aria-label={t('kds.minutes', { count: Math.floor(secs / 60) })}>
            {level === 'late' ? <AlertTriangle className="h-4 w-4 text-[#fca5a5]" aria-hidden="true" /> : <Timer className="h-4 w-4 opacity-70" aria-hidden="true" />}
            {clock(secs)}
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          {fresh && <span className="kds-new shrink-0 rounded-full bg-[#60a5fa] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#0b1a2e]">{t('kds.new')}</span>}
          <p className="min-w-0 flex-1 truncate text-xs font-semibold opacity-75">
            K-{ticket.number}
            {ticket.order_number && ` · #${ticket.order_number}`}
            {ticket.table_label && ` · ${t(`order.type.${ticket.order_type}`)}`}
            {ticket.station && ` · ${ticket.station}`}
          </p>
          <button type="button" onClick={print} className="-my-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg opacity-80 hover:bg-white/10 hover:opacity-100" aria-label={t('print.printKot', { number: ticket.number })}>
            <Printer className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {level !== 'done' && (
          <span className="absolute inset-x-0 bottom-0 h-1 bg-black/30" aria-hidden="true">
            <span className={`block h-full transition-[width] duration-1000 ${tone.bar}`} style={{ width: `${Math.min(100, (secs / 60 / LATE_AFTER) * 100)}%` }} />
          </span>
        )}
      </div>

      <ul className="flex-1 divide-y divide-[#2f2a25] px-2 py-1">
        {ticket.items.map((i) => (
          <li key={i.id}>
            <button type="button" onClick={() => tick.mutate(i.id)} aria-pressed={i.done} className={`flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left transition-opacity hover:bg-white/[.03] ${i.done ? 'opacity-40' : ''}`}>
              <span className="grid h-8 min-w-8 place-items-center rounded-lg bg-[#2a2520] px-1.5 text-lg font-black tabular-nums">{i.quantity}</span>
              <span className="flex-1">
                <span className={`flex items-center gap-2 text-lg font-bold leading-tight ${i.done ? 'line-through' : ''}`}>
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-black/30 ${DOT[i.food_type]}`} aria-label={t(`site.foodType.${i.food_type}`)} />
                  {i.name}
                </span>
                {(i.variant_name || i.addons) && <span className="mt-0.5 block text-sm text-[#cfc6bb]">{[i.variant_name, i.addons].filter(Boolean).join(' · ')}</span>}
                {i.notes && <span className="mt-1 inline-block rounded-md bg-[#fde68a] px-2 py-0.5 text-sm font-bold text-[#422006]">{i.notes}</span>}
              </span>
              <span className={`mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${i.done ? 'border-[#22c55e] bg-[#22c55e] text-[#052e16]' : 'border-[#4a433c]'}`} aria-hidden="true">
                {i.done && <Check className="h-4 w-4" strokeWidth={3} />}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {ticket.notes && <p className="mx-3 mb-2 rounded-lg bg-[#fde68a] px-3 py-2 text-sm font-bold text-[#422006]">{ticket.notes}</p>}
      {ticket.items.length > 1 && (
        <p className="mx-4 mb-1 flex items-center gap-2 text-xs font-semibold text-[#a59c90]">
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#2a2520]">
            <span className="block h-full rounded-full bg-[#22c55e] transition-[width]" style={{ width: `${(done / ticket.items.length) * 100}%` }} />
          </span>
          {t('kds.itemsDone', { done, total: ticket.items.length })}
        </p>
      )}
      {next && (
        <button
          type="button"
          disabled={move.isPending}
          onClick={() => move.mutate(next)}
          className={`m-3 mt-2 min-h-14 rounded-xl text-lg font-black uppercase tracking-wider shadow-lg transition-transform active:scale-[.98] disabled:opacity-60 ${next === 'preparing' ? 'bg-[#f59e0b] text-[#1c1206]' : next === 'ready' ? 'bg-[#22c55e] text-[#052e16]' : 'bg-[#e7e2dc] text-[#1c1916]'}`}
        >
          {t(`kds.action.${next}`)}
        </button>
      )}
    </li>
  );
}

function Stat({ icon: Icon, label, value, tone = '' }: { icon: LucideIcon; label: string; value: string; tone?: string }) {
  return (
    <div className={`flex min-w-[8.5rem] items-center gap-3 rounded-2xl border border-[#2a2520] bg-[#171411] px-4 py-2.5 ${tone}`}>
      <Icon className="h-5 w-5 shrink-0 opacity-80" aria-hidden="true" />
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider opacity-70">{label}</p>
        <p className="font-mono text-xl font-black leading-tight tabular-nums">{value}</p>
      </div>
    </div>
  );
}

/** Full-screen kitchen screen. Works on a TV, tablet or phone; dark for a bright kitchen. */
export default function KitchenDisplay() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: session } = useSession();
  const can = useCan('kot.update');
  const hasKds = useFeature('kds');
  const connected = useLiveStatus((s) => s.connected);
  const sound = useAlertPrefs((s) => s.sound);
  const setSound = useAlertPrefs((s) => s.setSound);
  const interval = usePollInterval(8_000);
  const now = useNow(1000);
  const seen = useRef<Set<number> | null>(null);
  const [recall, setRecall] = useState(false);
  const [showAllDay, setShowAllDay] = useStored('dd_kds_allday', '1');
  const [size, setSize] = useStored('dd_kds_size', '1');
  const board = useQuery({
    queryKey: ['kds'],
    queryFn: async () => (await api.get<{ stations: string[]; tickets: Ticket[]; served: Ticket[] }>('/tenant/kitchen/tickets')).data,
    enabled: can && hasKds,
    refetchInterval: interval,
    refetchIntervalInBackground: true,
  });
  useLive(session?.tenant?.id, 'kitchen', can && hasKds, () => void qc.invalidateQueries({ queryKey: ['kds'] }));

  // Chime for tickets that weren't on the screen before.
  useEffect(() => {
    const ids = new Set((board.data?.tickets ?? []).map((k) => k.id));
    if (seen.current && [...ids].some((id) => !seen.current!.has(id)) && sound) playChime();
    if (board.data) seen.current = ids;
  }, [board.data, sound]);

  const recallMutation = useMutation<unknown, ApiError, number>({
    mutationFn: (id) => api.post(`/tenant/kitchen/tickets/${id}/status`, { status: 'ready' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['kds'] });
      setRecall(false);
    },
    onError: (e) => toast.error(e.message),
  });

  // This screen's station (saved on the device): '' = every ticket, MAIN = the main kitchen.
  const [station, setStation] = useStored('dd_kds_station', '');
  const stations = board.data?.stations ?? [];
  const mine = (k: Ticket) => station === '' || (station === MAIN ? !k.station : k.station === station);
  const tickets = (board.data?.tickets ?? []).filter(mine);
  const served = (board.data?.served ?? []).filter(mine);
  const stats = kitchenStats(tickets, served, now);
  const totals = allDay(tickets);
  const zoom = SIZES.includes(Number(size)) ? Number(size) : 1;
  const resize = (d: number) => setSize(String(SIZES[Math.min(SIZES.length - 1, Math.max(0, SIZES.indexOf(zoom) + d))]));
  const columns: { key: Ticket['status']; title: string }[] = [
    { key: 'new', title: t('kds.col.new') },
    { key: 'preparing', title: t('kds.col.preparing') },
    { key: 'ready', title: t('kds.col.ready') },
  ];
  const iconBtn = 'inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#2a2520] bg-[#171411] hover:bg-[#221e1a]';

  return (
    <div className="min-h-screen bg-[#0d0b09] bg-[radial-gradient(1200px_500px_at_50%_-200px,rgba(245,158,11,.08),transparent)] text-[#f5f1ec]">
      <header className="sticky top-0 z-10 border-b border-[#221e1a] bg-[#0d0b09]/90 px-4 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/dashboard" className={iconBtn} aria-label={t('kds.back')}>
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-[#f59e0b] to-[#ea580c] text-[#1c1206] shadow-lg shadow-orange-900/40" aria-hidden="true">
            <ChefHat className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-black leading-none">{t('kds.title')}</h1>
            <p className="mt-1 truncate text-sm text-[#a59c90]">{session?.tenant?.name}</p>
          </div>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${connected ? 'bg-[#14532d] text-[#bbf7d0]' : 'bg-[#3a342e] text-[#d6cfc6]'}`}>
            {connected ? <span className="kds-live h-2 w-2 rounded-full bg-[#4ade80]" aria-hidden="true" /> : <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />}
            {connected ? t('kds.live') : t('kds.polling')}
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="mr-1 font-mono text-2xl font-black tabular-nums">{new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(now)}</span>
            {stations.length > 0 && (
              <select className="min-h-11 rounded-xl border border-[#2a2520] bg-[#171411] px-3 text-sm font-semibold" value={station} onChange={(e) => setStation(e.target.value)} aria-label={t('kds.station')}>
                <option value="">{t('kds.allStations')}</option>
                <option value={MAIN}>{t('kds.mainKitchen')}</option>
                {stations.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            )}
            <button type="button" className={`hidden min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-semibold xl:inline-flex ${showAllDay === '1' ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fcd34d]' : 'border-[#2a2520] bg-[#171411] hover:bg-[#221e1a]'}`} onClick={() => setShowAllDay(showAllDay === '1' ? '0' : '1')} aria-pressed={showAllDay === '1'}>
              <ListChecks className="h-4 w-4" aria-hidden="true" /> {t('kds.allDay')}
            </button>
            <button type="button" className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-semibold ${recall ? 'border-[#60a5fa] bg-[#60a5fa]/15' : 'border-[#2a2520] bg-[#171411] hover:bg-[#221e1a]'}`} onClick={() => setRecall(!recall)} aria-expanded={recall}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> {t('kds.recall')}
            </button>
            <span className="hidden items-center rounded-xl border border-[#2a2520] bg-[#171411] md:inline-flex" role="group" aria-label={t('kds.textSize')}>
              <button type="button" className="grid h-11 w-10 place-items-center disabled:opacity-30" onClick={() => resize(-1)} disabled={zoom === SIZES[0]} aria-label={t('kds.smaller')}>
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="text-xs font-bold">A</span>
              <button type="button" className="grid h-11 w-10 place-items-center disabled:opacity-30" onClick={() => resize(1)} disabled={zoom === SIZES[SIZES.length - 1]} aria-label={t('kds.bigger')}>
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </span>
            <PrinterButton business={session?.tenant?.name ?? ''} showKot={false} showBill={false} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#2a2520] bg-[#171411] px-3 text-sm font-semibold hover:bg-[#221e1a]" />
            <button type="button" className={iconBtn} onClick={() => { setSound(!sound); if (!sound) playChime(); }} aria-pressed={sound} aria-label={sound ? t('orders.soundOn') : t('orders.soundOff')}>
              {sound ? <Bell className="h-5 w-5" aria-hidden="true" /> : <BellOff className="h-5 w-5" aria-hidden="true" />}
            </button>
            <button type="button" className="hidden h-11 w-11 items-center justify-center rounded-xl border border-[#2a2520] bg-[#171411] hover:bg-[#221e1a] sm:inline-flex" onClick={() => void document.documentElement.requestFullscreen?.()} aria-label={t('kds.fullscreen')}>
              <Maximize className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
        {can && hasKds && (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-0.5">
            <Stat icon={Flame} label={t('kds.stat.active')} value={String(stats.active)} />
            <Stat icon={AlertTriangle} label={t('kds.stat.late')} value={String(stats.late)} tone={stats.late ? 'border-[#ef4444]/60 bg-[#7f1d1d]/40 text-[#fecaca]' : ''} />
            <Stat icon={Timer} label={t('kds.stat.avgPrep')} value={stats.avgPrep === null ? '–' : t('kds.stat.min', { count: stats.avgPrep })} />
            <Stat icon={Hourglass} label={t('kds.stat.oldest')} value={stats.oldest === null ? '–' : clock(stats.oldest)} tone={stats.oldest !== null && stats.oldest >= LATE_AFTER * 60 ? 'text-[#fca5a5]' : ''} />
          </div>
        )}
      </header>

      {!can || !hasKds ? (
        <p className="p-8 text-center text-lg">{!hasKds ? t('kds.noPlan') : t('kds.noAccess')}</p>
      ) : (
        <>
          {recall && (
            <div className="border-b border-[#221e1a] bg-[#14110e] px-4 py-3">
              <p className="mb-2 text-sm text-[#a59c90]">{t('kds.recallHint')}</p>
              <div className="flex flex-wrap gap-2">
                {served.length === 0 && <span className="text-sm">{t('kds.nothingServed')}</span>}
                {served.map((k) => (
                  <button key={k.id} type="button" className="rounded-xl border border-[#2a2520] bg-[#1d1915] px-3 py-2 text-sm font-semibold hover:bg-[#2a2520]" onClick={() => recallMutation.mutate(k.id)}>
                    K-{k.number} · {k.table_label ?? t(`order.type.${k.order_type}`)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-start gap-4 p-4" style={{ zoom }}>
            <main className="grid min-w-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-3">
              {columns.map((c) => {
                const list = tickets.filter((k) => k.status === c.key);
                return (
                  <section key={c.key} aria-labelledby={`col-${c.key}`} className="min-w-0 rounded-3xl border border-[#1e1a16] bg-[#110f0c]/70 p-3">
                    <h2 id={`col-${c.key}`} className="mb-3 flex items-center gap-2 px-1 text-sm font-black uppercase tracking-[.18em] text-[#cfc6bb]">
                      <span className={`h-2.5 w-2.5 rounded-full ${COLUMN_DOT[c.key]}`} aria-hidden="true" />
                      {c.title}
                      <span className="ml-auto rounded-full bg-[#2a2520] px-2.5 py-0.5 text-[#f5f1ec] tabular-nums">{list.length}</span>
                    </h2>
                    {list.length === 0 && (
                      <p className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-[#2f2a25] p-8 text-center text-sm text-[#7d7468]">
                        <ChefHat className="h-6 w-6 opacity-50" aria-hidden="true" />
                        {t('kds.empty')}
                      </p>
                    )}
                    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 min-[1900px]:grid-cols-2">
                      {list.map((k) => (
                        <TicketCard key={k.id} ticket={k} now={now} business={session?.tenant?.name ?? ''} />
                      ))}
                    </ul>
                  </section>
                );
              })}
            </main>
            {showAllDay === '1' && (
              <aside aria-labelledby="kds-allday" className="sticky top-40 hidden w-64 shrink-0 rounded-3xl border border-[#2a2520] bg-[#14110e] p-4 xl:block">
                <h2 id="kds-allday" className="flex items-center gap-2 text-sm font-black uppercase tracking-[.18em] text-[#fcd34d]">
                  <ListChecks className="h-4 w-4" aria-hidden="true" /> {t('kds.allDay')}
                </h2>
                <p className="mt-1 text-xs text-[#8c8377]">{t('kds.allDayHint')}</p>
                {totals.length === 0 ? (
                  <p className="mt-6 text-center text-sm text-[#7d7468]">{t('kds.empty')}</p>
                ) : (
                  <ul className="mt-3 space-y-1">
                    {totals.map((l) => (
                      <li key={l.key} className="flex items-center gap-2.5 rounded-xl px-2 py-2 hover:bg-white/[.03]">
                        <span className="grid h-8 min-w-8 place-items-center rounded-lg bg-[#f59e0b] px-1.5 font-black tabular-nums text-[#1c1206]">{l.quantity}</span>
                        <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[l.food_type]}`} aria-label={t(`site.foodType.${l.food_type}`)} />
                        <span className="min-w-0 flex-1 text-sm font-semibold leading-tight">
                          {l.name}
                          {l.variant && <span className="block text-xs font-normal text-[#a59c90]">{l.variant}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </aside>
            )}
          </div>
        </>
      )}
    </div>
  );
}
