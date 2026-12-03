// Login sem senha por código de 6 dígitos.
// - Código guardado só como HMAC(segredo do servidor, email:código): vazamento do banco não permite
//   força bruta offline sem o segredo.
// - Uso único, 10 min de validade, 5 tentativas por desafio, limite de envios por e-mail e por IP.
// - Respostas idênticas existindo ou não a conta (sem enumeração).
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Role } from '@jm/contracts';
import type { Config } from '../config.ts';
import type { Db } from '../db/index.ts';
import { AppError, hmac, id, nowIso, randomToken, sha256, sixDigitCode, addDays, safeEqual } from '../lib/util.ts';
import { safeFetch } from '../lib/net.ts';
import { audit } from './audit.ts';

const CODE_TTL_MIN = 10;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_EMAIL_HOUR = 5;
const MAX_CODES_PER_IP_HOUR = 20;
const RESEND_COOLDOWN_S = 30;
const MAX_CODES_PER_EMAIL_DAY = 20;
// Senha: depois de N falhas para o mesmo e-mail (de qualquer IP) na janela, bloqueia até a janela passar.
const MAX_PASSWORD_FAILURES = 10;
const PASSWORD_FAILURE_WINDOW_MIN = 15;
// Sessões da equipe (editor/admin) caem após este tempo sem uso.
export const STAFF_IDLE_DAYS = 7;

// Segredo vazio = ensureSecrets não rodou; falhar é melhor que assinar com string vazia.
// Com o segredo guardado no banco (sem SESSION_SECRET no ambiente), um vazamento do banco expõe também o segredo:
// defina SESSION_SECRET no ambiente ao ligar o login por e-mail.
const secretOf = (cfg: Config) => {
  if (!cfg.sessionSecret) throw new Error('Segredo de sessão não inicializado (ensureSecrets).');
  return cfg.sessionSecret;
};

export async function requestCode(db: Db, cfg: Config, email: string, ip: string, send = sendMail): Promise<void> {
  const code = sixDigitCode();
  db.tx(() => {
    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    const perEmail = db.get<{ n: number; last: string | null }>(
      'SELECT COUNT(*) AS n, MAX(created_at) AS last FROM auth_challenges WHERE email = ? AND created_at > ?', email, hourAgo,
    )!;
    const perDay = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM auth_challenges WHERE email = ? AND created_at > ?', email, new Date(Date.now() - 86_400_000).toISOString())!;
    if (perDay.n >= MAX_CODES_PER_EMAIL_DAY) throw new AppError(429, 'rate_limited', 'Limite diário de códigos atingido para este e-mail. Tente amanhã.');
    const perIp = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM auth_challenges WHERE ip = ? AND created_at > ?', ip, hourAgo)!;
    if (perEmail.n >= MAX_CODES_PER_EMAIL_HOUR || perIp.n >= MAX_CODES_PER_IP_HOUR) {
      throw new AppError(429, 'rate_limited', 'Muitas solicitações. Aguarde alguns minutos e tente de novo.');
    }
    if (perEmail.last && Date.now() - Date.parse(perEmail.last) < RESEND_COOLDOWN_S * 1000) {
      throw new AppError(429, 'resend_cooldown', `Aguarde ${RESEND_COOLDOWN_S} segundos para pedir um novo código.`);
    }
    // Um código novo invalida os anteriores.
    db.run('UPDATE auth_challenges SET used_at = ? WHERE email = ? AND used_at IS NULL', nowIso(), email);
    db.run(
      'INSERT INTO auth_challenges (id, email, code_hash, expires_at, ip, created_at) VALUES (?,?,?,?,?,?)',
      id(), email, hmac(secretOf(cfg), `${email}:${code}`), new Date(Date.now() + CODE_TTL_MIN * 60_000).toISOString(), ip, nowIso(),
    );
  });
  await send(db, cfg, email, `Seu código de acesso: ${code}`,
    `Seu código para entrar no ${cfg.BRAND_NAME} é ${code}.\nEle vale por ${CODE_TTL_MIN} minutos e só pode ser usado uma vez.\nSe você não pediu este código, ignore este e-mail.`);
}

