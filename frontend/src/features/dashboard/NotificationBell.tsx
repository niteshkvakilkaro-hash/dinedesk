import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BedDouble, Bell, CalendarCheck, ConciergeBell, PartyPopper, ShoppingBag, type LucideIcon } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface FeedItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  url: string;
  read: boolean;
  created_at: string | null;
}

interface Feed { items: FeedItem[]; unread: number }

const ICONS: Record<string, LucideIcon> = { order: ShoppingBag, reservation: CalendarCheck, room_request: ConciergeBell, banquet: PartyPopper };

/** "5 min ago", "yesterday" in the reader's language (pure, for tests). */
export function ago(iso: string | null, now: number, lang: string): string {
  if (!iso) return '';
  const secs = Math.round((new Date(iso).getTime() - now) / 1000);
  const fmt = new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'short' });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [unit, size] of steps) if (Math.abs(secs) >= size) return fmt.format(Math.round(secs / size), unit);
  return fmt.format(0, 'minute');
}

/**
 * The header bell: this person's latest staff alerts (new orders, table bookings, stays,
 * banquet enquiries, room requests) with an unread count. Opening it marks them seen.
 */
export function NotificationBell({ enabled }: { enabled: boolean }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { data } = useQuery({
    queryKey: ['notification-feed'],
    queryFn: async () => (await api.get<Feed>('/tenant/alerts/feed')).data,
    enabled,
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
  const unread = data?.unread ?? 0;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    // The list keeps its unread dots while open; the count clears straight away.
    if (next && unread > 0) {
      qc.setQueryData<Feed>(['notification-feed'], (f) => (f ? { ...f, unread: 0 } : f));
      void api.post('/tenant/alerts/feed/read').catch(() => undefined);
    }
    if (!next) void qc.invalidateQueries({ queryKey: ['notification-feed'] });
  };

  if (!enabled) return null;
  const items = data?.items ?? [];
  const now = Date.now();

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        className="btn-ghost relative !min-h-10 !px-2.5"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={unread ? t('bell.unread', { count: unread }) : t('bell.title')}
        title={t('bell.title')}
        onClick={toggle}
      >
        <Bell className={`h-5 w-5 ${unread ? 'dd-bell-ring' : ''}`} aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold leading-[18px] text-white ring-2 ring-paper tabular-nums" aria-hidden="true">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-2xl border border-line bg-surface shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96" role="dialog" aria-label={t('bell.title')}>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-bold">{t('bell.title')}</p>
            <span className="text-xs text-muted">{t('bell.hint')}</span>
          </div>
          {items.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-ink/5 text-muted"><Bell className="h-5 w-5" aria-hidden="true" /></span>
              <p className="mt-3 text-sm font-semibold">{t('bell.empty')}</p>
              <p className="mt-1 text-xs text-muted">{t('bell.emptyHint')}</p>
            </div>
          ) : (
            <ul className="max-h-[min(70vh,28rem)] divide-y divide-line overflow-y-auto">
              {items.map((n) => {
                const Icon = ICONS[n.kind] ?? BedDouble;
                return (
                  <li key={n.id}>
                    <Link to={n.url} onClick={() => setOpen(false)} className={`flex items-start gap-3 px-4 py-3 transition-colors hover:bg-ink/5 ${n.read ? '' : 'bg-brand/5'}`}>
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${n.read ? 'bg-ink/5 text-muted' : 'bg-brand/15 text-brand'}`}>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{n.title}</span>
                          <span className="shrink-0 text-[11px] text-muted">{ago(n.created_at, now, i18n.language)}</span>
                        </span>
                        {n.body && <span className="mt-0.5 block truncate text-xs text-muted">{n.body}</span>}
                      </span>
                      {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand" aria-label={t('bell.new')} />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
