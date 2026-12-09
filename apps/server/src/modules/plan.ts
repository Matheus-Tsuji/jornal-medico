// Regras dos planos (Matheus, 2026-12-04). Grátis: feed, busca, 5 artigos completos por dia, 20 salvos.
// Pro (assinatura ativa) e equipe: tudo, sem limite. A regra vale sempre; a UI só mostra o aviso.
import type { Config } from '../config.ts';
import type { Db } from '../db/index.ts';
import { AppError, localDate, nowIso } from '../lib/util.ts';
import { entitled } from './billing.ts';

export const FREE_DAILY_READS = 5;
export const FREE_SAVES = 20;

type U = { id: string; role: string; isGuest?: boolean } | null | undefined;

export const isPro = (db: Db, cfg: Config, u: U) => !!u && !u.isGuest && (cfg.PRO_FOR_ALL || entitled(db, cfg, u));

export function requirePro(db: Db, cfg: Config, u: U, message: string) {
  if (!u || u.isGuest) throw new AppError(401, 'unauthenticated', 'Entre na sua conta.');
  if (!isPro(db, cfg, u)) throw new AppError(403, 'pro_only', message);
}

/** Abre (e conta) a leitura completa de um artigo. Reabrir o mesmo artigo no dia não gasta outra leitura. */
export function readAccess(db: Db, cfg: Config, u: U, articleId: string, count = true): { locked: boolean; lockReason: 'guest' | 'daily_limit' | null; freeReadsLeft: number | null } {
  if (isPro(db, cfg, u)) return { locked: false, lockReason: null, freeReadsLeft: null };
  if (!u || u.isGuest) return { locked: true, lockReason: 'guest', freeReadsLeft: null };
  const day = localDate(cfg.APP_TIMEZONE);
  const used = () => db.get<{ n: number }>('SELECT COUNT(*) AS n FROM daily_reads WHERE user_id = ? AND day = ?', u.id, day)!.n;
  const seen = !!db.get('SELECT 1 FROM daily_reads WHERE user_id = ? AND day = ? AND article_id = ?', u.id, day, articleId);
  if (!seen) {
    if (used() >= FREE_DAILY_READS) return { locked: true, lockReason: 'daily_limit', freeReadsLeft: 0 };
    if (count) db.run('INSERT OR IGNORE INTO daily_reads (user_id, day, article_id, created_at) VALUES (?,?,?,?)', u.id, day, articleId, nowIso());
  }
  return { locked: false, lockReason: null, freeReadsLeft: Math.max(0, FREE_DAILY_READS - used()) };
}

export function planStatus(db: Db, cfg: Config, u: U) {
  const pro = isPro(db, cfg, u);
  const day = localDate(cfg.APP_TIMEZONE);
  const reads = u ? db.get<{ n: number }>('SELECT COUNT(*) AS n FROM daily_reads WHERE user_id = ? AND day = ?', u.id, day)!.n : 0;
  const saves = u ? db.get<{ n: number }>('SELECT COUNT(*) AS n FROM bookmarks WHERE user_id = ?', u.id)!.n : 0;
  return { plan: pro ? 'pro' : 'gratis', readsToday: reads, readsLimit: pro ? null : FREE_DAILY_READS, saves, savesLimit: pro ? null : FREE_SAVES } as const;
}
