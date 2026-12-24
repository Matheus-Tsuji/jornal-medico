import type { Db } from '../db/index.ts';
import { id, nowIso } from '../lib/util.ts';

/** Trilha de auditoria: ator, ação, alvo. Sem dados pessoais além do necessário. */
export function audit(db: Db, actorId: string | null, action: string, targetType: string | null, targetId: string | null, detail: Record<string, unknown> = {}) {
  db.run(
    'INSERT INTO audit_events (id, actor_id, action, target_type, target_id, detail, created_at) VALUES (?,?,?,?,?,?,?)',
    id(), actorId, action, targetType, targetId, JSON.stringify(detail), nowIso(),
  );
}

/** Flags com implementação real. As demais não podem ser ligadas (Regra 8), nem pela API nem pelo seed. */
export const IMPLEMENTED_FLAGS = ['real_content', 'ai_preview'];

/** Flag ligada para este leitor. Liberação parcial: o mesmo leitor cai sempre no mesmo grupo (hash do id). Sem leitor, só vale a 100%. */
export function flag(db: Db, key: string, userId?: string | null): boolean {
  const f = db.get<{ enabled: number; rollout_percent: number }>('SELECT enabled, rollout_percent FROM feature_flags WHERE key = ?', key);
  if (f?.enabled !== 1) return false;
  if (f.rollout_percent >= 100) return true;
  if (!userId || f.rollout_percent <= 0) return false;
  return bucket(`${key}:${userId}`) < f.rollout_percent;
}
export function bucket(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 100;
}

export function allFlags(db: Db): Record<string, boolean> {
  // Apelido obrigatório: no Turso a coluna `key` (palavra reservada) volta sem esse nome e as flags viravam "undefined".
  return Object.fromEntries(db.all<{ flag_key: string; enabled: number }>('SELECT key AS flag_key, enabled FROM feature_flags').map((r) => [r.flag_key, r.enabled === 1]));
}
