// Pendências do painel (2026-12-04): cada recurso novo do servidor, com papel certo e regra de negócio.
import { describe, expect, it } from 'vitest';
import { bucket, flag } from '../src/modules/audit.ts';
import { H, login, setup } from './helpers.ts';

const uidOf = (db: Awaited<ReturnType<typeof setup>>['db'], email: string) => db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', email)!.id;

describe('notas internas e anonimização', () => {
  it('só admin escreve nota; anonimizar exige a palavra e apaga dados pessoais', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    const reader = await login(app, db, 'pessoa@example.com');
    const uid = uidOf(db, 'pessoa@example.com');
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/users/${uid}/notes`, headers: H, cookies: reader, payload: { body: 'nota qualquer' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/users/${uid}/notes`, headers: H, cookies: admin, payload: { body: 'Pediu reembolso por telefone.' } })).statusCode).toBe(200);
    expect((await app.inject({ url: `/api/v1/admin/users/${uid}/notes`, cookies: admin })).json().items).toHaveLength(1);
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/users/${uid}/anonymize`, headers: H, cookies: admin, payload: { confirm: 'sim' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/users/${uid}/anonymize`, headers: H, cookies: admin, payload: { confirm: 'ANONIMIZAR' } })).statusCode).toBe(200);
    const u = db.get<{ email: string; status: string; anonymized_at: string | null }>('SELECT email, status, anonymized_at FROM users WHERE id = ?', uid)!;
    expect(u.email).not.toContain('pessoa');
    expect(u.status).toBe('disabled');
    expect(u.anonymized_at).toBeTruthy();
    expect((await app.inject({ url: '/api/v1/me', cookies: reader })).statusCode).toBe(401);
    expect((await app.inject({ url: `/api/v1/admin/users/${uid}/notes`, cookies: admin })).json().items).toHaveLength(0);
  });
});

describe('função na equipe', () => {
  it('leitor não recebe função; função inválida é recusada', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    await login(app, db, 'leitor-fn@example.com');
    const uid = uidOf(db, 'leitor-fn@example.com');
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${uid}/function`, headers: H, cookies: admin, payload: { fn: 'revisor' } })).statusCode).toBe(409);
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${uid}/function`, headers: H, cookies: admin, payload: { fn: 'chefe-geral' } })).statusCode).toBe(400);
    const aid = uidOf(db, 'admin@example.com');
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${aid}/function`, headers: H, cookies: admin, payload: { fn: 'editor-chefe' } })).statusCode).toBe(200);
  });
});

describe('liberação parcial de flags', () => {
  it('a 50% o mesmo leitor sempre cai no mesmo grupo; sem leitor só vale a 100%', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    db.run("UPDATE feature_flags SET enabled = 1 WHERE key = 'ai_preview'");
    expect((await app.inject({ method: 'PATCH', url: '/api/v1/admin/flags/ai_preview/rollout', headers: H, cookies: admin, payload: { percent: 33 } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PATCH', url: '/api/v1/admin/flags/ai_preview/rollout', headers: H, cookies: admin, payload: { percent: 50 } })).statusCode).toBe(200);
    expect(flag(db, 'ai_preview')).toBe(false);
    const ids = Array.from({ length: 200 }, (_, i) => `u${i}`);
    const on = ids.filter((id) => flag(db, 'ai_preview', id)).length;
    expect(on).toBeGreaterThan(60);
    expect(on).toBeLessThan(140);
    expect(flag(db, 'ai_preview', 'u7')).toBe(bucket('ai_preview:u7') < 50);
  });
});

describe('documentos legais', () => {
  it('rascunho → checklist → publica; versão publicada não muda; leitor aceita', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    const reader = await login(app, db, 'leitor-legal@example.com');
    const c = (await app.inject({ method: 'POST', url: '/api/v1/admin/legal', headers: H, cookies: admin, payload: { kind: 'termos', body: 'Texto de exemplo dos termos de uso, versão 1.' } })).json();
    expect(c.version).toBe(1);
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/legal/${c.id}/publish`, headers: H, cookies: admin, payload: {} })).statusCode).toBe(409);
    await app.inject({ method: 'PATCH', url: `/api/v1/admin/legal/${c.id}`, headers: H, cookies: admin, payload: { editorReviewed: true, legalReviewed: true, effectiveOn: '2026-12-10' } });
    expect((await app.inject({ method: 'POST', url: `/api/v1/admin/legal/${c.id}/publish`, headers: H, cookies: admin, payload: {} })).statusCode).toBe(200);
    expect((await app.inject({ method: 'PATCH', url: `/api/v1/admin/legal/${c.id}`, headers: H, cookies: admin, payload: { body: 'Tentando mudar o texto publicado depois.' } })).statusCode).toBe(409);
    const p = (await app.inject({ url: '/api/v1/me/legal-pending', cookies: reader })).json();
    expect(p.items).toHaveLength(1);
    await app.inject({ method: 'POST', url: `/api/v1/me/legal/${c.id}/accept`, headers: H, cookies: reader, payload: {} });
    expect((await app.inject({ url: '/api/v1/me/legal-pending', cookies: reader })).json().items).toHaveLength(0);
    expect((await app.inject({ url: '/api/v1/admin/legal', cookies: admin })).json().items[0].accepts).toBe(1);
  });
});

describe('consentimento e newsletter', () => {
  it('só quem consentiu entra na contagem; envio real exige ENVIAR', async () => {
    const { app, db } = await setup();
    const admin = await login(app, db, 'admin@example.com');
    const reader = await login(app, db, 'leitor-mail@example.com');
    expect((await app.inject({ url: '/api/v1/admin/newsletter/stats', cookies: admin })).json().consenting).toBe(0);
    await app.inject({ method: 'PUT', url: '/api/v1/me/email-consent', headers: H, cookies: reader, payload: { consent: true } });
    expect((await app.inject({ url: '/api/v1/me/email-consent', cookies: reader })).json().consent).toBe(true);
    expect((await app.inject({ url: '/api/v1/admin/newsletter/stats', cookies: admin })).json().consenting).toBe(1);
    const r = await app.inject({ method: 'POST', url: '/api/v1/admin/newsletter/send', headers: H, cookies: admin, payload: { kind: 'real', subject: 'Edição de hoje' } });
    expect([400, 409]).toContain(r.statusCode);
  });
});

describe('origem do cadastro e visitas', () => {
  it('origem grava uma vez; visita anônima conta sem conta e recusa caminho estranho', async () => {
    const { app, db } = await setup();
    const reader = await login(app, db, 'leitor-origem@example.com');
    await app.inject({ method: 'POST', url: '/api/v1/me/signup-source', headers: H, cookies: reader, payload: { source: 'instagram' } });
    await app.inject({ method: 'POST', url: '/api/v1/me/signup-source', headers: H, cookies: reader, payload: { source: 'google' } });
    expect(db.get<{ s: string }>("SELECT signup_source AS s FROM users WHERE email = 'leitor-origem@example.com'")!.s).toBe('instagram');
    const v = 'a'.repeat(32);
    expect((await app.inject({ method: 'POST', url: '/api/v1/track', headers: H, payload: { path: '/', visitor: v } })).statusCode).toBe(200);
    await app.inject({ method: 'POST', url: '/api/v1/track', headers: H, payload: { path: '/', visitor: v } });
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM page_views')!.n).toBe(1);
    expect((await app.inject({ method: 'POST', url: '/api/v1/track', headers: H, payload: { path: 'https://x.com', visitor: v } })).statusCode).toBe(400);
  });
});
