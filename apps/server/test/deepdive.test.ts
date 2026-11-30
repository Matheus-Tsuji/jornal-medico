import { describe, expect, it } from 'vitest';
import { generateDeepDive, readDeepDive, validateDeepDive } from '../src/ai/deepdive.ts';
import { DEMO_DEEP_DIVE } from '../src/db/demo-deepdive.ts';
import { H, fakeProvider, login, setup, testConfig } from './helpers.ts';

const demoAid = (db: import('../src/db/index.ts').Db) =>
  db.get<{ id: string; payload: string }>("SELECT a.id, a.payload FROM analyses a JOIN articles ar ON ar.id = a.article_id WHERE ar.slug = 'demo-001'")!;

describe('modo aprofundamento', () => {
  it('o conteúdo fictício do DEMO-001 passa no validador e aparece na rota', async () => {
    const { app, db } = await setup();
    const a = demoAid(db);
    const results = JSON.stringify(db.all('SELECT * FROM evidence_results WHERE analysis_id = ?', a.id));
    expect(validateDeepDive(DEMO_DEEP_DIVE, a.payload + results, '')).toEqual([]);
    const r = await app.inject({ url: '/api/v1/articles/demo-001/aprofundamento' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ status: 'ready', isDemo: true });
    expect(r.json().content.quiz.length).toBeGreaterThanOrEqual(3);
  });

  it('estudo de demonstração não chama a IA (nem gera nem avalia explicação)', async () => {
    const { app, db } = await setup();
    const cookies = await login(app, db, 'leitor@example.com');
    const gen = await app.inject({ method: 'POST', url: '/api/v1/articles/demo-001/aprofundamento', headers: H, cookies });
    expect(gen.statusCode).toBe(400);
    const ex = await app.inject({ method: 'POST', url: '/api/v1/articles/demo-001/aprofundamento/explicacao', headers: H, cookies, payload: { text: 'O estudo comparou duas metas de pressão e encontrou menos eventos cardiovasculares.' } });
    expect(ex.statusCode).toBe(400);
  });

  it('bloqueia conteúdo com número que não está na fonte e não guarda como pronto', async () => {
    const { db } = await setup();
    const a = demoAid(db);
    db.run('DELETE FROM deep_dives');
    const bad = structuredClone(DEMO_DEEP_DIVE);
    bad.sections.resumo.paragraphs.push('A meta intensiva evitou 37% dos infartos.');
    const p = fakeProvider([bad]);
    const cfg = testConfig({ OPENAI_API_KEY: 'x', OPENAI_ANALYSIS_MODEL: 'gpt-6.1-terra', OPENAI_EDITORIAL_MODEL: 'gpt-6-luna' });
    expect(await generateDeepDive(db, cfg, p, a.id)).toBe('blocked');
    const saved = readDeepDive(db, a.id)!;
    expect(saved.status).toBe('blocked');
    expect(saved.errors.join(' ')).toContain('37');
    // Segunda chamada não gasta IA de novo.
    expect(await generateDeepDive(db, cfg, p, a.id)).toBe('blocked');
    expect(p.calls).toHaveLength(1);
    expect(p.calls[0]!.user).toContain('<extracao>');
  });

  it('gera e guarda conteúdo válido; sem IA configurada responde 503', async () => {
    const { db } = await setup();
    const a = demoAid(db);
    db.run('DELETE FROM deep_dives');
    const cfg = testConfig({ OPENAI_API_KEY: 'x', OPENAI_ANALYSIS_MODEL: 'gpt-6.1-terra', OPENAI_EDITORIAL_MODEL: 'gpt-6-luna' });
    expect(await generateDeepDive(db, cfg, fakeProvider([DEMO_DEEP_DIVE]), a.id)).toBe('ready');
    expect(readDeepDive(db, a.id)!.content!.flashcards.length).toBe(DEMO_DEEP_DIVE.flashcards.length);
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM ai_usage WHERE task = 'deepdive'")!.n).toBe(1);
    await expect(generateDeepDive(db, testConfig(), null, a.id)).rejects.toMatchObject({ status: 503 });
  });
});
