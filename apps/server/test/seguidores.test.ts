// Seguidores (Figma 17): seguir só perfil público, nunca o próprio; contagens e comentários do perfil.
import { describe, expect, it } from 'vitest';
import { H, login, setup } from './helpers.ts';

describe('seguidores', () => {
  it('segue e deixa de seguir perfil público; recusa privado, o próprio e visitante', async () => {
    const { app, db } = await setup();
    const a = await login(app, db, 'seg-a@example.com');
    const b = await login(app, db, 'seg-b@example.com');
    const bId = (await app.inject({ url: '/api/v1/session', cookies: b })).json().user.id as string;
    const aId = (await app.inject({ url: '/api/v1/session', cookies: a })).json().user.id as string;
    expect((await app.inject({ method: 'PUT', url: `/api/v1/profiles/${bId}/follow`, headers: H, cookies: a })).statusCode).toBe(404);
    db.run('UPDATE users SET profile_public = 1 WHERE id IN (?, ?)', aId, bId);
    let r = await app.inject({ method: 'PUT', url: `/api/v1/profiles/${bId}/follow`, headers: H, cookies: a });
    expect(r.json()).toEqual({ followers: 1, following: 0, iFollow: true });
    await app.inject({ method: 'PUT', url: `/api/v1/profiles/${bId}/follow`, headers: H, cookies: a });
    expect((await app.inject({ url: `/api/v1/profiles/${bId}`, cookies: a })).json().follow.followers).toBe(1);
    expect((await app.inject({ url: '/api/v1/me/follow', cookies: a })).json()).toMatchObject({ following: 1 });
    // Listas: B vê A entre os seguidores; A vê B em "seguindo"; perfil que fica privado some da lista.
    const fol = (await app.inject({ url: `/api/v1/profiles/${bId}/connections?kind=followers`, cookies: b })).json().items;
    expect(fol).toEqual([expect.objectContaining({ id: aId, iFollow: false })]);
    expect(JSON.stringify(fol)).not.toContain('@example.com');
    expect((await app.inject({ url: '/api/v1/me/connections?kind=following', cookies: a })).json().items[0]).toMatchObject({ id: bId, iFollow: true });
    db.run('UPDATE users SET profile_public = 0 WHERE id = ?', aId);
    expect((await app.inject({ url: '/api/v1/me/connections?kind=followers', cookies: b })).json().items).toEqual([]);
    db.run('UPDATE users SET profile_public = 1 WHERE id = ?', aId);
    expect((await app.inject({ url: '/api/v1/me/connections?kind=x', cookies: b })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: `/api/v1/profiles/${aId}/follow`, headers: H, cookies: a })).statusCode).toBe(400);
    r = await app.inject({ method: 'DELETE', url: `/api/v1/profiles/${bId}/follow`, headers: H, cookies: a });
    expect(r.json()).toEqual({ followers: 0, following: 0, iFollow: false });
    const g = await app.inject({ method: 'POST', url: '/api/v1/auth/guest', headers: H });
    const guest = { jm_session: g.cookies.find((x) => x.name === 'jm_session')!.value };
    expect((await app.inject({ method: 'PUT', url: `/api/v1/profiles/${bId}/follow`, headers: H, cookies: guest })).statusCode).toBe(403);
    expect((await app.inject({ url: '/api/v1/me/comments', cookies: a })).json()).toEqual({ items: [] });
  });
});
