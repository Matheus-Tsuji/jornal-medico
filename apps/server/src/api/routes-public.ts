// Rotas públicas (sessão opcional): config, catálogo, edições, acervo, rankings, autenticação.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { explainInput, type DeepDiveDto, articleListQuery, articleTimelineQuery, forgotPasswordInput, resetPasswordInput, slugParam, passwordAuthInput, passwordRegisterInput, requestCodeInput, verifyCodeInput, type ArticleCard, type PublicConfig, type Source, type Topic } from '@jm/contracts';
import type { Params } from '../db/index.ts';
import { AppError, localDate, sha256 } from '../lib/util.ts';
import { takeSlot } from '../lib/rate-limits.ts';
import { allFlags, flag } from '../modules/audit.ts';
import { createGuest, loginWithPassword, registerWithPassword, requestCode, requestPasswordReset, resetPassword, revokeAllSessions, revokeSession, verifyCode } from '../modules/auth.ts';
import { listMonitor } from '../modules/monitor.ts';
import { entitled } from '../modules/billing.ts';
import { readAccess, requirePro } from '../modules/plan.ts';
import { visibleAnalysisIdsForArticles, articleDetail, cardMap, cards, editionDto, editionList, fillSections, oneVisiblePerArticle, previewEdition, publishedEdition, visibility } from '../modules/content.ts';
import { recommend } from '../modules/ranking.ts';
import { aiReady, explainFeedback, generateDeepDive, readDeepDive } from '../ai/deepdive.ts';
import { openAiProvider } from '../ai/provider.ts';
import { translateMissingTitles } from '../ai/titles.ts';
import { requireUser, setSessionCookie, type Ctx } from './app.ts';

