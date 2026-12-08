// Integridade (prompt INDI v3.1, §14 e §17): uma análise que chega "em revisão" por fora do pipeline (fusão da
// vitrine, banco adulterado) não pode ser aprovada com números que a fonte não sustenta. O status de origem não é prova.
import { describe, expect, it } from 'vitest';
import { analyzeArticle } from '../src/ai/analysis.ts';
import { openDb, type Db } from '../src/db/index.ts';
import { seed } from '../src/db/seed.ts';
import { mergeContent } from '../src/db/merge.ts';
import { decide } from '../src/modules/editorial.ts';
import { discover } from '../src/worker/ingestion.ts';
import { fakeAdapter, fakeProvider, testConfig, validEditorial, validExtraction } from './helpers.ts';

const cfg = testConfig({ OPENAI_API_KEY: 'test-key-not-real', OPENAI_ANALYSIS_MODEL: 'gpt-6.1-terra', OPENAI_EDITORIAL_MODEL: 'gpt-6-luna' });

async function base(withArticles: boolean): Promise<Db> {
  const d = openDb(':memory:');
  seed(d, cfg);
  if (withArticles) await discover(d, cfg, fakeAdapter(), 'hipertensao-arterial');
  return d;
}
const articleId = (d: Db) => d.get<{ id: string }>("SELECT id FROM articles WHERE pmid = '99999901'")!.id;
const editor = (d: Db) => {
  d.run("INSERT INTO users (id, email, role, verified_at, created_at) VALUES ('u-ed','ed@example.com','editor','2026-11-20','2026-11-20')");
  return { id: 'u-ed', role: 'editor' as const };
};
/** Troca o resultado por um número que não está no abstract fictício, mantendo o status 'in_review'. */
const forge = (d: Db, analysisId: string) =>
  d.run("UPDATE evidence_results SET estimate = 0.11, estimate_raw = 'HR 0.11', evidence_quote = 'HR 0.11 (IC 95% 0.05 a 0.20)' WHERE analysis_id = ?", analysisId);

describe('análise forjada em revisão', () => {
  it('no mesmo banco: aprovar exige que a extração ainda passe no validador', async () => {
    const d = await base(true);
    const r = await analyzeArticle(d, cfg, fakeProvider([validExtraction(), validEditorial]), articleId(d));
    expect(r.status).toBe('in_review');
    forge(d, r.analysisId!);
    expect(() => decide(d, editor(d), r.analysisId!, { decision: 'approve', justification: 'conferido' })).toThrow(/validador/);
    expect(d.get<{ status: string }>('SELECT status FROM analyses WHERE id = ?', r.analysisId)!.status).toBe('in_review');
  });

  it('a análise íntegra continua aprovável (sem falso positivo)', async () => {
    const d = await base(true);
    const r = await analyzeArticle(d, cfg, fakeProvider([validExtraction(), validEditorial]), articleId(d));
    decide(d, editor(d), r.analysisId!, { decision: 'approve', justification: 'conferido' });
    expect(d.get<{ status: string }>('SELECT status FROM analyses WHERE id = ?', r.analysisId)!.status).toBe('published');
  });

  it('pela fusão da vitrine: entra como bloqueada, com o motivo, e não é aprovável sem liberação justificada', async () => {
    const src = await base(true);
    const r = await analyzeArticle(src, cfg, fakeProvider([validExtraction(), validEditorial]), articleId(src));
    forge(src, r.analysisId!);
    const dst = await base(false);
    const m = mergeContent(src, dst);
    expect(m.analyses).toBe(1);
    expect(m.revalidatedBlocked).toBe(1);
    const row = dst.get<{ id: string; status: string; validation: string }>('SELECT id, status, validation FROM analyses WHERE is_demo = 0')!;
    expect(row.status).toBe('blocked');
    expect(row.validation).toMatch(/fusão/i);
    expect(() => decide(dst, editor(dst), row.id, { decision: 'approve', justification: 'conferido' })).toThrow(/overrideBlocked/);
  });
});
