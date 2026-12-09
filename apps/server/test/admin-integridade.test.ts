// A1/A2 da auditoria: promoção de conta não verificada e rascunho velho de edição.
import { describe, expect, it } from 'vitest';
import { H, login, setup } from './helpers.ts';

describe('A1: promover à equipe vale na hora', () => {
  it('conta só com senha (sem código) vira editora e segue logada, sem precisar entrar de novo', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/register', headers: H, payload: { email: 'colega@example.com', password: 'senha-forte-1', displayName: 'Colega' } });
    const sess = r.cookies.find((c) => c.name === 'jm_session')!.value;
    const uid = db.get<{ id: string }>("SELECT id FROM users WHERE email = 'colega@example.com'")!.id;
    const p = await app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${uid}`, headers: H, cookies: admin, payload: { role: 'editor' } });
    expect(p.statusCode).toBe(200);
    expect((await app.inject({ url: '/api/v1/admin/overview', cookies: { jm_session: sess } })).statusCode).toBe(200);
    // Entrar de novo com a senha também funciona (não pede código).
    const again = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: H, payload: { email: 'colega@example.com', password: 'senha-forte-1' } });
    expect(again.statusCode).toBe(200);
  });

  it('rebaixar derruba as sessões', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    const old = await login(app, db, 'leitor@example.com');
    const uid = db.get<{ id: string }>("SELECT id FROM users WHERE email = 'leitor@example.com'")!.id;
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${uid}`, headers: H, cookies: admin, payload: { role: 'editor' } })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/v1/admin/overview', cookies: old })).statusCode).toBe(200);
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${uid}`, headers: H, cookies: admin, payload: { role: 'reader' } })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/v1/me', cookies: old })).statusCode).toBe(401);
  });

  it('id inexistente é 404', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    expect((await app.inject({ method: 'PATCH', url: '/api/v1/admin/users/nao-existe', headers: H, cookies: admin, payload: { role: 'reader' } })).statusCode).toBe(404);
  });
});

describe('A2: só o rascunho mais novo pode ser publicado', () => {
  it('compor de novo aposenta o rascunho anterior da data', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    const date = '2026-11-20';
    for (let i = 0; i < 2; i++) await app.inject({ method: 'POST', url: `/api/v1/admin/editions/${date}/compose`, headers: H, cookies: admin });
    const rows = db.all<{ version: number; status: string }>('SELECT version, status FROM editions WHERE edition_date = ? AND is_demo = 0 ORDER BY version', date);
    expect(rows).toEqual([{ version: 1, status: 'superseded' }, { version: 2, status: 'draft' }]);
  });
});

describe('A2: publicação presa ao rascunho da prévia', () => {
  it('ID antigo da prévia dá 409 e nada é publicado; ID atual passa da checagem; chamada sem ID segue por data', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    const date = '2026-11-21';
    const compose = () => app.inject({ method: 'POST', url: `/api/v1/admin/editions/${date}/compose`, headers: H, cookies: admin });
    const publish = (payload?: object) => app.inject({ method: 'POST', url: `/api/v1/admin/editions/${date}/publish`, headers: H, cookies: admin, ...(payload ? { payload } : {}) });
    await compose();
    const oldId = (await app.inject({ url: `/api/v1/admin/editions/${date}/preview`, cookies: admin })).json().editionId;
    await compose();
    const r = await publish({ editionId: oldId });
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('draft_changed');
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM editions WHERE edition_date = ? AND status = 'published'", date)!.n).toBe(0);
    const newId = (await app.inject({ url: `/api/v1/admin/editions/${date}/preview`, cookies: admin })).json().editionId;
    expect(newId).not.toBe(oldId);
    // Rascunho vazio: passa da checagem de ID e cai na regra seguinte (edição sem itens), igual à chamada sem ID.
    expect((await publish({ editionId: newId })).json().code).toBe('empty_edition');
    expect((await publish()).json().code).toBe('empty_edition');
  });

  it('prévia sem edição retorna 200 nulo e preserva 401/403 para não autenticado e leitor', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    const reader = await login(app, db, 'leitor-previa@example.com');
    const date = '2026-11-22';

    expect((await app.inject({ url: `/api/v1/admin/editions/${date}/preview` })).statusCode).toBe(401);
    expect((await app.inject({ url: `/api/v1/admin/editions/${date}/preview`, cookies: reader })).statusCode).toBe(403);

    const empty = await app.inject({ url: `/api/v1/admin/editions/${date}/preview`, cookies: admin });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual({ status: null, editionId: null, revision: null, edition: null });

    await app.inject({ method: 'POST', url: `/api/v1/admin/editions/${date}/compose`, headers: H, cookies: admin });
    const present = await app.inject({ url: `/api/v1/admin/editions/${date}/preview`, cookies: admin });
    expect(present.statusCode).toBe(200);
    expect(present.json().status).toBe('draft');
    expect(present.json().editionId).toBeTruthy();
    expect(present.json().edition).toBeTruthy();
  });
});

describe('Sessão opcional (/api/v1/session)', () => {
  it('retorna 200 { user: null } sem sessão e mantém /me em 401', async () => {
    const { app, db } = await setup();
    const anon = await app.inject({ url: '/api/v1/session' });
    expect(anon.statusCode).toBe(200);
    expect(anon.headers['cache-control']).toBe('private, no-store');
    expect(anon.json()).toEqual({ user: null });
    expect((await app.inject({ url: '/api/v1/me' })).statusCode).toBe(401);

    const reader = await login(app, db, 'sessao@example.com');
    const auth = await app.inject({ url: '/api/v1/session', cookies: reader });
    expect(auth.statusCode).toBe(200);
    expect(auth.headers['cache-control']).toBe('private, no-store');
    expect(auth.json().user?.email).toBe('sessao@example.com');

    await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: H, cookies: reader });
    const afterLogout = await app.inject({ url: '/api/v1/session', cookies: reader });
    expect(afterLogout.statusCode).toBe(200);
    expect(afterLogout.json()).toEqual({ user: null });
    expect((await app.inject({ url: '/api/v1/me', cookies: reader })).statusCode).toBe(401);
  });
});

describe('Nota pública da investigação', () => {
  it('editor emite nota (vai para article_corrections e auditoria); leitor é barrado', async () => {
    const { app, db } = await setup();
    const art = db.get<{ id: string }>('SELECT id FROM articles LIMIT 1')!;
    const admin = await login(app, db, 'admin@example.com');
    const reader = await login(app, db, 'leitor-nota@example.com');
    const body = { kind: 'correction', note: 'Corrigimos o intervalo de confiança citado.' };
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/articles/${art.id}/notes`, headers: H, cookies: reader, payload: body })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/articles/${art.id}/notes`, headers: H, cookies: admin, payload: { ...body, note: 'curta' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/articles/${art.id}/notes`, headers: H, cookies: admin, payload: body })).statusCode).toBe(200);
    const d = (await app.inject({ url: `/api/v1/admin/articles/${art.id}`, cookies: admin })).json();
    expect(d.corrections.some((c: { note: string }) => c.note === body.note)).toBe(true);
    expect(d.timeline.some((t: { action: string }) => t.action === 'article.public_note')).toBe(true);
  });
});

