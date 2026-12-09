import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, MessageCircle, PlayCircle, X } from 'lucide-react';
import { usePublicConfig, whatsappUrl } from '@/lib/publicConfig';

const KEY = 'mk_exit_seen';
const DAYS = 7;

function seenRecently(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(KEY) ?? 0) < DAYS * 86_400_000;
  } catch {
    return true;
  }
}

/**
 * Before a visitor leaves the NikoBite site (pointer heads for the tabs; a quick flick back up on
 * a phone): one last nudge to see the live demo, try it free or ask on WhatsApp. Once a week.
 */
export function MarketingExitIntent() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const config = usePublicConfig().data;
  const [open, setOpen] = useState(false);
  const quiet = ['/signup', '/demo', '/login', '/forgot-password'].some((p) => pathname.startsWith(p));

  useEffect(() => {
    if (quiet || open || seenRecently()) return undefined;
    const started = Date.now();
    const show = () => {
      if (Date.now() - started < 10_000 || document.querySelector('[role="dialog"]')) return;
      try {
        localStorage.setItem(KEY, String(Date.now()));
      } catch {
        /* ignore */
      }
      setOpen(true);
    };
    const onOut = (e: MouseEvent) => {
      if (!e.relatedTarget && e.clientY <= 4) show();
    };
    let lastY = window.scrollY;
    let lastT = performance.now();
    const onScroll = () => {
      const now = performance.now();
      if (lastY > 1200 && lastY - window.scrollY > 160 && now - lastT < 180 && Date.now() - started > 25_000) show();
      lastY = window.scrollY;
      lastT = now;
    };
    document.addEventListener('mouseout', onOut);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      document.removeEventListener('mouseout', onOut);
      window.removeEventListener('scroll', onScroll);
    };
  }, [quiet, open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;
  const wa = whatsappUrl(config?.support.whatsapp, t('mk.exit.waText'));
  const close = () => setOpen(false);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/60 p-4 backdrop-blur-sm sm:items-center" onClick={close}>
      <div role="dialog" aria-modal="true" aria-labelledby="mk-exit-title" className="mk-exit mk-dark relative w-full max-w-lg overflow-hidden rounded-[2rem] bg-ink p-7 text-white shadow-2xl sm:p-9" onClick={(e) => e.stopPropagation()}>
        <div className="mk-aurora -right-20 -top-24 h-64 w-64 bg-[#c2410c]" aria-hidden="true" />
        <div className="mk-aurora -bottom-28 -left-16 h-56 w-56 bg-[#f2b544] [animation-delay:-5s]" aria-hidden="true" />
        <div className="mk-grain" aria-hidden="true" />
        <button type="button" onClick={close} className="absolute end-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full text-white/80 hover:bg-white/10" aria-label={t('common.close')} autoFocus>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="relative">
          <p className="text-sm font-bold uppercase tracking-wider text-[#f2b544]">{t('mk.exit.eyebrow')}</p>
          <h2 id="mk-exit-title" className="mt-2 text-3xl font-extrabold tracking-tight">{t('mk.exit.title')}</h2>
          <p className="mt-3 text-white/75">{t('mk.exit.text')}</p>
          <div className="mt-7 grid gap-3">
            <Link to="/demo" onClick={close} className="btn-brand mk-shine group justify-center !text-base">
              <PlayCircle className="h-5 w-5" aria-hidden="true" />
              {t('mk.exit.demo')}
            </Link>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Link to="/signup" onClick={close} className="mk-glass inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-bold text-white hover:bg-white/12">
                {t('mk.exit.trial')}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
              </Link>
              {wa && (
                <a href={wa} target="_blank" rel="noopener noreferrer" onClick={close} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#25d366] px-5 font-bold text-[#073b1d]">
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  {t('mk.exit.whatsapp')}
                </a>
              )}
            </div>
          </div>
          <p className="mt-5 text-center text-xs text-white/55">{t('mk.exit.note')}</p>
        </div>
      </div>
    </div>
  );
}
