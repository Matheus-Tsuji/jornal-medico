import { describe, expect, it } from 'vitest';
import { H, login, setup } from './helpers.ts';

const base = { q1Satisfaction: 4, q2Contribution: 'muito', q3Content: { quality: 4, clarity: 5, reliability: 'nao_sei' }, q4Improve: ['busca', 'outros'], q4Other: 'Agrupar por congresso.' };
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');

describe('avaliação da plataforma', () => {
  it('aceita envio anônimo de visitante, valida obrigatórias e o anexo', async () => {
    const { app, db } = await setup();
    const ok = await app.inject({ method: 'POST', url: '/api/v1/platform-evaluations', headers: H, payload: { ...base, q8Problem: true, q8Description: 'Filtro some.', q8Screenshot: { filename: 'a.png', mime: 'image/png', dataBase64: png }, q10Nps: 9 } });
    expect(ok.statusCode).toBe(201);
    const row = db.get<{ user_id: string | null; nps: number; answers_json: string; screenshot_mime: string }>('SELECT * FROM platform_evaluations')!;
    expect(row).toMatchObject({ user_id: null, nps: 9, screenshot_mime: 'image/png' });
    expect(JSON.parse(row.answers_json).q4Other).toBe('Agrupar por congresso.');
    expect((await app.inject({ method: 'POST', url: '/api/v1/platform-evaluations', headers: H, payload: { ...base, q1Satisfaction: undefined } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/v1/platform-evaluations', headers: H, payload: { ...base, q8Problem: true, q8Screenshot: { filename: 'a.png', mime: 'image/jpeg', dataBase64: png } } })).statusCode).toBe(400);
  });

  it('identificado: status vira respondido; lembretes são registrados', async () => {
    const { app, db } = await setup();
    const c = await login(app, db, 'ana@example.com');
    expect((await app.inject({ url: '/api/v1/platform-evaluations/status', cookies: c })).json().answered).toBe(false);
    await app.inject({ method: 'POST', url: '/api/v1/platform-evaluations', headers: H, cookies: c, payload: { ...base, anonymous: false } });
    expect((await app.inject({ url: '/api/v1/platform-evaluations/status', cookies: c })).json().answered).toBe(true);
    const r = await app.inject({ method: 'POST', url: '/api/v1/platform-evaluations/reminder-events', headers: H, payload: { trigger: 'intervalo_10min', action: 'mostrado' } });
    expect(r.statusCode).toBe(200);
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM evaluation_reminder_events')!.n).toBe(1);
  });

  it('painel: lista com estado e muda nova → lida → encaminhada; leitor comum não acessa', async () => {
    const { app, db } = await setup();
    await app.inject({ method: 'POST', url: '/api/v1/platform-evaluations', headers: H, payload: { ...base, q10Nps: 3 } });
    const reader = await login(app, db, 'leitor-av@example.com');
    await login(app, db, 'editora-av@example.com');
    db.run("UPDATE users SET role = 'editor' WHERE email = 'editora-av@example.com'");
    const ed = await login(app, db, 'editora-av@example.com');
    const list = (await app.inject({ url: '/api/v1/admin/evaluations', cookies: ed })).json();
    expect(list.items[0].status).toBe('nova');
    const id = list.items[0].id as string;
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/evaluations/${id}`, headers: H, cookies: reader, payload: { status: 'lida' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/evaluations/${id}`, headers: H, cookies: ed, payload: { status: 'encaminhada' } })).json()).toEqual({ id, status: 'encaminhada', note: null });
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/evaluations/${id}`, headers: H, cookies: ed, payload: { note: 'Ver com o suporte.' } })).json()).toEqual({ id, status: 'encaminhada', note: 'Ver com o suporte.' });
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/evaluations/${id}`, headers: H, cookies: ed, payload: {} })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/evaluations/${id}`, headers: H, cookies: ed, payload: { status: 'x' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PATCH', url: '/api/v1/admin/evaluations/nao-existe', headers: H, cookies: ed, payload: { status: 'lida' } })).statusCode).toBe(404);
  });
});
