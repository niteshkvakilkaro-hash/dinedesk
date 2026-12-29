import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Download, Lock, Plus, Printer, QrCode, Trash2, Undo2 } from 'lucide-react';
import { printerPrefs, printSlip, receiptSlip, slipDocument } from '@/lib/print';
import { upiLink, useQrCode } from '@/lib/upi';
import { api, ApiError, downloadFile } from '@/lib/api';
import { formatMoney as formatINR } from '@/lib/format';
import { Alert, Badge, Dialog, Field, Spinner, toast } from '@/components/ui';
import type { Bill, PayMode } from './api';
import { useCan, useFeature } from '@/hooks/useSession';

export type BillTarget = { title: string; orderIds?: number[]; sessionId?: number; invoiceId?: number };

const BASE_MODES: PayMode[] = ['cash', 'upi', 'card', 'other'];
const REFUND_MODES = ['cash', 'upi', 'card', 'other'] as const;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Notes a guest is likely to hand over for this amount: exact, then the next ₹100 / ₹500 / ₹2000. */
export function quickCash(due: number): number[] {
  if (due <= 0) return [];
  const up = (step: number) => Math.ceil(due / step) * step;
  return [...new Set([r2(due), up(100), up(500), up(2000)])].filter((v) => v >= due).slice(0, 4);
}

/** Give money back on a paid bill: a credit note for all or part of it. */
function RefundPanel({ bill, onDone }: { bill: Bill; onDone: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(true);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<(typeof REFUND_MODES)[number]>('cash');
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const refund = useMutation<{ data: { bill: Bill; credit_note: { number: string } }; message: string | null }, ApiError>({
    mutationFn: () => api.post(`/tenant/bills/${bill.id}/refund`, { amount: full ? null : Number(amount), reason, mode, reference: reference || null }),
    onSuccess: (res) => {
      qc.setQueryData(['bill', bill.id], res.data.bill);
      toast.success(t('pos.refund.done', { number: res.data.credit_note.number }));
      setOpen(false);
      setReason('');
      setAmount('');
      onDone();
    },
    onError: (e) => setError(e.errors ? Object.values(e.errors)[0][0] : e.message),
  });
  const left = Number(bill.refundable);
  const download = (id: number, number: string) => void downloadFile(`/tenant/credit-notes/${id}/pdf`, `${number.replace(/\//g, '-')}.pdf`).catch((e: Error) => toast.error(e.message));
  return (
    <div className="space-y-3">
      {bill.credit_notes.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line text-sm">
          {bill.credit_notes.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <Undo2 className="h-4 w-4 text-danger" aria-hidden="true" />
              <span className="font-semibold">{n.number}</span>
              <span className="min-w-0 flex-1 truncate text-muted">{t(`pos.mode.${n.mode}`)} · {n.reason}</span>
              <span className="font-semibold tabular-nums text-danger">− {formatINR(n.total)}</span>
              <button type="button" className="btn-ghost !min-h-8 !px-2 text-xs" onClick={() => download(n.id, n.number)} aria-label={t('pos.refund.pdf', { number: n.number })}>
                <Download className="h-3.5 w-3.5" aria-hidden="true" /> PDF
              </button>
            </li>
          ))}
        </ul>
      )}
      {left > 0 && !open && (
        <button type="button" className="inline-flex items-center gap-1.5 text-sm font-semibold text-danger underline" onClick={() => { setOpen(true); setError(''); }}>
          <Undo2 className="h-4 w-4" aria-hidden="true" /> {t('pos.refund.open')}
        </button>
      )}
      {open && (
        <form className="space-y-3 rounded-2xl border border-line p-4" onSubmit={(e) => { e.preventDefault(); refund.mutate(); }}>
          <p className="font-bold">{t('pos.refund.title')}</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('pos.refund.howMuch')}>
            {[true, false].map((f) => (
              <button key={String(f)} type="button" role="radio" aria-checked={full === f} onClick={() => setFull(f)} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${full === f ? 'border-brand bg-brand text-white' : 'border-line'}`}>
                {f ? t('pos.refund.full', { amount: formatINR(left) }) : t('pos.refund.part')}
              </button>
            ))}
            {!full && <input className="field-input !w-32 !py-1.5 tabular-nums" type="number" min={1} max={left} step="0.01" inputMode="decimal" aria-label={t('pos.amount')} value={amount} onChange={(e) => setAmount(e.target.value)} />}
          </div>
          <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={t('pos.refund.mode')}>
            {REFUND_MODES.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${mode === m ? 'border-brand bg-brand text-white' : 'border-line'}`}>
                {t(`pos.mode.${m}`)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_180px]">
            <input className="field-input !py-2" required minLength={3} maxLength={200} placeholder={t('pos.refund.reason')} aria-label={t('pos.refund.reason')} value={reason} onChange={(e) => setReason(e.target.value)} />
            {mode !== 'cash' && <input className="field-input !py-2" maxLength={80} placeholder={t('pos.reference')} aria-label={t('pos.reference')} value={reference} onChange={(e) => setReference(e.target.value)} />}
          </div>
          <p className="text-xs text-muted">{t('pos.refund.note')}</p>
          {error && <Alert>{error}</Alert>}
          <div className="flex gap-2">
            <button type="submit" className="btn-primary" disabled={refund.isPending || reason.trim().length < 3 || (!full && !(Number(amount) > 0 && Number(amount) <= left))}>
              {refund.isPending ? <Spinner /> : t('pos.refund.issue')}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>{t('common.cancel')}</button>
          </div>
        </form>
      )}
    </div>
  );
}

