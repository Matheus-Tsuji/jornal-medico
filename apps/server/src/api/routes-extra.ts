// Backend das telas novas do Figma FINAL (2026-11-30): cadastro estendido, comentários, congressos,
// imagem do artigo e anexos do suporte. Autorização sempre aqui no servidor.
import { requirePro } from '../modules/plan.ts';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  adminCommentInput, articleImageInput, PUBLIC_HEALTH_TOPIC, threadInput, threadReplyInput, type CommunityThread, communityTabs, designLabels, ARTICLE_IMAGE_MAX_BYTES, commentInput, commentVoteInput, congressInput, signupProfileSchema, supportAttachmentInput,
  type CommentDto, type CommunityFeed, type CommunityPost, type CongressDto, type CongressPhase, type SignupProfile,
} from '@jm/contracts';
import { AppError, id, localDate, nowIso } from '../lib/util.ts';
import { takeSlot } from '../lib/rate-limits.ts';
import { audit } from '../modules/audit.ts';
import { cards, visibleAnalysisIdsForArticles } from '../modules/content.ts';
import { addAttachment, readAttachment, sniffMime } from '../modules/support.ts';
import { requireRole, requireUser, type Ctx } from './app.ts';

const idParam = z.object({ id: z.string().min(1).max(64) });
const slugParam = z.object({ slug: z.string().min(1).max(200) });
const UPLOAD_LIMIT = 3 * 1024 * 1024; // base64 de até 2 MB + JSON
const MAX_COMMENTS_PER_DAY = 20;

const signupOf = (raw: string | null): SignupProfile => {
  if (!raw) return {};
  try {
    const p = signupProfileSchema.safeParse(JSON.parse(raw));
    return p.success ? p.data : {};
  } catch {
    return {};
  }
};

