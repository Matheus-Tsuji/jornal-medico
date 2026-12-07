// Painel editorial interno. A UI esconde o que não cabe ao papel, mas quem decide é o servidor.
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { ChevronDown, ChevronUp, Lock, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supportCategoryLabels, supportStatusLabels, type AiAnalysis, type ArticleCard, type SupportStatus, type SupportTicketDto } from '@jm/contracts';
import { Messages, StatusChip } from '../components/SupportThread';
import { api, ApiError, fmtBRL, fmtDateTime, useMe } from '../lib/api';
import { Empty, ErrorState, Loading } from '../components/ui';
import { CongressActions, Congresses, EditionCalendar, Integrity, IntegrityActions, Library, ArticleDetail, Investigation, Sources, PipelineStrip, AiOverview, Topics, Accounts, AccountDetail, Finance, Audit, Integrations, SecurityLgpd, Analytics, GeneralSettings, Marketing, Newsletter, TeamTabs, SourceDetail, AiTabs, LibraryActions, ReviewActions, ReviewQueue, Interactive } from './AdminEditorial';
import AdminOverview, { OverviewHeaderActions } from './AdminOverview';
import Evaluations from './AdminEvaluations';
import { Account, AdminShell, findItem, Soon, Subscriptions, Team, toast, Transactions } from './AdminShell';

type Row = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

function useAdmin<T>(path: string, key: unknown[] = []) {
  return useQuery({ queryKey: ['admin', path, ...key], queryFn: () => api<T>(path) });
}

const PT: Record<string, string> = {
  in_review: 'Em revisão', blocked: 'Bloqueada', published: 'Publicada', rejected: 'Rejeitada', superseded: 'Substituída', demo: 'Demonstração',
  draft: 'Rascunho', queued: 'Na fila', running: 'Rodando', failed: 'Falhou', done: 'Concluído', succeeded: 'Concluído', ok: 'Funcionando', error: 'Com erro',
  open: 'Aberto', resolved: 'Resolvido', dismissed: 'Descartado', visible: 'Visível', hidden: 'Oculto', active: 'Ativo', disabled: 'Desativado',
  admin: 'Administrador', editor: 'Editor', reader: 'Leitor', aberta: 'Aberta', respondida: 'Respondida', encerrada: 'Encerrada',
  discover: 'Descoberta', analyze: 'Análise', monitor: 'Monitoramento', compose: 'Montagem da edição', approve: 'Aprovou', request_changes: 'Pediu ajustes', reject: 'Rejeitou',
};
const pt = (v: unknown) => (typeof v === 'string' && PT[v]) || s(v);
const ENUM_COLS = new Set(['status', 'type', 'kind', 'role', 'decision', 'state']);

