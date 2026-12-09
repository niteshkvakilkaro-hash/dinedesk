import type { ThemeMotion } from '../types';

// Subtle and premium: transform / opacity only, cubic-bezier(0.16, 1, 0.3, 1).
export const motion: ThemeMotion = {
  ease: [0.16, 1, 0.3, 1],
  duration: { fast: 0.3, base: 0.6, slow: 0.9 },
  stagger: 0.06,
  personality: [
    "Gold double-line dividers draw in; arched (jharokha) photos; slow cinematic hero zoom",
    "Headlines rise line by line; content fades up as you scroll",
    "Soft photo zoom on reveal and on hover",
  ],
};
