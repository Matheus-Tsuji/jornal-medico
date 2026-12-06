// Rotas do leitor autenticado: perfil, preferências, acervo pessoal, eventos, privacidade.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { lgpdRequestInput, supportCloseInput, supportReplyInput, supportTicketInput, emptyProfileDetails, profileDetailsSchema, topicSlugParam, errorReportInput, feedbackInput, followTopicInput, readEventInput, updateMeInput, updatePreferencesInput, avatarInput, AVATAR_MAX_BYTES, type Me, type ProfileListItem, type PublicProfile, type FollowStats, type ProfileComment, type ProfileConnection } from '@jm/contracts';
import { AppError, id, localDate, nowIso } from '../lib/util.ts';
import { audit } from '../modules/audit.ts';
import { revokeAllSessions } from '../modules/auth.ts';
import { entitled } from '../modules/billing.ts';
import { FREE_SAVES, isPro, planStatus, requirePro } from '../modules/plan.ts';
import { cardMap, visibleAnalysisIdsForArticles } from '../modules/content.ts';
import { requireUser, setSessionCookie, type Ctx } from './app.ts';
import { takeSlot } from '../lib/rate-limits.ts';
import { createTicket, getTicket, lgpdSubject, listMine, readerClose, readerReply, sniffMime } from '../modules/support.ts';

const MAX_REPORTS_PER_DAY = 10;

/** JSON gravado → perfil válido; qualquer coisa fora do contrato volta vazia em vez de quebrar a página. */
/** Caminho da foto (com versão para o cache do navegador) ou null. */
const avatarUrlOf = (id: string, at: string | null) => (at ? `/api/v1/users/${id}/avatar?v=${encodeURIComponent(at)}` : null);

function detailsOf(raw: string | null) {
  if (!raw) return emptyProfileDetails;
  try {
    const p = profileDetailsSchema.safeParse(JSON.parse(raw));
    return p.success ? p.data : emptyProfileDetails;
  } catch {
    return emptyProfileDetails;
  }
}

