import { useTranslation } from 'react-i18next';
import { fyPresets } from '@/lib/fy';

/** "FY 2026-27 so far" and "FY 2025-26" quick picks for a date range (April–March). */
export function FyChips({ today, range, onPick }: { today: string; range: { from: string; to: string }; onPick: (r: { from: string; to: string }) => void }) {
  const { t } = useTranslation();
  return (
    <>
      {fyPresets(today).map((p) => (
        <button
          key={p.key}
          type="button"
          aria-pressed={range.from === p.from && range.to === p.to}
          onClick={() => onPick({ from: p.from, to: p.to })}
          className="rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white"
        >
          {t(`fy.${p.key}`, { fy: p.fy })}
        </button>
      ))}
    </>
  );
}
