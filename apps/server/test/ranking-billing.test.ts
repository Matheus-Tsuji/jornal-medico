import { describe, expect, it, vi } from 'vitest';
import { loadCandidates, rankCandidates, recommend, type Candidate } from '../src/modules/ranking.ts';
import { isEntitledSub, signPayload } from '../src/modules/billing.ts';
import { H, login, setup } from './helpers.ts';

const cand = (id: string, topic: string, over: Partial<Candidate> = {}): Candidate => ({
  id, articleId: id, topics: [topic, 'cardiologia', 'clinica-medica'], primaryTopic: topic, source: 'pubmed', ageDays: 1, priority: 0.5, read: false, ...over,
});

describe('ranking explicável', () => {
  const pool = [
    cand('h1', 'hipertensao-arterial', { priority: 0.9 }), cand('h2', 'hipertensao-arterial'), cand('h3', 'hipertensao-arterial'),
    cand('d1', 'diabetes', { topics: ['diabetes', 'endocrinologia', 'clinica-medica'] }), cand('i1', 'insuficiencia-cardiaca', { ageDays: 20 }),
  ];
  it('cold start: seleção geral, por prioridade/recência', () => {
    const r = rankCandidates(pool, { topics: [], sources: [], lessTopics: [], personalization: true }, 3);
    expect(r[0]!.id).toBe('h1');
    expect(r[0]!.reasons).toContain('Seleção geral');
  });
  it('preferência muda a ordem e explica o motivo', () => {
    const r = rankCandidates(pool, { topics: ['diabetes'], sources: [], lessTopics: [], personalization: true }, 3);
    expect(r[0]!.id).toBe('d1');
    expect(r[0]!.reasons.join()).toMatch(/Você segue/);
  });
  it('opt-out de personalização ignora preferências', () => {
    const r = rankCandidates(pool, { topics: ['diabetes'], sources: [], lessTopics: [], personalization: false }, 3);
    expect(r[0]!.id).toBe('h1');
  });
  it('diversidade: máximo 2 por tema e um item fora dos temas seguidos', () => {
    const r = rankCandidates(pool, { topics: ['hipertensao-arterial'], sources: [], lessTopics: [], personalization: true }, 3);
    expect(r.filter((x) => x.id.startsWith('h')).length).toBeLessThanOrEqual(2);
    expect(r.some((x) => !x.id.startsWith('h'))).toBe(true);
  });
  it('"menos deste tema" reduz o peso', () => {
    const r = rankCandidates(pool, { topics: [], sources: [], lessTopics: ['hipertensao-arterial'], personalization: true }, 5);
    expect(r[0]!.id).not.toMatch(/^h/);
  });
  it('retratados ficam fora dos candidatos; serviço Python fora do ar cai no baseline', async () => {
    const { db, cfg } = await setup({ RECOMMENDER_URL: 'http://127.0.0.1:9' });
    const down = (async () => { throw new Error('ECONNREFUSED'); }) as typeof fetch;
    const r = await recommend(db, cfg, null, 10, down);
    expect(r.engine).toBe('baseline-ts-v1');
    const retracted = db.get<{ id: string }>("SELECT a.id FROM analyses a JOIN articles ar ON ar.id = a.article_id WHERE ar.retraction_status = 'retracted'")!.id;
    expect(r.ranked.map((x) => x.id)).not.toContain(retracted);
    const bogus = (async () => new Response(JSON.stringify({ ranked: [{ id: 'inventado', score: 1, reasons: [] }] }))) as unknown as typeof fetch;
    expect((await recommend(db, cfg, null, 10, bogus)).engine).toBe('baseline-ts-v1');
  });

  it('carrega temas e leituras dos candidatos em lote', async () => {
    const { app, db } = await setup();
    const session = await login(app, db, 'ranking@example.com');
    const user = db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', 'ranking@example.com')!;
    expect(session).toBeTruthy();
    const candidates = loadCandidates(db, null);
    expect(candidates.length).toBeGreaterThan(2);
    const first = candidates[0]!;
    db.run("INSERT INTO read_events (id, user_id, article_id, kind, day, created_at) VALUES ('ranking-read', ?, ?, 'open', '2026-11-24', '2026-11-24')", user.id, first.articleId);
    const all = vi.spyOn(db, 'all');
    const result = loadCandidates(db, user.id);
    expect(result.find((item) => item.articleId === first.articleId)).toMatchObject({
      topics: first.topics, primaryTopic: first.primaryTopic, read: true,
    });
    expect(all.mock.calls.filter(([sql]) => sql.includes('article_topics'))).toHaveLength(1);
  });

  it('omite da resposta uma recomendação retratada durante o ranqueamento', async () => {
    const { app, db } = await setup({ RECOMMENDER_URL: 'http://127.0.0.1:9' });
    const selected = loadCandidates(db, null)[0]!;
    vi.stubGlobal('fetch', async () => {
      db.run("UPDATE articles SET retraction_status = 'retracted' WHERE id = ?", selected.articleId);
      return Response.json({ ranked: [{ id: selected.id, score: 1, reasons: ['Seleção geral'], matchedTopics: [] }] });
    });
    try {
      const response = await app.inject({ url: '/api/v1/recommendations' });
      expect(response.json()).toEqual({ engine: 'python:desconhecido', items: [] });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('usa redirect: error no recomendador loopback e ignora URLs fora de loopback', async () => {
    const { db, cfg } = await setup({ RECOMMENDER_URL: 'http://127.0.0.1:8790' });
    let seenUrl = '';
    let seenInit: RequestInit | undefined;
    const ok = (async (u: string | URL | Request, init?: RequestInit) => {
      seenUrl = String(u);
      seenInit = init;
      return new Response(JSON.stringify({ ranked: [], model_version: 'v1' }));
    }) as typeof fetch;
    const rOk = await recommend(db, cfg, null, 5, ok);
    expect(seenUrl).toBe('http://127.0.0.1:8790/rank');
    expect(seenInit?.redirect).toBe('error');
    expect(rOk.engine).toBe('python:v1');

    for (const badUrl of ['http://169.254.169.254/latest', 'https://evil.example', 'http://user:pass@127.0.0.1:8790', 'http://127.0.0.1:8790/?x=1']) {
      let called = false;
      const spy = (async () => { called = true; return new Response('{}'); }) as typeof fetch;
      const rBad = await recommend(db, { ...cfg, RECOMMENDER_URL: badUrl }, null, 5, spy);
      expect(called).toBe(false);
      expect(rBad.engine).toBe('baseline-ts-v1');
    }
  });
});

describe('assinatura sandbox', () => {
  it('checkout → pagamento simulado → entitlement; paywall bloqueia análise sem assinatura', async () => {
    const { app, db } = await setup({ PAYWALL_ENABLED: 'true' });
    const ck = await login(app, db, 'assinante@example.com');
    expect((await app.inject({ url: '/api/v1/articles/demo-001' })).json().locked).toBe(true); // sem conta
    const free = (await app.inject({ url: '/api/v1/articles/demo-001', cookies: ck })).json();
    expect(free.pro).toBe(false);
    expect(free.freeReadsLeft).toBe(4); // grátis: 5 por dia, esta já contou
    expect(free.summary).toBeTruthy();
    const plan = (await app.inject({ url: '/api/v1/billing/plans' })).json().items[0];
    expect(plan.priceCents).toBe(2990); // Pro, único plano pago desde 03/12/2026; preço cheio; o cupom de lançamento tira R$ 10,00
    const co = (await app.inject({ method: 'POST', url: '/api/v1/billing/checkout', headers: H, cookies: ck, payload: { planId: plan.id } })).json();
    const sub = new URL(co.url, 'http://x').searchParams.get('sub')!;
    // retorno do checkout sozinho não ativa nada
    expect((await app.inject({ url: '/api/v1/billing/subscription', cookies: ck })).json().status).toBe('incomplete');
    const done = await app.inject({ method: 'POST', url: '/api/v1/billing/sandbox/complete', headers: H, cookies: ck, payload: { subscription: sub, outcome: 'approved' } });
    expect(done.json().status).toBe('active');
    const pro = (await app.inject({ url: '/api/v1/articles/demo-001', cookies: ck })).json();
    expect(pro.locked).toBe(false);
    expect(pro.pro).toBe(true);
    expect(pro.freeReadsLeft).toBeNull();
  });

  it('cupom de lançamento: valor calculado no servidor, cupom inválido recusado, forma de pagamento guardada', async () => {
    const { app, db } = await setup();
    const ck = await login(app, db, 'cupom@example.com');
    const plans = (await app.inject({ url: '/api/v1/billing/plans' })).json();
    expect(plans.launchCoupon).toMatchObject({ code: 'JALECONOVO', discountCents: 1000, duration: 'forever' });
    const pro = plans.items.find((p: { slug: string }) => p.slug === 'pro');
    const bad = await app.inject({ method: 'POST', url: '/api/v1/billing/checkout', headers: H, cookies: ck, payload: { planId: pro.id, coupon: 'INVENTADO' } });
    expect(bad.statusCode).toBe(400);
    const co = (await app.inject({ method: 'POST', url: '/api/v1/billing/checkout', headers: H, cookies: ck, payload: { planId: pro.id, method: 'pix', coupon: 'jaleconovo' } })).json();
    expect(co).toMatchObject({ amountCents: 1990, couponCode: 'JALECONOVO' });
    const sub = (await app.inject({ url: '/api/v1/billing/subscription', cookies: ck })).json();
    expect(sub).toMatchObject({ status: 'incomplete', amountCents: 1990, couponCode: 'JALECONOVO', paymentMethod: 'pix' });
    // Sem cupom: preço cheio.
    const ck2 = await login(app, db, 'semcupom@example.com');
    const full = (await app.inject({ method: 'POST', url: '/api/v1/billing/checkout', headers: H, cookies: ck2, payload: { planId: pro.id, coupon: null } })).json();
    expect(full.amountCents).toBe(2990);
  });

  it('webhook: assinatura inválida rejeitada; evento duplicado ignorado; acesso cruzado bloqueado', async () => {
    const { app, db, cfg } = await setup();
    const a = await login(app, db, 'a@example.com');
    const b = await login(app, db, 'b@example.com');
    const plan = (await app.inject({ url: '/api/v1/billing/plans' })).json().items[0];
    const sub = new URL((await app.inject({ method: 'POST', url: '/api/v1/billing/checkout', headers: H, cookies: a, payload: { planId: plan.id } })).json().url, 'http://x').searchParams.get('sub')!;
    const cross = await app.inject({ method: 'POST', url: '/api/v1/billing/sandbox/complete', headers: H, cookies: b, payload: { subscription: sub, outcome: 'approved' } });
    expect(cross.statusCode).toBe(404);
    const raw = JSON.stringify({ id: 'evt_1', type: 'subscription.activated', data: { subscriptionId: sub } });
    const bad = await app.inject({ method: 'POST', url: '/api/v1/billing/webhook/sandbox', headers: { 'content-type': 'application/json', 'x-webhook-signature': 'sha256=deadbeef' }, payload: raw });
    expect(bad.statusCode).toBe(401);
    const sig = signPayload(cfg.PAYMENT_WEBHOOK_SECRET!, raw);
    const ok1 = await app.inject({ method: 'POST', url: '/api/v1/billing/webhook/sandbox', headers: { 'content-type': 'application/json', 'x-webhook-signature': sig }, payload: raw });
    expect(ok1.json()).toEqual({ duplicate: false });
    const ok2 = await app.inject({ method: 'POST', url: '/api/v1/billing/webhook/sandbox', headers: { 'content-type': 'application/json', 'x-webhook-signature': sig }, payload: raw });
    expect(ok2.json()).toEqual({ duplicate: true });
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM billing_events')!.n).toBe(1);
  });

  it('entitlement expira no fim do período; past_due tem carência', async () => {
    const { cfg } = await setup();
    const now = Date.parse('2026-11-14T00:00:00Z');
    expect(isEntitledSub({ status: 'active', current_period_end: '2026-11-13T00:00:00Z' }, cfg, now)).toBe(false);
    expect(isEntitledSub({ status: 'active', current_period_end: '2026-11-20T00:00:00Z' }, cfg, now)).toBe(true);
    expect(isEntitledSub({ status: 'past_due', current_period_end: '2026-11-12T00:00:00Z' }, cfg, now)).toBe(true); // 3 dias de carência
    expect(isEntitledSub({ status: 'past_due', current_period_end: '2026-11-01T00:00:00Z' }, cfg, now)).toBe(false);
    expect(isEntitledSub({ status: 'canceled', current_period_end: '2026-12-01T00:00:00Z' }, cfg, now)).toBe(false);
  });
});