export async function userRoutes(app: FastifyInstance, { db, cfg }: Ctx) {
  const me = (userId: string): Me => {
    const u = db.get('SELECT * FROM users WHERE id = ?', userId)!;
    return {
      id: u.id as string,
      email: u.is_guest === 1 ? '' : (u.email as string),
      isGuest: u.is_guest === 1,
      role: u.role as Me['role'],
      profile: (u.profile as string) ?? null,
      displayName: (u.display_name as string) ?? null,
      details: detailsOf(u.profile_details as string | null),
      personalizationEnabled: u.personalization_enabled === 1,
      onboarded: !!u.onboarded_at,
      entitled: u.is_guest !== 1 && entitled(db, cfg, { id: userId, role: u.role as string }),
      avatarUrl: avatarUrlOf(u.id as string, u.avatar_updated_at as string | null),
      preferences: {
        topics: db.all<{ slug: string }>('SELECT t.slug FROM user_preferences p JOIN topics t ON t.id = p.topic_id WHERE p.user_id = ? AND p.follow = 1', userId).map((r) => r.slug),
        sources: db.all<{ slug: string }>('SELECT s.slug FROM user_preferences p JOIN sources s ON s.id = p.source_id WHERE p.user_id = ? AND p.follow = 1', userId).map((r) => r.slug),
      },
    };
  };

  app.get('/me', async (req) => me(requireUser(req).id));

  // Perfil profissional: o usuário edita o próprio; visitante não tem perfil.
  app.put('/me/details', async (req) => {
    const u = requireUser(req);
    if (u.isGuest) throw new AppError(403, 'guest_needs_email', 'Crie sua conta para montar seu perfil.');
    const body = profileDetailsSchema.parse(req.body);
    db.run('UPDATE users SET profile_details = ?, profile_public = ? WHERE id = ?', JSON.stringify(body), body.isPublic ? 1 : 0, u.id);
    audit(db, u.id, 'profile.updated', 'user', u.id, { public: body.isPublic });
    return me(u.id);
  });

  // Comunidade: todas as contas com e-mail (pedido do Matheus, 2026-11-30).
  // Sem e-mail; quem não ligou "Perfil público" aparece só com o nome, e a página dele continua fechada.
  app.get('/profiles', async (): Promise<{ items: ProfileListItem[] }> => ({
    items: db.all<{ id: string; display_name: string | null; profile_details: string | null; profile_public: number; avatar_updated_at: string | null }>(
      "SELECT id, display_name, profile_details, profile_public, avatar_updated_at FROM users WHERE is_guest = 0 AND status = 'active' ORDER BY profile_public DESC, display_name LIMIT 200",
    ).map((u) => ({
      id: u.id, displayName: u.display_name ?? 'Leitor do Indi', isPublic: u.profile_public === 1,
      headline: u.profile_public === 1 ? detailsOf(u.profile_details).headline : null,
      avatarUrl: u.profile_public === 1 ? avatarUrlOf(u.id, u.avatar_updated_at) : null,
    })),
  }));

  // Foto do perfil: o próprio leitor envia (já reduzida no navegador) ou remove.
  app.put('/me/avatar', { bodyLimit: 1024 * 1024 }, async (req) => {
    const u = requireUser(req);
    if (u.isGuest) throw new AppError(403, 'guest_needs_email', 'Crie sua conta para colocar uma foto.');
    const b = avatarInput.parse(req.body);
    const buf = Buffer.from(b.dataBase64, 'base64');
    if (!buf.length || buf.length > AVATAR_MAX_BYTES) throw new AppError(413, 'too_large', 'A foto pode ter no máximo 600 KB.');
    if (sniffMime(buf) !== b.mime) throw new AppError(400, 'bad_file', 'Use uma imagem PNG, JPEG ou WebP.');
    db.run('UPDATE users SET avatar_mime = ?, avatar_data_base64 = ?, avatar_updated_at = ? WHERE id = ?', b.mime, buf.toString('base64'), nowIso(), u.id);
    return me(u.id);
  });
  app.delete('/me/avatar', async (req) => {
    const u = requireUser(req);
    db.run('UPDATE users SET avatar_mime = NULL, avatar_data_base64 = NULL, avatar_updated_at = NULL WHERE id = ?', u.id);
    return me(u.id);
  });
  // A foto aparece para o dono e, se o perfil for público, para todos.
  app.get('/users/:id/avatar', async (req, reply) => {
    const { id: uid } = z.object({ id: z.string().max(64) }).parse(req.params);
    const r = db.get<{ avatar_mime: string | null; avatar_data_base64: string | null; profile_public: number }>("SELECT avatar_mime, avatar_data_base64, profile_public FROM users WHERE id = ? AND status = 'active'", uid);
    if (!r?.avatar_mime || !r.avatar_data_base64 || (r.profile_public !== 1 && req.user?.id !== uid)) throw new AppError(404, 'not_found', 'Sem foto.');
    reply.header('content-type', r.avatar_mime).header('cache-control', r.profile_public === 1 ? 'public, max-age=86400' : 'private, max-age=86400').header('x-content-type-options', 'nosniff');
    return reply.send(Buffer.from(r.avatar_data_base64, 'base64'));
  });

  // Perfil na Comunidade: qualquer conta com e-mail abre. Quem não tornou o perfil público aparece só com o nome
  // (sem foto, especialidade, redes nem interesses). Nunca expõe e-mail nem atividade de leitura.
  // ---------- Seguidores (Figma 17) ----------
  const followStats = (uid: string, viewer: string | null): FollowStats => ({
    followers: db.get<{ n: number }>('SELECT COUNT(*) AS n FROM user_follows WHERE followed_id = ?', uid)!.n,
    following: db.get<{ n: number }>('SELECT COUNT(*) AS n FROM user_follows WHERE follower_id = ?', uid)!.n,
    iFollow: !!viewer && !!db.get('SELECT 1 AS x FROM user_follows WHERE follower_id = ? AND followed_id = ?', viewer, uid),
  });
  const followTarget = (raw: unknown) => {
    const { id: pid } = z.object({ id: z.string().max(64) }).parse(raw);
    const t = db.get<{ id: string }>("SELECT id FROM users WHERE id = ? AND is_guest = 0 AND status = 'active' AND profile_public = 1", pid);
    if (!t) throw new AppError(404, 'not_found', 'Perfil não encontrado.');
    return t.id;
  };
  app.get('/me/follow', async (req) => followStats(requireUser(req).id, null));
  app.put('/profiles/:id/follow', async (req) => {
    const u = requireUser(req);
    if (u.isGuest) throw new AppError(403, 'guest_needs_email', 'Para seguir leitores, entre com sua conta.');
    const t = followTarget(req.params);
    if (t === u.id) throw new AppError(400, 'self_follow', 'Você não pode seguir o próprio perfil.');
    db.run('INSERT OR IGNORE INTO user_follows (follower_id, followed_id, created_at) VALUES (?,?,?)', u.id, t, nowIso());
    return followStats(t, u.id);
  });
  app.delete('/profiles/:id/follow', async (req) => {
    const u = requireUser(req);
    const t = followTarget(req.params);
    db.run('DELETE FROM user_follows WHERE follower_id = ? AND followed_id = ?', u.id, t);
    return followStats(t, u.id);
  });
  // Listas Seguidores/Seguindo: perfis privados contam no número, mas não aparecem na lista.
  const connectionsOf = (uid: string, rawQuery: unknown, viewer: string | null): { items: ProfileConnection[] } => {
    const { kind } = z.object({ kind: z.enum(['followers', 'following']) }).parse(rawQuery);
    const [me, other] = kind === 'followers' ? ['followed_id', 'follower_id'] : ['follower_id', 'followed_id'];
    const rows = db.all<{ id: string; display_name: string | null; profile_details: string | null; avatar_updated_at: string | null; i_follow: number }>(
      `SELECT u.id, u.display_name, u.profile_details, u.avatar_updated_at,
         EXISTS(SELECT 1 FROM user_follows v WHERE v.follower_id = ? AND v.followed_id = u.id) AS i_follow
       FROM user_follows f JOIN users u ON u.id = f.${other}
       WHERE f.${me} = ? AND u.is_guest = 0 AND u.status = 'active' AND u.profile_public = 1 ORDER BY f.created_at DESC LIMIT 200`, viewer ?? '', uid);
    const headline = (raw: string | null) => { try { const h = raw ? (JSON.parse(raw) as { headline?: unknown }).headline : null; return typeof h === 'string' && h ? h : null; } catch { return null; } };
    return { items: rows.map((r) => ({ id: r.id, name: r.display_name ?? 'Leitor do Indi', headline: headline(r.profile_details), avatarUrl: avatarUrlOf(r.id, r.avatar_updated_at), iFollow: r.i_follow === 1 })) };
  };
  app.get('/me/connections', async (req) => { const u = requireUser(req); return connectionsOf(u.id, req.query, u.id); });
  app.get('/profiles/:id/connections', async (req) => connectionsOf(followTarget(req.params), req.query, req.user && !req.user.isGuest ? req.user.id : null));
  // Comentários principais do leitor (aba "Comentários"): os próprios sempre; de outro, só com perfil público.
  const commentsOf = (uid: string): ProfileComment[] => {
    const rows = db.all<{ id: string; body: string; created_at: string; article_id: string; slug: string }>(
      "SELECT c.id, c.body, c.created_at, c.article_id, a.slug FROM article_comments c JOIN articles a ON a.id = c.article_id WHERE c.user_id = ? AND c.status = 'visible' ORDER BY c.created_at DESC LIMIT 50", uid);
    const vis = visibleAnalysisIdsForArticles(db, [...new Set(rows.map((r) => r.article_id))]);
    const m = cardMap(db, [...vis.values()]);
    const bySlug = new Map([...m.values()].map((c) => [c.slug, c.headline]));
    return rows.filter((r) => bySlug.has(r.slug)).map((r) => ({ id: r.id, body: r.body, createdAt: r.created_at, article: { slug: r.slug, headline: bySlug.get(r.slug)! } }));
  };
  app.get('/me/comments', async (req) => ({ items: commentsOf(requireUser(req).id) }));
  app.get('/profiles/:id/comments', async (req) => ({ items: commentsOf(followTarget(req.params)) }));

  app.get('/profiles/:id', async (req): Promise<PublicProfile> => {
    const { id: pid } = z.object({ id: z.string().max(64) }).parse(req.params);
    const u = db.get<{ id: string; display_name: string | null; profile_details: string | null; avatar_updated_at: string | null; profile_public: number }>(
      "SELECT id, display_name, profile_details, avatar_updated_at, profile_public FROM users WHERE id = ? AND is_guest = 0 AND status = 'active'", pid,
    );
    if (!u) throw new AppError(404, 'not_found', 'Perfil não encontrado.');
    const name = u.display_name ?? 'Leitor do Indi';
    if (u.profile_public !== 1) {
      return { follow: followStats(u.id, null), id: u.id, displayName: name, avatarUrl: null, isPublic: false, headline: null, about: null, education: [], certificates: [], publications: [], socials: emptyProfileDetails.socials, interests: [] };
    }
    const d = detailsOf(u.profile_details);
    return {
      follow: followStats(u.id, req.user?.id ?? null), id: u.id, displayName: name, avatarUrl: avatarUrlOf(u.id, u.avatar_updated_at), isPublic: true, headline: d.headline, about: d.about, education: d.education,
      certificates: d.certificates, publications: d.publications, socials: d.socials,
      interests: db.all<{ slug: string; label_pt: string }>('SELECT t.slug, t.label_pt FROM user_preferences p JOIN topics t ON t.id = p.topic_id WHERE p.user_id = ? AND p.follow = 1 ORDER BY t.sort', u.id)
        .map((t) => ({ slug: t.slug, label: t.label_pt })),
    };
  });

  // Consulta opcional de sessão para páginas públicas: evita 401 esperado no console mantendo /me restrito.
  app.get('/session', async (req, reply) => {
    reply.header('cache-control', 'private, no-store');
    return { user: req.user ? me(req.user.id) : null };
  });

  app.patch('/me', async (req) => {
    const u = requireUser(req);
    const body = updateMeInput.parse(req.body);
    if (body.profile !== undefined) db.run('UPDATE users SET profile = ? WHERE id = ?', body.profile, u.id);
    if (body.personalizationEnabled !== undefined) db.run('UPDATE users SET personalization_enabled = ? WHERE id = ?', body.personalizationEnabled ? 1 : 0, u.id);
    if (body.onboarded) db.run('UPDATE users SET onboarded_at = COALESCE(onboarded_at, ?) WHERE id = ?', nowIso(), u.id);
    return me(u.id);
  });

  app.get('/me/preferences', async (req) => me(requireUser(req).id).preferences);

  app.patch('/me/preferences', async (req) => {
    const u = requireUser(req);
    const body = updatePreferencesInput.parse(req.body);
    db.tx(() => {
      // Só temas habilitados podem ser seguidos.
      const topicIds = body.topics.length
        ? db.all<{ id: string }>(`SELECT id FROM topics WHERE enabled = 1 AND slug IN (${body.topics.map(() => '?').join(',')})`, ...body.topics).map((r) => r.id)
        : [];
      const sourceIds = body.sources.length
        ? db.all<{ id: string }>(`SELECT id FROM sources WHERE slug IN (${body.sources.map(() => '?').join(',')})`, ...body.sources).map((r) => r.id)
        : [];
      db.run('DELETE FROM user_preferences WHERE user_id = ?', u.id);
      for (const t of topicIds) db.run('INSERT INTO user_preferences (id, user_id, topic_id, created_at, updated_at) VALUES (?,?,?,?,?)', id(), u.id, t, nowIso(), nowIso());
      for (const s of sourceIds) db.run('INSERT INTO user_preferences (id, user_id, source_id, created_at, updated_at) VALUES (?,?,?,?,?)', id(), u.id, s, nowIso(), nowIso());
    });
    return me(u.id).preferences;
  });

  app.post('/topics/:slug/follow', async (req) => {
    const u = requireUser(req);
    const { slug } = topicSlugParam.parse(req.params);
    const { follow } = followTopicInput.parse(req.body);
    const t = db.get<{ id: string }>('SELECT id FROM topics WHERE slug = ? AND enabled = 1', slug);
    if (!t) throw new AppError(404, 'topic_not_found', 'Tema indisponível.');
    if (follow) db.run('INSERT OR IGNORE INTO user_preferences (id, user_id, topic_id, created_at, updated_at) VALUES (?,?,?,?,?)', id(), u.id, t.id, nowIso(), nowIso());
    else db.run('DELETE FROM user_preferences WHERE user_id = ? AND topic_id = ?', u.id, t.id);
    return { follow };
  });

  // ---------- Acervo pessoal ----------
  const cardsForArticles = (userId: string, articleIds: string[]) => {
    const m = visibleAnalysisIdsForArticles(db, articleIds);
    const cm = cardMap(db, [...m.values()], userId);
    return articleIds.flatMap((a) => { const aid = m.get(a); const c = aid ? cm.get(aid) : undefined; return c ? [c] : []; });
  };

  app.get('/bookmarks', async (req) => {
    const u = requireUser(req);
    const ids = db.all<{ article_id: string }>('SELECT article_id FROM bookmarks WHERE user_id = ? ORDER BY created_at DESC LIMIT 200', u.id).map((r) => r.article_id);
    return { items: cardsForArticles(u.id, ids) };
  });
  app.post('/bookmarks', async (req) => {
    const u = requireUser(req);
    const { articleId } = z.strictObject({ articleId: z.string().max(64) }).parse(req.body);
    if (!visibleAnalysisIdsForArticles(db, [articleId]).size) throw new AppError(404, 'not_found', 'Artigo não encontrado.');
    if (!isPro(db, cfg, u) && !db.get('SELECT 1 FROM bookmarks WHERE user_id = ? AND article_id = ?', u.id, articleId)
      && db.get<{ n: number }>('SELECT COUNT(*) AS n FROM bookmarks WHERE user_id = ?', u.id)!.n >= FREE_SAVES)
      throw new AppError(403, 'save_limit', `O plano Grátis salva até ${FREE_SAVES} artigos. Remova um salvo ou assine o Pro.`);
    db.run('INSERT OR IGNORE INTO bookmarks (user_id, article_id, created_at) VALUES (?,?,?)', u.id, articleId, nowIso());
    return { bookmarked: true };
  });
  app.delete('/bookmarks/:articleId', async (req) => {
    const u = requireUser(req);
    const { articleId } = z.object({ articleId: z.string().max(64) }).parse(req.params);
    db.run('DELETE FROM bookmarks WHERE user_id = ? AND article_id = ?', u.id, articleId);
    return { bookmarked: false };
  });

  app.get('/me/plan', async (req) => planStatus(db, cfg, requireUser(req)));

  // Marca-texto (Pro): trechos da análise que o leitor marcou.
  const articleOf = (slug: string) => {
    const a = db.get<{ id: string }>('SELECT id FROM articles WHERE slug = ?', slug);
    if (!a) throw new AppError(404, 'not_found', 'Artigo não encontrado.');
    return a.id;
  };
  app.get('/articles/:slug/highlights', async (req) => {
    const u = requireUser(req);
    if (!isPro(db, cfg, u)) return { items: [] };
    const { slug } = z.object({ slug: z.string().max(200) }).parse(req.params);
    return { items: db.all('SELECT id, quote, note, color, created_at AS createdAt FROM highlights WHERE user_id = ? AND article_id = ? ORDER BY created_at', u.id, articleOf(slug)) };
  });
  app.post('/articles/:slug/highlights', async (req) => {
    const u = requireUser(req);
    requirePro(db, cfg, u, 'O marca-texto faz parte do plano Pro.');
    const { slug } = z.object({ slug: z.string().max(200) }).parse(req.params);
    const { quote, note, color } = z.strictObject({ quote: z.string().trim().min(3).max(1000), note: z.string().trim().max(1000).nullable().optional(), color: z.enum(['amarelo', 'verde', 'azul', 'rosa']).optional() }).parse(req.body);
    const aid = articleOf(slug);
    if (db.get<{ n: number }>('SELECT COUNT(*) AS n FROM highlights WHERE user_id = ? AND article_id = ?', u.id, aid)!.n >= 100) throw new AppError(409, 'too_many', 'Limite de 100 marcações por artigo.');
    const hid = id();
    db.run('INSERT INTO highlights (id, user_id, article_id, quote, note, color, created_at) VALUES (?,?,?,?,?,?,?)', hid, u.id, aid, quote, note || null, color ?? 'amarelo', nowIso());
    return { id: hid };
  });
  // Comentário do leitor no trecho marcado (só o próprio leitor vê).
  app.patch('/highlights/:id', async (req) => {
    const u = requireUser(req);
    const { id: hid } = z.object({ id: z.string().max(64) }).parse(req.params);
    const { note } = z.strictObject({ note: z.string().trim().max(1000).nullable() }).parse(req.body);
    const r = db.run('UPDATE highlights SET note = ? WHERE id = ? AND user_id = ?', note || null, hid, u.id);
    if (!r.changes) throw new AppError(404, 'not_found', 'Marcação não encontrada.');
    return { id: hid, note: note || null };
  });
  app.delete('/highlights/:id', async (req) => {
    const u = requireUser(req);
    const { id: hid } = z.object({ id: z.string().max(64) }).parse(req.params);
    db.run('DELETE FROM highlights WHERE id = ? AND user_id = ?', hid, u.id);
    return { ok: true };
  });

  app.get('/history', async (req) => {
    const u = requireUser(req);
    const ids = db.all<{ article_id: string }>(
      'SELECT article_id, MAX(created_at) AS last FROM read_events WHERE user_id = ? GROUP BY article_id ORDER BY last DESC LIMIT 200', u.id,
    ).map((r) => r.article_id);
    return { items: cardsForArticles(u.id, ids) };
  });
  app.delete('/me/history', async (req) => {
    const u = requireUser(req);
    db.tx(() => {
      db.run('DELETE FROM read_events WHERE user_id = ?', u.id);
      db.run('DELETE FROM feedback WHERE user_id = ?', u.id);
    });
    return { ok: true };
  });

  // ---------- Eventos e retorno ----------
  app.post('/events/read', async (req) => {
    const u = requireUser(req);
    const { articleId, kind } = readEventInput.parse(req.body);
    if (!visibleAnalysisIdsForArticles(db, [articleId]).size) throw new AppError(404, 'not_found', 'Artigo não encontrado.');
    // Deduplicado por usuário/artigo/tipo/dia.
    db.run('INSERT OR IGNORE INTO read_events (id, user_id, article_id, kind, day, created_at) VALUES (?,?,?,?,?,?)', id(), u.id, articleId, kind, localDate(cfg.APP_TIMEZONE), nowIso());
    return { ok: true };
  });
  app.post('/feedback', async (req) => {
    const u = requireUser(req);
    const { articleId, value } = feedbackInput.parse(req.body);
    if (!db.get('SELECT 1 FROM articles WHERE id = ?', articleId)) throw new AppError(404, 'not_found', 'Artigo não encontrado.');
    db.run(
      'INSERT INTO feedback (id, user_id, article_id, value, created_at) VALUES (?,?,?,?,?) ON CONFLICT (user_id, article_id) DO UPDATE SET value = excluded.value, created_at = excluded.created_at',
      id(), u.id, articleId, value, nowIso(),
    );
    return { ok: true };
  });
  app.post('/reports', async (req) => {
    const u = requireUser(req);
    if (u.isGuest) throw new AppError(403, 'guest_needs_email', 'Para relatar um erro, entre com sua conta.');
    const { articleId, message } = errorReportInput.parse(req.body);
    const today = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM error_reports WHERE user_id = ? AND created_at > ?', u.id, new Date(Date.now() - 86_400_000).toISOString())!.n;
    if (today >= MAX_REPORTS_PER_DAY) throw new AppError(429, 'rate_limited', 'Limite diário de relatos atingido. Tente amanhã.');
    if (!db.get('SELECT 1 FROM articles WHERE id = ?', articleId)) throw new AppError(404, 'not_found', 'Artigo não encontrado.');
    const rid = id();
    db.run('INSERT INTO error_reports (id, user_id, article_id, message, created_at) VALUES (?,?,?,?,?)', rid, u.id, articleId, message, nowIso());
    audit(db, u.id, 'report.created', 'article', articleId);
    return { ok: true, id: rid, message: 'Obrigado. A equipe editorial vai investigar.' };
  });

  // ---------- Privacidade (LGPD: acesso, portabilidade, eliminação) ----------
  app.get('/me/export', async (req, reply) => {
    const u = requireUser(req);
    reply.header('content-disposition', 'attachment; filename="meus-dados-jornal-medico.json"');
    return {
      exportedAt: nowIso(),
      user: db.get('SELECT CASE WHEN is_guest = 1 THEN NULL ELSE email END AS email, display_name, profile_details, signup_profile, profile_public, verified_at, is_guest, role, profile, personalization_enabled, onboarded_at, created_at FROM users WHERE id = ?', u.id),
      preferences: me(u.id).preferences,
      bookmarks: db.all('SELECT article_id, created_at FROM bookmarks WHERE user_id = ?', u.id),
      readEvents: db.all('SELECT article_id, kind, day FROM read_events WHERE user_id = ?', u.id),
      feedback: db.all('SELECT article_id, value, created_at FROM feedback WHERE user_id = ?', u.id),
      reports: db.all('SELECT article_id, message, status, created_at FROM error_reports WHERE user_id = ?', u.id),
      subscriptions: db.all('SELECT status, provider, current_period_end, created_at FROM subscriptions WHERE user_id = ?', u.id),
      comments: db.all('SELECT c.body, c.status, c.created_at, a.slug AS article_slug FROM article_comments c JOIN articles a ON a.id = c.article_id WHERE c.user_id = ?', u.id),
      platformEvaluations: db.all('SELECT answers_json, nps, screenshot_filename, created_at FROM platform_evaluations WHERE user_id = ?', u.id),
      supportTickets: db.all('SELECT protocol, kind, category, lgpd_kind, subject, status, rating, created_at FROM support_tickets WHERE user_id = ?', u.id),
      supportMessages: db.all('SELECT t.protocol, m.author, m.body, m.created_at FROM support_messages m JOIN support_tickets t ON t.id = m.ticket_id WHERE t.user_id = ? ORDER BY m.created_at', u.id),
    };
  });
  app.delete('/me', async (req, reply) => {
    const u = requireUser(req);
    z.strictObject({ confirm: z.literal('EXCLUIR') }).parse(req.body);
    // Contas da equipe têm trilha editorial vinculada (auditoria); exclusão passa pelo admin.
    if (u.role !== 'reader') throw new AppError(409, 'staff_account', 'Contas da equipe editorial são encerradas pelo administrador.');
    db.tx(() => {
      revokeAllSessions(db, u.id);
      // Solicitações guardam nome e e-mail: saem junto com a conta (as mensagens caem em cascata).
      db.run('DELETE FROM support_tickets WHERE user_id = ?', u.id);
      db.run('UPDATE error_reports SET user_id = NULL WHERE user_id = ?', u.id);
      db.run('DELETE FROM auth_challenges WHERE email = ?', u.email);
      db.run('DELETE FROM users WHERE id = ?', u.id); // cascata: sessões, preferências, eventos, salvos, assinaturas
      audit(db, null, 'user.deleted', 'user', u.id);
    });
    setSessionCookie(reply, cfg, null);
    return { ok: true };
  });

  // ---------- Central de ajuda e pedidos LGPD ----------
  const ticketLimit = (u: { id: string }) => {
    if (!takeSlot(db, `support:${u.id}`, cfg.NODE_ENV === 'test' ? 1000 : 10, 3_600_000)) throw new AppError(429, 'rate_limit', 'Muitas solicitações em pouco tempo. Tente mais tarde.');
  };
  app.post('/support/tickets', async (req) => {
    const u = requireUser(req);
    ticketLimit(u);
    const b = supportTicketInput.parse(req.body);
    return createTicket(db, cfg, { userId: u.id, ...b });
  });
  app.post('/support/lgpd', async (req) => {
    const u = requireUser(req);
    ticketLimit(u);
    const b = lgpdRequestInput.parse(req.body);
    return createTicket(db, cfg, {
      userId: u.id, name: b.name, email: b.email, kind: 'lgpd', category: 'privacidade', lgpdKind: b.lgpdKind,
      subject: lgpdSubject(b.lgpdKind), body: b.details || 'Pedido do titular sem detalhes adicionais.',
    });
  });
  app.get('/support/tickets', async (req) => ({ items: listMine(db, requireUser(req).id) }));
  app.get('/support/tickets/:id', async (req) => {
    const u = requireUser(req);
    const { id: tid } = z.object({ id: z.string().max(64) }).parse(req.params);
    const t = getTicket(db, tid, { id: u.id, staff: false });
    return t;
  });
  app.post('/support/tickets/:id/messages', async (req) => {
    const u = requireUser(req);
    const { id: tid } = z.object({ id: z.string().max(64) }).parse(req.params);
    readerReply(db, tid, u.id, supportReplyInput.parse(req.body).body);
    return { ok: true };
  });
  app.post('/support/tickets/:id/close', async (req) => {
    const u = requireUser(req);
    const { id: tid } = z.object({ id: z.string().max(64) }).parse(req.params);
    readerClose(db, tid, u.id, supportCloseInput.parse(req.body ?? {}).rating ?? null);
    return { ok: true };
  });
}
