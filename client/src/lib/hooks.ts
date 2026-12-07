import { useEffect, useRef, useState } from 'react';
import Lenis from 'lenis';

/** View-transition promises reject when a transition is skipped (e.g. the viewport resizes); that is harmless. */
const quiet = (t: unknown) => { const v = t as { ready?: Promise<unknown>; finished?: Promise<unknown>; updateCallbackDone?: Promise<unknown> } | undefined; v?.ready?.catch(() => {}); v?.finished?.catch(() => {}); v?.updateCallbackDone?.catch(() => {}); };

export const prefersReduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Adds `.in` to every `.reveal`, `.wipe` and `.stagger` element once it scrolls into view. */
export function useReveal(deps: unknown[] = []) {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('.reveal:not(.in), .wipe:not(.in), .stagger:not(.in)'));
    if (prefersReduced() || !('IntersectionObserver' in window)) {
      els.forEach((e) => e.classList.add('in'));
      return;
    }
    // Clip-path wipes have zero visible area before they run, so watch their parent instead.
    const targets = new Map<Element, HTMLElement[]>();
    els.forEach((e) => {
      const t = e.classList.contains('wipe') && e.parentElement ? e.parentElement : e;
      targets.set(t, [...(targets.get(t) ?? []), e]);
    });
    const io = new IntersectionObserver(
      (entries) => entries.forEach((en) => {
        if (!en.isIntersecting) return;
        (targets.get(en.target) ?? []).forEach((x) => x.classList.add('in'));
        io.unobserve(en.target);
      }),
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    );
    targets.forEach((_v, t) => io.observe(t));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Lenis smooth scrolling (skipped for reduced-motion users). */
export function useLenis() {
  useEffect(() => {
    if (prefersReduced()) return;
    const lenis = new Lenis({ duration: 1.1, easing: (t: number) => 1 - Math.pow(1 - t, 4) });
    let raf = 0;
    const loop = (t: number) => { lenis.raf(t); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); lenis.destroy(); };
  }, []);
}

export function useCountUp(target: number, ms = 1100) {
  const [v, setV] = useState(prefersReduced() ? target : 0);
  const from = useRef(0);
  useEffect(() => {
    if (prefersReduced()) { setV(target); return; }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      setV(a + (target - a) * e);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export function useScrolled(px = 24) {
  const [s, setS] = useState(false);
  useEffect(() => {
    const on = () => setS(window.scrollY > px);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [px]);
  return s;
}

/** Magnetic hover for buttons: the element leans toward the cursor. */
export function useMagnetic<T extends HTMLElement>(strength = 0.25) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReduced() || !window.matchMedia('(hover: hover)').matches) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * strength}px, ${(e.clientY - r.top - r.height / 2) * strength}px)`;
    };
    const leave = () => { el.style.transform = ''; };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); };
  }, [strength]);
  return ref;
}

/** Runs a DOM update inside a View Transition when the browser supports it. */
export function withViewTransition(update: () => void) {
  const d = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (d.startViewTransition && !prefersReduced()) quiet(d.startViewTransition(update));
  else update();
}
