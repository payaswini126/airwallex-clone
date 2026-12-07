import { syncFetch } from './wsync';
const KEY = 'airflux.workspace';

/** Each browser gets its own sandboxed demo workspace (no sign-up). */
export function workspaceId(): string {
  let id = localStorage.getItem(KEY);
  if (!id || !/^[a-zA-Z0-9-]{8,64}$/.test(id)) {
    id = (crypto.randomUUID?.() ?? `ws-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`).replace(/[^a-zA-Z0-9-]/g, '');
    localStorage.setItem(KEY, id);
  }
  return id;
}

export class ApiError extends Error {
  constructor(message: string, public code: string, public status: number) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await syncFetch(`/api${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', 'x-workspace-id': workspaceId() },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, data.code ?? 'error', res.status);
  return data as T;
}

export type Rate = { currency: string; name: string; flag: string; perUsd: number; decimals: number };
export type Wallet = { currency: string; name: string; flag: string; balance: number; inBase: number; decimals: number };
export type Wallets = { base: string; total: number; wallets: Wallet[] };
export type Tx = {
  id: string; type: 'deposit' | 'convert' | 'payout' | 'card'; description: string; status: 'processing' | 'completed';
  debit_ccy: string | null; debit_amount: number | null; credit_ccy: string | null; credit_amount: number | null;
  rate: number | null; fee: number; fee_ccy: string | null; counterparty: string | null; rail: string | null;
  settles_at: number | null; created_at: number;
};
export type Quote = {
  id: string; sell: string; buy: string; sellAmount: number; buyAmount: number; rate: number; midRate: number;
  spread: number; bankAmount: number; savedVsBank: number; expiresAt: number; available: number;
};
export type Beneficiary = { id: string; name: string; country: string; currency: string; bank: string; account_mask: string; email: string | null };
export type TransferPreview = {
  beneficiary: Beneficiary; sourceCcy: string; deliverCcy: string; deliverAmount: number; rate: number;
  sourceAmount: number; fee: number; totalDebit: number; rail: string; eta: string; available: number;
};
export type Card = { id: string; nickname: string; holder: string; last4: string; currency: string; limit_amount: number; spent: number; status: 'active' | 'frozen'; color: string };
export type Flow = { date: string; in: number; out: number };
