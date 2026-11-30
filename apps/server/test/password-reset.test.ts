import { describe, expect, it } from 'vitest';
import { H, setup } from './helpers.ts';

const cookieOf = (r: { cookies: { name: string; value: string }[] }) => r.cookies.find((c) => c.name === 'jm_session')?.value;
const lastMail = (db: import('../src/db/index.ts').Db, to: string) =>
  db.get<{ subject: string; body: string }>('SELECT subject, body FROM dev_outbox WHERE to_email = ? ORDER BY created_at DESC, rowid DESC LIMIT 1', to);

describe('recuperação de senha por link', () => {
  it('troca a senha pelo link, derruba as sessões e o link não vale duas vezes', async () => {
    const { app, db } = await setup();
    const reg = await app.inject({ method: 'POST', url: '/api/v1/auth/register', headers: H, payload: { email: 'ana@example.com', password: 'senha-antiga-1', displayName: 'Ana' } });
    const oldCookie = cookieOf(reg)!;

    const ask = await app.inject({ method: 'POST', url: '/api/v1/auth/password/forgot', headers: H, payload: { email: 'Ana@Example.com' } });
    expect(ask.statusCode).toBe(200);
    const token = lastMail(db, 'ana@example.com')!.body.match(/token=([\w-]+)/)![1]!;
    expect(db.get<{ token_hash: string }>('SELECT token_hash FROM password_resets')!.token_hash).not.toBe(token); // só o hash

    const reset = await app.inject({ method: 'POST', url: '/api/v1/auth/password/reset', headers: H, payload: { token, password: 'senha-nova-123' } });
    expect(reset.statusCode).toBe(200);
    expect((await app.inject({ url: '/api/v1/me', cookies: { jm_session: oldCookie } })).statusCode).toBe(401);
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: H, payload: { email: 'ana@example.com', password: 'senha-nova-123' } });
    expect(login.statusCode).toBe(200);

    const again = await app.inject({ method: 'POST', url: '/api/v1/auth/password/reset', headers: H, payload: { token, password: 'outra-senha-456' } });
    expect(again.statusCode).toBe(400);
    expect(again.json().code).toBe('invalid_token');
  });

  it('responde igual sem conta e avisa por e-mail que não há cadastro', async () => {
    const { app, db } = await setup();
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/password/forgot', headers: H, payload: { email: 'ninguem@example.com' } });
    expect(r.statusCode).toBe(200);
    expect(lastMail(db, 'ninguem@example.com')!.body).toContain('não há conta');
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM password_resets')!.n).toBe(0);
  });

  it('link expirado é recusado', async () => {
    const { app, db } = await setup();
    await app.inject({ method: 'POST', url: '/api/v1/auth/register', headers: H, payload: { email: 'b@example.com', password: 'senha-antiga-1', displayName: 'Bia' } });
    await app.inject({ method: 'POST', url: '/api/v1/auth/password/forgot', headers: H, payload: { email: 'b@example.com' } });
    const token = lastMail(db, 'b@example.com')!.body.match(/token=([\w-]+)/)![1]!;
    db.run("UPDATE password_resets SET expires_at = '2000-01-01T00:00:00.000Z'");
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/password/reset', headers: H, payload: { token, password: 'senha-nova-123' } });
    expect(r.statusCode).toBe(400);
  });

  it('em produção sem provedor de e-mail a recuperação fica indisponível', async () => {
    const { app } = await setup({ NODE_ENV: 'production', SESSION_SECRET: 'p'.repeat(40), PAYMENT_WEBHOOK_SECRET: 'x', HOST: '0.0.0.0' });
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/password/forgot', headers: H, payload: { email: 'c@example.com' } });
    expect(r.statusCode).toBe(503);
  });
});

describe('busca de artigos por campo e período', () => {
  it('filtra por título, autor, DOI e PMID e devolve a série mensal', async () => {
    const { app, db } = await setup();
    const a = db.get<{ title: string; authors: string; doi: string | null; pmid: string | null; pub_date: string }>(
      `SELECT ar.original_title AS title, ar.authors, ar.doi, ar.pmid, ar.pub_date FROM articles ar JOIN analyses an ON an.article_id = ar.id
        WHERE an.status IN ('published','demo') ORDER BY ar.doi IS NULL, ar.pmid IS NULL LIMIT 1`,
    )!;
    const list = async (qs: string) => { const r = await app.inject({ url: `/api/v1/articles?${qs}` }); expect(r.statusCode, r.body).toBe(200); return r.json().items as { title?: string }[]; };
    expect((await list(`field=title&q=${encodeURIComponent(a.title.slice(0, 12))}`)).length).toBeGreaterThan(0);
    if (a.doi) expect((await list(`field=doi&q=${encodeURIComponent(`https://doi.org/${a.doi.toUpperCase()}`)}`)).length).toBe(1);
    if (a.pmid) expect((await list(`field=pmid&q=PMID%20${a.pmid}`)).length).toBe(1);
    const author = (JSON.parse(a.authors) as (string | { name?: string; last?: string })[])[0];
    const name = typeof author === 'string' ? author : author?.last ?? author?.name;
    if (name) expect((await list(`field=author&q=${encodeURIComponent(name)}`)).length).toBeGreaterThan(0);
    expect((await list(`field=pmid&q=1`)).length).toBe(0);
    expect((await list(`from=2999-01-01`)).length).toBe(0);

    const tl = (await app.inject({ url: '/api/v1/articles/timeline' })).json() as { month: string; n: number }[];
    expect(tl.length).toBeGreaterThan(0);
    expect(tl.every((m) => /^\d{4}-\d{2}$/.test(m.month) && m.n > 0)).toBe(true);
  });
});
