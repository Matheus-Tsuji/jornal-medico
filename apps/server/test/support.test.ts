import { describe, expect, it } from 'vitest';
import { H, login, setup } from './helpers.ts';

const ticket = { kind: 'problema', category: 'tecnico', name: 'Ana', email: 'ana@example.com', subject: 'A página do artigo não carrega', body: 'Ao abrir o estudo no celular aparece o erro.', errorCode: 'ERR-504', page: 'artigo' };

describe('central de ajuda', () => {
  it('abre solicitação com protocolo, envia cópia por e-mail, conversa com a equipe e encerra com nota', async () => {
    const { app, db } = await setup();
    const reader = await login(app, db, 'ana@example.com');
    const admin = await login(app, db, 'admin@example.com');

    const r = await app.inject({ method: 'POST', url: '/api/v1/support/tickets', headers: H, cookies: reader, payload: ticket });
    expect(r.statusCode).toBe(200);
    const { id, protocol } = r.json();
    expect(protocol).toMatch(/^IND-\d{8}-[A-Z2-9]{5}$/);
    expect(db.get<{ subject: string }>('SELECT subject FROM dev_outbox WHERE to_email = ? ORDER BY created_at DESC LIMIT 1', 'ana@example.com')!.subject).toContain(protocol);

    const staff = await app.inject({ method: 'POST', url: `/api/v1/admin/support/${id}/messages`, headers: H, cookies: admin, payload: { body: 'Qual aparelho você usa?' } });
    expect(staff.statusCode).toBe(200);
    const mine = await app.inject({ url: `/api/v1/support/tickets/${id}`, cookies: reader });
    expect(mine.json()).toMatchObject({ status: 'aguardando_voce', messages: [{ author: 'leitor' }, { author: 'equipe', body: 'Qual aparelho você usa?' }] });
    expect(mine.json().email).toBeUndefined(); // o leitor não recebe campos internos

    await app.inject({ method: 'POST', url: `/api/v1/support/tickets/${id}/messages`, headers: H, cookies: reader, payload: { body: 'Um celular Android.' } });
    const close = await app.inject({ method: 'POST', url: `/api/v1/support/tickets/${id}/close`, headers: H, cookies: reader, payload: { rating: 5 } });
    expect(close.statusCode).toBe(200);
    const list = await app.inject({ url: '/api/v1/support/tickets', cookies: reader });
    expect(list.json().items[0]).toMatchObject({ status: 'encerrada', rating: 5 });
    const again = await app.inject({ method: 'POST', url: `/api/v1/support/tickets/${id}/messages`, headers: H, cookies: reader, payload: { body: 'Mais uma.' } });
    expect(again.statusCode).toBe(409);
  });

  it('outro leitor não vê a solicitação; leitor não acessa a fila da equipe', async () => {
    const { app, db } = await setup();
    const a = await login(app, db, 'a@example.com');
    const b = await login(app, db, 'b@example.com');
    const { id } = (await app.inject({ method: 'POST', url: '/api/v1/support/tickets', headers: H, cookies: a, payload: ticket })).json();
    expect((await app.inject({ url: `/api/v1/support/tickets/${id}`, cookies: b })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/api/v1/support/tickets/${id}/close`, headers: H, cookies: b, payload: {} })).statusCode).toBe(404);
    expect((await app.inject({ url: '/api/v1/admin/support', cookies: b })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/v1/support/tickets', headers: H, payload: ticket })).statusCode).toBe(401);
  });

  it('pedido LGPD vira solicitação de privacidade, entra na exportação e sai com a conta', async () => {
    const { app, db } = await setup();
    const c = await login(app, db, 'titular@example.com');
    const r = await app.inject({ method: 'POST', url: '/api/v1/support/lgpd', headers: H, cookies: c, payload: { lgpdKind: 'portabilidade', name: 'Titular Teste', email: 'titular@example.com', details: null } });
    expect(r.statusCode).toBe(200);
    const exp = (await app.inject({ url: '/api/v1/me/export', cookies: c })).json();
    expect(exp.supportTickets[0]).toMatchObject({ kind: 'lgpd', category: 'privacidade', lgpd_kind: 'portabilidade', subject: 'Pedido LGPD: Portabilidade' });
    await app.inject({ method: 'DELETE', url: '/api/v1/me', headers: H, cookies: c, payload: { confirm: 'EXCLUIR' } });
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM support_tickets')!.n).toBe(0);
  });

  it('valida o código de erro e os campos obrigatórios', async () => {
    const { app, db } = await setup();
    const c = await login(app, db, 'v@example.com');
    const bad = await app.inject({ method: 'POST', url: '/api/v1/support/tickets', headers: H, cookies: c, payload: { ...ticket, errorCode: 'qualquer' } });
    expect(bad.statusCode).toBe(400);
    const empty = await app.inject({ method: 'POST', url: '/api/v1/support/tickets', headers: H, cookies: c, payload: { ...ticket, subject: '  ' } });
    expect(empty.statusCode).toBe(400);
  });
});
