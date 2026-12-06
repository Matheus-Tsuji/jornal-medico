// Pendências do painel (2026-12-04): notas internas, anonimização, funções da equipe, liberação parcial de flags,
// documentos legais versionados, consentimento de e-mail e newsletter, origem do cadastro e visitas anônimas.
import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError, id as newId, nowIso } from '../lib/util.ts';
import { audit, IMPLEMENTED_FLAGS } from '../modules/audit.ts';
import { requestPasswordReset, sendMail } from '../modules/auth.ts';
import { requireRole, requireUser, type Ctx } from './app.ts';
import { DEEPDIVE_PROMPT_VERSION } from '../ai/deepdive.ts';
import { FREE_DAILY_READS, FREE_SAVES } from '../modules/plan.ts';

const idParam = z.object({ id: z.string().min(1).max(80) });
const LEGAL_KINDS = ['termos', 'privacidade', 'comunidade', 'cookies'] as const;
export const STAFF_FUNCTIONS = ['editor-chefe', 'revisor', 'suporte', 'financeiro', 'marketing'] as const;

export async function pendenciasRoutes(app: FastifyInstance, { db, cfg }: Ctx) {
  // ---------- Notas internas (só equipe; o leitor nunca vê) ----------
  app.get('/admin/users/:id/notes', async (req) => {
    requireRole(req, 'admin');
    const { id } = idParam.parse(req.params);
    return { items: db.all("SELECT n.id, n.body, n.created_at, COALESCE(a.email, 'Sistema') AS author FROM user_notes n LEFT JOIN users a ON a.id = n.author_id WHERE n.user_id = ? ORDER BY n.created_at DESC", id) };
  });
  app.post('/admin/users/:id/notes', async (req) => {
    const u = requireRole(req, 'admin');
    const { id } = idParam.parse(req.params);
    const { body } = z.object({ body: z.string().trim().min(3).max(2000) }).parse(req.body);
    if (!db.get('SELECT 1 FROM users WHERE id = ?', id)) throw new AppError(404, 'not_found', 'Usuário não encontrado.');
    const nid = newId();
    db.run('INSERT INTO user_notes (id, user_id, author_id, body, created_at) VALUES (?,?,?,?,?)', nid, id, u.id, body, nowIso());
    audit(db, u.id, 'user.note', 'user', id, {});
    return { id: nid };
  });

  // ---------- Anonimização (LGPD): apaga dados pessoais, mantém registros que a lei ou a auditoria exigem ----------
  // Ações da conta: encerrar todas as sessões e mandar o link de nova senha (o mesmo fluxo de "Esqueci a senha").
  app.post('/admin/users/:id/sessions/revoke', async (req) => {
    const u = requireRole(req, 'admin');
    const { id } = idParam.parse(req.params);
    if (!db.get('SELECT 1 AS x FROM users WHERE id = ? AND is_guest = 0', id)) throw new AppError(404, 'not_found', 'Usuário não encontrado.');
    const r = db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', nowIso(), id);
    audit(db, u.id, 'user.sessions_revoked', 'user', id, { sessions: r.changes });
    return { revoked: r.changes };
  });
  app.post('/admin/users/:id/password-reset', async (req) => {
    const u = requireRole(req, 'admin');
    const { id } = idParam.parse(req.params);
    const t = db.get<{ email: string }>('SELECT email FROM users WHERE id = ? AND is_guest = 0 AND anonymized_at IS NULL', id);
    if (!t) throw new AppError(404, 'not_found', 'Usuário não encontrado.');
    await requestPasswordReset(db, cfg, t.email);
    audit(db, u.id, 'user.password_reset_sent', 'user', id, {});
    return { ok: true };
  });
  app.post('/admin/users/:id/anonymize', async (req) => {
    const u = requireRole(req, 'admin');
    const { id } = idParam.parse(req.params);
    const { confirm } = z.object({ confirm: z.literal('ANONIMIZAR') }).parse(req.body);
    if (id === u.id) throw new AppError(409, 'self_change', 'Você não pode anonimizar a própria conta.');
    return db.tx(() => {
      const t = db.get<{ role: string; anonymized_at: string | null }>('SELECT role, anonymized_at FROM users WHERE id = ?', id);
      if (!t) throw new AppError(404, 'not_found', 'Usuário não encontrado.');
      if (t.role !== 'reader') throw new AppError(409, 'staff', 'Rebaixe a pessoa a leitor antes de anonimizar.');
      if (t.anonymized_at) throw new AppError(409, 'already', 'Esta conta já foi anonimizada.');
      const now = nowIso();
      db.run(`UPDATE users SET email = ?, display_name = NULL, profile = NULL, profile_details = NULL, signup_profile = NULL, password_hash = NULL,
        avatar_mime = NULL, avatar_data_base64 = NULL, avatar_updated_at = NULL, status = 'disabled', email_consent = 0, signup_source = NULL, anonymized_at = ? WHERE id = ?`, `anonimo-${id}@anonimizado.invalid`, now, id);
      db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', now, id);
      db.run("UPDATE article_comments SET body = '[comentário removido: conta anonimizada]', status = 'removed', updated_at = ? WHERE user_id = ?", now, id);
      db.run('DELETE FROM user_notes WHERE user_id = ?', id);
      audit(db, u.id, 'user.anonymized', 'user', id, { confirm });
      return { ok: true };
    });
  });

  // ---------- Função na equipe (rótulo de trabalho; o acesso continua pelo papel editor/admin) ----------
  app.patch('/admin/users/:id/function', async (req) => {
    const u = requireRole(req, 'admin');
    const { id } = idParam.parse(req.params);
    const { fn } = z.object({ fn: z.enum(STAFF_FUNCTIONS).nullable() }).parse(req.body);
    const t = db.get<{ role: string }>('SELECT role FROM users WHERE id = ?', id);
    if (!t) throw new AppError(404, 'not_found', 'Usuário não encontrado.');
    if (fn && t.role === 'reader') throw new AppError(409, 'reader', 'Só editor ou administrador tem função na equipe.');
    db.run('UPDATE users SET staff_function = ? WHERE id = ?', fn, id);
    audit(db, u.id, 'user.function', 'user', id, { fn });
    return { ok: true };
  });

  // ---------- Liberação parcial de flags ----------
  app.patch('/admin/flags/:key/rollout', async (req) => {
    const u = requireRole(req, 'admin');
    const { key } = z.object({ key: z.string().min(1).max(60) }).parse(req.params);
    const { percent } = z.object({ percent: z.union([z.literal(0), z.literal(5), z.literal(25), z.literal(50), z.literal(100)]) }).parse(req.body);
    if (!IMPLEMENTED_FLAGS.includes(key)) throw new AppError(409, 'not_implemented', 'Flag sem implementação não pode ser liberada.');
    if (Number(db.run('UPDATE feature_flags SET rollout_percent = ?, updated_at = ? WHERE key = ?', percent, nowIso(), key).changes) !== 1) throw new AppError(404, 'not_found', 'Flag inexistente.');
    audit(db, u.id, 'flag.rollout', 'flag', key, { percent });
    return { ok: true };
  });

  // ---------- Documentos legais versionados ----------
  app.get('/admin/legal', async (req) => {
    requireRole(req, 'admin');
    const docs = db.all<{ id: string; kind: string; version: number; status: string; body: string; editor_reviewed: number; legal_reviewed: number; effective_on: string | null; created_at: string; published_at: string | null; accepts: number }>(
      'SELECT d.id, d.kind, d.version, d.status, d.body, d.editor_reviewed, d.legal_reviewed, d.effective_on, d.created_at, d.published_at, (SELECT COUNT(*) FROM legal_acceptances x WHERE x.document_id = d.id) AS accepts FROM legal_documents d ORDER BY d.kind, d.version DESC');
    return { items: docs };
  });
  app.post('/admin/legal', async (req) => {
    const u = requireRole(req, 'admin');
    const b = z.object({ kind: z.enum(LEGAL_KINDS), body: z.string().trim().min(20).max(60_000) }).parse(req.body);
    if (db.get("SELECT 1 FROM legal_documents WHERE kind = ? AND status = 'draft'", b.kind)) throw new AppError(409, 'draft_exists', 'Já existe um rascunho deste documento. Edite o rascunho.');
    const v = Number(db.get<{ v: number }>('SELECT COALESCE(MAX(version), 0) AS v FROM legal_documents WHERE kind = ?', b.kind)?.v ?? 0) + 1;
    const did = newId();
    db.run("INSERT INTO legal_documents (id, kind, version, body, status, created_by, created_at) VALUES (?,?,?,?,'draft',?,?)", did, b.kind, v, b.body, u.id, nowIso());
    audit(db, u.id, 'legal.draft', 'legal', did, { kind: b.kind, version: v });
    return { id: did, version: v };
  });
  app.patch('/admin/legal/:id', async (req) => {
    const u = requireRole(req, 'admin');
    const { id } = idParam.parse(req.params);
    const b = z.object({ body: z.string().trim().min(20).max(60_000).optional(), editorReviewed: z.boolean().optional(), legalReviewed: z.boolean().optional(), effectiveOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() }).parse(req.body);
    const d = db.get<{ status: string }>('SELECT status FROM legal_documents WHERE id = ?', id);
    if (!d) throw new AppError(404, 'not_found', 'Documento não encontrado.');
    if (d.status !== 'draft') throw new AppError(409, 'immutable', 'Versão publicada não muda: crie uma nova versão.');
    db.run('UPDATE legal_documents SET body = COALESCE(?, body), editor_reviewed = COALESCE(?, editor_reviewed), legal_reviewed = COALESCE(?, legal_reviewed), effective_on = CASE WHEN ? THEN ? ELSE effective_on END WHERE id = ?',
      b.body ?? null, b.editorReviewed === undefined ? null : Number(b.editorReviewed), b.legalReviewed === undefined ? null : Number(b.legalReviewed), b.effectiveOn !== undefined ? 1 : 0, b.effectiveOn ?? null, id);
    audit(db, u.id, 'legal.edit', 'legal', id, { editorReviewed: b.editorReviewed, legalReviewed: b.legalReviewed, effectiveOn: b.effectiveOn });
    return { ok: true };
  });
  app.post('/admin/legal/:id/publish', async (req) => {
    const u = requireRole(req, 'admin');
    const { id } = idParam.parse(req.params);
    return db.tx(() => {
      const d = db.get<{ kind: string; status: string; editor_reviewed: number; legal_reviewed: number; effective_on: string | null }>('SELECT kind, status, editor_reviewed, legal_reviewed, effective_on FROM legal_documents WHERE id = ?', id);
      if (!d) throw new AppError(404, 'not_found', 'Documento não encontrado.');
      if (d.status !== 'draft') throw new AppError(409, 'not_draft', 'Só rascunho pode ser publicado.');
      if (!d.editor_reviewed || !d.legal_reviewed || !d.effective_on) throw new AppError(409, 'checklist', 'Marque revisão do editor-chefe, revisão jurídica e data de vigência antes de publicar.');
      const now = nowIso();
      db.run("UPDATE legal_documents SET status = 'superseded' WHERE kind = ? AND status = 'published'", d.kind);
      db.run("UPDATE legal_documents SET status = 'published', published_at = ?, published_by = ? WHERE id = ?", now, u.id, id);
      audit(db, u.id, 'legal.published', 'legal', id, { kind: d.kind });
      return { ok: true };
    });
  });
  // Leitor: documentos publicados que ainda não aceitou (só termos e privacidade pedem aceite).
  app.get('/me/legal-pending', async (req) => {
    const u = requireUser(req);
    return { items: db.all("SELECT d.id, d.kind, d.version, d.body FROM legal_documents d WHERE d.status = 'published' AND d.kind IN ('termos','privacidade') AND NOT EXISTS (SELECT 1 FROM legal_acceptances x WHERE x.document_id = d.id AND x.user_id = ?)", u.id) };
  });
  app.post('/me/legal/:id/accept', async (req) => {
    const u = requireUser(req);
    const { id } = idParam.parse(req.params);
    if (!db.get("SELECT 1 FROM legal_documents WHERE id = ? AND status = 'published'", id)) throw new AppError(404, 'not_found', 'Documento não encontrado.');
    db.run('INSERT OR IGNORE INTO legal_acceptances (user_id, document_id, accepted_at) VALUES (?,?,?)', u.id, id, nowIso());
    return { ok: true };
  });

  // ---------- Consentimento de e-mail (leitor) ----------
  app.get('/me/email-consent', async (req) => {
    const u = requireUser(req);
    const r = db.get<{ email_consent: number; email_consent_at: string | null }>('SELECT email_consent, email_consent_at FROM users WHERE id = ?', u.id);
    return { consent: r?.email_consent === 1, at: r?.email_consent_at ?? null };
  });
  app.put('/me/email-consent', async (req) => {
    const u = requireUser(req);
    const { consent } = z.object({ consent: z.boolean() }).parse(req.body);
    db.run('UPDATE users SET email_consent = ?, email_consent_at = ? WHERE id = ?', consent ? 1 : 0, nowIso(), u.id);
    audit(db, u.id, consent ? 'consent.email_on' : 'consent.email_off', 'user', u.id, {});
    return { ok: true };
  });

  // ---------- Newsletter: teste para mim e envio real a quem consentiu ----------
  const latestEdition = () => db.get<{ id: string; edition_date: string; number: number }>("SELECT id, edition_date, number FROM editions WHERE is_demo = 0 AND status = 'published' ORDER BY edition_date DESC, version DESC LIMIT 1");
  const newsletterBody = (edId: string) => {
    const items = db.all<{ title: string; slug: string }>("SELECT a.original_title AS title, a.slug FROM edition_items ei JOIN articles a ON a.id = ei.article_id WHERE ei.edition_id = ? ORDER BY ei.slot = 'headline' DESC, ei.position LIMIT 10", edId);
    const base = cfg.APP_URL ?? '';
    return { items, text: `${items.map((i) => `• ${i.title}\n  ${base}/artigo/${i.slug}`).join('\n\n')}\n\nVocê recebe porque aceitou receber e-mails. Para parar, desligue em Configurações da sua conta.` };
  };
  app.get('/admin/newsletter/stats', async (req) => {
    requireRole(req, 'editor', 'admin');
    return {
      consenting: Number(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE email_consent = 1 AND status = 'active' AND is_guest = 0")?.n ?? 0),
      consentingPro: Number(db.get<{ n: number }>("SELECT COUNT(DISTINCT u.id) AS n FROM users u JOIN subscriptions s ON s.user_id = u.id AND s.status IN ('active','trialing','past_due') WHERE u.email_consent = 1 AND u.status = 'active'")?.n ?? 0),
      sends: db.all("SELECT n.kind, n.subject, n.recipients, n.failed, n.created_at, COALESCE(u.email, 'Sistema') AS by FROM newsletter_sends n LEFT JOIN users u ON u.id = n.sent_by ORDER BY n.created_at DESC LIMIT 30"),
    };
  });
  app.post('/admin/newsletter/send', async (req) => {
    const u = requireRole(req, 'admin');
    const b = z.object({ kind: z.enum(['test', 'real']), audience: z.enum(['all', 'pro']).default('all'), subject: z.string().trim().min(5).max(60), confirm: z.string().optional() }).parse(req.body);
    const ed = latestEdition();
    if (!ed) throw new AppError(409, 'no_edition', 'Nenhuma edição publicada para enviar.');
    if (b.kind === 'real' && b.confirm !== 'ENVIAR') throw new AppError(400, 'confirm', 'Digite ENVIAR para confirmar o envio real.');
    if (b.kind === 'real' && db.get("SELECT 1 FROM newsletter_sends WHERE edition_id = ? AND kind = 'real'", ed.id)) throw new AppError(409, 'already_sent', 'Esta edição já foi enviada.');
    const { text } = newsletterBody(ed.id);
    const to = b.kind === 'test'
      ? [db.get<{ email: string }>('SELECT email FROM users WHERE id = ?', u.id)!.email]
      : db.all<{ email: string }>(b.audience === 'pro'
        ? "SELECT DISTINCT u.email FROM users u JOIN subscriptions s ON s.user_id = u.id AND s.status IN ('active','trialing','past_due') WHERE u.email_consent = 1 AND u.status = 'active' AND u.is_guest = 0"
        : "SELECT email FROM users WHERE email_consent = 1 AND status = 'active' AND is_guest = 0").map((r) => r.email);
    let failed = 0;
    for (const e of to) { try { await sendMail(db, cfg, e, b.subject, text); } catch { failed++; } }
    db.run('INSERT INTO newsletter_sends (id, edition_id, kind, subject, recipients, failed, sent_by, created_at) VALUES (?,?,?,?,?,?,?,?)', newId(), ed.id, b.kind, b.subject, to.length, failed, u.id, nowIso());
    audit(db, u.id, 'newsletter.sent', 'edition', ed.id, { kind: b.kind, recipients: to.length, failed });
    return { recipients: to.length, failed };
  });

  // ---------- Origem do cadastro e visitas anônimas ----------
  app.post('/me/signup-source', async (req) => {
    const u = requireUser(req);
    const { source } = z.object({ source: z.string().trim().min(1).max(60).regex(/^[\w .:/-]+$/) }).parse(req.body);
    // Só vale para conta recém-criada e só uma vez: não deixa reescrever a origem depois.
    db.run("UPDATE users SET signup_source = ? WHERE id = ? AND signup_source IS NULL AND created_at >= ?", source.toLowerCase(), u.id, new Date(Date.now() - 3_600_000).toISOString());
    return { ok: true };
  });
  app.post('/track', async (req) => {
    const { path, visitor } = z.object({ path: z.string().max(120).regex(/^\/[\w\-/]*$/), visitor: z.string().regex(/^[a-f0-9]{16,64}$/) }).parse(req.body);
    const day = nowIso().slice(0, 10);
    // O identificador da aba é misturado com o dia: não dá para seguir a mesma pessoa de um dia para o outro.
    const v = createHash('sha256').update(`${visitor}:${day}`).digest('hex').slice(0, 24);
    const clean = path.replace(/\/[0-9a-f-]{20,}$/i, '/:id').slice(0, 80);
    db.run('INSERT OR IGNORE INTO page_views (day, path, visitor) VALUES (?,?,?)', day, clean, v);
    return { ok: true };
  });

  // ---------- Modo Interativo no painel (backend do leitor já existia: deep_dives) ----------
  app.get('/admin/interactive', async (req) => {
    requireRole(req, 'editor', 'admin');
    const counts = Object.fromEntries(db.all<{ status: string; n: number }>('SELECT status, COUNT(*) AS n FROM deep_dives GROUP BY status').map((r) => [r.status, r.n]));
    const stale = db.get<{ n: number }>("SELECT COUNT(*) AS n FROM deep_dives WHERE status = 'ready' AND prompt_version NOT IN (?, 'demo')", DEEPDIVE_PROMPT_VERSION)!.n;
    const items = db.all(
      `SELECT d.analysis_id AS id, d.status, d.model, d.prompt_version AS promptVersion, d.errors, d.updated_at AS updatedAt,
              ar.slug, COALESCE(ar.title_pt, ar.original_title) AS title, a.is_demo AS isDemo
         FROM deep_dives d JOIN analyses a ON a.id = d.analysis_id JOIN articles ar ON ar.id = a.article_id
        ORDER BY d.updated_at DESC LIMIT 100`,
    ).map((r) => ({ ...r, isDemo: r.isDemo === 1, errors: (() => { try { return JSON.parse(String(r.errors ?? '[]')) as string[]; } catch { return []; } })() }));
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const usage = db.get<{ gen: number; fb: number; cost: number | null }>("SELECT SUM(task = 'deepdive') AS gen, SUM(task = 'deepdive_feedback') AS fb, SUM(cost_usd) AS cost FROM ai_usage WHERE task IN ('deepdive','deepdive_feedback') AND created_at >= ?", since)!;
    return { promptVersion: DEEPDIVE_PROMPT_VERSION, counts, stale, items, usage30d: { generations: usage.gen ?? 0, feedback: usage.fb ?? 0, costUsd: usage.cost }, plan: { freeDailyReads: FREE_DAILY_READS, freeSaves: FREE_SAVES } };
  });
  app.delete('/admin/interactive/:id', async (req) => {
    const u = requireRole(req, 'admin');
    const { id } = z.object({ id: z.string().max(64) }).parse(req.params);
    const row = db.get<{ status: string }>('SELECT status FROM deep_dives WHERE analysis_id = ?', id);
    if (!row) throw new AppError(404, 'not_found', 'Conteúdo não encontrado.');
    db.run('DELETE FROM deep_dives WHERE analysis_id = ?', id);
    audit(db, u.id, 'deepdive.reset', 'analysis', id, { previous: row.status });
    return { ok: true };
  });
}
