// Modo aprofundamento: leitura guiada, medida, quiz e flashcards de UM estudo, gerados por IA a partir da extração
// já validada + abstract. Mesmas regras da redação: nenhum número que não esteja na fonte; divergência bloqueia.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deepDiveSchema, deepSectionKeys, emptyDeepBlocks, explainFeedbackSchema, type DeepDive, type ExplainFeedback } from '@jm/contracts';
import type { Config } from '../config.ts';
import type { Db } from '../db/index.ts';
import { REPO_ROOT, json } from '../db/index.ts';
import { AppError, id, nowIso } from '../lib/util.ts';
import { buildDocument, costUsd, loadPricing } from './analysis.ts';
import type { AiProvider, Usage } from './provider.ts';
import { looksLikeInjection, numberTokens, numbersIn } from './validator.ts';

const PROMPTS = join(REPO_ROOT, 'apps/server/src/ai/prompts');
export const DEEPDIVE_PROMPT_VERSION = 'deepdive.v2';
export const FEEDBACK_PROMPT_VERSION = 'deepdive-feedback.v1';
const DEEPDIVE = readFileSync(join(PROMPTS, `${DEEPDIVE_PROMPT_VERSION}.md`), 'utf8');
const FEEDBACK = readFileSync(join(PROMPTS, `${FEEDBACK_PROMPT_VERSION}.md`), 'utf8');

/** Teto diário de gerações (cada uma é uma chamada de IA). */
const MAX_DEEPDIVES_PER_DAY = 40;
const MAX_FEEDBACKS_PER_DAY = 300;
/** Trava de geração: outra requisição espera em vez de chamar a IA de novo. */
const GENERATING_LOCK_MS = 3 * 60_000;
/** A leitura guiada completa (seções + blocos do modelo + quiz + flashcards) é uma resposta longa. */
const DEEPDIVE_MAX_OUTPUT = 16_000;
const DEEPDIVE_TIMEOUT_MS = 150_000;
/** Números didáticos aceitos fora da fonte ("RR igual a 1", "IC 95%", "4 opções"). */
const DIDACTIC = new Set(['0', '1', '2', '3', '4', '5', '95', '100']);

export const aiReady = (cfg: Config, provider: AiProvider | null): provider is AiProvider => !!provider && !!cfg.OPENAI_EDITORIAL_MODEL;

function record(db: Db, task: string, model: string, version: string, u: Usage, status: string, articleId: string) {
  const p = loadPricing();
  db.run(
    'INSERT INTO ai_usage (id, job_id, article_id, task, model, prompt_version, input_tokens, cached_tokens, output_tokens, cost_usd, price_table_version, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id(), null, articleId, task, model, version, u.inputTokens, u.cachedTokens, u.outputTokens, costUsd(p, model, u), p.version, status, nowIso(),
  );
}

// ponytail: confere o gasto já registrado, sem reserva atômica como o ciclo diário; basta enquanto as gerações forem poucas.
function checkCaps(db: Db, cfg: Config, task: string, maxPerDay: number) {
  const dayStart = new Date(Date.now() - 86_400_000).toISOString();
  const n = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM ai_usage WHERE task = ? AND created_at > ?', task, dayStart)!.n;
  if (n >= maxPerDay) throw new AppError(429, 'ai_daily_limit', 'Limite diário do modo aprofundamento atingido. Tente amanhã.');
  const spent = (since: string) => db.get<{ s: number | null }>('SELECT SUM(cost_usd) AS s FROM ai_usage WHERE created_at > ?', since)!.s ?? 0;
  if ((cfg.AI_DAILY_BUDGET_USD && spent(dayStart) >= cfg.AI_DAILY_BUDGET_USD)
    || (cfg.AI_MONTHLY_BUDGET_USD && spent(new Date(Date.now() - 30 * 86_400_000).toISOString()) >= cfg.AI_MONTHLY_BUDGET_USD)) {
    throw new AppError(429, 'ai_budget', 'Orçamento de IA do período atingido. Tente mais tarde.');
  }
}