function Table({ rows, cols }: { rows: Row[]; cols: [string, string, ((r: Row) => React.ReactNode)?][] }) {
  if (!rows.length) return <p className="text-muted">Nada por aqui.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="tnum w-full min-w-[640px] border-collapse text-left text-sm">
        <thead><tr className="border-b-2 border-ink">{cols.map(([k, l]) => <th key={k} scope="col" className="py-2 pr-3">{l}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={String(r.id ?? r.key ?? i)} className="border-b border-line align-top">
              {cols.map(([k, , f]) => <td key={k} className="max-w-[28rem] py-2 pr-3 break-words">{f ? f(r) : ENUM_COLS.has(k) ? pt(r[k]) : s(r[k])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


type Check = 'ok' | 'diff' | 'none';
const CHECK: Record<Check, [string, string]> = { ok: ['Confere', 'bg-success-soft text-success'], diff: ['Divergente', 'bg-primary-soft text-primary'], none: ['Não conferido', 'bg-[#EAE3D4] text-muted'] };
const DECISIONS = [['approve', 'Aprovar', 'Publica esta versão da análise.'], ['request_changes', 'Solicitar correção', 'Volta para edição com os pontos marcados.'], ['reject', 'Rejeitar', 'Sai do fluxo. O artigo fica na biblioteca como rejeitado.'], ['block', 'Bloquear publicação', 'Ainda não implementado no servidor.']] as const;

function ReviewDetail({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useAdmin<{ analysis: Row & { payload: AiAnalysis; validation: string[] }; results: Row[]; claims: Row[]; article: Row & { authors: string[]; publication_types: string[] }; sources: Row[]; reviews: Row[]; versions: Row[] }>(`/admin/reviews/${id}`);
  const [just, setJust] = useState('');
  const [score, setScore] = useState(0);
  const [edits, setEdits] = useState<{ editorialHeadline?: string; summary?: string; inShort?: string }>({});
  const [marks, setMarks] = useState<Record<string, Check>>({});
  const [filter, setFilter] = useState<'all' | 'diff' | 'none'>('all');
  const [view, setView] = useState<'tabela' | 'texto'>('tabela');
  const [choice, setChoice] = useState<string>('');
  const [editing, setEditing] = useState(false);
  const decide = useMutation({
    mutationFn: (decision: string) => api(`/admin/reviews/${id}/decision`, { method: 'POST', body: { decision, justification: just, ...(score ? { qualityScore: score } : {}), ...(Object.keys(edits).length ? { edits } : {}) } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const { analysis: a, article, results, sources, reviews } = q.data!;
  const p = a.payload;
  const reviewable = ['in_review', 'blocked'].includes(a.status as string);
  const dash = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));
  // "Na fonte original": metadados coletados e trechos citados; "No texto": o que a IA escreveu. Sem comparação automática: o editor marca.
  const items: [string, unknown, unknown][] = [
    ['Título', article.original_title, p.editorialHeadline], ['Autores', article.authors.join(', '), null], ['DOI e PMID', `${dash(article.doi)} · ${dash(article.pmid)}`, null],
    ['Revista', article.journal, null], ['Desenho', article.publication_types.join(', '), p.studyDesign], ['Objetivo', null, p.objective],
    ['População', null, p.population?.description], ['Tamanho amostral', null, p.population?.sampleSize],
    ...results.map((r, i): [string, unknown, unknown] => [`Resultado ${i + 1}: ${dash(r.outcome)}`, r.evidence_quote, [r.measure, r.estimate_raw, r.ci_raw && `IC ${r.ci_raw}`, r.p_raw && `p ${r.p_raw}`].filter(Boolean).join(' · ')]),
    ['Limitações', null, p.limitations.join('; ')], ['Conclusão', null, p.clinicalImplications], ['Financiamento', null, p.funding], ['Conflitos de interesse', null, p.conflictsOfInterest],
    ['Direitos de uso', sources[0]?.license, null],
  ];
  const st = (k: string): Check => marks[k] ?? 'none';
  const n = { all: items.length, diff: items.filter(([k]) => st(k) === 'diff').length, none: items.filter(([k]) => st(k) === 'none').length };
  const shown = items.filter(([k]) => filter === 'all' || st(k) === filter);
  const cycle = (k: string) => setMarks({ ...marks, [k]: ({ none: 'ok', ok: 'diff', diff: 'none' } as const)[st(k)] });
  const seg = (on: boolean) => `rounded-md px-3 py-1.5 text-sm ${on ? 'bg-surface font-semibold shadow-sm' : 'text-muted'}`;
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <Link to="/admin/revisao" className="text-sm text-muted no-underline hover:text-ink">← Revisão médica</Link>
          <h2 className="m-0 max-w-[760px] font-serif text-[28px] leading-tight font-semibold">{p.editorialHeadline ?? s(article.original_title)}</h2>
          <p className="m-0 text-sm text-muted">{[p.studyDesign, s(article.journal), `versão ${s(a.version)}`, s(a.status), article.is_demo ? 'artigo fictício' : null].filter(Boolean).join(' · ')}{article.retraction_status !== 'none' && <strong className="text-danger"> · {s(article.retraction_status)}</strong>}</p>
        </div>
        {reviewable && <Forward id={id} />}
      </div>
      <div className="flex gap-3 rounded-xl bg-[#EAE3D4] px-5 py-4 text-sm">
        <span aria-hidden>ⓘ</span>
        <div><strong>Rascunho gerado por IA · modelo {s(a.model)} · prompt {s(a.prompt_version)}</strong><p className="m-0 text-muted">Confira cada item com a fonte. {a.validation.length > 0 && `Validadores: ${a.validation.join('; ')}.`} {p.reviewFlags.length > 0 && `Sinalizações: ${p.reviewFlags.join(', ')}.`}</p></div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="flex gap-1 rounded-lg bg-[#EAE3D4] p-1">
          {([['all', 'Todos os itens'], ['diff', 'Divergentes'], ['none', 'Não conferidos']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={filter === k} type="button" className={seg(filter === k)} onClick={() => setFilter(k)}>{l} <span className="text-muted">{n[k]}</span></button>)}
        </div>
        <div className="flex gap-1 rounded-lg bg-[#EAE3D4] p-1">
          <button type="button" className={seg(view === 'tabela')} onClick={() => setView('tabela')}>Tabela</button>
          <button type="button" className={seg(view === 'texto')} onClick={() => setView('texto')}>Texto lado a lado</button>
        </div>
      </div>
      {view === 'tabela' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line text-left text-xs text-muted">{['Item conferido', 'Na fonte original', 'No texto do Index Discovery', 'Conferência'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
            <tbody>{shown.map(([k, src, ours]) => (
              <tr key={k} className={`border-b border-line align-top ${st(k) === 'diff' ? 'bg-primary-soft/60' : ''}`}>
                <td className="py-2.5 pr-4 font-semibold">{k}</td><td className="py-2.5 pr-4">{dash(src)}</td>
                <td className={`py-2.5 pr-4 ${st(k) === 'diff' ? 'font-semibold text-primary' : ''}`}>{dash(ours)}</td>
                <td className="py-2.5"><button type="button" title="Clique para marcar" onClick={() => cycle(k)} className={`rounded-full px-2 py-0.5 text-xs font-medium ${CHECK[st(k)][1]}`}>{CHECK[st(k)][0]}</button></td>
              </tr>
            ))}</tbody>
          </table>
          <p className="m-0 mt-2 text-xs text-muted">A conferência é marcada por você e ainda não fica salva no servidor [PENDENTE].</p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-line bg-surface p-5"><h3 className="m-0 mb-2 font-serif text-lg">Fonte original</h3>
            {sources.length ? sources.map((src) => <div key={s(src.external_id)} className="text-sm"><p className="m-0 text-xs text-muted">ID {s(src.external_id)} · licença {s(src.license)} · obtido {fmtDateTime(src.retrieved_at as string)}</p><p className="mt-2 font-serif text-[15px] leading-relaxed whitespace-pre-wrap">{s(src.abstract_text)}</p></div>) : <p className="text-sm text-muted">Sem material de origem.</p>}
          </section>
          <section className="rounded-xl border border-line bg-surface p-5"><h3 className="m-0 mb-2 font-serif text-lg">Texto do Index Discovery</h3>
            {[p.inShort, p.summary, p.plainResult, p.clinicalImplications].filter(Boolean).map((t, i) => <p key={i} className="mt-0 font-serif text-[15px] leading-relaxed">{t}</p>)}
          </section>
        </div>
      )}
      <div className="grid gap-8 lg:grid-cols-2">
        <section className="grid content-start gap-3">
          <ReviewChecklist id={id} editable={reviewable} />
        </section>
        {reviewable ? (
          <form className="grid content-start gap-3" onSubmit={(e) => { e.preventDefault(); if (choice && choice !== 'block') decide.mutate(choice); }}>
            <div className="flex items-end justify-between border-b border-ink pb-2"><h3 className="m-0 font-serif text-[22px] font-semibold">Decisão</h3><span className="text-xs text-muted">fica na auditoria</span></div>
            {DECISIONS.map(([k, l, d]) => <label key={k} className={`flex gap-2.5 text-sm ${k === 'block' ? 'opacity-50' : ''}`}><input type="radio" name="decisao" className="mt-1 accent-[#7A1E2C]" disabled={k === 'block'} checked={choice === k} onChange={() => setChoice(k)} /><span><strong className="font-medium">{l}</strong><br /><span className="text-xs text-muted">{d}</span></span></label>)}
            <fieldset className="m-0 grid gap-1 border-0 p-0 text-sm"><legend className="font-semibold">Qualidade da análise da IA (opcional)</legend><div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-pressed={score === n} onClick={() => setScore(score === n ? 0 : n)} className={`size-8 rounded-md border text-sm ${score === n ? 'border-[#7A1E2C] bg-[#7A1E2C] text-white' : 'border-line'}`}>{n}</button>)}</div></fieldset>
            <label className="grid gap-1 text-sm font-semibold">Justificativa *<textarea className="input min-h-20 py-2 font-normal" value={just} onChange={(e) => setJust(e.target.value)} placeholder="Ex.: números conferidos com o abstract; IC e p batem." /></label>
            <button type="button" className="justify-self-start text-sm font-medium text-primary" onClick={() => setEditing(!editing)}>Editar conteúdo</button>
            {editing && (['editorialHeadline', 'inShort', 'summary'] as const).map((k) => (
              <label key={k} className="grid gap-1 text-sm font-semibold">{{ editorialHeadline: 'Manchete', inShort: 'Em poucas palavras', summary: 'Resumo' }[k]}
                <textarea className="input min-h-16 py-2 font-normal" defaultValue={p[k] ?? ''} onChange={(e) => setEdits({ ...edits, [k]: e.target.value })} />
              </label>
            ))}
            {decide.error && <p role="alert" className="m-0 text-danger">{(decide.error as ApiError).message}</p>}
            {decide.isSuccess && <p role="status" className="m-0 text-primary">Decisão registrada.</p>}
            <button type="submit" className="btn btn-primary justify-self-end" disabled={decide.isPending || !choice || choice === 'block' || just.trim().length < 5}>Registrar decisão</button>
          </form>
        ) : <p className="text-sm text-muted">Esta versão não está em revisão (análises publicadas são imutáveis; correções geram nova versão).</p>}
      </div>
      {typeof article.slug === 'string' && <ImagemArtigo slug={article.slug} />}
      <section>
        <h3 className="kicker">Histórico de decisões</h3>
        <Table rows={reviews} cols={[['created_at', 'Data', (r) => fmtDateTime(r.created_at as string)], ['reviewer', 'Editor'], ['decision', 'Decisão'], ['justification', 'Justificativa']]} />
      </section>
    </div>
  );
}

// Checklist obrigatório: itens definidos em "Regras do checklist"; cada marcação fica salva na análise.
function ReviewChecklist({ id, editable }: { id: string; editable: boolean }) {
  const qc = useQueryClient();
  const key = ['admin', 'checklist', id];
  const r = useQuery({ queryKey: key, queryFn: () => api<{ items: { id: string; label: string; checked: number }[] }>(`/admin/reviews/${id}/checklist`) });
  const m = useMutation({ mutationFn: ({ item, checked }: { item: string; checked: boolean }) => api(`/admin/reviews/${id}/checklist/${item}`, { method: 'PUT', body: { checked } }), onSuccess: () => qc.invalidateQueries({ queryKey: key }) });
  const items = r.data?.items ?? [];
  return <>
    <div className="flex items-end justify-between border-b border-ink pb-2"><h3 className="m-0 font-serif text-[22px] font-semibold">Checklist obrigatório</h3><span className="text-xs text-muted">{items.filter((x) => x.checked).length} de {items.length} itens</span></div>
    {items.map((c) => <label key={c.id} className="flex items-center gap-2.5 text-sm"><input type="checkbox" className="accent-[#7A1E2C]" disabled={!editable || m.isPending} checked={!!c.checked} onChange={(e) => m.mutate({ item: c.id, checked: e.target.checked })} />{c.label}</label>)}
    {m.error && <p role="alert" className="m-0 text-xs text-danger">{(m.error as ApiError).message}</p>}
    <p className="m-0 text-xs text-muted">A marcação fica salva. Os itens são definidos em “Regras do checklist”, na fila da revisão.</p>
  </>;
}

// Encaminhar a análise em revisão para alguém da equipe, com um recado opcional.
function Forward({ id }: { id: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const people = useQuery({ queryKey: ['admin', 'reviewers'], enabled: open, queryFn: () => api<{ items: { id: string; name: string; role: string }[] }>('/admin/reviewers') });
  const send = useMutation({
    mutationFn: () => api<{ assignedTo: string }>(`/admin/reviews/${id}/assign`, { method: 'POST', body: { userId: to, note: note.trim() || null } }),
    onSuccess: () => { setOpen(false); void qc.invalidateQueries({ queryKey: ['admin'] }); },
  });
  return (
    <div className="relative">
      <button type="button" className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium" aria-expanded={open} onClick={() => setOpen(!open)}>Encaminhar</button>
      {send.isSuccess && !open && <p role="status" className="m-0 mt-1 text-xs text-primary">Encaminhado para {send.data.assignedTo}.</p>}
      {open && (
        <form className="absolute right-0 z-20 mt-2 grid w-72 gap-2 rounded-xl border border-line bg-surface p-4 shadow-lg" onSubmit={(e) => { e.preventDefault(); if (to) send.mutate(); }}>
          <label className="grid gap-1 text-sm font-semibold">Para
            <select className="input !min-h-10 font-normal" value={to} onChange={(e) => setTo(e.target.value)} required>
              <option value="">Escolha alguém da equipe</option>
              {people.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.role === 'admin' ? 'administrador' : 'editor'}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">Recado (opcional)<textarea className="input min-h-16 py-2 font-normal" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          {send.error && <p role="alert" className="m-0 text-xs text-danger">{(send.error as ApiError).message}</p>}
          <span className="flex justify-end gap-2"><button type="button" className="btn btn-ghost !min-h-9 text-sm" onClick={() => setOpen(false)}>Cancelar</button><button className="btn btn-primary !min-h-9 text-sm" disabled={!to || send.isPending}>Encaminhar</button></span>
        </form>
      )}
    </div>
  );
}

const REV: Record<string, [string, string]> = { reviewed: ['Aprovado', 'bg-success-soft text-success'], demo: ['Demonstração', 'bg-[#EAE3D4] text-muted'], corrected: ['Corrigido', 'bg-[#F6EACD] text-[#7C4E06]'], retracted: ['Retratado', 'bg-primary-soft text-primary'], ai_unreviewed: ['Sem revisão', 'bg-[#F6EACD] text-[#7C4E06]'] };
type EdAct = 'up' | 'down' | 'headline' | 'remove';
const EdItem = ({ c, n, act, first, last }: { c: ArticleCard; n: number; act?: (a: EdAct) => void; first?: boolean; last?: boolean }) => {
  const ib = 'grid size-7 place-items-center rounded-md bg-transparent text-muted hover:bg-line/50 hover:text-ink disabled:opacity-30';
  return (
    <li className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
      {act && n > 1 && <span className="grid"><button type="button" className={ib} aria-label="Subir" disabled={first} onClick={() => act('up')}><ChevronUp size={14} aria-hidden /></button><button type="button" className={ib} aria-label="Descer" disabled={last} onClick={() => act('down')}><ChevronDown size={14} aria-hidden /></button></span>}
      <span className="w-5 text-sm text-muted tabular-nums">{n}</span>
      <span className="grid min-w-0 flex-1"><strong className="truncate text-sm">{c.headline}</strong><span className="text-xs text-muted">{[c.topics[0]?.label, c.publicationType].filter(Boolean).join(' · ')}</span></span>
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${REV[c.reviewStatus]?.[1]}`}>{REV[c.reviewStatus]?.[0]}</span>
      {act && n > 1 && <button type="button" className="rounded-md bg-transparent px-2 py-1 text-xs font-medium text-primary hover:bg-line/50" onClick={() => act('headline')}>Manchete</button>}
      {act && n > 1 && <button type="button" className={ib} aria-label="Tirar da edição" onClick={() => act('remove')}><X size={14} aria-hidden /></button>}
    </li>
  );
};
type EdView = { headline: ArticleCard | null; secondary: ArticleCard[]; sections: { topic: { label: string }; items: ArticleCard[] }[] };
// Montar edição (Figma 4530:5666). No rascunho dá para subir/descer dentro do bloco, trocar a manchete e tirar estudos.
function MountEdition({ date, status, edition, editionId }: { date: string; status: string | null; edition: EdView | null; editionId: string | null }) {
  const [phone, setPhone] = useState(true);
  const qc = useQueryClient();
  const draft = status === 'draft' && !!editionId;
  const move = useMutation({
    mutationFn: ({ item, action }: { item: string; action: EdAct }) => api(`/admin/editions/${editionId}/items/${item}`, { method: 'PATCH', body: { action } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  if (!edition) return <p className="m-0 rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">Nenhuma edição composta para esta data. Use “Compor rascunho”.</p>;
  const groups = [edition.secondary, ...edition.sections.map((x) => x.items)];
  const rest = groups.flat();
  const act = (c: ArticleCard) => (draft ? (action: EdAct) => move.mutate({ item: c.id, action }) : undefined);
  const blocked = [edition.headline, ...rest].filter((c) => !!c && (c.reviewStatus === 'ai_unreviewed' || c.retractionStatus === 'retracted')).length;
  const seg = (on: boolean) => `rounded-md px-3 py-1 text-sm ${on ? 'bg-surface font-semibold shadow-sm' : 'text-muted'}`;
  let n = 1;
  return (
    <div className="grid gap-6">
      {blocked > 0 && <div className="rounded-xl bg-primary-soft px-5 py-4 text-sm"><strong className="text-primary">{blocked} bloqueio(s) obrigatório(s)</strong><p className="m-0">Há estudos sem revisão médica ou retratados nesta edição.</p></div>}
      {move.error && <p role="alert" className="m-0 text-sm text-danger">{(move.error as ApiError).message}</p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="grid content-start gap-4">
          <div className="flex items-end justify-between border-b border-ink pb-2"><h3 className="m-0 font-serif text-[22px] font-semibold">Manchete</h3><span className="text-xs text-muted">{draft ? 'Use “Manchete” num estudo abaixo para trocar' : 'Só o rascunho pode ser alterado'}</span></div>
          {edition.headline ? <ul className="m-0 grid list-none gap-2 p-0"><EdItem c={edition.headline} n={1} act={act(edition.headline)} /></ul> : <p className="m-0 text-sm text-muted">Sem manchete.</p>}
          <div className="flex items-end justify-between border-b border-ink pb-2"><h3 className="m-0 font-serif text-[22px] font-semibold">Ordem dos estudos</h3><span className="text-xs text-muted">{rest.length} estudo(s)</span></div>
          {rest.length ? <ul className="m-0 grid list-none gap-2 p-0">{groups.flatMap((g) => g.map((c, i) => <EdItem key={c.id} c={c} n={++n} act={act(c)} first={i === 0} last={i === g.length - 1} />))}</ul> : <p className="m-0 text-sm text-muted">Sem outros estudos.</p>}
        </div>
        <div className="grid content-start gap-4">
          <section className="grid gap-4 rounded-xl border border-line bg-surface p-5">
            <div className="flex items-center justify-between"><h3 className="m-0 text-[15px] font-semibold">Prévia</h3><div className="flex gap-1 rounded-lg bg-[#EAE3D4] p-1"><button type="button" className={seg(!phone)} onClick={() => setPhone(false)}>Computador</button><button type="button" className={seg(phone)} onClick={() => setPhone(true)}>Celular</button></div></div>
            <div className={`mx-auto w-full rounded-[28px] border-4 border-ink bg-[#F3EEE3] p-4 ${phone ? 'max-w-[200px]' : ''}`}>
              <p className="m-0 text-[10px] text-muted">Index Discovery · {date.split('-').reverse().join('/')}</p>
              <p className="my-2 font-serif text-base leading-snug font-semibold">{edition.headline?.headline ?? '—'}</p>
              {rest.slice(0, 3).map((c) => <p key={c.id} className="m-0 border-t border-line py-1.5 text-[11px] font-medium">{c.headline}</p>)}
            </div>
          </section>
          <section className="grid gap-2 rounded-xl border border-line bg-surface p-5 text-sm">
            <h3 className="m-0 text-[15px] font-semibold">Agendamento</h3>
            <p className="m-0">Data <strong>{date.split('-').reverse().join('/')}</strong> · situação <strong>{status ?? '—'}</strong></p>
            <p className="m-0 text-xs text-muted">Horário e publicação automática ainda não são configuráveis aqui [PENDENTE]. Use “Publicar rascunho” acima.</p>
          </section>
        </div>
      </div>
    </div>
  );
}

function Editions() {
  const qc = useQueryClient();
  const [date, setDate] = useState(today());
  const list = useAdmin<{ items: Row[] }>('/admin/editions');
  const preview = useQuery({ queryKey: ['admin', 'preview', date], queryFn: () => api<{ status: string | null; editionId: string | null; edition: { headline: ArticleCard | null; secondary: ArticleCard[]; sections: { topic: { label: string }; items: ArticleCard[] }[] } | null }>(`/admin/editions/${date}/preview`), retry: false });
  const act = useMutation({
    mutationFn: (a: 'compose' | 'publish') => api(`/admin/editions/${date}/${a}`, a === 'publish' ? { method: 'POST', body: preview.data?.editionId ? { editionId: preview.data.editionId } : {} } : { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  return (
    <div className="grid gap-6">
      <EditionCalendar items={(list.data?.items ?? []) as never} date={date} onPick={setDate} />
      <div className="flex flex-wrap items-end gap-2">
        <h2 className="m-0 mr-auto font-serif text-[22px] font-semibold">Edição de {date.split('-').reverse().join('/')}</h2>
        <button type="button" className="btn btn-ghost" onClick={() => act.mutate('compose')} disabled={act.isPending}>Compor rascunho</button>
        <button type="button" className="btn btn-primary" onClick={() => act.mutate('publish')} disabled={act.isPending}>Publicar rascunho</button>
      </div>
      {act.error && <p role="alert" className="m-0 text-danger">{(act.error as ApiError).message}</p>}
      <MountEdition date={date} status={preview.data?.status ?? null} edition={preview.data?.edition ?? null} editionId={preview.data?.editionId ?? null} />
    </div>
  );
}

function Jobs() {
  const qc = useQueryClient();
  const q = useAdmin<{ items: Row[]; runs: Row[] }>('/admin/jobs');
  const inv = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const run = useMutation({ mutationFn: () => api('/admin/ingestion/run', { method: 'POST', body: {} }), onSuccess: inv });
  const process = useMutation({ mutationFn: () => api<{ processed: number }>('/admin/jobs/process', { method: 'POST', body: { max: 5 } }), onSuccess: inv });
  const retry = useMutation({ mutationFn: (id: string) => api(`/admin/jobs/${id}/retry`, { method: 'POST' }), onSuccess: inv });
  return (
    <div className="grid gap-6">
      <PipelineStrip />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-ghost" onClick={() => run.mutate()} disabled={run.isPending}>Enfileirar ingestão PubMed (temas habilitados)</button>
        <button type="button" className="btn btn-primary" onClick={() => process.mutate()} disabled={process.isPending}>{process.isPending ? 'Processando…' : 'Processar fila agora (até 5)'}</button>
      </div>
      {(run.error || process.error) && <p role="alert" className="m-0 text-danger">{((run.error ?? process.error) as ApiError).message}</p>}
      {process.data && <p role="status" className="m-0 text-sm">{process.data.processed} job(s) processado(s).</p>}
      {q.data && (
        <>
          <h3 className="kicker m-0">Jobs</h3>
          <Table rows={q.data.items} cols={[['type', 'Tipo'], ['status', 'Situação'], ['attempts', 'Tentativas'], ['idempotency_key', 'Chave'], ['last_error', 'Último erro'], ['updated_at', 'Atualizado', (r) => fmtDateTime(r.updated_at as string)],
            ['id', '', (r) => (['failed', 'blocked'].includes(r.status as string) ? <button type="button" className="link" onClick={() => retry.mutate(r.id as string)}>Reprocessar</button> : null)]]} />
          <h3 className="kicker m-0">Execuções de ingestão</h3>
          <Table rows={q.data.runs} cols={[['topic', 'Tema'], ['status', 'Situação'], ['window_from', 'De'], ['window_to', 'Até'], ['found', 'Encontrados'], ['inserted', 'Novos'], ['duplicates', 'Duplicados'], ['error', 'Erro']]} />
        </>
      )}
    </div>
  );
}

function Simple({ path, cols }: { path: string; cols: [string, string, ((r: Row) => React.ReactNode)?][] }) {
  const q = useAdmin<{ items: Row[] }>(path);
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  return <Table rows={q.data!.items} cols={cols} />;
}

function Costs() {
  const q = useAdmin<{ pricing: { version: string | null; note: string }; byDay: Row[]; totals: Row; budget: Row }>('/admin/ai-usage');
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const d = q.data!;
  return (
    <div className="grid gap-8 text-sm">
      <AiOverview />
      <h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">Custos por dia</h3>
      <p className="m-0">{d.pricing.note} Tabela: <code>{s(d.pricing.version)}</code> (USD).</p>
      <p className="m-0">Artigos processados: {s(d.totals.processed ?? 0)} · aprovados: {s(d.totals.approved ?? 0)} · custo estimado: {d.totals.cost_usd != null ? `US$ ${Number(d.totals.cost_usd).toFixed(4)}` : 'não calculado'} · limites: {s(d.budget.maxArticlesPerDay)} artigos/dia, diário US$ {s(d.budget.dailyUsd)}, mensal US$ {s(d.budget.monthlyUsd)}</p>
      <Table rows={d.byDay} cols={[['day', 'Dia'], ['task', 'Tarefa'], ['model', 'Modelo'], ['calls', 'Chamadas'], ['input_tokens', 'Entrada'], ['cached_tokens', 'Cache'], ['output_tokens', 'Saída'], ['articles', 'Artigos'], ['cost_usd', 'Custo est. (USD)', (r) => (r.cost_usd != null ? Number(r.cost_usd).toFixed(4) : 'sem preço')]]} />
    </div>
  );
}

function Flags() {
  const qc = useQueryClient();
  const q = useAdmin<{ items: Row[]; implemented: string[] }>('/admin/flags');
  const [pend, setPend] = useState<{ key: string; enabled: boolean } | null>(null);
  const [typed, setTyped] = useState('');
  const m = useMutation({ mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) => api(`/admin/flags/${key}`, { method: 'PATCH', body: { enabled } }), onSuccess: (_d, v) => { setPend(null); setTyped(''); qc.invalidateQueries(); toast(`Flag ${v.key} ${v.enabled ? 'ligada' : 'desligada'}`); } });
  const roll = useMutation({ mutationFn: ({ key, percent }: { key: string; percent: number }) => api(`/admin/flags/${key}/rollout`, { method: 'PATCH', body: { percent } }), onSuccess: (_d, v) => { qc.invalidateQueries(); toast(`${v.key} liberada para ${v.percent}% dos leitores`); }, onError: (e) => toast((e as ApiError).message, { error: true }) });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  return (
    <div className="grid gap-4">
      {m.error && <p role="alert" className="m-0 text-danger">{(m.error as ApiError).message}</p>}
      <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted"><th className="py-2 pr-4 font-medium">Flag</th><th className="py-2 pr-4 font-medium">Leitores com acesso</th><th className="py-2 font-medium">Ligada</th></tr></thead>
        <tbody>{q.data!.items.map((f) => { const on = f.enabled === 1; const impl = q.data!.implemented.includes(String(f.key)); return (
          <tr key={s(f.key)} className="border-b border-line"><td className="py-3 pr-4"><code className="font-medium">{s(f.key)}</code><p className="m-0 text-xs text-muted">{s(f.description)}</p></td>
            <td className="py-3 pr-4"><div className="flex items-center gap-2"><div className="h-1.5 w-28 rounded-full bg-[#EAE3D4]"><div className="h-1.5 rounded-full bg-[#2F6B4F]" style={{ width: `${on ? Number(f.rollout_percent ?? 100) : 0}%` }} /></div><select aria-label={`Leitores com acesso a ${s(f.key)}`} className="input !min-h-8 !w-auto !py-0 text-xs" value={String(f.rollout_percent ?? 100)} disabled={!on || !impl} title={!impl ? 'Flag sem implementação' : on ? undefined : 'Ligue a flag para liberar por partes'} onChange={(e) => roll.mutate({ key: f.key as string, percent: Number(e.target.value) })}>{[5, 25, 50, 100].map((p) => <option key={p} value={p}>{p}%</option>)}</select></div></td>
            <td className="py-3"><button type="button" role="switch" aria-checked={on} disabled={!impl && !on} title={!impl && !on ? 'Sem implementação: o servidor recusa ligar' : undefined} aria-label={`${on ? 'Desligar' : 'Ligar'} ${s(f.key)}`} onClick={() => { setTyped(''); setPend({ key: f.key as string, enabled: !on }); }} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-40 ${on ? 'bg-[#2F6B4F]' : 'bg-[#C8BEAA]'}`}><span className={`absolute top-0.5 left-0 size-5 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : 'translate-x-0.5'}`} /></button></td></tr>); })}</tbody></table>
      <div className="rounded-xl bg-[#EAE3D4] px-5 py-4 text-sm"><strong>Flags sem implementação ficam travadas</strong><p className="m-0 text-muted">O servidor recusa ligar uma flag cujo código não existe. Toda mudança fica na auditoria.</p></div>
      {pend && <div role="dialog" aria-modal="true" aria-label="Confirmar mudança de flag" className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4">
        <div className="grid w-full max-w-lg gap-4 rounded-2xl bg-surface p-6 shadow-xl">
          <h3 className="m-0 font-serif text-2xl font-semibold">{pend.enabled ? 'Ligar' : 'Desligar'} "{pend.key}" em produção?</h3>
          <p className="m-0 text-sm text-muted">{pend.enabled ? 'Todos os leitores passam a ver o recurso.' : 'O recurso some para todos os leitores.'} A mudança vale em até 1 minuto e pode ser revertida.</p>
          <label className="grid gap-1 text-sm">Digite o nome da flag para confirmar<input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus /></label>
          <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setPend(null)}>Cancelar</button><button type="button" className="btn btn-primary" disabled={typed !== pend.key || m.isPending} onClick={() => m.mutate(pend)}>{pend.enabled ? 'Ligar' : 'Desligar'}</button></div>
        </div></div>}
    </div>
  );
}

function Plans() {
  const qc = useQueryClient();
  const q = useAdmin<{ items: { id: string; name: string; priceCents: number; active: boolean }[] }>('/admin/plans');
  const m = useMutation({ mutationFn: ({ id, body }: { id: string; body: Row }) => api(`/admin/plans/${id}`, { method: 'PATCH', body }), onSuccess: () => qc.invalidateQueries() });
  if (q.isLoading) return <Loading />;
  return (
    <div className="grid gap-3">
      {q.data?.items.map((p) => (
        <form key={p.id} className="flex flex-wrap items-end gap-2 border-b border-line pb-3" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); m.mutate({ id: p.id, body: { name: fd.get('name'), priceCents: Math.round(Number(String(fd.get('price')).replace(',', '.')) * 100), active: fd.get('active') === 'on' } }); }}>
          <label className="grid gap-1 text-sm">Nome<input name="name" className="input" defaultValue={p.name} /></label>
          <label className="grid gap-1 text-sm">Preço (R$)<input name="price" className="input !w-32" defaultValue={(p.priceCents / 100).toFixed(2).replace('.', ',')} /></label>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input name="active" type="checkbox" defaultChecked={p.active} /> Ativo</label>
          <button className="btn btn-ghost">Salvar</button>
          <span className="text-xs text-muted">Atual: {fmtBRL(p.priceCents)}</span>
        </form>
      ))}
      {m.error && <p role="alert" className="text-danger">{(m.error as ApiError).message}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {([['Grátis', ['Feed parcial', '5 artigos completos por dia', 'Até 20 salvos', 'Pesquisar']], ['Pro', ['Tudo do Grátis', 'Leitura ilimitada', 'Congressos, saúde pública e publicações', 'Análise bibliográfica', 'Modo Interativo', 'Marca-texto', 'Salvos sem limite', 'Uppar artigo (em breve)', 'Subir artigo para o perfil (temporariamente inativo)']]] as const).map(([n, f]) => (
          <div key={n} className="rounded-xl border border-line bg-surface p-4"><p className="m-0 font-serif text-lg font-semibold">{n}</p><ul className="m-0 mt-2 pl-5 text-sm">{f.map((x) => <li key={x}>{x}</li>)}</ul></div>
        ))}
      </div>
      <p className="m-0 text-xs text-muted">Regras aplicadas pelo servidor (modules/plan.ts). A equipe tem acesso de Pro.</p>
    </div>
  );
}

// Equipe e permissões · Pessoas (Figma 4534:5869): só quem é da equipe. Toda conta nasce leitor; aqui se procura um perfil e se promove.
type TeamRow = { id: string; email: string; display_name: string | null; role: string; status: string; verified_at: string | null; staff_function: string | null; last_seen_at: string | null };
const FN: Record<string, [string, string]> = { 'editor-chefe': ['Editor-chefe', 'Editorial, Integridade'], revisor: ['Revisor médico', 'Revisão médica'], suporte: ['Suporte', 'Comunidade'], financeiro: ['Financeiro', 'Financeiro'], marketing: ['Marketing', 'Crescimento'] };
const initials = (n: string) => n.split(/[\s@.]+/).filter((w) => w && !/^(dr|dra)$/i.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
function since(iso: string | null, now: number) {
  if (!iso) return 'nunca';
  const min = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (min < 5) return 'Agora';
  if (min < 60) return `há ${min} min`;
  if (min < 1440) return `há ${Math.round(min / 60)} h`;
  const d = Math.round(min / 1440);
  return d === 1 ? 'ontem' : `há ${d} dias`;
}
function Users() {
  const me = useMe();
  const qc = useQueryClient();
  const q = useAdmin<{ items: TeamRow[] }>('/admin/team');
  const [menu, setMenu] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const inviting = params.has('convidar');
  const [now] = useState(() => Date.now());
  const m = useMutation({
    mutationFn: ({ id, ...body }: { id: string; role?: string; status?: string }) => api(`/admin/users/${id}`, { method: 'PATCH', body }),
    onSuccess: () => { setMenu(null); toast('Alteração salva e registrada na auditoria.'); return qc.invalidateQueries({ queryKey: ['admin'] }); },
  });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const rows = q.data!.items;
  const unverified = rows.filter((r) => !r.verified_at);
  const stale = (r: TeamRow) => !r.last_seen_at || now - new Date(r.last_seen_at).getTime() > 30 * 86_400_000;
  const chip = (txt: string, tone: 'ok' | 'bad' | 'warn' | 'muted') => <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tone === 'ok' ? 'bg-[#E3EFE2] text-[#2F6F43]' : tone === 'bad' ? 'bg-[#F6E3E3] text-[#7A1E2C]' : tone === 'warn' ? 'bg-[#F6EBCB] text-[#7A5A12]' : 'bg-[#EAE3D4] text-ink'}`}>{txt}</span>;
  const change = (r: TeamRow, body: { role?: string; status?: string }, msg: string) => { if (confirm(msg)) m.mutate({ id: r.id, ...body }); };
  return (
    <div className="grid gap-6">
      {m.error && <p role="alert" className="m-0 text-danger">{(m.error as ApiError).message}</p>}
      <table className="tnum w-full border-collapse text-left text-sm">
        <thead><tr className="border-b border-line text-xs text-muted">{['Pessoa', 'Papel', 'Áreas', 'Último acesso', 'E-mail', 'Estado', ''].map((h, k) => <th key={k} scope="col" className="pr-4 pb-2 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => {
          const name = r.display_name || r.email;
          const self = r.id === me.data?.id;
          return (
            <tr key={r.id} className="border-b border-line">
              <td className="py-3 pr-4"><span className="flex items-center gap-3"><span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-[#EAE3D4] text-xs font-semibold">{initials(name)}</span><span className="grid"><span className="font-semibold">{name}</span>{r.display_name && <span className="text-xs text-muted">{r.email}</span>}</span></span></td>
              <td className="py-3 pr-4">{r.staff_function ? FN[r.staff_function]?.[0] : r.role === 'admin' ? 'Administrador' : 'Editor'}{r.staff_function && <span className="block text-xs text-muted">{r.role === 'admin' ? 'administrador' : 'editor'}</span>}</td>
              <td className="py-3 pr-4 text-muted">{r.role === 'admin' && !r.staff_function ? 'Todos' : r.staff_function ? FN[r.staff_function]?.[1] : 'Editorial'}</td>
              <td className="py-3 pr-4 text-muted">{since(r.last_seen_at, now)}</td>
              <td className="py-3 pr-4">{r.verified_at ? chip('Comprovado', 'ok') : chip('Não comprovado', 'bad')}</td>
              <td className="py-3 pr-4">{r.status === 'disabled' ? chip('Desativado', 'bad') : stale(r) ? chip('Sem acesso há 30+ dias', 'warn') : chip('Ativo', 'muted')}</td>
              <td className="relative py-3 text-right">
                {!self && <button type="button" aria-label={`Ações para ${name}`} aria-expanded={menu === r.id} onClick={() => setMenu(menu === r.id ? null : r.id)} className="grid size-8 place-items-center rounded-md bg-transparent text-lg leading-none hover:bg-[#EAE3D4]">⋮</button>}
                {menu === r.id && (
                  <div role="menu" className="absolute top-11 right-0 z-20 grid w-56 rounded-lg border border-line bg-surface p-1 text-left shadow-lg">
                    {r.role !== 'admin' && <button role="menuitem" type="button" className="rounded-md bg-transparent px-3 py-2 text-left hover:bg-[#EAE3D4]" onClick={() => change(r, { role: 'admin' }, `Tornar ${name} administrador? A pessoa precisa entrar de novo.`)}>Tornar administrador</button>}
                    {r.role !== 'editor' && <button role="menuitem" type="button" className="rounded-md bg-transparent px-3 py-2 text-left hover:bg-[#EAE3D4]" onClick={() => change(r, { role: 'editor' }, `Mudar ${name} para editor?`)}>Mudar para editor</button>}
                    <button role="menuitem" type="button" className="rounded-md bg-transparent px-3 py-2 text-left hover:bg-[#EAE3D4]" onClick={() => change(r, { status: r.status === 'disabled' ? 'active' : 'disabled' }, r.status === 'disabled' ? `Reativar ${name}?` : `Desativar ${name}? A sessão é encerrada na hora.`)}>{r.status === 'disabled' ? 'Reativar acesso' : 'Desativar acesso'}</button>
                    <button role="menuitem" type="button" className="rounded-md bg-transparent px-3 py-2 text-left text-[#7A1E2C] hover:bg-[#EAE3D4]" onClick={() => change(r, { role: 'reader' }, `Tirar ${name} da equipe? A conta continua como leitor.`)}>Tirar da equipe</button>
                  </div>
                )}
              </td>
            </tr>
          );
        })}</tbody>
      </table>
      {unverified.length > 0 && (
        <div className="flex items-start gap-3 rounded-xl bg-[#F6EBCB] px-5 py-4 text-sm"><span aria-hidden>⚠</span>
          <div><p className="m-0 font-semibold text-[#7A5A12]">{unverified.length} {unverified.length === 1 ? 'pessoa' : 'pessoas'} sem e-mail comprovado</p><p className="m-0 text-muted">{unverified.map((r) => r.display_name || r.email).join(', ')}. Quem não comprova o e-mail não deveria ter acesso ao painel: peça para entrar uma vez com o código enviado por e-mail.</p></div>
        </div>
      )}
      <p className="m-0 text-xs text-muted">Verificação em 2 fatores ainda não existe no login; a coluna E-mail mostra se a pessoa já comprovou o e-mail.</p>
      {inviting && <InvitePerson onClose={() => setParams({}, { replace: true })} />}
    </div>
  );
}

/** Convidar pessoa: procura entre as contas cadastradas (nome ou e-mail) e dá o papel de editor ou administrador. */
function InvitePerson({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [term, setTerm] = useState('');
  const [role, setRole] = useState<'editor' | 'admin'>('editor');
  const list = useQuery({ queryKey: ['admin', 'users-search', term.trim()], queryFn: () => api<{ items: TeamRow[] }>(`/admin/users${term.trim() ? `?q=${encodeURIComponent(term.trim())}` : ''}`) });
  const m = useMutation({
    mutationFn: (id: string) => api(`/admin/users/${id}`, { method: 'PATCH', body: { role } }),
    onSuccess: () => { toast('Pessoa adicionada à equipe. Ela precisa entrar de novo para ver o painel.'); void qc.invalidateQueries({ queryKey: ['admin'] }); onClose(); },
  });
  const readers = (list.data?.items ?? []).filter((r) => r.role === 'reader');
  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="convidar-t" className="admin-light text-ink fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="grid max-h-[85dvh] w-[min(560px,100%)] grid-rows-[auto_auto_1fr_auto] gap-4 rounded-xl bg-[#F8F4EA] p-6 shadow-xl">
        <div><h2 id="convidar-t" className="m-0 font-serif text-2xl font-semibold">Convidar pessoa</h2><p className="m-0 mt-1 text-sm text-muted">A pessoa cria a conta no site e aparece aqui. Procure pelo nome ou e-mail e escolha o papel.</p></div>
        <div className="flex gap-2">
          <input autoFocus type="search" aria-label="Nome ou e-mail" placeholder="Nome ou e-mail" value={term} onChange={(e) => setTerm(e.target.value)} className="input flex-1" />
          <select aria-label="Papel" className="input !w-auto" value={role} onChange={(e) => setRole(e.target.value as 'editor' | 'admin')}><option value="editor">Editor</option><option value="admin">Administrador</option></select>
        </div>
        <ul className="m-0 grid min-h-0 list-none content-start gap-1 overflow-y-auto p-0">
          {list.isLoading ? <li><Loading lines={3} /></li> : !readers.length ? <li className="py-6 text-center text-sm text-muted">{term ? 'Nenhuma conta com esse nome ou e-mail.' : 'Nenhuma conta de leitor ainda.'}</li> : readers.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2">
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-[#EAE3D4] text-xs font-semibold">{initials(r.display_name || r.email)}</span>
              <span className="grid min-w-0 flex-1"><span className="truncate text-sm font-semibold">{r.display_name || r.email}</span><span className="truncate text-xs text-muted">{r.email}{!r.verified_at && ' · e-mail não comprovado'}</span></span>
              <button type="button" className="btn btn-ghost !min-h-9 text-sm" disabled={m.isPending || !r.verified_at} title={r.verified_at ? undefined : 'A pessoa precisa comprovar o e-mail antes'} onClick={() => m.mutate(r.id)}>Adicionar</button>
            </li>
          ))}
        </ul>
        {m.error && <p role="alert" className="m-0 text-sm text-danger">{(m.error as ApiError).message}</p>}
        <div className="flex justify-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Fechar</button></div>
      </div>
    </div>,
    document.body,

  );
}


type StaffTicket = SupportTicketDto & { name?: string; email?: string; errorCode?: string | null; page?: string | null; techInfo?: { browser: string; page: string; at: string } | null };

/** Solicitações da central de ajuda: fila, conversa e resposta da equipe (o leitor é avisado por e-mail). */
function SupportStats() {
  const q = useAdmin<{ open: number; firstResponseHours: number | null; resolved30: number; rating: number | null; ratings: number; byDay: { day: string; n: number }[]; byCategory: { category: keyof typeof supportCategoryLabels; n: number }[] }>('/admin/support-stats');
  if (!q.data) return null;
  const d = q.data;
  const hm = (h: number) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
  const max = Math.max(4, ...d.byDay.map((x) => x.n));
  const catMax = Math.max(1, ...d.byCategory.map((x) => x.n));
  const kpi: [string, string, string][] = [['Abertos', String(d.open), 'aguardando a equipe ou o leitor'], ['Primeira resposta', d.firstResponseHours === null ? 'sem dados' : hm(d.firstResponseHours), 'média em 30 dias · meta 8 h'], ['Resolvidos em 30 dias', String(d.resolved30), 'respondidos ou encerrados'], ['Satisfação', d.rating === null ? 'sem dados' : `${d.rating.toFixed(1).replace('.', ',')} de 5`, `${d.ratings} avaliações`]];
  return (
    <div className="grid gap-8">
      <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">{kpi.map(([l, v, sub]) => <div key={l} className="grid gap-1 border-t border-ink pt-3"><span className="text-sm text-muted">{l}</span><strong className="font-serif text-[32px] leading-none font-medium">{v}</strong><span className="text-xs text-muted">{sub}</span></div>)}</div>
      <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
        <section className="grid gap-3"><h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">Volume por dia</h3>
          {d.byDay.length ? <div className="flex h-36 items-end gap-1">{d.byDay.map((x) => <div key={x.day} title={`${x.day.split('-').reverse().join('/')}: ${x.n}`} className="grow-bar flex-1 rounded-t bg-[#7A1E2C]/70" style={{ height: `${(x.n / max) * 100}%` }} />)}</div> : <p className="m-0 py-10 text-center text-sm text-muted">Nenhum chamado nos últimos 30 dias.</p>}
          <p className="m-0 text-xs text-muted">Chamados abertos por dia, últimos 30 dias</p></section>
        <section className="grid content-start gap-3"><h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">Assuntos</h3>
          {d.byCategory.map((c) => <div key={c.category} className="grid grid-cols-[1fr_90px_28px] items-center gap-3 text-sm"><span>{supportCategoryLabels[c.category]}</span><span className="h-1.5 rounded bg-[#EAE3D4]"><span className="block h-full rounded bg-[#7A1E2C]" style={{ width: `${(c.n / catMax) * 100}%` }} /></span><span className="text-right tabular-nums">{c.n}</span></div>)}
          {!d.byCategory.length && <p className="m-0 text-sm text-muted">Sem dados.</p>}</section>
      </div>
    </div>
  );
}

function SupportAdmin({ id }: { id?: string }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const [find, setFind] = useState('');
  const [body, setBody] = useState('');
  const [next, setNext] = useState<SupportStatus>('aguardando_voce');
  const list = useAdmin<{ items: SupportTicketDto[] }>(`/admin/support${status ? `?status=${status}` : ''}`, [status]);
  const one = useQuery({ queryKey: ['admin', 'support', id], enabled: !!id, queryFn: () => api<StaffTicket>(`/admin/support/${id}`) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const reply = useMutation({ mutationFn: () => api(`/admin/support/${id}/messages`, { method: 'POST', body: { body, status: next } }), onSuccess: () => { setBody(''); refresh(); } });
  const setSt = useMutation({ mutationFn: (st: SupportStatus) => api(`/admin/support/${id}`, { method: 'PATCH', body: { status: st } }), onSuccess: refresh });
  const nav = useNavigate();
  const t = one.data;
  const items = (list.data?.items ?? []).filter((x) => !find || `${x.protocol} ${x.subject}`.toLowerCase().includes(find.toLowerCase()));
  return (
    <div className="grid gap-8">
      {!id && <SupportStats />}
      <h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">Caixa de entrada</h3>
      <div className="grid min-h-[560px] overflow-hidden rounded-xl border border-line bg-surface lg:grid-cols-[300px_1fr_240px]">
        <div className="grid content-start border-line lg:border-r">
          <div className="grid gap-2 border-b border-line p-3">
            <label className="flex h-9 items-center gap-2 rounded-lg border border-[#C8BEAA] bg-surface px-3"><input type="search" aria-label="Buscar chamados" placeholder="Buscar chamados" className="w-full bg-transparent text-sm outline-none" value={find} onChange={(e) => setFind(e.target.value)} /></label>
            <select aria-label="Situação" className="h-9 rounded-lg border border-[#C8BEAA] bg-surface px-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todos em aberto</option>{Object.entries(supportStatusLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </div>
          {list.isLoading ? <Loading /> : list.error ? <ErrorState error={list.error} /> : (
            <ul className="m-0 grid list-none p-0">{items.map((x) => (
              <li key={x.id}><button type="button" onClick={() => nav(`/admin/solicitacoes/${x.id}`)} className={`grid w-full gap-1 border-b border-line px-4 py-3 text-left text-sm ${x.id === id ? 'bg-primary-soft' : 'hover:bg-[#EFE8DA]'}`}>
                <span className="flex justify-between gap-2"><strong className="truncate">{x.protocol}</strong><span className="shrink-0 text-xs text-muted">{fmtDateTime(x.updatedAt)}</span></span>
                <span className="truncate">{x.subject}</span>
                <span className="w-fit rounded bg-[#EAE3D4] px-2 py-0.5 text-xs text-muted">{supportCategoryLabels[x.category]}</span>
              </button></li>))}
              {!items.length && <li className="px-4 py-10 text-center text-sm text-muted">Nenhum chamado.</li>}</ul>
          )}
        </div>
        <div className="grid grid-rows-[auto_1fr_auto] border-line lg:border-r">
          {!id ? <p className="row-span-3 m-0 self-center p-10 text-center text-sm text-muted">Escolha um chamado na lista.</p> : one.isLoading ? <Loading /> : one.error ? <ErrorState error={one.error} /> : t && (<>
            <div className="border-b border-line px-5 py-4"><h2 className="m-0 font-serif text-xl font-semibold">{t.subject}</h2><p className="m-0 text-xs text-muted">{t.protocol} · aberto em {fmtDateTime(t.createdAt)} · {supportCategoryLabels[t.category]}{t.lgpdKind ? ' · LGPD' : ''}</p></div>
            <div className="grid content-start gap-3 overflow-y-auto p-5">
              <Messages t={t} readerLabel={t.name ?? 'Leitor'} />
              {t.attachments && t.attachments.length > 0 && <ul className="m-0 grid list-none gap-1 p-0 text-sm" aria-label="Anexos">{t.attachments.map((a) => <li key={a.id}><a className="link" href={`/api/v1/support/attachments/${a.id}`} download>{a.filename}</a> <span className="text-xs text-muted">· {a.author} · {fmtDateTime(a.createdAt)}</span></li>)}</ul>}
            </div>
            <form className="grid gap-2 border-t border-line p-4" onSubmit={(e) => { e.preventDefault(); if (body.trim()) reply.mutate(); }}>
              <label htmlFor="resp-equipe" className="text-sm font-semibold">Responder</label>
              <textarea id="resp-equipe" rows={3} className="input py-2" placeholder="Escreva a resposta" value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <select className="h-9 rounded-lg border border-[#C8BEAA] bg-surface px-2 text-sm" value={next} onChange={(e) => setNext(e.target.value as SupportStatus)} aria-label="Situação depois da resposta">{(['aguardando_voce', 'respondida', 'em_andamento', 'encerrada'] as const).map((k) => <option key={k} value={k}>Ao enviar: {supportStatusLabels[k].toLowerCase()}</option>)}</select>
                <button className="btn btn-primary" disabled={reply.isPending || !body.trim()}>Enviar</button>
              </div>
              {(reply.error || setSt.error) && <p role="alert" className="m-0 text-sm text-danger">{(reply.error || setSt.error)?.message}</p>}
            </form>
          </>)}
        </div>
        <aside className="grid content-start gap-3 p-5 text-sm">
          {t && id ? (<>
            <strong>{s(t.name)}</strong><span className="text-xs text-muted">{s(t.email)}</span>
            <dl className="m-0 grid grid-cols-[80px_1fr] gap-y-2"><dt className="text-muted">Estado</dt><dd className="m-0"><StatusChip s={t.status} /></dd><dt className="text-muted">Erro</dt><dd className="m-0">{s(t.errorCode) || '—'}</dd><dt className="text-muted">Página</dt><dd className="m-0 break-all">{s(t.page) || '—'}</dd></dl>
            {t.techInfo && <p className="m-0 text-xs break-all text-muted">{t.techInfo.browser} · {t.techInfo.at}</p>}
            {t.status !== 'encerrada' && <button type="button" className="btn btn-ghost" onClick={() => setSt.mutate('encerrada')}>Encerrar sem responder</button>}
          </>) : <p className="m-0 text-muted">Dados do leitor aparecem aqui.</p>}
        </aside>
      </div>
    </div>
  );
}

/** Lê um arquivo como base64 (sem o prefixo data:). */
async function toBase64(f: File): Promise<string> {
  const buf = new Uint8Array(await f.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Imagem do artigo (Figma "artigo com imagem"): só com crédito; nunca gerada por IA. */
function ImagemArtigo({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [f, setF] = useState({ alt: '', credit: '', sourceUrl: '', license: '' });
  const save = useMutation({
    mutationFn: async () => api(`/admin/articles/${slug}/image`, { method: 'PUT', body: { mime: file!.type, dataBase64: await toBase64(file!), alt: f.alt, credit: f.credit, sourceUrl: f.sourceUrl.trim() || null, license: f.license.trim() || null } }),
    onSuccess: () => qc.invalidateQueries(),
  });
  const del = useMutation({ mutationFn: () => api(`/admin/articles/${slug}/image`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries() });
  return (
    <section className="grid gap-2 border-t border-line pt-4 text-sm">
      <h3 className="kicker m-0">Imagem do artigo (opcional)</h3>
      <p className="m-0 text-xs text-muted">PNG, JPEG ou WebP até 1,5 MB, com direito de uso. Crédito e texto alternativo são obrigatórios.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Arquivo da imagem" />
        <input className="input" placeholder="Texto alternativo (o que a imagem mostra)" value={f.alt} onChange={(e) => setF({ ...f, alt: e.target.value })} />
        <input className="input" placeholder="Crédito (autor ou instituição)" value={f.credit} onChange={(e) => setF({ ...f, credit: e.target.value })} />
        <input className="input" placeholder="Link da fonte (https://, opcional)" value={f.sourceUrl} onChange={(e) => setF({ ...f, sourceUrl: e.target.value })} />
        <input className="input" placeholder="Licença (ex.: CC BY 4.0)" value={f.license} onChange={(e) => setF({ ...f, license: e.target.value })} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-ghost" disabled={!file || f.alt.trim().length < 3 || f.credit.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>Salvar imagem</button>
        <button type="button" className="btn btn-ghost" disabled={del.isPending} onClick={() => del.mutate()}>Remover imagem</button>
      </div>
      {(save.error || del.error) && <p role="alert" className="m-0 text-danger">{(save.error || del.error)?.message}</p>}
      {save.isSuccess && <p role="status" className="m-0 text-primary">Imagem salva.</p>}
    </section>
  );
}

/** Moderação de comentários: ocultar ou reexibir (o texto do leitor nunca é editado). */
const REP: Record<string, [string, string]> = { open: ['Aberto', 'bg-[#EAE3D4] text-muted'], investigating: ['Em análise', 'bg-[#F6EACD] text-[#7C4E06]'], resolved: ['Procedente', 'bg-success-soft text-success'], dismissed: ['Improcedente', 'bg-[#EAE3D4] text-muted'] };
function Reports() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('open');
  const q = useAdmin<{ items: Row[] }>('/admin/reports');
  const m = useMutation({ mutationFn: ({ id, st }: { id: string; st: string }) => api(`/admin/reports/${id}`, { method: 'PATCH', body: { status: st } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }) });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const all = q.data!.items;
  const rows = all.filter((r) => (tab === 'open' ? ['open', 'investigating'].includes(r.status as string) : r.status === tab));
  return (
    <div className="grid gap-5">
      <div role="tablist" className="flex w-fit gap-1 rounded-lg bg-[#EAE3D4] p-1">{([['open', 'Abertos'], ['resolved', 'Procedentes'], ['dismissed', 'Improcedentes']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setTab(k)} className={`rounded-md px-3 py-1.5 text-sm ${tab === k ? 'bg-surface font-semibold shadow-sm' : 'text-muted'}`}>{l} <span className="text-muted">{all.filter((r) => (k === 'open' ? ['open', 'investigating'].includes(r.status as string) : r.status === k)).length}</span></button>)}</div>
      <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Estudo', 'Relato do leitor', 'Quando', 'Estado', 'Decisão'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={s(r.id)} className="border-b border-line align-top">
            <td className="max-w-[260px] py-3 pr-4"><Link to={`/admin/integridade/${s(r.article_id)}`} className="font-medium text-ink no-underline hover:underline">{s(r.original_title)}</Link></td>
            <td className="py-3 pr-4">{s(r.message)}</td><td className="py-3 pr-4 whitespace-nowrap text-muted">{fmtDateTime(r.created_at as string)}</td>
            <td className="py-3 pr-4"><span className={`rounded-md px-2 py-0.5 text-xs font-medium ${REP[s(r.status)]?.[1]}`}>{REP[s(r.status)]?.[0]}</span></td>
            <td className="py-3"><select aria-label="Decisão" className="h-8 rounded-md border border-[#C8BEAA] bg-surface px-2 text-sm" value={s(r.status)} disabled={m.isPending} onChange={(e) => m.mutate({ id: s(r.id), st: e.target.value })}>{Object.entries(REP).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></td>
          </tr>))}
          {!rows.length && <tr><td colSpan={5} className="py-12 text-center text-muted">Nenhum relato aqui.</td></tr>}</tbody></table>
      <div className="flex gap-3 rounded-xl bg-[#EAE3D4] px-5 py-4 text-sm"><span aria-hidden>ⓘ</span><div><strong>Denúncias de comentário ficam em Comentários</strong><p className="m-0 text-muted">Aqui entram os relatos de erro nos estudos. Comentários, conversas e respostas denunciados pelos leitores aparecem na aba Denunciados de <Link to="/admin/comentarios">Comentários</Link>.</p></div></div>
    </div>
  );
}

const MOTIVO: Record<string, string> = { paciente: 'dado de paciente', publicidade: 'publicidade', ofensa: 'ofensa ou assédio', desinformacao: 'desinformação', outro: 'outro motivo' };

function ComentariosAdmin() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('visible');
  const [order, setOrder] = useState<'new' | 'old'>('new');
  const [now] = useState(() => Date.now());
  const q = useAdmin<{ items: Row[]; counts: Record<string, number> }>(`/admin/comments?status=${status}`, [status]);
  const m = useMutation({ mutationFn: ({ id, st }: { id: string; st: string }) => api(`/admin/comments/${id}`, { method: 'PATCH', body: { status: st, reason: st === 'hidden' ? 'Moderação da equipe' : null } }),
    onSuccess: (_d, v) => { qc.invalidateQueries({ queryKey: ['admin'] }); const back = status; if (v.st !== back) toast(v.st === 'hidden' ? 'Comentário ocultado' : v.st === 'visible' ? 'Comentário publicado' : 'Comentário atualizado', { undo: () => m.mutate({ id: v.id, st: back }) }); },
    onError: (e) => toast(`Falha ao salvar. Nada foi perdido. ${(e as ApiError).message}`, { error: true }) });
  const tabs: [string, string, number | null][] = [['reported', 'Denunciados', q.data?.counts.reported ?? 0], ['visible', 'Publicados', q.data?.counts.visible ?? 0], ['hidden', 'Ocultos', q.data?.counts.hidden ?? 0], ['removed', 'Removidos', null]];
  const rows = [...(q.data?.items ?? [])].sort((a, b) => (order === 'new' ? -1 : 1) * String(a.created_at).localeCompare(String(b.created_at)));
  const ago = (iso: string) => { const h = Math.round((now - Date.parse(iso)) / 3_600_000); return h < 1 ? 'agora há pouco' : h < 48 ? `há ${h} h` : `há ${Math.round(h / 24)} dias`; };
  const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="flex gap-1 rounded-lg bg-[#EAE3D4] p-1">{tabs.map(([k, l, n]) => <button key={k} role="tab" aria-selected={status === k} type="button" disabled={n === null} title={n === null ? 'Remoção definitiva ainda não existe no servidor; use Ocultar' : undefined} onClick={() => setStatus(k)} className={`rounded-md px-3 py-1.5 text-sm ${status === k ? 'bg-surface font-semibold shadow-sm' : 'text-muted'} disabled:opacity-50`}>{l} <span className="text-muted">{n ?? 0}</span></button>)}</div>
        <select aria-label="Ordenar" className="h-9 rounded-lg border border-[#C8BEAA] bg-surface px-3 text-sm" value={order} onChange={(e) => setOrder(e.target.value as 'new' | 'old')}><option value="new">Ordenar: mais recentes</option><option value="old">Ordenar: mais antigos</option></select>
      </div>
      {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : (
        <ul className="m-0 grid list-none p-0">
          {rows.map((r) => (
            <li key={s(r.id)} className="flex gap-4 border-t border-line py-5">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#EAE3D4] text-xs font-semibold text-muted">{initials(s(r.author) || '?')}</span>
              <div className="grid min-w-0 flex-1 gap-1 text-sm">
                <p className="m-0"><strong>{s(r.author) || 'Leitor'}</strong> <span className="text-muted">{ago(r.created_at as string)} · {r.article_slug ? <>em <Link to={`/artigos/${s(r.article_slug)}`} className="text-muted">{s(r.article_title)}</Link></> : s(r.article_title)}</span></p>
                <p className="m-0">{s(r.body)}</p>
                {Number(r.reports) > 0 && <span className="w-fit rounded bg-[#F6EACD] px-2 py-0.5 text-xs font-medium text-[#7C4E06]">{Number(r.reports)} {Number(r.reports) === 1 ? 'denúncia' : 'denúncias'}: {s(r.report_reasons).split(',').map((k) => MOTIVO[k] ?? k).join(', ')}</span>}
                {r.hidden_reason ? <span className="w-fit rounded bg-[#EAE3D4] px-2 py-0.5 text-xs text-muted">{s(r.hidden_reason)}</span> : null}
              </div>
              {Number(r.reports) > 0 && r.status !== 'hidden' && <button type="button" className="btn btn-ghost h-9 shrink-0" disabled={m.isPending} onClick={() => m.mutate({ id: r.id as string, st: 'visible' })}>Manter</button>}
              <button type="button" className="btn btn-ghost h-9 shrink-0" disabled={m.isPending} onClick={() => m.mutate({ id: r.id as string, st: r.status === 'hidden' ? 'visible' : 'hidden' })}>{r.status === 'hidden' ? 'Publicar' : 'Ocultar'}</button>
            </li>
          ))}
          {!rows.length && <li className="border-t border-line py-12 text-center text-sm text-muted">Nenhum comentário aqui.</li>}
        </ul>
      )}
      <div className="flex gap-3 rounded-xl bg-[#EAE3D4] px-5 py-4 text-sm"><span aria-hidden>ⓘ</span><div><strong>A triagem automática está desligada</strong><p className="m-0 text-muted">Comentários aparecem assim que o leitor publica. A equipe pode ocultar e reexibir; nada é removido sozinho.</p></div></div>
    </div>
  );
}


const SUB: Record<string, string> = {
  revisao: 'Fila de análises geradas aguardando decisão humana', edicoes: 'Uma edição por dia às 06:00', congressos: 'Agenda exibida aos leitores',
  biblioteca: 'Todos os artigos ingeridos e a situação da análise', assinaturas: 'Quem assina o Pro · gateway em modo de teste', transacoes: 'Eventos de pagamento recebidos',
  relatos: 'Relatos de erro enviados pelos leitores', fontes: 'De onde vêm os estudos', jobs: 'Ingestão e processamento automático', custos: 'Uso de IA registrado no servidor',
  comentarios: 'Moderação dos comentários', solicitacoes: 'Pedidos da central de ajuda', avaliacoes: 'Respostas do formulário "Ajude-nos a melhorar"',
  planos: 'Grátis e Pro · cobrança em modo de teste', interativo: 'Conteúdo didático do Pro gerado por IA e conferido automaticamente', flags: 'Recursos ligados e desligados', usuarios: 'Contas e papéis', equipe: 'Papéis de quem acessa o painel', gestao: 'Entregas registradas no painel · só administradores', integridade: 'Retratações, erratas e inconsistências nos estudos que publicamos', auditoria: 'Registro imutável das ações da equipe',
};

export default function Admin() {
  const me = useMe();
  const rest = useParams()['*'] ?? '';
  const [creating, setCreating] = useState(false);
  const [tab = '', id] = rest.split('/');
  if (me.isLoading) return <div className="mx-auto max-w-6xl px-4"><Loading /></div>;
  if (!me.data) return <Navigate to="/entrar" replace />;
  if (me.data.role === 'reader') return <div className="mx-auto max-w-6xl px-4 py-10"><Empty title="Acesso restrito à equipe editorial" /></div>;
  const isAdmin = me.data.role === 'admin';
  const home = localStorage.getItem('admin:inicio');
  if (!rest && home && sessionStorage.getItem('admin:aberto') !== '1') { sessionStorage.setItem('admin:aberto', '1'); return <Navigate to={`/admin/${home}`} replace />; }
  sessionStorage.setItem('admin:aberto', '1');
  if (tab === 'conta') {
    const sub = id || 'dados';
    return <AdminShell me={me.data} tab="conta" crumbs={['Minha conta']} title="Meu perfil" subtitle={`${me.data.email} · ${isAdmin ? 'Administrador' : 'Editor'}`}><Account me={me.data} sub={sub} /></AdminShell>;
  }
  const found = findItem(tab);
  const denied = found && (found.dept.role === 'admin' || found.item.role === 'admin') && !isAdmin;
  const title = found ? ({ congressos: 'Congressos e eventos', categorias: 'Categorias e especialidades', jobs: 'Ingestão e automações' } as Record<string, string>)[tab] ?? found.item.label : 'Visão geral';
  return (
    <AdminShell me={me.data} tab={tab} crumbs={found ? [found.dept.label, found.item.label] : ['Visão geral']} title={title} subtitle={found ? SUB[tab] : `${new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(new Date()).replace(/^./, (c) => c.toUpperCase())} · dados reais do banco`} actions={!tab ? <OverviewHeaderActions /> : tab === 'biblioteca' && !id ? <LibraryActions /> : tab === 'revisao' && !id ? <ReviewActions /> : tab === 'integridade' && !id ? <IntegrityActions /> : tab === 'congressos' ? <CongressActions onNew={() => setCreating(true)} /> : tab === 'equipe' ? <Link to="/admin/equipe?convidar=1" className="btn btn-primary no-underline">+ Convidar pessoa</Link> : undefined}>
      {denied ? <NoAccess area={found!.item.label} /> : found?.item.soon ? <Soon label={found.item.label} /> : (
        <div className="grid gap-6">
          {!tab && <AdminOverview />}
          {tab === 'revisao' && (id ? <ReviewDetail id={id} /> : <ReviewQueue />)}
          {tab === 'edicoes' && <Editions />}
          {tab === 'jobs' && <Jobs />}
          {tab === 'fontes' && (id ? <SourceDetail slug={id} /> : <Sources />)}
          {tab === 'categorias' && <Topics />}
          {tab === 'interativo' && <Interactive isAdmin={isAdmin} />}
          {tab === 'custos' && <AiTabs costs={<Costs />} />}
          {tab === 'relatos' && <Reports />}
          {tab === 'comentarios' && <ComentariosAdmin />}
          {tab === 'congressos' && <Congresses creating={creating} onDone={() => setCreating(false)} />}
          {tab === 'solicitacoes' && <SupportAdmin id={id} />}
          {tab === 'monitoramento' && <Monitor />}
          {tab === 'avaliacoes' && <Evaluations />}
          {tab === 'biblioteca' && (id ? <ArticleDetail id={id} /> : <Library />)}
          {tab === 'financeiro' && <Finance />}
          {tab === 'assinaturas' && <Subscriptions />}
          {tab === 'transacoes' && <Transactions />}
          {tab === 'flags' && <Flags />}
          {tab === 'planos' && <Plans />}
          {tab === 'usuarios' && (id ? <AccountDetail id={id} /> : <Accounts />)}
          {tab === 'equipe' && <TeamTabs people={<Users />} />}
          {tab === 'gestao' && <Team />}
          {tab === 'integridade' && (id ? <Investigation id={id} /> : <Integrity />)}
          {tab === 'auditoria' && <Audit />}
          {tab === 'seguranca' && <SecurityLgpd />}
          {tab === 'analytics' && <Analytics />}
          {tab === 'marketing' && <Marketing />}
          {tab === 'newsletter' && <Newsletter />}
          {tab === 'configuracoes' && <GeneralSettings />}
          {tab === 'integracoes' && <Integrations />}
          {tab && !found && <Empty title="Página não encontrada no painel" />}
        </div>
      )}
    </AdminShell>
  );
}

/** Monitoramento: só o que o banco já registra (jobs e fontes). Uptime e latência externos: [PENDENTE]. */
function Monitor() {
  const o = useQuery({ queryKey: ['admin', '/admin/overview'], queryFn: () => api<{ jobs: Record<string, number> }>('/admin/overview') });
  return (
    <>
      {o.data && <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{['queued', 'running', 'failed', 'blocked'].map((k) => <div key={k} className="border-t border-ink pt-3"><p className="m-0 text-[13px] text-muted">Jobs {({ queued: 'na fila', running: 'rodando', failed: 'com falha', blocked: 'bloqueados' } as Record<string, string>)[k]}</p><p className="tnum m-0 font-serif text-3xl font-semibold">{o.data.jobs[k] ?? 0}</p></div>)}</div>}
      <Simple path="/admin/sources" cols={[['name', 'Fonte'], ['status', 'Situação'], ['last_success_at', 'Último sucesso', (r) => (r.last_success_at ? fmtDateTime(r.last_success_at as string) : '—')], ['last_error', 'Último erro']]} />
    </>
  );
}

function NoAccess({ area }: { area: string }) {
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <div className="grid max-w-md justify-items-center gap-3 text-center">
        <Lock size={22} aria-hidden className="text-muted" />
        <h3 className="m-0 font-serif text-2xl font-semibold">Esta área é do administrador</h3>
        <p className="m-0 text-sm text-muted">Seu papel (editor) não inclui {area}. Se precisa dela, peça a um administrador: a mudança de papel fica na auditoria.</p>
        <Link to="/admin" className="btn no-underline">‹ Voltar à visão geral</Link>
      </div>
    </div>
  );
}
