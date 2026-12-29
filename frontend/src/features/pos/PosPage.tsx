import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { BarChart3, ChevronDown, Keyboard, Minus, Plus, ReceiptText, Send, ShoppingBag, Trash2, UtensilsCrossed } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatMoney as formatINR } from '@/lib/format';
import { useCan, useFeature, useSession } from '@/hooks/useSession';
import { kotSlip, printerPrefs, printSlip, slipDocument } from '@/lib/print';
import { PrinterButton } from '@/components/PrinterSettings';
import { Alert, Badge, EmptyState, ErrorState, SkeletonRows, Spinner, toast } from '@/components/ui';
import { FoodTypeMark } from '@/site/components/bits';
import { useLiveTables } from '@/features/tables/api';
import { MenuPicker } from './MenuPicker';
import { BillDialog, type BillTarget } from './BillDialog';
import { useOpenBills, usePosMenu, usePosPack, type TicketLine } from './api';
import { OfflineBar, OfflineCharge } from './OfflinePanel';
import { useAutoSync, type OfflinePack } from './offline';
import { registerDashboardWorker } from '@/lib/push';

const APP_NAMES = { swiggy: 'Swiggy', zomato: 'Zomato' } as const;

function useAgo() {
  const { t } = useTranslation();
  return (iso: string) => t('orders.minutesAgo', { count: Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)) });
}

