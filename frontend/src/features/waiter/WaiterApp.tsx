import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { RequestIcon } from '@/features/tables/RequestIcon';
import { ArrowLeft, BellRing, CalendarClock, Check, ChefHat, Clock, Download, LayoutGrid, Minus, Plus, Send, Trash2, Users, Wifi, WifiOff } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatMoney as formatINR } from '@/lib/format';
import { useLive, useLiveStatus } from '@/lib/realtime';
import { useCan, useFeature, useSession } from '@/hooks/useSession';
import { Alert, Spinner, toast } from '@/components/ui';
import { FoodTypeMark } from '@/site/components/bits';
import { useLiveTables, type LiveTable, type TableBill } from '@/features/tables/api';
import { MenuPicker } from '@/features/pos/MenuPicker';
import { usePosMenu, type TicketLine } from '@/features/pos/api';
import { playChime, useAlertPrefs } from '@/features/orders/alerts';

/** Tile colours per table state: soft fill, a strong top stripe, and the dot in the filter chips. */
const STATE: Record<LiveTable['state'], { tile: string; stripe: string; dot: string }> = {
  free: { tile: 'bg-surface border-line', stripe: 'bg-[#2E9A55]', dot: 'bg-[#2E9A55]' },
  occupied: { tile: 'bg-[#fff4ea] border-[#f3c9a5] dark:bg-[#3a2516] dark:border-[#7c3f17]', stripe: 'bg-[#ea580c]', dot: 'bg-[#ea580c]' },
  bill_requested: { tile: 'bg-[#fef6dc] border-[#f1d47a] dark:bg-[#3a3012] dark:border-[#8a6a12]', stripe: 'bg-[#d97706]', dot: 'bg-[#d97706]' },
  cleaning: { tile: 'bg-[#f1efeb] border-dashed border-[#bdb5aa] dark:bg-[#26231f] dark:border-[#5a534a]', stripe: 'bg-[#8c8377]', dot: 'bg-[#8c8377]' },
  inactive: { tile: 'bg-[#f5f3ef] border-line text-muted', stripe: 'bg-[#d6d0c6]', dot: 'bg-[#d6d0c6]' },
};

type Filter = 'all' | 'free' | 'occupied' | 'bill_requested';

interface PassTicket {
  id: number;
  number: number;
  order_number: number | null;
  order_type: 'dine_in' | 'takeaway' | 'delivery';
  table_label: string | null;
  station: string | null;
  ready_at: string | null;
  created_at: string;
  items: { id: number; name: string; variant_name: string | null; food_type: 'veg' | 'non_veg' | 'egg'; quantity: number }[];
}

const minutesSince = (iso: string | null | undefined, now: number) => (iso ? Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000)) : 0);

function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Installs the app (manifest + service worker) only on this screen. */
function usePwa() {
  const [prompt, setPrompt] = useState<(Event & { prompt: () => Promise<void> }) | null>(null);
  useEffect(() => {
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'manifest';
      link.href = '/waiter/manifest.webmanifest';
      document.head.appendChild(link);
    }
    if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('/waiter/sw.js', { scope: '/waiter/' });
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as Event & { prompt: () => Promise<void> });
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);
  return prompt;
}

