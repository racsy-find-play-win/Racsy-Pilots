/**
 * Runs the real migration against an in-process Postgres (PGlite) with
 * Supabase-like roles, and checks the security rules: the public can read
 * results but can never write, and private tables are invisible.
 */
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const dir = join(__dirname, 'migrations');
let db: PGlite;

async function as(role: string | null, sql: string) {
  try {
    if (role) await db.exec(`set role ${role}`);
    return (await db.query(sql)).rows;
  } catch (e) {
    return `ERR: ${(e as Error).message}`;
  } finally {
    await db.exec('reset role');
  }
}

const T = '10000000-0000-0000-0000-000000000001';
const A = '00000000-0000-0000-0000-000000000001';
const B = '00000000-0000-0000-0000-000000000002';

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    -- Like a new Supabase project: no table access granted to the API roles by default.
    revoke all on schema public from public;
    create publication supabase_realtime;
    -- Supabase's storage table, which the venue migrations add picture buckets to.
    create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create schema extensions;`);
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, f), 'utf8'));
  }
  await db.exec(`
    insert into players(id, display_name, name_key) values ('${A}','A','a'),('${B}','B','b');
    insert into tournaments(id,date,name) values ('${T}','2026-10-22','T');
    insert into host_login_attempts(ip, ok) values ('1.2.3.4', false);`);
}, 60_000);

describe('migration', () => {
  it('publishes live tables for realtime', async () => {
    const rows = (await as(null, `select schemaname || '.' || tablename as t from pg_publication_tables order by 1`)) as { t: string }[];
    const live = ['entrants', 'tournament_events', 'tournaments'];
    expect(rows.map((r) => r.t)).toEqual(['buddies', 'public', 'velvetbanjo'].flatMap((s) => live.map((t) => `${s}.${t}`)));
  });

  it('lets the public read results', async () => {
    expect(await as('anon', `select display_name from players order by 1`)).toEqual([{ display_name: 'A' }, { display_name: 'B' }]);
    expect(await as('anon', `select name from tournaments`)).toEqual([{ name: 'T' }]);
  });

  it('hides private tables from the public', async () => {
    for (const table of ['host_login_attempts', 'checkin_attempts']) {
      const res = await as('anon', `select * from ${table}`);
      expect(res === 'ERR: permission denied for table ' + table || (Array.isArray(res) && res.length === 0)).toBe(true);
    }
  });

  it('blocks all public writes', async () => {
    expect(await as('anon', `insert into players(display_name,name_key) values ('x','x')`)).toMatch(/^ERR/);
    expect(await as('anon', `update tournaments set name='hacked'`)).toMatch(/^ERR/);
    expect(await as('anon', `delete from players`)).toMatch(/^ERR/);
    expect(await as('anon', `insert into host_login_attempts(ip, ok) values ('x', true)`)).toMatch(/^ERR/);
    expect(await as('anon', `select write_events('${T}',0,0,'[]')`)).toMatch(/^ERR/);
    expect(await as('authenticated', `insert into tournament_events values ('${T}', 0, '{}', now())`)).toMatch(/^ERR/);
    expect(await as(null, `select name from tournaments`)).toEqual([{ name: 'T' }]);
  });

  it('writes events atomically with a stale check', async () => {
    const events = `'[{"type":"result","matchId":"W1-1","winner":"a"},{"type":"withdraw","player":"b"}]'`;
    expect(await as('service_role', `select write_events('${T}',0,0,${events}) as n`)).toEqual([{ n: 2 }]);
    expect(await as('service_role', `select write_events('${T}',0,2,'[]')`)).toMatch(/STALE/);
    expect(await as('service_role', `select write_events('${T}',2,1,'[]') as n`)).toEqual([{ n: 1 }]);
    expect(await as('anon', `select seq, event->>'matchId' as m from tournament_events`)).toEqual([{ seq: 0, m: 'W1-1' }]);
  });

  it('keeps a paid mark on entrants that only the server can change', async () => {
    const V = `(select id from racsy.venues where slug = 'charlies')`;
    const P = '00000000-0000-0000-0000-0000000000f1';
    const N = '10000000-0000-0000-0000-0000000000f1';
    await db.exec(`
      insert into racsy.players(id, venue_id, display_name, name_key) values ('${P}', ${V}, 'Paid Test', 'paidtest');
      insert into racsy.tournaments(id, venue_id, date, name) values ('${N}', ${V}, '2027-01-13', 'Paid test');
      insert into racsy.entrants(tournament_id, venue_id, player_id, seed) values ('${N}', ${V}, '${P}', 1);`);
    expect(await as('anon', `select paid from racsy.entrants where player_id = '${P}'`)).toEqual([{ paid: false }]);
    expect(await as('anon', `update racsy.entrants set paid = true where player_id = '${P}'`)).toMatch(/^ERR/);
    expect(await as('service_role', `update racsy.entrants set paid = true where player_id = '${P}'`)).toEqual([]);
    expect(await as('anon', `select paid from racsy.entrants where player_id = '${P}'`)).toEqual([{ paid: true }]);
  });

  it('changes a host PIN only with the current one, and only from the server', async () => {
    const change = (slug: string, cur: string, next: string) => `select racsy.change_host_pin('${slug}', '${cur}', '${next}') as v`;
    const check = (slug: string, pin: string) => as('service_role', `select pin_version from racsy.check_host_pin('${slug}', '${pin}')`);
    await db.exec(`select racsy.set_host_pin('charlies', '1111'); select racsy.set_host_pin('velvetbanjo', '1111');`);
    const [{ pin_version: before }] = (await check('charlies', '1111')) as { pin_version: number }[];

    expect(await as('anon', change('charlies', '1111', '2222'))).toMatch(/^ERR/);
    expect(await as('authenticated', change('charlies', '1111', '2222'))).toMatch(/^ERR/);
    expect(await as('service_role', change('charlies', '9999', '2222'))).toEqual([{ v: null }]);
    expect(await as('service_role', change('charlies', '1111', '22'))).toMatch(/4 to 12 digits/);
    expect(await check('charlies', '1111')).toEqual([{ pin_version: before }]);

    expect(await as('service_role', change('charlies', '1111', '2222'))).toEqual([{ v: before + 1 }]);
    expect(await check('charlies', '1111')).toEqual([]);
    expect(await check('charlies', '2222')).toEqual([{ pin_version: before + 1 }]);
    // The other bar had the same PIN and keeps it.
    expect(await check('velvetbanjo', '1111')).toHaveLength(1);
  });

  it('stores player pictures safely', async () => {
    expect(await as('service_role', `update players set avatar = 'px:4' where id = '${A}'`)).toEqual([]);
    expect(await as('service_role', `update players set avatar = 'https://x.supabase.co/a.jpg' where id = '${A}'`)).toEqual([]);
    expect(await as('service_role', `update players set avatar = 'javascript:alert(1)' where id = '${A}'`)).toMatch(/check constraint/);
    expect(await as('anon', `update players set avatar = 'px:1' where id = '${A}'`)).toMatch(/^ERR/);
    expect(await as('anon', `select avatar from players where id = '${A}'`)).toEqual([{ avatar: 'https://x.supabase.co/a.jpg' }]);
  });

  it('replaces matches', async () => {
    const rows = JSON.stringify([{ match_id: 'W1-1', bracket: 'W', round: 1, winner_id: A, loser_id: B, kind: 'normal', seq: 1 }]);
    await as('service_role', `select replace_matches('${T}','${rows}')`);
    await as('service_role', `select replace_matches('${T}','${rows}')`);
    expect(await as('anon', `select match_id, winner_id, loser_id from matches`)).toEqual([{ match_id: 'W1-1', winner_id: A, loser_id: B }]);
  });

  it('lets only the server run the venue write functions', async () => {
    for (const schema of ['buddies', 'velvetbanjo']) {
      for (const role of ['anon', 'authenticated']) {
        expect(await as(role, `select ${schema}.write_events('${T}',0,0,'[]')`)).toMatch(/permission denied/);
        expect(await as(role, `select ${schema}.replace_matches('${T}','[]')`)).toMatch(/permission denied/);
      }
    }
  });

  it('lists every bar on the all-bars board', async () => {
    expect(await as(null, `select schema_name from pilots_venues order by sort`)).toEqual([
      { schema_name: 'public' }, { schema_name: 'buddies' }, { schema_name: 'velvetbanjo' },
    ]);
  });
});
