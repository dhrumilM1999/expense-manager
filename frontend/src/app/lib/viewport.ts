import { useEffect, useState } from 'react';

/**
 * Phone helpers, mostly for iPhone Safari.
 *
 * useLockScroll — stop the page behind a sheet/menu from scrolling while it is open.
 * Several can be open at once (menu + sheet), so it counts locks.
 */
let locks = 0;
export function useLockScroll(active: boolean) {
  useEffect(() => {
    if (!active) return;
    locks += 1;
    const html = document.documentElement;
    html.style.overflow = 'hidden';
    return () => {
      locks -= 1;
      if (locks === 0) html.style.overflow = '';
    };
  }, [active]);
}

/**
 * useKeyboardInset — how much of the screen the on-screen keyboard covers.
 * iPhone Safari doesn't shrink the page when the keyboard opens, so a sheet pinned to the bottom
 * ends up behind it. Lift the sheet by `bottom` and cap it at `maxHeight` to keep Save visible.
 */
export function useKeyboardInset(active: boolean) {
  const [state, setState] = useState<{ bottom: number; maxHeight: number | null }>({ bottom: 0, maxHeight: null });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv) return;
    const update = () => {
      const covered = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      // Ignore small differences (toolbar showing/hiding); only a keyboard is this tall.
      const bottom = covered > 120 ? covered : 0;
      setState({ bottom, maxHeight: bottom ? vv.height - 12 : null });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update); };
  }, [active]);
  return state;
}
