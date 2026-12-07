/**
 * wsync client: a drop-in for fetch('/api/...') that keeps this browser's demo data
 * consistent across serverless instances (see server/src/wsync.ts).
 */
const KEY = 'airflux.wsync';
type State = { tag: string | null; snap: unknown };
let state: State = (() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') ?? { tag: null, snap: null }; } catch { return { tag: null, snap: null }; } })();
const save = (s: State) => { state = s; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* quota: keep in memory */ } };

let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const p = queue.then(fn, fn);
  queue = p.catch(() => undefined);
  return p;
}

function headersOf(init: RequestInit): Record<string, string> {
  const h: Record<string, string> = {};
  new Headers(init.headers).forEach((v, k) => { h[k] = v; });
  return h;
}

async function envelope(url: string, init: RequestInit): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  let body: unknown;
  if (typeof init.body === 'string' && init.body) { try { body = JSON.parse(init.body); } catch { body = init.body; } }
  const res = await fetch('/api/__run', {
    method: 'POST',
    headers: { ...headersOf(init), 'content-type': 'application/json' },
    body: JSON.stringify({ method, url, body, tag: state.tag, snap: state.snap }),
  });
  if (!res.ok) return res;
  const env = (await res.json()) as { status: number; contentType: string; body: string; tag: string | null; snap: unknown };
  if (env.tag && env.snap) save({ tag: env.tag, snap: env.snap });
  const nullBody = env.status === 204 || env.status === 304 || env.body === '';
  return new Response(nullBody ? null : env.body, { status: env.status, headers: env.contentType ? { 'content-type': env.contentType } : {} });
}

/** fetch() for same-origin /api URLs. */
export async function syncFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  if (method === 'GET' && state.tag) {
    const h = headersOf(init);
    h['x-ws-tag'] = state.tag;
    const res = await fetch(url, { ...init, headers: h });
    if (res.headers.get('x-ws-stale') !== '1') return res;
    await res.arrayBuffer().catch(() => undefined); // drain it so the connection is released
  }
  // Writes, first contact and stale instances all go through the envelope, one at a time.
  return serial(() => envelope(url, init));
}
