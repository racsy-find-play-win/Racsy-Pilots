/** Changing the host PIN over HTTP, with the database replaced by a few canned answers. */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { issueToken, readToken } from './auth';
import { handle } from './index';

const KEY = 'test-service-key';
const BAR = { id: 'v-charlies', slug: 'charlies', name: "Charlie's", storage_prefix: 'charlies', branding: {}, timezone: 'America/Denver' };
let pin = '1111';
let version = 3;
let failures = 0;
let attempts: { ok: boolean }[] = [];

const answer = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(body === null ? null : JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json', ...headers } });

vi.stubGlobal('Deno', { env: { get: (k: string) => (k === 'SUPABASE_URL' ? 'http://db.test' : k === 'SUPABASE_SERVICE_ROLE_KEY' ? KEY : undefined) } });
vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const sent = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
  if (url.pathname.endsWith('/venues')) return answer([BAR]);
  if (url.pathname.endsWith('/rpc/pin_version')) return answer(version);
  if (url.pathname.endsWith('/rpc/change_host_pin')) {
    if (sent.p_current !== pin) return answer(null, {});
    pin = sent.p_new;
    return answer(++version);
  }
  if (url.pathname.endsWith('/host_login_attempts')) {
    if (init?.method === 'POST') attempts.push(sent);
    return answer([], { 'Content-Range': `*/${failures}` });
  }
  throw new Error(`Unexpected request: ${url}`);
});
afterAll(() => vi.unstubAllGlobals());

const change = async (body: unknown, token?: string) => {
  const res = await handle(
    new Request('http://x/functions/v1/racsy/charlies/host-pin', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) }),
  );
  return { status: res.status, body: await res.json() };
};
const signedIn = async () => (await issueToken(KEY, BAR.id, version)).token;

beforeEach(() => {
  pin = '1111';
  version = 3;
  failures = 0;
  attempts = [];
});

describe('POST /racsy/<bar>/host-pin', () => {
  it('needs a signed-in host', async () => {
    expect((await change({ current: '1111', next: '2222' })).status).toBe(401);
    const other = (await issueToken(KEY, 'v-other-bar', 3)).token;
    expect((await change({ current: '1111', next: '2222' }, other)).status).toBe(401);
    expect(pin).toBe('1111');
  });

  it('saves the new PIN, keeps this device in and signs the old session out', async () => {
    const old = await signedIn();
    const res = await change({ current: '1111', next: '2222' }, old);
    expect(res.status).toBe(200);
    expect(pin).toBe('2222');
    expect(await readToken(KEY, res.body.token)).toMatchObject({ v: BAR.id, pv: 4 });
    expect((await change({ current: '2222', next: '3333' }, old)).status).toBe(401);
    expect((await change({ current: '2222', next: '3333' }, res.body.token)).status).toBe(200);
  });

  it('refuses a wrong current PIN without signing the host out, and counts it', async () => {
    const res = await change({ current: '9999', next: '2222' }, await signedIn());
    expect(res).toEqual({ status: 403, body: { error: 'That isn’t the current PIN', code: 'WRONG_PIN' } });
    expect(attempts).toMatchObject([{ ok: false }]);
    expect(pin).toBe('1111');
  });

  it('refuses a PIN that is too short, and stops after too many wrong ones', async () => {
    expect((await change({ current: '1111', next: '22' }, await signedIn())).status).toBe(400);
    failures = 8;
    expect((await change({ current: '1111', next: '2222' }, await signedIn())).status).toBe(429);
    expect(pin).toBe('1111');
  });
});
