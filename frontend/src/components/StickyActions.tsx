import { useTranslation } from 'react-i18next';
import { Spinner } from '@/components/ui';

/**
 * Save / cancel that stay at the bottom of the screen while a long form has unsaved changes,
 * so nobody scrolls back to find the button. Put it inside the <form> (Save submits it).
 */
export function StickyActions({ show, busy, onCancel, saveLabel }: { show: boolean; busy?: boolean; onCancel?: () => void; saveLabel?: string }) {
  const { t } = useTranslation();
  return (
    <div
      className={`sticky bottom-0 z-20 -mx-1 flex flex-wrap items-center justify-end gap-2 rounded-t-2xl border border-b-0 border-line bg-surface/95 px-4 py-3 shadow-[0_-8px_24px_rgba(0,0,0,0.06)] backdrop-blur transition-all ${show ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0'}`}
      aria-hidden={!show}
    >
      <span className="mr-auto text-sm font-semibold text-muted" role="status">{show ? t('common.unsaved') : ''}</span>
      {onCancel && (
        <button type="button" className="btn-ghost !min-h-10" onClick={onCancel} disabled={busy} tabIndex={show ? 0 : -1}>
          {t('common.cancel')}
        </button>
      )}
      <button type="submit" className="btn-primary !min-h-10" disabled={busy || !show} tabIndex={show ? 0 : -1}>
        {busy ? <Spinner /> : saveLabel ?? t('common.save')}
      </button>
    </div>
  );
}
