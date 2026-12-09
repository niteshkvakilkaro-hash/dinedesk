import type { ThemeStyle, ThemeTokens } from '../types';

/**
 * Haveli Royal — royal Indian luxury: deep burgundy, antique gold, warm cream and ivory, charcoal ink.
 * Gold is a fill / divider colour only — never small text on cream; gold-coloured text uses "gold-ink".
 * Contrast: ink on cream 16.0:1, muted on cream 6.9:1, ivory on burgundy 14.1:1, ink on gold 7.6:1,
 * gold-ink on cream 5.3:1.
 */
export const tokens: ThemeTokens = {
  colors: {
    bg: '#F6F0E6',
    surface: '#FFFDF8',
    surface2: '#EFE5D4',
    text: '#171717',
    muted: '#5E5148',
    primary: '#481C25',
    onPrimary: '#FFFDF8',
    link: '#481C25',
    accent: '#C6A15B',
    onAccent: '#171717',
    line: '#E4D6C0',
    overlay: '#1E0C10',
    extra: { 'gold-ink': '#7A5C22', burgundy: '#481C25', 'burgundy-deep': '#2E1017', gold: '#C6A15B' },
  },
  fonts: {
    display: "'Playfair Display', 'Rozha One', Georgia, serif",
    body: "'Mukta', ui-sans-serif, system-ui, sans-serif",
  },
  accentRole: 'fill',
  radius: { card: '22px', button: '999px', input: '12px' },
  heading: { transform: 'none', tracking: '-0.015em', weight: 700 },
};

export const style: ThemeStyle = { dark: false, hero: 'royal', card: 'flat', imageMask: 'arch', playful: false };
