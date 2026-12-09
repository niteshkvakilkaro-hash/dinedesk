import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useReducedMotion } from 'motion/react';

/** Ease-out curve used by the count-up (fast start, gentle stop). */
export function easeOut(p: number): number {
  const x = Math.min(1, Math.max(0, p));
  return 1 - Math.pow(1 - x, 3);
}

/**
 * A number that counts up to `target` when it first shows or changes (about 0.9 s).
 * Straight to the value with reduced motion, so screen readers and tests see the real number.
 */
export function useCountUp(target: number, ms = 900): number {
  const reduce = useReducedMotion();
  const [value, setValue] = useState(reduce ? target : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reduce || typeof requestAnimationFrame === 'undefined') {
      setValue(target);
      return;
    }
    const start = performance.now();
    const base = from.current;
    let frame = 0;
    const step = (now: number) => {
      const p = (now - start) / ms;
      const v = base + (target - base) * easeOut(p);
      setValue(p >= 1 ? target : v);
      if (p < 1) frame = requestAnimationFrame(step);
      else from.current = target;
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, ms, reduce]);
  return value;
}

/** Pointer handler for `.dd-spot`: the soft light follows the pointer over the card. */
export function spotlight(e: PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
}
