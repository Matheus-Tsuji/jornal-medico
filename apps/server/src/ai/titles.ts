// Tradução fiel dos títulos originais (um lote por chamada, gpt-6-luna). A manchete exibida é a tradução;
// nada é inventado: números precisam ser os mesmos do original e o tamanho precisa ser compatível.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Config } from '../config.ts';
import type { Db } from '../db/index.ts';
import { REPO_ROOT } from '../db/index.ts';
import { costUsd, loadPricing } from './analysis.ts';
import type { AiProvider } from './provider.ts';
import { looksLikeInjection, numbersIn } from './validator.ts';
import { id, nowIso } from '../lib/util.ts';

export const TITLE_PROMPT_VERSION = 'title-translation.v1';
const PROMPT = readFileSync(join(REPO_ROOT, 'apps/server/src/ai/prompts', `${TITLE_PROMPT_VERSION}.md`), 'utf8');
const schema = z.strictObject({ items: z.array(z.strictObject({ id: z.string(), title_pt: z.string() })) });
const BATCH = 40;

/** Confere a tradução contra o original: mesmos números, tamanho compatível, sem instrução embutida. */
export function validTranslation(original: string, pt: string): boolean {
  const t = pt.trim();
  if (!t || t.length > 400 || looksLikeInjection(t)) return false;
  const ratio = t.length / Math.max(1, original.length);
  if (ratio < 0.6 || ratio > 1.8) return false;
  const src = numbersIn(original);
  for (const n of numbersIn(t)) if (!src.has(n)) return false;
  return true;
}

/** Traduz até `limit` títulos ainda sem tradução (artigos com análise visível primeiro). Devolve quantos gravou. */
export async function translateMissingTitles(db: Db, cfg: Config, provider: AiProvider | null, limit = BATCH): Promise<number> {
  if (!provider || !cfg.OPENAI_EDITORIAL_MODEL) return 0;
  const rows = db.all<{ id: string; original_title: string }>(
    `SELECT ar.id, ar.original_title FROM articles ar
      WHERE ar.title_pt IS NULL AND ar.is_demo = 0
        AND EXISTS (SELECT 1 FROM analyses a WHERE a.article_id = ar.id AND a.status IN ('published','in_review'))
      ORDER BY ar.pub_date DESC LIMIT ?`, Math.min(limit, BATCH),
  );
  if (!rows.length) return 0;
  const model = cfg.OPENAI_EDITORIAL_MODEL;
  const r = await provider.structured({
    model, system: PROMPT, user: `<titulos>\n${JSON.stringify(rows.map((x) => ({ id: x.id, title: x.original_title })))}\n</titulos>`,
    name: 'title_translation', schema, maxOutputTokens: 6000, timeoutMs: 40_000,
  });
  const p = loadPricing();
  db.run(
    'INSERT INTO ai_usage (id, job_id, article_id, task, model, prompt_version, input_tokens, cached_tokens, output_tokens, cost_usd, price_table_version, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id(), null, null, 'title_translation', model, TITLE_PROMPT_VERSION, r.usage.inputTokens, r.usage.cachedTokens, r.usage.outputTokens, costUsd(p, model, r.usage), p.version, r.parsed ? 'ok' : 'invalid', nowIso(),
  );
  if (!r.parsed) return 0;
  const byId = new Map(rows.map((x) => [x.id, x.original_title]));
  let n = 0;
  db.tx(() => {
    for (const it of r.parsed!.items) {
      const orig = byId.get(it.id);
      if (!orig) continue;
      // Tradução que não passa na conferência fica com o original (marcado para não tentar de novo sem fim).
      const ok = validTranslation(orig, it.title_pt);
      db.run('UPDATE articles SET title_pt = ?, title_pt_model = ? WHERE id = ? AND title_pt IS NULL', ok ? it.title_pt.trim() : orig, ok ? `${model}/${TITLE_PROMPT_VERSION}` : 'original', it.id);
      n++;
    }
  });
  return n;
}
