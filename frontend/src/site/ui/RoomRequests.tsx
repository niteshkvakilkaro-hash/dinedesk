import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AlarmClock, Bath, BedDouble, BedSingle, CheckCircle2, Droplets, Layers, LogOut, MessageSquareText, Shirt, Sparkles, Wrench, type LucideIcon } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { telHref } from '../data';
import type { SiteData } from '../types';
import { SiteDialog } from '../order/skin';

/** What a guest can ask for from the room (same list as the backend's RoomRequest::TYPES). */
export const ROOM_REQUESTS: { type: string; icon: LucideIcon }[] = [
  { type: 'housekeeping', icon: Sparkles },
  { type: 'towels', icon: Bath },
  { type: 'water', icon: Droplets },
  { type: 'toiletries', icon: BedDouble },
  { type: 'laundry', icon: Shirt },
  { type: 'maintenance', icon: Wrench },
  { type: 'pillow', icon: BedSingle },
  { type: 'blanket', icon: Layers },
  { type: 'wakeup', icon: AlarmClock },
  { type: 'checkout', icon: LogOut },
  { type: 'other', icon: MessageSquareText },
];

/**
 * "Room requests" sheet from the room's QR: one tap sends towels, cleaning, water… to the front
 * desk (their phones ring); what is already on the way shows a tick.
 */
export function RoomRequestsSheet({ site, token, number, open, onClose }: { site: SiteData; token: string; number: string; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const key = ['site', 'room-requests', token];
  const status = useQuery({
    queryKey: key,
    queryFn: async () => (await api.get<{ open: string[] }>(`/site/hotel/rooms/${token}/requests`)).data,
    enabled: open,
    refetchInterval: open ? 20_000 : false,
  });
  const [note, setNote] = useState('');
  const [other, setOther] = useState(false);
  const [wake, setWake] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const send = useMutation<{ data: { open: string[] } }, ApiError, { type: string; note?: string }>({
    mutationFn: (body) => api.post(`/site/hotel/rooms/${token}/requests`, body),
    onSuccess: (res, body) => {
      qc.setQueryData(key, res.data);
      setSent(body.type);
      setOther(false);
      setWake(null);
      setNote('');
    },
  });
  const openTypes = status.data?.open ?? [];

  return (
    <SiteDialog open={open} onClose={onClose} title={t('site.roomReq.title', { number })}>
      <p className="s-muted text-sm">{t('site.roomReq.lead')}</p>
      <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {ROOM_REQUESTS.map(({ type, icon: Icon }, i) => {
          const pending = openTypes.includes(type);
          return (
            <li key={type} className="s-pair" style={{ ['--i' as string]: i }}>
              <button
                type="button"
                className={`s-chip flex h-full min-h-20 w-full flex-col items-center justify-center gap-1.5 p-3 text-center text-sm font-semibold ${pending ? '!border-[#1f8a4c] !text-[#1f8a4c]' : ''}`}
                disabled={send.isPending}
                aria-pressed={pending}
                onClick={() => (type === 'other' ? (setWake(null), setOther(true)) : type === 'wakeup' ? (setOther(false), setWake('07:00')) : send.mutate({ type }))}
              >
                {pending ? <CheckCircle2 className="h-6 w-6" aria-hidden="true" /> : <Icon className="h-6 w-6" aria-hidden="true" />}
                {t(`site.roomReq.types.${type}`)}
              </button>
            </li>
          );
        })}
      </ul>
      {wake !== null && (
        <form className="mt-4 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (wake) send.mutate({ type: 'wakeup', note: wake }); }}>
          <label className="min-w-0 flex-1">
            <span className="text-sm font-semibold">{t('site.roomReq.wakeAt')}</span>
            <input type="time" value={wake} onChange={(e) => setWake(e.target.value)} className="s-input mt-1 w-full" required autoFocus />
          </label>
          <button type="submit" className="s-btn s-btn-primary" disabled={!wake || send.isPending}>{t('site.roomReq.send')}</button>
        </form>
      )}
      {other && (
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) send.mutate({ type: 'other', note: note.trim() }); }}>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className="s-input min-w-0 flex-1" placeholder={t('site.roomReq.otherPlaceholder')} aria-label={t('site.roomReq.otherPlaceholder')} autoFocus />
          <button type="submit" className="s-btn s-btn-primary" disabled={!note.trim() || send.isPending}>{t('site.roomReq.send')}</button>
        </form>
      )}
      <p className="mt-4 min-h-5 text-sm font-semibold" role="status">
        {send.isError ? <span className="text-[#b91c1c]">{send.error.message}</span> : sent ? t('site.roomReq.sent', { what: t(`site.roomReq.types.${sent}`) }) : null}
      </p>
      {site.content.contact.phone && (
        <a href={telHref(site.content.contact.phone)} className="s-small mt-2 inline-flex min-h-10 items-center font-semibold underline">
          {t('site.room.callReception')}
        </a>
      )}
    </SiteDialog>
  );
}
