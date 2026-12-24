// Administração editorial. Papel verificado no servidor em toda rota.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getTicket, staffList, staffReply, staffSetStatus } from '../modules/support.ts';
import { idParam, reviewDecisionInput, adminIngestionInput, adminProcessJobsInput, adminPublishEditionInput, adminReportInput, adminFlagInput, adminPlanInput, adminUserInput } from '@jm/contracts';
import { AppError, localDate, nowIso } from '../lib/util.ts';
import { loadPricing } from '../ai/analysis.ts';
import { audit, IMPLEMENTED_FLAGS } from '../modules/audit.ts';
import { listPlans } from '../modules/billing.ts';
import { editionDto } from '../modules/content.ts';
import { composeEdition, decide, editionRevision, publishEdition, reviewDetail, reviewQueue } from '../modules/editorial.ts';
import { automaticSources, importOfficial, officialInput } from '../modules/monitor.ts';
import { enqueue, requeue } from '../modules/jobs.ts';
import { defaultDeps, workOnce } from '../worker/runner.ts';
import { upsertRecord } from '../worker/ingestion.ts';
import { pubmedAdapter } from '../sources/pubmed.ts';
import { requireRole, type Ctx } from './app.ts';
import { getReceipt, receiveBatch } from '../modules/intake.ts';

const dateParam = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

const MAX_JOBS_PER_REQUEST = 3;

