// Planos Grátis e Pro (Matheus, 2026-12-04): o servidor aplica cada limite.
import { describe, expect, it } from 'vitest';
import { H, login, setup } from './helpers.ts';
import { visibleAnalysisIdsForArticles } from '../src/modules/content.ts';

const proFor = (db: Awaited<ReturnType<typeof setup>>['db'], email: string) => {
  const uid = db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', email)!.id;
  const plan = db.get<{ id: string }>("SELECT id FROM plans WHERE slug = 'pro'")!.id;
  db.run("INSERT INTO subscriptions (id, user_id, plan_id, status, provider, external_id, current_period_end, created_at, updated_at) VALUES ('s-'||?, ?, ?, 'active', 'sandbox', 'x-'||?, '2999-01-01T00:00:00Z', datetime('now'), datetime('now'))", uid, uid, plan, uid);
};

describe('plano Grátis', () => {
  it('lê 5 artigos completos por dia; reabrir não gasta; o sexto fecha com daily_limit', async () => {
    const { app, db } = await setup();
    const ck = await login(app, db, 'gratis@example.com');
    const uid = db.get<{ id: string }>("SELECT id FROM users WHERE email = 'gratis@example.com'")!.id;
    const day = (await app.inject({ url: '/api/v1/me/plan', cookies: ck })).json();
    expect(day).toMatchObject({ plan: 'gratis', readsToday: 0, readsLimit: 5, savesLimit: 20 });
    const slugs = db.all<{ slug: string }>('SELECT DISTINCT ar.slug FROM articles ar JOIN analyses a ON a.article_id = ar.id LIMIT 6').map((r) => r.slug);
    const open = async (s: string) => (await app.inject({ url: `/api/v1/articles/${s}`, cookies: ck })).json();
    const first = slugs[0]!;
    expect((await open(first)).locked).toBe(false);
    expect((await open(first)).freeReadsLeft).toBe(4); // reabrir não conta
    const used = (await app.inject({ url: '/api/v1/me/plan', cookies: ck })).json().readsToday;
    expect(used).toBe(1);
    // completa o limite com artigos fictícios do mesmo dia
    const today = db.get<{ day: string }>('SELECT day FROM daily_reads WHERE user_id = ?', uid)!.day;
    for (let i = 0; i < 4; i++) db.run("INSERT INTO daily_reads (user_id, day, article_id, created_at) VALUES (?, ?, ?, datetime('now'))", uid, today, `fict-${i}`);
    const other = slugs.find((s) => s !== first);
    if (other) {
      const d = await open(other);
      expect(d.locked).toBe(true);
      expect(d.lockReason).toBe('daily_limit');
      expect(d.analysis).toBeNull();
    }
    expect((await open(first)).locked).toBe(false); // o já lido hoje continua aberto
  });

  it('salva até 20; Pro salva sem limite; recursos Pro dão 403 pro_only', async () => {
    const { app, db } = await setup();
    const ck = await login(app, db, 'salva@example.com');
    const uid = db.get<{ id: string }>("SELECT id FROM users WHERE email = 'salva@example.com'")!.id;
    const arts = db.all<{ id: string }>('SELECT id FROM articles').map((r) => r.id);
    db.run('PRAGMA foreign_keys = OFF');
    for (let i = 0; i < 20; i++) db.run("INSERT INTO bookmarks (user_id, article_id, created_at) VALUES (?, ?, datetime('now'))", uid, `fict-${i}`);
    db.run('PRAGMA foreign_keys = ON');
    // Um artigo visível ao leitor (a ordem de `analyses` sem ORDER BY não é garantida).
    const art = arts.find((a) => visibleAnalysisIdsForArticles(db, [a]).size > 0)!;
    expect(arts.length).toBeGreaterThan(0);
    const r = await app.inject({ method: 'POST', url: '/api/v1/bookmarks', headers: H, cookies: ck, payload: { articleId: art } });
    expect(r.statusCode).toBe(403);
    expect(r.json().code).toBe('save_limit');
    expect((await app.inject({ url: '/api/v1/congresses', cookies: ck })).json().code).toBe('pro_only');
    expect((await app.inject({ url: '/api/v1/monitor?kind=publication', cookies: ck })).json().code).toBe('pro_only');
    expect((await app.inject({ method: 'POST', url: '/api/v1/articles/demo-001/highlights', headers: H, cookies: ck, payload: { quote: 'trecho marcado' } })).json().code).toBe('pro_only');
    const detail = (await app.inject({ url: '/api/v1/articles/demo-001', cookies: ck })).json();
    expect(detail.pro).toBe(false);
    expect(detail.journalClassification).toBeNull();

    proFor(db, 'salva@example.com');
    expect((await app.inject({ method: 'POST', url: '/api/v1/bookmarks', headers: H, cookies: ck, payload: { articleId: art } })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/v1/congresses', cookies: ck })).statusCode).toBe(200);
    const h = await app.inject({ method: 'POST', url: '/api/v1/articles/demo-001/highlights', headers: H, cookies: ck, payload: { quote: 'trecho marcado' } });
    expect(h.statusCode).toBe(200);
    expect((await app.inject({ url: '/api/v1/articles/demo-001/highlights', cookies: ck })).json().items).toHaveLength(1);
    // Comentário no trecho: grava, aparece na lista e outra pessoa não altera.
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/highlights/${h.json().id}`, headers: H, cookies: ck, payload: { note: 'Rever o IC.' } })).json().note).toBe('Rever o IC.');
    expect((await app.inject({ url: '/api/v1/articles/demo-001/highlights', cookies: ck })).json().items[0].note).toBe('Rever o IC.');
    const v = await app.inject({ method: 'POST', url: '/api/v1/articles/demo-001/highlights', headers: H, cookies: ck, payload: { quote: 'outro trecho', color: 'verde' } });
    expect((await app.inject({ url: '/api/v1/articles/demo-001/highlights', cookies: ck })).json().items.map((i: { color: string }) => i.color)).toEqual(['amarelo', 'verde']);
    expect((await app.inject({ method: 'POST', url: '/api/v1/articles/demo-001/highlights', headers: H, cookies: ck, payload: { quote: 'mais um', color: 'roxo' } })).statusCode).toBe(400);
    await app.inject({ method: 'DELETE', url: `/api/v1/highlights/${v.json().id}`, headers: H, cookies: ck });
    const other = await login(app, db, 'outro-marca@example.com');
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/highlights/${h.json().id}`, headers: H, cookies: other, payload: { note: 'x' } })).statusCode).toBe(404);
    await app.inject({ method: 'DELETE', url: `/api/v1/highlights/${h.json().id}`, headers: H, cookies: ck });
    expect((await app.inject({ url: '/api/v1/articles/demo-001/highlights', cookies: ck })).json().items).toHaveLength(0);
    expect((await app.inject({ url: '/api/v1/me/plan', cookies: ck })).json()).toMatchObject({ plan: 'pro', readsLimit: null, savesLimit: null });
  });

  it('PRO_FOR_ALL (padrão enquanto não há cobrança): leitor sem assinatura tem o Pro; visitante não', async () => {
    const { app, db } = await setup({ PRO_FOR_ALL: 'true' });
    const ck = await login(app, db, 'teste@example.com');
    expect((await app.inject({ url: '/api/v1/congresses', cookies: ck })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/v1/articles/demo-001', cookies: ck })).json().pro).toBe(true);
    expect((await app.inject({ url: '/api/v1/me/plan', cookies: ck })).json()).toMatchObject({ plan: 'pro', readsLimit: null });
    expect((await app.inject({ url: '/api/v1/congresses' })).statusCode).toBe(401);
  });
});

describe('Modo Interativo no painel', () => {
  it('equipe vê contagens e lista; leitor não; só admin descarta', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    const reader = await login(app, db, 'leitor-int@example.com');
    expect((await app.inject({ url: '/api/v1/admin/interactive', cookies: reader })).statusCode).toBe(403);
    const r = await app.inject({ url: '/api/v1/admin/interactive', cookies: admin });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().items.length).toBeGreaterThan(0);
    expect((await app.inject({ method: 'DELETE', url: '/api/v1/admin/interactive/nao-existe', headers: H, cookies: admin })).statusCode).toBe(404);
  });
});