export async function extraRoutes(app: FastifyInstance, { db, cfg }: Ctx) {
  const staffOf = (req: FastifyRequest) => !!req.user && req.user.role !== 'reader';
  const editor = (req: FastifyRequest) => requireRole(req, 'editor', 'admin');
  const visibleArticle = (slug: string) => {
    const a = db.get<{ id: string }>('SELECT id FROM articles WHERE slug = ?', slug);
    if (!a || !visibleAnalysisIdsForArticles(db, [a.id]).size) throw new AppError(404, 'not_found', 'Artigo não encontrado.');
    return a.id;
  };

  // ---------- Cadastro estendido (dados pessoais, formação, interesses científicos) ----------
  app.get('/me/cadastro', async (req) => {
    const u = requireUser(req);
    return signupOf(db.get<{ signup_profile: string | null }>('SELECT signup_profile FROM users WHERE id = ?', u.id)?.signup_profile ?? null);
  });
  // Mescla por bloco (pessoais, secoes, interesses): cada tela do cadastro manda só o que mudou.
  app.put('/me/cadastro', async (req) => {
    const u = requireUser(req);
    if (u.isGuest) throw new AppError(403, 'guest_needs_email', 'Crie sua conta para guardar o cadastro.');
    const patch = signupProfileSchema.parse(req.body);
    const cur = signupOf(db.get<{ signup_profile: string | null }>('SELECT signup_profile FROM users WHERE id = ?', u.id)?.signup_profile ?? null);
    const next = signupProfileSchema.parse({ ...cur, ...patch, ...(patch.secoes ? { secoes: { ...cur.secoes, ...patch.secoes } } : {}) });
    const json = JSON.stringify(next);
    if (json.length > 32_000) throw new AppError(413, 'too_large', 'Cadastro grande demais.');
    db.run('UPDATE users SET signup_profile = ? WHERE id = ?', json, u.id);
    return next;
  });

  // ---------- Comentários (respostas em um nível; útil / não útil) ----------
  // Tópico de conversa: área/especialidade ativa ou "Saúde pública e regulação".
  const topicOf = (slug: string) => {
    if (slug === PUBLIC_HEALTH_TOPIC.slug) return { slug, label: PUBLIC_HEALTH_TOPIC.label };
    const t = db.get<{ label: string }>('SELECT label FROM topics WHERE slug = ? AND enabled = 1', slug);
    return { slug, label: t?.label ?? slug };
  };
  const validTopic = (slug: string) => slug === PUBLIC_HEALTH_TOPIC.slug || !!db.get('SELECT 1 FROM topics WHERE slug = ? AND enabled = 1', slug);

  type CRow = { id: string; parent_id: string | null; body: string; user_id: string | null; display_name: string | null; profile_public: number | null; avatar_updated_at: string | null; created_at: string; likes: number; dislikes: number; my_vote: number | null };
  const commentDto = (r: CRow, viewer?: string): CommentDto => {
    const pub = r.profile_public === 1;
    return {
      id: r.id, parentId: r.parent_id, body: r.body, authorName: r.display_name ?? 'Leitor do Indi', authorProfileId: r.user_id,
      avatarUrl: pub && r.avatar_updated_at ? `/api/v1/users/${r.user_id}/avatar?v=${encodeURIComponent(r.avatar_updated_at)}` : null,
      createdAt: r.created_at, mine: !!viewer && r.user_id === viewer, likes: r.likes, dislikes: r.dislikes, myVote: (r.my_vote ?? 0) as CommentDto['myVote'],
    };
  };
  const COMMENT_SELECT = `SELECT c.id, c.parent_id, c.body, c.user_id, c.created_at, u.display_name, u.profile_public, u.avatar_updated_at,
      (SELECT COUNT(*) FROM comment_votes v WHERE v.comment_id = c.id AND v.value = 1) AS likes,
      (SELECT COUNT(*) FROM comment_votes v WHERE v.comment_id = c.id AND v.value = -1) AS dislikes,
      (SELECT value FROM comment_votes v WHERE v.comment_id = c.id AND v.user_id = ?) AS my_vote
    FROM article_comments c LEFT JOIN users u ON u.id = c.user_id`;

  app.get('/articles/:slug/comments', async (req) => {
    const { slug } = slugParam.parse(req.params);
    const aid = visibleArticle(slug);
    const rows = db.all<CRow>(`${COMMENT_SELECT} WHERE c.article_id = ? AND c.status = 'visible' ORDER BY c.created_at DESC LIMIT 300`, req.user?.id ?? '', aid);
    return { items: rows.map((r) => commentDto(r, req.user?.id)) };
  });
  app.post('/articles/:slug/comments', async (req) => {
    const u = requireUser(req);
    if (u.isGuest) throw new AppError(403, 'guest_needs_email', 'Para comentar, entre com sua conta.');
    const { slug } = slugParam.parse(req.params);
    const { body, parentId } = commentInput.parse(req.body);
    const aid = visibleArticle(slug);
    if (parentId) {
      const parent = db.get<{ parent_id: string | null }>("SELECT parent_id FROM article_comments WHERE id = ? AND article_id = ? AND status = 'visible'", parentId, aid);
      if (!parent) throw new AppError(404, 'not_found', 'Comentário respondido não encontrado.');
      if (parent.parent_id) throw new AppError(400, 'nested', 'Responda ao comentário principal.');
    }
    if (!takeSlot(db, `comment:${u.id}`, cfg.NODE_ENV === 'test' ? 1000 : MAX_COMMENTS_PER_DAY, 86_400_000)) throw new AppError(429, 'rate_limited', 'Limite diário de comentários atingido. Tente amanhã.');
    const cid = id();
    const now = nowIso();
    db.run('INSERT INTO article_comments (id, article_id, user_id, body, parent_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?)', cid, aid, u.id, body, parentId ?? null, now, now);
    audit(db, u.id, 'comment.created', 'article', aid);
    return commentDto(db.get<CRow>(`${COMMENT_SELECT} WHERE c.id = ?`, u.id, cid)!, u.id);
  });
  // ---------- Comunidade (Figma 18): comentários principais de artigos publicados, com o artigo de contexto ----------
  app.get('/community/feed', async (req) => {
    const { tab, topic, view } = z.object({ tab: z.enum(communityTabs).default('para-voce'), topic: z.string().max(80).optional(), view: z.enum(['acompanhando', 'minhas', 'sigo']).optional() }).parse(req.query);
    const viewer = req.user && !req.user.isGuest ? req.user.id : null;
    type PRow = { id: string; body: string; created_at: string; user_id: string | null; article_id: string; slug: string; display_name: string | null; profile_public: number | null; profile_details: string | null; avatar_updated_at: string | null; replies: number };
    const rows = db.all<PRow>(`SELECT c.id, c.body, c.created_at, c.user_id, c.article_id, a.slug, u.display_name, u.profile_public, u.profile_details, u.avatar_updated_at,
        (SELECT COUNT(*) FROM article_comments r WHERE r.parent_id = c.id AND r.status = 'visible') AS replies
      FROM article_comments c JOIN articles a ON a.id = c.article_id LEFT JOIN users u ON u.id = c.user_id
      WHERE c.parent_id IS NULL AND c.status = 'visible' ORDER BY c.created_at DESC LIMIT 200`);
    const vis = visibleAnalysisIdsForArticles(db, [...new Set(rows.map((r) => r.article_id))]);
    const bySlug = new Map(cards(db, [...vis.values()], viewer).map((c) => [c.slug, c]));
    const prefs = new Set(viewer ? db.all<{ slug: string }>('SELECT t.slug FROM user_preferences p JOIN topics t ON t.id = p.topic_id WHERE p.user_id = ?', viewer).map((x) => x.slug) : []);
    const headlineOf = (raw: string | null) => { try { const h = raw ? (JSON.parse(raw) as { headline?: unknown }).headline : null; return typeof h === 'string' && h ? h : null; } catch { return null; } };
    const authorOf = (r: { user_id: string | null; display_name: string | null; profile_public: number | null; profile_details: string | null; avatar_updated_at: string | null }) => {
      const pub = r.profile_public === 1;
      return { id: r.user_id, name: r.display_name ?? 'Leitor do Indi', headline: pub ? headlineOf(r.profile_details) : null, avatarUrl: pub && r.avatar_updated_at ? `/api/v1/users/${r.user_id}/avatar?v=${encodeURIComponent(r.avatar_updated_at)}` : null };
    };
    type Entry = { post: CommunityPost; slugs: string[]; topic: { slug: string; label: string } | null; href: string };
    let posts: Entry[] = rows.filter((r) => bySlug.has(r.slug)).map((r) => {
      const c = bySlug.get(r.slug)!;
      return {
        post: {
          id: r.id, kind: 'comment', title: null, topic: c.topics[0]?.label ?? null, body: r.body, createdAt: r.created_at, replies: r.replies, author: authorOf(r), ref: null,
          article: { slug: c.slug, headline: c.headline, topic: c.topics[0]?.label ?? null, design: designLabels[c.studyDesign] },
        },
        slugs: c.topics.map((t) => t.slug), topic: c.topics[0] ? { slug: c.topics[0].slug, label: c.topics[0].label } : null, href: `/artigos/${c.slug}#comentarios`,
      };
    });
    // Conversas abertas pelo leitor (com ou sem publicação de referência).
    type TRow = { id: string; title: string; topic: string; body: string; created_at: string; user_id: string | null; ref_text: string | null; article_id: string | null; display_name: string | null; profile_public: number | null; profile_details: string | null; avatar_updated_at: string | null; replies: number };
    const trows = db.all<TRow>(`SELECT t.id, t.title, t.topic, t.body, t.created_at, t.user_id, t.ref_text, t.article_id, u.display_name, u.profile_public, u.profile_details, u.avatar_updated_at,
        (SELECT COUNT(*) FROM community_replies r WHERE r.thread_id = t.id AND r.status = 'visible') AS replies
      FROM community_threads t LEFT JOIN users u ON u.id = t.user_id WHERE t.status = 'visible' ORDER BY t.created_at DESC LIMIT 200`);
    const tvis = visibleAnalysisIdsForArticles(db, [...new Set(trows.flatMap((r) => (r.article_id ? [r.article_id] : [])))]);
    const tcards = new Map(cards(db, [...tvis.values()], viewer).map((c) => [c.id, c]));
    for (const r of trows) {
      const c = r.article_id ? tcards.get(r.article_id) : undefined;
      const t = topicOf(r.topic);
      posts.push({
        post: {
          id: r.id, kind: 'thread', title: r.title, topic: t.label, body: r.body, createdAt: r.created_at, replies: r.replies, author: authorOf(r), ref: r.ref_text,
          article: c ? { slug: c.slug, headline: c.headline, topic: c.topics[0]?.label ?? null, design: designLabels[c.studyDesign] } : null,
        },
        slugs: [r.topic], topic: t, href: `/comunidade/conversas/${r.id}`,
      });
    }
    posts.sort((x, y) => y.post.createdAt.localeCompare(x.post.createdAt));
    if (view) { // Seu espaço: conversas em que comentou ou respondeu, as que abriu, ou de quem segue. Sem login, nenhuma.
      const q = (sql: string) => (viewer ? db.all<{ id: string }>(sql, viewer).map((x) => x.id) : []);
      const ids = new Set(view === 'acompanhando'
        ? [...q("SELECT DISTINCT COALESCE(parent_id, id) AS id FROM article_comments WHERE user_id = ? AND status = 'visible'"), ...q("SELECT id FROM community_threads WHERE user_id = ?1 AND status = 'visible' UNION SELECT thread_id FROM community_replies WHERE user_id = ?1 AND status = 'visible'")]
        : view === 'minhas' ? [...q("SELECT id FROM article_comments WHERE user_id = ? AND parent_id IS NULL AND status = 'visible'"), ...q("SELECT id FROM community_threads WHERE user_id = ? AND status = 'visible'")]
          : [...q("SELECT c.id FROM article_comments c JOIN user_follows f ON f.followed_id = c.user_id WHERE f.follower_id = ? AND c.parent_id IS NULL AND c.status = 'visible'"), ...q("SELECT t.id FROM community_threads t JOIN user_follows f ON f.followed_id = t.user_id WHERE f.follower_id = ? AND t.status = 'visible'")]);
      posts = posts.filter((p) => ids.has(p.post.id));
    }
    if (tab === 'sem-resposta') posts = posts.filter((p) => p.post.replies === 0);
    if (topic) { // tópico e seus subtópicos (uma área inclui as especialidades dela)
      const within = new Set([topic, ...db.all<{ slug: string }>('SELECT slug FROM topics WHERE parent_id = (SELECT id FROM topics WHERE slug = ?)', topic).map((x) => x.slug)]);
      posts = posts.filter((p) => p.slugs.some((s) => within.has(s)));
    }
    if (tab === 'para-voce' && prefs.size) posts = [...posts].sort((a, b) => Number(b.slugs.some((t) => prefs.has(t))) - Number(a.slugs.some((t) => prefs.has(t))));
    const topics = new Map<string, { slug: string; label: string; replies: number; href: string }>();
    for (const p of posts) {
      if (!p.topic) continue;
      const cur = topics.get(p.topic.slug) ?? { ...p.topic, replies: 0, href: p.href };
      cur.replies += p.post.replies + 1;
      topics.set(p.topic.slug, cur);
    }
    const participation = viewer ? {
      following: db.get<{ n: number }>("SELECT COUNT(DISTINCT article_id) AS n FROM article_comments WHERE user_id = ? AND status = 'visible'", viewer)!.n
        + db.get<{ n: number }>("SELECT COUNT(*) AS n FROM (SELECT id FROM community_threads WHERE user_id = ?1 AND status = 'visible' UNION SELECT thread_id FROM community_replies WHERE user_id = ?1 AND status = 'visible')", viewer)!.n,
      replies: db.get<{ n: number }>("SELECT COUNT(*) AS n FROM article_comments WHERE user_id = ? AND parent_id IS NOT NULL AND status = 'visible'", viewer)!.n
        + db.get<{ n: number }>("SELECT COUNT(*) AS n FROM community_replies WHERE user_id = ? AND status = 'visible'", viewer)!.n,
    } : null;
    return { items: posts.slice(0, 30).map((p) => p.post), inDiscussion: [...topics.values()].sort((a, b) => b.replies - a.replies).slice(0, 3), participation } satisfies CommunityFeed;
  });

  // ---------- Conversas abertas pelo leitor (Figma "Iniciar conversa") ----------
  type ARow = { user_id: string | null; display_name: string | null; profile_public: number | null; avatar_updated_at: string | null };
  const authorDto = (r: ARow) => {
    const pub = r.profile_public === 1;
    return { id: r.user_id, name: r.display_name ?? 'Leitor do Indi', headline: null, avatarUrl: pub && r.avatar_updated_at ? `/api/v1/users/${r.user_id}/avatar?v=${encodeURIComponent(r.avatar_updated_at)}` : null };
  };
  const commentLimit = (uid: string) => {
    if (!takeSlot(db, `comment:${uid}`, cfg.NODE_ENV === 'test' ? 1000 : MAX_COMMENTS_PER_DAY, 86_400_000)) throw new AppError(429, 'rate_limited', 'Limite diário de mensagens atingido. Tente amanhã.');
  };
  app.post('/community/threads', async (req) => {
    const u = requireUser(req);
    if (u.isGuest) throw new AppError(403, 'guest_needs_email', 'Para conversar, entre com sua conta.');
    const b = threadInput.parse(req.body);
    if (!validTopic(b.topic)) throw new AppError(400, 'bad_topic', 'Escolha um tópico da lista.');
    const aid = b.articleSlug ? visibleArticle(b.articleSlug) : null;
    commentLimit(u.id);
    const tid = id();
    const now = nowIso();
    db.run('INSERT INTO community_threads (id, user_id, title, topic, body, article_id, ref_text, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)', tid, u.id, b.title, b.topic, b.body, aid, aid ? null : (b.ref ?? null), now, now);
    audit(db, u.id, 'thread.created', 'community_thread', tid);
    return { id: tid };
  });
  app.get('/community/threads/:id', async (req) => {
    const { id: tid } = idParam.parse(req.params);
    const viewer = req.user?.id;
    const t = db.get<ARow & { id: string; title: string; topic: string; body: string; created_at: string; article_id: string | null; ref_text: string | null }>(
      "SELECT t.*, u.display_name, u.profile_public, u.avatar_updated_at FROM community_threads t LEFT JOIN users u ON u.id = t.user_id WHERE t.id = ? AND t.status = 'visible'", tid);
    if (!t) throw new AppError(404, 'not_found', 'Conversa não encontrada.');
    const vis = t.article_id ? visibleAnalysisIdsForArticles(db, [t.article_id]) : new Map();
    const card = vis.size ? cards(db, [...vis.values()], viewer ?? null)[0] : undefined;
    const replies = db.all<ARow & { id: string; body: string; created_at: string }>(
      "SELECT r.id, r.body, r.created_at, r.user_id, u.display_name, u.profile_public, u.avatar_updated_at FROM community_replies r LEFT JOIN users u ON u.id = r.user_id WHERE r.thread_id = ? AND r.status = 'visible' ORDER BY r.created_at LIMIT 500", tid);
    return {
      id: t.id, title: t.title, body: t.body, createdAt: t.created_at, mine: !!viewer && t.user_id === viewer, topic: topicOf(t.topic), author: authorDto(t),
      article: card ? { slug: card.slug, headline: card.headline } : null, ref: t.ref_text,
      replies: replies.map((r) => ({ id: r.id, body: r.body, createdAt: r.created_at, mine: !!viewer && r.user_id === viewer, author: authorDto(r) })),
    } satisfies CommunityThread;
  });
  app.post('/community/threads/:id/replies', async (req) => {
    const u = requireUser(req);
    if (u.isGuest) throw new AppError(403, 'guest_needs_email', 'Para responder, entre com sua conta.');
    const { id: tid } = idParam.parse(req.params);
    const { body } = threadReplyInput.parse(req.body);
    if (!db.get("SELECT 1 FROM community_threads WHERE id = ? AND status = 'visible'", tid)) throw new AppError(404, 'not_found', 'Conversa não encontrada.');
    commentLimit(u.id);
    const rid = id();
    const now = nowIso();
    db.run('INSERT INTO community_replies (id, thread_id, user_id, body, created_at, updated_at) VALUES (?,?,?,?,?,?)', rid, tid, u.id, body, now, now);
    return { id: rid };
  });
  // O autor apaga a própria conversa (as respostas saem junto) ou a própria resposta.
  app.delete('/community/threads/:id', async (req) => {
    const u = requireUser(req);
    const { id: tid } = idParam.parse(req.params);
    if (!db.run('DELETE FROM community_threads WHERE id = ? AND user_id = ?', tid, u.id).changes) throw new AppError(404, 'not_found', 'Conversa não encontrada.');
    return { ok: true };
  });
  app.delete('/community/replies/:id', async (req) => {
    const u = requireUser(req);
    const { id: rid } = idParam.parse(req.params);
    if (!db.run('DELETE FROM community_replies WHERE id = ? AND user_id = ?', rid, u.id).changes) throw new AppError(404, 'not_found', 'Resposta não encontrada.');
    return { ok: true };
  });

  // Útil (+1), não útil (-1) ou tirar o voto (0). Um voto por leitor; não vale no próprio comentário.
  app.put('/comments/:id/vote', async (req) => {
    const u = requireUser(req);
    if (u.isGuest) throw new AppError(403, 'guest_needs_email', 'Para avaliar comentários, entre com sua conta.');
    const { id: cid } = idParam.parse(req.params);
    const { value } = commentVoteInput.parse(req.body);
    const c = db.get<{ user_id: string | null }>("SELECT user_id FROM article_comments WHERE id = ? AND status = 'visible'", cid);
    if (!c) throw new AppError(404, 'not_found', 'Comentário não encontrado.');
    if (c.user_id === u.id) throw new AppError(400, 'own_comment', 'Você não pode avaliar o próprio comentário.');
    if (value === 0) db.run('DELETE FROM comment_votes WHERE comment_id = ? AND user_id = ?', cid, u.id);
    else db.run('INSERT INTO comment_votes (comment_id, user_id, value, created_at) VALUES (?,?,?,?) ON CONFLICT(comment_id, user_id) DO UPDATE SET value = excluded.value', cid, u.id, value, nowIso());
    return commentDto(db.get<CRow>(`${COMMENT_SELECT} WHERE c.id = ?`, u.id, cid)!, u.id);
  });
  // O autor apaga o próprio comentário (as respostas saem junto); a equipe usa a moderação (ocultar), que fica registrada.
  app.delete('/comments/:id', async (req) => {
    const u = requireUser(req);
    const { id: cid } = idParam.parse(req.params);
    const c = db.get<{ user_id: string | null }>('SELECT user_id FROM article_comments WHERE id = ?', cid);
    if (!c || c.user_id !== u.id) throw new AppError(404, 'not_found', 'Comentário não encontrado.');
    db.run('DELETE FROM article_comments WHERE id = ?', cid);
    return { ok: true };
  });
  // Denúncia: qualquer leitor com conta denuncia conteúdo visível de outra pessoa; vai para a fila de Comentários.
  app.post('/community/report', async (req) => {
    const u = requireUser(req);
    if (u.isGuest) throw new AppError(403, 'guest', 'Entre com seu e-mail para denunciar.');
    const b = z.strictObject({ id: z.string().min(1).max(64), reason: z.enum(['paciente', 'publicidade', 'ofensa', 'desinformacao', 'outro']) }).parse(req.body);
    const owner = ['article_comments', 'community_threads', 'community_replies'].map((t) => db.get<{ user_id: string }>(`SELECT user_id FROM ${t} WHERE id = ? AND status = 'visible'`, b.id)).find(Boolean);
    if (!owner) throw new AppError(404, 'not_found', 'Conteúdo não encontrado.');
    if (owner.user_id === u.id) throw new AppError(400, 'own_content', 'Não dá para denunciar o próprio conteúdo.');
    if (!takeSlot(db, `report:${u.id}`, 20, 86_400_000)) throw new AppError(429, 'rate_limited', 'Limite diário de denúncias atingido.');
    db.run('INSERT INTO content_reports (content_id, user_id, reason, created_at) VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET reason = excluded.reason, resolved_at = NULL', b.id, u.id, b.reason, nowIso());
    return { ok: true };
  });
  app.get('/admin/comments', async (req) => {
    editor(req);
    const { status } = z.object({ status: z.enum(['visible', 'hidden', 'reported']).optional() }).parse(req.query);
    const REP = `(SELECT COUNT(*) FROM content_reports cr WHERE cr.content_id = x.id AND cr.resolved_at IS NULL)`;
    const REASONS = `(SELECT GROUP_CONCAT(DISTINCT cr.reason) FROM content_reports cr WHERE cr.content_id = x.id AND cr.resolved_at IS NULL)`;
    return {
      // Comentários de artigo, conversas abertas pelo leitor e respostas delas, numa fila só.
      items: db.all(
        `SELECT * FROM (SELECT x.*, ${REP} AS reports, ${REASONS} AS report_reasons FROM (
           SELECT c.id, c.body, c.status, c.hidden_reason, c.created_at, a.slug AS article_slug, a.original_title AS article_title, u.display_name AS author, 'comment' AS kind
             FROM article_comments c JOIN articles a ON a.id = c.article_id LEFT JOIN users u ON u.id = c.user_id
           UNION ALL SELECT t.id, t.body, t.status, t.hidden_reason, t.created_at, NULL, 'Conversa: ' || t.title, u.display_name, 'thread'
             FROM community_threads t LEFT JOIN users u ON u.id = t.user_id
           UNION ALL SELECT r.id, r.body, r.status, r.hidden_reason, r.created_at, NULL, 'Resposta em: ' || t.title, u.display_name, 'reply'
             FROM community_replies r JOIN community_threads t ON t.id = r.thread_id LEFT JOIN users u ON u.id = r.user_id
         ) x) y ${status === 'reported' ? 'WHERE reports > 0' : status ? 'WHERE status = ?' : ''} ORDER BY reports > 0 DESC, created_at DESC LIMIT 200`, ...(status && status !== 'reported' ? [status] : []),
      ),
      counts: { ...Object.fromEntries(db.all<{ status: string; n: number }>(`SELECT status, COUNT(*) AS n FROM (SELECT status FROM article_comments UNION ALL SELECT status FROM community_threads UNION ALL SELECT status FROM community_replies) GROUP BY status`).map((r) => [r.status, r.n])),
        reported: db.get<{ n: number }>('SELECT COUNT(DISTINCT content_id) AS n FROM content_reports WHERE resolved_at IS NULL')!.n },
    };
  });
  app.patch('/admin/comments/:id', async (req) => {
    const u = editor(req);
    const { id: cid } = idParam.parse(req.params);
    const b = adminCommentInput.parse(req.body);
    const args = [b.status, b.status === 'hidden' ? (b.reason ?? null) : null, nowIso(), cid] as const;
    const r = ['article_comments', 'community_threads', 'community_replies'].reduce((n, tb) => n || db.run(`UPDATE ${tb} SET status = ?, hidden_reason = ?, updated_at = ? WHERE id = ?`, ...args).changes, 0);
    if (!r) throw new AppError(404, 'not_found', 'Comentário não encontrado.');
    db.run('UPDATE content_reports SET resolved_at = ? WHERE content_id = ? AND resolved_at IS NULL', nowIso(), cid);
    audit(db, u.id, `comment.${b.status}`, 'comment', cid, { reason: b.reason ?? null });
    return { ok: true };
  });

  // ---------- Congressos ----------
  const congressDto = (r: Record<string, unknown>, today: string): CongressDto => {
    const startsOn = r.starts_on as string;
    const endsOn = r.ends_on as string;
    const phase: CongressPhase = endsOn < today ? 'encerrado' : startsOn <= today ? 'acontecendo' : 'em_breve';
    return {
      id: r.id as string, name: r.name as string, area: r.area as string, startsOn, endsOn, location: (r.location as string) ?? null,
      siteUrl: r.site_url as string, source: (r.source as string) ?? null, status: r.status as CongressDto['status'],
      statusDocument: (r.status_document as string) ?? null, phase,
      registrationUntil: (r.registration_until as string) ?? null, price: (r.price as string) ?? null, featured: !!r.featured,
    };
  };
  app.get('/congresses', async (req) => {
    requirePro(db, cfg, req.user, 'Os congressos fazem parte do plano Pro.');
    const { past } = z.object({ past: z.enum(['0', '1']).optional() }).parse(req.query);
    const today = localDate(cfg.APP_TIMEZONE);
    const rows = past === '1'
      ? db.all('SELECT * FROM congresses ORDER BY starts_on DESC LIMIT 300')
      : db.all('SELECT * FROM congresses WHERE ends_on >= ? ORDER BY starts_on LIMIT 300', today);
    const last = db.get<{ updated_at: string | null }>('SELECT MAX(updated_at) AS updated_at FROM congresses');
    return { items: rows.map((r) => congressDto(r, today)), checkedAt: last?.updated_at ?? null };
  });
  app.post('/admin/congresses', async (req) => {
    const u = editor(req);
    const b = congressInput.parse(req.body);
    const cid = id();
    const now = nowIso();
    db.run('INSERT INTO congresses (id, name, area, starts_on, ends_on, location, site_url, source, status, status_document, registration_until, price, featured, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      cid, b.name, b.area, b.startsOn, b.endsOn, b.location, b.siteUrl, b.source, b.status, b.statusDocument ?? null, b.registrationUntil ?? null, b.price ?? null, b.featured ? 1 : 0, now, now);
    audit(db, u.id, 'congress.created', 'congress', cid);
    return congressDto(db.get('SELECT * FROM congresses WHERE id = ?', cid)!, localDate(cfg.APP_TIMEZONE));
  });
  app.put('/admin/congresses/:id', async (req) => {
    const u = editor(req);
    const { id: cid } = idParam.parse(req.params);
    const b = congressInput.parse(req.body);
    const r = db.run('UPDATE congresses SET name = ?, area = ?, starts_on = ?, ends_on = ?, location = ?, site_url = ?, source = ?, status = ?, status_document = ?, registration_until = ?, price = ?, featured = COALESCE(?, featured), updated_at = ? WHERE id = ?',
      b.name, b.area, b.startsOn, b.endsOn, b.location, b.siteUrl, b.source, b.status, b.statusDocument ?? null, b.registrationUntil ?? null, b.price ?? null, b.featured === undefined ? null : b.featured ? 1 : 0, nowIso(), cid);
    if (!r.changes) throw new AppError(404, 'not_found', 'Congresso não encontrado.');
    audit(db, u.id, 'congress.updated', 'congress', cid, { status: b.status });
    return congressDto(db.get('SELECT * FROM congresses WHERE id = ?', cid)!, localDate(cfg.APP_TIMEZONE));
  });
  app.patch('/admin/congresses/:id/featured', async (req) => {
    const u = editor(req);
    const { id: cid } = idParam.parse(req.params);
    const { featured } = z.strictObject({ featured: z.boolean() }).parse(req.body);
    if (!db.run('UPDATE congresses SET featured = ?, updated_at = ? WHERE id = ?', featured ? 1 : 0, nowIso(), cid).changes) throw new AppError(404, 'not_found', 'Congresso não encontrado.');
    audit(db, u.id, 'congress.featured', 'congress', cid, { featured });
    return { ok: true };
  });
  app.delete('/admin/congresses/:id', async (req) => {
    const u = editor(req);
    const { id: cid } = idParam.parse(req.params);
    if (!db.run('DELETE FROM congresses WHERE id = ?', cid).changes) throw new AppError(404, 'not_found', 'Congresso não encontrado.');
    audit(db, u.id, 'congress.deleted', 'congress', cid);
    return { ok: true };
  });

  // ---------- Artigo sem análise liberada (Figma canvas 14 · "Análise indisponível") ----------
  // Só dados bibliográficos públicos (título, revista, data, DOI, link); nada da análise. Demonstração fica de fora.
  app.get('/articles/:slug/basic', async (req) => {
    const { slug } = slugParam.parse(req.params);
    const r = db.get<Record<string, string | null>>(
      `SELECT ar.slug, ar.original_title, ar.title_pt, ar.pub_date, ar.doi, ar.canonical_url, j.title AS journal, s.name AS source_name
         FROM articles ar LEFT JOIN journals j ON j.id = ar.journal_id JOIN sources s ON s.id = ar.source_id WHERE ar.slug = ? AND ar.is_demo = 0`, slug);
    if (!r) throw new AppError(404, 'not_found', 'Artigo não encontrado.');
    const url = r.canonical_url && /^https:\/\//.test(r.canonical_url) ? r.canonical_url : r.doi ? `https://doi.org/${r.doi}` : null;
    return { slug: r.slug, title: r.title_pt ?? r.original_title, originalTitle: r.original_title, journal: r.journal, sourceName: r.source_name, pubDate: r.pub_date, doi: r.doi, url };
  });

  // ---------- Imagem do artigo ----------
  app.get('/articles/:slug/image', async (req, reply) => {
    const { slug } = slugParam.parse(req.params);
    const aid = visibleArticle(slug);
    const r = db.get<{ image_mime: string | null; image_data_base64: string | null }>('SELECT image_mime, image_data_base64 FROM articles WHERE id = ?', aid);
    if (!r?.image_mime || !r.image_data_base64) throw new AppError(404, 'not_found', 'Este artigo não tem imagem.');
    reply.header('content-type', r.image_mime).header('cache-control', 'public, max-age=86400').header('x-content-type-options', 'nosniff');
    return reply.send(Buffer.from(r.image_data_base64, 'base64'));
  });
  app.put('/admin/articles/:slug/image', { bodyLimit: UPLOAD_LIMIT }, async (req) => {
    const u = editor(req);
    const { slug } = slugParam.parse(req.params);
    const b = articleImageInput.parse(req.body);
    const a = db.get<{ id: string }>('SELECT id FROM articles WHERE slug = ?', slug);
    if (!a) throw new AppError(404, 'not_found', 'Artigo não encontrado.');
    const buf = Buffer.from(b.dataBase64, 'base64');
    if (buf.length === 0 || buf.length > ARTICLE_IMAGE_MAX_BYTES) throw new AppError(413, 'too_large', 'A imagem pode ter no máximo 1,5 MB.');
    if (sniffMime(buf) !== b.mime) throw new AppError(400, 'bad_file', 'O arquivo não corresponde ao tipo informado (PNG, JPEG ou WebP).');
    db.run('UPDATE articles SET image_url = ?, image_mime = ?, image_data_base64 = ?, image_alt = ?, image_credit = ?, image_source_url = ?, image_license = ?, updated_at = ? WHERE id = ?',
      `/api/v1/articles/${slug}/image`, b.mime, buf.toString('base64'), b.alt, b.credit, b.sourceUrl, b.license, nowIso(), a.id);
    audit(db, u.id, 'article.image_set', 'article', a.id, { credit: b.credit });
    return { ok: true };
  });
  app.delete('/admin/articles/:slug/image', async (req) => {
    const u = editor(req);
    const { slug } = slugParam.parse(req.params);
    const r = db.run('UPDATE articles SET image_url = NULL, image_mime = NULL, image_data_base64 = NULL, image_alt = NULL, image_credit = NULL, image_source_url = NULL, image_license = NULL, updated_at = ? WHERE slug = ?', nowIso(), slug);
    if (!r.changes) throw new AppError(404, 'not_found', 'Artigo não encontrado.');
    audit(db, u.id, 'article.image_removed', 'article', slug);
    return { ok: true };
  });

  // ---------- Anexos do suporte ----------
  const uploadAttachment = async (req: FastifyRequest) => {
    const u = requireUser(req);
    const { id: tid } = idParam.parse(req.params);
    if (!takeSlot(db, `attach:${u.id}`, cfg.NODE_ENV === 'test' ? 1000 : 20, 3_600_000)) throw new AppError(429, 'rate_limit', 'Muitos anexos em pouco tempo. Tente mais tarde.');
    return addAttachment(db, tid, { id: u.id, staff: staffOf(req) }, supportAttachmentInput.parse(req.body));
  };
  app.post('/support/tickets/:id/attachments', { bodyLimit: UPLOAD_LIMIT }, uploadAttachment);
  app.post('/admin/support/:id/attachments', { bodyLimit: UPLOAD_LIMIT }, async (req) => { editor(req); return uploadAttachment(req); });
  app.get('/support/attachments/:id', async (req, reply) => {
    const u = requireUser(req);
    const { id: aid } = idParam.parse(req.params);
    const f = readAttachment(db, aid, { id: u.id, staff: staffOf(req) });
    // Sempre como download: nada enviado por leitor é exibido inline no site.
    reply.header('content-type', f.mime).header('content-disposition', `attachment; filename="${encodeURIComponent(f.filename)}"`)
      .header('x-content-type-options', 'nosniff').header('cache-control', 'private, no-store');
    return reply.send(f.data);
  });
}
