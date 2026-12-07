import { useEffect, useRef } from 'react';
import { prefersReduced } from '../lib/hooks';

type V3 = [number, number, number];
const CITIES: { name: string; lat: number; lon: number; ccy: string }[] = [
  { name: 'London', lat: 51.5, lon: -0.12, ccy: '£' },
  { name: 'New York', lat: 40.7, lon: -74, ccy: '$' },
  { name: 'San Francisco', lat: 37.77, lon: -122.4, ccy: '$' },
  { name: 'Berlin', lat: 52.52, lon: 13.4, ccy: '€' },
  { name: 'Mumbai', lat: 19.07, lon: 72.87, ccy: '₹' },
  { name: 'Bengaluru', lat: 12.97, lon: 77.59, ccy: '₹' },
  { name: 'Singapore', lat: 1.29, lon: 103.85, ccy: 'S$' },
  { name: 'Hong Kong', lat: 22.3, lon: 114.17, ccy: 'HK$' },
  { name: 'Tokyo', lat: 35.68, lon: 139.69, ccy: '¥' },
  { name: 'Sydney', lat: -33.87, lon: 151.2, ccy: 'A$' },
  { name: 'Dubai', lat: 25.2, lon: 55.27, ccy: 'AED' },
  { name: 'Toronto', lat: 43.65, lon: -79.38, ccy: 'C$' },
];
const COLORS = ['#d7ff3a', '#b9a8ff', '#ff8a3d', '#7fb4ff', '#9ff0c8'];

const toV = (lat: number, lon: number): V3 => {
  const p = (lat * Math.PI) / 180, l = (lon * Math.PI) / 180;
  return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)];
};
function slerp(a: V3, b: V3, t: number): V3 {
  const d = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const w = Math.acos(d);
  if (w < 1e-4) return a;
  const s = Math.sin(w), k1 = Math.sin((1 - t) * w) / s, k2 = Math.sin(t * w) / s;
  return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
}

type Arc = { a: number; b: number; t: number; speed: number; color: string };