function Totals({ bill }: { bill: Bill }) {
  const { t } = useTranslation();
  const row = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-4 ${strong ? 'border-t border-line pt-2 text-lg font-extrabold' : 'text-sm'}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
  return (
    <dl className="space-y-1">
      {row(t('pos.items'), formatINR(bill.items_total))}
      {Number(bill.discount) > 0 && row(`${t('pos.discount')}${bill.discount_reason ? ` (${bill.discount_reason})` : ''}`, `− ${formatINR(bill.discount)}`)}
      {row(t('pos.taxable'), formatINR(bill.taxable_value))}
      {row('CGST', formatINR(bill.cgst))}
      {row('SGST', formatINR(bill.sgst))}
      {Number(bill.charges) > 0 && row(t('pos.charges'), formatINR(bill.charges))}
      {Number(bill.round_off) !== 0 && row(t('pos.roundOff'), `${Number(bill.round_off) > 0 ? '+' : '−'} ${formatINR(Math.abs(Number(bill.round_off)))}`)}
      {row(t('order.total'), formatINR(bill.total), true)}
      {bill.payments.map((p, i) => (
        <div key={i} className="flex justify-between text-sm text-success">
          <dt>
            {t(`pos.mode.${p.mode}`)}
            {p.reference && p.mode !== 'online' ? ` · ${p.reference}` : ''}
          </dt>
          <dd className="tabular-nums">− {formatINR(p.amount)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A QR the guest scans to pay the amount due to the restaurant's UPI ID. */
function UpiQrPanel({ bill, onUse }: { bill: Bill; onUse: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const link = open && bill.upi ? upiLink({ vpa: bill.upi.vpa, payee: bill.upi.payee, amount: bill.due, note: bill.number }) : null;
  const qr = useQrCode(link, 280);
  if (!bill.upi) return null;
  if (!open) {
    return (
      <button type="button" className="btn-outline w-full" onClick={() => { setOpen(true); onUse(); }}>
        <QrCode className="h-4 w-4" aria-hidden="true" /> {t('pos.upiQr', { amount: formatINR(Number(bill.due)) })}
      </button>
    );
  }
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-white p-4 text-center text-[#14110f]">
      {qr && <img src={qr} alt={t('pos.upiQr', { amount: formatINR(Number(bill.due)) })} width={280} height={280} />}
      <p className="text-2xl font-extrabold tabular-nums">{formatINR(Number(bill.due))}</p>
      <p className="text-sm">{bill.upi.payee} · <span className="font-mono">{bill.upi.vpa}</span></p>
      <p className="text-xs text-[#5f574e]">{t('pos.upiQrHint')}</p>
      <button type="button" className="text-sm font-semibold underline" onClick={() => setOpen(false)}>{t('common.close')}</button>
    </div>
  );
}

/** Make the bill (discount, buyer GSTIN), take payment (split / mixed, cash change), print the invoice. */
export function BillDialog({ target, onClose, onDone }: { target: BillTarget | null; onClose: () => void; onDone?: (bill: Bill) => void }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [billId, setBillId] = useState<number | null>(null);
  const [disc, setDisc] = useState<{ type: 'none' | 'percent' | 'amount'; value: string; reason: string }>({ type: 'none', value: '', reason: '' });
  const [buyer, setBuyer] = useState({ name: '', phone: '', gstin: '' });
  const [showBuyer, setShowBuyer] = useState(false);
  const [rows, setRows] = useState<{ mode: PayMode; amount: string; reference: string }[]>([]);
  const [voiding, setVoiding] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [error, setError] = useState('');
  const canRefund = useCan('orders.manage');
  const hasCoupons = useFeature('coupons');
  const hasLoyalty = useFeature('loyalty');
  const MODES: PayMode[] = hasLoyalty ? ['cash', 'upi', 'card', 'gift_card', 'other'] : BASE_MODES;
  const [coupon, setCoupon] = useState('');
  const [guest, setGuest] = useState<{ phone: string; found: { name: string; loyalty_points: number } | null | undefined; points: string }>({ phone: '', found: undefined, points: '' });

  useEffect(() => {
    setCoupon('');
    setGuest({ phone: '', found: undefined, points: '' });
    setBillId(target?.invoiceId ?? null);
    setDisc({ type: 'none', value: '', reason: '' });
    setBuyer({ name: '', phone: '', gstin: '' });
    setShowBuyer(false);
    setRows([]);
    setVoiding(false);
    setError('');
  }, [target]);

  const bill = useQuery({ queryKey: ['bill', billId], queryFn: async () => (await api.get<Bill>(`/tenant/bills/${billId}`)).data, enabled: !!billId });
  const b = bill.data;
  useEffect(() => {
    if (b && b.status === 'unpaid' && rows.length === 0) setRows([{ mode: 'cash', amount: b.due, reference: '' }]);
  }, [b]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = () => {
    for (const k of ['pos-open', 'tables-live', 'orders', 'order-detail', 'day-report', 'bills']) void qc.invalidateQueries({ queryKey: [k] });
  };
  const create = useMutation<{ data: Bill }, ApiError>({
    mutationFn: () =>
      api.post<Bill>('/tenant/bills', {
        session_id: target?.sessionId ?? null,
        order_ids: target?.orderIds ?? null,
        discount: disc.type === 'none' ? null : { type: disc.type, value: Number(disc.value) || 0, reason: disc.reason || null },
        buyer: showBuyer ? { name: buyer.name || null, phone: buyer.phone || null, gstin: buyer.gstin || null } : null,
        coupon_code: coupon.trim() || null,
        customer_phone: guest.found ? guest.phone : null,
        points: guest.found && Number(guest.points) > 0 ? Number(guest.points) : 0,
      }),
    onSuccess: (res) => {
      qc.setQueryData(['bill', res.data.id], res.data);
      setBillId(res.data.id);
      setError('');
      refresh();
    },
    onError: (e) => setError(e.errors ? Object.values(e.errors)[0][0] : e.message),
  });
  const pay = useMutation<{ data: Bill }, ApiError>({
    mutationFn: () => api.post<Bill>(`/tenant/bills/${billId}/pay`, { payments: rows.filter((r) => Number(r.amount) > 0).map((r) => ({ mode: r.mode, amount: Number(r.amount), reference: r.reference || null })) }),
    onSuccess: (res) => {
      qc.setQueryData(['bill', billId], res.data);
      toast.success(t('pos.paid', { number: res.data.number }));
      if (printerPrefs().autoBill) printReceipt(res.data);
      setError('');
      refresh();
      onDone?.(res.data);
    },
    onError: (e) => setError(e.message),
  });
  const cancel = useMutation<{ data: Bill }, ApiError>({
    mutationFn: () => api.post<Bill>(`/tenant/bills/${billId}/void`, { reason: voidReason }),
    onSuccess: () => {
      toast.success(t('pos.voided'));
      setBillId(null);
      setRows([]);
      setVoiding(false);
      refresh();
    },
    onError: (e) => setError(e.message),
  });

  // F9: take the payment (or make the bill first).
  useEffect(() => {
    if (!target) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'F9') return;
      ev.preventDefault();
      document.querySelector<HTMLButtonElement>('[data-f9]:not(:disabled)')?.click();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [target]);

  if (!target) return null;
  const due = b ? Number(b.due) : 0;
  const entered = r2(rows.reduce((n, r) => n + (Number(r.amount) || 0), 0));
  const cash = rows.filter((r) => r.mode === 'cash').reduce((n, r) => n + (Number(r.amount) || 0), 0);
  const change = r2(Math.min(cash, Math.max(0, entered - due)));
  const short = r2(Math.max(0, due - entered));
  const splitEqually = (n: number) => {
    const share = Math.floor((due / n) * 100) / 100;
    setRows(Array.from({ length: n }, (_, i) => ({ mode: rows[i]?.mode ?? 'cash', amount: (i === n - 1 ? r2(due - share * (n - 1)) : share).toFixed(2), reference: '' })));
  };
  // Every print is counted: the second and later ones say DUPLICATE.
  const printReceipt = (bill: Bill) => {
    const go = (copy: number) => printSlip(slipDocument(receiptSlip(bill, t, i18n.language ?? 'en', copy), printerPrefs().width, bill.number));
    api.post<{ copy: number }>(`/tenant/bills/${bill.id}/printed`).then((r) => {
      go(r.data.copy);
      qc.setQueryData<Bill>(['bill', bill.id], (old) => (old ? { ...old, printed: r.data.copy } : old));
    }, () => go(bill.printed + 1));
  };
  const download = () => b && void downloadFile(`/tenant/bills/${b.id}/pdf`, `${b.number.replace(/\//g, '-')}.pdf`).catch((e: Error) => toast.error(e.message));

  return (
    <Dialog open onClose={onClose} title={b ? `${b.kind === 'tax_invoice' ? t('pos.taxInvoice') : t('pos.bill')} ${b.number}` : target.title} wide>
      {!billId && (
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <fieldset>
            <legend className="field-label">{t('pos.discount')}</legend>
            <div className="flex flex-wrap gap-2">
              {(['none', 'percent', 'amount'] as const).map((k) => (
                <button key={k} type="button" aria-pressed={disc.type === k} onClick={() => setDisc({ ...disc, type: k })} className={`rounded-full border px-4 py-2 text-sm font-semibold ${disc.type === k ? 'border-brand bg-brand text-white' : 'border-line'}`}>
                  {t(`pos.discountType.${k}`)}
                </button>
              ))}
            </div>
            {disc.type !== 'none' && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[140px_1fr]">
                <input className="field-input" type="number" min={0} step="0.01" inputMode="decimal" aria-label={t('pos.discountValue')} placeholder={disc.type === 'percent' ? '10 %' : '₹ 50'} value={disc.value} onChange={(e) => setDisc({ ...disc, value: e.target.value })} />
                <input className="field-input" placeholder={t('pos.discountReason')} aria-label={t('pos.discountReason')} maxLength={200} value={disc.reason} onChange={(e) => setDisc({ ...disc, reason: e.target.value })} />
              </div>
            )}
          </fieldset>
          {(hasCoupons || hasLoyalty) && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {hasCoupons && (
                <Field label={t('pos.coupon')} optional>{(a) => <input {...a} className="field-input font-mono uppercase" maxLength={30} value={coupon} onChange={(e) => setCoupon(e.target.value)} />}</Field>
              )}
              {hasLoyalty && (
                <div>
                  <span className="field-label">{t('pos.guestPoints')}</span>
                  <div className="flex gap-2">
                    <input className="field-input" type="tel" aria-label={t('pos.guestPhone')} placeholder={t('pos.guestPhone')} value={guest.phone} onChange={(e) => setGuest({ phone: e.target.value, found: undefined, points: '' })} />
                    <button type="button" className="btn-outline !min-h-11 shrink-0 text-sm" disabled={guest.phone.replace(/\D/g, '').length < 10} onClick={() => void api.get<{ name: string; loyalty_points: number } | null>('/tenant/customers/lookup', { phone: guest.phone }).then((r) => setGuest((g) => ({ ...g, found: r.data }))).catch((e: Error) => toast.error(e.message))}>
                      {t('pos.find')}
                    </button>
                  </div>
                  {guest.found === null && <p className="mt-1 text-sm text-muted">{t('pos.noGuest')}</p>}
                  {guest.found && (
                    <label className="mt-2 flex items-center gap-2 text-sm">
                      <span>{t('pos.guestHas', { name: guest.found.name, count: guest.found.loyalty_points })}</span>
                      <input className="field-input !w-24 !py-1.5" type="number" min={0} max={guest.found.loyalty_points} aria-label={t('pos.usePoints')} placeholder={t('pos.usePoints')} value={guest.points} onChange={(e) => setGuest({ ...guest, points: e.target.value })} />
                    </label>
                  )}
                </div>
              )}
            </div>
          )}
          <div>
            <button type="button" className="text-sm font-semibold underline" onClick={() => setShowBuyer(!showBuyer)} aria-expanded={showBuyer}>
              {t('pos.addBuyer')}
            </button>
            {showBuyer && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label={t('order.name')} optional>{(a) => <input {...a} className="field-input" value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} />}</Field>
                <Field label={t('order.phone')} optional>{(a) => <input {...a} className="field-input" value={buyer.phone} onChange={(e) => setBuyer({ ...buyer, phone: e.target.value })} />}</Field>
                <Field label="GSTIN" optional hint={t('pos.gstinHint')}>{(a) => <input {...a} className="field-input uppercase" maxLength={15} value={buyer.gstin} onChange={(e) => setBuyer({ ...buyer, gstin: e.target.value })} />}</Field>
              </div>
            )}
          </div>
          {error && <Alert>{error}</Alert>}
          <button type="submit" className="btn-primary w-full" disabled={create.isPending} data-autofocus data-f9>
            {create.isPending ? <Spinner /> : t('pos.makeBill')}
          </button>
        </form>
      )}

      {billId && bill.isLoading && <Spinner />}
      {b && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <Badge tone={b.status === 'paid' ? 'paid' : b.status === 'void' ? 'cancelled' : 'pending'}>{t(`pos.status.${b.status}`)}</Badge>
            {b.table && <span>{t('pos.tableLabel', { table: b.table })}</span>}
            <span>{t('pos.ordersLabel', { list: b.orders.map((o) => `#${o.number}`).join(', ') })}</span>
            {b.buyer?.gstin && <span>GSTIN {b.buyer.gstin}</span>}
          </div>
          <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-xl border border-line text-sm">
            {b.lines.map((l, i) => (
              <li key={i} className="flex justify-between gap-3 px-3 py-2">
                <span>
                  {l.quantity} × {l.description} <span className="text-muted">· {Number(l.tax_rate)}%</span>
                </span>
                <span className="tabular-nums">{formatINR(l.total)}</span>
              </li>
            ))}
          </ul>
          <Totals bill={b} />
          <p className="text-xs text-muted">{b.amount_in_words}</p>

          {b.status === 'unpaid' && (
            <div className="space-y-3 rounded-2xl bg-ink/[0.03] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">{t('pos.takePayment', { amount: formatINR(b.due) })}</p>
                <div className="flex gap-1 text-sm">
                  {[2, 3, 4].map((n) => (
                    <button key={n} type="button" className="rounded-full border border-line px-3 py-1 font-semibold" onClick={() => splitEqually(n)}>
                      {t('pos.splitN', { count: n })}
                    </button>
                  ))}
                </div>
              </div>
              {rows.map((row, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <div className="flex gap-1" role="radiogroup" aria-label={t('pos.payMode')}>
                    {MODES.map((m) => (
                      <button key={m} type="button" role="radio" aria-checked={row.mode === m} onClick={() => setRows(rows.map((r, j) => (j === i ? { ...r, mode: m } : r)))} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${row.mode === m ? 'border-brand bg-brand text-white' : 'border-line bg-surface'}`}>
                        {t(`pos.mode.${m}`)}
                      </button>
                    ))}
                  </div>
                  <input className="field-input !w-32 !py-2 tabular-nums" type="number" min={0} step="0.01" inputMode="decimal" aria-label={t('pos.amount')} value={row.amount} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, amount: e.target.value } : r)))} />
                  {row.mode !== 'cash' && <input className={`field-input !py-2 ${row.mode === 'gift_card' ? '!w-56 font-mono uppercase' : '!w-40'}`} placeholder={row.mode === 'gift_card' ? t('pos.giftCardCode') : t('pos.reference')} aria-label={row.mode === 'gift_card' ? t('pos.giftCardCode') : t('pos.reference')} value={row.reference} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, reference: e.target.value } : r)))} />}
                  {rows.length > 1 && (
                    <button type="button" className="btn-ghost !min-h-10 !px-2" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={t('common.remove')}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
              <button type="button" className="inline-flex items-center gap-1 text-sm font-semibold underline" onClick={() => setRows([...rows, { mode: 'upi', amount: short ? short.toFixed(2) : '', reference: '' }])}>
                <Plus className="h-4 w-4" aria-hidden="true" /> {t('pos.addPayment')}
              </button>
              {rows.length === 1 && rows[0].mode === 'cash' && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('pos.quickCash')}>
                  <span className="text-xs font-semibold text-muted">{t('pos.quickCash')}</span>
                  {quickCash(due).map((v, i) => (
                    <button key={v} type="button" aria-pressed={Number(rows[0].amount) === v} onClick={() => setRows([{ mode: 'cash', amount: v.toFixed(2), reference: '' }])} className="rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-bold tabular-nums aria-pressed:border-brand aria-pressed:bg-brand-soft aria-pressed:text-brand-strong">
                      {i === 0 ? t('pos.exactCash') : formatINR(v)}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-sm font-semibold" aria-live="polite">
                {short > 0 ? t('pos.short', { amount: formatINR(short) }) : change > 0 ? t('pos.change', { amount: formatINR(change) }) : t('pos.exact')}
              </p>
              {error && <Alert>{error}</Alert>}
              {b.upi && <UpiQrPanel bill={b} onUse={() => setRows([{ mode: 'upi', amount: b.due, reference: '' }])} />}
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-primary flex-1" disabled={pay.isPending || short > 0 || b.locked} onClick={() => pay.mutate()} data-f9 aria-keyshortcuts="F9">
                  {pay.isPending ? <Spinner /> : t('pos.confirmPayment')}
                  <kbd className="ml-1 hidden rounded bg-white/20 px-1.5 text-[11px] font-semibold sm:inline">F9</kbd>
                </button>
                <button type="button" className="btn-outline" onClick={() => printReceipt(b)}>
                  <Printer className="h-4 w-4" aria-hidden="true" /> {t('print.print')}
                </button>
                <button type="button" className="btn-outline" onClick={download}>
                  <Download className="h-4 w-4" aria-hidden="true" /> PDF
                </button>
              </div>
              {voiding ? (
                <div className="flex flex-wrap gap-2">
                  <input className="field-input flex-1" placeholder={t('pos.voidReason')} aria-label={t('pos.voidReason')} value={voidReason} onChange={(e) => setVoidReason(e.target.value)} />
                  <button type="button" className="btn-outline" disabled={voidReason.trim().length < 3 || cancel.isPending} onClick={() => cancel.mutate()}>
                    {t('pos.voidYes')}
                  </button>
                </div>
              ) : (
                <button type="button" className="text-sm text-danger underline" onClick={() => setVoiding(true)}>
                  {t('pos.void')}
                </button>
              )}
            </div>
          )}
          {b.status === 'paid' && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-success-soft p-4 text-success">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              <p className="flex-1 font-bold">{t('pos.paidFull')}</p>
              <button type="button" className="btn-outline !min-h-10 bg-surface text-sm text-ink" onClick={() => printReceipt(b)}>
                <Printer className="h-4 w-4" aria-hidden="true" /> {t('print.print')}
              </button>
              <button type="button" className="btn-outline !min-h-10 bg-surface text-sm text-ink" onClick={download}>
                <Download className="h-4 w-4" aria-hidden="true" /> {t('pos.downloadInvoice')}
              </button>
            </div>
          )}
          {b.status === 'paid' && Number(b.credited) > 0 && (
            <p className="text-sm font-semibold text-danger">{t('pos.refund.refunded', { amount: formatINR(b.credited) })}</p>
          )}
          {b.status === 'paid' && canRefund && !b.locked && <RefundPanel bill={b} onDone={refresh} />}
          {b.locked && (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Lock className="h-4 w-4" aria-hidden="true" /> {t('pos.yearLocked')}
            </p>
          )}
          {b.status === 'void' && <Alert tone="warn">{t('pos.voidedNote', { reason: b.void_reason })}</Alert>}
        </div>
      )}
    </Dialog>
  );
}
