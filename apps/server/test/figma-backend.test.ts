// Backend das telas novas do Figma FINAL: cadastro estendido, comentários, congressos, imagem do artigo, anexos.
import { describe, expect, it } from 'vitest';
import { visibleAnalysisIdsForArticles } from '../src/modules/content.ts';
import { H, login, setup } from './helpers.ts';

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex').toString('base64');
const ticket = { kind: 'problema', category: 'tecnico', name: 'Ana', email: 'ana@example.com', subject: 'Tela quebrada', body: 'A página do artigo não carrega no celular.' };

async function visibleSlug(db: Awaited<ReturnType<typeof setup>>['db']) {
  const ids = db.all<{ id: string; slug: string }>('SELECT id, slug FROM articles');
  const vis = visibleAnalysisIdsForArticles(db, ids.map((a) => a.id));
  return ids.find((a) => vis.has(a.id))!.slug;
}

describe('backend das telas novas', () => {
  it('cadastro estendido: grava na conta, mescla por bloco e recusa visitante e lixo', async () => {
    const { app, db } = await setup();
    const c = await login(app, db, 'cad@example.com');
    let r = await app.inject({ method: 'PUT', url: '/api/v1/me/cadastro', headers: H, cookies: c, payload: { pessoais: { nascimento: '01/02/1990', pais: 'Brasil' } } });
    expect(r.statusCode).toBe(200);
    r = await app.inject({ method: 'PUT', url: '/api/v1/me/cadastro', headers: H, cookies: c, payload: { secoes: { formacao: { area: 'Medicina' } } } });
    r = await app.inject({ method: 'PUT', url: '/api/v1/me/cadastro', headers: H, cookies: c, payload: { secoes: { graduacao: { ano: '2014' } } } });
    expect(r.json()).toEqual({ pessoais: { nascimento: '01/02/1990', pais: 'Brasil' }, secoes: { formacao: { area: 'Medicina' }, graduacao: { ano: '2014' } } });
    expect((await app.inject({ url: '/api/v1/me/cadastro', cookies: c })).json().secoes.formacao.area).toBe('Medicina');
    expect((await app.inject({ method: 'PUT', url: '/api/v1/me/cadastro', headers: H, cookies: c, payload: { senha: 'x' } })).statusCode).toBe(400);
    const g = await app.inject({ method: 'POST', url: '/api/v1/auth/guest', headers: H });
    const guest = { jm_session: g.cookies.find((x) => x.name === 'jm_session')!.value };
    expect((await app.inject({ method: 'PUT', url: '/api/v1/me/cadastro', headers: H, cookies: guest, payload: { pessoais: {} } })).statusCode).toBe(403);
    const exp = (await app.inject({ url: '/api/v1/me/export', cookies: c })).json();
    expect(exp.user.signup_profile).toContain('Medicina');
  });

  it('comentários: lê sem conta, comenta com conta, autor apaga, equipe oculta', async () => {
    const { app, db } = await setup();
    const slug = await visibleSlug(db);
    const a = await login(app, db, 'leitora@example.com');
    const b = await login(app, db, 'outro@example.com');
    const admin = await login(app, db, 'admin@example.com');
    expect((await app.inject({ url: `/api/v1/articles/${slug}/comments` })).json()).toEqual({ items: [] });
    expect((await app.inject({ method: 'POST', url: `/api/v1/articles/${slug}/comments`, headers: H, payload: { body: 'oi' } })).statusCode).toBe(401);
    const c1 = (await app.inject({ method: 'POST', url: `/api/v1/articles/${slug}/comments`, headers: H, cookies: a, payload: { body: 'Bom desenho, amostra pequena.' } })).json();
    const c2 = (await app.inject({ method: 'POST', url: `/api/v1/articles/${slug}/comments`, headers: H, cookies: b, payload: { body: 'Concordo.' } })).json();
    let list = (await app.inject({ url: `/api/v1/articles/${slug}/comments`, cookies: a })).json().items;
    expect(list).toHaveLength(2);
    expect(list.find((x: { id: string }) => x.id === c1.id).mine).toBe(true);
    expect((await app.inject({ method: 'DELETE', url: `/api/v1/comments/${c2.id}`, headers: H, cookies: a })).statusCode).toBe(404);
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/comments/${c2.id}`, headers: H, cookies: a, payload: { status: 'hidden' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/comments/${c2.id}`, headers: H, cookies: admin, payload: { status: 'hidden', reason: 'Fora do tema' } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: `/api/v1/comments/${c1.id}`, headers: H, cookies: a })).statusCode).toBe(200);
    list = (await app.inject({ url: `/api/v1/articles/${slug}/comments` })).json().items;
    expect(list).toEqual([]);
    expect((await app.inject({ url: '/api/v1/articles/nao-existe/comments' })).statusCode).toBe(404);
  });

  it('congressos: lista pública com situação pela data; só a equipe cria, edita e cancela', async () => {
    const { app, db } = await setup();
    // Congressos são do Pro: leitor grátis recebe 403; a equipe vê a lista.
    expect((await app.inject({ url: '/api/v1/congresses?past=1', cookies: await login(app, db, 'gratis@example.com') })).json().code).toBe('pro_only');
    const r = (await app.inject({ url: '/api/v1/congresses?past=1', cookies: await login(app, db, 'admin@example.com') })).json();
    expect(r.items.length).toBeGreaterThanOrEqual(6);
    expect(r.items.every((c: { phase: string }) => ['em_breve', 'acontecendo', 'encerrado'].includes(c.phase))).toBe(true);
    const reader = await login(app, db, 'r@example.com');
    const editor = await login(app, db, 'admin@example.com');
    const body = { name: 'Congresso Teste 2099', area: 'Cardiologia', startsOn: '2099-05-01', endsOn: '2099-05-03', location: null, siteUrl: 'https://exemplo.org/', source: 'site oficial' };
    expect((await app.inject({ method: 'POST', url: '/api/v1/admin/congresses', headers: H, cookies: reader, payload: body })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/v1/admin/congresses', headers: H, cookies: editor, payload: { ...body, endsOn: '2099-04-01' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/v1/admin/congresses', headers: H, cookies: editor, payload: { ...body, siteUrl: 'http://x.org' } })).statusCode).toBe(400);
    const c = (await app.inject({ method: 'POST', url: '/api/v1/admin/congresses', headers: H, cookies: editor, payload: body })).json();
    expect(c).toMatchObject({ phase: 'em_breve', status: 'confirmado' });
    const upd = await app.inject({ method: 'PUT', url: `/api/v1/admin/congresses/${c.id}`, headers: H, cookies: editor, payload: { ...body, status: 'cancelado', statusDocument: 'Comunicado de 01/01/2099.' } });
    expect(upd.json().status).toBe('cancelado');
    const pub = (await app.inject({ url: '/api/v1/congresses', cookies: editor })).json().items.find((x: { id: string }) => x.id === c.id);
    expect(pub.statusDocument).toContain('Comunicado');
  });

  it('imagem do artigo: equipe envia com crédito, leitor recebe no detalhe e baixa do mesmo site', async () => {
    const { app, db } = await setup();
    const slug = await visibleSlug(db);
    const editor = await login(app, db, 'admin@example.com');
    const reader = await login(app, db, 'r@example.com');
    const img = { mime: 'image/png', dataBase64: PNG, alt: 'Gráfico ilustrativo', credit: 'Equipe Indi', sourceUrl: null, license: 'CC BY 4.0' };
    expect((await app.inject({ method: 'PUT', url: `/api/v1/admin/articles/${slug}/image`, headers: H, cookies: reader, payload: img })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PUT', url: `/api/v1/admin/articles/${slug}/image`, headers: H, cookies: editor, payload: { ...img, mime: 'image/jpeg' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: `/api/v1/admin/articles/${slug}/image`, headers: H, cookies: editor, payload: img })).statusCode).toBe(200);
    const d = (await app.inject({ url: `/api/v1/articles/${slug}` })).json();
    expect(d.image).toMatchObject({ alt: 'Gráfico ilustrativo', credit: 'Equipe Indi', license: 'CC BY 4.0' });
    const file = await app.inject({ url: d.image.url });
    expect(file.statusCode).toBe(200);
    expect(file.headers['content-type']).toBe('image/png');
    await app.inject({ method: 'DELETE', url: `/api/v1/admin/articles/${slug}/image`, headers: H, cookies: editor });
    expect((await app.inject({ url: `/api/v1/articles/${slug}` })).json().image).toBeNull();
  });

  it('anexos do suporte: dono e equipe enviam e baixam; tipo conferido pelo conteúdo; outro leitor não vê', async () => {
    const { app, db } = await setup();
    const a = await login(app, db, 'ana@example.com');
    const b = await login(app, db, 'b@example.com');
    const admin = await login(app, db, 'admin@example.com');
    const { id } = (await app.inject({ method: 'POST', url: '/api/v1/support/tickets', headers: H, cookies: a, payload: ticket })).json();
    const up = await app.inject({ method: 'POST', url: `/api/v1/support/tickets/${id}/attachments`, headers: H, cookies: a, payload: { filename: 'tela.png', mime: 'image/png', dataBase64: PNG } });
    expect(up.statusCode).toBe(200);
    const fake = await app.inject({ method: 'POST', url: `/api/v1/support/tickets/${id}/attachments`, headers: H, cookies: a, payload: { filename: 'x.pdf', mime: 'application/pdf', dataBase64: PNG } });
    expect(fake.statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `/api/v1/support/tickets/${id}/attachments`, headers: H, cookies: b, payload: { filename: 'x.png', mime: 'image/png', dataBase64: PNG } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/support/${id}/attachments`, headers: H, cookies: admin, payload: { filename: 'resp.png', mime: 'image/png', dataBase64: PNG } })).statusCode).toBe(200);
    const t = (await app.inject({ url: `/api/v1/support/tickets/${id}`, cookies: a })).json();
    expect(t.attachments.map((x: { author: string }) => x.author)).toEqual(['leitor', 'equipe']);
    const dl = await app.inject({ url: `/api/v1/support/attachments/${up.json().id}`, cookies: a });
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-disposition']).toContain('attachment');
    expect((await app.inject({ url: `/api/v1/support/attachments/${up.json().id}`, cookies: b })).statusCode).toBe(404);
  });
});

describe('foto do perfil e lista de perfis', () => {
  const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex').toString('base64');
  it('dono envia e remove a foto; outros só veem se o perfil for público; lista mostra todas as contas', async () => {
    const { app, db } = await setup();
    const a = await login(app, db, 'foto@example.com');
    const b = await login(app, db, 'outra@example.com');
    expect((await app.inject({ method: 'PUT', url: '/api/v1/me/avatar', headers: H, cookies: a, payload: { mime: 'image/jpeg', dataBase64: PNG } })).statusCode).toBe(400);
    const me = (await app.inject({ method: 'PUT', url: '/api/v1/me/avatar', headers: H, cookies: a, payload: { mime: 'image/png', dataBase64: PNG } })).json();
    expect(me.avatarUrl).toMatch(/^\/api\/v1\/users\/.+\/avatar\?v=/);
    expect((await app.inject({ url: me.avatarUrl, cookies: a })).statusCode).toBe(200);
    expect((await app.inject({ url: me.avatarUrl, cookies: b })).statusCode).toBe(404); // perfil privado
    const list = (await app.inject({ url: '/api/v1/profiles' })).json().items;
    expect(list.find((x: { id: string }) => x.id === me.id)).toMatchObject({ isPublic: false, avatarUrl: null, headline: null });
    expect(list.every((x: Record<string, unknown>) => !('email' in x))).toBe(true);
    expect((await app.inject({ method: 'DELETE', url: '/api/v1/me/avatar', headers: H, cookies: a })).json().avatarUrl).toBeNull();
  });
});

describe('títulos em português', () => {
  it('traduz em lote, confere números e tamanho, e a manchete passa a ser a tradução', async () => {
    const { validTranslation, translateMissingTitles } = await import('../src/ai/titles.ts');
    expect(validTranslation('Effect of drug Z in 120 adults', 'Efeito do fármaco Z em 120 adultos')).toBe(true);
    expect(validTranslation('Effect of drug Z in 120 adults', 'Efeito do fármaco Z em 150 adultos')).toBe(false); // número trocado
    expect(validTranslation('Effect of drug Z', 'Efeito do fármaco Z: um estudo inovador que muda a prática clínica para sempre')).toBe(false); // acréscimo
    const { db } = await setup();
    const art = db.get<{ id: string; original_title: string }>("SELECT id, original_title FROM articles WHERE is_demo = 0 LIMIT 1");
    if (!art) return; // seed só com demonstração: nada a traduzir
    db.run("INSERT OR IGNORE INTO analyses (id, article_id, version, status, payload, created_at, is_demo) SELECT 'tt1', ?, 99, 'in_review', '{}', '2026-01-01', 0", art.id);
    const { testConfig, fakeProvider } = await import('./helpers.ts');
    const p = fakeProvider([{ items: [{ id: art.id, title_pt: `Tradução de ${art.original_title}` }] }]);
    expect(await translateMissingTitles(db, testConfig({ OPENAI_API_KEY: 'x' }), p)).toBeGreaterThan(0);
  });
});

describe('comentários: respostas e útil / não útil', () => {
  it('responde em um nível, vota uma vez por leitor e não no próprio comentário', async () => {
    const { app, db } = await setup();
    const ids = db.all<{ id: string; slug: string }>('SELECT id, slug FROM articles');
    const vis = (await import('../src/modules/content.ts')).visibleAnalysisIdsForArticles(db, ids.map((a) => a.id));
    const slug = ids.find((a) => vis.has(a.id))!.slug;
    const a = await login(app, db, 'a1@example.com');
    const b = await login(app, db, 'b1@example.com');
    const top = (await app.inject({ method: 'POST', url: `/api/v1/articles/${slug}/comments`, headers: H, cookies: a, payload: { body: 'Comentário principal.' } })).json();
    const rep = await app.inject({ method: 'POST', url: `/api/v1/articles/${slug}/comments`, headers: H, cookies: b, payload: { body: 'Uma resposta.', parentId: top.id } });
    expect(rep.json().parentId).toBe(top.id);
    expect((await app.inject({ method: 'POST', url: `/api/v1/articles/${slug}/comments`, headers: H, cookies: a, payload: { body: 'Resposta da resposta.', parentId: rep.json().id } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: `/api/v1/comments/${top.id}/vote`, headers: H, cookies: a, payload: { value: 1 } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: `/api/v1/comments/${top.id}/vote`, headers: H, cookies: b, payload: { value: 1 } })).json()).toMatchObject({ likes: 1, dislikes: 0, myVote: 1 });
    expect((await app.inject({ method: 'PUT', url: `/api/v1/comments/${top.id}/vote`, headers: H, cookies: b, payload: { value: -1 } })).json()).toMatchObject({ likes: 0, dislikes: 1, myVote: -1 });
    expect((await app.inject({ method: 'PUT', url: `/api/v1/comments/${top.id}/vote`, headers: H, cookies: b, payload: { value: 0 } })).json()).toMatchObject({ likes: 0, dislikes: 0, myVote: 0 });
    await app.inject({ method: 'DELETE', url: `/api/v1/comments/${top.id}`, headers: H, cookies: a });
    expect((await app.inject({ url: `/api/v1/articles/${slug}/comments` })).json().items).toEqual([]); // a resposta sai junto
  });
});
