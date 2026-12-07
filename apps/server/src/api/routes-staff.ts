// Rotas novas do painel v2 (Figma "Dashboard", 03/12/2026): avaliações da plataforma, gestão da equipe e sessões da conta.
// Papel verificado no servidor em toda rota; a UI só esconde.
import type { FastifyInstance } from 'fastify';
import { ensureAnalysisJob } from '../worker/ingestion.ts';
import { z } from 'zod';
import { AppError, id as newId, nowIso } from '../lib/util.ts';
import { audit } from '../modules/audit.ts';
import { reviewDetail } from '../modules/editorial.ts';
import { sendMail } from '../modules/auth.ts';
import { json } from '../db/index.ts';
import { requireRole, requireUser, type Ctx } from './app.ts';

type EvalRow = { id: string; review_status: string; internal_note: string | null; anonymous: number; answers_json: string; nps: number | null; has_shot: number; created_at: string; email: string | null; display_name: string | null };

export async function staffRoutes(app: FastifyInstance, { db, cfg }: Ctx) {
  // ---------- Avaliações e sugestões (respostas do formulário /avaliacao) ----------
  app.get('/admin/evaluations', async (req) => {
    requireRole(req, 'editor', 'admin');
    const rows = db.all<EvalRow>(
      `SELECT e.id, e.review_status, e.internal_note, e.anonymous, e.answers_json, e.nps, (e.screenshot_base64 IS NOT NULL) AS has_shot, e.created_at, u.email, u.display_name
       FROM platform_evaluations e LEFT JOIN users u ON u.id = e.user_id ORDER BY e.created_at DESC LIMIT 500`,
    );
    const scores = rows.map((r) => r.nps).filter((n): n is number => typeof n === 'number');
    const prom = scores.filter((n) => n >= 9).length, det = scores.filter((n) => n <= 6).length;
    return {
      summary: { total: rows.length, withNps: scores.length, promoters: prom, passives: scores.length - prom - det, detractors: det, nps: scores.length ? Math.round(((prom - det) / scores.length) * 100) : null },
      items: rows.map((r) => ({
        id: r.id, createdAt: r.created_at, nps: r.nps, hasScreenshot: !!r.has_shot, status: r.review_status, note: r.internal_note,
        // Resposta anônima não guarda nem mostra identidade.
        who: r.anonymous || !r.email ? null : { name: r.display_name, email: r.email },
        answers: JSON.parse(r.answers_json) as Record<string, unknown>,
      })),
    };
  });
  // Estado da resposta no painel: abrir marca como lida; "encaminhada" quando vai para suporte ou produto.
  app.patch('/admin/evaluations/:id', async (req) => {
    const u = requireRole(req, 'editor', 'admin');
    const { id } = z.object({ id: z.string().max(64) }).parse(req.params);
    const b = z.strictObject({ status: z.enum(['nova', 'lida', 'encaminhada']).optional(), note: z.string().trim().max(2000).nullable().optional() })
      .refine((x) => x.status !== undefined || x.note !== undefined, 'Nada para alterar.').parse(req.body);
    const cur = db.get<{ review_status: string; internal_note: string | null }>('SELECT review_status, internal_note FROM platform_evaluations WHERE id = ?', id);
    if (!cur) throw new AppError(404, 'not_found', 'Resposta não encontrada.');
    const status = b.status ?? cur.review_status, note = b.note === undefined ? cur.internal_note : b.note || null;
    db.run('UPDATE platform_evaluations SET review_status = ?, internal_note = ? WHERE id = ?', status, note, id);
    audit(db, u.id, 'evaluation.update', 'evaluation', id, { status, noteChanged: b.note !== undefined });
    return { id, status, note };
  });
  app.get('/admin/evaluations/:id/screenshot', async (req, reply) => {
    requireRole(req, 'editor', 'admin');
    const { id } = z.object({ id: z.string().max(64) }).parse(req.params);
    const r = db.get<{ screenshot_mime: string | null; screenshot_base64: string | null }>('SELECT screenshot_mime, screenshot_base64 FROM platform_evaluations WHERE id = ?', id);
    if (!r?.screenshot_base64 || !r.screenshot_mime) throw new AppError(404, 'not_found', 'Sem captura.');
    return reply.header('content-type', r.screenshot_mime).header('cache-control', 'private, no-store').send(Buffer.from(r.screenshot_base64, 'base64'));
  });

  // ---------- Gestão da equipe (só admin): entregas registradas no painel ----------
  app.get('/admin/team', async (req) => {
    requireRole(req, 'admin');
    const monthStart = `${nowIso().slice(0, 7)}-01`;
    const items = db.all<Record<string, unknown>>(
      `SELECT u.id, u.email, u.display_name, u.role, u.status, u.verified_at, u.created_at, u.staff_function,
         (SELECT COUNT(*) FROM editorial_reviews r WHERE r.reviewer_id = u.id AND r.created_at >= ?) AS reviews_month,
         (SELECT COUNT(*) FROM editorial_reviews r WHERE r.reviewer_id = u.id) AS reviews_total,
         (SELECT MAX(r.created_at) FROM editorial_reviews r WHERE r.reviewer_id = u.id) AS last_review_at,
         (SELECT MAX(s.last_seen_at) FROM sessions s WHERE s.user_id = u.id) AS last_seen_at
       FROM users u WHERE u.role IN ('editor','admin') AND u.is_guest = 0 ORDER BY u.role DESC, u.email`,
      monthStart,
    );
    return { monthStart, items };
  });

  // ---------- Minha conta: sessões ativas ----------
  app.get('/me/sessions', async (req) => {
    const u = requireUser(req);
    const items = db.all<{ id: string; created_at: string; last_seen_at: string | null; expires_at: string }>(
      'SELECT id, created_at, last_seen_at, expires_at FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY COALESCE(last_seen_at, created_at) DESC',
      u.id, nowIso(),
    );
    return { items: items.map((s) => ({ id: s.id, createdAt: s.created_at, lastSeenAt: s.last_seen_at, current: s.id === u.sessionId })) };
  });
  app.post('/me/sessions/revoke-others', async (req) => {
    const u = requireUser(req);
    const n = Number(db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id <> ? AND revoked_at IS NULL', nowIso(), u.id, u.sessionId).changes);
    audit(db, u.id, 'session.revoke_others', 'user', u.id, { count: n });
    return { ok: true, revoked: n };
  });
  app.delete('/me/sessions/:id', async (req) => {
    const u = requireUser(req);
    const { id } = z.object({ id: z.string().max(64) }).parse(req.params);
    if (id === u.sessionId) throw new AppError(409, 'current_session', 'Para encerrar esta sessão, use Sair.');
    const n = Number(db.run('UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL', nowIso(), id, u.id).changes);
    if (n !== 1) throw new AppError(404, 'not_found', 'Sessão não encontrada.');
    audit(db, u.id, 'session.revoked', 'session', id, {});
    return { ok: true };
  });

  // Ações em lote da Biblioteca: arquivar/desarquivar (some do site, nada é apagado) e encaminhar para análise e revisão.
  app.post('/admin/library/bulk', async (req) => {
    const u = requireRole(req, 'editor', 'admin');
    const { ids, action } = z.strictObject({ ids: z.array(z.string().max(64)).min(1).max(200), action: z.enum(['archive', 'unarchive', 'analyze']) }).parse(req.body);
    let changed = 0;
    db.tx(() => {
      for (const id of ids) {
        const art = db.get<{ publication_types: string | null }>('SELECT publication_types FROM articles WHERE id = ?', id);
        if (!art) continue;
        if (action === 'analyze') { if (ensureAnalysisJob(db, id, JSON.parse(art.publication_types ?? '[]') as string[], true)) changed++; continue; }
        changed += db.run(`UPDATE articles SET archived_at = ? WHERE id = ? AND archived_at IS ${action === 'archive' ? 'NULL' : 'NOT NULL'}`, action === 'archive' ? nowIso() : null, id).changes;
      }
      audit(db, u.id, `library.${action}`, 'article', ids.length === 1 ? ids[0]! : `${ids.length} artigos`, { ids, changed });
    });
    return { changed };
  });

  // ---------- Biblioteca de artigos (fase 2) ----------
  // Biblioteca de artigos (Figma "Desktop · Biblioteca · Lista"): abas, filtros, paginação de 10 e colunas da tela.
  const LIB_TABS: Record<string, string> = {
    andamento: "la.status IN ('in_review','blocked')", agendados: '0', publicados: "la.status = 'published'", rejeitados: "la.status = 'rejected'",
    arquivados: 'a.archived_at IS NOT NULL', retratados: "a.retraction_status <> 'none'", coletados: 'la.id IS NULL',
  };
  app.get('/admin/library', async (req) => {
    requireRole(req, 'editor', 'admin');
    const q = z.object({
      q: z.string().trim().max(120).optional(), tab: z.enum(['todos', ...Object.keys(LIB_TABS)] as [string, ...string[]]).default('todos'),
      area: z.string().max(80).optional(), journal: z.string().max(80).optional(), type: z.string().max(80).optional(),
      days: z.coerce.number().int().min(1).max(3650).optional(), page: z.coerce.number().int().min(1).max(10_000).default(1),
      status: z.string().max(20).optional(),
    }).parse(req.query);
    const LA = `LEFT JOIN analyses la ON la.id = (SELECT x.id FROM analyses x WHERE x.article_id = a.id AND x.status <> 'superseded' ORDER BY x.version DESC LIMIT 1)`;
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (q.q) { where.push('(a.original_title LIKE ? OR a.title_pt LIKE ? OR a.authors LIKE ? OR a.doi LIKE ? OR a.pmid = ?)'); args.push(`%${q.q}%`, `%${q.q}%`, `%${q.q}%`, `%${q.q}%`, q.q); }
    if (q.area) { where.push('EXISTS (SELECT 1 FROM article_topics t JOIN topics tp ON tp.id = t.topic_id WHERE t.article_id = a.id AND (tp.id = ? OR tp.parent_id = ?))'); args.push(q.area, q.area); }
    if (q.journal) { where.push('a.journal_id = ?'); args.push(q.journal); }
    if (q.type) { where.push('a.publication_types LIKE ?'); args.push(`%"${q.type}"%`); }
    if (q.days) { where.push('a.created_at >= ?'); args.push(new Date(Date.now() - q.days * 86_400_000).toISOString()); }
    if (q.status === 'blocked') where.push("la.status = 'blocked'");
    const base = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const tabWhere = q.tab === 'todos' ? base : `${base ? `${base} AND` : 'WHERE'} ${LIB_TABS[q.tab]}`;
    const total = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM articles a ${LA} ${tabWhere}`, ...args)!.n;
    const items = db.all(
      `SELECT a.id, a.slug, a.original_title, a.title_pt, a.authors, a.doi, a.pmid, a.canonical_url, a.publication_types, a.created_at, a.retraction_status, a.is_demo,
         j.title AS journal,
         (SELECT jc.stratum FROM journal_classifications jc WHERE jc.journal_id = a.journal_id ORDER BY jc.cycle DESC LIMIT 1) AS stratum,
         la.id AS analysis_id, la.status AS analysis_status, la.version AS analysis_version,
         (SELECT COALESCE(u.display_name, u.email) FROM editorial_reviews er JOIN users u ON u.id = er.reviewer_id WHERE er.analysis_id = la.id ORDER BY er.created_at DESC LIMIT 1) AS reviewer,
         (SELECT er.decision FROM editorial_reviews er WHERE er.analysis_id = la.id ORDER BY er.created_at DESC LIMIT 1) AS decision,
         (SELECT COUNT(*) FROM read_events r WHERE r.article_id = a.id) AS reads
       FROM articles a LEFT JOIN journals j ON j.id = a.journal_id ${LA}
       ${tabWhere} ORDER BY a.created_at DESC LIMIT 10 OFFSET ?`,
      ...args, (q.page - 1) * 10,
    );
    const counts = Object.fromEntries([['todos', base], ...Object.entries(LIB_TABS).map(([k, w]) => [k, `${base ? `${base} AND` : 'WHERE'} ${w}`])].map(([k, w]) =>
      [k, db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM articles a ${LA} ${w}`, ...args)!.n]));
    const options = {
      areas: db.all("SELECT id, label_pt AS label FROM topics WHERE level = 'area' ORDER BY label_pt"),
      journals: db.all('SELECT j.id, j.title AS label FROM journals j WHERE EXISTS (SELECT 1 FROM articles a WHERE a.journal_id = j.id) ORDER BY j.title LIMIT 200'),
      types: db.all<{ t: string }>("SELECT DISTINCT je.value AS t FROM articles a, json_each(a.publication_types) je ORDER BY t LIMIT 60").map((r) => r.t),
    };
    return { items, total, page: q.page, counts, options };
  });

  // Detalhe de um artigo da biblioteca (Figma "Biblioteca · Artigo"): tudo que existe no banco, sem inventar.
  app.get('/admin/articles/:id', async (req) => {
    requireRole(req, 'editor', 'admin');
    const { id } = z.object({ id: z.string().min(1).max(80) }).parse(req.params);
    const ar = db.get('SELECT ar.*, j.title AS journal FROM articles ar LEFT JOIN journals j ON j.id = ar.journal_id WHERE ar.id = ?', id);
    if (!ar) throw new AppError(404, 'not_found', 'Artigo não encontrado.');
    delete ar.image_data_base64;
    const last = db.get<{ id: string }>('SELECT id FROM analyses WHERE article_id = ? ORDER BY version DESC LIMIT 1', id);
    const n = (sql: string) => (db.get<{ n: number }>(sql, id)?.n ?? 0);
    return {
      article: { ...ar, authors: json(ar.authors, []), publication_types: json(ar.publication_types, []) },
      detail: last ? reviewDetail(db, last.id) : null,
      sources: db.all('SELECT external_id, retrieved_at, license, abstract_text FROM article_sources WHERE article_id = ?', id),
      topics: db.all('SELECT t.label_pt AS label, t.level FROM article_topics at JOIN topics t ON t.id = at.topic_id WHERE at.article_id = ?', id),
      comments: db.all('SELECT c.id, c.body, c.status, c.created_at, u.email AS author FROM article_comments c LEFT JOIN users u ON u.id = c.user_id WHERE c.article_id = ? ORDER BY c.created_at DESC LIMIT 100', id),
      corrections: db.all('SELECT kind, note, created_at FROM article_corrections WHERE article_id = ? ORDER BY created_at DESC', id),
      editions: db.all('SELECT e.id, e.number, e.edition_date, e.status, ei.slot FROM edition_items ei JOIN editions e ON e.id = ei.edition_id WHERE ei.article_id = ?', id),
      versionTexts: db.all<{ id: string; version: number; status: string; created_at: string; payload: string }>('SELECT id, version, status, created_at, payload FROM analyses WHERE article_id = ? ORDER BY version', id)
        .map((v) => { const pl = json<Record<string, unknown>>(v.payload, {}); return { id: v.id, version: v.version, status: v.status, created_at: v.created_at, text: [pl.editorialHeadline, pl.inShort, pl.summary, pl.plainResult].filter((x) => typeof x === 'string').join('\n\n') }; }),
      timeline: db.all(
        `SELECT e.action, e.detail, e.created_at, COALESCE(u.email, 'Sistema') AS actor FROM audit_events e LEFT JOIN users u ON u.id = e.actor_id
         WHERE e.target_id = ? OR e.target_id IN (SELECT id FROM analyses WHERE article_id = ?) ORDER BY e.created_at DESC LIMIT 100`, id, id),
      deepDive: last ? db.get('SELECT status FROM deep_dives WHERE analysis_id = ?', last.id) ?? null : null,
      metrics: {
        opens: n("SELECT COUNT(*) AS n FROM read_events WHERE article_id = ? AND kind = 'open'"),
        completes: n("SELECT COUNT(*) AS n FROM read_events WHERE article_id = ? AND kind = 'complete'"),
        readers: n('SELECT COUNT(DISTINCT user_id) AS n FROM read_events WHERE article_id = ?'),
        bookmarks: n('SELECT COUNT(*) AS n FROM bookmarks WHERE article_id = ?'),
        comments: n('SELECT COUNT(*) AS n FROM article_comments WHERE article_id = ?'),
      },
    };
  });

  // Nota pública (Figma "Integridade · Nota pública"): grava em article_corrections, que já aparece para o leitor. Só editor/admin, com auditoria.
  app.post('/admin/articles/:id/notes', async (req) => {
    const u = requireRole(req, 'editor', 'admin');
    const { id: articleId } = z.object({ id: z.string().min(1).max(80) }).parse(req.params);
    const b = z.object({ kind: z.enum(['correction', 'retraction', 'update']), note: z.string().trim().min(10).max(2000) }).parse(req.body);
    if (!db.get('SELECT 1 FROM articles WHERE id = ?', articleId)) throw new AppError(404, 'not_found', 'Artigo não encontrado.');
    const noteId = newId();
    db.run('INSERT INTO article_corrections (id, article_id, kind, note, created_at) VALUES (?,?,?,?,?)', noteId, articleId, b.kind, b.note, nowIso());
    audit(db, u.id, 'article.public_note', 'article', articleId, { kind: b.kind });
    return { id: noteId };
  });

  // Pipeline do dia (Figma "Automações · Pipeline"): quantos itens passaram por cada etapa desde 00:00 UTC.
  app.get('/admin/pipeline', async (req) => {
    requireRole(req, 'editor', 'admin');
    const day = `${nowIso().slice(0, 10)}T00:00:00`;
    const n = (sql: string) => db.get<{ n: number }>(sql, day)?.n ?? 0;
    return {
      stages: [
        ['Coleta', n('SELECT COUNT(*) AS n FROM articles WHERE created_at >= ?')],
        ['Deduplicação', n('SELECT COUNT(*) AS n FROM duplicate_candidates WHERE created_at >= ?')],
        ['Elegibilidade', n("SELECT COUNT(*) AS n FROM articles WHERE triage_status = 'eligible' AND updated_at >= ?")],
        ['Análise', n('SELECT COUNT(*) AS n FROM analyses WHERE created_at >= ?')],
        ['Validação científica', n("SELECT COUNT(*) AS n FROM analyses WHERE created_at >= ? AND status <> 'blocked'")],
        ['Validação jurídica', null],
        ['Revisão editorial', n('SELECT COUNT(*) AS n FROM editorial_reviews WHERE created_at >= ?')],
        ['Aprovação', n("SELECT COUNT(*) AS n FROM editorial_reviews WHERE decision = 'approve' AND created_at >= ?")],
        ['Agendamento', n('SELECT COUNT(*) AS n FROM editions WHERE composed_at >= ?')],
        ['Publicação', n('SELECT COUNT(*) AS n FROM analyses WHERE published_at >= ?')],
      ],
    };
  });

  // IA · Visão geral (Figma 4539:6569): números vindos de analyses e ai_usage. Custo só se a tabela de preços existir.
  app.get('/admin/ai-overview', async (req) => {
    requireRole(req, 'editor', 'admin');
    const day = `${nowIso().slice(0, 10)}T00:00:00`;
    const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const approved = db.get<{ a: number; clean: number }>(
      `SELECT COUNT(*) AS a, SUM(CASE WHEN NOT EXISTS (SELECT 1 FROM editorial_reviews r2 WHERE r2.analysis_id = r.analysis_id AND r2.decision = 'request_changes') THEN 1 ELSE 0 END) AS clean
         FROM editorial_reviews r WHERE r.decision = 'approve' AND r.created_at >= ?`, since30)!;
    return {
      today: db.get<{ n: number }>('SELECT COUNT(*) AS n FROM analyses WHERE created_at >= ?', day)!.n,
      blocked: db.get<{ n: number }>("SELECT COUNT(*) AS n FROM analyses WHERE status = 'blocked'")!.n,
      approvedClean: approved.a ? Math.round(((approved.clean ?? 0) / approved.a) * 100) : null,
      cost30: db.get<{ c: number | null }>('SELECT SUM(cost_usd) AS c FROM ai_usage WHERE created_at >= ?', since30)!.c,
      tasks: db.all(
        `SELECT task, MAX(prompt_version) AS prompt_version, MAX(model) AS model, SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS today,
                SUM(CASE WHEN created_at >= ? AND status <> 'ok' THEN 1 ELSE 0 END) AS invalid_today, MAX(created_at) AS last_at
           FROM ai_usage GROUP BY task ORDER BY task`, day, day),
    };
  });

  // Categorias e especialidades (Figma 4646:16320): leitura. Criar/mesclar/editar ainda não existem.
  app.get('/admin/topics', async (req) => {
    requireRole(req, 'editor', 'admin');
    return { items: db.all(
      `SELECT t.id, t.label_pt AS label, t.level, t.enabled, p.label_pt AS parent,
         (SELECT COUNT(*) FROM article_topics at WHERE at.topic_id = t.id) AS studies,
         (SELECT COUNT(DISTINCT up.user_id) FROM user_preferences up WHERE up.topic_id = t.id AND up.follow = 1) AS followers
       FROM topics t LEFT JOIN topics p ON p.id = t.parent_id ORDER BY t.level = 'area' DESC, t.sort, t.label_pt`) };
  });

  // Categorias: renomear e mostrar/ocultar. Ocultar tira o tema da navegação e da coleta automática; os artigos ficam.
  app.patch('/admin/topics/:id', async (req) => {
    const u = requireRole(req, 'admin');
    const { id } = z.object({ id: z.string().max(64) }).parse(req.params);
    const body = z.strictObject({ label: z.string().trim().min(2).max(80).optional(), enabled: z.boolean().optional() })
      .refine((b) => b.label !== undefined || b.enabled !== undefined, 'Nada para alterar.').parse(req.body);
    const r = db.run('UPDATE topics SET label_pt = COALESCE(?, label_pt), enabled = COALESCE(?, enabled) WHERE id = ?', body.label ?? null, body.enabled === undefined ? null : body.enabled ? 1 : 0, id);
    if (!r.changes) throw new AppError(404, 'not_found', 'Categoria não encontrada.');
    audit(db, u.id, 'topic.changed', 'topic', id, body);
    return { ok: true };
  });

  // 05 · Usuários (Figma 4532:5247): lista paginada com plano, último acesso e KPIs. E-mail sai mascarado na lista.
  const mask = (e: string) => { const [u = '', d = ''] = e.split('@'); return `${u.slice(0, 4)}…@${d}`; };
  const SUB = `(SELECT s.status FROM subscriptions s WHERE s.user_id = u.id ORDER BY s.created_at DESC LIMIT 1)`;
  app.get('/admin/accounts', async (req) => {
    requireRole(req, 'admin');
    const q = z.object({ q: z.string().trim().max(120).optional(), plan: z.enum(['pro', 'free']).optional(), status: z.enum(['active', 'disabled', 'unverified']).optional(), page: z.coerce.number().int().min(1).max(10_000).default(1) }).parse(req.query);
    const where = ['u.is_guest = 0'];
    const args: string[] = [];
    if (q.q) { where.push('(u.email LIKE ? OR u.display_name LIKE ? OR u.id = ?)'); args.push(`%${q.q}%`, `%${q.q}%`, q.q); }
    if (q.plan === 'pro') where.push(`${SUB} IN ('active','trialing','past_due')`);
    if (q.plan === 'free') where.push(`COALESCE(${SUB}, 'none') NOT IN ('active','trialing','past_due')`);
    if (q.status === 'unverified') where.push('u.verified_at IS NULL'); else if (q.status) { where.push('u.status = ?'); args.push(q.status); }
    const w = `WHERE ${where.join(' AND ')}`;
    const total = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM users u ${w}`, ...args)!.n;
    const items = db.all<{ id: string; email: string; name: string | null; role: string; status: string; verified_at: string | null; created_at: string; sub: string | null; last_seen: string | null; area: string | null }>(
      `SELECT u.id, u.email, u.display_name AS name, u.role, u.status, u.verified_at, u.created_at, ${SUB} AS sub,
         (SELECT MAX(COALESCE(x.last_seen_at, x.created_at)) FROM sessions x WHERE x.user_id = u.id) AS last_seen,
         (SELECT t.label_pt FROM user_preferences up JOIN topics t ON t.id = up.topic_id WHERE up.user_id = u.id AND up.follow = 1 ORDER BY up.weight DESC LIMIT 1) AS area
       FROM users u ${w} ORDER BY u.created_at DESC LIMIT 10 OFFSET ?`, ...args, (q.page - 1) * 10).map((r) => ({ ...r, email: mask(r.email) }));
    const since7 = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const k = (sql: string, ...a: string[]) => db.get<{ n: number }>(sql, ...a)!.n;
    return {
      items, total, page: q.page,
      kpis: {
        total: k('SELECT COUNT(*) AS n FROM users WHERE is_guest = 0'),
        pro: k("SELECT COUNT(DISTINCT user_id) AS n FROM subscriptions WHERE status IN ('active','trialing','past_due')"),
        active7: k('SELECT COUNT(DISTINCT user_id) AS n FROM sessions WHERE COALESCE(last_seen_at, created_at) >= ?', since7),
        disabled: k("SELECT COUNT(*) AS n FROM users WHERE status = 'disabled'"),
      },
    };
  });
  app.get('/admin/accounts/:id', async (req) => {
    requireRole(req, 'admin');
    const { id: uid } = z.object({ id: z.string().min(1).max(80) }).parse(req.params);
    const u = db.get('SELECT id, email, display_name AS name, role, status, profile, signup_profile, verified_at, created_at, password_hash IS NOT NULL AS has_password, email_consent, email_consent_at, staff_function, anonymized_at, signup_source FROM users WHERE id = ?', uid);
    if (!u) throw new AppError(404, 'not_found', 'Conta não encontrada.');
    const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const c = (sql: string, ...a: string[]) => db.get<{ n: number }>(sql, ...a)!.n;
    return {
      user: { ...u, email: mask(String(u.email)) },
      subscription: db.get('SELECT s.status, s.current_period_end, s.cancel_at_period_end, s.created_at, p.name AS plan, p.price_cents FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.user_id = ? ORDER BY s.created_at DESC LIMIT 1', uid) ?? null,
      areas: db.all<{ l: string }>('SELECT t.label_pt AS l FROM user_preferences up JOIN topics t ON t.id = up.topic_id WHERE up.user_id = ? AND up.follow = 1', uid).map((r) => r.l),
      usage: {
        read30: c("SELECT COUNT(DISTINCT article_id) AS n FROM read_events WHERE user_id = ? AND day >= ?", uid, since30.slice(0, 10)),
        sessions30: c('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND created_at >= ?', uid, since30),
        activeSessions: c('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?', uid, nowIso()),
        bookmarks: c('SELECT COUNT(*) AS n FROM bookmarks WHERE user_id = ?', uid),
        comments: c('SELECT COUNT(*) AS n FROM article_comments WHERE user_id = ?', uid),
        tickets: c('SELECT COUNT(*) AS n FROM support_tickets WHERE user_id = ?', uid),
      },
      timeline: db.all(`SELECT e.action, e.created_at, COALESCE(a.email, 'Sistema') AS actor FROM audit_events e LEFT JOIN users a ON a.id = e.actor_id WHERE e.target_id = ? OR e.actor_id = ? ORDER BY e.created_at DESC LIMIT 20`, uid, uid),
      reads: db.all("SELECT r.kind, r.created_at, a.original_title AS title FROM read_events r JOIN articles a ON a.id = r.article_id WHERE r.user_id = ? ORDER BY r.created_at DESC LIMIT 30", uid),
      comments: db.all('SELECT c.body, c.status, c.created_at, a.original_title AS title FROM article_comments c JOIN articles a ON a.id = c.article_id WHERE c.user_id = ? ORDER BY c.created_at DESC LIMIT 30', uid),
      tickets: db.all('SELECT id, protocol, subject, category, status, created_at FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC LIMIT 30', uid),
    };
  });

  // 06 · Central de suporte (Figma 4533:5756): números calculados dos chamados reais.
  app.get('/admin/support-stats', async (req) => {
    requireRole(req, 'editor', 'admin');
    const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const first = db.get<{ h: number | null }>(
      `SELECT AVG((julianday(m.first) - julianday(t.created_at)) * 24) AS h FROM support_tickets t
         JOIN (SELECT ticket_id, MIN(created_at) AS first FROM support_messages WHERE author = 'equipe' GROUP BY ticket_id) m ON m.ticket_id = t.id WHERE t.created_at >= ?`, since30)!.h;
    const rating = db.get<{ a: number | null; n: number }>('SELECT AVG(rating) AS a, COUNT(rating) AS n FROM support_tickets WHERE rating IS NOT NULL')!;
    return {
      open: db.get<{ n: number }>("SELECT COUNT(*) AS n FROM support_tickets WHERE status IN ('aberta','em_andamento','aguardando_voce')")!.n,
      firstResponseHours: first,
      resolved30: db.get<{ n: number }>("SELECT COUNT(*) AS n FROM support_tickets WHERE status IN ('respondida','encerrada') AND updated_at >= ?", since30)!.n,
      rating: rating.a, ratings: rating.n,
      byDay: db.all("SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS n FROM support_tickets WHERE created_at >= ? GROUP BY day ORDER BY day", since30),
      byCategory: db.all('SELECT category, COUNT(*) AS n FROM support_tickets WHERE created_at >= ? GROUP BY category ORDER BY n DESC', since30),
    };
  });

  // 10 · Segurança e LGPD (Figma 4534:7562). Prazo de referência dos pedidos: 15 dias (LGPD art. 19, II).
  app.get('/admin/security', async (req) => {
    requireRole(req, 'admin');
    const since7 = new Date(Date.now() - 7 * 86_400_000).toISOString();
    return {
      requests: db.all(
        `SELECT t.id, t.protocol, t.name, t.lgpd_kind AS kind, t.status, t.created_at, t.user_id IS NOT NULL AS has_account
           FROM support_tickets t WHERE t.lgpd_kind IS NOT NULL ORDER BY t.created_at DESC LIMIT 50`),
      loginFailures7: db.get<{ n: number }>('SELECT COUNT(*) AS n FROM login_failures WHERE created_at >= ?', since7)!.n,
      team: db.get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE role IN ('editor','admin')")!.n,
      events: db.all(`SELECT a.action, a.created_at, u.email AS actor FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id
        WHERE a.action LIKE 'auth.%' OR a.action LIKE 'user.%' ORDER BY a.created_at DESC LIMIT 8`),
    };
  });

  // Fila da revisão médica (Figma "Desktop · Revisão médica · Fila"). Segunda revisão e Jurídico ainda não existem no fluxo: voltam vazias.
  app.get('/admin/review-queue', async (req) => {
    const u = requireRole(req, 'editor', 'admin');
    const q = z.object({ tab: z.enum(['pendentes', 'minhas', 'segunda', 'juridico', 'hoje']).default('pendentes'), q: z.string().trim().max(120).optional(), area: z.string().max(80).optional(), type: z.string().max(80).optional() }).parse(req.query);
    const today = new Date().toISOString().slice(0, 10);
    const TAB: Record<string, [string, string[]]> = {
      pendentes: ["a.status IN ('in_review','blocked')", []],
      minhas: ['(EXISTS (SELECT 1 FROM editorial_reviews er WHERE er.analysis_id = a.id AND er.reviewer_id = ?) OR EXISTS (SELECT 1 FROM analysis_assignments x WHERE x.analysis_id = a.id AND x.assigned_to = ?))', [u.id, u.id]],
      segunda: ['0', []], juridico: ['0', []],
      hoje: ['EXISTS (SELECT 1 FROM editorial_reviews er WHERE er.analysis_id = a.id AND er.created_at >= ?)', [today]],
    };
    const where: string[] = []; const args: string[] = [];
    if (q.q) { where.push('(ar.original_title LIKE ? OR ar.title_pt LIKE ? OR ar.doi LIKE ? OR ar.pmid = ?)'); args.push(`%${q.q}%`, `%${q.q}%`, `%${q.q}%`, q.q); }
    if (q.area) { where.push('EXISTS (SELECT 1 FROM article_topics t JOIN topics tp ON tp.id = t.topic_id WHERE t.article_id = ar.id AND (tp.id = ? OR tp.parent_id = ?))'); args.push(q.area, q.area); }
    if (q.type) { where.push('ar.publication_types LIKE ?'); args.push(`%"${q.type}"%`); }
    const FROM = 'FROM analyses a JOIN articles ar ON ar.id = a.article_id';
    const w = (t: string) => `WHERE ${[TAB[t]![0], ...where].join(' AND ')}`;
    const counts = Object.fromEntries(Object.keys(TAB).map((t) => [t, db.get<{ n: number }>(`SELECT COUNT(*) AS n ${FROM} ${w(t)}`, ...TAB[t]![1], ...args)!.n]));
    const items = db.all(
      `SELECT a.id, a.status, a.created_at, a.validation, a.is_demo, a.editorial_priority, json_extract(a.payload, '$.reviewFlags') AS flags,
         CASE WHEN a.is_demo = 1 THEN json_extract(a.payload, '$.editorialHeadline') ELSE COALESCE(ar.title_pt, ar.original_title) END AS headline,
         ar.publication_types, ar.retraction_status,
         (SELECT tp.label_pt FROM article_topics t JOIN topics tp ON tp.id = t.topic_id WHERE t.article_id = ar.id AND tp.level = 'area' LIMIT 1) AS area,
         COALESCE((SELECT COALESCE(us.display_name, us.email) FROM analysis_assignments x JOIN users us ON us.id = x.assigned_to WHERE x.analysis_id = a.id),
           (SELECT COALESCE(us.display_name, us.email) FROM editorial_reviews er JOIN users us ON us.id = er.reviewer_id WHERE er.analysis_id = a.id ORDER BY er.created_at DESC LIMIT 1)) AS reviewer
       ${FROM} ${w(q.tab)} ORDER BY CASE a.status WHEN 'blocked' THEN 0 ELSE 1 END, a.created_at ASC LIMIT 100`,
      ...TAB[q.tab]![1], ...args,
    );
    const areas = db.all("SELECT id, label_pt AS label FROM topics WHERE level = 'area' ORDER BY label_pt");
    return { items, counts, areas };
  });

  // Duplicar rascunho: copia a versão mais recente (texto, resultados e afirmações) para uma nova versão em revisão.
  // A publicada continua no ar até o editor aprovar a nova (aí ela vira 'superseded' e gera aviso de correção).
  // Excluir só o rascunho (em revisão, bloqueado ou rejeitado) que nunca foi publicado nem entrou em edição.
  app.delete('/admin/library/:id/draft', async (req) => {
    const u = requireRole(req, 'editor', 'admin');
    const { id: articleId } = z.object({ id: z.string().min(1).max(64) }).parse(req.params);
    const d = db.get<{ id: string; version: number }>("SELECT id, version FROM analyses WHERE article_id = ? AND status IN ('in_review','blocked','rejected') ORDER BY version DESC LIMIT 1", articleId);
    if (!d) throw new AppError(404, 'not_found', 'Este artigo não tem rascunho para excluir.');
    if (db.get('SELECT 1 FROM edition_items WHERE analysis_id = ?1 UNION SELECT 1 FROM analysis_seals WHERE analysis_id = ?1', d.id)) throw new AppError(409, 'was_published', 'Este rascunho já entrou em edição; não pode ser excluído.');
    db.tx(() => {
      db.run('DELETE FROM analyses WHERE id = ?', d.id);
      audit(db, u.id, 'analysis.draft_deleted', 'analysis', d.id, { articleId, version: d.version });
    });
    return { ok: true };
  });
  app.post('/admin/library/:id/duplicate', async (req) => {
    const u = requireRole(req, 'editor', 'admin');
    const { id: articleId } = z.object({ id: z.string().min(1).max(64) }).parse(req.params);
    const last = db.get<Record<string, unknown> & { id: string; version: number }>('SELECT * FROM analyses WHERE article_id = ? ORDER BY version DESC LIMIT 1', articleId);
    if (!last) throw new AppError(404, 'not_found', 'Este artigo ainda não tem análise para duplicar.');
    if (db.get("SELECT 1 FROM analyses WHERE article_id = ? AND status IN ('in_review','blocked')", articleId)) throw new AppError(409, 'draft_exists', 'Já existe uma versão em revisão deste artigo. Revise ou rejeite essa antes.');
    const nid = newId();
    const copy = (table: string) => {
      const cols = db.all<{ name: string }>(`PRAGMA table_info(${table})`).map((c) => c.name).filter((c) => c !== 'id' && c !== 'analysis_id');
      db.run(`INSERT INTO ${table} (id, analysis_id, ${cols.join(', ')}) SELECT lower(hex(randomblob(16))), ?, ${cols.join(', ')} FROM ${table} WHERE analysis_id = ?`, nid, last.id);
    };
    db.tx(() => {
      db.run("INSERT INTO analyses (id, article_id, version, model, prompt_version, language, input_scope, input_hash, status, payload, validation, editorial_priority, is_demo, created_at) SELECT ?, article_id, ?, model, prompt_version, language, input_scope, input_hash, 'in_review', payload, validation, editorial_priority, is_demo, ? FROM analyses WHERE id = ?",
        nid, last.version + 1, nowIso(), last.id);
      copy('evidence_results');
      copy('claims');
    });
    audit(db, u.id, 'analysis.duplicated', 'analysis', nid, { from: last.id, version: last.version + 1 });
    return { id: nid, version: last.version + 1 };
  });
  // Checklist da revisão: itens ativos com a marcação desta análise. Marcar/desmarcar fica salvo (não vale em versão publicada).
  app.get('/admin/reviews/:id/checklist', async (req) => {
    requireRole(req, 'editor', 'admin');
    const { id: aid } = z.object({ id: z.string().min(1).max(64) }).parse(req.params);
    return { items: db.all("SELECT c.id, c.label, CASE WHEN k.item_id IS NULL THEN 0 ELSE 1 END AS checked FROM review_checklist c LEFT JOIN review_checks k ON k.item_id = c.id AND k.analysis_id = ? WHERE c.active = 1 ORDER BY c.position", aid) };
  });
  app.put('/admin/reviews/:id/checklist/:item', async (req) => {
    const u = requireRole(req, 'editor', 'admin');
    const { id: aid, item } = z.object({ id: z.string().min(1).max(64), item: z.string().min(1).max(64) }).parse(req.params);
    const { checked } = z.strictObject({ checked: z.boolean() }).parse(req.body);
    const a = db.get<{ status: string }>('SELECT status FROM analyses WHERE id = ?', aid);
    if (!a) throw new AppError(404, 'not_found', 'Análise não encontrada.');
    if (!['in_review', 'blocked'].includes(a.status)) throw new AppError(409, 'not_in_review', 'O checklist só muda enquanto a análise está em revisão.');
    if (!db.get('SELECT 1 FROM review_checklist WHERE id = ? AND active = 1', item)) throw new AppError(404, 'not_found', 'Item do checklist não encontrado.');
    if (checked) db.run('INSERT OR IGNORE INTO review_checks (analysis_id, item_id, checked_by, checked_at) VALUES (?,?,?,?)', aid, item, u.id, nowIso());
    else db.run('DELETE FROM review_checks WHERE analysis_id = ? AND item_id = ?', aid, item);
    return { ok: true };
  });
  // Regras do checklist (administrador): lista completa, criar, renomear, ligar/desligar e mudar a ordem.
  app.get('/admin/checklist', async (req) => {
    requireRole(req, 'editor', 'admin');
    return { items: db.all('SELECT id, label, position, active FROM review_checklist ORDER BY position') };
  });
  app.post('/admin/checklist', async (req) => {
    const u = requireRole(req, 'admin');
    const { label } = z.strictObject({ label: z.string().trim().min(3).max(160) }).parse(req.body);
    const cid = newId();
    const pos = Number(db.get<{ p: number }>('SELECT COALESCE(MAX(position), 0) AS p FROM review_checklist')?.p ?? 0) + 1;
    db.run('INSERT INTO review_checklist (id, label, position, created_at) VALUES (?,?,?,?)', cid, label, pos, nowIso());
    audit(db, u.id, 'checklist.created', 'checklist', cid, { label });
    return { id: cid };
  });
  app.patch('/admin/checklist/:id', async (req) => {
    const u = requireRole(req, 'admin');
    const { id: cid } = z.object({ id: z.string().min(1).max(64) }).parse(req.params);
    const b = z.strictObject({ label: z.string().trim().min(3).max(160).optional(), active: z.boolean().optional(), move: z.enum(['up', 'down']).optional() }).parse(req.body);
    const it = db.get<{ position: number }>('SELECT position FROM review_checklist WHERE id = ?', cid);
    if (!it) throw new AppError(404, 'not_found', 'Item não encontrado.');
    db.tx(() => {
      if (b.label !== undefined) db.run('UPDATE review_checklist SET label = ? WHERE id = ?', b.label, cid);
      if (b.active !== undefined) db.run('UPDATE review_checklist SET active = ? WHERE id = ?', Number(b.active), cid);
      if (b.move) {
        const other = db.get<{ id: string; position: number }>(`SELECT id, position FROM review_checklist WHERE position ${b.move === 'up' ? '<' : '>'} ? ORDER BY position ${b.move === 'up' ? 'DESC' : 'ASC'} LIMIT 1`, it.position);
        if (other) { db.run('UPDATE review_checklist SET position = ? WHERE id = ?', other.position, cid); db.run('UPDATE review_checklist SET position = ? WHERE id = ?', it.position, other.id); }
      }
    });
    audit(db, u.id, 'checklist.updated', 'checklist', cid, b);
    return { ok: true };
  });
  // Campanhas = cupons de desconto (o checkout já aplica). Criar e encerrar/reativar; nada se apaga.
  app.post('/admin/coupons', async (req) => {
    const u = requireRole(req, 'admin');
    const b = z.strictObject({
      code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Use de 3 a 20 letras ou números, sem espaço.'),
      discountCents: z.number().int().min(100).max(100_000),
      duration: z.enum(['forever', 'once']),
      validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    }).parse(req.body);
    if (db.get('SELECT 1 FROM coupons WHERE code = ?', b.code)) throw new AppError(409, 'exists', 'Já existe uma campanha com esse código.');
    db.run('INSERT INTO coupons (code, discount_cents, duration, active, valid_until, created_at) VALUES (?,?,?,1,?,?)', b.code, b.discountCents, b.duration, b.validUntil ? `${b.validUntil}T23:59:59.999Z` : null, nowIso());
    audit(db, u.id, 'coupon.created', 'coupon', b.code, { discountCents: b.discountCents, duration: b.duration });
    return { code: b.code };
  });
  app.patch('/admin/coupons/:code', async (req) => {
    const u = requireRole(req, 'admin');
    const { code } = z.object({ code: z.string().min(1).max(20) }).parse(req.params);
    const { active } = z.strictObject({ active: z.boolean() }).parse(req.body);
    if (!db.run('UPDATE coupons SET active = ? WHERE code = ?', Number(active), code).changes) throw new AppError(404, 'not_found', 'Campanha não encontrada.');
    audit(db, u.id, active ? 'coupon.activated' : 'coupon.deactivated', 'coupon', code);
    return { ok: true };
  });
  // ---------- Investigação de integridade: ações da resolução ----------
  const articleOr404 = (aid: string) => {
    const a = db.get<{ id: string; slug: string; title: string; blocked_at: string | null }>('SELECT id, slug, COALESCE(title_pt, original_title) AS title, blocked_at FROM articles WHERE id = ?', aid);
    if (!a) throw new AppError(404, 'not_found', 'Artigo não encontrado.');
    return a;
  };
  app.post('/admin/articles/:id/block', async (req) => {
    const u = requireRole(req, 'editor', 'admin');
    const { id: aid } = z.object({ id: z.string().min(1).max(64) }).parse(req.params);
    const { blocked, reason } = z.strictObject({ blocked: z.boolean(), reason: z.string().trim().max(300).nullable().optional() }).parse(req.body);
    articleOr404(aid);
    db.run('UPDATE articles SET blocked_at = ? WHERE id = ?', blocked ? nowIso() : null, aid);
    audit(db, u.id, blocked ? 'article.blocked' : 'article.unblocked', 'article', aid, { reason: reason ?? null });
    return { ok: true };
  });
  app.get('/admin/articles/:id/internal-notes', async (req) => {
    requireRole(req, 'editor', 'admin');
    const { id: aid } = z.object({ id: z.string().min(1).max(64) }).parse(req.params);
    const readers = db.get<{ n: number }>(READERS_COUNT, aid, aid)!.n;
    const last = db.get<{ created_at: string; recipients: number }>('SELECT created_at, recipients FROM article_reader_notices WHERE article_id = ? ORDER BY created_at DESC LIMIT 1', aid) ?? null;
    return { items: db.all("SELECT n.id, n.body, n.created_at, COALESCE(u.display_name, u.email, 'Sistema') AS author FROM article_notes n LEFT JOIN users u ON u.id = n.author_id WHERE n.article_id = ? ORDER BY n.created_at DESC", aid), readers, lastNotice: last };
  });
  app.post('/admin/articles/:id/internal-notes', async (req) => {
    const u = requireRole(req, 'editor', 'admin');
    const { id: aid } = z.object({ id: z.string().min(1).max(64) }).parse(req.params);
    const { body } = z.strictObject({ body: z.string().trim().min(2).max(2000) }).parse(req.body);
    articleOr404(aid);
    const nid = newId();
    db.run('INSERT INTO article_notes (id, article_id, author_id, body, created_at) VALUES (?,?,?,?,?)', nid, aid, u.id, body, nowIso());
    audit(db, u.id, 'article.internal_note', 'article', aid);
    return { id: nid };
  });
  // Avisa por e-mail quem salvou ou marcou o estudo, repetindo a nota pública mais recente. Uma vez a cada 24 h por artigo.
  const READERS_SQL = `SELECT DISTINCT us.id, us.email FROM users us WHERE us.is_guest = 0 AND us.status = 'active' AND us.anonymized_at IS NULL
    AND (us.id IN (SELECT user_id FROM bookmarks WHERE article_id = ?) OR us.id IN (SELECT user_id FROM highlights WHERE article_id = ?))`;
  const READERS_COUNT = `SELECT COUNT(*) AS n FROM (${READERS_SQL})`;
  app.post('/admin/articles/:id/notify-readers', async (req) => {
    const u = requireRole(req, 'editor', 'admin');
    const { id: aid } = z.object({ id: z.string().min(1).max(64) }).parse(req.params);
    const a = articleOr404(aid);
    const note = db.get<{ kind: string; note: string }>('SELECT kind, note FROM article_corrections WHERE article_id = ? ORDER BY created_at DESC LIMIT 1', aid);
    if (!note) throw new AppError(409, 'no_public_note', 'Publique antes um aviso público: é ele que vai no e-mail.');
    if (db.get('SELECT 1 FROM article_reader_notices WHERE article_id = ? AND created_at > ?', aid, new Date(Date.now() - 86_400_000).toISOString())) throw new AppError(429, 'recently_sent', 'Os leitores deste estudo já foram avisados nas últimas 24 horas.');
    if (cfg.AUTH_EMAIL_PROVIDER !== 'console' && (!cfg.AUTH_EMAIL_API_KEY || !cfg.APP_URL)) throw new AppError(503, 'email_unavailable', 'O envio de e-mail não está configurado no servidor.');
    const to = db.all<{ id: string; email: string }>(READERS_SQL, aid, aid);
    const kind = ({ correction: 'uma correção', retraction: 'uma retratação', update: 'uma atualização' } as Record<string, string>)[note.kind] ?? 'um aviso';
    const link = `${cfg.APP_URL ?? ''}/artigos/${a.slug}`;
    let sent = 0;
    for (const r of to) {
      try { await sendMail(db, cfg, r.email, `Aviso sobre um estudo que você salvou: ${a.title}`.slice(0, 180), `O estudo "${a.title}", que você salvou ou marcou no Index Discovery, recebeu ${kind}:\n\n${note.note}\n\nVeja no artigo: ${link}`); sent++; } catch { /* segue para os demais; o total enviado fica registrado */ }
    }
    db.run('INSERT INTO article_reader_notices (id, article_id, sent_by, recipients, created_at) VALUES (?,?,?,?,?)', newId(), aid, u.id, sent, nowIso());
    audit(db, u.id, 'article.readers_notified', 'article', aid, { recipients: sent, total: to.length });
    return { sent, total: to.length };
  });
  // Quem pode receber uma análise encaminhada (editor também vê; não expõe e-mail além do nome de exibição).
  app.get('/admin/reviewers', async (req) => {
    requireRole(req, 'editor', 'admin');
    return { items: db.all("SELECT id, COALESCE(display_name, email) AS name, role FROM users WHERE role IN ('editor','admin') AND status = 'active' ORDER BY name") };
  });
  // Encaminhar: atribui a análise em revisão a alguém da equipe (substitui a atribuição anterior). Fica na auditoria.
  app.post('/admin/reviews/:id/assign', async (req) => {
    const u = requireRole(req, 'editor', 'admin');
    const { id: aid } = z.object({ id: z.string().min(1).max(64) }).parse(req.params);
    const b = z.strictObject({ userId: z.string().min(1).max(64), note: z.string().trim().max(500).nullable().optional() }).parse(req.body);
    const a = db.get<{ status: string }>('SELECT status FROM analyses WHERE id = ?', aid);
    if (!a) throw new AppError(404, 'not_found', 'Análise não encontrada.');
    if (!['in_review', 'blocked'].includes(a.status)) throw new AppError(409, 'not_in_review', 'Só análises em revisão podem ser encaminhadas.');
    const to = db.get<{ display_name: string | null; email: string }>("SELECT display_name, email FROM users WHERE id = ? AND role IN ('editor','admin') AND status = 'active'", b.userId);
    if (!to) throw new AppError(400, 'not_staff', 'Escolha alguém da equipe editorial.');
    db.run('INSERT INTO analysis_assignments (analysis_id, assigned_to, assigned_by, note, created_at) VALUES (?,?,?,?,?) ON CONFLICT(analysis_id) DO UPDATE SET assigned_to = excluded.assigned_to, assigned_by = excluded.assigned_by, note = excluded.note, created_at = excluded.created_at',
      aid, b.userId, u.id, b.note || null, nowIso());
    audit(db, u.id, 'review.assigned', 'analysis', aid, { to: b.userId });
    return { ok: true, assignedTo: to.display_name ?? to.email };
  });

  // Integridade científica (Figma "Integridade científica · Alertas"): junta retratações, erratas, relatos de leitores,
  // bloqueios da validação automática e possíveis duplicatas. Situação: aberto, em investigação ou resolvido.
  app.get('/admin/integrity', async (req) => {
    requireRole(req, 'editor', 'admin');
    type Alert = { id: string; kind: string; article: string; slug: string | null; problem: string; source: string; at: string; severity: 'Grave' | 'Moderada' | 'Leve'; state: 'Aberto' | 'Em investigação' | 'Resolvido'; action: string; to: string };
    const alerts: Alert[] = [];
    const corrected = (articleId: string, kind: string) => !!db.get('SELECT 1 FROM article_corrections WHERE article_id = ? AND kind = ?', articleId, kind);
    for (const a of db.all<{ id: string; slug: string; t: string; rs: string; at: string }>(
      "SELECT id, slug, COALESCE(title_pt, original_title) AS t, retraction_status AS rs, COALESCE(retraction_checked_at, updated_at) AS at FROM articles WHERE retraction_status <> 'none'")) {
      const retr = a.rs === 'retracted';
      alerts.push({ id: `r-${a.id}`, kind: retr ? 'retracao' : 'errata', article: a.t, slug: a.slug, problem: retr ? 'Retratação' : 'Errata da fonte', source: 'Crossref', at: a.at,
        severity: retr ? 'Grave' : 'Moderada', state: corrected(a.id, retr ? 'retraction' : 'correction') ? 'Resolvido' : 'Aberto', action: retr ? 'Despublicar e emitir nota' : 'Comparar com a versão publicada', to: `/admin/integridade/${a.id}` });
    }
    for (const e of db.all<{ id: string; aid: string; slug: string; t: string; message: string; status: string; created_at: string }>(
      'SELECT e.id, ar.id AS aid, ar.slug, COALESCE(ar.title_pt, ar.original_title) AS t, e.message, e.status, e.created_at FROM error_reports e JOIN articles ar ON ar.id = e.article_id')) {
      alerts.push({ id: `e-${e.id}`, kind: 'relato', article: e.t, slug: e.slug, problem: `Relato de leitor · ${e.message.slice(0, 80)}`, source: 'Leitor', at: e.created_at, severity: 'Moderada',
        state: e.status === 'investigating' ? 'Em investigação' : e.status === 'open' ? 'Aberto' : 'Resolvido', action: 'Conferir o trecho citado', to: `/admin/integridade/${e.aid}` });
    }
    for (const b of db.all<{ id: string; t: string; slug: string; validation: string; created_at: string }>(
      "SELECT a.id, COALESCE(ar.title_pt, ar.original_title) AS t, ar.slug, a.validation, a.created_at FROM analyses a JOIN articles ar ON ar.id = a.article_id WHERE a.status = 'blocked'")) {
      const v = (JSON.parse(b.validation || '[]') as string[])[0] ?? 'Bloqueada pela validação';
      alerts.push({ id: `b-${b.id}`, kind: 'validacao', article: b.t, slug: b.slug, problem: v, source: 'Verificação automática', at: b.created_at, severity: 'Moderada', state: 'Aberto', action: 'Revisar a análise', to: `/admin/revisao/${b.id}` });
    }
    for (const d of db.all<{ id: string; t: string; o: string; reason: string; status: string; created_at: string }>(
      'SELECT d.id, COALESCE(a1.title_pt, a1.original_title) AS t, COALESCE(a2.title_pt, a2.original_title) AS o, d.reason, d.status, d.created_at FROM duplicate_candidates d JOIN articles a1 ON a1.id = d.article_id JOIN articles a2 ON a2.id = d.other_article_id')) {
      alerts.push({ id: `d-${d.id}`, kind: 'duplicidade', article: `${d.t} e ${d.o}`, slug: null, problem: 'Possível duplicidade', source: 'Verificação automática', at: d.created_at, severity: 'Leve', state: d.status === 'open' ? 'Aberto' : 'Resolvido', action: 'Mesclar ou descartar', to: '/admin/biblioteca' });
    }
    alerts.sort((x, y) => y.at.localeCompare(x.at));
    const week = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const month = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const open = alerts.filter((a) => a.state !== 'Resolvido');
    return {
      alerts,
      kpis: {
        open: open.length, severe: open.filter((a) => a.severity === 'Grave').length,
        retractions: alerts.filter((a) => a.kind === 'retracao').length, retractionsWeek: alerts.filter((a) => a.kind === 'retracao' && a.at >= week).length,
        errata30: alerts.filter((a) => a.kind === 'errata' && a.at >= month).length,
        notes: db.get<{ n: number }>('SELECT COUNT(*) AS n FROM article_corrections')!.n,
        notesYear: db.get<{ n: number }>('SELECT COUNT(*) AS n FROM article_corrections WHERE created_at >= ?', `${new Date().getFullYear()}-01-01`)!.n,
      },
    };
  });

  // ---------- Financeiro: assinaturas e transações (fase 2; gateway em modo de teste) ----------
  // Visão geral do Figma: tudo calculado das tabelas reais; o que não é medido volta null (a tela mostra "sem dados").
  app.get('/admin/dashboard', async (req) => {
    const u = requireRole(req, 'editor', 'admin');
    const { days } = z.object({ days: z.coerce.number().int().min(1).max(366).default(30) }).parse(req.query);
    const now = Date.now();
    const since = new Date(now - days * 86_400_000).toISOString();
    const prev = new Date(now - 2 * days * 86_400_000).toISOString();
    const n = (sql: string, ...a: string[]) => Number(db.get<{ n: number }>(sql, ...a)?.n ?? 0);
    const isAdmin = u.role === 'admin';
    const users = {
      total: n('SELECT COUNT(*) AS n FROM users WHERE is_guest = 0'),
      newPeriod: n('SELECT COUNT(*) AS n FROM users WHERE is_guest = 0 AND created_at >= ?', since),
      newPrev: n('SELECT COUNT(*) AS n FROM users WHERE is_guest = 0 AND created_at >= ? AND created_at < ?', prev, since),
      staff: n("SELECT COUNT(*) AS n FROM users WHERE is_guest = 0 AND role IN ('editor','admin')"),
      activeReaders7d: n("SELECT COUNT(DISTINCT user_id) AS n FROM read_events WHERE created_at >= ?", new Date(now - 7 * 86_400_000).toISOString()),
    };
    const money = isAdmin ? {
      pro: n("SELECT COUNT(*) AS n FROM subscriptions WHERE status = 'active'"),
      proNew: n("SELECT COUNT(*) AS n FROM subscriptions WHERE status = 'active' AND created_at >= ?", since),
      canceledPeriod: n("SELECT COUNT(*) AS n FROM subscriptions WHERE status = 'canceled' AND updated_at >= ?", since),
      failedPayments: n("SELECT COUNT(*) AS n FROM subscriptions WHERE status = 'past_due'"),
      mrrCents: n("SELECT COALESCE(SUM(amount_cents), 0) AS n FROM subscriptions WHERE status = 'active'"),
      grossPeriodCents: n("SELECT COALESCE(SUM(amount_cents), 0) AS n FROM subscriptions WHERE status IN ('active','canceled') AND created_at >= ?", since),
    } : null;
    const weeks = Array.from({ length: 12 }, (_, i) => new Date(now - (11 - i) * 7 * 86_400_000).toISOString());
    const growth = weeks.map((w) => ({ week: w.slice(0, 10), users: n('SELECT COUNT(*) AS n FROM users WHERE is_guest = 0 AND created_at <= ?', w), pro: isAdmin ? n("SELECT COUNT(*) AS n FROM subscriptions WHERE status IN ('active','canceled') AND created_at <= ?", w) : null }));
    const funnel = {
      collected: n('SELECT COUNT(*) AS n FROM articles WHERE is_demo = 0'),
      duplicates: n("SELECT COUNT(*) AS n FROM duplicate_candidates"),
      eligible: n("SELECT COUNT(*) AS n FROM articles WHERE is_demo = 0 AND triage_status = 'eligible'"),
      analyzed: n("SELECT COUNT(DISTINCT article_id) AS n FROM analyses WHERE is_demo = 0"),
      inReview: n("SELECT COUNT(*) AS n FROM analyses WHERE status = 'in_review'"),
      approved: n("SELECT COUNT(*) AS n FROM analyses WHERE status = 'published' AND is_demo = 0"),
    };
    const today = new Date(now).toISOString().slice(0, 10);
    const mostRead = db.all<{ title: string; slug: string; n: number }>(
      `SELECT a.original_title AS title, a.slug, COUNT(*) AS n FROM read_events r JOIN articles a ON a.id = r.article_id WHERE r.day = ? GROUP BY a.id ORDER BY n DESC LIMIT 5`, today);
    const specialties = db.all<{ label: string; n: number }>(
      `SELECT t.label_pt AS label, COUNT(*) AS n FROM read_events r JOIN article_topics at ON at.article_id = r.article_id JOIN topics t ON t.id = at.topic_id
       WHERE t.level = 'area' AND r.created_at >= ? GROUP BY t.id ORDER BY n DESC LIMIT 6`, since);
    const pending = [
      ['Alta', 'Análises aguardando revisão médica', n("SELECT COUNT(*) AS n FROM analyses WHERE status = 'in_review'"), 'Revisão médica', '/admin/revisao', 'Revisar'],
      ['Alta', 'Análises bloqueadas por integridade', n("SELECT COUNT(*) AS n FROM analyses WHERE status = 'blocked'"), 'Revisão médica', '/admin/integridade', 'Investigar'],
      ['Alta', 'Solicitações de LGPD', n("SELECT COUNT(*) AS n FROM support_tickets WHERE kind = 'lgpd' AND status NOT IN ('resolvida','encerrada')"), 'Encarregado de dados', '/admin/solicitacoes', 'Atender'],
      ['Alta', 'Pagamentos recusados', money?.failedPayments ?? 0, 'Financeiro', '/admin/assinaturas', 'Ver'],
      ['Média', 'Solicitações de suporte', n("SELECT COUNT(*) AS n FROM support_tickets WHERE kind <> 'lgpd' AND status NOT IN ('resolvida','encerrada')"), 'Suporte', '/admin/solicitacoes', 'Atender'],
      ['Média', 'Relatos de erro dos leitores', n("SELECT COUNT(*) AS n FROM error_reports WHERE status IN ('open','investigating')"), 'Integridade', '/admin/relatos', 'Conferir'],
      ['Média', 'Falhas na ingestão e automações', n("SELECT COUNT(*) AS n FROM jobs WHERE status IN ('failed','blocked')"), 'Sistema', '/admin/jobs', 'Reprocessar'],
      ['Baixa', 'Possíveis artigos duplicados', n("SELECT COUNT(*) AS n FROM duplicate_candidates WHERE status = 'open'"), 'Revisão médica', '/admin/biblioteca', 'Conferir'],
      ['Baixa', 'Comentários ocultos pela moderação', n("SELECT COUNT(*) AS n FROM article_comments WHERE status = 'hidden'"), 'Moderação', '/admin/comentarios', 'Moderar'],
    ].map(([priority, label, count, owner, to, action]) => ({ priority, label, count, owner, to, action }));
    const edition = db.get<{ edition_date: string; number: number; status: string; items: number }>(
      `SELECT e.edition_date, e.number, e.status, (SELECT COUNT(*) FROM edition_items i WHERE i.edition_id = e.id) AS items FROM editions e WHERE e.is_demo = 0 ORDER BY e.edition_date DESC, e.version DESC LIMIT 1`);
    const activity = db.all<{ created_at: string; action: string; target_type: string | null; actor: string | null }>(
      `SELECT e.created_at, e.action, e.target_type, COALESCE(u.display_name, u.email) AS actor FROM audit_events e LEFT JOIN users u ON u.id = e.actor_id ORDER BY e.created_at DESC LIMIT 7`);
    const lastIngest = db.get<{ at: string | null }>("SELECT MAX(finished_at) AS at FROM ingestion_runs")?.at ?? null;
    const sources = { total: n('SELECT COUNT(*) AS n FROM sources WHERE enabled = 1'), ok: n("SELECT COUNT(*) AS n FROM sources WHERE enabled = 1 AND last_error IS NULL") };
    return { days, users, money, growth, funnel, mostRead, specialties, pending, edition: edition ?? null, activity, lastIngest, sources };
  });

  app.get('/admin/subscriptions', async (req) => {
    requireRole(req, 'admin');
    const items = db.all(
      `SELECT s.id, s.status, s.provider, s.amount_cents, s.coupon_code, s.payment_method, s.current_period_end, s.cancel_at_period_end, s.created_at,
         u.email, u.display_name, p.name AS plan, p.slug AS plan_slug
       FROM subscriptions s JOIN users u ON u.id = s.user_id JOIN plans p ON p.id = s.plan_id ORDER BY s.created_at DESC LIMIT 300`,
    );
    const by = db.all<{ status: string; n: number; mrr: number }>("SELECT status, COUNT(*) AS n, COALESCE(SUM(CASE WHEN status = 'active' THEN amount_cents ELSE 0 END), 0) AS mrr FROM subscriptions GROUP BY status");
    return { items, byStatus: by, mrrCents: by.reduce((a, r) => a + Number(r.mrr), 0) };
  });
  // 07 · Visão financeira (Figma 4542:7156). MRR vem das assinaturas; a série é estimada pela data de criação e de cancelamento.
  // Receita bruta/líquida não é calculada: o valor cobrado está no payload do gateway, que não lemos aqui.
  app.get('/admin/finance', async (req) => {
    requireRole(req, 'admin');
    const subs = db.all<{ status: string; amount_cents: number | null; created_at: string; updated_at: string }>('SELECT status, amount_cents, created_at, updated_at FROM subscriptions');
    const now = new Date();
    const series = Array.from({ length: 12 }, (_, i) => {
      const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 10 + i, 1)).toISOString();
      const cents = subs.filter((x) => x.created_at < end && ['active', 'past_due', 'canceled'].includes(x.status) && !(x.status === 'canceled' && x.updated_at < end)).reduce((a, x) => a + (x.amount_cents ?? 0), 0);
      return { month: end.slice(0, 7), cents };
    });
    const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const active = subs.filter((x) => x.status === 'active');
    const canceled30 = subs.filter((x) => x.status === 'canceled' && x.updated_at >= since30).length;
    return {
      mrrCents: active.reduce((a, x) => a + (x.amount_cents ?? 0), 0),
      active: active.length, canceled30,
      churn: active.length + canceled30 ? canceled30 / (active.length + canceled30) : null,
      series,
    };
  });
  app.get('/admin/transactions', async (req) => {
    requireRole(req, 'admin');
    // O payload do gateway não sai do servidor: pode conter dados de pagamento.
    return { items: db.all('SELECT id, provider, type, received_at, processed_at FROM billing_events ORDER BY received_at DESC LIMIT 300') };
  });

  // 08 · Analytics de produto (Figma 4641:14695). Só eventos de leitores logados (read_events); visitante anônimo não é medido.
  app.get('/admin/analytics', async (req) => {
    requireRole(req, 'editor', 'admin');
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const week = new Date(Date.now() - 7 * 864e5).toISOString();
    const n = (sql: string, ...a: string[]) => Number(db.get<{ n: number }>(sql, ...a)?.n ?? 0);
    const users = n('SELECT COUNT(*) AS n FROM users');
    const signups = n('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', since);
    const opened = n("SELECT COUNT(DISTINCT user_id) AS n FROM read_events WHERE kind = 'open' AND created_at >= ?", since);
    const completed = n("SELECT COUNT(DISTINCT user_id) AS n FROM read_events WHERE kind = 'complete' AND created_at >= ?", since);
    const subscribed = n("SELECT COUNT(*) AS n FROM subscriptions WHERE status IN ('active','trialing','past_due') AND created_at >= ?", since);
    const active7 = n('SELECT COUNT(DISTINCT user_id) AS n FROM read_events WHERE created_at >= ?', week);
    const rows = db.all<{ cohort: string; uid: string; m: string | null }>("SELECT substr(u.created_at, 1, 7) AS cohort, u.id AS uid, substr(r.created_at, 1, 7) AS m FROM users u LEFT JOIN read_events r ON r.user_id = u.id WHERE u.created_at >= date('now', 'start of month', '-5 months')");
    const map = new Map<string, { size: Set<string>; byMonth: Map<string, Set<string>> }>();
    for (const r of rows) {
      const c = map.get(r.cohort) ?? { size: new Set(), byMonth: new Map() };
      c.size.add(r.uid);
      if (r.m) { const s = c.byMonth.get(r.m) ?? new Set(); s.add(r.uid); c.byMonth.set(r.m, s); }
      map.set(r.cohort, c);
    }
    const shift = (m: string, k: number) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + k); return d.toISOString().slice(0, 7); };
    const nowM = new Date().toISOString().slice(0, 7);
    const cohorts = [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([cohort, c]) => {
      const cells: number[] = [];
      for (let k = 0; shift(cohort, k) <= nowM; k++) cells.push(Math.round(((c.byMonth.get(shift(cohort, k))?.size ?? 0) / c.size.size) * 100));
      return { cohort, size: c.size.size, cells };
    });
    const visitors = n('SELECT COUNT(DISTINCT visitor) AS n FROM page_views WHERE day >= ?', since.slice(0, 10));
    const home = n("SELECT COUNT(DISTINCT visitor) AS n FROM page_views WHERE path IN ('/', '/jornal') AND day >= ?", since.slice(0, 10));
    const pages = db.all('SELECT path, COUNT(*) AS n FROM page_views WHERE day >= ? GROUP BY path ORDER BY n DESC LIMIT 15', since.slice(0, 10));
    return { users, signups, opened, completed, subscribed, active7, cohorts, visitors, home, pages };
  });
  // 11 · Configurações gerais (Figma 4546:7850). Só valores não secretos da configuração do servidor.
  app.get('/admin/settings', async (req) => {
    requireRole(req, 'admin');
    return { brand: cfg.BRAND_NAME, timezone: cfg.APP_TIMEZONE, editionHour: cfg.EDITION_HOUR, paywall: !!cfg.PAYWALL_ENABLED, graceDays: cfg.BILLING_GRACE_DAYS, aiMaxPerDay: cfg.AI_MAX_ARTICLES_PER_DAY, emailProvider: cfg.AUTH_EMAIL_PROVIDER, sessionDays: cfg.SESSION_DAYS };
  });
  // 08 · Marketing (Figma 4544:8195). Campanhas = cupons; origem do cadastro e investimento não são medidos.
  app.get('/admin/marketing', async (req) => {
    requireRole(req, 'admin');
    const coupons = db.all<{ code: string; active: number; valid_until: string | null; created_at: string; subs: number; activeSubs: number }>("SELECT c.code, c.active, c.valid_until, c.created_at, COUNT(s.id) AS subs, COALESCE(SUM(CASE WHEN s.status IN ('active','trialing','past_due') THEN 1 ELSE 0 END), 0) AS activeSubs FROM coupons c LEFT JOIN subscriptions s ON s.coupon_code = c.code GROUP BY c.code ORDER BY c.created_at DESC");
    const paid = Number(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM subscriptions WHERE status IN ('active','trialing','past_due')")?.n ?? 0);
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const origins = db.all("SELECT COALESCE(signup_source, 'não informado') AS source, COUNT(*) AS n FROM users WHERE is_guest = 0 AND created_at >= ? GROUP BY 1 ORDER BY n DESC", since);
    return { coupons, paid, origins };
  });
  // 08 · Newsletter (Figma 4544:8862). Mostra a edição mais recente; envio de e-mail em massa não existe.
  app.get('/admin/newsletter', async (req) => {
    requireRole(req, 'editor', 'admin');
    const ed = db.get<{ id: string; edition_date: string; number: number; status: string }>("SELECT id, edition_date, number, status FROM editions WHERE is_demo = 0 AND status IN ('published','draft') ORDER BY edition_date DESC, version DESC LIMIT 1");
    const items = ed ? db.all<{ slot: string; title: string }>("SELECT ei.slot, a.original_title AS title FROM edition_items ei JOIN articles a ON a.id = ei.article_id WHERE ei.edition_id = ? ORDER BY ei.slot = 'headline' DESC, ei.position LIMIT 4", ed.id) : [];
    const count = ed ? Number(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM edition_items WHERE edition_id = ?', ed.id)?.n ?? 0) : 0;
    const users = Number(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE status = 'active' AND is_guest = 0")?.n ?? 0);
    return { edition: ed ?? null, items, count, users };
  });
}
