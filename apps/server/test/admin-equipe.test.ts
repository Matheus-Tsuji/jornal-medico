// Equipe e Novo artigo no painel: busca de contas para promover e importação por PMID (sem rede nos testes).
import { describe, expect, it } from 'vitest';
import { H, login, setup } from './helpers.ts';

describe('painel: equipe e novo artigo', () => {
  it('procura contas por nome ou e-mail, sem visitantes; importar valida PMID, tema e papel', async () => {
    const { app, db } = await setup();
    const adm = await login(app, db, 'chefe-eq@example.com');
    const leitor = await login(app, db, 'ana-busca@example.com');
    db.run("UPDATE users SET role = 'admin' WHERE email = 'chefe-eq@example.com'");
    await app.inject({ method: 'POST', url: '/api/v1/auth/guest', headers: H });
    const found = (await app.inject({ url: '/api/v1/admin/users?q=ana-busca', cookies: adm })).json().items;
    expect(found.map((u: { email: string }) => u.email)).toEqual(['ana-busca@example.com']);
    const all = (await app.inject({ url: '/api/v1/admin/users', cookies: adm })).json().items;
    expect(all.some((u: { email: string }) => u.email.endsWith('.invalid'))).toBe(false);
    expect((await app.inject({ url: '/api/v1/admin/team', cookies: adm })).json().items[0]).toHaveProperty('staff_function');
    expect((await app.inject({ method: 'POST', url: '/api/v1/admin/articles/import', headers: H, cookies: leitor, payload: { pmid: '1', topic: 'x' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/v1/admin/articles/import', headers: H, cookies: adm, payload: { pmid: '12a', topic: 'x' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/v1/admin/articles/import', headers: H, cookies: adm, payload: { pmid: '123', topic: 'nao-existe' } })).statusCode).toBe(404);
    // Ações da conta: encerrar sessões derruba o login do leitor; o link de senha depende do e-mail configurado.
    const lid = found[0].id as string;
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/users/${lid}/sessions/revoke`, headers: H, cookies: adm, payload: {} })).json().revoked).toBeGreaterThan(0);
    expect((await app.inject({ url: '/api/v1/session', cookies: leitor })).json().user).toBeFalsy();
    expect([200, 503]).toContain((await app.inject({ method: 'POST', url: `/api/v1/admin/users/${lid}/password-reset`, headers: H, cookies: adm, payload: {} })).statusCode);
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/users/${lid}/sessions/revoke`, headers: H, cookies: leitor, payload: {} })).statusCode).toBe(401);
    // Categorias: renomear e ocultar; corpo vazio é recusado.
    const t = db.get<{ id: string }>("SELECT id FROM topics WHERE level = 'tema' LIMIT 1")!;
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/topics/${t.id}`, headers: H, cookies: adm, payload: { label: 'Tema renomeado', enabled: false } })).statusCode).toBe(200);
    expect(db.get<{ label_pt: string; enabled: number }>('SELECT label_pt, enabled FROM topics WHERE id = ?', t.id)).toEqual({ label_pt: 'Tema renomeado', enabled: 0 });
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/topics/${t.id}`, headers: H, cookies: adm, payload: {} })).statusCode).toBe(400);
    // Biblioteca em lote: arquivar tira o artigo do site; desarquivar devolve.
    const { visibleAnalysisIdsForArticles } = await import('../src/modules/content.ts');
    const arts = db.all<{ id: string; slug: string }>('SELECT id, slug FROM articles');
    const live = arts.find((x) => visibleAnalysisIdsForArticles(db, [x.id]).size)!;
    const bulk = (action: string) => app.inject({ method: 'POST', url: '/api/v1/admin/library/bulk', headers: H, cookies: adm, payload: { ids: [live.id], action } });
    expect((await bulk('archive')).json().changed).toBe(1);
    expect(visibleAnalysisIdsForArticles(db, [live.id]).size).toBe(0);
    expect((await app.inject({ url: `/api/v1/articles/${live.slug}` })).statusCode).toBe(404);
    expect((await bulk('unarchive')).json().changed).toBe(1);
    expect(visibleAnalysisIdsForArticles(db, [live.id]).size).toBe(1);
    expect((await bulk('analyze')).json().changed).toBe(0); // já tem análise: nada a encaminhar
  });
});