/** The order being built: lines, table / takeaway, then send to the kitchen or charge now. */
function Ticket({ lines, setLines, onBill, online, tenant, pack }: { lines: TicketLine[]; setLines: (l: TicketLine[]) => void; onBill: (t: BillTarget) => void; online: boolean; tenant: string | number | undefined; pack: OfflinePack | undefined }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const business = useSession().data?.tenant?.name ?? '';
  const hasTables = useFeature('qr_ordering');
  const tables = useLiveTables(hasTables);
  const [type, setType] = useState<'takeaway' | 'dine_in'>('takeaway');
  const [tableId, setTableId] = useState<number | ''>('');
  const [customer, setCustomer] = useState({ name: '', phone: '' });
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  // No connection: counter sales are paid and kept on this device.
  const [offlineCharge, setOfflineCharge] = useState(false);
  // Swiggy / Zomato: the order came through an app (paid there), entered here for the kitchen and the books.
  const apps = online && type === 'takeaway' ? (pack?.apps ?? []) : [];
  const [channel, setChannel] = useState<'' | 'swiggy' | 'zomato'>('');
  const [channelRef, setChannelRef] = useState('');
  const viaApp = channel !== '' && apps.includes(channel);
  const subtotal = lines.reduce((n, l) => n + l.unit * l.quantity, 0);
  const count = lines.reduce((n, l) => n + l.quantity, 0);
  const appOrder = useMutation<{ data: { number: number; bill: string }; message: string | null }, ApiError>({
    mutationFn: () =>
      api.post('/tenant/pos/app-orders', {
        channel,
        channel_ref: channelRef.trim() || null,
        customer: customer.name || customer.phone ? { name: customer.name || null, phone: customer.phone || null } : null,
        notes: notes || null,
        items: lines.map((l) => ({ item_id: l.item_id, variant_id: l.variant_id, addon_ids: l.addon_ids, quantity: l.quantity, notes: l.notes || null })),
      }),
    onSuccess: (res) => {
      toast.success(t('pos.apps.saved', { app: APP_NAMES[channel as 'swiggy'], number: res.data.number, bill: res.data.bill }));
      const prefs = printerPrefs();
      if (prefs.autoKot) {
        const slip = kotSlip({ business, order: res.data.number, type: 'takeaway', table: null, at: new Date(), notes: [APP_NAMES[channel as 'swiggy'], channelRef.trim(), notes].filter(Boolean).join(' · '), items: lines.map((l) => ({ quantity: l.quantity, name: l.name, detail: l.detail, notes: l.notes })) }, t, i18n.language ?? 'en');
        printSlip(slipDocument(slip, prefs.width, `KOT #${res.data.number}`));
      }
      clear();
      setChannelRef('');
      for (const k of ['pos-open', 'orders']) void qc.invalidateQueries({ queryKey: [k] });
    },
    onError: (e) => setError(e.errors ? Object.values(e.errors)[0][0] : e.message),
  });

  const place = useMutation<{ data: { id: number; number: number } }, ApiError, 'kot' | 'charge'>({
    mutationFn: () =>
      api.post('/tenant/pos/orders', {
        type,
        source: 'pos',
        dining_table_id: type === 'dine_in' ? tableId || null : null,
        customer: customer.name || customer.phone ? { name: customer.name || null, phone: customer.phone || null } : null,
        notes: notes || null,
        items: lines.map((l) => ({ item_id: l.item_id, variant_id: l.variant_id, addon_ids: l.addon_ids, quantity: l.quantity, notes: l.notes || null })),
      }),
    onSuccess: (res, mode) => {
      toast.success(t('pos.sent', { number: res.data.number }));
      // This counter's printer: a kitchen ticket for what was just sent.
      const prefs = printerPrefs();
      if (prefs.autoKot) {
        const table = type === 'dine_in' ? (tables.data ?? []).find((x) => x.id === tableId)?.label ?? null : null;
        const slip = kotSlip({ business, order: res.data.number, type, table, at: new Date(), notes, items: lines.map((l) => ({ quantity: l.quantity, name: l.name, detail: l.detail, notes: l.notes })) }, t, i18n.language ?? 'en');
        printSlip(slipDocument(slip, prefs.width, `KOT #${res.data.number}`));
      }
      setLines([]);
      setNotes('');
      setCustomer({ name: '', phone: '' });
      setError('');
      for (const k of ['pos-open', 'tables-live', 'orders']) void qc.invalidateQueries({ queryKey: [k] });
      if (mode === 'charge') onBill({ title: t('pos.billFor', { number: res.data.number }), orderIds: [res.data.id] });
    },
    onError: (e, mode) => {
      if (e.status === 0 && mode === 'charge' && type === 'takeaway' && tenant) return setOfflineCharge(true);
      setError(e.errors ? Object.values(e.errors)[0][0] : e.message);
    },
  });
  const clear = () => {
    setLines([]);
    setNotes('');
    setCustomer({ name: '', phone: '' });
    setError('');
    setOfflineCharge(false);
  };
  const qty = (key: string, d: number) => setLines(lines.flatMap((l) => (l.key === key ? (l.quantity + d <= 0 ? [] : [{ ...l, quantity: Math.min(50, l.quantity + d) }]) : [l])));
  const freeTables = (tables.data ?? []).filter((x) => x.is_active);

  return (
    <div className="card flex flex-col gap-4 p-4">
      <div className="flex gap-1 rounded-full bg-ink/5 p-1" role="radiogroup" aria-label={t('order.howTitle')}>
        {(['takeaway', 'dine_in'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={type === k} onClick={() => setType(k)} disabled={k === 'dine_in' && !hasTables} className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold disabled:opacity-40 ${type === k ? 'bg-surface shadow' : 'text-muted'}`}>
            {k === 'takeaway' ? <ShoppingBag className="h-4 w-4" aria-hidden="true" /> : <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />}
            {t(`order.type.${k}`)}
          </button>
        ))}
      </div>
      {type === 'dine_in' && (
        <label>
          <span className="field-label">{t('reservationsAdmin.table')}</span>
          <select className="field-input" value={tableId} onChange={(e) => setTableId(e.target.value ? Number(e.target.value) : '')}>
            <option value="">{t('pos.chooseTable')}</option>
            {freeTables.map((tb) => (
              <option key={tb.id} value={tb.id}>
                {tb.label} · {t(`tablesAdmin.state.${tb.state}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      {apps.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('pos.apps.label')}>
            {(['', ...apps] as const).map((c) => (
              <button key={c || 'counter'} type="button" role="radio" aria-checked={channel === c} onClick={() => setChannel(c)} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${channel === c ? 'border-brand bg-brand text-white' : 'border-line'}`}>
                {c ? APP_NAMES[c] : t('pos.apps.counter')}
              </button>
            ))}
          </div>
          {viaApp && <input className="field-input !py-2" placeholder={t('pos.apps.ref', { app: APP_NAMES[channel as 'swiggy'] })} aria-label={t('pos.apps.ref', { app: APP_NAMES[channel as 'swiggy'] })} maxLength={40} value={channelRef} onChange={(e) => setChannelRef(e.target.value)} />}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <input className="field-input !py-2" placeholder={t('pos.customerName')} aria-label={t('pos.customerName')} value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} />
        <input className="field-input !py-2" type="tel" placeholder={t('pos.customerPhone')} aria-label={t('pos.customerPhone')} value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} />
      </div>

      {lines.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">{t('pos.empty')}</p>
      ) : (
        <ul className="max-h-[40vh] divide-y divide-line overflow-y-auto">
          {lines.map((l) => (
            <li key={l.key} className="flex items-center gap-2 py-2">
              <FoodTypeMark type={l.food_type} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{l.name}</span>
                {(l.detail || l.notes) && <span className="block truncate text-xs text-muted">{[l.detail, l.notes && `“${l.notes}”`].filter(Boolean).join(' · ')}</span>}
              </span>
              <span className="flex items-center rounded-full border border-line">
                <button type="button" className="flex h-8 w-8 items-center justify-center" onClick={() => qty(l.key, -1)} aria-label={l.quantity === 1 ? t('order.removeNamed', { name: l.name }) : t('order.decrease', { name: l.name })}>
                  {l.quantity === 1 ? <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> : <Minus className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
                <span className="w-6 text-center text-sm font-bold tabular-nums">{l.quantity}</span>
                <button type="button" className="flex h-8 w-8 items-center justify-center" onClick={() => qty(l.key, 1)} aria-label={t('order.increase', { name: l.name })}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </span>
              <span className="w-16 text-right text-sm tabular-nums">{formatINR(l.unit * l.quantity)}</span>
            </li>
          ))}
        </ul>
      )}
      <input className="field-input !py-2" placeholder={t('pos.kitchenNote')} aria-label={t('pos.kitchenNote')} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-muted">{t('pos.itemsCount', { count })}</span>
        <span className="text-xl font-extrabold tabular-nums">{formatINR(subtotal)}</span>
      </div>
      <p className="-mt-3 text-right text-xs text-muted">{t('pos.gstOnBill')}</p>
      {error && <Alert>{error}</Alert>}
      {viaApp ? (
        <button type="button" className="btn-primary" disabled={!lines.length || appOrder.isPending} onClick={() => appOrder.mutate()}>
          {appOrder.isPending ? <Spinner /> : t('pos.apps.save', { app: APP_NAMES[channel as 'swiggy'] })}
        </button>
      ) : (
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-outline" disabled={!lines.length || place.isPending || (type === 'dine_in' && !tableId) || !online} title={online ? undefined : t('pos.offline.kotNeedsNet')} onClick={() => place.mutate('kot')}>
          <Send className="h-4 w-4" aria-hidden="true" /> {t('pos.sendKot')}
        </button>
        <button type="button" className="btn-primary" data-f9 aria-keyshortcuts="F9" disabled={!lines.length || place.isPending || type === 'dine_in'} onClick={() => (online ? place.mutate('charge') : setOfflineCharge(true))} title={type === 'dine_in' ? t('pos.chargeTableHint') : undefined}>
          {place.isPending ? <Spinner /> : t('pos.charge')}
        </button>
      </div>
      )}
      {viaApp && <p className="-mt-2 text-center text-xs text-muted">{t('pos.apps.hint')}</p>}
      {offlineCharge && tenant && (
        <OfflineCharge tenant={tenant} business={business} lines={lines} pack={pack} customer={customer} notes={notes} onDone={clear} onClose={() => setOfflineCharge(false)} />
      )}
    </div>
  );
}

function OpenBillsList({ onBill }: { onBill: (t: BillTarget) => void }) {
  const { t } = useTranslation();
  const ago = useAgo();
  const open = useOpenBills();
  if (open.isLoading) return <SkeletonRows rows={4} />;
  if (open.isError) return <ErrorState message={(open.error as Error).message} onRetry={() => void open.refetch()} />;
  const d = open.data!;
  if (!d.tables.length && !d.orders.length && !d.bills.length) return <EmptyState title={t('pos.nothingOpen')}>{t('pos.nothingOpenHint')}</EmptyState>;
  return (
    <div className="space-y-6">
      {d.tables.length > 0 && (
        <section>
          <h2 className="mb-2 font-bold">{t('pos.openTables')}</h2>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {d.tables.map((s) => (
              <li key={s.session_id}>
                <button type="button" onClick={() => onBill({ title: t('pos.billForTable', { table: s.table }), sessionId: s.invoice ? undefined : s.session_id, invoiceId: s.invoice?.id })} className={`card w-full p-4 text-left hover:border-ink ${s.bill_requested ? '!border-warn ring-2 ring-warn/25' : ''}`}>
                  <span className="flex items-center justify-between">
                    <span className="text-xl font-extrabold">{s.table}</span>
                    <span className="text-lg font-bold tabular-nums">{formatINR(s.invoice?.due ?? s.total)}</span>
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1.5 text-sm text-muted">
                    {t('pos.ordersN', { count: s.orders })} · {ago(s.opened_at)}
                    {s.bill_requested && <Badge tone="pending">{t('tablesAdmin.state.bill_requested')}</Badge>}
                    {s.invoice && <Badge tone="confirmed">{s.invoice.number}</Badge>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {d.orders.length > 0 && (
        <section>
          <h2 className="mb-2 font-bold">{t('pos.unbilledOrders')}</h2>
          <ul className="card divide-y divide-line">
            {d.orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 p-3">
                <span className="font-extrabold tabular-nums">#{o.number}</span>
                <span className="text-sm">{o.customer_name}</span>
                <Badge tone={o.status}>{t(`order.status.${o.status}`)}</Badge>
                <span className="text-xs text-muted">
                  {t(`order.type.${o.type}`)} · {t(`pos.source.${o.source}`)} · {ago(o.placed_at)}
                </span>
                <span className="ml-auto font-bold tabular-nums">{formatINR(o.total)}</span>
                <button type="button" className="btn-primary !min-h-9 text-sm" onClick={() => onBill({ title: t('pos.billFor', { number: o.number }), orderIds: [o.id] })}>
                  {t('pos.bill')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {d.bills.length > 0 && (
        <section>
          <h2 className="mb-2 font-bold">{t('pos.unpaidBills')}</h2>
          <ul className="flex flex-wrap gap-2">
            {d.bills.map((b) => (
              <li key={b.id}>
                <button type="button" className="btn-outline !min-h-10 text-sm" onClick={() => onBill({ title: b.number, invoiceId: b.id })}>
                  {b.number} · {formatINR(b.due)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function PosPage() {
  const session = useSession();
  const { t } = useTranslation();
  const menu = usePosMenu();
  const canPos = useCan('pos.use');
  const open = useOpenBills(canPos);
  const tenant = session.data?.tenant?.id;
  const pack = usePosPack(canPos);
  const qc = useQueryClient();
  const synced = useCallback((r: { synced: number; problems: number }) => {
    if (r.synced) toast.success(t('pos.offline.synced', { count: r.synced }));
    if (r.problems) toast.error(t('pos.offline.problems', { count: r.problems }));
    for (const k of ['pos-open', 'orders']) void qc.invalidateQueries({ queryKey: [k] });
  }, [qc, t]);
  const sync = useAutoSync(canPos ? tenant : undefined, synced);
  // The POS keeps working offline once it has been opened online on this device.
  useEffect(() => {
    if (import.meta.env.PROD) void registerDashboardWorker();
  }, []);
  const [tab, setTab] = useState<'new' | 'open'>('new');
  const [lines, setLines] = useState<TicketLine[]>([]);
  const [billing, setBilling] = useState<BillTarget | null>(null);
  // Phones: the ticket is a sheet that slides up from the bottom bar.
  const [sheet, setSheet] = useState(false);
  const itemCount = lines.reduce((n, l) => n + l.quantity, 0);
  const subtotal = lines.reduce((n, l) => n + l.unit * l.quantity, 0);
  useEffect(() => {
    if (!lines.length) setSheet(false);
  }, [lines.length]);
  // Counter keys: F2 new bill (back to the menu search), F9 charge the ticket (the bill dialog takes F9 while open).
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (billing) return;
      if (ev.key === 'F2') {
        ev.preventDefault();
        setTab('new');
        setTimeout(() => document.querySelector<HTMLInputElement>('[data-pos-search]')?.focus(), 0);
      } else if (ev.key === 'F9') {
        ev.preventDefault();
        document.querySelector<HTMLButtonElement>('[data-pos-ticket] [data-f9]:not(:disabled)')?.click();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [billing]);
  const add = (l: TicketLine) => {
    const found = lines.find((x) => x.key === l.key);
    setLines(found ? lines.map((x) => (x.key === l.key ? { ...x, quantity: Math.min(50, x.quantity + l.quantity) } : x)) : [...lines, l]);
  };
  const openCount = (open.data?.tables.length ?? 0) + (open.data?.orders.length ?? 0) + (open.data?.bills.length ?? 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight">
            <ReceiptText className="h-7 w-7" aria-hidden="true" />
            {t('pos.title')}
          </h1>
          <p className="text-muted">{t('pos.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-full bg-ink/5 p-1" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'new'} onClick={() => setTab('new')} className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === 'new' ? 'bg-surface shadow' : 'text-muted'}`}>
              {t('pos.newOrder')}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'open'} onClick={() => setTab('open')} className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === 'open' ? 'bg-surface shadow' : 'text-muted'}`}>
              {t('pos.openBills')} {openCount > 0 && <span className="ml-1 rounded-full bg-brand px-1.5 text-xs text-white">{openCount}</span>}
            </button>
          </div>
          <span className="hidden items-center gap-1.5 text-xs text-muted xl:inline-flex" title={t('pos.keys.title')}>
            <Keyboard className="h-4 w-4" aria-hidden="true" />
            <kbd className="rounded border border-line px-1.5 font-semibold">F2</kbd> {t('pos.keys.new')}
            <kbd className="rounded border border-line px-1.5 font-semibold">F9</kbd> {t('pos.keys.pay')}
            <kbd className="rounded border border-line px-1.5 font-semibold">Esc</kbd> {t('pos.keys.close')}
          </span>
          <PrinterButton business={session.data?.tenant?.name ?? ''} />
          <Link to="/dashboard/day-end" className="btn-ghost !min-h-10 text-sm">
            <BarChart3 className="h-4 w-4" aria-hidden="true" /> {t('pos.dayEnd')}
          </Link>
        </div>
      </div>

      {tenant && canPos && <OfflineBar tenant={tenant} online={sync.online} queue={sync.queue} waiting={sync.waiting} syncing={sync.syncing} onSync={() => void sync.syncNow().catch((e: Error) => toast.error(e.message))} />}

      {tab === 'new' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_380px]">
          <div>{menu.isLoading ? <SkeletonRows rows={6} /> : menu.data ? <MenuPicker menu={menu.data} onAdd={add} /> : <ErrorState message={(menu.error as Error | null)?.message} onRetry={() => void menu.refetch()} />}</div>
          {sheet && <button type="button" className="fixed inset-0 z-40 bg-black/40 lg:hidden" aria-label={t('common.close')} onClick={() => setSheet(false)} />}
          <div
            data-pos-ticket
            className={`lg:sticky lg:top-24 lg:self-start max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-50 max-lg:max-h-[88vh] max-lg:overflow-y-auto max-lg:rounded-t-3xl max-lg:bg-surface max-lg:pb-[env(safe-area-inset-bottom)] max-lg:shadow-2xl ${sheet ? '' : 'max-lg:hidden'}`}
            role={sheet ? 'dialog' : undefined}
            aria-label={sheet ? t('pos.cart') : undefined}
          >
            <div className="flex items-center justify-between px-4 pt-3 lg:hidden">
              <span className="mx-auto h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
              <button type="button" className="btn-ghost !min-h-9 !px-2" onClick={() => setSheet(false)} aria-label={t('common.close')}>
                <ChevronDown className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <Ticket lines={lines} setLines={setLines} onBill={(x) => { setSheet(false); setBilling(x); }} online={sync.online} tenant={canPos ? tenant : undefined} pack={pack.data} />
          </div>
        </div>
      ) : (
        <OpenBillsList onBill={setBilling} />
      )}
      {tab === 'new' && !sheet && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.08)] lg:hidden">
          <button type="button" className="btn-primary w-full justify-between" onClick={() => setSheet(true)} disabled={!itemCount}>
            <span className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              {itemCount ? t('pos.itemsCount', { count: itemCount }) : t('pos.empty')}
            </span>
            <span className="tabular-nums">{itemCount ? `${formatINR(subtotal)} · ${t('pos.viewCart')}` : ''}</span>
          </button>
        </div>
      )}
      {tab === 'new' && <div className="h-20 lg:hidden" aria-hidden="true" />}
      <BillDialog target={billing} onClose={() => setBilling(null)} />
    </div>
  );
}
