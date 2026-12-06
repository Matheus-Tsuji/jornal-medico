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
  });
});