function TableScreen({ table, onBack }: { table: LiveTable; onBack: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const menu = usePosMenu();
  const now = useNow();
  const [adding, setAdding] = useState(!table.session);
  const [lines, setLines] = useState<TicketLine[]>([]);
  const [error, setError] = useState('');
  const bill = useQuery({
    queryKey: ['table-bill', table.session?.id],
    queryFn: async () => (await api.get<TableBill>(`/tenant/tables/sessions/${table.session!.id}`)).data,
    enabled: !!table.session,
    refetchInterval: 15_000,
  });
  const send = useMutation<{ data: { number: number } }, ApiError>({
    mutationFn: () =>
      api.post('/tenant/pos/orders', {
        type: 'dine_in',
        source: 'waiter',
        dining_table_id: table.id,
        items: lines.map((l) => ({ item_id: l.item_id, variant_id: l.variant_id, addon_ids: l.addon_ids, quantity: l.quantity, notes: l.notes || null })),
      }),
    onSuccess: (res) => {
      toast.success(t('waiter.sent', { number: res.data.number, table: table.label }));
      setLines([]);
      setAdding(false);
      setError('');
      void qc.invalidateQueries({ queryKey: ['tables-live'] });
      void qc.invalidateQueries({ queryKey: ['table-bill'] });
    },
    onError: (e) => setError(e.errors ? Object.values(e.errors)[0][0] : e.message),
  });
  const done = useMutation<unknown, ApiError, number>({
    mutationFn: (id) => api.post(`/tenant/tables/requests/${id}/done`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['tables-live'] }),
  });
  const add = (l: TicketLine) => {
    const f = lines.find((x) => x.key === l.key);
    setLines(f ? lines.map((x) => (x.key === l.key ? { ...x, quantity: x.quantity + l.quantity } : x)) : [...lines, l]);
  };
  const qty = (key: string, d: number) => setLines(lines.flatMap((l) => (l.key === key ? (l.quantity + d <= 0 ? [] : [{ ...l, quantity: l.quantity + d }]) : [l])));
  const count = lines.reduce((n, l) => n + l.quantity, 0);
  const tone = STATE[table.state];

  return (
    <div className="pb-40">
      <div className="sticky top-16 z-10 border-b border-line bg-paper/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} className="flex h-11 w-11 items-center justify-center rounded-full bg-surface shadow-sm ring-1 ring-line hover:bg-ink/5" aria-label={t('common.back')}>
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-2xl font-black leading-none tracking-tight">{table.label}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-muted">
              <span className={`h-2 w-2 rounded-full ${tone.dot}`} aria-hidden="true" />
              {t(`tablesAdmin.state.${table.state}`)} · {t('reservationsAdmin.seats', { count: table.seats })}
              {table.session && <> · {t('waiter.seatedFor', { count: minutesSince(table.session.opened_at, now) })}</>}
            </p>
          </div>
          {table.session && (
            <div className="text-right">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{t('waiter.running')}</p>
              <p className="text-xl font-black tabular-nums">{formatINR(table.session.total)}</p>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-4 p-4">
        {table.requests.map((r) => (
          <div key={r.id} className="flex items-center gap-3 rounded-2xl border border-[#f1d47a] bg-warn-soft p-3 font-semibold text-warn">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-surface/70"><RequestIcon type={r.type} className="h-5 w-5" /></span>
            <span className="flex-1">
              {t(`tablesAdmin.request.${r.type}`)}
              <span className="block text-xs font-medium opacity-80">{t('orders.minutesAgo', { count: minutesSince(r.created_at, now) })}</span>
            </span>
            <button type="button" className="rounded-xl bg-surface px-4 py-2.5 text-sm font-bold text-ink shadow-sm" onClick={() => done.mutate(r.id)}>
              {t('tablesAdmin.done')}
            </button>
          </div>
        ))}

        {table.booking && !table.session && (
          <p className="flex items-center gap-2 rounded-2xl bg-ink/5 px-4 py-3 text-sm font-semibold">
            <CalendarClock className="h-4 w-4 text-muted" aria-hidden="true" />
            {table.booking.name} · {t('reservationsAdmin.seats', { count: table.booking.party_size })} · {table.booking.time}
          </p>
        )}

        {adding ? (
          menu.data ? <MenuPicker menu={menu.data} onAdd={add} compact /> : <Spinner />
        ) : (
          <>
            {bill.data?.orders.map((o) => (
              <section key={o.id} className="card overflow-hidden p-0">
                <p className="flex items-center justify-between border-b border-line bg-ink/[.03] px-4 py-2.5 text-sm font-bold">
                  <span>#{o.number}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs ${o.status === 'ready' ? 'bg-success-soft text-success' : o.status === 'preparing' ? 'bg-warn-soft text-warn' : 'bg-ink/5 text-muted'}`}>{t(`order.status.${o.status}`)}</span>
                </p>
                <ul className="space-y-1 px-4 py-3 text-sm">
                  {o.items.map((i, n) => (
                    <li key={n} className="flex gap-2">
                      <FoodTypeMark type={i.food_type} className="mt-0.5" />
                      <span className="flex-1">
                        <b className="tabular-nums">{i.quantity}×</b> {i.name}
                        {i.variant_name && <span className="text-muted"> ({i.variant_name})</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {!table.session && <p className="py-6 text-center text-muted">{t('waiter.freeTable')}</p>}
            <button type="button" className="btn-primary w-full !min-h-14 text-base" onClick={() => setAdding(true)}>
              <Plus className="h-5 w-5" aria-hidden="true" /> {t('waiter.addItems')}
            </button>
          </>
        )}
      </div>

      {adding && (
        <div className="fixed inset-x-0 bottom-0 z-20 rounded-t-3xl border-t border-line bg-surface p-3 shadow-[0_-12px_40px_-12px_rgba(0,0,0,.25)]" style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom))' }}>
          {lines.length > 0 && (
            <ul className="mb-2 max-h-40 divide-y divide-line overflow-y-auto">
              {lines.map((l) => (
                <li key={l.key} className="flex items-center gap-2 py-1.5 text-sm">
                  <span className="flex-1 truncate">
                    {l.name}
                    {l.detail && <span className="text-muted"> · {l.detail}</span>}
                  </span>
                  <button type="button" className="flex h-9 w-9 items-center justify-center rounded-full border border-line" onClick={() => qty(l.key, -1)} aria-label={t('order.decrease', { name: l.name })}>
                    {l.quantity === 1 ? <Trash2 className="h-4 w-4" aria-hidden="true" /> : <Minus className="h-4 w-4" aria-hidden="true" />}
                  </button>
                  <span className="w-5 text-center font-bold tabular-nums">{l.quantity}</span>
                  <button type="button" className="flex h-9 w-9 items-center justify-center rounded-full border border-line" onClick={() => qty(l.key, 1)} aria-label={t('order.increase', { name: l.name })}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {error && <Alert>{error}</Alert>}
          <div className="flex gap-2">
            <button type="button" className="btn-outline" onClick={() => { setAdding(false); setLines([]); }}>
              {t('common.cancel')}
            </button>
            <button type="button" className="btn-primary flex-1" disabled={!lines.length || send.isPending} onClick={() => send.mutate()}>
              {send.isPending ? <Spinner /> : <><Send className="h-4 w-4" aria-hidden="true" /> {t('waiter.send', { count })}</>}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function TableTile({ table, now, onOpen }: { table: LiveTable; now: number; onOpen: () => void }) {
  const { t } = useTranslation();
  const tone = STATE[table.state];
  const calls = table.requests.length;
  return (
    <button type="button" onClick={onOpen} className={`relative flex aspect-square w-full flex-col overflow-hidden rounded-2xl border p-2.5 text-left shadow-sm transition-transform active:scale-[.97] ${tone.tile}`}>
      <span className={`absolute inset-x-0 top-0 h-1.5 ${tone.stripe}`} aria-hidden="true" />
      <span className="mt-1 flex items-center justify-between gap-1">
        <span className="truncate text-2xl font-black leading-none tracking-tight">{table.label}</span>
        <span className="flex items-center gap-0.5 text-[11px] font-semibold text-muted">
          <Users className="h-3 w-3" aria-hidden="true" />
          {table.seats}
        </span>
      </span>
      <span className="mt-auto">
        {table.session ? (
          <>
            <span className="block text-base font-black tabular-nums leading-tight">{formatINR(table.session.total)}</span>
            <span className="flex items-center gap-1 text-[11px] font-semibold text-muted">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {t('waiter.seatedFor', { count: minutesSince(table.session.opened_at, now) })}
            </span>
          </>
        ) : table.booking ? (
          <span className="flex items-center gap-1 text-[11px] font-bold text-[#7c3aed]">
            <CalendarClock className="h-3 w-3" aria-hidden="true" />
            {table.booking.time}
          </span>
        ) : (
          <span className="text-[11px] font-bold text-muted">{t(`tablesAdmin.state.${table.state}`)}</span>
        )}
      </span>
      {calls > 0 && (
        <span className="absolute right-1.5 top-3 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#dc2626] px-1 text-xs font-black text-white">
          <span className="waiter-ping absolute inset-0 rounded-full bg-[#dc2626]" aria-hidden="true" />
          <span className="relative">{calls}</span>
        </span>
      )}
    </button>
  );
}

/** Phone app for waiters (installable): tables, add items and send them to the kitchen, food ready at the pass, guest calls. */
export default function WaiterApp() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: session } = useSession();
  const canTables = useCan('tables.manage');
  const canOrder = useCan('orders.create');
  const hasTables = useFeature('qr_ordering');
  const hasKds = useFeature('kds');
  const allowed = canTables && canOrder && hasTables;
  const connected = useLiveStatus((s) => s.connected);
  const sound = useAlertPrefs((s) => s.sound);
  const install = usePwa();
  const live = useLiveTables(allowed);
  const now = useNow();
  const [openId, setOpenId] = useState<number | null>(null);
  const [tab, setTab] = useState<'tables' | 'ready' | 'calls'>('tables');
  const [filter, setFilter] = useState<Filter>('all');
  useLive(session?.tenant?.id, 'tables', allowed, () => void qc.invalidateQueries({ queryKey: ['tables-live'] }));

  const usePass = allowed && hasKds;
  const pass = useQuery({
    queryKey: ['kitchen-pass'],
    queryFn: async () => (await api.get<PassTicket[]>('/tenant/kitchen/pass')).data,
    enabled: usePass,
    refetchInterval: 15_000,
  });
  useLive(session?.tenant?.id, 'kitchen', usePass, () => void qc.invalidateQueries({ queryKey: ['kitchen-pass'] }));
  const serve = useMutation<unknown, ApiError, PassTicket>({
    mutationFn: (k) => api.post(`/tenant/kitchen/pass/${k.id}/served`),
    onMutate: (k) => qc.setQueryData<PassTicket[]>(['kitchen-pass'], (list) => list?.filter((x) => x.id !== k.id)),
    onSuccess: (_r, k) => toast.success(t('waiter.ready.servedTo', { what: k.table_label ?? `K-${k.number}` })),
    onError: (e) => {
      toast.error(e.message);
      void qc.invalidateQueries({ queryKey: ['kitchen-pass'] });
    },
  });

  const done = useMutation<unknown, ApiError, number>({
    mutationFn: (id) => api.post(`/tenant/tables/requests/${id}/done`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['tables-live'] }),
  });

  const tables = useMemo(() => (live.data ?? []).filter((x) => x.is_active), [live.data]);
  const calls = tables.flatMap((x) => x.requests.map((r) => ({ ...r, table: x }))).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const ready = pass.data ?? [];

  // Chime when a new guest call or new food at the pass appears.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!live.data) return;
    const ids = new Set([...calls.map((c) => `c${c.id}`), ...ready.map((k) => `k${k.id}`)]);
    if (seen.current && [...ids].some((id) => !seen.current!.has(id)) && sound) playChime();
    seen.current = ids;
  }, [live.data, pass.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = {
    all: tables.length,
    free: tables.filter((x) => x.state === 'free').length,
    occupied: tables.filter((x) => x.state === 'occupied').length,
    bill_requested: tables.filter((x) => x.state === 'bill_requested').length,
  };
  const shown = filter === 'all' ? tables : tables.filter((x) => x.state === filter);
  const areas = [...new Set(shown.map((x) => x.area ?? ''))];
  const hour = new Date(now).getHours();
  const greet = t(`waiter.greet.${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}`, { name: session?.user.name?.split(' ')[0] ?? '' });
  const open = tables.find((x) => x.id === openId);
  const tabs = (['tables', ...(usePass ? (['ready'] as const) : []), 'calls'] as const);

  return (
    <div className="min-h-screen bg-paper">
      <header className="sticky top-0 z-20 bg-gradient-to-br from-[#14110F] to-[#2a1d14] px-4 text-white shadow-lg">
        <div className="flex h-16 items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10" aria-hidden="true"><LayoutGrid className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-black leading-tight">{open ? t('waiter.title') : greet}</p>
            <p className="truncate text-xs opacity-70">{session?.tenant?.name}</p>
          </div>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${connected ? 'bg-[#14532d] text-[#bbf7d0]' : 'bg-white/10'}`}>
            {connected ? <Wifi className="h-3.5 w-3.5" aria-hidden="true" /> : <WifiOff className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />}
            {connected ? t('kds.live') : t('kds.polling')}
          </span>
          {install && (
            <button type="button" className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold" onClick={() => void install.prompt()}>
              <Download className="h-4 w-4" aria-hidden="true" /> {t('waiter.install')}
            </button>
          )}
        </div>
      </header>

      {!allowed ? (
        <p className="p-6 text-center">{hasTables ? t('waiter.noAccess') : t('waiter.noPlan')}</p>
      ) : open ? (
        <TableScreen key={open.id} table={open} onBack={() => setOpenId(null)} />
      ) : (
        <main className="p-4 pb-28">
          {tab === 'tables' && (
            <>
              <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label={t('waiter.filter.label')}>
                {(['all', 'free', 'occupied', 'bill_requested'] as const).map((f) => (
                  <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-bold transition-colors ${filter === f ? 'border-ink bg-ink text-paper' : 'border-line bg-surface'}`}>
                    {f !== 'all' && <span className={`h-2 w-2 rounded-full ${STATE[f].dot}`} aria-hidden="true" />}
                    {f === 'all' ? t('waiter.filter.all') : t(`tablesAdmin.state.${f}`)}
                    <span className={`rounded-full px-1.5 text-xs tabular-nums ${filter === f ? 'bg-paper/20' : 'bg-ink/5'}`}>{counts[f]}</span>
                  </button>
                ))}
              </div>
              {live.isLoading && <Spinner />}
              {!live.isLoading && !shown.length && <p className="py-10 text-center text-muted">{t('tablesAdmin.emptyText')}</p>}
              {areas.map((area) => (
                <section key={area} className="mb-5">
                  {areas.length > 1 && <h2 className="mb-2 text-xs font-black uppercase tracking-[.16em] text-muted">{area || t('waiter.noArea')}</h2>}
                  <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                    {shown.filter((x) => (x.area ?? '') === area).map((x) => (
                      <li key={x.id}>
                        <TableTile table={x} now={now} onOpen={() => setOpenId(x.id)} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}

          {tab === 'ready' && (
            <ul className="space-y-3">
              {pass.isLoading && <Spinner />}
              {!pass.isLoading && ready.length === 0 && (
                <li className="flex flex-col items-center gap-2 py-12 text-center text-muted">
                  <ChefHat className="h-8 w-8 opacity-50" aria-hidden="true" />
                  {t('waiter.ready.empty')}
                </li>
              )}
              {ready.map((k) => {
                const waited = minutesSince(k.ready_at, now);
                return (
                  <li key={k.id} className={`card overflow-hidden p-0 ${waited >= 5 ? 'ring-2 ring-[#dc2626]/60' : ''}`}>
                    <div className="flex items-center gap-3 border-b border-line bg-success-soft px-4 py-3">
                      <span className="grid h-10 w-10 place-items-center rounded-full bg-[#16a34a] text-white"><ChefHat className="h-5 w-5" aria-hidden="true" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-lg font-black leading-tight">{k.table_label ?? t(`order.type.${k.order_type}`)}</p>
                        <p className="text-xs font-semibold text-muted">
                          K-{k.number}
                          {k.order_number && ` · #${k.order_number}`}
                          {k.station && ` · ${k.station}`}
                        </p>
                      </div>
                      <span className={`text-xs font-bold ${waited >= 5 ? 'text-[#dc2626]' : 'text-success'}`}>{t('waiter.ready.waiting', { count: waited })}</span>
                    </div>
                    <ul className="space-y-1 px-4 py-3 text-sm">
                      {k.items.map((i) => (
                        <li key={i.id} className="flex gap-2">
                          <FoodTypeMark type={i.food_type} className="mt-0.5" />
                          <span className="flex-1">
                            <b className="tabular-nums">{i.quantity}×</b> {i.name}
                            {i.variant_name && <span className="text-muted"> ({i.variant_name})</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="px-4 pb-4">
                      <button type="button" className="btn-primary w-full" disabled={serve.isPending} onClick={() => serve.mutate(k)}>
                        <Check className="h-5 w-5" aria-hidden="true" /> {t('waiter.ready.serve')}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {tab === 'calls' && (
            <ul className="space-y-2">
              {calls.length === 0 && (
                <li className="flex flex-col items-center gap-2 py-12 text-center text-muted">
                  <BellRing className="h-8 w-8 opacity-50" aria-hidden="true" />
                  {t('waiter.noCalls')}
                </li>
              )}
              {calls.map((c) => {
                const mins = minutesSince(c.created_at, now);
                const tone = mins >= 10 ? 'border-[#dc2626]/50 bg-[#fef2f2] dark:bg-[#3a1515]' : mins >= 5 ? 'border-[#f1d47a] bg-warn-soft' : 'border-line bg-surface';
                return (
                  <li key={c.id} className={`flex items-center gap-3 rounded-2xl border p-3 shadow-sm ${tone}`}>
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink/5 text-warn"><RequestIcon type={c.type} className="h-5 w-5" /></span>
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpenId(c.table.id)}>
                      <span className="block text-lg font-black leading-tight">{c.table.label}</span>
                      <span className={`text-sm ${mins >= 10 ? 'font-bold text-[#dc2626]' : 'text-muted'}`}>
                        {t(`tablesAdmin.request.${c.type}`)} · {t('orders.minutesAgo', { count: mins })}
                      </span>
                    </button>
                    <button type="button" className="btn-primary !min-h-11 text-sm" onClick={() => done.mutate(c.id)}>
                      {t('tablesAdmin.done')}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </main>
      )}

      {allowed && !open && (
        <nav className={`fixed inset-x-3 bottom-3 z-20 grid overflow-hidden rounded-2xl border border-line bg-surface/95 shadow-[0_12px_40px_-12px_rgba(0,0,0,.35)] backdrop-blur ${tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`} style={{ marginBottom: 'env(safe-area-inset-bottom)' }} aria-label={t('waiter.title')}>
          {tabs.map((k) => {
            const n = k === 'calls' ? calls.length : k === 'ready' ? ready.length : 0;
            const Icon = k === 'tables' ? LayoutGrid : k === 'ready' ? ChefHat : BellRing;
            return (
              <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={`relative flex h-16 flex-col items-center justify-center gap-1 text-xs font-bold transition-colors ${tab === k ? 'text-brand' : 'text-muted'}`}>
                {tab === k && <span className="absolute inset-x-6 top-0 h-1 rounded-b-full bg-brand" aria-hidden="true" />}
                <Icon className="h-5 w-5" aria-hidden="true" />
                {t(`waiter.tab.${k}`)}
                {n > 0 && <span className={`absolute right-[22%] top-2 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-black text-white ${k === 'ready' ? 'bg-[#16a34a]' : 'bg-[#dc2626]'}`}>{n}</span>}
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
