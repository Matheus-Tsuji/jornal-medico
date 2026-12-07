// Montar edição (reordenar, trocar manchete, tirar estudo) e Encaminhar análise em revisão.
import { describe, expect, it } from 'vitest';
import { H, login, setup } from './helpers.ts';

describe('painel: montar edição e encaminhar', () => {
  it('mexe só no rascunho: sobe, troca manchete e tira estudo', async () => {
    const { app, db } = await setup();
    const ed = await login(app, db, 'ed-mont@example.com');
    db.run("UPDATE users SET role = 'editor' WHERE email = 'ed-mont@example.com'");
    const an = db.all<{ id: string; article_id: string }>('SELECT id, article_id FROM analyses LIMIT 3');
    expect(an.length).toBe(3);
    db.run("INSERT INTO editions (id, edition_date, version, number, status, composed_at) VALUES ('ed1', '2026-12-01', 1, 99, 'draft', '2026-12-01T00:00:00Z')");
    an.forEach((a, i) => db.run('INSERT INTO edition_items (edition_id, analysis_id, article_id, slot, position) VALUES (?,?,?,?,?)', 'ed1', a.id, a.article_id, i ? 'secondary' : 'headline', i));
    const act = (item: string, action: string, ck = ed) => app.inject({ method: 'PATCH', url: `/api/v1/admin/editions/ed1/items/${item}`, headers: H, cookies: ck, payload: { action } });
    const order = () => db.all<{ article_id: string; slot: string }>('SELECT article_id, slot FROM edition_items WHERE edition_id = ? ORDER BY position', 'ed1');
    expect((await act(an[2]!.article_id, 'up')).statusCode).toBe(200);
    expect(order().map((x) => x.article_id)).toEqual([an[0]!.article_id, an[2]!.article_id, an[1]!.article_id]);
    expect((await act(an[1]!.id, 'headline')).statusCode).toBe(200); // aceita o id da análise também
    expect(order()).toEqual([{ article_id: an[1]!.article_id, slot: 'headline' }, { article_id: an[0]!.article_id, slot: 'secondary' }, { article_id: an[2]!.article_id, slot: 'secondary' }]);
    expect((await act(an[1]!.article_id, 'remove')).statusCode).toBe(400); // manchete não sai sem troca
    expect((await act(an[2]!.article_id, 'remove')).statusCode).toBe(200);
    expect(order()).toHaveLength(2);
    const leitor = await login(app, db, 'leitor-mont@example.com');
    expect((await act(an[0]!.article_id, 'up', leitor)).statusCode).toBe(403);
    db.run("UPDATE editions SET status = 'published' WHERE id = 'ed1'");
    expect((await act(an[0]!.article_id, 'headline')).statusCode).toBe(409);
  });

  it('encaminha análise em revisão só para alguém ativo da equipe', async () => {
    const { app, db } = await setup();
    const ed = await login(app, db, 'ed-enc@example.com');
    await login(app, db, 'colega-enc@example.com');
    await login(app, db, 'leitor-enc@example.com');
    db.run("UPDATE users SET role = 'editor' WHERE email IN ('ed-enc@example.com', 'colega-enc@example.com')");
    const colega = db.get<{ id: string }>("SELECT id FROM users WHERE email = 'colega-enc@example.com'")!.id;
    const leitor = db.get<{ id: string }>("SELECT id FROM users WHERE email = 'leitor-enc@example.com'")!.id;
    const a = db.get<{ id: string }>("SELECT id FROM analyses WHERE status IN ('in_review','blocked') LIMIT 1") ?? (() => {
      const x = db.get<{ id: string }>("SELECT id FROM analyses WHERE status <> 'published' LIMIT 1");
      if (x) db.run("UPDATE analyses SET status = 'in_review' WHERE id = ?", x.id);
      return x;
    })();
    expect(a).toBeTruthy();
    expect((await app.inject({ url: '/api/v1/admin/reviewers', cookies: ed })).json().items.some((p: { id: string }) => p.id === colega)).toBe(true);
    const post = (userId: string) => app.inject({ method: 'POST', url: `/api/v1/admin/reviews/${a!.id}/assign`, headers: H, cookies: ed, payload: { userId, note: 'Confere o IC?' } });
    expect((await post(leitor)).statusCode).toBe(400);
    expect((await post(colega)).statusCode).toBe(200);
    const q = (await app.inject({ url: '/api/v1/admin/review-queue?tab=pendentes', cookies: ed })).json();
    expect(q.items.find((r: { id: string }) => r.id === a!.id).reviewer).toBe('colega-enc@example.com');
  });
  it('duplicar rascunho cria nova versão em revisão com resultados; checklist e campanhas', async () => {
    const { app, db } = await setup();
    const adm = await login(app, db, 'adm-dup@example.com');
    db.run("UPDATE users SET role = 'admin' WHERE email = 'adm-dup@example.com'");
    const base = db.get<{ id: string; article_id: string; version: number }>("SELECT id, article_id, version FROM analyses WHERE id IN (SELECT analysis_id FROM evidence_results) ORDER BY version DESC LIMIT 1")!;
    db.run("UPDATE analyses SET status = 'rejected' WHERE article_id = ? AND status IN ('in_review','blocked')", base.article_id);
    const last = db.get<{ id: string; version: number }>('SELECT id, version FROM analyses WHERE article_id = ? ORDER BY version DESC LIMIT 1', base.article_id)!;
    const d = await app.inject({ method: 'POST', url: `/api/v1/admin/library/${base.article_id}/duplicate`, headers: H, cookies: adm });
    expect(d.statusCode).toBe(200);
    expect(d.json().version).toBe(last.version + 1);
    const nv = db.get<{ status: string; payload: string }>('SELECT status, payload FROM analyses WHERE id = ?', d.json().id)!;
    expect(nv.status).toBe('in_review');
    expect(nv.payload).toBe(db.get<{ payload: string }>('SELECT payload FROM analyses WHERE id = ?', last.id)!.payload);
    const n = (aid: string) => db.get<{ n: number }>('SELECT COUNT(*) AS n FROM evidence_results WHERE analysis_id = ?', aid)!.n;
    expect(n(d.json().id)).toBe(n(last.id));
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/library/${base.article_id}/duplicate`, headers: H, cookies: adm })).statusCode).toBe(409);
    // Checklist: marca na versão em revisão; regra nova aparece; desligada some.
    const ck = (await app.inject({ url: `/api/v1/admin/reviews/${d.json().id}/checklist`, cookies: adm })).json().items;
    expect(ck).toHaveLength(8);
    expect((await app.inject({ method: 'PUT', url: `/api/v1/admin/reviews/${d.json().id}/checklist/${ck[0].id}`, headers: H, cookies: adm, payload: { checked: true } })).statusCode).toBe(200);
    const nid = (await app.inject({ method: 'POST', url: '/api/v1/admin/checklist', headers: H, cookies: adm, payload: { label: 'Item de teste' } })).json().id;
    await app.inject({ method: 'PATCH', url: `/api/v1/admin/checklist/${ck[1].id}`, headers: H, cookies: adm, payload: { active: false } });
    const ck2 = (await app.inject({ url: `/api/v1/admin/reviews/${d.json().id}/checklist`, cookies: adm })).json().items;
    expect(ck2.map((x: { id: string }) => x.id)).toContain(nid);
    expect(ck2.map((x: { id: string }) => x.id)).not.toContain(ck[1].id);
    expect(ck2.find((x: { id: string }) => x.id === ck[0].id).checked).toBe(1);
    // Campanhas: cria cupom que o checkout aceita; código repetido e formato inválido são recusados; encerrar desliga.
    const c = (payload: object) => app.inject({ method: 'POST', url: '/api/v1/admin/coupons', headers: H, cookies: adm, payload });
    expect((await c({ code: 'residencia', discountCents: 500, duration: 'once' })).statusCode).toBe(200);
    expect((await c({ code: 'RESIDENCIA', discountCents: 500, duration: 'once' })).statusCode).toBe(409);
    expect((await c({ code: 'com espaço', discountCents: 500, duration: 'once' })).statusCode).toBe(400);
    expect(db.get<{ active: number }>("SELECT active FROM coupons WHERE code = 'RESIDENCIA'")!.active).toBe(1);
    await app.inject({ method: 'PATCH', url: '/api/v1/admin/coupons/RESIDENCIA', headers: H, cookies: adm, payload: { active: false } });
    expect(db.get<{ active: number }>("SELECT active FROM coupons WHERE code = 'RESIDENCIA'")!.active).toBe(0);
  });
  it('integridade: bloquear impede aprovação e edição; notas internas; avisar leitores exige aviso público', async () => {
    const { app, db } = await setup();
    const ed = await login(app, db, 'ed-int@example.com');
    const leitor = await login(app, db, 'leitor-int@example.com');
    db.run("UPDATE users SET role = 'editor' WHERE email = 'ed-int@example.com'");
    const art = db.get<{ id: string; slug: string }>("SELECT ar.id, ar.slug FROM articles ar LIMIT 1")!;
    const uid = db.get<{ id: string }>("SELECT id FROM users WHERE email = 'leitor-int@example.com'")!.id;
    db.run('INSERT INTO bookmarks (user_id, article_id, created_at) VALUES (?,?,?)', uid, art.id, '2026-12-01T00:00:00Z');
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/articles/${art.id}/block`, headers: H, cookies: leitor, payload: { blocked: true } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/articles/${art.id}/block`, headers: H, cookies: ed, payload: { blocked: true } })).statusCode).toBe(200);
    expect(db.get<{ b: string | null }>('SELECT blocked_at AS b FROM articles WHERE id = ?', art.id)!.b).toBeTruthy();
    await app.inject({ method: 'POST', url: `/api/v1/admin/articles/${art.id}/internal-notes`, headers: H, cookies: ed, payload: { body: 'Conferir com a revista.' } });
    const n = (await app.inject({ url: `/api/v1/admin/articles/${art.id}/internal-notes`, cookies: ed })).json();
    expect(n.items[0].body).toBe('Conferir com a revista.');
    expect(n.readers).toBe(1);
    const notify = () => app.inject({ method: 'POST', url: `/api/v1/admin/articles/${art.id}/notify-readers`, headers: H, cookies: ed });
    expect((await notify()).statusCode).toBe(409); // sem aviso público ainda
    db.run("INSERT INTO article_corrections (id, article_id, kind, note, created_at) VALUES ('c-int', ?, 'correction', 'Tabela 2 corrigida pela revista.', '2026-12-02T00:00:00Z')", art.id);
    const r = await notify();
    expect(r.json()).toEqual({ sent: 1, total: 1 });
    expect(db.get<{ body: string }>("SELECT body FROM dev_outbox WHERE to_email = 'leitor-int@example.com' ORDER BY created_at DESC LIMIT 1")!.body).toContain('Tabela 2 corrigida');
    expect((await notify()).statusCode).toBe(429);
  });
  it('congresso guarda destaque, prazo e preço; rascunho nunca publicado pode ser excluído', async () => {
    const { app, db } = await setup();
    const ed = await login(app, db, 'ed-cg@example.com');
    db.run("UPDATE users SET role = 'editor' WHERE email = 'ed-cg@example.com'");
    const c = (await app.inject({ method: 'POST', url: '/api/v1/admin/congresses', headers: H, cookies: ed, payload: { name: 'Congresso DEMO fictício', area: 'Cardiologia', startsOn: '2027-03-01', endsOn: '2027-03-03', location: null, siteUrl: 'https://example.com', source: null, registrationUntil: '2027-02-01', price: 'R$ 900 (fictício)' } })).json();
    expect(c).toMatchObject({ registrationUntil: '2027-02-01', price: 'R$ 900 (fictício)', featured: false });
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/congresses/${c.id}/featured`, headers: H, cookies: ed, payload: { featured: true } })).statusCode).toBe(200);
    expect(db.get<{ f: number }>('SELECT featured AS f FROM congresses WHERE id = ?', c.id)!.f).toBe(1);
    const an = db.get<{ id: string; article_id: string }>('SELECT id, article_id FROM analyses WHERE id NOT IN (SELECT analysis_id FROM edition_items UNION SELECT analysis_id FROM analysis_seals) LIMIT 1');
    if (an) db.run("UPDATE analyses SET status = 'in_review' WHERE id = ?", an.id);
    expect(an).toBeTruthy();
    if (an) {
      expect((await app.inject({ method: 'DELETE', url: `/api/v1/admin/library/${an.article_id}/draft`, headers: H, cookies: ed })).statusCode).toBe(200);
      expect(db.get('SELECT 1 FROM analyses WHERE id = ?', an.id)).toBeUndefined();
    }
    const pub = db.get<{ article_id: string }>("SELECT article_id FROM analyses WHERE article_id NOT IN (SELECT article_id FROM analyses WHERE status IN ('in_review','blocked','rejected')) LIMIT 1");
    expect(pub).toBeTruthy();
    if (pub) expect((await app.inject({ method: 'DELETE', url: `/api/v1/admin/library/${pub.article_id}/draft`, headers: H, cookies: ed })).statusCode).toBe(404);
  });
  it('leitor denuncia conversa de outra pessoa; vai para Denunciados e sai quando a equipe decide', async () => {
    const { app, db } = await setup();
    const a = await login(app, db, 'autor-den@example.com');
    const b = await login(app, db, 'leitor-den@example.com');
    const ed = await login(app, db, 'ed-den@example.com');
    db.run("UPDATE users SET role = 'editor' WHERE email = 'ed-den@example.com'");
    const t = await app.inject({ method: 'POST', url: '/api/v1/community/threads', headers: H, cookies: a, payload: { title: 'Conversa DEMO fictícia', topic: 'saude-publica-regulacao', body: 'Texto fictício para testar denúncia.' } });
    expect(t.statusCode).toBe(200);
    const tid = t.json().id as string;
    const report = (ck: Record<string, string>, reason = 'publicidade') => app.inject({ method: 'POST', url: '/api/v1/community/report', headers: H, cookies: ck, payload: { id: tid, reason } });
    expect((await report(a)).statusCode).toBe(400); // o próprio conteúdo
    expect((await report(b)).statusCode).toBe(200);
    expect((await report(b, 'ofensa')).statusCode).toBe(200); // repetir só troca o motivo
    const list = (await app.inject({ url: '/api/v1/admin/comments?status=reported', cookies: ed })).json();
    expect(list.counts.reported).toBe(1);
    expect(list.items[0]).toMatchObject({ id: tid, reports: 1, report_reasons: 'ofensa' });
    await app.inject({ method: 'PATCH', url: `/api/v1/admin/comments/${tid}`, headers: H, cookies: ed, payload: { status: 'visible' } });
    expect((await app.inject({ url: '/api/v1/admin/comments?status=reported', cookies: ed })).json().items).toHaveLength(0);
  });
});
