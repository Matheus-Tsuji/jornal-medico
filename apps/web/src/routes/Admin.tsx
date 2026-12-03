// Painel editorial interno. A UI esconde o que não cabe ao papel, mas quem decide é o servidor.
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { congressStatuses, supportCategoryLabels, supportStatusLabels, type AiAnalysis, type CongressDto, type SupportStatus, type SupportTicketDto } from '@jm/contracts';
import { Messages, StatusChip, TicketTable } from '../components/SupportThread';
import { api, ApiError, fmtBRL, fmtDateTime, useMe } from '../lib/api';
import { Empty, ErrorState, Loading } from '../components/ui';
import AdminOverview, { OverviewHeaderActions } from './AdminOverview';
import { Account, AdminShell, Evaluations, findItem, Library, Soon, Subscriptions, Team, Transactions } from './AdminShell';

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


function Reviews() {
  const [status, setStatus] = useState('');
  const q = useAdmin<{ items: Row[] }>(`/admin/reviews${status ? `?status=${status}` : ''}`, [status]);
  return (
    <div>
      <label className="mb-3 flex items-center gap-2 text-sm">Situação
        <select className="input !w-auto !min-h-10" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Pendentes (em revisão + bloqueadas)</option>
          {['in_review', 'blocked', 'published', 'rejected', 'superseded', 'demo'].map((x) => <option key={x} value={x}>{pt(x)}</option>)}
        </select>
      </label>
      {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : (
        <Table rows={q.data!.items} cols={[
          ['headline', 'Análise', (r) => <Link className="link" to={`/admin/revisao/${s(r.id)}`}>{s(r.headline ?? r.original_title)}</Link>],
          ['status', 'Situação', (r) => <span className={`chip ${r.status === 'blocked' ? 'chip-danger' : ''}`}>{pt(r.status)}{r.is_demo ? ' · demonstração' : ''}</span>],
          ['flags', 'Sinalizações', (r) => (r.flags as string[]).join(', ') || '—'],
          ['validation', 'Validação', (r) => `${(r.validation as string[]).length} aviso(s)`],
          ['created_at', 'Criada', (r) => fmtDateTime(r.created_at as string)],
        ]} />
      )}
    </div>
  );
}