/** Verifica o código. Se houver sessão de visitante, a conta do visitante é convertida (ou mesclada) — nada se perde. */
export function verifyCode(db: Db, cfg: Config, email: string, code: string, guestUserId?: string): { token: string; userId: string } {
  const result = db.tx(() => {
    const now = nowIso();
    const ch = db.get<{ id: string; code_hash: string }>(
      `UPDATE auth_challenges SET attempts = attempts + 1
        WHERE id = (SELECT id FROM auth_challenges WHERE email = ? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1)
          AND expires_at > ? AND attempts < ?
        RETURNING id, code_hash`,
      email, now, MAX_ATTEMPTS,
    );
    // Retornar null confirma a contagem também para um código incorreto.
    if (!ch || !safeEqual(ch.code_hash, hmac(secretOf(cfg), `${email}:${code}`))) return null;
    db.run('UPDATE auth_challenges SET used_at = ? WHERE id = ?', now, ch.id);
    return signIn(db, cfg, email, guestUserId, { verified: true });
  });
  if (!result) throw new AppError(400, 'invalid_code', 'Código inválido ou expirado. Peça um novo código.');
  return result;
}

/** Já foi admin alguma vez? Se sim e hoje é leitor, alguém rebaixou de propósito: ADMIN_EMAILS não promove de novo. */
const wasAdmin = (db: Db, userId: string) => !!db.get(`SELECT 1 FROM audit_events WHERE target_id = ? AND detail LIKE '%"role":"admin"%' LIMIT 1`, userId);

