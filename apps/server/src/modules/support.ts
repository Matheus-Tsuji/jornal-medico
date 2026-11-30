// Central de ajuda: solicitações com protocolo, conversa leitor ↔ equipe e pedidos do titular (LGPD).
import { randomBytes } from 'node:crypto';
import { supportCategoryLabels, type SupportStatus, type SupportTicketDto } from '@jm/contracts';
import type { Config } from '../config.ts';
import type { Db } from '../db/index.ts';
import { AppError, id, nowIso } from '../lib/util.ts';
import { sendMail } from './auth.ts';
import { audit } from './audit.ts';

const LGPD_LABELS: Record<string, string> = {
  acesso: 'Acessar meus dados', correcao: 'Corrigir dados', exclusao: 'Excluir minha conta e dados',
  portabilidade: 'Portabilidade', revogacao: 'Revogar consentimento', compartilhamento: 'Saber com quem compartilhamos',
};

/** "IND-20261130-K7Q2M": data + 5 caracteres sem ambiguidade (sem 0/O, 1/I). */
function newProtocol(db: Db): string {
  const day = nowIso().slice(0, 10).replace(/-/g, '');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const p = `IND-${day}-${[...randomBytes(5)].map((b) => alphabet[b % alphabet.length]).join('')}`;
    if (!db.get('SELECT 1 FROM support_tickets WHERE protocol = ?', p)) return p;
  }
}

interface NewTicket {
  userId: string; name: string; email: string; kind: string; category: keyof typeof supportCategoryLabels; lgpdKind?: string | null;
  subject: string; body: string; errorCode?: string | null; page?: string | null; techInfo?: unknown;
}

export async function createTicket(db: Db, cfg: Config, t: NewTicket): Promise<{ id: string; protocol: string }> {
  const tid = id();
  const protocol = db.tx(() => {
    const p = newProtocol(db);
    const now = nowIso();
    db.run(
      `INSERT INTO support_tickets (id, protocol, user_id, name, email, kind, category, lgpd_kind, subject, error_code, page, tech_info, status, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'aberta',?,?)`,
      tid, p, t.userId, t.name, t.email, t.kind, t.category, t.lgpdKind ?? null, t.subject, t.errorCode ?? null, t.page ?? null,
      t.techInfo ? JSON.stringify(t.techInfo) : null, now, now,
    );
    db.run("INSERT INTO support_messages (id, ticket_id, author, author_id, body, created_at) VALUES (?,?,'leitor',?,?,?)", id(), tid, t.userId, t.body, now);
    return p;
  });
  // A cópia por e-mail não pode derrubar a solicitação já registrada.
  await sendMail(db, cfg, t.email, `Protocolo ${protocol}: recebemos sua solicitação`,
    `Recebemos sua solicitação "${t.subject}".\nProtocolo: ${protocol}\nVocê acompanha e responde em ${cfg.APP_URL ?? ''}/ajuda/solicitacoes.\nNão responda a este e-mail com dados de pacientes.`).catch(() => {});
  return { id: tid, protocol };
}

export const lgpdSubject = (kind: string) => `Pedido LGPD: ${LGPD_LABELS[kind] ?? kind}`;

const dto = (r: Record<string, unknown>): SupportTicketDto => ({
  id: r.id as string, protocol: r.protocol as string, kind: r.kind as string, category: r.category as SupportTicketDto['category'],
  lgpdKind: (r.lgpd_kind as string) ?? null, subject: r.subject as string, status: r.status as SupportStatus,
  rating: (r.rating as number) ?? null, createdAt: r.created_at as string, updatedAt: r.updated_at as string,
});

const messages = (db: Db, ticketId: string) =>
  db.all<{ author: 'leitor' | 'equipe'; body: string; created_at: string }>('SELECT author, body, created_at FROM support_messages WHERE ticket_id = ? ORDER BY created_at, rowid', ticketId)
    .map((m) => ({ author: m.author, body: m.body, createdAt: m.created_at }));

export const listMine = (db: Db, userId: string) =>
  db.all('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100', userId).map(dto);