function ReviewDetail({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useAdmin<{ analysis: Row & { payload: AiAnalysis; validation: string[] }; results: Row[]; claims: Row[]; article: Row & { authors: string[]; publication_types: string[] }; sources: Row[]; reviews: Row[]; versions: Row[] }>(`/admin/reviews/${id}`, [id]);
  const [just, setJust] = useState('');
  const [edits, setEdits] = useState<{ editorialHeadline?: string; summary?: string; inShort?: string }>({});
  const decide = useMutation({
    mutationFn: (decision: string) => api(`/admin/reviews/${id}/decision`, { method: 'POST', body: { decision, justification: just, ...(Object.keys(edits).length ? { edits } : {}) } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const { analysis: a, article, results, sources, reviews } = q.data!;
  const p = a.payload;
  const reviewable = ['in_review', 'blocked'].includes(a.status as string);
  return (
    <div className="grid gap-6">
      <Link to="/admin/revisao" className="link text-sm">← Voltar à fila</Link>
      <div>
        <p className="kicker m-0 text-muted">Versão {s(a.version)} · {s(a.status)} · modelo {s(a.model)} · prompt {s(a.prompt_version)} · escopo {s(a.input_scope)}</p>
        <h2 className="m-0 font-serif text-2xl font-bold">{p.editorialHeadline ?? s(article.original_title)}</h2>
        <p className="m-0 text-sm text-muted">{s(article.original_title)} · PMID {s(article.pmid)} · DOI {s(article.doi)} {article.retraction_status !== 'none' && <strong className="text-danger">· {s(article.retraction_status)}</strong>}</p>
      </div>
      {(a.validation.length > 0 || p.reviewFlags.length > 0) && (
        <div className="border-l-4 border-warning bg-warning-soft px-4 py-3 text-sm">
          <p className="m-0 font-bold text-warning">Sinalizações: {p.reviewFlags.join(', ') || '—'}</p>
          <ul className="m-0 mt-1 pl-5">{a.validation.map((v) => <li key={v}>{v}</li>)}</ul>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="border border-line bg-surface p-4">
          <h3 className="kicker m-0 mb-2">Material de origem (uso interno)</h3>
          {sources.map((src) => (
            <div key={s(src.external_id)} className="text-sm">
              <p className="m-0 text-xs text-muted">ID {s(src.external_id)} · licença {s(src.license)} · obtido {fmtDateTime(src.retrieved_at as string)}</p>
              <pre className="mt-2 font-serif text-[0.95rem] leading-relaxed whitespace-pre-wrap">{s(src.abstract_text)}</pre>
            </div>
          ))}
        </section>
        <section className="grid content-start gap-3 text-sm">
          <h3 className="kicker m-0">Extração</h3>
          <p className="m-0"><strong>Desenho:</strong> {p.studyDesign} · <strong>População:</strong> {s(p.population?.description)} · <strong>n:</strong> {s(p.population?.sampleSize)}</p>
          <Table rows={results} cols={[['outcome', 'Desfecho'], ['measure', 'Medida'], ['estimate_raw', 'Estimativa'], ['ci_raw', 'IC'], ['p_raw', 'p'], ['evidence_quote', 'Trecho']]} />
          <p className="m-0"><strong>Limitações:</strong> {p.limitations.join(' · ') || '—'}</p>
          <p className="m-0"><strong>Ausentes:</strong> {p.missingFields.map((m) => `${m.field} (${m.reason})`).join(', ') || '—'}</p>
        </section>
      </div>
      {reviewable ? (
        <form className="grid gap-3 border-t-2 border-ink pt-4" onSubmit={(e) => e.preventDefault()}>
          <h3 className="m-0 font-serif text-xl font-bold">Texto editorial</h3>
          {(['editorialHeadline', 'inShort', 'summary'] as const).map((k) => (
            <label key={k} className="grid gap-1 text-sm font-semibold">{{ editorialHeadline: 'Manchete', inShort: 'Em poucas palavras', summary: 'Resumo' }[k]}
              <textarea className="input min-h-16 py-2 font-normal" defaultValue={p[k] ?? ''} onChange={(e) => setEdits({ ...edits, [k]: e.target.value })} />
            </label>
          ))}
          <label className="grid gap-1 text-sm font-semibold">Justificativa da decisão (obrigatória)
            <textarea className="input min-h-16 py-2 font-normal" value={just} onChange={(e) => setJust(e.target.value)} placeholder="Ex.: números conferidos com o abstract; IC e p batem." />
          </label>
          {decide.error && <p role="alert" className="m-0 text-danger">{(decide.error as ApiError).message}</p>}
          {decide.isSuccess && <p role="status" className="m-0 text-primary">Decisão registrada.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={decide.isPending || just.trim().length < 5} onClick={() => decide.mutate('approve')}>Aprovar e publicar análise</button>
            <button type="button" className="btn btn-ghost" disabled={decide.isPending || just.trim().length < 5} onClick={() => decide.mutate('request_changes')}>Pedir ajustes</button>
            <button type="button" className="btn btn-danger" disabled={decide.isPending || just.trim().length < 5} onClick={() => decide.mutate('reject')}>Rejeitar</button>
          </div>
        </form>
      ) : <p className="text-sm text-muted">Esta versão não está em revisão (análises publicadas são imutáveis; correções geram nova versão).</p>}
      {typeof article.slug === 'string' && <ImagemArtigo slug={article.slug} />}
      <section>
        <h3 className="kicker">Histórico de decisões</h3>
        <Table rows={reviews} cols={[['created_at', 'Data', (r) => fmtDateTime(r.created_at as string)], ['reviewer', 'Editor'], ['decision', 'Decisão'], ['justification', 'Justificativa']]} />
      </section>
    </div>
  );
}

function Editions() {
  const qc = useQueryClient();
  const [date, setDate] = useState(today());
  const list = useAdmin<{ items: Row[] }>('/admin/editions');
  const preview = useQuery({ queryKey: ['admin', 'preview', date], queryFn: () => api<{ status: string | null; editionId: string | null; edition: { headline: { headline: string } | null; secondary: unknown[]; sections: unknown[] } | null }>(`/admin/editions/${date}/preview`), retry: false });
  const act = useMutation({
    mutationFn: (a: 'compose' | 'publish') => api(`/admin/editions/${date}/${a}`, a === 'publish' ? { method: 'POST', body: preview.data?.editionId ? { editionId: preview.data.editionId } : {} } : { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">Data da edição<input type="date" className="input !w-auto" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <button type="button" className="btn btn-ghost" onClick={() => act.mutate('compose')} disabled={act.isPending}>Compor rascunho</button>
        <button type="button" className="btn btn-primary" onClick={() => act.mutate('publish')} disabled={act.isPending}>Publicar rascunho</button>
      </div>
      {act.error && <p role="alert" className="m-0 text-danger">{(act.error as ApiError).message}</p>}
      <div className="border border-line bg-surface p-3 text-sm">
        <p className="kicker m-0 text-muted">Prévia ({preview.data?.status ?? 'sem edição'})</p>
        {preview.data?.edition ? <p className="m-0">Manchete: <strong>{preview.data.edition.headline?.headline ?? '—'}</strong> · {preview.data.edition.secondary.length} secundárias · {preview.data.edition.sections.length} seções</p> : <p className="m-0 text-muted">Sem rascunho para esta data.</p>}
      </div>
      {list.data && <Table rows={list.data.items} cols={[['edition_date', 'Data'], ['version', 'Versão'], ['status', 'Situação'], ['is_demo', 'Demo', (r) => (r.is_demo ? 'sim' : 'não')], ['items', 'Itens'], ['published_at', 'Publicada', (r) => (r.published_at ? fmtDateTime(r.published_at as string) : '—')]]} />}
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
    <div className="grid gap-4">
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
    <div className="grid gap-3 text-sm">
      <p className="m-0">{d.pricing.note} Tabela: <code>{s(d.pricing.version)}</code> (USD).</p>
      <p className="m-0">Artigos processados: {s(d.totals.processed ?? 0)} · aprovados: {s(d.totals.approved ?? 0)} · custo estimado: {d.totals.cost_usd != null ? `US$ ${Number(d.totals.cost_usd).toFixed(4)}` : 'não calculado'} · limites: {s(d.budget.maxArticlesPerDay)} artigos/dia, diário US$ {s(d.budget.dailyUsd)}, mensal US$ {s(d.budget.monthlyUsd)}</p>
      <Table rows={d.byDay} cols={[['day', 'Dia'], ['task', 'Tarefa'], ['model', 'Modelo'], ['calls', 'Chamadas'], ['input_tokens', 'Entrada'], ['cached_tokens', 'Cache'], ['output_tokens', 'Saída'], ['articles', 'Artigos'], ['cost_usd', 'Custo est. (USD)', (r) => (r.cost_usd != null ? Number(r.cost_usd).toFixed(4) : 'sem preço')]]} />
    </div>
  );
}

function Flags() {
  const qc = useQueryClient();
  const q = useAdmin<{ items: Row[] }>('/admin/flags');
  const m = useMutation({ mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) => api(`/admin/flags/${key}`, { method: 'PATCH', body: { enabled } }), onSuccess: () => qc.invalidateQueries() });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  return (
    <div className="grid gap-2">
      {m.error && <p role="alert" className="m-0 text-danger">{(m.error as ApiError).message}</p>}
      {q.data!.items.map((f) => (
        <label key={s(f.key)} className="flex min-h-11 items-center gap-3 border-b border-line">
          <input type="checkbox" className="size-5" checked={f.enabled === 1} onChange={(e) => m.mutate({ key: f.key as string, enabled: e.target.checked })} />
          <code>{s(f.key)}</code><span className="text-sm text-muted">{s(f.description)}</span>
        </label>
      ))}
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
    </div>
  );
}

function Users() {
  const qc = useQueryClient();
  const m = useMutation({ mutationFn: ({ id, role }: { id: string; role: string }) => api(`/admin/users/${id}`, { method: 'PATCH', body: { role } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }) });
  return (
    <>
      {m.error && <p role="alert" className="text-danger">{(m.error as ApiError).message}</p>}
      <Simple path="/admin/users" cols={[['email', 'E-mail'], ['status', 'Situação'], ['created_at', 'Criado', (r) => fmtDateTime(r.created_at as string)],
        ['role', 'Papel', (r) => (
          <select className="input !min-h-9 !w-auto" value={r.role as string} onChange={(e) => { if (confirm(`Mudar o papel de ${s(r.email)} para ${e.target.value}? Fica registrado na auditoria.`)) m.mutate({ id: r.id as string, role: e.target.value }); }} aria-label={`Papel de ${s(r.email)}`}>
            <option value="reader">leitor</option><option value="editor">editor</option><option value="admin">admin</option>
          </select>
        )]]} />
    </>
  );
}


type StaffTicket = SupportTicketDto & { name?: string; email?: string; errorCode?: string | null; page?: string | null; techInfo?: { browser: string; page: string; at: string } | null };

/** Solicitações da central de ajuda: fila, conversa e resposta da equipe (o leitor é avisado por e-mail). */
function SupportAdmin({ id }: { id?: string }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const [body, setBody] = useState('');
  const [next, setNext] = useState<SupportStatus>('aguardando_voce');
  const list = useAdmin<{ items: SupportTicketDto[] }>(`/admin/support${status ? `?status=${status}` : ''}`, [status]);
  const one = useQuery({ queryKey: ['admin', 'support', id], enabled: !!id, queryFn: () => api<StaffTicket>(`/admin/support/${id}`) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const reply = useMutation({ mutationFn: () => api(`/admin/support/${id}/messages`, { method: 'POST', body: { body, status: next } }), onSuccess: () => { setBody(''); refresh(); } });
  const setSt = useMutation({ mutationFn: (st: SupportStatus) => api(`/admin/support/${id}`, { method: 'PATCH', body: { status: st } }), onSuccess: refresh });
  const nav = useNavigate();
  const t = one.data;
  return (
    <div className="grid gap-6">
      <label className="flex items-center gap-2 text-sm">Situação
        <select className="input !min-h-9 !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todas em aberto</option>
          {Object.entries(supportStatusLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      {list.isLoading ? <Loading /> : list.error ? <ErrorState error={list.error} /> : list.data!.items.length ? <TicketTable items={list.data!.items} selected={id} onOpen={(tid) => nav(`/admin/solicitacoes/${tid}`)} /> : <p className="text-muted">Nenhuma solicitação.</p>}
      {id && (one.isLoading ? <Loading /> : one.error ? <ErrorState error={one.error} /> : t && (
        <section className="grid max-w-3xl gap-4 rounded-lg border border-line bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><p className="kicker m-0 text-muted tnum">{t.protocol} · {supportCategoryLabels[t.category]}{t.lgpdKind ? ' · LGPD' : ''}</p><h2 className="mt-1 mb-0 font-serif text-xl font-semibold">{t.subject}</h2></div>
            <StatusChip s={t.status} />
          </div>
          <dl className="m-0 grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted">Leitor</dt><dd className="m-0">{s(t.name)} · {s(t.email)}</dd>
            <dt className="text-muted">Erro / página</dt><dd className="m-0">{s(t.errorCode)} · {s(t.page)}</dd>
            {t.techInfo && <><dt className="text-muted">Técnico</dt><dd className="m-0 break-all text-xs">{t.techInfo.browser} · {t.techInfo.page} · {t.techInfo.at}</dd></>}
          </dl>
          <Messages t={t} readerLabel={t.name ?? 'Leitor'} />
          {t.attachments && t.attachments.length > 0 && (
            <ul className="m-0 grid list-none gap-1 p-0 text-sm" aria-label="Anexos">
              {t.attachments.map((a) => <li key={a.id}><a className="link" href={`/api/v1/support/attachments/${a.id}`} download>{a.filename}</a> <span className="text-xs text-muted">· {a.author} · {fmtDateTime(a.createdAt)}</span></li>)}
            </ul>
          )}
          <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) reply.mutate(); }}>
            <label htmlFor="resp-equipe" className="text-sm font-semibold">Resposta da equipe</label>
            <textarea id="resp-equipe" rows={4} className="input py-2" value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} />
            <div className="flex flex-wrap items-center gap-2">
              <select className="input !min-h-10 !w-auto" value={next} onChange={(e) => setNext(e.target.value as SupportStatus)} aria-label="Situação depois da resposta">
                {(['aguardando_voce', 'respondida', 'em_andamento', 'encerrada'] as const).map((k) => <option key={k} value={k}>{supportStatusLabels[k]}</option>)}
              </select>
              <button className="btn btn-primary" disabled={reply.isPending || !body.trim()}>Responder</button>
              {t.status !== 'encerrada' && <button type="button" className="btn btn-ghost" onClick={() => setSt.mutate('encerrada')}>Encerrar sem responder</button>}
            </div>
            {(reply.error || setSt.error) && <p role="alert" className="m-0 text-sm text-danger">{(reply.error || setSt.error)?.message}</p>}
          </form>
        </section>
      ))}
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
function ComentariosAdmin() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('visible');
  const q = useAdmin<{ items: Row[] }>(`/admin/comments?status=${status}`, [status]);
  const m = useMutation({ mutationFn: ({ id, st }: { id: string; st: string }) => api(`/admin/comments/${id}`, { method: 'PATCH', body: { status: st, reason: st === 'hidden' ? 'Moderação da equipe' : null } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }) });
  return (
    <div className="grid gap-3">
      <label className="flex items-center gap-2 text-sm">Situação
        <select className="input !min-h-9 !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}><option value="visible">Visíveis</option><option value="hidden">Ocultos</option></select>
      </label>
      {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : (
        <Table rows={q.data!.items} cols={[
          ['article_title', 'Artigo', (r) => <Link className="link" to={`/artigos/${s(r.article_slug)}`}>{s(r.article_title)}</Link>],
          ['author', 'Autor'], ['body', 'Comentário'], ['created_at', 'Data', (r) => fmtDateTime(r.created_at as string)],
          ['id', 'Ação', (r) => <button type="button" className="btn btn-ghost !min-h-9" onClick={() => m.mutate({ id: r.id as string, st: r.status === 'hidden' ? 'visible' : 'hidden' })}>{r.status === 'hidden' ? 'Reexibir' : 'Ocultar'}</button>],
        ]} />
      )}
    </div>
  );
}

const congressoVazio = { name: '', area: '', startsOn: '', endsOn: '', location: '', siteUrl: '', source: '', status: 'confirmado', statusDocument: '' };
/** Agenda de congressos: só datas confirmadas em fonte pública; cancelamento/adiamento com o comunicado. */
function CongressosAdmin() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'congresses'], queryFn: () => api<{ items: CongressDto[] }>('/congresses?past=1') });
  const [edit, setEdit] = useState<string | null>(null);
  const [f, setF] = useState(congressoVazio);
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, location: f.location.trim() || null, source: f.source.trim() || null, statusDocument: f.statusDocument.trim() || null };
      return edit ? api(`/admin/congresses/${edit}`, { method: 'PUT', body }) : api('/admin/congresses', { method: 'POST', body });
    },
    onSuccess: () => { setEdit(null); setF(congressoVazio); void qc.invalidateQueries(); },
  });
  const del = useMutation({ mutationFn: (id: string) => api(`/admin/congresses/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries() });
  const field = (k: keyof typeof congressoVazio, label: string, type = 'text') => (
    <label className="grid gap-1 text-sm">{label}<input type={type} className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  );
  const startEdit = (c: CongressDto) => { setEdit(c.id); setF({ name: c.name, area: c.area, startsOn: c.startsOn, endsOn: c.endsOn, location: c.location ?? '', siteUrl: c.siteUrl, source: c.source ?? '', status: c.status, statusDocument: c.statusDocument ?? '' }); };
  return (
    <div className="grid gap-6">
      <form className="grid gap-3 rounded-lg border border-line bg-surface p-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <h2 className="m-0 text-lg font-semibold">{edit ? 'Editar congresso' : 'Novo congresso'}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {field('name', 'Nome')}{field('area', 'Área')}{field('startsOn', 'Início', 'date')}{field('endsOn', 'Fim', 'date')}
          {field('location', 'Local (vazio = a confirmar)')}{field('siteUrl', 'Site oficial (https://)')}{field('source', 'Onde a data foi conferida')}
          <label className="grid gap-1 text-sm">Situação
            <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{congressStatuses.map((x) => <option key={x} value={x}>{x}</option>)}</select>
          </label>
          {f.status !== 'confirmado' && field('statusDocument', 'Comunicado da organização')}
        </div>
        {save.error && <p role="alert" className="m-0 text-sm text-danger">{save.error.message}</p>}
        <div className="flex gap-2"><button className="btn btn-primary" disabled={save.isPending}>Salvar</button>{edit && <button type="button" className="btn btn-ghost" onClick={() => { setEdit(null); setF(congressoVazio); }}>Cancelar edição</button>}</div>
      </form>
      {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : (
        <Table rows={q.data!.items as unknown as Row[]} cols={[
          ['name', 'Congresso'], ['startsOn', 'Início'], ['endsOn', 'Fim'], ['location', 'Local'], ['status', 'Situação'], ['phase', 'Fase'],
          ['id', 'Ações', (r) => {
            const c = r as unknown as CongressDto;
            return <span className="flex gap-1"><button type="button" className="btn btn-ghost !min-h-9" onClick={() => startEdit(c)}>Editar</button><button type="button" className="btn btn-ghost !min-h-9" onClick={() => { if (confirm(`Apagar "${c.name}"?`)) del.mutate(c.id); }}>Apagar</button></span>;
          }],
        ]} />
      )}
    </div>
  );
}

const SUB: Record<string, string> = {
  revisao: 'Fila de análises geradas aguardando decisão humana', edicoes: 'Uma edição por dia às 06:00', congressos: 'Agenda de congressos médicos',
  biblioteca: 'Todos os artigos ingeridos e a situação da análise', assinaturas: 'Quem assina o Pro · gateway em modo de teste', transacoes: 'Eventos de pagamento recebidos',
  relatos: 'Relatos de erro enviados pelos leitores', fontes: 'De onde vêm os estudos', jobs: 'Ingestão e processamento automático', custos: 'Uso de IA registrado no servidor',
  comentarios: 'Moderação dos comentários', solicitacoes: 'Pedidos da central de ajuda', avaliacoes: 'Respostas do formulário "Ajude-nos a melhorar"',
  planos: 'Grátis e Pro · cobrança em modo de teste', flags: 'Recursos ligados e desligados', usuarios: 'Contas e papéis', equipe: 'Papéis de quem acessa o painel', gestao: 'Entregas registradas no painel · só administradores', integridade: 'Análises bloqueadas por checagem de integridade', auditoria: 'Registro imutável das ações da equipe',
};

export default function Admin() {
  const me = useMe();
  const rest = useParams()['*'] ?? '';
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
  const title = found ? found.item.label : 'Visão geral';
  return (
    <AdminShell me={me.data} tab={tab} crumbs={found ? [found.dept.label, found.item.label] : ['Visão geral']} title={title} subtitle={found ? SUB[tab] : `${new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(new Date()).replace(/^./, (c) => c.toUpperCase())} · dados reais do banco`} actions={tab ? undefined : <OverviewHeaderActions />}>
      {denied ? <Empty title="Sem permissão para esta área" /> : found?.item.soon ? <Soon label={found.item.label} /> : (
        <div className="grid gap-6">
          {!tab && <AdminOverview />}
          {tab === 'revisao' && (id ? <ReviewDetail id={id} /> : <Reviews />)}
          {tab === 'edicoes' && <Editions />}
          {tab === 'jobs' && <Jobs />}
          {tab === 'fontes' && <Simple path="/admin/sources" cols={[['name', 'Fonte'], ['status', 'Situação'], ['enabled', 'Ativa', (r) => (r.enabled ? 'sim' : 'não')], ['last_success_at', 'Último sucesso', (r) => (r.last_success_at ? fmtDateTime(r.last_success_at as string) : '—')], ['last_error', 'Último erro'], ['license_notes', 'Licença/termos']]} />}
          {tab === 'custos' && <Costs />}
          {tab === 'relatos' && <Simple path="/admin/reports" cols={[['original_title', 'Artigo', (r) => <Link className="link" to={`/artigos/${s(r.slug)}`}>{s(r.original_title)}</Link>], ['message', 'Relato'], ['status', 'Situação'], ['created_at', 'Data', (r) => fmtDateTime(r.created_at as string)]]} />}
          {tab === 'comentarios' && <ComentariosAdmin />}
          {tab === 'congressos' && <CongressosAdmin />}
          {tab === 'solicitacoes' && <SupportAdmin id={id} />}
          {tab === 'monitoramento' && <Monitor />}
          {tab === 'avaliacoes' && <Evaluations />}
          {tab === 'biblioteca' && <Library />}
          {tab === 'assinaturas' && <Subscriptions />}
          {tab === 'transacoes' && <Transactions />}
          {tab === 'flags' && <Flags />}
          {tab === 'planos' && <Plans />}
          {tab === 'usuarios' && <Users />}
          {tab === 'equipe' && <Users />}
          {tab === 'gestao' && <Team />}
          {tab === 'integridade' && <Library initial="blocked" />}
          {tab === 'auditoria' && <Simple path="/admin/audit" cols={[['created_at', 'Data', (r) => fmtDateTime(r.created_at as string)], ['actor', 'Ator'], ['action', 'Ação'], ['target_type', 'Alvo'], ['detail', 'Detalhe']]} />}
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
