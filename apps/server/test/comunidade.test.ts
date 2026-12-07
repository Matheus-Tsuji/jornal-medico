// Comunidade (Figma 18): comentários principais de artigos publicados, com o artigo e contagem de respostas.
import { describe, expect, it } from 'vitest';
import { visibleAnalysisIdsForArticles } from '../src/modules/content.ts';
import { H, login, setup } from './helpers.ts';

describe('comunidade', () => {
  it('lista comentários com o artigo, separa os sem resposta e conta a participação', async () => {
    const { app, db } = await setup();
    const ids = db.all<{ id: string; slug: string }>('SELECT id, slug FROM articles');
    const vis = visibleAnalysisIdsForArticles(db, ids.map((a) => a.id));
    const slug = ids.find((a) => vis.has(a.id))!.slug;
    const a = await login(app, db, 'ana-com@example.com');
    const b = await login(app, db, 'bia-com@example.com');
    const c1 = (await app.inject({ method: 'POST', url: `/api/v1/articles/${slug}/comments`, headers: H, cookies: a, payload: { body: 'Qual o tamanho do efeito?' } })).json();
    await app.inject({ method: 'POST', url: `/api/v1/articles/${slug}/comments`, headers: H, cookies: a, payload: { body: 'Outra dúvida sem resposta.' } });
    await app.inject({ method: 'POST', url: `/api/v1/articles/${slug}/comments`, headers: H, cookies: b, payload: { body: 'Pequeno.', parentId: c1.id } });
    const feed = (await app.inject({ url: '/api/v1/community/feed?tab=recentes' })).json();
    expect(feed.items).toHaveLength(2);
    expect(feed.items[0].article.slug).toBe(slug);
    expect(feed.items.find((p: { id: string }) => p.id === c1.id).replies).toBe(1);
    expect(feed.participation).toBeNull();
    expect(JSON.stringify(feed)).not.toContain('@example.com');
    const open = (await app.inject({ url: '/api/v1/community/feed?tab=sem-resposta' })).json();
    expect(open.items).toHaveLength(1);
    expect((await app.inject({ url: '/api/v1/community/feed', cookies: b })).json().participation).toEqual({ following: 1, replies: 1 });
    // Filtro por tópico: o tópico do artigo traz as conversas; um tópico inexistente, nenhuma.
    const t = db.get<{ slug: string }>('SELECT t.slug FROM article_topics x JOIN topics t ON t.id = x.topic_id JOIN articles a ON a.id = x.article_id WHERE a.slug = ?', slug);
    if (t) expect((await app.inject({ url: `/api/v1/community/feed?tab=recentes&topic=${t.slug}` })).json().items).toHaveLength(2);
    expect((await app.inject({ url: '/api/v1/community/feed?topic=nao-existe' })).json().items).toHaveLength(0);
    // Seu espaço: B acompanha a conversa em que respondeu; A abriu as duas; sem login, nada; quem B segue.
    expect((await app.inject({ url: '/api/v1/community/feed?tab=recentes&view=acompanhando', cookies: b })).json().items.map((p: { id: string }) => p.id)).toEqual([c1.id]);
    expect((await app.inject({ url: '/api/v1/community/feed?tab=recentes&view=minhas', cookies: a })).json().items).toHaveLength(2);
    expect((await app.inject({ url: '/api/v1/community/feed?view=minhas' })).json().items).toHaveLength(0);
    const aId = (await app.inject({ url: '/api/v1/session', cookies: a })).json().user.id as string;
    db.run('UPDATE users SET profile_public = 1 WHERE id = ?', aId);
    await app.inject({ method: 'PUT', url: `/api/v1/profiles/${aId}/follow`, headers: H, cookies: b });
    expect((await app.inject({ url: '/api/v1/community/feed?tab=recentes&view=sigo', cookies: b })).json().items).toHaveLength(2);
    expect((await app.inject({ url: '/api/v1/community/feed?view=x' })).statusCode).toBe(400);
  });
  it('conversa aberta pelo leitor: tópico, referência opcional, respostas, filtros e moderação', async () => {
    const { app, db } = await setup();
    const a = await login(app, db, 'ana-conv@example.com');
    const b = await login(app, db, 'bia-conv@example.com');
    const post = (payload: object, ck = a) => app.inject({ method: 'POST', url: '/api/v1/community/threads', headers: H, cookies: ck, payload });
    const base = { title: 'Rastreio de câncer de colo', topic: 'saude-publica-regulacao', body: 'Qual a periodicidade recomendada hoje?' };
    expect((await app.inject({ method: 'POST', url: '/api/v1/community/threads', headers: H, payload: base })).statusCode).toBe(401);
    expect((await post({ ...base, topic: 'nao-existe' })).statusCode).toBe(400);
    expect((await post({ ...base, ref: 'javascript:alert(1)' })).statusCode).toBe(400);
    const t = (await post({ ...base, ref: '10.1000/xyz123' })).json();
    const feed = (await app.inject({ url: '/api/v1/community/feed?tab=recentes&topic=saude-publica-regulacao' })).json();
    expect(feed.items).toHaveLength(1);
    expect(feed.items[0]).toMatchObject({ id: t.id, kind: 'thread', title: base.title, topic: 'Saúde pública e regulação', article: null, ref: '10.1000/xyz123' });
    expect((await app.inject({ url: '/api/v1/community/feed?tab=sem-resposta' })).json().items.some((p: { id: string }) => p.id === t.id)).toBe(true);
    await app.inject({ method: 'POST', url: `/api/v1/community/threads/${t.id}/replies`, headers: H, cookies: b, payload: { body: 'A cada 3 anos.' } });
    const d = (await app.inject({ url: `/api/v1/community/threads/${t.id}`, cookies: b })).json();
    expect(d.replies).toHaveLength(1);
    expect(d.replies[0].mine).toBe(true);
    expect(d.mine).toBe(false);
    expect(JSON.stringify(d)).not.toContain('@example.com');
    expect((await app.inject({ url: '/api/v1/community/feed?view=acompanhando', cookies: b })).json().items.map((p: { id: string }) => p.id)).toContain(t.id);
    expect((await app.inject({ url: '/api/v1/community/feed?view=minhas', cookies: a })).json().items.map((p: { id: string }) => p.id)).toContain(t.id);
    // Outra pessoa não apaga; a equipe oculta pela moderação e a conversa some.
    expect((await app.inject({ method: 'DELETE', url: `/api/v1/community/threads/${t.id}`, headers: H, cookies: b })).statusCode).toBe(404);
    const ed = await login(app, db, 'editor-conv@example.com');
    db.run("UPDATE users SET role = 'editor' WHERE email = 'editor-conv@example.com'");
    const q = (await app.inject({ url: '/api/v1/admin/comments', cookies: ed })).json();
    expect(q.items.some((r: { id: string; kind: string }) => r.id === t.id && r.kind === 'thread')).toBe(true);
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/comments/${t.id}`, headers: H, cookies: ed, payload: { status: 'hidden', reason: 'teste' } })).statusCode).toBe(200);
    expect((await app.inject({ url: `/api/v1/community/threads/${t.id}` })).statusCode).toBe(404);
  });
});