export default function Globe({ onRoute, onHover }: { onRoute?: (from: string, to: string) => void; onHover?: (lat: number, lon: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cb = useRef({ onRoute, onHover });
  cb.current = { onRoute, onHover };

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const reduced = prefersReduced();
    let w = 0, h = 0, dpr = 1, R = 0;
    const mobile = window.innerWidth < 700;
    const N = mobile ? 900 : 1800;
    const dots: V3[] = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = golden * i;
      dots.push([Math.cos(th) * r, y, Math.sin(th) * r]);
    }
    const cities = CITIES.map((c) => toV(c.lat, c.lon));
    let yaw = -1.2, tilt = 0.32, targetTilt = 0.32, vel = reduced ? 0 : 0.0035, boost = 0, scrollScale = 1;
    let dragging = false, moved = 0, lastX = 0;
    const arcs: Arc[] = [];
    const spawn = (a?: number, color?: string) => {
      const from = a ?? Math.floor(Math.random() * cities.length);
      let to = Math.floor(Math.random() * cities.length);
      if (to === from) to = (to + 3) % cities.length;
      arcs.push({ a: from, b: to, t: 0, speed: 0.006 + Math.random() * 0.006, color: color ?? COLORS[Math.floor(Math.random() * COLORS.length)] });
      return to;
    };
    for (let i = 0; i < 5; i++) { spawn(); arcs[i].t = Math.random(); }

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      R = Math.min(w, h) * (mobile ? 0.42 : 0.4);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const project = (v: V3): [number, number, number] => {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const x1 = v[0] * cy + v[2] * sy, z1 = -v[0] * sy + v[2] * cy;
      const ct = Math.cos(tilt), st = Math.sin(tilt);
      const y2 = v[1] * ct - z1 * st, z2 = v[1] * st + z1 * ct;
      const s = R * scrollScale;
      return [w / 2 + x1 * s, h / 2 - y2 * s, z2];
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const s = R * scrollScale;
      // halo
      const g = ctx.createRadialGradient(w / 2, h / 2, s * 0.6, w / 2, h / 2, s * 1.45);
      g.addColorStop(0, 'rgba(185,168,255,0.20)'); g.addColorStop(1, 'rgba(185,168,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.beginPath(); ctx.arc(w / 2, h / 2, s, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20,22,32,0.85)'; ctx.fill();
      ctx.strokeStyle = 'rgba(215,255,58,0.25)'; ctx.lineWidth = 1; ctx.stroke();
      // dots
      for (const d of dots) {
        const [x, y, z] = project(d);
        if (z < -0.15) continue;
        const a = 0.18 + 0.8 * Math.max(0, z);
        ctx.fillStyle = `rgba(232,236,255,${a.toFixed(3)})`;
        const r = 0.8 + 1.4 * Math.max(0, z);
        ctx.fillRect(x - r / 2, y - r / 2, r, r);
      }
      // arcs
      ctx.font = '600 12px "JetBrains Mono", monospace';
      for (const arc of arcs) {
        const A = cities[arc.a], B = cities[arc.b];
        const head = Math.min(1, arc.t), tail = Math.max(0, arc.t - 0.45);
        const fade = arc.t > 1 ? Math.max(0, 1 - (arc.t - 1) * 3) : 1;
        ctx.beginPath();
        let started = false;
        for (let k = 0; k <= 28; k++) {
          const u = tail + ((head - tail) * k) / 28;
          const p = slerp(A, B, u), lift = 1 + 0.32 * Math.sin(Math.PI * u);
          const [x, y, z] = project([p[0] * lift, p[1] * lift, p[2] * lift]);
          if (z < -0.25) { started = false; continue; }
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = arc.color; ctx.globalAlpha = 0.85 * fade; ctx.lineWidth = 2; ctx.stroke();
        if (arc.t <= 1) {
          const p = slerp(A, B, head), lift = 1 + 0.32 * Math.sin(Math.PI * head);
          const [x, y, z] = project([p[0] * lift, p[1] * lift, p[2] * lift]);
          if (z > -0.25) {
            ctx.globalAlpha = 1;
            ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fillStyle = arc.color; ctx.fill();
            ctx.fillStyle = '#0d0e12'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            const sym = CITIES[arc.b].ccy;
            ctx.fillText(sym.length > 2 ? sym[0] : sym, x, y + 0.5);
          }
        }
        ctx.globalAlpha = 1;
      }
      // cities
      CITIES.forEach((c, i) => {
        const [x, y, z] = project(cities[i]);
        if (z < 0) return;
        ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#d7ff3a'; ctx.fill();
        if (!mobile && z > 0.35) {
          ctx.fillStyle = 'rgba(232,236,255,0.75)'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.font = '500 10px "JetBrains Mono", monospace';
          ctx.fillText(c.name.toUpperCase(), x + 7, y);
        }
      });
    };

    let raf = 0, visible = true, last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(48, now - last) / 16.67; last = now;
      if (!dragging) { yaw += (vel + boost) * dt; vel += ((reduced ? 0 : 0.0035) - vel) * 0.02 * dt; }
      boost *= Math.pow(0.94, dt);
      tilt += (targetTilt - tilt) * 0.06 * dt;
      for (const a of arcs) a.t += a.speed * dt;
      for (let i = arcs.length - 1; i >= 0; i--) if (arcs[i].t > 1.35) arcs.splice(i, 1);
      if (arcs.length < (mobile ? 4 : 7) && Math.random() < 0.03 * dt) spawn();
      draw();
      raf = visible ? requestAnimationFrame(loop) : 0;
    };
    if (reduced) draw(); else raf = requestAnimationFrame(loop);

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !raf && !reduced) { last = performance.now(); raf = requestAnimationFrame(loop); }
    });
    io.observe(canvas);

    const down = (e: PointerEvent) => { dragging = true; moved = 0; lastX = e.clientX; canvas.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5, ny = (e.clientY - r.top) / r.height - 0.5;
      targetTilt = 0.32 + ny * 0.6;
      cb.current.onHover?.(Number((-ny * 120).toFixed(2)), Number((nx * 360).toFixed(2)));
      if (dragging) {
        const dx = e.clientX - lastX; lastX = e.clientX; moved += Math.abs(dx);
        yaw += dx * 0.006; vel = dx * 0.006;
        if (reduced) draw();
      }
    };
    const up = (e: PointerEvent) => {
      dragging = false;
      if (moved < 6) {
        // click = route a payment from the city closest to the pointer
        const r = canvas.getBoundingClientRect();
        const px = e.clientX - r.left, py = e.clientY - r.top;
        let best = 0, bd = Infinity;
        cities.forEach((c, i) => { const [x, y, z] = project(c); const d = (x - px) ** 2 + (y - py) ** 2 - z * 4000; if (d < bd) { bd = d; best = i; } });
        const to = spawn(best, '#d7ff3a');
        arcs[arcs.length - 1].speed = 0.014;
        cb.current.onRoute?.(CITIES[best].name, CITIES[to].name);
        if (reduced) { arcs[arcs.length - 1].t = 0.9; draw(); }
      }
    };
    const scroll = () => {
      const y = window.scrollY;
      scrollScale = Math.max(0.78, 1 - y / 2600);
      boost = Math.min(0.05, boost + 0.004);
      if (reduced) draw();
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', () => { dragging = false; });
    window.addEventListener('scroll', scroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up);
      window.removeEventListener('scroll', scroll);
    };
  }, []);

  return <canvas ref={ref} className="globe" role="img" aria-label="Interactive globe: payments fly between 12 cities. Drag to spin, click a city to send a payment." />;
}