/** Cria (ou reaproveita) a conta do e-mail, absorve o visitante e abre uma sessão. Chamar dentro de db.tx. */
function signIn(db: Db, cfg: Config, email: string, guestUserId: string | undefined, opts: { verified: boolean; passwordHash?: string; displayName?: string }): { token: string; userId: string } {
    let user = db.get<{ id: string; role: string; status: string; verified_at: string | null }>('SELECT id, role, status, verified_at FROM users WHERE email = ? AND is_guest = 0', email);
    const guest = guestUserId ? db.get<{ id: string }>("SELECT id FROM users WHERE id = ? AND is_guest = 1 AND status = 'active'", guestUserId) : undefined;
    if (guest && !user) {
      // Visitante informa e-mail novo: a própria conta vira conta identificada.
      const role = opts.verified && cfg.adminEmails.has(email) ? 'admin' : 'reader';
      db.run('UPDATE users SET email = ?, is_guest = 0, role = ?, verified_at = ?, password_hash = COALESCE(?, password_hash), display_name = COALESCE(?, display_name) WHERE id = ?', email, role, opts.verified ? nowIso() : null, opts.passwordHash ?? null, opts.displayName ?? null, guest.id);
      revokeAllSessions(db, guest.id);
      user = { id: guest.id, role, status: 'active', verified_at: opts.verified ? nowIso() : null };
      audit(db, guest.id, 'user.guest_upgraded', 'user', guest.id);
    } else if (guest && user) {
      // E-mail já tem conta: leva salvos e leituras; interesses só se a conta não tiver nenhum.
      db.run('INSERT OR IGNORE INTO bookmarks (user_id, article_id, created_at) SELECT ?, article_id, created_at FROM bookmarks WHERE user_id = ?', user.id, guest.id);
      // IDs novos: reaproveitar o id do visitante faria o INSERT OR IGNORE descartar tudo antes da exclusão em cascata.
      for (const r of db.all<{ article_id: string; kind: string; day: string; created_at: string }>('SELECT article_id, kind, day, created_at FROM read_events WHERE user_id = ?', guest.id)) {
        db.run('INSERT OR IGNORE INTO read_events (id, user_id, article_id, kind, day, created_at) VALUES (?,?,?,?,?,?)', id(), user.id, r.article_id, r.kind, r.day, r.created_at);
      }
      if (!db.get('SELECT 1 FROM user_preferences WHERE user_id = ?', user.id)) db.run('UPDATE user_preferences SET user_id = ? WHERE user_id = ?', user.id, guest.id);
      db.run('DELETE FROM users WHERE id = ?', guest.id);
      audit(db, user.id, 'user.guest_merged', 'user', user.id);
    }
    if (!user) {
      const uid = id();
      const role = opts.verified && cfg.adminEmails.has(email) ? 'admin' : 'reader';
      db.run('INSERT INTO users (id, email, role, verified_at, password_hash, display_name, created_at) VALUES (?,?,?,?,?,?,?)', uid, email, role, opts.verified ? nowIso() : null, opts.passwordHash ?? null, opts.displayName ?? null, nowIso());
      user = { id: uid, role, status: 'active', verified_at: opts.verified ? nowIso() : null };
      audit(db, uid, 'user.created', 'user', uid, { role });
    } else if (opts.verified && !user.verified_at) {
      // Primeira comprovação de posse do e-mail: a senha e as sessões anteriores podem ser de quem cadastrou o
      // e-mail alheio sem comprová-lo. Apaga a senha, derruba as sessões e só então concede admin (uma única vez;
      // rebaixamentos manuais posteriores ficam valendo).
      const role = cfg.adminEmails.has(email) ? 'admin' : user.role;
      db.run('UPDATE users SET verified_at = ?, password_hash = NULL, role = ? WHERE id = ?', nowIso(), role, user.id);
      revokeAllSessions(db, user.id);
      audit(db, user.id, 'user.email_verified', 'user', user.id, { role });
      user = { ...user, role, verified_at: nowIso() };
    } else if (user.verified_at && user.role === 'reader' && cfg.adminEmails.has(email) && !wasAdmin(db, user.id)) {
      // E-mail já comprovado e listado em ADMIN_EMAILS: vira admin em qualquer forma de entrada (senha, Google, código).
      db.run("UPDATE users SET role = 'admin' WHERE id = ?", user.id);
      audit(db, user.id, 'user.role_changed', 'user', user.id, { role: 'admin', via: 'ADMIN_EMAILS' });
      user = { ...user, role: 'admin' };
    }
    if (user.status !== 'active') throw new AppError(403, 'account_disabled', 'Conta desativada. Fale com o suporte.');
    const token = randomToken();
    db.run(
      'INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at) VALUES (?,?,?,?,?,?)',
      id(), user.id, sha256(token), nowIso(), addDays(nowIso(), cfg.SESSION_DAYS), nowIso(),
    );
    return { token, userId: user.id };
}

export interface SessionUser { id: string; email: string; role: Role; sessionId: string; isGuest: boolean }

/** Acesso sem e-mail: conta de visitante com sessão própria. O "e-mail" é um marcador .invalid (domínio reservado, nunca recebe envio). */
// Vitrine (banco efêmero por instância): o token do visitante leva a própria prova, "g1.<uid>.<sid>.<exp>.<hmac>",
// e qualquer instância que o receba recria o visitante e a sessão localmente. Visitante não tem dado pessoal.
const guestSig = (cfg: Config, uid: string, sid: string, exp: number) => hmac(secretOf(cfg), `guest:${uid}.${sid}.${exp}`);
function insertGuest(db: Db, uid: string, sid: string, token: string, expiresAt: string) {
  db.run("INSERT OR IGNORE INTO users (id, email, role, is_guest, created_at) VALUES (?, ?, 'reader', 1, ?)", uid, `visitante-${uid}@visitante.invalid`, nowIso());
  db.run(
    `INSERT OR IGNORE INTO sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at)
     SELECT ?, id, ?, ?, ?, ? FROM users WHERE id = ? AND is_guest = 1 AND status = 'active'`,
    sid, sha256(token), nowIso(), expiresAt, nowIso(), uid,
  );
}