/** Material da análise: extração (payload) e documento de origem (título + abstract). */
function material(db: Db, analysisId: string) {
  const row = db.get<{ article_id: string; payload: string; original_title: string; journal: string | null; publication_types: string; pub_date: string | null }>(
    `SELECT a.article_id, a.payload, ar.original_title, j.title AS journal, ar.publication_types, ar.pub_date
       FROM analyses a JOIN articles ar ON ar.id = a.article_id LEFT JOIN journals j ON j.id = ar.journal_id WHERE a.id = ?`, analysisId,
  );
  if (!row) throw new AppError(404, 'not_found', 'Análise não encontrada.');
  const src = db.get<{ abstract_text: string | null }>('SELECT abstract_text FROM article_sources WHERE article_id = ? ORDER BY retrieved_at DESC LIMIT 1', row.article_id);
  // Os resultados (medida, IC, p) ficam em evidence_results, fora do payload.
  const results = db.all('SELECT outcome, outcome_type, measure, estimate, estimate_raw, ci_level, ci_lower, ci_upper, ci_raw, p_raw, sample_size, timepoint FROM evidence_results WHERE analysis_id = ? ORDER BY ord', analysisId);
  const extraction = JSON.stringify({ ...json<Record<string, unknown>>(row.payload, {}), results });
  return { articleId: row.article_id, extraction, doc: buildDocument(row, src?.abstract_text ?? '(abstract indisponível)') };
}

/** Validação determinística: números só da fonte, quiz consistente, tamanhos razoáveis, sem injeção. */
export function validateDeepDive(d: DeepDive, extraction: string, source: string): string[] {
  const errors: string[] = [];
  const allowed = new Set([...numbersIn(extraction), ...numbersIn(source), ...DIDACTIC]);
  const texts: string[] = [];
  for (const k of deepSectionKeys) {
    const s = d.sections[k];
    if (!s.heading.trim() || s.heading.length > 140) errors.push(`${k}: título ausente ou longo demais.`);
    if (!s.paragraphs.length || s.paragraphs.length > 6) errors.push(`${k}: precisa de 1 a 6 parágrafos.`);
    if (s.paragraphs.some((p) => p.length > 900)) errors.push(`${k}: parágrafo longo demais.`);
    texts.push(s.heading, ...s.paragraphs, s.guidingQuestion ?? '', ...s.concepts.flatMap((c) => [c.term, c.definition]), ...s.faq.flatMap((f) => [f.question, f.answer]));
    if (s.highlight) texts.push(s.highlight.value, s.highlight.label, s.highlight.detail ?? '', s.highlight.caution ?? '');
  }
  if (d.measure) texts.push(d.measure.name, d.measure.whatIs, d.measure.howObtained, d.measure.cannotConclude, d.measure.complementary, ...d.measure.interpretation.flatMap((i) => [i.condition, i.meaning]));
  if (d.quiz.length < 3 || d.quiz.length > 6) errors.push('Quiz precisa de 3 a 6 perguntas.');
  d.quiz.forEach((q, i) => {
    if (q.options.length !== 4) errors.push(`Quiz ${i + 1}: precisa de exatamente 4 opções.`);
    if (q.correctIndex < 0 || q.correctIndex >= q.options.length) errors.push(`Quiz ${i + 1}: resposta correta fora das opções.`);
    texts.push(q.question, q.explanation, ...q.options);
  });
  if (d.flashcards.length < 3 || d.flashcards.length > 8) errors.push('Flashcards: 3 a 8 cartões.');
  // Blocos do modelo visual: tamanhos razoáveis e a conclusão dos autores copiada literalmente do abstract.
  const b = d.blocks;
  const long = (s: string | null | undefined, max: number, label: string) => { if (s && s.length > max) errors.push(`${label}: texto longo demais.`); };
  long(b.resumoClosing, 900, 'resumoClosing'); long(b.readingGoal, 500, 'readingGoal'); long(b.methodSummary, 700, 'methodSummary');
  long(b.resultNote, 400, 'resultNote'); long(b.causality, 700, 'causality'); long(b.precisionNote, 500, 'precisionNote');
  if (b.methodFlow && (b.methodFlow.steps.length < 3 || b.methodFlow.steps.length > 5)) errors.push('methodFlow: 3 a 5 etapas.');
  if (b.methodFoundations.length > 5 || b.biases.length > 4 || b.discussionNotes.length > 4 || b.interpretationKeys.length > 4) errors.push('Blocos com itens demais.');
  if (b.authorsConclusion) {
    const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').replace(/[“”"']/g, '').trim();
    if (!norm(source).includes(norm(b.authorsConclusion.original))) errors.push('Conclusão dos autores não está literalmente no abstract.');
  }
  texts.push(
    b.resumoClosing ?? '', b.readingGoal ?? '', b.methodSummary ?? '', b.resultNote ?? '', b.causality ?? '', b.precisionNote ?? '',
    ...(b.methodFlow ? [b.methodFlow.title, b.methodFlow.subtitle, b.methodFlow.note, ...b.methodFlow.steps.flatMap((s) => [s.title, s.description])] : []),
    ...b.methodFoundations.flatMap((f) => [f.topic, f.explanation]),
    ...(b.confounding ? [b.confounding.exposure, b.confounding.outcome, b.confounding.confounder, b.confounding.explanation] : []),
    ...[...b.biases, ...b.discussionNotes, ...b.interpretationKeys, ...(b.conclusionAnatomy?.traits ?? [])].flatMap((x) => [x.title, x.text]),
    ...(b.authorsConclusion ? [b.authorsConclusion.translation] : []), b.conclusionAnatomy?.sentence ?? '',
    ...(b.scope ? [b.scope.targetPopulation, b.scope.sampleUniverse, b.scope.studyPopulation, b.scope.participants ?? '', b.scope.externalPopulation, b.scope.externalValidity] : []),
  );
  texts.push(...d.flashcards.flatMap((f) => [f.topic, f.front, f.back]));
  const all = texts.join('\n');
  for (const tok of numberTokens(all)) if (!tok.some((r) => allowed.has(r))) errors.push(`Número ausente da fonte: ${tok[0]}`);
  if (/\b(comprova|cura|revoluciona|milagr)/i.test(all)) errors.push('Linguagem sensacionalista.');
  if (looksLikeInjection(all)) errors.push('Texto com padrão de instrução maliciosa.');
  return [...new Set(errors)].slice(0, 20);
}

