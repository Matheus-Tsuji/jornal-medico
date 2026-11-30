// Central de ajuda: solicitações com protocolo, conversa leitor ↔ equipe e pedidos do titular (LGPD).
import { randomBytes } from 'node:crypto';
import { SUPPORT_ATTACHMENT_MAX_BYTES, supportCategoryLabels, type SupportAttachmentDto, type SupportStatus, type SupportTicketDto } from '@jm/contracts';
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

export const attachments = (db: Db, ticketId: string): SupportAttachmentDto[] =>
  db.all<{ id: string; filename: string; mime: string; size_bytes: number; author: 'leitor' | 'equipe'; created_at: string }>(
    'SELECT id, filename, mime, size_bytes, author, created_at FROM support_attachments WHERE ticket_id = ? ORDER BY created_at, rowid', ticketId,
  ).map((a) => ({ id: a.id, filename: a.filename, mime: a.mime, sizeBytes: a.size_bytes, author: a.author, createdAt: a.created_at }));

const MAX_ATTACHMENTS_PER_TICKET = 5;
/** Anexo do leitor (dono) ou da equipe. Confere o tipo pelo conteúdo, não só pelo que o navegador declarou. */
export function addAttachment(db: Db, ticketId: string, viewer: { id: string; staff: boolean }, f: { filename: string; mime: string; dataBase64: string }): SupportAttachmentDto {
  const r = db.get<{ user_id: string | null; status: string }>('SELECT user_id, status FROM support_tickets WHERE id = ?', ticketId);
  if (!r || (!viewer.staff && r.user_id !== viewer.id)) throw new AppError(404, 'not_found', 'Solicitação não encontrada.');
  if (r.status === 'encerrada') throw new AppError(409, 'closed', 'Esta solicitação foi encerrada.');
  const buf = Buffer.from(f.dataBase64, 'base64');
  if (buf.length === 0 || buf.length > SUPPORT_ATTACHMENT_MAX_BYTES) throw new AppError(413, 'too_large', 'O arquivo pode ter no máximo 2 MB.');
  if (sniffMime(buf) !== f.mime) throw new AppError(400, 'bad_file', 'O arquivo não corresponde ao tipo informado (PNG, JPEG, WebP ou PDF).');
  const n = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM support_attachments WHERE ticket_id = ?', ticketId)!.n;
  if (n >= MAX_ATTACHMENTS_PER_TICKET) throw new AppError(409, 'too_many', `Cada solicitação aceita até ${MAX_ATTACHMENTS_PER_TICKET} anexos.`);
  const aid = id();
  const now = nowIso();
  const filename = f.filename.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120);
  db.run('INSERT INTO support_attachments (id, ticket_id, filename, mime, size_bytes, data_base64, author, created_at) VALUES (?,?,?,?,?,?,?,?)',
    aid, ticketId, filename, f.mime, buf.length, buf.toString('base64'), viewer.staff ? 'equipe' : 'leitor', now);
  db.run('UPDATE support_tickets SET updated_at = ? WHERE id = ?', now, ticketId);
  return { id: aid, filename, mime: f.mime, sizeBytes: buf.length, author: viewer.staff ? 'equipe' : 'leitor', createdAt: now };
}

export function readAttachment(db: Db, attachmentId: string, viewer: { id: string; staff: boolean }) {
  const a = db.get<{ filename: string; mime: string; data_base64: string; user_id: string | null }>(
    'SELECT a.filename, a.mime, a.data_base64, t.user_id FROM support_attachments a JOIN support_tickets t ON t.id = a.ticket_id WHERE a.id = ?', attachmentId,
  );
  if (!a || (!viewer.staff && a.user_id !== viewer.id)) throw new AppError(404, 'not_found', 'Anexo não encontrado.');
  return { filename: a.filename, mime: a.mime, data: Buffer.from(a.data_base64, 'base64') };
}

/** Assinatura dos primeiros bytes: PNG, JPEG, WebP ou PDF. */
export function sniffMime(b: Buffer): string | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.length >= 5 && b.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

export const listMine = (db: Db, userId: string) =>
  db.all('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100', userId).map(dto);

/** Dono ou equipe; para os outros, 404 (não revela que o protocolo existe). */
export function getTicket(db: Db, ticketId: string, viewer: { id: string; staff: boolean }): SupportTicketDto & { name?: string; email?: string; errorCode?: string | null; page?: string | null; techInfo?: unknown } {
  const r = db.get('SELECT * FROM support_tickets WHERE id = ?', ticketId);
  if (!r || (!viewer.staff && r.user_id !== viewer.id)) throw new AppError(404, 'not_found', 'Solicitação não encontrada.');
  const base = { ...dto(r), messages: messages(db, ticketId), attachments: attachments(db, ticketId) };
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