export function createGuest(db: Db, cfg: Config): { token: string; userId: string } {
  const uid = id();
  const sid = id();
  const expiresAt = addDays(nowIso(), cfg.SESSION_DAYS);
  const exp = Date.parse(expiresAt);
  const token = cfg.ephemeral ? `g1.${uid}.${sid}.${exp}.${guestSig(cfg, uid, sid, exp)}` : randomToken();
  db.tx(() => insertGuest(db, uid, sid, token, expiresAt));
  return { token, userId: uid };
}

export function userFromToken(db: Db, token: string | undefined, cfg?: Config): SessionUser | null {
  if (!token) return null;
  if (cfg?.ephemeral && token.startsWith('g1.')) {
    const parts = token.split('.');
    // Tokens antigos ainda valem onde a sessão original existe, sem recriação em outra instância.
    if (parts.length !== 4) {
      const [, uid, sid, expiry, sig] = parts;
      const exp = Number(expiry);
      if (parts.length !== 5 || !uid || !sid || !sig || !Number.isSafeInteger(exp) || exp > 8.64e15 ||
          exp <= Date.now() || !safeEqual(sig, guestSig(cfg, uid, sid, exp))) return null;
      db.tx(() => insertGuest(db, uid, sid, token, new Date(exp).toISOString()));
    }
  }
  const row = db.get<{ id: string; email: string; role: SessionUser['role']; sid: string; last_seen_at: string | null; is_guest: number; verified_at: string | null }>(
    `SELECT u.id, u.email, u.role, u.is_guest, u.verified_at, s.id AS sid, s.last_seen_at FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND u.status = 'active'`,
    sha256(token), nowIso(),
  );
  if (!row) return null;
  // Sessão já aberta de e-mail comprovado que entrou em ADMIN_EMAILS depois: promove sem exigir novo login.
  if (row.role === 'reader' && !row.is_guest && row.verified_at && cfg?.adminEmails.has(row.email.toLowerCase()) && !wasAdmin(db, row.id)) {
    db.run("UPDATE users SET role = 'admin' WHERE id = ?", row.id);
    audit(db, row.id, 'user.role_changed', 'user', row.id, { role: 'admin', via: 'ADMIN_EMAILS' });
    row.role = 'admin';
  }
  // Equipe sem e-mail comprovado não tem sessão válida (defesa em profundidade para promoções feitas direto no banco).
  if (row.role !== 'reader' && !row.verified_at) return null;
  if (row.role !== 'reader' && row.last_seen_at && Date.now() - Date.parse(row.last_seen_at) > STAFF_IDLE_DAYS * 86_400_000) {
    revokeSession(db, row.sid);
    return null;
  }
  if (!row.last_seen_at || Date.now() - Date.parse(row.last_seen_at) > 3_600_000) {
    db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', nowIso(), row.sid);
  }
  return { id: row.id, email: row.email, role: row.role, sessionId: row.sid, isGuest: row.is_guest === 1 };
}

export const revokeSession = (db: Db, sessionId: string) => db.run('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', nowIso(), sessionId);
export const revokeAllSessions = (db: Db, userId: string) => db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', nowIso(), userId);

/** Limpeza periódica (LGPD/minimização): desafios com mais de 30 dias, sessões vencidas ou revogadas, falhas antigas. */
export function purgeAuthData(db: Db, now = Date.now()) {
  const monthAgo = new Date(now - 30 * 86_400_000).toISOString();
  const nowS = new Date(now).toISOString();
  db.run('DELETE FROM auth_challenges WHERE created_at < ?', monthAgo);
  db.run('DELETE FROM password_resets WHERE created_at < ?', monthAgo);
  db.run('DELETE FROM sessions WHERE expires_at < ? OR revoked_at IS NOT NULL', nowS);
  db.run('DELETE FROM login_failures WHERE created_at < ?', new Date(now - 86_400_000).toISOString());
  db.run('DELETE FROM rate_limits WHERE expires_at <= ?', now);
}