/** Gera (ou devolve) o aprofundamento da análise. Bloqueado fica guardado com os erros, sem nova chamada. */
export async function generateDeepDive(db: Db, cfg: Config, provider: AiProvider | null, analysisId: string): Promise<'ready' | 'blocked' | 'generating'> {
  if (!aiReady(cfg, provider)) throw new AppError(503, 'ai_unavailable', 'O modo aprofundamento ainda não está disponível para este artigo.');
  const now = nowIso();
  const claimed = db.tx(() => {
    const cur = db.get<{ status: string; updated_at: string; prompt_version: string | null }>('SELECT status, updated_at, prompt_version FROM deep_dives WHERE analysis_id = ?', analysisId);
    // Pronto numa versão antiga do prompt: gera de novo no modelo atual (com os blocos do Figma).
    const stale = cur?.status === 'ready' && cur.prompt_version !== DEEPDIVE_PROMPT_VERSION && cur.prompt_version !== 'demo';
    if (cur && !stale && (cur.status !== 'generating' || Date.now() - Date.parse(cur.updated_at) < GENERATING_LOCK_MS)) return cur.status as 'ready' | 'blocked' | 'generating';
    checkCaps(db, cfg, 'deepdive', MAX_DEEPDIVES_PER_DAY);
    db.run(`INSERT INTO deep_dives (analysis_id, status, created_at, updated_at) VALUES (?, 'generating', ?, ?)
            ON CONFLICT(analysis_id) DO UPDATE SET status = 'generating', updated_at = excluded.updated_at`, analysisId, now, now);
    return null;
  });
  if (claimed) return claimed;
  const m = material(db, analysisId);
  const model = cfg.OPENAI_EDITORIAL_MODEL!;
  try {
    const r = await provider.structured({
      model, system: DEEPDIVE, user: `<extracao>\n${m.extraction}\n</extracao>\n${m.doc}`, name: 'deep_dive', schema: deepDiveSchema, maxOutputTokens: Math.max(cfg.AI_MAX_OUTPUT_TOKENS, DEEPDIVE_MAX_OUTPUT), timeoutMs: DEEPDIVE_TIMEOUT_MS,
    });
    record(db, 'deepdive', model, DEEPDIVE_PROMPT_VERSION, r.usage, r.parsed ? 'ok' : 'invalid', m.articleId);
    const errors = r.refusal ? [`Modelo recusou: ${r.refusal.slice(0, 200)}`] : r.parsed ? validateDeepDive(r.parsed, m.extraction, m.doc) : [`Schema inválido: ${r.parseError}`];
    const status = errors.length ? 'blocked' : 'ready';
    db.run('UPDATE deep_dives SET status = ?, payload = ?, errors = ?, model = ?, prompt_version = ?, updated_at = ? WHERE analysis_id = ?',
      status, r.parsed ? JSON.stringify(r.parsed) : null, errors.length ? JSON.stringify(errors) : null, model, DEEPDIVE_PROMPT_VERSION, nowIso(), analysisId);
    return status;
  } catch (e) {
    // Falha de rede ou do provedor: libera a trava para tentar de novo.
    db.run("DELETE FROM deep_dives WHERE analysis_id = ? AND status = 'generating'", analysisId);
    process.stdout.write(JSON.stringify({ t: nowIso(), level: 'warn', svc: 'deepdive', event: 'generate_failed', analysisId, error: String((e as Error)?.message ?? e).slice(0, 300) }) + '\n');
    throw e instanceof AppError ? e : new AppError(502, 'ai_failed', 'Não foi possível preparar o modo aprofundamento agora. Tente de novo em instantes.');
  }
}

