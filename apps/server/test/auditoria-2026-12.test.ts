// Regressões da auditoria de 08/12/2026 (ED-1 a ED-4, prontidão). Dados fictícios da fixture sintética.
import { describe, expect, it } from 'vitest';
import type { EditionDto } from '@jm/contracts';
import { analyzeArticle } from '../src/ai/analysis.ts';
import { openDb } from '../src/db/index.ts';
import { mergeContent } from '../src/db/merge.ts';
import { seed } from '../src/db/seed.ts';
import { fillSections } from '../src/modules/content.ts';
import { discover } from '../src/worker/ingestion.ts';
import { H, fakeAdapter, fakeProvider, login, setup, testConfig, validEditorial, validExtraction } from './helpers.ts';

const AI = { OPENAI_API_KEY: 'test-key-not-real', OPENAI_ANALYSIS_MODEL: 'gpt-6.1-terra', OPENAI_EDITORIAL_MODEL: 'gpt-6-luna' };

async function withReview() {
  const ctx = await setup(AI);
  await discover(ctx.db, ctx.cfg, fakeAdapter(), 'hipertensao-arterial');
  const articleId = ctx.db.get<{ id: string }>("SELECT id FROM articles WHERE pmid = '99999901'")!.id;
  const r = await analyzeArticle(ctx.db, ctx.cfg, fakeProvider([validExtraction(), validEditorial]), articleId);
  const admin = await login(ctx.app, ctx.db, 'admin-aud@example.com');
  ctx.db.run("UPDATE users SET role = 'admin' WHERE email = 'admin-aud@example.com'");
  return { ...ctx, articleId, analysisId: r.analysisId!, admin };
}