/** Dono ou equipe; para os outros, 404 (não revela que o protocolo existe). */
export function getTicket(db: Db, ticketId: string, viewer: { id: string; staff: boolean }): SupportTicketDto & { name?: string; email?: string; errorCode?: string | null; page?: string | null; techInfo?: unknown } {
  const r = db.get('SELECT * FROM support_tickets WHERE id = ?', ticketId);
  if (!r || (!viewer.staff && r.user_id !== viewer.id)) throw new AppError(404, 'not_found', 'Solicitação não encontrada.');
  const base = { ...dto(r), messages: messages(db, ticketId) };
  return viewer.staff
    ? { ...base, name: r.name as string, email: r.email as string, errorCode: (r.error_code as string) ?? null, page: (r.page as string) ?? null, techInfo: r.tech_info ? JSON.parse(r.tech_info as string) : null }
    : base;
}

export function readerReply(db: Db, ticketId: string, userId: string, body: string) {
  db.tx(() => {
    const r = db.get<{ user_id: string; status: string }>('SELECT user_id, status FROM support_tickets WHERE id = ?', ticketId);
    if (!r || r.user_id !== userId) throw new AppError(404, 'not_found', 'Solicitação não encontrada.');
    if (r.status === 'encerrada') throw new AppError(409, 'closed', 'Esta solicitação foi encerrada. Abra uma nova, se precisar.');
    const now = nowIso();
    db.run("INSERT INTO support_messages (id, ticket_id, author, author_id, body, created_at) VALUES (?,?,'leitor',?,?,?)", id(), ticketId, userId, body, now);
    db.run("UPDATE support_tickets SET status = 'em_andamento', updated_at = ? WHERE id = ?", now, ticketId);
  });
}

export function readerClose(db: Db, ticketId: string, userId: string, rating: number | null) {
  const r = db.run("UPDATE support_tickets SET status = 'encerrada', rating = COALESCE(?, rating), updated_at = ? WHERE id = ? AND user_id = ?", rating, nowIso(), ticketId, userId);
  if (!r.changes) throw new AppError(404, 'not_found', 'Solicitação não encontrada.');
}

export const staffList = (db: Db, status?: string) =>
  db.all(`SELECT * FROM support_tickets ${status ? 'WHERE status = ?' : "WHERE status <> 'encerrada'"} ORDER BY updated_at DESC LIMIT 200`, ...(status ? [status] : []))
    .map((r) => ({ ...dto(r), name: r.name as string, email: r.email as string }));

/** Resposta da equipe: a solicitação passa a aguardar o leitor, que recebe um aviso por e-mail (sem o conteúdo). */
export async function staffReply(db: Db, cfg: Config, ticketId: string, staffId: string, body: string, status: SupportStatus = 'aguardando_voce') {
  const t = db.tx(() => {
    const r = db.get<{ email: string; protocol: string; status: string }>('SELECT email, protocol, status FROM support_tickets WHERE id = ?', ticketId);
    if (!r) throw new AppError(404, 'not_found', 'Solicitação não encontrada.');
    const now = nowIso();
    db.run("INSERT INTO support_messages (id, ticket_id, author, author_id, body, created_at) VALUES (?,?,'equipe',?,?,?)", id(), ticketId, staffId, body, now);
    db.run('UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?', status, now, ticketId);
    audit(db, staffId, 'support.reply', 'support_ticket', ticketId, { status });
    return r;
  });
  await sendMail(db, cfg, t.email, `Protocolo ${t.protocol}: nova resposta da equipe`,
    `A equipe respondeu à sua solicitação ${t.protocol}. Leia e responda em ${cfg.APP_URL ?? ''}/ajuda/solicitacoes.`).catch(() => {});
}

export function staffSetStatus(db: Db, ticketId: string, staffId: string, status: SupportStatus) {
  const r = db.run('UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?', status, nowIso(), ticketId);
  if (!r.changes) throw new AppError(404, 'not_found', 'Solicitação não encontrada.');
  audit(db, staffId, 'support.status', 'support_ticket', ticketId, { status });
}
