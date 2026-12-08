// Recebimento de lotes de agentes externos (Dot, ChatGPT agendado) — prompt INDI v3.1 §9–10.
// Regras: o remetente é o usuário autenticado (o campo `agent` do corpo é só proveniência); envelope inválido é recusado
// inteiro e sem efeito; com envelope válido, cada item ganha um resultado no recibo, gravado ANTES de responder.
// "Recebido" não é processado nem publicado: nada aqui cria artigo, análise, ativa fonte ou avança checkpoint.
// Conteúdo do lote é dado não confiável: nunca é buscado (URLs não são acessadas), executado ou repassado à IA aqui.
import { INTAKE_SCHEMA_VERSION, intakeEnvelopeSchema, intakeItemSchema, intakeItemStatuses, type IntakeItem, type IntakeReceipt } from '@jm/contracts';
import type { Db } from '../db/index.ts';
import { looksLikeInjection } from '../ai/validator.ts';
import { AppError, id, normalizeDoi, nowIso, sha256 } from '../lib/util.ts';
import { audit } from './audit.ts';

type Status = IntakeReceipt['items'][number]['status'];

/** Serialização canônica (chaves ordenadas, sem espaços): o hash confirma os bytes normalizados, não a verdade nem o remetente. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonicalJson((v as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

const issues = (e: { issues: { path: PropertyKey[]; message: string }[] }) => e.issues.slice(0, 5).map((i) => `${i.path.map(String).join('.') || '(raiz)'}: ${i.message}`);

export function receiveBatch(db: Db, sender: { id: string }, raw: unknown): IntakeReceipt {
  // Versão primeiro, com erro legível: versão desconhecida nunca é "adivinhada".
  const version = (raw as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (version !== INTAKE_SCHEMA_VERSION) {
    throw new AppError(400, 'unsupported_schema_version', `schemaVersion ${JSON.stringify(version ?? null).slice(0, 40)} não suportada; use "${INTAKE_SCHEMA_VERSION}".`);
  }
  const env = intakeEnvelopeSchema.safeParse(raw);
  if (!env.success) throw new AppError(400, 'invalid_envelope', `Lote recusado inteiro, sem efeito: ${issues(env.error).join('; ')}`);
  const b = env.data;
  const contentHash = sha256(canonicalJson(raw));

  // Idempotência no escopo do remetente autenticado: mesmo lote → mesmo recibo; mesmo id com outro conteúdo → conflito.
  const prior = db.get<{ content_hash: string; receipt: string }>('SELECT content_hash, receipt FROM intake_batches WHERE sender_id = ? AND batch_id = ?', sender.id, b.batchId);
  if (prior) {
    if (prior.content_hash !== contentHash) throw new AppError(409, 'batch_conflict', `O lote ${b.batchId} já foi recebido com outro conteúdo. Use um batchId novo.`);
    return { ...(JSON.parse(prior.receipt) as IntakeReceipt), replayed: true };
  }

  const source = db.get<{ status: string; enabled: number }>('SELECT status, enabled FROM sources WHERE slug = ?', b.assignment.sourceSlug);
  const homologated = !!source && source.status === 'active' && source.enabled === 1;
  const receiptId = id();
  const now = nowIso();
  const seen = new Set<string>();
  const rows: { item: IntakeItem | null; itemId: string; hash: string | null; status: Status; reasons: string[]; doi: string | null; canonical?: string }[] = [];

  for (const entry of b.items) {
    const rawId = (entry as { itemId?: unknown } | null)?.itemId;
    const itemId = typeof rawId === 'string' ? rawId.slice(0, 128) : '?';
    const p = intakeItemSchema.safeParse(entry);
    if (!p.success) { rows.push({ item: null, itemId, hash: null, status: 'rejected', reasons: issues(p.error), doi: null }); continue; }
    const it = p.data;
    const hash = sha256(canonicalJson(it));
    const doi = it.identifiers.doi ? normalizeDoi(it.identifiers.doi) : null;
    const reject = (reason: string) => rows.push({ item: it, itemId: it.itemId, hash, status: 'rejected', reasons: [reason], doi });
    if (seen.has(it.itemId)) { reject('itemId repetido dentro do lote.'); continue; }
    seen.add(it.itemId);
    if (it.identifiers.doi && !doi) { reject('DOI em formato inválido.'); continue; }
    const a = b.assignment;
    if (it.sourceSlug !== a.sourceSlug || it.channel !== a.channel || it.category !== a.category || it.queryVersion !== a.queryVersion) {
      reject('Item fora da atribuição do lote (fonte, canal, categoria ou versão da consulta).'); continue;
    }
    const reasons: string[] = [];
    const text = [it.title, it.content.abstract ?? '', it.content.summary ?? ''].join('\n');
    if (looksLikeInjection(text)) reasons.push('Texto com instruções embutidas: tratado só como dado (possible_prompt_injection).');
    if (it.license) reasons.push('Licença declarada pelo agente: pendente de verificação no servidor.');

    // Mesmo item já recebido deste remetente (outro lote): igual → duplicata; diferente → conflito, sem sobrescrever.
    const before = db.get<{ content_hash: string }>(
      "SELECT content_hash FROM intake_items WHERE sender_id = ? AND item_id = ? AND status IN ('received','pending_homologation','duplicate') ORDER BY created_at LIMIT 1",
      sender.id, it.itemId,
    );
    if (before) {
      rows.push(before.content_hash === hash
        ? { item: it, itemId: it.itemId, hash, status: 'duplicate', reasons: [...reasons, 'Mesmo item e conteúdo já recebidos.'], doi }
        : { item: it, itemId: it.itemId, hash, status: 'conflict', reasons: [...reasons, 'Mesmo itemId já recebido com outro conteúdo: nada foi sobrescrito.'], doi });
      continue;
    }
    // Mesmo trabalho por outra fonte/agente: um registro canônico; esta proveniência fica guardada no item.
    const art = (doi && db.get<{ id: string }>('SELECT id FROM articles WHERE doi = ?', doi))
      || (it.identifiers.pmid && db.get<{ id: string }>('SELECT id FROM articles WHERE pmid = ?', it.identifiers.pmid))
      || (it.identifiers.pmcid && db.get<{ id: string }>('SELECT id FROM articles WHERE upper(pmcid) = ?', it.identifiers.pmcid.toUpperCase()))
      || undefined;
    if (art) { rows.push({ item: it, itemId: it.itemId, hash, status: 'duplicate', reasons: [...reasons, 'Já existe no acervo (mesmo identificador).'], doi, canonical: art.id }); continue; }
    if (!homologated) {
      rows.push({ item: it, itemId: it.itemId, hash, status: 'pending_homologation', reasons: [...reasons, `Fonte "${a.sourceSlug}" não homologada/ativa: item guardado, nenhuma operação liberada.`], doi });
      continue;
    }
    rows.push({ item: it, itemId: it.itemId, hash, status: 'received', reasons, doi });
  }

  const counts = Object.fromEntries(intakeItemStatuses.map((s) => [s, 0])) as IntakeReceipt['counts'];
  for (const r of rows) counts[r.status]++;
  const receipt: IntakeReceipt = {
    schemaVersion: INTAKE_SCHEMA_VERSION, batchId: b.batchId, receiptId, receivedAt: now, replayed: false,
    checkpoint: b.checkpoint ? 'proposed' : 'none', counts,
    items: rows.map((r) => ({ itemId: r.itemId, status: r.status, reasons: r.reasons, ...(r.canonical ? { canonicalArticleId: r.canonical } : {}) })),
  };

  // Recibo só depois da gravação durável (uma transação: ou fica tudo, ou nada).
  try {
    db.tx(() => {
      db.run(
        `INSERT INTO intake_batches (id, sender_id, batch_id, declared_agent, schema_version, run_id, operation, catalog_version, assignment, content_hash, checkpoint, receipt, received_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        receiptId, sender.id, b.batchId, b.agent, b.schemaVersion, b.runId, b.operation, b.catalogVersion, JSON.stringify(b.assignment), contentHash,
        b.checkpoint ? JSON.stringify(b.checkpoint) : null, JSON.stringify(receipt), now,
      );
      rows.forEach((r, ord) => db.run(
        `INSERT INTO intake_items (id, batch_ref, sender_id, item_id, ord, content_hash, status, reasons, source_slug, category, doi, pmid, pmcid, canonical_article_id, payload, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id(), receiptId, sender.id, r.itemId, ord, r.hash, r.status, JSON.stringify(r.reasons), r.item?.sourceSlug ?? null, r.item?.category ?? null,
        r.doi, r.item?.identifiers.pmid ?? null, r.item?.identifiers.pmcid?.toUpperCase() ?? null, r.canonical ?? null, r.item ? JSON.stringify(r.item) : null, now,
      ));
      audit(db, sender.id, 'intake.batch_received', 'intake_batch', receiptId, { batchId: b.batchId, agent: b.agent, counts });
    });
  } catch (e) {
    // Corrida com o mesmo lote em outro processo: a restrição única decide; quem perdeu devolve o recibo de quem ganhou.
    if (/UNIQUE/i.test((e as Error).message)) return receiveBatch(db, sender, raw);
    throw e;
  }
  return receipt;
}

/** Consulta do estado de um lote. Escopo do remetente: ninguém lê o recibo de outro (sem IDOR). */
export function getReceipt(db: Db, sender: { id: string }, batchId: string): IntakeReceipt {
  const r = db.get<{ receipt: string }>('SELECT receipt FROM intake_batches WHERE sender_id = ? AND batch_id = ?', sender.id, batchId);
  if (!r) throw new AppError(404, 'not_found', 'Lote não encontrado.');
  return JSON.parse(r.receipt) as IntakeReceipt;
}
