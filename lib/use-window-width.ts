import { useEffect, useLayoutEffect, useState } from 'react';

// useLayoutEffect warns during server rendering; it only matters in the browser.
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Viewport width for responsive inline styles.
 *
 * Starts at a constant so the server render and the first client render agree
 * (no hydration mismatch), then reads the real width in a layout effect, which
 * runs before the browser paints. With a plain useEffect the first frame was
 * painted at the phone layout and then re-laid out at full width, a visible
 * jump on every client-side navigation.
 */
export function useWindowWidth(initial = 400): number {
  const [width, setWidth] = useState(initial);
  useIsomorphicLayoutEffect(() => {
    const update = () => setWidth(window.innerWidth);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return width;
}