export async function adminRoutes(app: FastifyInstance, { db, cfg }: Ctx) {
  const editor = (req: Parameters<typeof requireRole>[0]) => requireRole(req, 'editor', 'admin');
  const admin = (req: Parameters<typeof requireRole>[0]) => requireRole(req, 'admin');

  app.post('/admin/monitor/sync', async (req) => {
    const u = editor(req);
    const { source } = z.object({ source: z.string().refine((s) => automaticSources.includes(s)) }).parse(req.body);
    const job = enqueue(db, 'monitor', `monitor:${source}:${Math.floor(Date.now() / 3600000)}`, { source });
    audit(db, u.id, 'monitor.queued', 'job', job.id, { source });
    return job;
  });
  app.post('/admin/monitor/documents', async (req) => {
    const u = editor(req);
    const item = importOfficial(db, officialInput.parse(req.body));
    audit(db, u.id, 'monitor.imported', 'document', item.id, { source: item.source });
    return item;
  });

  app.get('/admin/overview', async (req) => {
    editor(req);
    const count = (sql: string) => db.get<{ n: number }>(sql)!.n;
    return {
      reviews: Object.fromEntries(db.all<{ status: string; n: number }>('SELECT status, COUNT(*) AS n FROM analyses GROUP BY status').map((r) => [r.status, r.n])),
      jobs: Object.fromEntries(db.all<{ status: string; n: number }>('SELECT status, COUNT(*) AS n FROM jobs GROUP BY status').map((r) => [r.status, r.n])),
      articles: { total: count('SELECT COUNT(*) AS n FROM articles WHERE is_demo = 0'), eligible: count("SELECT COUNT(*) AS n FROM articles WHERE is_demo = 0 AND triage_status = 'eligible'") },
      openReports: count("SELECT COUNT(*) AS n FROM error_reports WHERE status IN ('open','investigating')"),
      duplicateCandidates: count("SELECT COUNT(*) AS n FROM duplicate_candidates WHERE status = 'open'"),
      ai: { configured: !!cfg.OPENAI_API_KEY, analysisModel: cfg.OPENAI_ANALYSIS_MODEL ?? null, editorialModel: cfg.OPENAI_EDITORIAL_MODEL ?? null },
      today: localDate(cfg.APP_TIMEZONE),
    };
  });

  // ---------- Revisão ----------
  app.get('/admin/reviews', async (req) => {
    editor(req);
    const { status } = z.object({ status: z.enum(['in_review', 'blocked', 'rejected', 'published', 'superseded', 'demo']).optional() }).parse(req.query);
    return { items: reviewQueue(db, status) };
  });
  app.get('/admin/reviews/:id', async (req) => {
    editor(req);
    return reviewDetail(db, idParam.parse(req.params).id);
  });
  app.post('/admin/reviews/:id/decision', async (req) => {
    const u = editor(req);
    const { id } = idParam.parse(req.params);
    return decide(db, u, id, reviewDecisionInput.parse(req.body));
  });

  // ---------- Ingestão e jobs ----------
  app.post('/admin/ingestion/run', async (req) => {
    const u = editor(req);
    const { topic } = adminIngestionInput.parse(req.body ?? {});
    const topics = db.all<{ slug: string }>(
      `SELECT slug FROM topics WHERE enabled = 1 AND source_query IS NOT NULL ${topic ? 'AND slug = ?' : ''}`, ...(topic ? [topic] : []),
    );
    if (!topics.length) throw new AppError(404, 'topic_not_found', 'Nenhum tema habilitado com consulta.');
    const stamp = nowIso().slice(0, 16);
    const jobs = topics.map((t) => enqueue(db, 'discover', `discover:pubmed:${t.slug}:manual:${stamp}`, { topic: t.slug }));
    audit(db, u.id, 'ingestion.requested', 'topic', topic ?? '*', { jobs: jobs.length });
    return { jobs, note: 'Jobs enfileirados. O worker (npm run worker) processa; ou use "Processar fila agora".' };
  });
  // Novo artigo: importa um estudo pelo PMID (só o PubMed, host da allowlist) e manda para a fila de análise como os da coleta.
  app.post('/admin/articles/import', async (req) => {
    const u = editor(req);
    const { pmid, topic } = z.strictObject({ pmid: z.string().trim().regex(/^\d{1,9}$/, 'PMID são só números.'), topic: z.string().max(80) }).parse(req.body);
    const t = db.get<{ id: string }>('SELECT id FROM topics WHERE slug = ? AND enabled = 1', topic);
    if (!t) throw new AppError(404, 'topic_not_found', 'Tema não encontrado.');
    const src = db.get<{ id: string }>("SELECT id FROM sources WHERE slug = 'pubmed' AND enabled = 1");
    if (!src) throw new AppError(409, 'source_disabled', 'A fonte PubMed está desligada.');
    const [rec] = await pubmedAdapter(cfg).fetchDetails([pmid]);
    if (!rec) throw new AppError(404, 'pmid_not_found', 'Esse PMID não foi encontrado no PubMed.');
    const r = upsertRecord(db, src.id, t.id, rec);
    audit(db, u.id, 'article.imported', 'article', r.articleId, { pmid, topic, inserted: r.inserted, queued: r.queued });
    return { ...r, title: rec.title };
  });
  app.post('/admin/jobs/process', async (req) => {
    const u = editor(req);
    const { max } = adminProcessJobsInput.parse(req.body ?? {});
    const deps = defaultDeps(db, cfg);
    let n = 0;
    // Vai até MAX_JOBS_PER_REQUEST jobs por chamada, mesmo que `max` peça mais (o painel pede 5): cada análise de IA
    // pode levar minutos e a função tem 300 s. O prazo só é conferido ANTES de iniciar cada job; um job em andamento
    // termina (ou perde a posse e é retomado pelo próximo ciclo). `processed` diz quantos rodaram de fato.
    const deadline = Date.now() + 25_000;
    while (n < Math.min(max, MAX_JOBS_PER_REQUEST) && Date.now() < deadline && (await workOnce(db, cfg, deps, `api:${u.id}`))) n++;
    return { processed: n };
  });
  app.get('/admin/jobs', async (req) => {
    editor(req);
    const { status } = z.object({ status: z.string().max(20).optional() }).parse(req.query);
    return {
      items: db.all(
        `SELECT id, type, idempotency_key, status, attempts, max_attempts, next_run_at, last_error, result, updated_at FROM jobs ${status ? 'WHERE status = ?' : ''} ORDER BY updated_at DESC LIMIT 100`,
        ...(status ? [status] : []),
      ),
      runs: db.all('SELECT r.*, t.slug AS topic FROM ingestion_runs r LEFT JOIN topics t ON t.id = r.topic_id ORDER BY started_at DESC LIMIT 30'),
    };
  });
  app.post('/admin/jobs/:id/retry', async (req) => {
    const u = editor(req);
    const { id } = idParam.parse(req.params);
    if (Number(requeue(db, id).changes) !== 1) throw new AppError(409, 'not_retryable', 'Apenas jobs falhos ou bloqueados podem ser reprocessados.');
    audit(db, u.id, 'job.requeued', 'job', id);
    return { ok: true };
  });

  // ---------- Edições ----------
  app.get('/admin/editions', async (req) => {
    editor(req);
    return { items: db.all('SELECT e.*, (SELECT COUNT(*) FROM edition_items i WHERE i.edition_id = e.id) AS items FROM editions e ORDER BY edition_date DESC, version DESC LIMIT 60') };
  });
  app.post('/admin/editions/:date/compose', async (req) => {
    const u = editor(req);
    const { date } = dateParam.parse(req.params);
    const r = composeEdition(db, date);
    audit(db, u.id, 'edition.composed', 'edition', r.editionId, { date, items: r.items });
    return r;
  });
  app.get('/admin/editions/:date/preview', async (req) => {
    const u = editor(req);
    const { date } = dateParam.parse(req.params);
    const e = db.get("SELECT * FROM editions WHERE edition_date = ? AND is_demo = 0 ORDER BY version DESC LIMIT 1", date);
    if (!e) return { status: null, editionId: null, revision: null, edition: null };
    return { status: e.status, editionId: e.id as string, revision: editionRevision(db, e.id as string), edition: editionDto(db, e, u.id) };
  });
  // Montar edição: só no rascunho. Sobe/desce dentro do mesmo bloco, vira manchete (a antiga desce para o topo dos secundários) ou sai da edição.
  app.patch('/admin/editions/:id/items/:item', async (req) => {
    const u = editor(req);
    const { id: eid, item } = z.object({ id: z.string().max(64), item: z.string().max(64) }).parse(req.params);
    const { action } = z.strictObject({ action: z.enum(['up', 'down', 'headline', 'remove']) }).parse(req.body);
    const e = db.get<{ status: string }>('SELECT status FROM editions WHERE id = ?', eid);
    if (!e) throw new AppError(404, 'not_found', 'Edição não encontrada.');
    if (e.status !== 'draft') throw new AppError(409, 'not_draft', 'Só o rascunho pode ser alterado. Componha um novo rascunho para mudar uma edição publicada.');
    type It = { article_id: string; slot: string; section_topic_id: string | null; position: number };
    const items = db.all<It>('SELECT article_id, slot, section_topic_id, position FROM edition_items WHERE edition_id = ? ORDER BY position', eid);
    const it = items.find((x) => x.article_id === item) ?? items.find((x) => x.article_id === db.get<{ article_id: string }>('SELECT article_id FROM analyses WHERE id = ?', item)?.article_id);
    if (!it) throw new AppError(404, 'not_found', 'Estudo não está nesta edição.');
    const setPos = (a: string, pos: number) => db.run('UPDATE edition_items SET position = ? WHERE edition_id = ? AND article_id = ?', pos, eid, a);
    db.tx(() => {
      if (action === 'remove') {
        if (it.slot === 'headline') throw new AppError(400, 'headline', 'Troque a manchete antes de tirar este estudo.');
        db.run('DELETE FROM edition_items WHERE edition_id = ? AND article_id = ?', eid, it.article_id);
      } else if (action === 'headline') {
        if (it.slot === 'headline') return;
        const old = items.find((x) => x.slot === 'headline');
        const min = Math.min(...items.map((x) => x.position));
        if (old) db.run("UPDATE edition_items SET slot = 'secondary', section_topic_id = NULL WHERE edition_id = ? AND article_id = ?", eid, old.article_id);
        db.run("UPDATE edition_items SET slot = 'headline', section_topic_id = NULL, position = ? WHERE edition_id = ? AND article_id = ?", min - 2, eid, it.article_id);
        if (old) setPos(old.article_id, min - 1);
      } else {
        const group = items.filter((x) => x.slot === it.slot && x.section_topic_id === it.section_topic_id);
        const k = group.indexOf(it);
        const other = group[action === 'up' ? k - 1 : k + 1];
        if (!other) return;
        setPos(it.article_id, other.position);
        setPos(other.article_id, it.position);
      }
    });
    audit(db, u.id, `edition.item_${action}`, 'edition', eid, { article: it.article_id });
    return { ok: true };
  });
  app.post('/admin/editions/:date/publish', async (req) => {
    const u = editor(req);
    // editionId (opcional): o rascunho exibido na prévia. Sem ele, publica o rascunho mais novo da data
    // (compatibilidade com chamadas antigas por data); com ele, 409 se o rascunho mudou desde a prévia.
    // revision (opcional): composição conferida na prévia; 409 se alguém mexeu na manchete/ordem depois.
    const { editionId, revision } = adminPublishEditionInput.parse(req.body ?? {});
    return publishEdition(db, u, dateParam.parse(req.params).date, editionId, revision);
  });

  // ---------- Fontes, custos, relatos ----------
  app.get('/admin/sources', async (req) => {
    editor(req);
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    return { items: db.all(`SELECT s.slug, s.name, s.kind, s.status, s.enabled, s.official_url, s.license_notes, s.last_success_at, s.last_error, s.rate_limit_per_sec,
      (SELECT COUNT(*) FROM articles a WHERE a.source_id = s.id AND a.created_at >= ?) AS month, (SELECT COUNT(*) FROM articles a WHERE a.source_id = s.id) AS total
      FROM sources s ORDER BY s.enabled DESC, s.name`, since) };
  });
  app.get('/admin/sources/:slug', async (req) => {
    editor(req);
    const { slug } = z.object({ slug: z.string().min(1).max(80) }).parse(req.params);
    const source = db.get<{ id: string }>('SELECT id, slug, name, kind, status, enabled, official_url, license_notes, last_success_at, last_error, rate_limit_per_sec FROM sources WHERE slug = ?', slug);
    if (!source) throw new AppError(404, 'not_found', 'Fonte não encontrada.');
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const n = (sql: string, ...a: string[]) => Number(db.get<{ n: number }>(sql, ...a)?.n ?? 0);
    const { id: sid, ...rest } = source;
    return {
      source: rest,
      month: n('SELECT COUNT(*) AS n FROM articles WHERE source_id = ? AND created_at >= ?', sid, since),
      total: n('SELECT COUNT(*) AS n FROM articles WHERE source_id = ?', sid),
      runs: db.all("SELECT type, status, created_at, updated_at, last_error FROM jobs WHERE idempotency_key LIKE ? OR idempotency_key LIKE ? ORDER BY created_at DESC LIMIT 100", `monitor:${slug}:%`, `discover:${slug}:%`),
      ingestion: db.all('SELECT started_at, finished_at, status, found, inserted, duplicates, error FROM ingestion_runs WHERE source_id = ? ORDER BY started_at DESC LIMIT 100', sid),
      history: db.all("SELECT e.action, e.created_at, COALESCE(u.email, 'Sistema') AS actor FROM audit_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.target_id = ? OR e.detail LIKE ? ORDER BY e.created_at DESC LIMIT 30", sid, `%"source":"${slug}"%`),
    };
  });
  app.get('/admin/ai-detail', async (req) => {
    editor(req);
    return {
      prompts: db.all('SELECT task, prompt_version, COUNT(*) AS calls, MAX(created_at) AS last, SUM(cost_usd) AS cost_usd FROM ai_usage GROUP BY task, prompt_version ORDER BY task, last DESC'),
      history: db.all('SELECT u.created_at, u.task, u.model, u.prompt_version, u.input_tokens, u.output_tokens, u.cost_usd, u.status, a.original_title AS title FROM ai_usage u LEFT JOIN articles a ON a.id = u.article_id ORDER BY u.created_at DESC LIMIT 50'),
      quality: db.all("SELECT status, COUNT(*) AS n FROM analyses GROUP BY status"),
      scores: db.all('SELECT quality_score AS score, COUNT(*) AS n FROM editorial_reviews WHERE quality_score IS NOT NULL GROUP BY quality_score ORDER BY quality_score'),
    };
  });
  app.get('/admin/ai-usage', async (req) => {
    editor(req);
    const p = loadPricing();
    return {
      pricing: { version: p.version, configuredModels: Object.keys(p.models), note: p.version ? 'Custo estimado por tokens × tabela versionada. Confira a cobrança real no painel da OpenAI.' : 'Tabela de preços não configurada (apps/server/config/ai-pricing.json): custos não calculados.' },
      byDay: db.all(
        `SELECT substr(created_at, 1, 10) AS day, task, model, COUNT(*) AS calls, SUM(input_tokens) AS input_tokens, SUM(cached_tokens) AS cached_tokens,
                SUM(output_tokens) AS output_tokens, SUM(cost_usd) AS cost_usd, COUNT(DISTINCT article_id) AS articles
           FROM ai_usage GROUP BY day, task, model ORDER BY day DESC LIMIT 90`,
      ),
      totals: db.get(
        `SELECT COUNT(DISTINCT article_id) AS processed, SUM(cost_usd) AS cost_usd,
                (SELECT COUNT(*) FROM analyses WHERE status = 'published' AND is_demo = 0) AS approved FROM ai_usage`,
      ),
      budget: { dailyUsd: cfg.AI_DAILY_BUDGET_USD ?? null, monthlyUsd: cfg.AI_MONTHLY_BUDGET_USD ?? null, maxArticlesPerDay: cfg.AI_MAX_ARTICLES_PER_DAY },
    };
  });
  app.get('/admin/reports', async (req) => {
    editor(req);
    return { items: db.all('SELECT r.id, r.message, r.status, r.created_at, a.id AS article_id, a.slug, a.original_title FROM error_reports r JOIN articles a ON a.id = r.article_id ORDER BY r.created_at DESC LIMIT 100') };
  });
  app.patch('/admin/reports/:id', async (req) => {
    const u = editor(req);
    const { id } = idParam.parse(req.params);
    const { status } = adminReportInput.parse(req.body);
    db.run('UPDATE error_reports SET status = ? WHERE id = ?', status, id);
    audit(db, u.id, 'report.status', 'report', id, { status });
    return { ok: true };
  });

  // ---------- Somente admin ----------
  app.get('/admin/flags', async (req) => {
    admin(req);
    // Mesmo motivo de allFlags: `key` precisa de apelido para voltar com nome no Turso.
    const items = db.all('SELECT key AS flag_key, enabled, rollout_percent, description, updated_at FROM feature_flags ORDER BY key')
      .map(({ flag_key, ...r }) => ({ key: flag_key, ...r }));
    return { items, implemented: IMPLEMENTED_FLAGS };
  });
  app.patch('/admin/flags/:key', async (req) => {
    const u = admin(req);
    const { key } = z.object({ key: z.string().max(40) }).parse(req.params);
    const { enabled } = adminFlagInput.parse(req.body);
    if (enabled && !IMPLEMENTED_FLAGS.includes(key)) throw new AppError(409, 'not_implemented', 'Esta integração ainda não foi implementada; a flag não pode ser ligada.');
    if (Number(db.run('UPDATE feature_flags SET enabled = ?, updated_at = ? WHERE key = ?', enabled ? 1 : 0, nowIso(), key).changes) !== 1) throw new AppError(404, 'not_found', 'Flag inexistente.');
    audit(db, u.id, 'flag.changed', 'flag', key, { enabled });
    return { ok: true };
  });
  app.get('/admin/plans', async (req) => {
    admin(req);
    return { items: listPlans(db, true) };
  });
  app.patch('/admin/plans/:id', async (req) => {
    const u = admin(req);
    const { id } = idParam.parse(req.params);
    const body = adminPlanInput.parse(req.body);
    db.run(
      'UPDATE plans SET name = COALESCE(?, name), price_cents = COALESCE(?, price_cents), active = COALESCE(?, active) WHERE id = ?',
      body.name ?? null, body.priceCents ?? null, body.active === undefined ? null : body.active ? 1 : 0, id,
    );
    audit(db, u.id, 'plan.changed', 'plan', id, body);
    return { items: listPlans(db, true) };
  });
  app.get('/admin/users', async (req) => {
    admin(req);
    // Contas cadastradas (sem visitantes). q procura por nome ou e-mail, para achar quem promover à equipe.
    const { q } = z.object({ q: z.string().trim().max(120).optional() }).parse(req.query);
    const like = q ? `%${q.replace(/[%_]/g, '')}%` : null;
    return { items: db.all(`SELECT id, email, display_name, role, status, staff_function, verified_at, created_at FROM users
      WHERE is_guest = 0 ${like ? 'AND (email LIKE ? OR display_name LIKE ?)' : ''} ORDER BY created_at DESC LIMIT 200`, ...(like ? [like, like] : [])) };
  });
  app.patch('/admin/users/:id', async (req) => {
    const u = admin(req);
    const { id } = idParam.parse(req.params);
    const body = adminUserInput.parse(req.body);
    if (id === u.id) throw new AppError(409, 'self_change', 'Você não pode alterar o próprio papel ou status.');
    // Checagem do alvo, papel, revogação e auditoria numa transação só: nada fica pela metade nem entre leitura e escrita.
    return db.tx(() => {
      const target = db.get<{ role: string; verified_at: string | null }>('SELECT role, verified_at FROM users WHERE id = ? AND is_guest = 0', id);
      if (!target) throw new AppError(404, 'not_found', 'Usuário não encontrado.');
      // Promover vale como comprovação do e-mail: quem promove responde por ele (Matheus, 2026-12-08). Sem código por e-mail
      // e sem sair da conta: a pessoa vira equipe na hora. Rebaixar ou desativar ainda derruba as sessões.
      const promote = !!body.role && body.role !== 'reader';
      db.run(`UPDATE users SET role = COALESCE(?, role), status = COALESCE(?, status)${promote ? ', verified_at = COALESCE(verified_at, ?)' : ''} WHERE id = ?`, body.role ?? null, body.status ?? null, ...(promote ? [nowIso()] : []), id);
      const rank: Record<string, number> = { reader: 0, editor: 1, admin: 2 };
      if (body.status === 'disabled' || (body.role && rank[body.role]! < (rank[target.role] ?? 0))) db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', nowIso(), id);
      audit(db, u.id, 'user.changed', 'user', id, body);
      return { ok: true };
    });
  });
  app.get('/admin/audit', async (req) => {
    admin(req);
    const q = z.object({ q: z.string().trim().max(120).optional(), area: z.string().max(40).optional(), days: z.coerce.number().int().min(1).max(3650).optional(), page: z.coerce.number().int().min(1).max(10_000).default(1) }).parse(req.query);
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (q.q) { where.push('(a.action LIKE ? OR u.email LIKE ? OR a.target_id = ?)'); args.push(`%${q.q}%`, `%${q.q}%`, q.q); }
    if (q.area) { where.push('a.action LIKE ?'); args.push(`${q.area}.%`); }
    if (q.days) { where.push('a.created_at >= ?'); args.push(new Date(Date.now() - q.days * 86_400_000).toISOString()); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const from = `FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id ${w}`;
    return {
      items: db.all(`SELECT a.action, a.target_type, a.target_id, a.detail, a.created_at, u.email AS actor ${from} ORDER BY a.created_at DESC LIMIT 20 OFFSET ?`, ...args, (q.page - 1) * 20),
      total: db.get<{ n: number }>(`SELECT COUNT(*) AS n ${from}`, ...args)!.n,
      areas: db.all<{ a: string }>("SELECT DISTINCT substr(action, 1, instr(action, '.') - 1) AS a FROM audit_events WHERE instr(action, '.') > 0 ORDER BY a").map((r) => r.a),
    };
  });
  // 09 · Integrações (Figma 4545:9246): só diz se está configurada. Nenhum pedaço de chave sai do servidor.
  app.get('/admin/integrations', async (req) => {
    admin(req);
    return { items: [
      { name: 'Gateway de pagamento', use: 'Cobranças e reembolsos', state: cfg.PAYMENT_PROVIDER === 'sandbox' ? 'test' : 'on', key: !!cfg.PAYMENT_WEBHOOK_SECRET },
      { name: 'E-mail transacional', use: 'Código de login e avisos', state: cfg.AUTH_EMAIL_PROVIDER === 'resend' ? 'on' : 'console', key: !!cfg.AUTH_EMAIL_API_KEY },
      { name: 'PubMed (NCBI)', use: 'Coleta de estudos', state: 'on', key: !!cfg.NCBI_API_KEY },
      { name: 'Crossref', use: 'Conferência de DOI e retratações', state: 'on', key: null },
      { name: 'OpenAI', use: 'Análise, títulos e Modo Interativo', state: cfg.OPENAI_API_KEY ? 'on' : 'off', key: !!cfg.OPENAI_API_KEY },
      { name: 'Recomendador', use: 'Ordem dos estudos por leitor', state: cfg.RECOMMENDER_URL ? 'on' : 'off', key: !!cfg.RECOMMENDER_TOKEN },
      { name: 'Armazenamento de arquivos', use: 'Imagens e PDFs', state: 'none', key: null },
    ] };
  });

  // ---------- Solicitações da central de ajuda ----------
  const ticketParam = z.object({ id: z.string().max(64) });
  const statusEnum = z.enum(['aberta', 'em_andamento', 'aguardando_voce', 'respondida', 'encerrada']);
  app.get('/admin/support', async (req) => {
    editor(req);
    const { status } = z.object({ status: statusEnum.optional() }).parse(req.query);
    return { items: staffList(db, status) };
  });
  app.get('/admin/support/:id', async (req) => {
    const u = editor(req);
    return getTicket(db, ticketParam.parse(req.params).id, { id: u.id, staff: true });
  });
  app.post('/admin/support/:id/messages', async (req) => {
    const u = editor(req);
    const b = z.strictObject({ body: z.string().trim().min(1).max(5000), status: statusEnum.exclude(['aberta']).default('aguardando_voce') }).parse(req.body);
    await staffReply(db, cfg, ticketParam.parse(req.params).id, u.id, b.body, b.status);
    return { ok: true };
  });
  app.patch('/admin/support/:id', async (req) => {
    const u = editor(req);
    staffSetStatus(db, ticketParam.parse(req.params).id, u.id, z.strictObject({ status: statusEnum }).parse(req.body).status);
    return { ok: true };
  });
  // Lotes de agentes externos (contrato ${INTAKE_SCHEMA_VERSION} em @jm/contracts). Intercâmbio por arquivo: quem envia é o admin
  // autenticado; o agente declarado no lote é só proveniência. Recebido ≠ processado ≠ publicado.
  app.post('/admin/intake/batches', { bodyLimit: 2 * 1024 * 1024 }, async (req) => receiveBatch(db, admin(req), req.body));
  app.get('/admin/intake/batches/:batchId', async (req) => {
    const u = admin(req);
    return getReceipt(db, u, z.object({ batchId: z.string().min(1).max(128) }).parse(req.params).batchId);
  });
}