export async function publicRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, cfg } = ctx;
  // Caixa postal de dev: exige ambiente de desenvolvimento/teste E a flag explícita DEV_OUTBOX.
  const devOutbox = () => (cfg.NODE_ENV === 'development' || cfg.NODE_ENV === 'test') && cfg.DEV_OUTBOX && cfg.AUTH_EMAIL_PROVIDER === 'console';
  app.get('/config', async (): Promise<PublicConfig> => {
    const flags = allFlags(db);
    return {
      brandName: cfg.BRAND_NAME,
      realContent: !!flags.real_content,
      paywall: cfg.PAYWALL_ENABLED,
      paymentProvider: cfg.PAYMENT_PROVIDER,
      devOutbox: devOutbox(),
      emailLogin: cfg.emailLogin,
      ephemeral: !!cfg.ephemeral,
      features: flags,
      editionHour: cfg.EDITION_HOUR,
      timezone: cfg.APP_TIMEZONE,
    };
  });

  app.get('/monitor', async (req) => {
    const { kind } = z.object({ kind: z.enum(['regulation', 'publication']).default('regulation') }).parse(req.query);
    requirePro(db, cfg, req.user, kind === 'regulation' ? 'Saúde pública e regulação fazem parte do plano Pro.' : 'As publicações científicas fazem parte do plano Pro.');
    return listMonitor(db, kind);
  });

  app.get('/topics', async (): Promise<Topic[]> =>
    db.all(
      `SELECT t.id, t.slug, p.slug AS parent_slug, t.level, t.label_pt, t.enabled, COALESCE(t.color, p.color, pp.color) AS color
         FROM topics t LEFT JOIN topics p ON p.id = t.parent_id LEFT JOIN topics pp ON pp.id = p.parent_id ORDER BY t.sort`,
    ).map((r) => ({ id: r.id as string, slug: r.slug as string, parentSlug: (r.parent_slug as string) ?? null, level: r.level as Topic['level'], label: r.label_pt as string, enabled: r.enabled === 1, color: (r.color as string) ?? null })),
  );

  app.get('/sources', async (): Promise<Source[]> =>
    db.all("SELECT * FROM sources WHERE kind <> 'fixture' ORDER BY enabled DESC, name").map((r) => ({
      id: r.id as string, slug: r.slug as string, name: r.name as string, kind: r.kind as string, officialUrl: r.official_url as string, status: r.status as string, enabled: r.enabled === 1,
    })),
  );

  // ---------- Autenticação ----------
  const authLimit = (windowMs: number) => ({
    preHandler: async (req: import('fastify').FastifyRequest) => {
      const key = `auth:${req.routeOptions.url}:${sha256(req.ip)}`;
      if (!takeSlot(db, key, cfg.NODE_ENV === 'test' ? 1000 : 10, windowMs)) {
        throw new AppError(429, 'rate_limit', 'Muitas tentativas. Tente mais tarde.');
      }
    },
  });
  const authMinute = authLimit(60_000);
  app.post('/auth/request-code', authMinute, async (req) => {
    // Produção sem provedor de e-mail: não gera código (ele não teria como chegar e não pode aparecer na tela).
    if (!cfg.emailLogin) throw new AppError(503, 'email_unavailable', 'O acesso por e-mail ainda não está disponível. Use "Continuar sem e-mail".');
    const { email } = requestCodeInput.parse(req.body);
    await requestCode(db, cfg, email, req.ip);
    // Mesma resposta para e-mail novo ou existente.
    return { ok: true, message: 'Se o endereço for válido, você receberá um código em instantes.' };
  });
  app.post('/auth/verify-code', authMinute, async (req, reply) => {
    const { email, code } = verifyCodeInput.parse(req.body);
    const { token } = verifyCode(db, cfg, email, code, req.user?.isGuest ? req.user.id : undefined);
    if (req.user) revokeSession(db, req.user.sessionId); // rotação de sessão ao autenticar
    setSessionCookie(reply, cfg, token);
    const u = db.get<{ onboarded_at: string | null }>('SELECT onboarded_at FROM users WHERE email = ?', email)!;
    return { ok: true, onboarded: !!u.onboarded_at };
  });
  // E-mail e senha: cadastro e entrada (funciona sem provedor de e-mail).
  const passwordAuth = (register: boolean) => async (req: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) => {
    const { email, password, displayName } = register ? passwordRegisterInput.parse(req.body) : { ...passwordAuthInput.parse(req.body), displayName: undefined };
    const guestId = req.user?.isGuest ? req.user.id : undefined;
    const { token } = register
      ? await registerWithPassword(db, cfg, email.trim().toLowerCase(), password, guestId, displayName)
      : await loginWithPassword(db, cfg, email.trim().toLowerCase(), password, guestId);
    if (req.user) revokeSession(db, req.user.sessionId);
    setSessionCookie(reply, cfg, token);
    const u = db.get<{ onboarded_at: string | null }>('SELECT onboarded_at FROM users WHERE email = ?', email.trim().toLowerCase())!;
    return { ok: true, onboarded: !!u.onboarded_at };
  };
  app.post('/auth/register', authMinute, passwordAuth(true));
  app.post('/auth/login', authMinute, passwordAuth(false));
  // Entrar sem e-mail (visitante). Limite por IP para não encher o banco de contas vazias.
  app.post('/auth/password/forgot', authLimit(3_600_000), async (req) => {
    const { email } = forgotPasswordInput.parse(req.body);
    await requestPasswordReset(db, cfg, email);
    return { ok: true, message: 'Se houver conta com este e-mail, enviamos um link para criar uma nova senha.' };
  });
  app.post('/auth/password/reset', authMinute, async (req) => {
    const { token, password } = resetPasswordInput.parse(req.body);
    await resetPassword(db, token, password);
    return { ok: true };
  });
  app.post('/auth/guest', authLimit(3_600_000), async (req, reply) => {
    if (req.user) return { ok: true, onboarded: !!db.get('SELECT 1 FROM users WHERE id = ? AND onboarded_at IS NOT NULL', req.user.id) };
    const { token } = createGuest(db, cfg);
    setSessionCookie(reply, cfg, token);
    return { ok: true, onboarded: false };
  });
  app.post('/auth/logout', async (req, reply) => {
    if (req.user) revokeSession(db, req.user.sessionId);
    setSessionCookie(reply, cfg, null);
    return { ok: true };
  });
  app.post('/auth/logout-all', async (req, reply) => {
    const u = requireUser(req);
    revokeAllSessions(db, u.id);
    setSessionCookie(reply, cfg, null);
    return { ok: true };
  });

  // ---------- Edições ----------
  const forYou = async (userId: string | null) => {
    // "Para você" = só o que bate com os interesses de quem segue temas (sem completar com itens aleatórios).
    // Sem interesses (ou sem login), vira a seleção geral do sistema, rotulada como tal.
    const { ranked, profile } = await recommend(db, cfg, userId, 40);

    // Filtra pelo dado estruturado (matchedTopics), não pelo texto do motivo. Personalização desligada = seleção geral.
    const personal = profile.personalization && profile.topics.length > 0;
    const picked = (personal ? ranked.filter((r) => r.matchedTopics.length > 0) : ranked).slice(0, 12);
    const m = cardMap(db, picked.map((r) => r.id), userId, true);
    const items = picked
      .flatMap((r): ArticleCard[] => { const c = m.get(r.id); return c ? [{ ...c, reasons: r.reasons }] : []; })
      .slice(0, 10);
    return { items, cardsById: m };
  };
  app.get('/editions/latest', async (req) => {
    const userId = req.user?.id ?? null;
    const { items: recommendations, cardsById } = await forYou(userId);
    // A prévia pública é selecionada após a espera pelo recomendador.
    const e = publishedEdition(db);
    const today = localDate(cfg.APP_TIMEZONE);
    // Prévia de IA ligada e sem edição revisada de hoje: mostra a prévia (rotulada) em vez de uma edição antiga.
    if (flag(db, 'real_content') && flag(db, 'ai_preview', userId) && (!e || e.edition_date !== today)) {
      const p = previewEdition(db, userId, today);
      if (p) return { edition: { ...fillSections(db, p, userId), forYou: recommendations } };
    }
    if (!e) return { edition: null };
    return { edition: { ...fillSections(db, editionDto(db, e, userId, cardsById), userId), forYou: recommendations } };
  });
  app.get('/editions', async () => ({ items: editionList(db) }));
  app.get('/editions/:date', async (req) => {
    const { date } = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(req.params);
    const e = publishedEdition(db, date);
    if (!e) throw new AppError(404, 'edition_not_found', 'Não há edição publicada nesta data.');
    return { edition: editionDto(db, e, req.user?.id) };
  });

  // ---------- Acervo ----------
  // Filtros comuns da lista e do gráfico de período (busca de artigos).
  const articleFilters = (q: z.infer<typeof articleTimelineQuery> & { from?: string; to?: string }) => {
    const v = visibility(db);
    const one = oneVisiblePerArticle(db, v);
    const where: string[] = [v.sql, one.sql];
    const params: Params = [...v.params, ...one.params];
    if (q.topic) {
      where.push(`ar.id IN (SELECT at.article_id FROM article_topics at WHERE at.topic_id IN (
        WITH RECURSIVE sub(id) AS (SELECT id FROM topics WHERE slug = ?
          UNION SELECT t.id FROM topics t, sub WHERE t.parent_id = sub.id OR EXISTS (SELECT 1 FROM json_each(t.extra_parents) j WHERE j.value = sub.id))
        SELECT id FROM sub))`);
      params.push(q.topic);
    }
    if (q.design) { where.push("json_extract(a.payload, '$.studyDesign') = ?"); params.push(q.design); }
    if (q.source) { where.push('s.slug = ?'); params.push(q.source); }
    if (q.days) { where.push('ar.pub_date >= ?'); params.push(new Date(Date.now() - q.days * 86_400_000).toISOString().slice(0, 10)); }
    if (q.from) { where.push('ar.pub_date >= ?'); params.push(q.from); }
    if (q.to) { where.push('ar.pub_date <= ?'); params.push(q.to); }
    if (q.q) {
      const like = `%${q.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      // DOI aceita o link completo (https://doi.org/…); PMID compara só os dígitos.
      const doi = q.q.replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '').toLowerCase();
      const pmid = q.q.replace(/\D/g, '');
      const title = "(ar.original_title LIKE ? ESCAPE '\\' OR json_extract(a.payload, '$.editorialHeadline') LIKE ? ESCAPE '\\')";
      const byField = {
        title: [title, [like, like]],
        author: ["ar.authors LIKE ? ESCAPE '\\'", [like]],
        doi: ['lower(ar.doi) = ?', [doi]],
        pmid: ['ar.pmid = ?', [pmid]],
      } as const;
      if (q.field === 'all') {
        where.push(`(${title} OR ar.authors LIKE ? ESCAPE '\\' OR lower(ar.doi) = ? OR ar.pmid = ?)`);
        params.push(like, like, like, doi, pmid);
      } else {
        const [sql, ps] = byField[q.field];
        where.push(sql);
        params.push(...ps);
      }
    }
    return { where, params };
  };

  // Artigos por mês de publicação, com os mesmos filtros da busca (gráfico do filtro "Período").
  app.get('/articles/timeline', async (req) => {
    const { where, params } = articleFilters(articleTimelineQuery.parse(req.query));
    return db.all<{ month: string; n: number }>(
      `SELECT substr(ar.pub_date, 1, 7) AS month, COUNT(*) AS n FROM analyses a JOIN articles ar ON ar.id = a.article_id JOIN sources s ON s.id = ar.source_id
        WHERE ${where.join(' AND ')} AND ar.pub_date IS NOT NULL GROUP BY month ORDER BY month`,
      ...params,
    );
  });

  app.get('/articles', async (req) => {
    const q = articleListQuery.parse(req.query);
    const { where, params } = articleFilters(q);
    // Cursor estável (keyset): chave de ordenação + id.
    const key = q.sort === 'priority' ? 'a.editorial_priority' : "COALESCE(ar.pub_date, '')";
    if (q.cursor) {
      const [k, id] = Buffer.from(q.cursor, 'base64url').toString().split('|');
      where.push(`(${key}, a.id) < (?, ?)`);
      params.push(q.sort === 'priority' ? Number(k) : k ?? '', id ?? '');
    }
    const rows = db.all<{ aid: string; k: string | number }>(
      `SELECT a.id AS aid, ${key} AS k FROM analyses a JOIN articles ar ON ar.id = a.article_id JOIN sources s ON s.id = ar.source_id
        WHERE ${where.join(' AND ')} ORDER BY ${key} DESC, a.id DESC LIMIT ?`,
      ...params, q.limit + 1,
    );
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return {
      items: cards(db, page.map((r) => r.aid), req.user?.id),
      nextCursor: rows.length > q.limit && last ? Buffer.from(`${last.k}|${last.aid}`).toString('base64url') : null,
    };
  });

  app.get('/articles/:slug', async (req) => {
    const { slug } = slugParam.parse(req.params);
    const u = req.user;
    return articleDetail(db, slug, { userId: u?.id, entitled: !!u && !u.isGuest && entitled(db, cfg, u), staff: !!u && u.role !== 'reader', access: (aid) => readAccess(db, cfg, u, aid) });
  });

  // ---------- Modo aprofundamento ----------
  const provider = ctx.provider !== undefined ? ctx.provider : cfg.OPENAI_API_KEY ? openAiProvider(cfg.OPENAI_API_KEY) : null;

  // Títulos em português: ao abrir capa, listas ou artigo, traduz um lote de títulos que ainda faltam (no máximo
  // um lote a cada 30 s em todo o servidor). Falha de IA nunca derruba a página: segue com o título original.
  app.addHook('preHandler', async (req) => {
    if (req.method !== 'GET' || !provider || !/^\/api\/v1\/(editions|articles|recommendations|bookmarks|history|rankings)/.test(req.url)) return;
    if (!db.get('SELECT 1 FROM articles WHERE title_pt IS NULL AND is_demo = 0 LIMIT 1')) return;
    if (!takeSlot(db, 'titles:translate', 1, 30_000)) return;
    await translateMissingTitles(db, cfg, provider).catch((e) => {
      process.stdout.write(JSON.stringify({ t: new Date().toISOString(), level: 'warn', svc: 'titles', error: String((e as Error)?.message ?? e).slice(0, 200) }) + '\n');
    });
  });
  /** Análise visível do artigo, respeitando o bloqueio de assinatura (mesma regra da página do artigo). */
  const deepTarget = (req: import('fastify').FastifyRequest) => {
    const { slug } = slugParam.parse(req.params);
    const u = req.user;
    requirePro(db, cfg, u, 'O Modo Interativo faz parte do plano Pro.');
    const detail = articleDetail(db, slug, { userId: u?.id, entitled: true, staff: true });
    const aid = visibleAnalysisIdsForArticles(db, [detail.id]).get(detail.id)!;
    return { aid, isDemo: detail.isDemo };
  };
  app.get('/articles/:slug/aprofundamento', async (req): Promise<DeepDiveDto> => {
    const { aid, isDemo } = deepTarget(req);
    const d = readDeepDive(db, aid);
    // Leitura da versão antiga do prompt: com IA disponível, pede a nova (com os blocos do modelo do Figma).
    if (d?.status === 'ready' && d.content && d.stale && !isDemo && aiReady(cfg, provider)) return { status: 'missing', canGenerate: true, reason: null };
    if (d?.status === 'ready' && d.content) return { status: 'ready', content: d.content, model: d.model, promptVersion: d.promptVersion, createdAt: d.updatedAt, isDemo };
    if (d?.status === 'blocked') return { status: 'blocked', reason: 'O conteúdo gerado não passou na conferência automática (números ou linguagem fora da fonte) e aguarda a equipe editorial.' };
    // Estudos fictícios só têm o aprofundamento de demonstração já gravado; a IA não escreve sobre dados inventados.
    if (isDemo) return { status: 'missing', canGenerate: false, reason: 'Este estudo de demonstração não tem Modo Interativo.' };
    return aiReady(cfg, provider)
      ? { status: 'missing', canGenerate: true, reason: null }
      : { status: 'missing', canGenerate: false, reason: 'A geração por IA ainda não está configurada neste ambiente.' };
  });
  const deepLimit = (name: string, max: number) => ({
    preHandler: async (req: import('fastify').FastifyRequest) => {
      const u = requireUser(req);
      if (!takeSlot(db, `deep:${name}:${u.id}`, cfg.NODE_ENV === 'test' ? 1000 : max, 3_600_000)) throw new AppError(429, 'rate_limit', 'Muitas solicitações. Tente mais tarde.');
    },
  });
  app.post('/articles/:slug/aprofundamento', deepLimit('generate', 10), async (req) => {
    const { aid, isDemo } = deepTarget(req);
    if (isDemo) throw new AppError(400, 'demo', 'Este estudo de demonstração não tem Modo Interativo.');
    return { status: await generateDeepDive(db, cfg, provider, aid) };
  });
  app.post('/articles/:slug/aprofundamento/explicacao', deepLimit('explain', 20), async (req) => {
    const { aid, isDemo } = deepTarget(req);
    if (isDemo) throw new AppError(400, 'demo', 'O retorno automático não funciona no estudo de demonstração.');
    const { text } = explainInput.parse(req.body);
    return explainFeedback(db, cfg, provider, aid, text);
  });

  app.get('/recommendations', async (req) => {
    const { ranked, engine } = await recommend(db, cfg, req.user?.id ?? null, 10);
    const m = cardMap(db, ranked.map((r) => r.id), req.user?.id, true);
    return { engine, items: ranked.flatMap((r) => { const c = m.get(r.id); return c ? [{ ...c, reasons: r.reasons }] : []; }) };
  });

  app.get('/rankings/monthly', async (req) => {
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    // Leitores únicos por artigo (eventos 'open' deduplicados por dia), mínimo configurável para não expor pouca gente.
    const rows = db.all<{ article_id: string; readers: number }>(
      `SELECT article_id, COUNT(DISTINCT user_id) AS readers FROM read_events WHERE kind = 'open' AND created_at >= ?
        GROUP BY article_id HAVING readers >= ? ORDER BY readers DESC LIMIT 10`,
      monthStart.toISOString(), cfg.RANKING_MIN_READERS,
    );
    const v = visibility(db);
    const ids = rows.flatMap((r) => {
      const a = db.get<{ id: string }>(`SELECT a.id FROM analyses a WHERE ${v.sql} AND a.article_id = ? ORDER BY CASE a.status WHEN 'published' THEN 0 ELSE 1 END, a.version DESC LIMIT 1`, ...v.params, r.article_id);
      return a ? [{ aid: a.id, readers: r.readers }] : [];
    });
    const m = cardMap(db, ids.map((x) => x.aid), req.user?.id);
    return {
      criterion: `Leitores únicos no mês (aberturas deduplicadas por dia), mínimo de ${cfg.RANKING_MIN_READERS} leitores. Popularidade não indica validade científica.`,
      month: monthStart.toISOString().slice(0, 7),
      items: ids.flatMap((x) => { const c = m.get(x.aid); return c ? [{ ...c, readers: x.readers }] : []; }),
    };
  });

  // Caixa postal local de desenvolvimento (bloqueada em produção e com provedor real).
  app.get('/dev/outbox', async (req) => {
    if (!devOutbox()) throw new AppError(404, 'not_found', 'Rota não encontrada.');
    const { email } = z.object({ email: z.string().max(254).optional() }).parse(req.query);
    return {
      notice: 'Caixa postal de DESENVOLVIMENTO. Em produção os e-mails saem pelo provedor transacional.',
      items: email
        ? db.all('SELECT to_email, subject, body, created_at FROM dev_outbox WHERE to_email = ? ORDER BY created_at DESC LIMIT 10', email.toLowerCase())
        : db.all('SELECT to_email, subject, body, created_at FROM dev_outbox ORDER BY created_at DESC LIMIT 20'),
    };
  });
}