/** E-mail transacional. 'console' = caixa postal local de desenvolvimento (bloqueado em produção). */
export async function sendMail(db: Db, cfg: Config, to: string, subject: string, body: string): Promise<void> {
  if (cfg.AUTH_EMAIL_PROVIDER === 'console') {
    db.run('INSERT INTO dev_outbox (id, to_email, subject, body, created_at) VALUES (?,?,?,?,?)', id(), to, subject, body, nowIso());
    return;
  }
  const res = await safeFetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.AUTH_EMAIL_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: cfg.AUTH_EMAIL_FROM, to, subject, text: body }),
  });
  if (!res.ok) throw new AppError(502, 'email_failed', 'Não foi possível enviar o e-mail agora. Tente novamente.');
}

// ---------- Recuperação de senha ----------
// Link com token aleatório (só o hash fica no banco), uso único, 30 min. A resposta é a mesma exista ou não a conta;
// quem não tem conta recebe um e-mail dizendo isso, para o tempo de resposta não revelar a existência.
const RESET_TTL_MIN = 30;
const MAX_RESETS_PER_USER_HOUR = 3;

export async function requestPasswordReset(db: Db, cfg: Config, email: string, send = sendMail): Promise<void> {
  if (!cfg.emailLogin || !cfg.APP_URL) throw new AppError(503, 'email_unavailable', 'A recuperação de senha por e-mail ainda não está disponível. Fale com o suporte.');
  const token = randomToken();
  const sent = db.tx(() => {
    const user = db.get<{ id: string }>("SELECT id FROM users WHERE email = ? AND is_guest = 0 AND status = 'active'", email);
    if (!user) return 'no_account' as const;
    const recent = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM password_resets WHERE user_id = ? AND created_at > ?', user.id, new Date(Date.now() - 3_600_000).toISOString())!;
    if (recent.n >= MAX_RESETS_PER_USER_HOUR) return 'capped' as const;
    // Um link novo invalida os anteriores.
    db.run('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL', nowIso(), user.id);
    db.run('INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at) VALUES (?,?,?,?,?)',
      id(), user.id, sha256(token), new Date(Date.now() + RESET_TTL_MIN * 60_000).toISOString(), nowIso());
    audit(db, user.id, 'user.password_reset_requested', 'user', user.id);
    return 'ok' as const;
  });
  if (sent === 'capped') return;
  if (sent === 'no_account') {
    await send(db, cfg, email, `Recuperação de senha no ${cfg.BRAND_NAME}`,
      `Alguém pediu para redefinir a senha deste e-mail no ${cfg.BRAND_NAME}, mas não há conta cadastrada com ele.\nSe foi você, crie a conta em ${cfg.APP_URL}/entrar.\nSe não foi, ignore este e-mail.`);
    return;
  }
  await send(db, cfg, email, `Redefinir sua senha no ${cfg.BRAND_NAME}`,
    `Para criar uma nova senha, abra o link abaixo:\n${cfg.APP_URL}/redefinir-senha?token=${token}\n\nO link vale por ${RESET_TTL_MIN} minutos e só pode ser usado uma vez.\nSe você não pediu, ignore este e-mail: sua senha continua a mesma.`);
}

/** Troca a senha com o token do link. Derruba todas as sessões da conta. */
export async function resetPassword(db: Db, token: string, password: string): Promise<void> {
  const passwordHash = await hashPassword(password);
  const ok = db.tx(() => {
    const row = db.get<{ user_id: string }>(
      'UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING user_id',
      nowIso(), sha256(token), nowIso(),
    );
    if (!row) return false;
    const u = db.get<{ email: string }>("SELECT email FROM users WHERE id = ? AND status = 'active'", row.user_id);
    if (!u) return false;
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', passwordHash, row.user_id);
    db.run('DELETE FROM login_failures WHERE email = ?', u.email);
    revokeAllSessions(db, row.user_id);
    audit(db, row.user_id, 'user.password_reset', 'user', row.user_id);
    return true;
  });
  if (!ok) throw new AppError(400, 'invalid_token', 'Este link expirou ou já foi usado. Peça um novo.');
}