export function readDeepDive(db: Db, analysisId: string) {
  const row = db.get<{ status: string; payload: string | null; errors: string | null; model: string | null; prompt_version: string | null; updated_at: string }>(
    'SELECT status, payload, errors, model, prompt_version, updated_at FROM deep_dives WHERE analysis_id = ?', analysisId,
  );
  if (!row) return null;
  const raw = row.payload ? json<Record<string, unknown> | null>(row.payload, null) : null;
  // Conteúdo da versão 1 (sem os blocos do modelo) continua legível: os blocos entram vazios.
  const parsed = raw ? deepDiveSchema.safeParse('blocks' in raw ? raw : { ...raw, blocks: emptyDeepBlocks }) : null;
  return { stale: row.prompt_version !== DEEPDIVE_PROMPT_VERSION && row.prompt_version !== 'demo', status: row.status, content: parsed?.success ? parsed.data : null, errors: json<string[]>(row.errors ?? '[]', []), model: row.model ?? '', promptVersion: row.prompt_version ?? '', updatedAt: row.updated_at };
}

/** Retorno sobre a explicação do leitor. O texto do leitor não é gravado. */
export async function explainFeedback(db: Db, cfg: Config, provider: AiProvider | null, analysisId: string, text: string): Promise<ExplainFeedback> {
  if (!aiReady(cfg, provider)) throw new AppError(503, 'ai_unavailable', 'O retorno automático ainda não está disponível.');
  checkCaps(db, cfg, 'deepdive_feedback', MAX_FEEDBACKS_PER_DAY);
  const m = material(db, analysisId);
  const clean = text.replace(/<\/?explicacao>/gi, '');
  const model = cfg.OPENAI_EDITORIAL_MODEL!;
  const r = await provider.structured({
    model, system: FEEDBACK, user: `<extracao>\n${m.extraction}\n</extracao>\n<explicacao>\n${clean}\n</explicacao>`, name: 'explain_feedback', schema: explainFeedbackSchema, maxOutputTokens: 1200,
  });
  record(db, 'deepdive_feedback', model, FEEDBACK_PROMPT_VERSION, r.usage, r.parsed ? 'ok' : 'invalid', m.articleId);
  if (!r.parsed) throw new AppError(502, 'ai_failed', 'Não foi possível avaliar sua explicação agora. Tente de novo.');
  return r.parsed;
}