describe('auditoria 08/12/2026', () => {
  it('ED-1: edição publicada não se completa com análise em revisão; a prévia sim', async () => {
    const { db, articleId } = await withReview();
    db.run("UPDATE feature_flags SET enabled = 1 WHERE key IN ('real_content', 'ai_preview')");
    const t = db.get<{ slug: string; label_pt: string }>('SELECT t.slug, t.label_pt FROM article_topics x JOIN topics t ON t.id = x.topic_id WHERE x.article_id = ? LIMIT 1', articleId)!;
    const base: EditionDto = { id: 'x', date: '2026-12-08', number: 1, version: 1, publishedAt: '2026-12-08T09:00:00Z', isDemo: false, coverageNote: null, headline: null, secondary: [], forYou: [], totalReadingMinutes: 0,
      sections: [{ topic: { slug: t.slug, label: t.label_pt, color: null }, items: [] }] };
    expect(fillSections(db, base, null).sections[0]!.items).toEqual([]);
    const preview = fillSections(db, { ...base, publishedAt: null, isPreview: true }, null).sections[0]!.items;
    expect(preview.map((c) => c.reviewStatus)).toContain('ai_unreviewed');
  });

  it('ED-2: publicar com a revisão vencida da composição dá 409; bloqueado/arquivado não sai', async () => {
    const { app, db } = await setup();
    const adm = await login(app, db, 'adm-rev@example.com');
    db.run("UPDATE users SET role = 'admin' WHERE email = 'adm-rev@example.com'");
    const an = db.all<{ id: string; article_id: string }>(`SELECT a.id, a.article_id FROM analyses a JOIN articles ar ON ar.id = a.article_id WHERE ar.retraction_status <> 'retracted' AND ar.blocked_at IS NULL AND ar.archived_at IS NULL GROUP BY a.article_id ORDER BY a.article_id LIMIT 2`);
    db.run(`UPDATE analyses SET status = 'published' WHERE id IN (?, ?)`, an[0]!.id, an[1]!.id);
    const date = '2026-12-02';
    db.run("INSERT INTO editions (id, edition_date, version, number, status, is_demo, composed_at) VALUES ('edr', ?, 1, 98, 'draft', 0, '2026-12-02T00:00:00Z')", date);
    an.forEach((a, i) => db.run('INSERT INTO edition_items (edition_id, analysis_id, article_id, slot, position) VALUES (?,?,?,?,?)', 'edr', a.id, a.article_id, i ? 'secondary' : 'headline', i));
    const preview = async () => (await app.inject({ url: `/api/v1/admin/editions/${date}/preview`, cookies: adm })).json() as { editionId: string; revision: string };
    const p1 = await preview();
    expect(p1.revision).toMatch(/^[0-9a-f]{16}$/);
    // Outra sessão troca a manchete depois da prévia.
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/editions/edr/items/${an[1]!.article_id}`, headers: H, cookies: adm, payload: { action: 'headline' } })).statusCode).toBe(200);
    const publish = (revision: string) => app.inject({ method: 'POST', url: `/api/v1/admin/editions/${date}/publish`, headers: H, cookies: adm, payload: { editionId: p1.editionId, revision } });
    const stale = await publish(p1.revision);
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe('draft_changed');
    const p2 = await preview();
    expect(p2.revision).not.toBe(p1.revision);
    db.run("UPDATE articles SET blocked_at = '2026-12-02T01:00:00Z' WHERE id = ?", an[0]!.article_id);
    expect((await publish(p2.revision)).json().code).toBe('held_items');
    db.run('UPDATE articles SET blocked_at = NULL WHERE id = ?', an[0]!.article_id);
    expect((await publish(p2.revision)).statusCode).toBe(200);
  });

  it('ED-3: nota pública da correção não leva a justificativa interna do editor', async () => {
    const { app, db, admin, analysisId, articleId } = await withReview();
    const approve = (aid: string, justification: string) => app.inject({ method: 'POST', url: `/api/v1/admin/reviews/${aid}/decision`, headers: H, cookies: admin, payload: { decision: 'approve', justification } });
    expect((await approve(analysisId, 'Números conferidos com o abstract.')).statusCode).toBe(200);
    const dup = await app.inject({ method: 'POST', url: `/api/v1/admin/library/${articleId}/duplicate`, headers: H, cookies: admin });
    expect(dup.statusCode).toBe(200);
    expect((await approve(dup.json().id, 'SENTINELA-INTERNA: conversa com o autor sobre o IC.')).statusCode).toBe(200);
    const notes = db.all<{ note: string }>("SELECT note FROM article_corrections WHERE article_id = ? AND kind = 'correction'", articleId);
    expect(notes.length).toBe(1);
    expect(notes[0]!.note).not.toContain('SENTINELA');
    expect(db.get<{ justification: string }>('SELECT justification FROM editorial_reviews WHERE analysis_id = ?', dup.json().id)!.justification).toContain('SENTINELA');
  });

  it('ED-4: fusão com texto da fonte divergente no destino entra bloqueada', async () => {
    const cfg = testConfig(AI);
    const src = openDb(':memory:');
    seed(src, cfg);
    await discover(src, cfg, fakeAdapter(), 'hipertensao-arterial');
    const srcArticle = src.get<{ id: string }>("SELECT id FROM articles WHERE pmid = '99999901'")!.id;
    await analyzeArticle(src, cfg, fakeProvider([validExtraction(), validEditorial]), srcArticle);
    const dst = openDb(':memory:');
    seed(dst, cfg);
    await discover(dst, cfg, fakeAdapter(), 'hipertensao-arterial');
    dst.run("UPDATE article_sources SET content_hash = 'divergente' WHERE article_id = (SELECT id FROM articles WHERE pmid = '99999901')");
    const r = mergeContent(src, dst);
    expect(r.analyses).toBe(1);
    expect(r.revalidatedBlocked).toBe(1);
    const a = dst.get<{ status: string; validation: string }>("SELECT status, validation FROM analyses WHERE is_demo = 0 AND article_id = (SELECT id FROM articles WHERE pmid = '99999901')")!;
    expect(a.status).toBe('blocked');
    expect(a.validation).toContain('hash divergente');
  });

  it('OP-2: /ready recusa esquema incompleto', async () => {
    const { app, db } = await setup();
    const ok = await app.inject({ url: '/ready' });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().mode).toBe('persistent');
    db.run("DELETE FROM schema_migrations WHERE name = (SELECT MAX(name) FROM schema_migrations)");
    const bad = await app.inject({ url: '/ready' });
    expect(bad.statusCode).toBe(503);
    expect(bad.json().status).toBe('schema_outdated');
  });
});