// ---------- E-mail e senha ----------
// scrypt (N=16384, r=8, p=1) com sal aleatório de 16 bytes; formato "scrypt$<sal hex>$<hash hex>".
// Cadastro com senha não verifica o e-mail, por isso nunca concede papel de admin (só o login por código concede).
const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
// Assíncrono: scryptSync travaria o event loop de todas as requisições durante o cálculo.
export const hashPassword = async (pw: string) => {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${(await scryptAsync(pw, salt, 64)).toString('hex')}`;
};
const checkPassword = async (pw: string, stored: string | null) => {
  const [kind, salt, hash] = (stored ?? 'scrypt$00$00').split('$');
  const got = await scryptAsync(pw, Buffer.from(salt ?? '', 'hex'), 64); // calcula sempre, para não revelar pelo tempo se a conta existe
  const want = Buffer.from(hash ?? '', 'hex');
  return kind === 'scrypt' && want.length === got.length && timingSafeEqual(got, want) && !!stored;
};

export async function registerWithPassword(db: Db, cfg: Config, email: string, password: string, guestUserId?: string, displayName?: string) {
  const passwordHash = await hashPassword(password);
  return db.tx(() => {
    if (db.get('SELECT 1 FROM users WHERE email = ? AND is_guest = 0', email)) {
      throw new AppError(409, 'email_taken', 'Já existe uma conta com este e-mail. Use "Entrar".');
    }
    const r = signIn(db, cfg, email, guestUserId, { verified: false, passwordHash, displayName });
    audit(db, r.userId, 'user.password_registered', 'user', r.userId);
    return r;
  });
}

export async function loginWithPassword(db: Db, cfg: Config, email: string, password: string, guestUserId?: string) {
  const since = new Date(Date.now() - PASSWORD_FAILURE_WINDOW_MIN * 60_000).toISOString();
  // A reserva entra no teto antes do scrypt, inclusive entre instâncias.
  const attempt = db.get<{ rowid: number }>(
    `INSERT INTO login_failures (email, created_at) SELECT ?, ?
     WHERE (SELECT COUNT(*) FROM login_failures WHERE email = ? AND created_at > ?) < ?
     RETURNING rowid`,
    email, nowIso(), email, since, MAX_PASSWORD_FAILURES,
  );
  if (!attempt) throw new AppError(429, 'rate_limited', `Muitas tentativas para este e-mail. Aguarde ${PASSWORD_FAILURE_WINDOW_MIN} minutos.`);
  const candidate = db.get<{ id: string; password_hash: string | null }>('SELECT id, password_hash FROM users WHERE email = ? AND is_guest = 0', email);
  const matches = await checkPassword(password, candidate?.password_hash ?? null);
  const invalid = new AppError(401, 'invalid_credentials', 'E-mail ou senha incorretos.');
  if (!candidate || !matches) throw invalid;
  const session = db.tx(() => {
    // A credencial e a elegibilidade podem mudar durante o scrypt.
    const current = db.get<{ id: string; password_hash: string | null; role: string; verified_at: string | null }>(
      'SELECT id, password_hash, role, verified_at FROM users WHERE email = ? AND is_guest = 0', email,
    );
    if (!current || current.id !== candidate.id || current.password_hash !== candidate.password_hash) return null;
    if (current.role !== 'reader' && !current.verified_at) return null;
    const result = signIn(db, cfg, email, guestUserId, { verified: false });
    db.run('DELETE FROM login_failures WHERE email = ? AND rowid <= ?', email, attempt.rowid);
    return result;
  });
  if (!session) throw invalid;
  return session;
}
