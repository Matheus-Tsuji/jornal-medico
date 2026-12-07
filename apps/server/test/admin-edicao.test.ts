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
});
