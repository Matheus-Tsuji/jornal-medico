// Rotas novas do painel v2 (Figma "Dashboard", 03/12/2026): avaliações da plataforma, gestão da equipe e sessões da conta.
// Papel verificado no servidor em toda rota; a UI só esconde.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError, nowIso } from '../lib/util.ts';
import { audit } from '../modules/audit.ts';
import { requireRole, requireUser, type Ctx } from './app.ts';

type EvalRow = { id: string; anonymous: number; answers_json: string; nps: number | null; has_shot: number; created_at: string; email: string | null; display_name: string | null };

export async function staffRoutes(app: FastifyInstance, { db }: Ctx) {
  // ---------- Avaliações e sugestões (respostas do formulário /avaliacao) ----------
  app.get('/admin/evaluations', async (req) => {
    requireRole(req, 'editor', 'admin');
    const rows = db.all<EvalRow>(
      `SELECT e.id, e.anonymous, e.answers_json, e.nps, (e.screenshot_base64 IS NOT NULL) AS has_shot, e.created_at, u.email, u.display_name
       FROM platform_evaluations e LEFT JOIN users u ON u.id = e.user_id ORDER BY e.created_at DESC LIMIT 500`,
    );
    const scores = rows.map((r) => r.nps).filter((n): n is number => typeof n === 'number');
    const prom = scores.filter((n) => n >= 9).length, det = scores.filter((n) => n <= 6).length;
    return {
      summary: { total: rows.length, withNps: scores.length, promoters: prom, passives: scores.length - prom - det, detractors: det, nps: scores.length ? Math.round(((prom - det) / scores.length) * 100) : null },
      items: rows.map((r) => ({
        id: r.id, createdAt: r.created_at, nps: r.nps, hasScreenshot: !!r.has_shot,
        // Resposta anônima não guarda nem mostra identidade.
        who: r.anonymous || !r.email ? null : { name: r.display_name, email: r.email },
        answers: JSON.parse(r.answers_json) as Record<string, unknown>,
      })),
    };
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
      `SELECT u.id, u.email, u.display_name, u.role, u.status, u.verified_at, u.created_at,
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

  // ---------- Biblioteca de artigos (fase 2) ----------
  app.get('/admin/library', async (req) => {
    requireRole(req, 'editor', 'admin');
    const q = z.object({ q: z.string().trim().max(120).optional(), status: z.enum(['in_review', 'blocked', 'rejected', 'published', 'demo', 'none']).optional() }).parse(req.query);
    const where: string[] = [];
    const args: string[] = [];
    if (q.q) { where.push('(a.original_title LIKE ? OR a.doi LIKE ? OR a.pmid = ?)'); args.push(`%${q.q}%`, `%${q.q}%`, q.q); }
    if (q.status === 'none') where.push('la.status IS NULL');
    else if (q.status) { where.push('la.status = ?'); args.push(q.status); }
    const items = db.all(
      `SELECT a.id, a.slug, a.original_title, a.doi, a.pmid, a.pub_date, a.triage_status, a.retraction_status, a.is_demo, s.name AS source, j.title AS journal,
         la.status AS analysis_status, la.version AS analysis_version
       FROM articles a JOIN sources s ON s.id = a.source_id LEFT JOIN journals j ON j.id = a.journal_id
       LEFT JOIN analyses la ON la.id = (SELECT x.id FROM analyses x WHERE x.article_id = a.id AND x.status <> 'superseded' ORDER BY x.version DESC LIMIT 1)
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY COALESCE(a.pub_date, a.created_at) DESC LIMIT 200`,
      ...args,
    );
    const counts = db.all<{ status: string | null; n: number }>(
      `SELECT la.status, COUNT(*) AS n FROM articles a LEFT JOIN analyses la ON la.id = (SELECT x.id FROM analyses x WHERE x.article_id = a.id AND x.status <> 'superseded' ORDER BY x.version DESC LIMIT 1) GROUP BY la.status`,
    );
    return { items, counts };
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
  app.get('/admin/transactions', async (req) => {
    requireRole(req, 'admin');
    // O payload do gateway não sai do servidor: pode conter dados de pagamento.
    return { items: db.all('SELECT id, provider, type, received_at, processed_at FROM billing_events ORDER BY received_at DESC LIMIT 300') };
  });
}