describe('Usuários do painel', () => {
  it('só admin lista contas, e-mail sai mascarado', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    const reader = await login(app, db, 'leitor-lista@example.com');
    expect((await app.inject({ url: '/api/v1/admin/accounts', cookies: reader })).statusCode).toBe(403);
    const r = (await app.inject({ url: '/api/v1/admin/accounts?q=leitor-lista', cookies: admin })).json();
    expect(r.items[0].email).toBe('leit…@example.com');
    const d = (await app.inject({ url: `/api/v1/admin/accounts/${r.items[0].id}`, cookies: admin })).json();
    expect(d.user.email).not.toContain('leitor-lista');
  });
  it('analytics e configurações: sem segredo e com papel certo', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    const reader = await login(app, db, 'leitor-cfg@example.com');
    expect((await app.inject({ url: '/api/v1/admin/settings', cookies: reader })).statusCode).toBe(403);
    expect((await app.inject({ url: '/api/v1/admin/analytics', cookies: reader })).statusCode).toBe(403);
    const s = (await app.inject({ url: '/api/v1/admin/settings', cookies: admin })).json();
    expect(JSON.stringify(s)).not.toMatch(/key|secret|token/i);
    const a = (await app.inject({ url: '/api/v1/admin/analytics', cookies: admin })).json();
    expect(a.signups).toBeGreaterThan(0);
    expect(Array.isArray(a.cohorts)).toBe(true);
  });
  it('marketing só admin; newsletter responde mesmo sem edição', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    const reader = await login(app, db, 'leitor-mkt@example.com');
    expect((await app.inject({ url: '/api/v1/admin/marketing', cookies: reader })).statusCode).toBe(403);
    expect(Array.isArray((await app.inject({ url: '/api/v1/admin/marketing', cookies: admin })).json().coupons)).toBe(true);
    const n = (await app.inject({ url: '/api/v1/admin/newsletter', cookies: admin })).json();
    expect(n.users).toBeGreaterThan(0);
  });
  it('detalhe de fonte e detalhe de IA', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    const reader = await login(app, db, 'leitor-ia@example.com');
    expect((await app.inject({ url: '/api/v1/admin/ai-detail', cookies: reader })).statusCode).toBe(403);
    expect(Array.isArray((await app.inject({ url: '/api/v1/admin/ai-detail', cookies: admin })).json().prompts)).toBe(true);
    const slug = db.get<{ slug: string }>('SELECT slug FROM sources LIMIT 1')?.slug;
    if (slug) expect((await app.inject({ url: `/api/v1/admin/sources/${slug}`, cookies: admin })).json().source.slug).toBe(slug);
    expect((await app.inject({ url: '/api/v1/admin/sources/nao-existe', cookies: admin })).statusCode).toBe(404);
  });
});
