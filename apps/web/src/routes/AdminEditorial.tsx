// Seção 02 — Editorial, copiada do Figma "Telas Jornal Médico (Copy Tsuji)", página Dashboard.
// Layout fixo; só os dados mudam. Ação sem backend aparece desabilitada com o motivo, nunca finge que funcionou.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type CongressDto } from '@jm/contracts';
import { Drawer, toast } from './AdminShell';
import { ChevronLeft, ChevronRight, Info, SlidersHorizontal, Archive, ArrowRight, Ban, CalendarDays, ChevronDown, Columns2, Copy, Download, ExternalLink, Eye, History, ListFilter, MoreVertical, Plus, Search, Send, Trash2, Upload } from 'lucide-react';
import { api, ApiError, fmtDateTime, useTopics } from '../lib/api';
import { ErrorState, Loading } from '../components/ui';

type Row = Record<string, string | number | null>;
const int = (v: number) => new Intl.NumberFormat('pt-BR').format(v);
const ddmm = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—');

const TYPES: Record<string, string> = {
  'Randomized Controlled Trial': 'Ensaio clínico', 'Clinical Trial': 'Ensaio clínico', 'Meta-Analysis': 'Metanálise', 'Systematic Review': 'Revisão sistemática',
  'Observational Study': 'Estudo observacional', 'Cohort Studies': 'Coorte', 'Review': 'Revisão', 'Case Reports': 'Relato de caso', 'Journal Article': 'Artigo',
  'Comparative Study': 'Estudo comparativo', 'Multicenter Study': 'Estudo multicêntrico', 'Practice Guideline': 'Diretriz', 'Guideline': 'Diretriz', 'Editorial': 'Editorial', 'Letter': 'Carta',
};
const studyType = (json: string | null) => { const list = JSON.parse(json || '[]') as string[]; const k = list.find((t) => TYPES[t] && t !== 'Journal Article') ?? list[0]; return k ? (TYPES[k] ?? k) : 'Tipo não informado'; };

// Estado editorial e validação na linguagem do Figma.
function editorial(r: Row): [string, string] {
  if (r.retraction_status !== 'none') return ['Retratado', 'text-primary'];
  switch (r.analysis_status) {
    case 'published': return ['Publicado', 'bg-success-soft text-success'];
    case 'in_review': return ['Aguardando revisão', 'bg-[#F6EACD] text-[#7C4E06]'];
    case 'blocked': return ['Bloqueado', 'bg-primary-soft text-primary'];
    case 'rejected': return ['Rejeitado', 'bg-[#EAE3D4] text-muted'];
    case 'demo': return ['Demonstração', 'bg-[#EAE3D4] text-muted'];
    default: return ['Coletado', 'bg-[#EAE3D4] text-muted'];
  }
}
function validation(r: Row): [string, string] {
  if (r.retraction_status !== 'none') return ['Em investigação', 'text-primary'];
  if (r.decision === 'approve') return ['Aprovada', 'bg-success-soft text-success'];
  if (r.decision === 'reject') return ['Reprovada', 'bg-primary-soft text-primary'];
  if (r.decision === 'request_changes') return ['Correção pedida', 'bg-[#F6EACD] text-[#7C4E06]'];
  if (r.analysis_status === 'in_review' || r.analysis_status === 'blocked') return ['Pendente', 'bg-[#EAE3D4] text-muted'];
  return ['—', 'bg-[#EAE3D4] text-muted'];
}
const Pill = ({ c }: { c: [string, string] }) => <span className={`inline-block rounded-md px-2 py-0.5 text-[13px] font-medium whitespace-nowrap ${c[1]}`}>{c[0]}</span>;

export function LibraryActions() {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState<'one' | 'many' | null>(params.has('novo') ? 'one' : null);
  const close = () => { setOpen(null); if (params.has('novo')) setParams({}, { replace: true }); };
  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => setOpen('many')}><Upload size={16} aria-hidden /> Importar</button>
      <button type="button" className="btn btn-primary" onClick={() => setOpen('one')}><Plus size={16} aria-hidden /> Novo artigo</button>
      {open && <ImportArticles many={open === 'many'} onClose={close} />}
    </>
  );
}

/** Novo artigo / Importar: PMIDs do PubMed entram na fila de análise como os da coleta (nada é publicado sem revisão). */
function ImportArticles({ many, onClose }: { many: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const topics = useTopics();
  const [ids, setIds] = useState('');
  const [topic, setTopic] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const list = [...new Set(ids.split(/[\s,;]+/).filter(Boolean))].slice(0, 50);
    setBusy(true); setLog([]);
    for (const pmid of list) {
      try {
        const r = await api<{ inserted: boolean; queued: boolean; title: string }>('/admin/articles/import', { method: 'POST', body: { pmid, topic } });
        setLog((l) => [...l, `${pmid}: ${r.inserted ? 'importado' : 'já estava na biblioteca'}${r.queued ? ', na fila de análise' : ''} · ${r.title}`]);
      } catch (e) { setLog((l) => [...l, `${pmid}: ${(e as ApiError).message}`]); }
    }
    setBusy(false);
    void qc.invalidateQueries({ queryKey: ['admin'] });
  };
  const opts = (topics.data ?? []).filter((t) => t.enabled && t.level !== 'tema');
  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="novo-artigo-t" className="admin-light text-ink fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="grid w-[min(520px,100%)] gap-4 rounded-xl bg-[#F8F4EA] p-6 text-left shadow-xl" onSubmit={(e) => { e.preventDefault(); void run(); }}>
        <div><h2 id="novo-artigo-t" className="m-0 font-serif text-2xl font-semibold">{many ? 'Importar artigos' : 'Novo artigo'}</h2><p className="m-0 mt-1 text-sm text-muted">Busca no PubMed e coloca na fila de análise. A publicação continua dependendo da revisão médica.</p></div>
        <label className="grid gap-1 text-sm font-semibold">{many ? 'PMIDs (um por linha ou separados por vírgula, até 50)' : 'PMID'}
          {many ? <textarea required rows={4} value={ids} onChange={(e) => setIds(e.target.value)} className="input font-normal" placeholder="43055209, 41234567" />
            : <input required inputMode="numeric" pattern="\d{1,9}" value={ids} onChange={(e) => setIds(e.target.value)} className="input font-normal" placeholder="43055209" />}
        </label>
        <label className="grid gap-1 text-sm font-semibold">Tema
          <select required value={topic} onChange={(e) => setTopic(e.target.value)} className="input font-normal">
            <option value="">Escolha a área ou especialidade</option>
            {opts.map((t) => <option key={t.slug} value={t.slug}>{t.level === 'subarea' ? `— ${t.label}` : t.label}</option>)}
          </select>
        </label>
        {log.length > 0 && <ul className="m-0 grid max-h-40 list-none gap-1 overflow-y-auto rounded-md bg-surface p-3 text-sm">{log.map((l) => <li key={l}>{l}</li>)}</ul>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>{log.length ? 'Fechar' : 'Cancelar'}</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Importando…' : many ? 'Importar' : 'Importar artigo'}</button>
        </div>
      </form>
    </div>,
    document.body,

  );
}

const TABS: [string, string][] = [['todos', 'Todos'], ['andamento', 'Em andamento'], ['agendados', 'Agendados'], ['publicados', 'Publicados'], ['rejeitados', 'Rejeitados'], ['arquivados', 'Arquivados'], ['retratados', 'Retratados'], ['coletados', 'Só coletados']];
const PERIODS: [string, string][] = [['', 'Coleta: tudo'], ['7', 'Coleta: 7 dias'], ['30', 'Coleta: 30 dias'], ['90', 'Coleta: 90 dias'], ['365', 'Coleta: 12 meses']];

export function Library({ status }: { status?: string }) {
  const [tab, setTab] = useState('todos');
  const [q, setQ] = useState('');
  const [f, setF] = useState({ area: '', journal: '', type: '', days: '' });
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const qcLib = useQueryClient();
  const params = new URLSearchParams(Object.entries({ tab, q, ...f, page: String(page), status: status ?? '' }).filter(([, v]) => v)).toString();
  const r = useQuery({ queryKey: ['admin', 'library', params], queryFn: () => api<{ items: Row[]; total: number; counts: Record<string, number>; options: { areas: { id: string; label: string }[]; journals: { id: string; label: string }[]; types: string[] } }>(`/admin/library?${params}`), placeholderData: (p) => p });
  useEffect(() => { setPage(1); setSel(new Set()); }, [tab, q, f.area, f.journal, f.type, f.days]);
  const d = r.data;
  const rows = d?.items ?? [];
  const bulk = useMutation({
    mutationFn: (action: 'archive' | 'unarchive' | 'analyze') => api<{ changed: number }>('/admin/library/bulk', { method: 'POST', body: { ids: [...sel], action } }),
    onSuccess: (d, action) => { toast(action === 'analyze' ? `${d.changed} artigo(s) na fila de análise.` : `${d.changed} artigo(s) ${action === 'archive' ? 'arquivado(s)' : 'desarquivado(s)'}.`); setSel(new Set()); void qcLib.invalidateQueries({ queryKey: ['admin'] }); },
    onError: (e) => toast((e as Error).message),
  });
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const exportSel = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const pick = rows.filter((x) => sel.has(String(x.id)));
    const csv = ['Título;DOI;PMID;Revista;Estado;Leituras', ...pick.map((x) => [x.title_pt || x.original_title, x.doi, x.pmid, x.journal, editorial(x)[0], x.reads].map(esc).join(';'))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })); a.download = 'artigos-selecionados.csv'; a.click(); URL.revokeObjectURL(a.href);
  };
  return (
    <div className="grid gap-6">
      <div role="tablist" aria-label="Situação" className="flex gap-6 overflow-x-auto border-b border-line">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px flex shrink-0 items-baseline gap-1.5 border-b-2 pb-3 text-[15px] ${tab === k ? 'border-ink font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
            {l}<span className={`tnum text-xs ${tab === k ? 'text-primary' : ''}`}>{d ? int(d.counts[k] ?? 0) : '…'}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-10 w-[280px] items-center gap-2 rounded-lg border border-[#C8BEAA] bg-surface px-3"><Search size={16} aria-hidden className="text-muted" /><input type="search" className="w-full bg-transparent text-sm outline-none" placeholder="Título, autor, DOI ou PMID" aria-label="Buscar artigos" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <Select label="Especialidade" value={f.area} onChange={(v) => setF({ ...f, area: v })} options={d?.options.areas.map((o) => [o.id, o.label]) ?? []} />
        <Select label="Revista" value={f.journal} onChange={(v) => setF({ ...f, journal: v })} options={d?.options.journals.map((o) => [o.id, o.label]) ?? []} />
        <Select label="Tipo de estudo" value={f.type} onChange={(v) => setF({ ...f, type: v })} options={d?.options.types.map((t) => [t, TYPES[t] ?? t]) ?? []} />
        <label className="relative flex h-10 items-center gap-2 rounded-lg border border-[#C8BEAA] bg-surface pr-8 pl-3 text-sm"><CalendarDays size={16} aria-hidden /><select aria-label="Período de coleta" className="appearance-none bg-transparent outline-none" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })}>{PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-2.5" /></label>
        {(f.area || f.journal || f.type || f.days) && <button type="button" className="flex h-10 items-center gap-1.5 px-2 text-sm font-medium text-primary" onClick={() => setF({ area: '', journal: '', type: '', days: '' })}><ListFilter size={16} aria-hidden />Limpar filtros</button>}
      </div>

      {sel.size > 0 && (
        <div className="flex flex-wrap items-center gap-5 rounded-lg bg-[#1C1A17] px-4 py-2.5 text-sm text-[#F4EFE3]">
          <strong>{sel.size} {sel.size === 1 ? 'selecionado' : 'selecionados'}</strong>
          <button type="button" className="flex items-center gap-1.5 font-medium" onClick={exportSel}><Download size={16} aria-hidden />Exportar</button>
          <button type="button" className="flex items-center gap-1.5 font-medium disabled:opacity-50" disabled={bulk.isPending} onClick={() => bulk.mutate('analyze')} title="Coloca na fila de análise os selecionados que ainda não têm análise"><Send size={16} aria-hidden />Encaminhar para revisão</button>
          <button type="button" className="flex items-center gap-1.5 font-medium disabled:opacity-50" disabled={bulk.isPending} onClick={() => { const un = tab === 'arquivados'; if (confirm(un ? `Desarquivar ${sel.size} artigo(s)? Voltam a aparecer no site.` : `Arquivar ${sel.size} artigo(s)? Somem do site; nada é apagado.`)) bulk.mutate(un ? 'unarchive' : 'archive'); }}><Archive size={16} aria-hidden />{tab === 'arquivados' ? 'Desarquivar' : 'Arquivar'}</button>
          <span className="ml-auto text-xs text-[#AAA192]">Publicar e excluir não aparecem em massa</span>
          <button type="button" className="font-semibold" onClick={() => setSel(new Set())}>Limpar seleção</button>
        </div>
      )}

      {r.isLoading ? <Loading /> : r.error ? <ErrorState error={r.error} /> : (
        <div className="overflow-x-auto">
          <table className="tnum w-full min-w-[980px] border-collapse text-left text-sm">
            <thead><tr className="border-b border-line text-[13px] text-muted">
              <th scope="col" className="w-8 pb-3"><span className="sr-only">Selecionar</span></th>
              {['Artigo', 'Tipo · classificação', 'Estado editorial', 'Validação', 'Responsável', 'Leituras', ''].map((h) => <th key={h} scope="col" className={`pb-3 font-medium ${h === 'Leituras' ? 'text-right' : ''}`}>{h}</th>)}
            </tr></thead>
            <tbody>
              {!rows.length && <tr><td colSpan={8} className="py-16 text-center text-muted">Nenhum artigo nesta aba com esses filtros.</td></tr>}
              {rows.map((a) => {
                const id = String(a.id); const on = sel.has(id); const authors = JSON.parse(String(a.authors || '[]')) as string[];
                return (
                  <tr key={id} className={`border-b border-line align-middle ${on ? 'bg-[#F1E2DF]' : ''}`}>
                    <td className="py-4"><input type="checkbox" className="size-4 accent-[#7A1E2C]" checked={on} onChange={() => toggle(id)} aria-label={`Selecionar ${a.original_title}`} /></td>
                    <td className="max-w-[420px] py-4 pr-4">
                      <span className="block font-semibold">{a.title_pt || a.original_title}</span>
                      <span className="block text-[13px] text-muted">{[a.journal ?? 'Revista não informada', authors[0] && `${authors[0]}${authors.length > 1 ? ' et al.' : ''}`].filter(Boolean).join(' · ')}</span>
                      <span className="block text-[13px] text-muted">{[a.doi && `DOI ${a.doi}`, a.pmid && `PMID ${a.pmid}`, `coletado em ${ddmm(String(a.created_at))}`].filter(Boolean).join(' · ')}{a.is_demo ? ' · fictício' : ''}</span>
                    </td>
                    <td className="py-4 pr-4"><span className="block">{studyType(a.publication_types as string)}</span></td>
                    <td className="py-4 pr-4"><Pill c={editorial(a)} /></td>
                    <td className="py-4 pr-4"><Pill c={validation(a)} /></td>
                    <td className="py-4 pr-4 text-[13px] text-muted">{a.reviewer ?? (a.analysis_id ? 'Agente de IA' : '—')}</td>
                    <td className="py-4 pr-2 text-right font-medium">{Number(a.reads) ? int(Number(a.reads)) : '—'}</td>
                    <td className="py-4 text-right"><RowMenu a={a} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {d && (
        <div className="flex items-center justify-between gap-3">
          <p className="m-0 text-sm text-muted">{d.total ? `${(page - 1) * 10 + 1}–${Math.min(page * 10, d.total)} de ${int(d.total)}` : '0 artigos'} · ordenado por data de coleta, mais recente primeiro</p>
          <div className="flex gap-2"><button type="button" className="btn btn-ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button><button type="button" className="btn btn-ghost" disabled={page * 10 >= d.total} onClick={() => setPage(page + 1)}>Próxima</button></div>
        </div>
      )}
    </div>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="relative flex h-10 w-[170px] items-center rounded-lg border border-[#C8BEAA] bg-surface pr-8 pl-3 text-sm">
      <select aria-label={label} className="w-full appearance-none truncate bg-transparent outline-none" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{label}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-2.5" />
    </label>
  );
}

// Nova versão em revisão a partir da mais recente; abre a revisão dela.
function DuplicateAction({ id, className }: { id: string; className: string }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => api<{ id: string }>(`/admin/library/${id}/duplicate`, { method: 'POST' }),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ['admin'] }); void nav(`/admin/revisao/${r.id}`); },
    onError: (e) => toast((e as Error).message, { error: true }),
  });
  return <button type="button" role="menuitem" className={`${className} bg-transparent`} disabled={m.isPending} onClick={() => m.mutate()}><Copy size={16} aria-hidden />Duplicar rascunho</button>;
}

function DeleteDraft({ id, className }: { id: string; className: string }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => api(`/admin/library/${id}/draft`, { method: 'DELETE' }),
    onSuccess: () => { toast('Rascunho excluído.'); void qc.invalidateQueries({ queryKey: ['admin'] }); },
    onError: (e) => toast((e as Error).message, { error: true }),
  });
  return <button type="button" role="menuitem" className={`${className} bg-transparent text-primary`} disabled={m.isPending} onClick={() => { if (confirm('Excluir o rascunho desta análise? Só vale para rascunho nunca publicado e não dá para desfazer.')) m.mutate(); }}><Trash2 size={16} aria-hidden />Excluir · só rascunho nunca publicado</button>;
}

function RowMenu({ a }: { a: Row }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  const original = a.canonical_url ? String(a.canonical_url) : a.doi ? `https://doi.org/${a.doi}` : a.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${a.pmid}/` : null;
  const item = 'flex min-h-9 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm no-underline text-ink hover:bg-[#EAE3D4]';
  const off = `${item} cursor-not-allowed text-[#B8AF9F] hover:bg-transparent`;
  return (
    <div ref={ref} className="relative inline-block">
      <button type="button" aria-label="Mais ações" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} className="grid size-8 place-items-center rounded-md text-muted hover:bg-[#EAE3D4]"><MoreVertical size={18} aria-hidden /></button>
      {open && (
        <div role="menu" className="menu-pop absolute top-full right-0 z-30 mt-1 w-[272px] rounded-xl border border-line bg-surface p-1.5 shadow-[0_8px_24px_rgba(28,26,23,0.16)]">
          <Link role="menuitem" to={`/admin/biblioteca/${a.id}`} className={item}><ArrowRight size={16} aria-hidden />Abrir</Link>
          <Link role="menuitem" to={`/artigos/${a.slug}`} className={item}><Eye size={16} aria-hidden />Ver como leitor</Link>
          {original ? <a role="menuitem" href={original} target="_blank" rel="noreferrer" className={item}><ExternalLink size={16} aria-hidden />Artigo original</a> : <span className={off}><ExternalLink size={16} aria-hidden />Artigo original</span>}
          <DuplicateAction id={String(a.id)} className={item} />
          <Link role="menuitem" to={`/admin/biblioteca/${a.id}?aba=versoes`} className={item}><History size={16} aria-hidden />Histórico de versões</Link>
          <Link role="menuitem" to={`/admin/biblioteca/${a.id}?aba=versoes#comparar`} className={item}><Columns2 size={16} aria-hidden />Comparar versões</Link>
          <hr className="my-1.5 border-line" />
          <ArchiveAction id={String(a.id)} archived={!!a.archived_at} className={item} />
          <DeleteDraft id={String(a.id)} className={item} />
        </div>
      )}
    </div>
  );
}


// ---------- Revisão médica · Fila ----------
type QRow = { id: string; status: string; created_at: string; validation: string; flags: string | null; headline: string; publication_types: string; retraction_status: string; area: string | null; reviewer: string | null; is_demo: number };
const RTABS: [string, string][] = [['pendentes', 'Pendentes'], ['minhas', 'Minhas'], ['segunda', 'Segunda revisão'], ['juridico', 'Jurídico'], ['hoje', 'Concluídas hoje']];
const prio = (r: QRow, risks: string[]): ['Alta' | 'Média' | 'Baixa', string] =>
  r.status === 'blocked' || r.retraction_status !== 'none' ? ['Alta', 'bg-primary-soft text-primary'] : risks.length ? ['Média', 'bg-[#F6EACD] text-[#7C4E06]'] : ['Baixa', 'bg-[#EAE3D4] text-muted'];
const age = (iso: string, now: number) => { const h = Math.floor((now - Date.parse(iso)) / 3_600_000); return h < 1 ? 'agora' : h < 24 ? `há ${h} h` : `há ${Math.floor(h / 24)} d`; };
const STATE: Record<string, [string, string]> = { blocked: ['Bloqueada', 'bg-primary-soft text-primary'], in_review: ['Em revisão', 'bg-[#F6EACD] text-[#7C4E06]'], published: ['Publicada', 'bg-success-soft text-success'], rejected: ['Rejeitada', 'bg-[#EAE3D4] text-muted'], superseded: ['Substituída', 'bg-[#EAE3D4] text-muted'], demo: ['Demonstração', 'bg-[#EAE3D4] text-muted'] };

export function ReviewActions() {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}><SlidersHorizontal size={16} aria-hidden /> Regras do checklist</button>
    {open && <Drawer title="Regras do checklist" onClose={() => setOpen(false)}><ChecklistRules /></Drawer>}
  </>;
}
// Itens que aparecem no checklist obrigatório de cada revisão. Só o administrador muda; desligar tira das próximas revisões.
function ChecklistRules() {
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['admin', 'checklist'], queryFn: () => api<{ items: { id: string; label: string; position: number; active: number }[] }>('/admin/checklist') });
  const [label, setLabel] = useState('');
  const [editing, setEditing] = useState<{ id: string; label: string } | null>(null);
  const done = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const add = useMutation({ mutationFn: () => api('/admin/checklist', { method: 'POST', body: { label: label.trim() } }), onSuccess: () => { setLabel(''); void done(); } });
  const patch = useMutation({ mutationFn: ({ id, ...body }: { id: string; label?: string; active?: boolean; move?: 'up' | 'down' }) => api(`/admin/checklist/${id}`, { method: 'PATCH', body }), onSuccess: () => { setEditing(null); void done(); } });
  const err = (add.error ?? patch.error) as ApiError | null;
  if (r.isLoading) return <Loading />;
  const items = r.data?.items ?? [];
  const ib = 'grid size-7 place-items-center rounded-md text-muted hover:bg-[#EAE3D4] disabled:opacity-30';
  return (
    <div className="grid gap-4">
      <p className="m-0 text-sm text-muted">Cada revisão mostra os itens ligados. A marcação de cada item fica salva na análise.</p>
      <ul className="m-0 grid list-none gap-2 p-0">
        {items.map((it, i) => (
          <li key={it.id} className={`flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 ${it.active ? '' : 'opacity-60'}`}>
            <span className="grid"><button type="button" aria-label="Subir" className={ib} disabled={i === 0} onClick={() => patch.mutate({ id: it.id, move: 'up' })}><ChevronDown size={14} aria-hidden className="rotate-180" /></button><button type="button" aria-label="Descer" className={ib} disabled={i === items.length - 1} onClick={() => patch.mutate({ id: it.id, move: 'down' })}><ChevronDown size={14} aria-hidden /></button></span>
            {editing?.id === it.id ? (
              <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); patch.mutate({ id: it.id, label: editing.label }); }}>
                <input className="input !min-h-9 flex-1" autoFocus value={editing.label} maxLength={160} onChange={(e) => setEditing({ id: it.id, label: e.target.value })} />
                <button className="btn btn-primary !min-h-9 text-sm">Salvar</button>
              </form>
            ) : <button type="button" className="flex-1 bg-transparent text-left text-sm" onClick={() => setEditing({ id: it.id, label: it.label })}>{it.label}</button>}
            <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" className="accent-[#7A1E2C]" checked={!!it.active} onChange={(e) => patch.mutate({ id: it.id, active: e.target.checked })} />ligado</label>
          </li>
        ))}
      </ul>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (label.trim().length >= 3) add.mutate(); }}>
        <input className="input !min-h-10 flex-1" placeholder="Novo item do checklist" maxLength={160} value={label} onChange={(e) => setLabel(e.target.value)} />
        <button className="btn btn-primary !min-h-10 text-sm" disabled={add.isPending || label.trim().length < 3}>Adicionar</button>
      </form>
      {err && <p role="alert" className="m-0 text-sm text-danger">{err.message}</p>}
    </div>
  );
}

export function ReviewQueue() {
  const [tab, setTab] = useState('pendentes');
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const [risk, setRisk] = useState('');
  const [who, setWho] = useState('');
  const [order, setOrder] = useState('prazo');
  const [page, setPage] = useState(1);
  const [now] = useState(() => Date.now());
  const params = new URLSearchParams(Object.entries({ tab, q, area }).filter(([, v]) => v)).toString();
  const r = useQuery({ queryKey: ['admin', 'review-queue', params], queryFn: () => api<{ items: QRow[]; counts: Record<string, number>; areas: { id: string; label: string }[] }>(`/admin/review-queue?${params}`), placeholderData: (p) => p });
  useEffect(() => setPage(1), [tab, q, area, risk, who, order]);
  const rows = (r.data?.items ?? []).map((x) => { const risks = [...(JSON.parse(x.validation || '[]') as string[]), ...(JSON.parse(x.flags || '[]') as string[])]; return { ...x, risks, p: prio(x, risks) }; })
    .filter((x) => (risk === 'com' ? x.risks.length : risk === 'sem' ? !x.risks.length : true) && (who === 'sem' ? !x.reviewer : who ? x.reviewer === who : true))
    .sort((a, b) => order === 'prioridade' ? ['Alta', 'Média', 'Baixa'].indexOf(a.p[0]) - ['Alta', 'Média', 'Baixa'].indexOf(b.p[0]) : order === 'recentes' ? b.created_at.localeCompare(a.created_at) : a.created_at.localeCompare(b.created_at));
  const people = [...new Set((r.data?.items ?? []).map((x) => x.reviewer).filter(Boolean))] as string[];
  const shown = rows.slice((page - 1) * 8, page * 8);
  return (
    <div className="grid gap-6">
      <div role="tablist" aria-label="Fila" className="flex gap-6 overflow-x-auto border-b border-line">
        {RTABS.map(([k, l]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px flex shrink-0 items-baseline gap-1.5 border-b-2 pb-3 text-[15px] ${tab === k ? 'border-ink font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
            {l}<span className={`tnum text-xs ${tab === k ? 'text-primary' : ''}`}>{r.data ? int(r.data.counts[k] ?? 0) : '…'}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-10 w-[280px] items-center gap-2 rounded-lg border border-[#C8BEAA] bg-surface px-3"><Search size={16} aria-hidden className="text-muted" /><input type="search" className="w-full bg-transparent text-sm outline-none" placeholder="Título, DOI ou PMID" aria-label="Buscar na fila" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <Select label="Especialidade" value={area} onChange={setArea} options={r.data?.areas.map((o) => [o.id, o.label]) ?? []} />
        <Select label="Risco" value={risk} onChange={setRisk} options={[['com', 'Com risco apontado'], ['sem', 'Nenhum risco apontado']]} />
        <Select label="Responsável" value={who} onChange={setWho} options={[['sem', 'Sem responsável'], ...people.map((p) => [p, p] as [string, string])]} />
        <span className="ml-auto"><Select label="Ordenar" value={order} onChange={(v) => setOrder(v || 'prazo')} options={[['prazo', 'Ordenar: mais antigas'], ['prioridade', 'Ordenar: prioridade'], ['recentes', 'Ordenar: mais recentes']]} /></span>
      </div>
      {r.isLoading ? <Loading /> : r.error ? <ErrorState error={r.error} /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] border-collapse text-left text-sm">
            <thead><tr className="border-b border-line text-[13px] text-muted">{['Prioridade', 'Artigo', 'Risco identificado', 'Esperando', 'Responsável', 'Estado'].map((h) => <th key={h} scope="col" className="pb-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {!shown.length && <tr><td colSpan={6} className="py-16 text-center text-muted">{tab === 'segunda' || tab === 'juridico' ? 'Essa etapa do fluxo ainda não existe no servidor; nada chega aqui por enquanto.' : 'Nada nesta fila agora.'}</td></tr>}
              {shown.map((x) => {
                const st = x.status === 'in_review' && !x.reviewer ? ['Não iniciada', 'bg-[#EAE3D4] text-muted'] as [string, string] : STATE[x.status] ?? [x.status, ''];
                return (
                  <tr key={x.id} className="border-b border-line hover:bg-[#EFE8DA]">
                    <td className="py-3.5 pr-3"><Pill c={x.p} /></td>
                    <td className="max-w-[360px] py-3.5 pr-4"><Link to={`/admin/revisao/${x.id}`} className="block font-semibold text-ink no-underline hover:underline">{x.headline}</Link><span className="block text-[13px] text-muted">{x.area ?? 'Sem especialidade'} · {studyType(x.publication_types)}{x.is_demo ? ' · fictício' : ''}</span></td>
                    <td className="max-w-[260px] py-3.5 pr-4"><span className="flex items-center gap-2"><span className={`size-2 shrink-0 rounded-full ${x.status === 'blocked' ? 'bg-primary' : x.risks.length ? 'bg-[#B7791F]' : 'bg-success'}`} /><span className="truncate" title={x.risks.join(' · ')}>{x.risks[0] ?? 'Nenhum risco apontado'}</span></span></td>
                    <td className={`py-3.5 pr-4 ${now - Date.parse(x.created_at) > 86_400_000 ? 'text-primary' : 'text-muted'}`}>{age(x.created_at, now)}</td>
                    <td className="py-3.5 pr-4"><span className="flex items-center gap-2"><span className="grid size-6 place-items-center rounded-full bg-[#EAE3D4] text-[10px] font-semibold text-muted">{x.reviewer ? x.reviewer.slice(0, 2).toUpperCase() : '—'}</span>{x.reviewer ?? 'Sem responsável'}</span></td>
                    <td className="py-3.5"><Pill c={st} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {r.data && (
        <div className="flex items-center justify-between gap-3">
          <p className="m-0 text-sm text-muted">{shown.length} de {int(rows.length)}</p>
          <div className="flex gap-2"><button type="button" className="btn btn-ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button><button type="button" className="btn btn-ghost" disabled={page * 8 >= rows.length} onClick={() => setPage(page + 1)}>Próxima</button></div>
        </div>
      )}
    </div>
  );
}

// ---------- Integridade científica · Alertas ----------
type Alert = { id: string; kind: string; article: string; slug: string | null; problem: string; source: string; at: string; severity: string; state: string; action: string; to: string };
const SEV: Record<string, string> = { Grave: 'bg-primary-soft text-primary', Moderada: 'bg-[#F6EACD] text-[#7C4E06]', Leve: 'bg-[#EAE3D4] text-muted' };
const STA: Record<string, string> = { 'Em investigação': 'bg-[#F6EACD] text-[#7C4E06]', Aberto: 'bg-[#EAE3D4] text-muted', Resolvido: 'bg-success-soft text-success' };
const KIND: [string, string][] = [['retracao', 'Retratação'], ['errata', 'Errata da fonte'], ['relato', 'Relato de leitor'], ['validacao', 'Validação automática'], ['duplicidade', 'Possível duplicidade']];

export function IntegrityActions() {
  return <Link to="/admin/relatos" className="btn btn-ghost"><History size={16} aria-hidden /> Histórico de correções</Link>;
}

export function Integrity() {
  const r = useQuery({ queryKey: ['admin', 'integrity'], queryFn: () => api<{ alerts: Alert[]; kpis: Record<string, number> }>('/admin/integrity') });
  const [tab, setTab] = useState('abertos');
  const [kind, setKind] = useState(''); const [sev, setSev] = useState(''); const [src, setSrc] = useState('');
  if (r.isLoading) return <Loading />;
  if (r.error) return <ErrorState error={r.error} />;
  const { alerts, kpis } = r.data!;
  const inTab = (a: Alert, t: string) => (t === 'abertos' ? a.state === 'Aberto' : t === 'investigacao' ? a.state === 'Em investigação' : t === 'resolvidos' ? a.state === 'Resolvido' : true);
  const rows = alerts.filter((a) => inTab(a, tab) && (!kind || a.kind === kind) && (!sev || a.severity === sev) && (!src || a.source === src));
  const tabs: [string, string][] = [['abertos', 'Abertos'], ['investigacao', 'Em investigação'], ['resolvidos', 'Resolvidos'], ['todos', 'Todos']];
  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = ['Artigo;Problema;Fonte;Identificado;Gravidade;Situação;Ação', ...rows.map((a) => [a.article, a.problem, a.source, a.at, a.severity, a.state, a.action].map(esc).join(';'))].join('\r\n');
    const el = document.createElement('a'); el.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })); el.download = 'integridade.csv'; el.click(); URL.revokeObjectURL(el.href);
  };
  return (
    <div className="grid gap-6">
      <div className="grid grid-cols-2 border-y border-line md:grid-cols-5">
        {[['Alertas abertos', kpis.open, `${int(kpis.severe ?? 0)} graves`], ['Retratações monitoradas', kpis.retractions, `${int(kpis.retractionsWeek ?? 0)} nova(s) esta semana`], ['Erratas e correções', kpis.errata30, 'das fontes, em 30 dias'], ['Notas públicas emitidas', kpis.notes, `${int(kpis.notesYear ?? 0)} em ${new Date().getFullYear()}`], ['Tempo até resolver', null, 'sem medição: o sistema não grava quando o alerta é resolvido']].map(([l, v, sub], i) => (
          <div key={l as string} className={`grid gap-1 px-4 py-4 ${i ? 'md:border-l md:border-line' : 'pl-0'}`}>
            <p className="m-0 text-[13px] text-muted">{l}</p>
            <p className={`tnum m-0 font-serif text-[28px] leading-tight font-semibold ${v === null ? 'text-[#B8AF9F]' : ''}`}>{v === null ? '—' : int(v as number)}</p>
            <p className="m-0 text-xs text-muted">{sub}</p>
          </div>
        ))}
      </div>
      <div role="tablist" aria-label="Situação" className="flex gap-6 border-b border-line">
        {tabs.map(([k, l]) => <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px flex items-baseline gap-1.5 border-b-2 pb-3 text-[15px] ${tab === k ? 'border-ink font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>{l}<span className={`tnum text-xs ${tab === k ? 'text-primary' : ''}`}>{alerts.filter((a) => inTab(a, k)).length}</span></button>)}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Select label="Tipo de alerta" value={kind} onChange={setKind} options={KIND} />
        <Select label="Gravidade" value={sev} onChange={setSev} options={[['Grave', 'Grave'], ['Moderada', 'Moderada'], ['Leve', 'Leve']]} />
        <Select label="Fonte do alerta" value={src} onChange={setSrc} options={[...new Set(alerts.map((a) => a.source))].map((x) => [x, x])} />
        <button type="button" className="btn btn-ghost ml-auto" onClick={exportCsv} disabled={!rows.length}><Download size={16} aria-hidden /> Exportar</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-left text-sm">
          <thead><tr className="border-b border-line text-[13px] text-muted">{['Artigo afetado', 'Problema', 'Fonte do alerta', 'Identificado', 'Gravidade', 'Situação', 'Ação recomendada'].map((h) => <th key={h} scope="col" className="pb-3 pr-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {!rows.length && <tr><td colSpan={7} className="py-16 text-center text-muted">Nenhum alerta nesta aba.</td></tr>}
            {rows.map((a) => (
              <tr key={a.id} className={`border-b border-line ${a.severity === 'Grave' && a.state !== 'Resolvido' ? 'bg-[#EFE8DA]' : ''}`}>
                <td className="max-w-[240px] py-3.5 pr-3 font-semibold">{a.slug ? <Link to={`/artigos/${a.slug}`} className="text-ink no-underline hover:underline">{a.article}</Link> : a.article}</td>
                <td className="max-w-[220px] py-3.5 pr-3">{a.problem}</td>
                <td className="py-3.5 pr-3 text-muted">{a.source}</td>
                <td className="tnum py-3.5 pr-3 text-muted whitespace-nowrap">{fmtDateTime(a.at)}</td>
                <td className="py-3.5 pr-3"><Pill c={[a.severity, SEV[a.severity] ?? '']} /></td>
                <td className="py-3.5 pr-3"><Pill c={[a.state, STA[a.state] ?? '']} /></td>
                <td className="py-3.5"><Link to={a.to} className="font-medium text-primary no-underline hover:underline">{a.action}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex gap-3 rounded-xl bg-[#EAE3D4] p-4 text-sm"><Info size={18} aria-hidden className="mt-0.5 shrink-0 text-muted" /><div><p className="m-0 font-semibold">Monitoramos atualizações das fontes, não da literatura toda</p><p className="m-0 text-muted">Retratações e erratas chegam pelo Crossref e pelas revistas. O que não for sinalizado lá depende de relatos dos leitores e da revisão médica.</p></div></div>
    </div>
  );
}

// ---------- Edições · Calendário ----------
type Ed = { edition_date: string; status: string; items: number; is_demo: number; version: number; number: number };
const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const ED: Record<string, [string, string]> = { published: ['Publicada', 'bg-success-soft text-success'], draft: ['Rascunho', 'bg-[#F6EACD] text-[#7C4E06]'], superseded: ['Substituída', 'bg-[#EAE3D4] text-muted'] };

export function EditionCalendar({ items, date, onPick }: { items: Ed[]; date: string; onPick: (d: string) => void }) {
  const [view, setView] = useState<'mes' | 'semana' | 'lista'>('mes');
  const [ym, setYm] = useState(() => [Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1] as [number, number]);
  const [y, m] = ym;
  const byDate = new Map<string, Ed>();
  for (const e of items.filter((x) => !x.is_demo)) if (!byDate.has(e.edition_date)) byDate.set(e.edition_date, e);
  const first = new Date(Date.UTC(y, m, 1)).getUTCDay();
  const len = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const cells = Array.from({ length: Math.ceil((first + len) / 7) * 7 }, (_, i) => { const d = new Date(Date.UTC(y, m, i - first + 1)); return { iso: d.toISOString().slice(0, 10), day: d.getUTCDate(), out: d.getUTCMonth() !== m }; });
  const weekStart = cells.findIndex((c) => c.iso === date);
  const shown = view === 'semana' ? cells.slice(Math.max(0, weekStart - (weekStart % 7)), Math.max(0, weekStart - (weekStart % 7)) + 7) : cells;
  const move = (k: number) => setYm(([yy, mm]) => (mm + k < 0 ? [yy - 1, 11] : mm + k > 11 ? [yy + 1, 0] : [yy, mm + k]));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-ghost" onClick={() => move(-1)}><ChevronLeft size={16} aria-hidden />Anterior</button>
        <h2 className="m-0 min-w-[200px] text-center font-serif text-[22px] font-semibold">{MONTHS[m]} de {y}</h2>
        <button type="button" className="btn btn-ghost" onClick={() => move(1)}>Próximo<ChevronRight size={16} aria-hidden /></button>
        <div role="tablist" aria-label="Visualização" className="ml-auto flex rounded-lg bg-[#EAE3D4] p-[3px]">
          {([['mes', 'Mês'], ['semana', 'Semana'], ['lista', 'Lista']] as const).map(([k, l]) => <button key={k} role="tab" type="button" aria-selected={view === k} onClick={() => setView(k)} className={`rounded-md px-3 py-1.5 text-[13px] ${view === k ? 'bg-white font-semibold shadow-sm' : 'font-medium text-muted'}`}>{l}</button>)}
        </div>
      </div>
      {view === 'lista' ? (
        <table className="tnum w-full border-collapse text-left text-sm">
          <thead><tr className="border-b border-line text-[13px] text-muted">{['Data', 'Nº', 'Versão', 'Situação', 'Estudos'].map((h) => <th key={h} scope="col" className="pb-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>{!items.length ? <tr><td colSpan={5} className="py-12 text-center text-muted">Nenhuma edição montada ainda.</td></tr> : items.map((e) => (
            <tr key={`${e.edition_date}-${e.version}-${e.is_demo}`} className="cursor-pointer border-b border-line hover:bg-[#EFE8DA]" onClick={() => onPick(e.edition_date)}>
              <td className="py-3">{e.edition_date.split('-').reverse().join('/')}</td><td className="py-3">{e.number}</td><td className="py-3">v{e.version}</td><td className="py-3"><Pill c={ED[e.status] ?? [e.status, '']} />{e.is_demo ? <span className="ml-2 text-xs text-muted">demonstração</span> : null}</td><td className="py-3">{e.items}</td>
            </tr>))}</tbody>
        </table>
      ) : (
        <div className="grid grid-cols-7 gap-2">
          {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => <p key={d} className="m-0 pb-1 text-[13px] text-muted">{d}</p>)}
          {shown.map((c) => {
            const e = byDate.get(c.iso);
            const st: [string, string] = e ? ED[e.status] ?? [e.status, ''] : c.iso > today ? ['Vazia', 'bg-[#EAE3D4] text-muted'] : ['Sem edição', 'bg-[#EAE3D4] text-muted'];
            return (
              <button key={c.iso} type="button" onClick={() => onPick(c.iso)} className={`grid min-h-[86px] content-start gap-1.5 rounded-lg border p-2.5 text-left transition-colors ${c.iso === date ? 'border-2 border-ink' : 'border-line'} ${c.out ? 'bg-[#EFE8DA] text-[#B8AF9F]' : 'bg-surface hover:bg-white'}`}>
                <span className="tnum text-sm font-semibold">{c.day}</span>
                {!c.out && <><span className="justify-self-start"><Pill c={st} /></span>{e && <span className="text-xs text-muted">{e.items} estudo(s)</span>}</>}
              </button>
            );
          })}
        </div>
      )}
      <div className="flex gap-3 rounded-xl bg-[#EAE3D4] p-4 text-sm"><Info size={18} aria-hidden className="mt-0.5 shrink-0 text-muted" /><div><p className="m-0 font-semibold">Uma edição por dia às 06:00</p><p className="m-0 text-muted">Clique num dia para ver a prévia, montar o rascunho e publicar. Pausa editorial ainda não é configurável no servidor.</p></div></div>
    </div>
  );
}

// ---------- Congressos e eventos ----------
const CSTATUS: Record<string, [string, string]> = { confirmado: ['Verificado', 'bg-success-soft text-success'], adiado: ['Adiado', 'bg-[#F6EACD] text-[#7C4E06]'], cancelado: ['Cancelado', 'bg-primary-soft text-primary'] };
const MON = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const range = (a: string, b: string) => { const [ay, am, ad] = a.split('-').map(Number); const [by, bm, bd] = b.split('-').map(Number); return a === b ? `${ad} ${MON[am! - 1]} ${ay}` : am === bm && ay === by ? `${ad}–${bd} ${MON[am! - 1]} ${ay}` : `${ad} ${MON[am! - 1]} – ${bd} ${MON[bm! - 1]} ${by}`; };
const blank = { name: '', area: '', startsOn: '', endsOn: '', location: '', siteUrl: '', source: '', status: 'confirmado', statusDocument: '', registrationUntil: '', price: '' };

export function CongressActions({ onNew }: { onNew: () => void }) {
  return <button type="button" className="btn btn-primary" onClick={onNew}><Plus size={16} aria-hidden /> Novo congresso</button>;
}

export function Congresses({ creating, onDone }: { creating: boolean; onDone: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'congresses'], queryFn: () => api<{ items: CongressDto[] }>('/congresses?past=1') });
  const [tab, setTab] = useState('proximos');
  const [area, setArea] = useState('');
  const [view, setView] = useState<'lista' | 'calendario'>('lista');
  const [edit, setEdit] = useState<CongressDto | null>(null);
  const [f, setF] = useState(blank);
  const [now] = useState(() => new Date().toISOString().slice(0, 10));
  const open = creating || !!edit;
  useEffect(() => { if (creating) setF(blank); }, [creating]);
  const [base, setBase] = useState('');
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { if (open) setBase(JSON.stringify(edit ? f : blank)); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = open && base ? Object.keys(f).filter((k) => JSON.stringify((f as Record<string, unknown>)[k]) !== JSON.stringify((JSON.parse(base) as Record<string, unknown>)[k])).length : 0;
  const hardClose = () => { setLeaving(false); setEdit(null); onDone(); };
  const close = () => (changed ? setLeaving(true) : hardClose());
  const save = useMutation({
    mutationFn: () => { const body = { ...f, location: f.location.trim() || null, source: f.source.trim() || null, statusDocument: f.statusDocument.trim() || null, registrationUntil: f.registrationUntil || null, price: f.price.trim() || null }; return edit ? api(`/admin/congresses/${edit.id}`, { method: 'PUT', body }) : api('/admin/congresses', { method: 'POST', body }); },
    onSuccess: () => { close(); void qc.invalidateQueries(); },
  });
  const del = useMutation({ mutationFn: (id: string) => api(`/admin/congresses/${id}`, { method: 'DELETE' }), onSuccess: () => { close(); void qc.invalidateQueries(); } });
  const feat = useMutation({ mutationFn: (c: CongressDto) => api(`/admin/congresses/${c.id}/featured`, { method: 'PATCH', body: { featured: !c.featured } }), onSuccess: () => void qc.invalidateQueries() });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const all = q.data!.items;
  const inTab = (c: CongressDto, t: string) => (t === 'proximos' ? c.endsOn >= now && c.status !== 'cancelado' : t === 'passados' ? c.endsOn < now : c.status !== 'confirmado');
  const rows = all.filter((c) => inTab(c, tab) && (!area || c.area === area)).sort((a, b) => (tab === 'passados' ? b.startsOn.localeCompare(a.startsOn) : a.startsOn.localeCompare(b.startsOn)));
  const field = (k: keyof typeof blank, label: string, type = 'text') => <label className="grid gap-1 text-sm font-medium">{label}<input type={type} className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  const startEdit = (c: CongressDto) => { setEdit(c); setF({ name: c.name, area: c.area, startsOn: c.startsOn, endsOn: c.endsOn, location: c.location ?? '', siteUrl: c.siteUrl, source: c.source ?? '', status: c.status, statusDocument: c.statusDocument ?? '', registrationUntil: c.registrationUntil ?? '', price: c.price ?? '' }); };
  const byMonth = rows.reduce<Record<string, CongressDto[]>>((acc, c) => { (acc[c.startsOn.slice(0, 7)] ??= []).push(c); return acc; }, {});
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Período" className="flex rounded-lg bg-[#EAE3D4] p-[3px]">
          {[['proximos', 'Próximos'], ['passados', 'Passados'], ['alterados', 'Adiados e cancelados']].map(([k, l]) => <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k!)} className={`rounded-md px-3 py-1.5 text-[13px] ${tab === k ? 'bg-white font-semibold shadow-sm' : 'font-medium text-muted'}`}>{l} <span className="tnum text-xs text-muted">{all.filter((c) => inTab(c, k!)).length}</span></button>)}
        </div>
        <span className="ml-auto"><Select label="Especialidade" value={area} onChange={setArea} options={[...new Set(all.map((c) => c.area))].sort().map((a) => [a, a])} /></span>
        <div role="tablist" aria-label="Visualização" className="flex rounded-lg bg-[#EAE3D4] p-[3px]">{([['lista', 'Lista'], ['calendario', 'Calendário']] as const).map(([k, l]) => <button key={k} role="tab" type="button" aria-selected={view === k} onClick={() => setView(k)} className={`rounded-md px-3 py-1.5 text-[13px] ${view === k ? 'bg-white font-semibold shadow-sm' : 'font-medium text-muted'}`}>{l}</button>)}</div>
      </div>
      {view === 'calendario' ? (
        <div className="grid gap-6">{!rows.length ? <p className="py-12 text-center text-muted">Nenhum evento aqui.</p> : Object.entries(byMonth).map(([ym, list]) => (
          <section key={ym} className="grid gap-2"><h3 className="m-0 border-b border-ink pb-2 font-serif text-lg font-semibold">{MONTHS[Number(ym.slice(5)) - 1]} de {ym.slice(0, 4)}</h3>
            {list.map((c) => <button key={c.id} type="button" onClick={() => startEdit(c)} className="grid grid-cols-[120px_1fr_auto] items-center gap-3 border-b border-line py-2.5 text-left text-sm hover:bg-[#EFE8DA]"><span className="tnum text-muted">{range(c.startsOn, c.endsOn)}</span><span className="font-semibold">{c.name}</span><Pill c={CSTATUS[c.status] ?? [c.status, '']} /></button>)}
          </section>))}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] border-collapse text-left text-sm">
            <thead><tr className="border-b border-line text-[13px] text-muted">{['Evento', 'Especialidade', 'Datas', 'Local · modalidade', 'Inscrição até', 'Preço', 'Verificação', 'Destaque'].map((h) => <th key={h} scope="col" className="pb-3 pr-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {!rows.length && <tr><td colSpan={8} className="py-16 text-center text-muted">Nenhum evento nesta aba.</td></tr>}
              {rows.map((c) => (
                <tr key={c.id} className="cursor-pointer border-b border-line hover:bg-[#EFE8DA]" onClick={() => startEdit(c)}>
                  <td className="max-w-[260px] py-3.5 pr-3"><span className="block font-semibold">{c.name}</span><span className="block text-[13px] text-muted">{c.source ?? 'fonte não informada'}</span></td>
                  <td className="py-3.5 pr-3">{c.area}</td>
                  <td className="tnum py-3.5 pr-3 whitespace-nowrap">{range(c.startsOn, c.endsOn)}</td>
                  <td className="py-3.5 pr-3 text-muted">{c.location ?? 'A confirmar'}</td>
                  <td className="tnum py-3.5 pr-3 text-muted">{c.registrationUntil ? c.registrationUntil.split('-').reverse().join('/') : '—'}</td>
                  <td className="py-3.5 pr-3 text-muted">{c.price ?? '—'}</td>
                  <td className="py-3.5 pr-3"><Pill c={CSTATUS[c.status] ?? [c.status, '']} /></td>
                  <td className="py-3.5"><button type="button" role="switch" aria-checked={c.featured} aria-label={`Destaque: ${c.name}`} disabled={feat.isPending} onClick={(e) => { e.stopPropagation(); feat.mutate(c); }} className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${c.featured ? 'justify-end bg-[#7A1E2C]' : 'bg-[#D9D1C2]'}`}><span className="size-4 rounded-full bg-white" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex gap-3 rounded-xl bg-[#EAE3D4] p-4 text-sm"><Info size={18} aria-hidden className="mt-0.5 shrink-0 text-muted" /><div><p className="m-0 font-semibold">Datas conferidas no site oficial</p><p className="m-0 text-muted">Cada evento guarda onde a data foi conferida. Adiados e cancelados mostram o comunicado da organização na agenda pública.</p></div></div>
      {open && (
        <Drawer title={edit ? 'Editar congresso' : 'Novo congresso'} onClose={close}>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            {changed > 0 && <div className="flex items-center gap-3 rounded-lg bg-[#1C1A17] px-4 py-2 text-sm text-[#F4EFE3]"><span className="size-2 rounded-full bg-[#E0B44C]" aria-hidden />{changed} {changed === 1 ? 'alteração não salva' : 'alterações não salvas'}</div>}
            {leaving && <div role="alertdialog" aria-label="Sair sem salvar?" className="grid gap-3 rounded-xl border border-line bg-white p-4 text-sm"><strong className="font-serif text-lg">Sair sem salvar?</strong><p className="m-0 text-muted">Você mudou {changed} {changed === 1 ? 'campo' : 'campos'} de "{f.name || 'congresso novo'}".</p><div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setLeaving(false)}>Continuar editando</button><button type="button" className="btn text-primary" onClick={hardClose}>Sair e descartar</button></div></div>}
            {field('name', 'Nome')}{field('area', 'Especialidade')}
            <div className="grid grid-cols-2 gap-3">{field('startsOn', 'Início', 'date')}{field('endsOn', 'Fim', 'date')}</div>
            {field('location', 'Local (vazio = a confirmar)')}{field('siteUrl', 'Site oficial (https://)')}{field('source', 'Onde a data foi conferida')}
            <div className="grid grid-cols-2 gap-3">{field('registrationUntil', 'Inscrição até', 'date')}{field('price', 'Preço (como no site oficial)')}</div>
            <label className="grid gap-1 text-sm font-medium">Verificação<select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.entries(CSTATUS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></label>
            {f.status !== 'confirmado' && field('statusDocument', 'Comunicado da organização')}
            {(save.error || del.error) && <p role="alert" className="m-0 text-sm text-danger">{(save.error ?? del.error)!.message}</p>}
            <div className="flex flex-wrap gap-2 pt-2"><button className="btn btn-primary" disabled={save.isPending}>Salvar</button><button type="button" className="btn btn-ghost" onClick={close}>Cancelar</button>
              {edit && <button type="button" className="btn btn-ghost ml-auto text-primary" disabled={del.isPending} onClick={() => { if (confirm(`Apagar "${edit.name}"? Não dá para desfazer.`)) del.mutate(edit.id); }}><Trash2 size={16} aria-hidden />Apagar</button>}
            </div>
          </form>
        </Drawer>
      )}
    </div>
  );
}

// ---------- Biblioteca · Artigo (Figma 4523:5143 e abas 4630:* / 4632:*) ----------
type AnyRec = Record<string, unknown>;
type ArticleDto = {
  article: AnyRec & { authors: string[]; publication_types: string[] };
  detail: null | { analysis: AnyRec & { payload: AnyRec; validation: { code?: string; message?: string; severity?: string }[] }; results: AnyRec[]; claims: AnyRec[]; reviews: AnyRec[]; versions: AnyRec[] };
  sources: AnyRec[]; topics: { label: string; level: string }[]; comments: AnyRec[]; corrections: AnyRec[]; editions: AnyRec[];
  deepDive: { status: string } | null; metrics: Record<string, number>; versionTexts: { id: string; version: number; status: string; created_at: string; text: string }[]; timeline: { action: string; detail: string; created_at: string; actor: string }[];
};
const ART_TABS = ['Visão geral', 'Original', 'Resumo', 'Metodologia', 'Resultados', 'Imagens', 'Referências', 'Validação', 'Modo Interativo', 'Comentários', 'Métricas', 'Versões'] as const;
const STATUS_PT: Record<string, string> = { draft: 'Rascunho', in_review: 'Em revisão', blocked: 'Bloqueada', approved: 'Aprovada', published: 'Publicada', rejected: 'Rejeitada', superseded: 'Substituída', changes_requested: 'Correção pedida' };
const txt = (v: unknown): string => (v === null || v === undefined || v === '' ? '—' : typeof v === 'string' || typeof v === 'number' ? String(v) : Array.isArray(v) ? (v.length ? v.map(txt).join('; ') : '—') : JSON.stringify(v));
const Dl = ({ rows }: { rows: [string, unknown][] }) => (
  <dl className="m-0 grid grid-cols-[180px_1fr] gap-x-6 gap-y-3 text-sm">{rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="m-0 break-words">{typeof v === 'object' && v !== null && !Array.isArray(v) && '$$typeof' in (v as object) ? (v as React.ReactNode) : txt(v)}</dd></div>)}</dl>
);
const Card = ({ title, children, meta }: { title: string; children: React.ReactNode; meta?: React.ReactNode }) => (
  <section className="grid gap-4 rounded-xl border border-line bg-surface p-6"><div className="flex items-baseline justify-between gap-3"><h3 className="m-0 font-serif text-lg font-semibold">{title}</h3>{meta && <span className="text-xs text-muted">{meta}</span>}</div>{children}</section>
);
const Nada = ({ children = 'Sem dados para este artigo.' }: { children?: React.ReactNode }) => <p className="m-0 rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{children}</p>;

export function ArticleDetail({ id }: { id: string }) {
  const [sp] = useSearchParams();
  const [tab, setTab] = useState<(typeof ART_TABS)[number]>(sp.get('aba') === 'versoes' ? 'Versões' : 'Visão geral');
  const r = useQuery({ queryKey: ['admin', 'article', id], queryFn: () => api<ArticleDto>(`/admin/articles/${id}`) });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const { article: a, detail: d, sources, topics, comments, editions, deepDive, metrics } = r.data;
  const p = (d?.analysis.payload ?? {}) as AnyRec;
  const an = d?.analysis;
  const original = a.canonical_url ? String(a.canonical_url) : a.doi ? `https://doi.org/${a.doi}` : a.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${a.pmid}/` : null;
  const area = topics.find((t) => t.level === 'area')?.label;
  const pop = (p.population ?? {}) as AnyRec;
  const rob = (p.riskOfBias ?? {}) as AnyRec;
  const errs = (an?.validation ?? []).filter((v) => v.severity === 'error').length;
  const count: Partial<Record<(typeof ART_TABS)[number], number>> = { Comentários: metrics.comments, Versões: d?.versions.length ?? 0 };
  const btn = 'inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink no-underline hover:bg-[#EAE3D4]';
  const life: [string, unknown][] = [['Coletado', a.created_at], ['Elegível', a.triage_status === 'eligible' ? a.updated_at : null], ['Analisado por IA', an?.created_at], ['Correção pedida', d?.reviews.find((x) => x.decision === 'request_changes')?.created_at], ['Versão aprovada', d?.reviews.find((x) => x.decision === 'approve')?.created_at], ['Publicado', an?.published_at]];
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <Link to="/admin/biblioteca" className="inline-flex items-center gap-1 text-sm text-muted no-underline hover:text-ink"><ChevronLeft size={16} aria-hidden />Biblioteca</Link>
          <h2 className="m-0 max-w-[900px] font-serif text-[28px] leading-tight font-semibold">{txt(p.editorialHeadline !== undefined && p.editorialHeadline !== null ? p.editorialHeadline : a.title_pt ?? a.original_title)}</h2>
          <p className="m-0 text-sm text-muted">{[area ?? 'Sem área', txt(a.journal), an ? `versão ${txt(an.version)}` : 'sem análise'].join(' · ')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/artigos/${txt(a.slug)}`} className={btn}><Eye size={16} aria-hidden />Ver como leitor</Link>
          {original ? <a href={original} target="_blank" rel="noreferrer" className={btn}><ExternalLink size={16} aria-hidden />Artigo original</a> : <span className={`${btn} cursor-not-allowed opacity-50`}>Artigo original</span>}
          {an ? <Link to={`/admin/revisao/${txt(an.id)}`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#7A1E2C] px-4 text-sm font-medium text-white no-underline hover:bg-[#651826]">Editar análise</Link> : <span className="inline-flex h-10 cursor-not-allowed items-center rounded-lg bg-[#7A1E2C]/40 px-4 text-sm text-white" title="Artigo ainda sem análise">Editar análise</span>}
        </div>
      </div>
      <nav role="tablist" aria-label="Seções do artigo" className="flex gap-1 overflow-x-auto border-b border-line">
        {ART_TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} type="button" onClick={() => setTab(t)} className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm ${tab === t ? 'border-[#7A1E2C] font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
            {t}{count[t] !== undefined && <span className="ml-1.5 rounded-full bg-[#EAE3D4] px-1.5 text-xs">{count[t]}</span>}
          </button>
        ))}
      </nav>
      <div key={tab} className="admin-enter grid gap-6">
        {tab === 'Visão geral' && (<>
          <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-surface lg:grid-cols-4">
            {([['Estado editorial', an ? STATUS_PT[String(an.status)] ?? txt(an.status) : 'Coletado'], ['Validação científica', an ? (errs ? `${errs} erro(s)` : 'Sem erros') : '—'], ['Validação jurídica', 'Não modelada'], ['Imagens e direitos', a.image_mime ? 'Com imagem' : 'Sem imagem']] as const).map(([k, v]) => (
              <div key={k} className="grid gap-1 border-line p-5 not-last:border-r"><span className="text-xs text-muted">{k}</span><strong className="text-[15px]">{v}</strong></div>
            ))}
          </div>
          <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
            <div className="grid content-start gap-6">
              <Card title="Dados bibliográficos"><Dl rows={[['Título original', a.original_title], ['Autores', a.authors], ['Revista', `${txt(a.journal)}`], ['DOI', a.doi], ['PMID', a.pmid], ['Tipo de estudo', studyType(JSON.stringify(a.publication_types))], ['Publicação original', a.pub_date], ['Coleta', a.created_at ? fmtDateTime(String(a.created_at)) : null], ['Licença', sources[0]?.license], ['Financiamento', p.funding], ['Conflitos', p.conflictsOfInterest]]} /></Card>
              <Card title="Resumo publicado">{p.summary ? <p className="m-0 text-[15px] leading-relaxed">{txt(p.summary)}</p> : <Nada>Ainda sem resumo publicado.</Nada>}</Card>
            </div>
            <div className="grid content-start gap-6">
              <Card title="Publicação"><Dl rows={[['Edição', editions.map((e) => `nº ${txt(e.number)} (${txt(e.edition_date)})`)], ['Responsável', d?.reviews.at(-1)?.reviewer], ['Leituras', metrics.opens], ['Salvos', metrics.bookmarks], ['Modo Interativo', deepDive ? deepDive.status : 'não gerado']]} /></Card>
              <Card title="Ciclo de vida"><ol className="m-0 grid list-none gap-3 p-0">{life.map(([k, v]) => <li key={k} className="flex items-center gap-3 text-sm"><span className={`size-2.5 rounded-full ${v ? 'bg-[#7A1E2C]' : 'border border-line'}`} aria-hidden /><span className="flex-1">{k}</span><span className="text-muted">{v ? fmtDateTime(String(v)) : '—'}</span></li>)}</ol></Card>
              <Card title="Ações sensíveis"><div className="flex gap-2"><ArchiveAction id={String(a.id)} archived={!!a.archived_at} className={btn} /></div></Card>
            </div>
          </div>
        </>)}
        {tab === 'Original' && <Card title="Material de origem" meta={`${sources.length} fonte(s)`}>{sources.length ? sources.map((s, i) => <div key={i} className="grid gap-2"><Dl rows={[['Identificador', s.external_id], ['Coletado em', s.retrieved_at], ['Licença', s.license]]} /><p className="m-0 text-[15px] leading-relaxed whitespace-pre-wrap">{txt(s.abstract_text)}</p></div>) : <Nada />}</Card>}
        {tab === 'Resumo' && <Card title="Resumo editorial">{d ? <Dl rows={[['Manchete', p.editorialHeadline], ['Em resumo', p.inShort], ['Resumo', p.summary], ['Resultado em linguagem simples', p.plainResult], ['Contexto', p.context], ['Implicações clínicas', p.clinicalImplications], ['Aplicabilidade', p.applicability]]} /> : <Nada>Artigo ainda sem análise.</Nada>}</Card>}
        {tab === 'Metodologia' && <Card title="Metodologia">{d ? <Dl rows={[['Objetivo', p.objective], ['Desenho', p.studyDesign], ['População', pop.description], ['Tamanho da amostra', pop.sampleSize], ['Seguimento', pop.followUp], ['Intervenção/exposição', p.interventionOrExposure], ['Comparador', p.comparator], ['Métodos', p.methods], ['Risco de viés', `${txt(rob.status)} · ${txt(rob.rationale)}`], ['Limitações', p.limitations], ['Escopo da leitura', p.inputScope]]} /> : <Nada>Artigo ainda sem análise.</Nada>}</Card>}
        {tab === 'Resultados' && <Card title="Resultados" meta={`${d?.results.length ?? 0} desfecho(s)`}>{d?.results.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-muted">{['Desfecho', 'Medida', 'Valor', 'IC', 'p', 'Fonte'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead><tbody>{d.results.map((x, i) => <tr key={i} className="border-b border-line align-top"><td className="py-2 pr-4">{txt(x.outcome)}</td><td className="py-2 pr-4">{txt(x.measure)}</td><td className="py-2 pr-4 tabular-nums">{txt(x.value_raw ?? x.value)}</td><td className="py-2 pr-4 tabular-nums">{txt(x.ci_raw)}</td><td className="py-2 pr-4 tabular-nums">{txt(x.p_raw)}</td><td className="py-2 text-muted">{txt(x.evidence_locator)}</td></tr>)}</tbody></table></div> : <Nada>Nenhum resultado numérico extraído.</Nada>}</Card>}
        {tab === 'Imagens' && <Card title="Imagens e direitos">{a.image_mime ? <img src={`/api/v1/articles/${txt(a.slug)}/image`} alt="" className="max-h-[360px] max-w-full rounded-lg border border-line object-contain" /> : <Nada>Este artigo não tem imagem.</Nada>}</Card>}
        {tab === 'Referências' && <Card title="Afirmações e referências" meta={`${d?.claims.length ?? 0} afirmação(ões)`}>{d?.claims.length ? <ol className="m-0 grid gap-3 pl-5 text-sm">{d.claims.map((c, i) => <li key={i}><p className="m-0">{txt(c.text)}</p><p className="m-0 text-xs text-muted">{[txt(c.locator), txt(c.support), txt(c.origin)].join(' · ')}{c.quote ? ` · "${txt(c.quote)}"` : ''}</p></li>)}</ol> : <Nada>Sem afirmações registradas.</Nada>}</Card>}
        {tab === 'Validação' && <Card title="Validação automática" meta={an ? `${an.validation.length} aviso(s)` : undefined}>{an?.validation.length ? <ul className="m-0 grid gap-2 p-0">{an.validation.map((v, i) => <li key={i} className="flex gap-3 rounded-lg border border-line px-4 py-3 text-sm"><span className={`rounded px-1.5 text-xs font-medium ${v.severity === 'error' ? 'bg-primary-soft text-primary' : 'bg-[#F6EACD] text-[#7C4E06]'}`}>{v.severity === 'error' ? 'Erro' : 'Aviso'}</span><span>{txt(v.message ?? v.code)}</span></li>)}</ul> : <Nada>{an ? 'Nenhum problema encontrado pelos validadores.' : 'Artigo ainda sem análise.'}</Nada>}</Card>}
        {tab === 'Modo Interativo' && <Card title="Modo Interativo">{deepDive ? <Dl rows={[['Situação', deepDive.status]]} /> : <Nada>O Modo Interativo ainda não foi gerado para este artigo.</Nada>}</Card>}
        {tab === 'Comentários' && <Card title="Comentários" meta={`${metrics.comments}`}>{comments.length ? <ul className="m-0 grid gap-3 p-0">{comments.map((c) => <li key={String(c.id)} className="grid gap-1 rounded-lg border border-line px-4 py-3 text-sm"><span className="text-xs text-muted">{txt(c.author)} · {fmtDateTime(String(c.created_at))} · {txt(c.status)}</span><p className="m-0">{txt(c.body)}</p></li>)}</ul> : <Nada>Nenhum comentário.</Nada>}</Card>}
        {tab === 'Métricas' && <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">{([['Aberturas', metrics.opens], ['Leituras completas', metrics.completes], ['Leitores únicos', metrics.readers], ['Salvos', metrics.bookmarks], ['Comentários', metrics.comments]] as const).map(([k, v]) => <div key={k} className="grid gap-1 rounded-xl border border-line bg-surface p-5"><span className="text-xs text-muted">{k}</span><strong className="font-serif text-3xl tabular-nums">{int(v ?? 0)}</strong></div>)}</div>}
        {tab === 'Versões' && <Versions data={r.data} />}
      </div>
    </div>
  );
}

// ---------- Integridade · Investigação (Figma 4528:5505) e Nota pública (4528:6255) ----------
const ACTION_PT: Record<string, string> = { 'review.approve': 'Aprovou a análise', 'review.reject': 'Rejeitou a análise', 'review.request_changes': 'Pediu correção', 'article.public_note': 'Emitiu nota pública', 'edition.composed': 'Compôs edição' };
// Resolução da investigação: cada ação vale na hora e fica na auditoria.
function Resolution({ id, blocked, archived, onNote }: { id: string; blocked: boolean; archived: boolean; onNote: () => void }) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const notes = useQuery({ queryKey: ['admin', 'article-notes', id], queryFn: () => api<{ readers: number; lastNotice: { created_at: string; recipients: number } | null }>(`/admin/articles/${id}/internal-notes`) });
  const block = useMutation({ mutationFn: () => api(`/admin/articles/${id}/block`, { method: 'POST', body: { blocked: !blocked } }), onSuccess: () => { toast(blocked ? 'Artigo desbloqueado.' : 'Artigo bloqueado: não entra em edição nem pode ser publicado.'); void done(); } });
  const unpub = useMutation({ mutationFn: () => api('/admin/library/bulk', { method: 'POST', body: { ids: [id], action: archived ? 'unarchive' : 'archive' } }), onSuccess: () => { toast(archived ? 'Artigo de volta ao ar.' : 'Artigo despublicado e arquivado.'); void done(); } });
  const notify = useMutation({ mutationFn: () => api<{ sent: number; total: number }>(`/admin/articles/${id}/notify-readers`, { method: 'POST' }), onSuccess: (r) => { toast(`Aviso enviado para ${r.sent} de ${r.total} leitor(es).`); void done(); } });
  const err = (block.error ?? unpub.error ?? notify.error) as ApiError | null;
  const readers = notes.data?.readers ?? 0;
  const row = 'flex items-center justify-between gap-3 text-sm';
  const btn = 'shrink-0 rounded-md border border-line bg-transparent px-3 py-1.5 text-xs font-semibold hover:bg-[#EAE3D4] disabled:opacity-50';
  return <>
    <div className={row}><span>Bloquear artigo<span className="block text-xs text-muted">Não entra em edição nem pode ser publicado</span></span><button type="button" className={btn} disabled={block.isPending} onClick={() => block.mutate()}>{blocked ? 'Desbloquear' : 'Bloquear'}</button></div>
    <div className={row}><span>Despublicar artigo<span className="block text-xs text-muted">Sai do ar e vai para Arquivados</span></span><button type="button" className={btn} disabled={unpub.isPending} onClick={() => unpub.mutate()}>{archived ? 'Republicar' : 'Despublicar'}</button></div>
    <div className={row}><span>Adicionar aviso público<span className="block text-xs text-muted">Nota permanente no artigo</span></span><button type="button" className={btn} onClick={onNote}>Escrever</button></div>
    <div className={row}><span>Notificar leitores afetados<span className="block text-xs text-muted">{readers} salvaram ou marcaram{notes.data?.lastNotice ? ` · último aviso ${fmtDateTime(notes.data.lastNotice.created_at)}` : ''}</span></span><button type="button" className={btn} disabled={notify.isPending || !readers} onClick={() => { if (confirm(`Enviar e-mail com o aviso público mais recente para ${readers} leitor(es)?`)) notify.mutate(); }}>Notificar</button></div>
    {err && <p role="alert" className="m-0 text-xs text-danger">{err.message}</p>}
  </>;
}
function ArticleNotes({ id }: { id: string }) {
  const qc = useQueryClient();
  const key = ['admin', 'article-notes', id];
  const r = useQuery({ queryKey: key, queryFn: () => api<{ items: { id: string; body: string; created_at: string; author: string }[] }>(`/admin/articles/${id}/internal-notes`) });
  const [body, setBody] = useState('');
  const add = useMutation({ mutationFn: () => api(`/admin/articles/${id}/internal-notes`, { method: 'POST', body: { body: body.trim() } }), onSuccess: () => { setBody(''); void qc.invalidateQueries({ queryKey: key }); } });
  return (
    <section className="grid gap-2 rounded-xl border border-line bg-surface p-5"><h3 className="m-0 text-[15px] font-semibold">Notas internas</h3>
      <p className="m-0 text-xs text-muted">Só a equipe vê.</p>
      <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim().length >= 2) add.mutate(); }}>
        <textarea className="input min-h-16 py-2" placeholder="Escreva uma nota" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
        <button className="btn btn-ghost justify-self-end !min-h-9 text-sm" disabled={add.isPending || body.trim().length < 2}>Salvar nota</button>
      </form>
      {r.data?.items.map((n) => <div key={n.id} className="border-t border-line pt-2 text-sm"><p className="m-0 text-xs text-muted">{n.author} · {fmtDateTime(n.created_at)}</p><p className="m-0 whitespace-pre-wrap">{n.body}</p></div>)}
    </section>
  );
}

export function Investigation({ id }: { id: string }) {
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['admin', 'article', id], queryFn: () => api<ArticleDto>(`/admin/articles/${id}`) });
  const [noteOpen, setNoteOpen] = useState(false);
  const [kind, setKind] = useState<'correction' | 'retraction' | 'update'>('correction');
  const [note, setNote] = useState('');
  const send = useMutation({ mutationFn: () => api(`/admin/articles/${id}/notes`, { method: 'POST', body: { kind, note } }), onSuccess: () => { setNoteOpen(false); setNote(''); void qc.invalidateQueries({ queryKey: ['admin'] }); } });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const { article: a, metrics, corrections, editions, timeline } = r.data;
  const retr = a.retraction_status === 'retracted';
  const notice = a.doi ? `https://doi.org/${a.doi}` : null;
  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <Link to="/admin/integridade" className="text-sm text-muted no-underline hover:text-ink">← Integridade científica</Link>
        <h2 className="m-0 font-serif text-[28px] font-semibold">{retr ? 'Retratação' : a.retraction_status === 'corrected' ? 'Errata' : 'Investigação'} de {txt(a.title_pt ?? a.original_title)}</h2>
        <p className="m-0 text-sm text-muted">{[retr ? 'Grave' : 'Moderada', a.retraction_checked_at ? `verificado em ${fmtDateTime(String(a.retraction_checked_at))}` : null, a.is_demo ? 'artigo fictício' : null].filter(Boolean).join(' · ')}</p>
      </div>
      {retr && <div className="rounded-xl bg-primary-soft px-5 py-4 text-sm"><strong className="text-primary">Artigo retratado na fonte</strong><p className="m-0">Não pode ser publicado nem entrar em edição nova (regra do servidor).</p></div>}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="grid content-start gap-8">
          <section className="grid gap-3">
            <div className="flex items-end justify-between border-b border-ink pb-2"><h3 className="m-0 font-serif text-[22px] font-semibold">O que a fonte publicou</h3>{notice && <a href={notice} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary no-underline">Abrir aviso original →</a>}</div>
            <Dl rows={[['Tipo de atualização', retr ? 'Retratação do artigo' : a.retraction_status === 'corrected' ? 'Correção' : 'Sem atualização da fonte'], ['Data na fonte', a.retraction_checked_at], ['Motivo informado', corrections.find((c) => c.kind === 'retraction')?.note], ['Artigo afetado', `DOI ${txt(a.doi)} · PMID ${txt(a.pmid)}`]]} />
          </section>
          <section className="grid gap-3">
            <div className="flex items-end justify-between border-b border-ink pb-2"><h3 className="m-0 font-serif text-[22px] font-semibold">Alcance no Index Discovery</h3></div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">{([['leituras', metrics.opens], ['salvaram', metrics.bookmarks], ['comentários', metrics.comments], ['edições', editions.length], ['leitores únicos', metrics.readers]] as const).map(([k, v]) => <div key={k}><strong className="font-serif text-2xl tabular-nums">{int(v ?? 0)}</strong><p className="m-0 text-xs text-muted">{k}</p></div>)}</div>
          </section>
          <section className="grid gap-3">
            <div className="flex items-end justify-between border-b border-ink pb-2"><h3 className="m-0 font-serif text-[22px] font-semibold">Linha do tempo da investigação</h3><span className="text-xs text-muted">{timeline.length + corrections.length} registros</span></div>
            <ol className="m-0 grid list-none gap-0 p-0">
              {[...timeline.map((t) => ({ at: t.created_at, who: t.actor, what: ACTION_PT[t.action] ?? t.action })), ...corrections.map((c) => ({ at: String(c.created_at), who: 'Nota pública', what: `${txt(c.kind)}: ${txt(c.note)}` }))].sort((x, y) => y.at.localeCompare(x.at)).map((e, i) => (
                <li key={i} className="flex gap-3 border-b border-line py-3 text-sm"><span className="mt-1.5 size-2 shrink-0 rounded-full bg-ink" aria-hidden /><div><strong>{e.who} · {fmtDateTime(e.at)}</strong><p className="m-0 text-muted">{e.what}</p></div></li>
              ))}
              {!timeline.length && !corrections.length && <li className="py-6 text-center text-sm text-muted">Nenhum registro ainda.</li>}
            </ol>
          </section>
        </div>
        <div className="grid content-start gap-4">
          <section className="grid gap-3 rounded-xl border border-line bg-surface p-5">
            <h3 className="m-0 text-[15px] font-semibold">Resolução</h3>
            <Resolution id={id} blocked={!!a.blocked_at} archived={!!a.archived_at} onNote={() => setNoteOpen(true)} />
            <button type="button" className="btn btn-primary" onClick={() => setNoteOpen(true)}>Emitir nota de correção</button>
            {r.data.detail && <Link to={`/admin/revisao/${txt(r.data.detail.analysis.id)}`} className="btn btn-ghost text-center no-underline">Corrigir conteúdo</Link>}
          </section>
          <ArticleNotes id={id} />
        </div>
      </div>
      {noteOpen && (
        <div role="dialog" aria-modal="true" aria-label="Nota pública" className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={(e) => { if (e.target === e.currentTarget) setNoteOpen(false); }}>
          <form className="grid w-full max-w-[520px] gap-4 rounded-2xl bg-surface p-6" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
            <h3 className="m-0 font-serif text-[22px] font-semibold">Nota pública</h3>
            <p className="m-0 text-sm text-muted">Aparece para o leitor no artigo e é permanente. Fica na auditoria.</p>
            <Select label="Tipo" value={kind} onChange={(v) => setKind((v || 'correction') as typeof kind)} options={[['correction', 'Correção'], ['retraction', 'Retratação'], ['update', 'Atualização']]} />
            <label className="grid gap-1 text-sm font-semibold">Texto da nota *<textarea className="input min-h-28 py-2 font-normal" value={note} onChange={(e) => setNote(e.target.value)} /></label>
            {send.error && <p role="alert" className="m-0 text-danger">{(send.error as Error).message}</p>}
            <div className="flex justify-end gap-2"><button type="button" className="btn btn-ghost" onClick={() => setNoteOpen(false)}>Cancelar</button><button type="submit" className="btn btn-primary" disabled={send.isPending || note.trim().length < 10}>Publicar nota</button></div>
          </form>
        </div>
      )}
    </div>
  );
}

// Diferença por palavras (LCS). ponytail: O(n·m), suficiente para resumos de algumas centenas de palavras.
function wordDiff(a: string, b: string): { w: string; op: 'eq' | 'del' | 'add' }[] {
  const x = a.split(/(\s+)/), y = b.split(/(\s+)/);
  const W = y.length + 1, L = new Array<number>((x.length + 1) * W).fill(0), at = (i: number, j: number) => L[i * W + j] ?? 0;
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i * W + j] = x[i] === y[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  const out: { w: string; op: 'eq' | 'del' | 'add' }[] = [];
  let i = 0, j = 0;
  while (i < x.length && j < y.length) { if (x[i] === y[j]) { out.push({ w: x[i] ?? '', op: 'eq' }); i++; j++; } else if (at(i + 1, j) >= at(i, j + 1)) out.push({ w: x[i++] ?? '', op: 'del' }); else out.push({ w: y[j++] ?? '', op: 'add' }); }
  while (i < x.length) out.push({ w: x[i++] ?? '', op: 'del' });
  while (j < y.length) out.push({ w: y[j++] ?? '', op: 'add' });
  return out;
}

function Versions({ data }: { data: ArticleDto }) {
  const vs = data.versionTexts;
  const [aId, setA] = useState(vs.at(-2)?.id ?? vs[0]?.id ?? '');
  const [bId, setB] = useState(vs.at(-1)?.id ?? '');
  const [mode, setMode] = useState<'lado' | 'unificado'>('lado');
  const reviews = data.detail?.reviews ?? [];
  if (!vs.length) return <Nada>Sem versões.</Nada>;
  const A = vs.find((v) => v.id === aId) ?? vs[0]!, B = vs.find((v) => v.id === bId) ?? vs.at(-1)!;
  const diff = wordDiff(A.text, B.text);
  const opts = vs.map((v): [string, string] => [v.id, `Versão ${v.version} · ${ddmm(v.created_at)}`]);
  const del = 'bg-primary-soft text-primary line-through', add = 'bg-success-soft text-success underline';
  const seg = (on: boolean) => `rounded-md px-3 py-1 text-sm ${on ? 'bg-surface font-semibold shadow-sm' : 'text-muted'}`;
  return (
    <div className="grid gap-6">
      <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Versão', 'Estado', 'Data', 'Justificativa'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
        <tbody>{[...vs].reverse().map((v) => <tr key={v.id} className="border-b border-line"><td className="py-2.5 pr-4 font-semibold"><Link to={`/admin/revisao/${v.id}`} className="text-ink no-underline">v{v.version}</Link></td><td className="py-2.5 pr-4">{STATUS_PT[v.status] ?? v.status}</td><td className="py-2.5 pr-4">{fmtDateTime(v.created_at)}</td><td className="py-2.5 text-muted">{txt(v.id === data.detail?.analysis.id ? reviews.at(-1)?.justification : null)}</td></tr>)}</tbody></table>
      {vs.length > 1 ? (<>
        <div className="flex flex-wrap items-center gap-3"><Select label="Versão A" value={A.id} onChange={(v) => setA(v || A.id)} options={opts} /><span className="text-sm text-muted">comparada com</span><Select label="Versão B" value={B.id} onChange={(v) => setB(v || B.id)} options={opts} />
          <div className="ml-auto flex gap-1 rounded-lg bg-[#EAE3D4] p-1"><button type="button" className={seg(mode === 'lado')} onClick={() => setMode('lado')}>Lado a lado</button><button type="button" className={seg(mode === 'unificado')} onClick={() => setMode('unificado')}>Unificado</button></div></div>
        {mode === 'lado' ? (
          <div className="grid gap-4 lg:grid-cols-2">{([[A, 'del'], [B, 'add']] as const).map(([v, op]) => <div key={op} className="rounded-xl border border-line bg-surface p-5"><p className="m-0 mb-2 text-xs text-muted">Versão {v.version} · {STATUS_PT[v.status] ?? v.status}</p><p className="m-0 text-[15px] leading-relaxed whitespace-pre-wrap">{diff.filter((d) => d.op === 'eq' || d.op === op).map((d, i) => <span key={i} className={d.op === 'eq' ? '' : op === 'del' ? del : add}>{d.w}</span>)}</p></div>)}</div>
        ) : <div className="rounded-xl border border-line bg-surface p-5 text-[15px] leading-relaxed whitespace-pre-wrap">{diff.map((d, i) => <span key={i} className={d.op === 'eq' ? '' : d.op === 'del' ? del : add}>{d.w}</span>)}</div>}
      </>) : <Nada>Só existe uma versão; nada para comparar.</Nada>}
      <div className="flex gap-3 rounded-xl bg-[#EAE3D4] px-5 py-4 text-sm"><Info size={18} aria-hidden className="mt-0.5 shrink-0 text-muted" /><div><strong>Análise publicada não se edita</strong><p className="m-0 text-muted">Correção vira nova versão, que volta para revisão médica. Restaurar versão antiga ainda não está implementado no servidor.</p></div></div>
      {data.corrections.length > 0 && <Card title="Avisos de correção"><Dl rows={data.corrections.map((c) => [`${txt(c.kind)} · ${ddmm(String(c.created_at))}`, c.note])} /></Card>}
    </div>
  );
}

// ---------- 03 · Fontes científicas (Figma 4536:6238) ----------
type SourceRow = { slug: string; name: string; kind: string; status: string; enabled: number; official_url: string; license_notes: string; last_success_at: string | null; last_error: string | null; month: number; total: number };
const ago = (iso: string | null, now: number) => { if (!iso) return 'nunca'; const h = Math.round((now - Date.parse(iso)) / 3_600_000); return h < 1 ? 'há menos de 1 h' : h < 48 ? `há ${h} h` : `há ${Math.round(h / 24)} dias`; };
export function Sources() {
  const r = useQuery({ queryKey: ['admin', 'sources'], queryFn: () => api<{ items: SourceRow[] }>('/admin/sources') });
  const [tab, setTab] = useState<'ativas' | 'pausadas' | 'falha'>('ativas');
  const [now] = useState(() => Date.now());
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const all = r.data.items;
  const fail = (x: SourceRow) => !!x.enabled && !!x.last_error;
  const groups = { ativas: all.filter((x) => x.enabled && !x.last_error), pausadas: all.filter((x) => !x.enabled), falha: all.filter(fail) };
  const failing = groups.falha[0];
  return (
    <div className="grid gap-6">
      {failing && <div className="flex gap-3 rounded-xl bg-primary-soft px-5 py-4 text-sm"><div className="flex-1"><strong className="text-primary">Coleta de {failing.name} com falha</strong><p className="m-0">{failing.last_error}. Os estudos dessa fonte não entram na fila até a coleta voltar.</p></div><Link to="/admin/jobs" className="self-center font-medium text-primary no-underline">Ver execução →</Link></div>}
      <div role="tablist" className="flex w-fit gap-1 rounded-lg bg-[#EAE3D4] p-1">
        {([['ativas', 'Ativas'], ['pausadas', 'Pausadas'], ['falha', 'Com falha']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setTab(k)} className={`rounded-md px-3 py-1.5 text-sm ${tab === k ? 'bg-surface font-semibold shadow-sm' : 'text-muted'}`}>{l} <span className="text-muted">{groups[k].length}</span></button>)}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line text-left text-xs text-muted">{['Fonte', 'Licença e termos', 'JCR (FI)', 'SJR', 'Última coleta', 'No mês', 'Total', 'Estado'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {groups[tab].map((x) => (
              <tr key={x.slug} className="border-b border-line align-top">
                <td className="py-3 pr-4"><Link to={`/admin/fontes/${x.slug}`} className="font-semibold text-ink no-underline hover:underline">{x.name}</Link><p className="m-0 text-xs text-muted">{x.kind}</p></td>
                <td className="max-w-[260px] py-3 pr-4 text-xs text-muted">{x.license_notes}</td>
                <td className="py-3 pr-4 text-[#7C4E06]">[PENDENTE]</td><td className="py-3 pr-4 text-[#7C4E06]">[PENDENTE]</td>
                <td className="py-3 pr-4">{ago(x.last_success_at, now)}</td>
                <td className="py-3 pr-4 text-right tabular-nums">{int(x.month)}</td><td className="py-3 pr-4 text-right tabular-nums">{int(x.total)}</td>
                <td className="py-3"><Pill c={fail(x) ? ['Falha', 'bg-primary-soft text-primary'] : x.enabled ? ['Ativa', 'bg-success-soft text-success'] : ['Pausada', 'bg-[#EAE3D4] text-muted']} /></td>
              </tr>
            ))}
            {!groups[tab].length && <tr><td colSpan={8} className="py-12 text-center text-muted">Nenhuma fonte aqui.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex gap-3 rounded-xl bg-[#EAE3D4] px-5 py-4 text-sm"><Info size={18} aria-hidden className="mt-0.5 shrink-0 text-muted" /><div><strong>Indicadores bibliométricos não são inventados</strong><p className="m-0 text-muted">JCR e SJR entram só por importação de fonte licenciada ou digitação manual com a data de referência. Enquanto não houver dado, a célula mostra [PENDENTE].</p></div></div>
    </div>
  );
}

// ---------- 03 · Automações: etapas do pipeline (Figma 4536:7660) ----------
export function PipelineStrip() {
  const r = useQuery({ queryKey: ['admin', 'pipeline'], queryFn: () => api<{ stages: [string, number | null][] }>('/admin/pipeline') });
  if (!r.data) return null;
  return (
    <section className="grid gap-2">
      <ol className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-5 xl:grid-cols-10">
        {r.data.stages.map(([l, n], i) => (
          <li key={l} className="grid gap-1 rounded-xl border border-line bg-surface p-3" title={n === null ? 'Etapa ainda não existe no fluxo' : undefined}>
            <span className="flex items-center gap-1.5 text-xs text-muted"><span className={`size-1.5 rounded-full ${n === null ? 'bg-[#AAA192]' : 'bg-success'}`} aria-hidden />{i + 1}</span>
            <strong className="text-[13px] leading-tight">{l}</strong>
            <span className="font-serif text-xl tabular-nums">{n === null ? '—' : int(n)}</span>
          </li>
        ))}
      </ol>
      <p className="m-0 text-xs text-muted">Números de hoje (desde 00:00 UTC): itens que entraram em cada etapa. Análise e validação são automáticas; revisão e aprovação exigem pessoa.</p>
    </section>
  );
}

// ---------- 03 · Inteligência artificial · Visão geral (Figma 4539:6569) ----------
const TASK_PT: Record<string, [string, string]> = { triage: ['Triagem de elegibilidade', 'decide se o estudo entra'], extraction: ['Extração de métricas (IC, p-valor)', 'campos sem fonte ficam null'], editorial: ['Resumo estruturado do estudo', 'gera rascunho; nunca publica'], deepdive: ['Perguntas do Modo Interativo', 'quiz e flashcards'], titles: ['Título em português', 'só tradução do título'] };
export function AiOverview() {
  const r = useQuery({ queryKey: ['admin', 'ai-overview'], queryFn: () => api<{ today: number; blocked: number; approvedClean: number | null; cost30: number | null; tasks: { task: string; prompt_version: string; model: string; today: number; invalid_today: number; last_at: string }[] }>('/admin/ai-overview') });
  if (!r.data) return null;
  const d = r.data;
  const kpi: [string, string, string][] = [
    ['Análises geradas', int(d.today), 'hoje'], ['Aprovadas sem correção', d.approvedClean === null ? 'sem dados' : `${d.approvedClean}%`, '30 dias'],
    ['Bloqueadas pelos validadores', int(d.blocked), 'aguardando revisão'], ['Custo de IA', d.cost30 === null ? 'sem medição' : `US$ ${d.cost30.toFixed(2)}`, '30 dias · estimado pela tabela de preços'],
  ];
  return (
    <div className="grid gap-8">
      <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">{kpi.map(([k, v, sub]) => <div key={k} className="grid gap-1 border-t border-ink pt-3"><span className="text-sm text-muted">{k}</span><strong className="font-serif text-[32px] leading-none font-medium">{v}</strong><span className="text-xs text-muted">{sub}</span></div>)}</div>
      <section className="grid gap-3">
        <div className="border-b border-ink pb-2"><h3 className="m-0 font-serif text-[22px] font-semibold">Tarefas</h3></div>
        <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Tarefa', 'Prompt', 'Modelo', 'Chamadas hoje', 'Falhas de validação', 'Última chamada'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
          <tbody>{d.tasks.map((t) => <tr key={t.task} className="border-b border-line"><td className="py-3 pr-4"><strong>{TASK_PT[t.task]?.[0] ?? t.task}</strong><p className="m-0 text-xs text-muted">{TASK_PT[t.task]?.[1] ?? ''}</p></td><td className="py-3 pr-4 text-muted">{t.prompt_version}</td><td className="py-3 pr-4 text-muted">{t.model}</td><td className="py-3 pr-4 tabular-nums">{int(t.today)}</td><td className={`py-3 pr-4 tabular-nums ${t.invalid_today ? 'text-[#7C4E06]' : ''}`}>{int(t.invalid_today)}</td><td className="py-3 text-muted">{fmtDateTime(t.last_at)}</td></tr>)}
            {!d.tasks.length && <tr><td colSpan={6} className="py-10 text-center text-muted">Nenhuma chamada de IA registrada ainda.</td></tr>}</tbody></table>
      </section>
    </div>
  );
}

// ---------- 03 · Categorias e especialidades (Figma 4646:16320) ----------
type TopicRow = { id: string; label: string; level: string; enabled: number; parent: string | null; studies: number; followers: number };
const LEVEL_PT: Record<string, string> = { area: 'Especialidade', subarea: 'Subárea', tema: 'Tema' };
export function Topics() {
  const r = useQuery({ queryKey: ['admin', 'topics'], queryFn: () => api<{ items: TopicRow[] }>('/admin/topics') });
  const [q, setQ] = useState('');
  const [tree, setTree] = useState(false);
  const [editing, setEditing] = useState<TopicRow | null>(null);
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const all = r.data.items;
  const shown = all.filter((t) => !q || t.label.toLowerCase().includes(q.toLowerCase()));
  const areas = shown.filter((t) => t.level === 'area');
  const Row = (t: TopicRow, indent = false) => (
    <tr key={t.id} className="border-b border-line">
      <td className={`py-3 pr-4 ${indent ? 'pl-6' : 'font-medium'}`}>{t.label}</td><td className="py-3 pr-4 text-muted">{tree ? LEVEL_PT[t.level] : t.parent ?? LEVEL_PT[t.level]}</td>
      <td className="py-3 pr-4 text-right tabular-nums">{int(t.studies)}</td><td className="py-3 pr-4 text-right tabular-nums">{int(t.followers)}</td>
      <td className="py-3 pr-4"><Pill c={t.enabled ? ['Sim', 'bg-success-soft text-success'] : ['Oculta', 'bg-[#EAE3D4] text-muted']} /></td>
      <td className="py-3 text-right"><button type="button" className="bg-transparent text-sm font-medium text-[#7A1E2C]" onClick={() => setEditing(t)}>Editar →</button></td>
    </tr>
  );
  return (
    <div className="grid gap-5">
      {editing && <TopicEdit t={editing} onClose={() => setEditing(null)} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex h-10 w-[300px] items-center gap-2 rounded-lg border border-[#C8BEAA] bg-surface px-3"><Search size={16} aria-hidden className="text-muted" /><input type="search" className="w-full bg-transparent text-sm outline-none" placeholder="Buscar especialidade ou tema" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="flex gap-1 rounded-lg bg-[#EAE3D4] p-1">{([[true, 'Árvore'], [false, 'Lista']] as const).map(([v, l]) => <button key={l} type="button" onClick={() => setTree(v)} className={`rounded-md px-3 py-1 text-sm ${tree === v ? 'bg-surface font-semibold shadow-sm' : 'text-muted'}`}>{l}</button>)}</div>
      </div>
      <p className="m-0 text-sm text-muted">{all.filter((t) => t.level === 'area').length} especialidades · {all.filter((t) => t.level !== 'area').length} temas · usados em filtros, newsletter e capa</p>
      <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Especialidade', 'Grupo', 'Estudos', 'Seguidores', 'Visível', ''].map((h, i) => <th key={i} className={`py-2 pr-4 font-medium ${i === 2 || i === 3 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>{tree ? areas.flatMap((a) => [Row(a), ...shown.filter((t) => t.parent === a.label).map((t) => Row(t, true))]) : shown.map((t) => Row(t))}
          {!shown.length && <tr><td colSpan={6} className="py-10 text-center text-muted">Nada encontrado.</td></tr>}</tbody></table>
    </div>
  );
}

// ---------- 05 · Usuários (Figma 4532:5247) e Perfil (4532:6105) ----------
type Acct = { id: string; email: string; name: string | null; role: string; status: string; verified_at: string | null; created_at: string; sub: string | null; last_seen: string | null; area: string | null };
const PRO = ['active', 'trialing', 'past_due'];
const acctState = (a: { status: string; verified_at: string | null; sub: string | null }): [string, string] =>
  a.status === 'disabled' ? ['Suspensa', 'bg-primary-soft text-primary'] : a.sub === 'past_due' ? ['Pagamento falhou', 'bg-[#F6EACD] text-[#7C4E06]'] : !a.verified_at ? ['E-mail não confirmado', 'bg-[#EAE3D4] text-muted'] : ['Ativa', 'bg-success-soft text-success'];
const initials = (n: string) => n.split(/[\s@.]+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
export function Accounts() {
  const [q, setQ] = useState('');
  const [plan, setPlan] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [now] = useState(() => Date.now());
  const params = new URLSearchParams({ page: String(page), ...(q && { q }), ...(plan && { plan }), ...(status && { status }) });
  const r = useQuery({ queryKey: ['admin', 'accounts', String(params)], queryFn: () => api<{ items: Acct[]; total: number; kpis: Record<string, number> }>(`/admin/accounts?${params}`), placeholderData: (p) => p });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const { items, total, kpis } = r.data;
  const k: [string, number, string][] = [['Total de contas', kpis.total ?? 0, ''], ['Assinantes', kpis.pro ?? 0, ''], ['Grátis', (kpis.total ?? 0) - (kpis.pro ?? 0), kpis.total ? `${Math.round((((kpis.total ?? 0) - (kpis.pro ?? 0)) / kpis.total) * 1000) / 10}% das contas` : ''], ['Ativos em 7 dias', kpis.active7 ?? 0, kpis.total ? `${Math.round(((kpis.active7 ?? 0) / kpis.total) * 100)}% da base` : ''], ['Suspensos', kpis.disabled ?? 0, '']];
  const seen = (iso: string | null) => { if (!iso) return 'nunca'; const d = Math.floor((now - Date.parse(iso)) / 86_400_000); return d < 1 ? `Hoje, ${fmtDateTime(iso).slice(-5)}` : d < 2 ? 'Ontem' : `há ${d} dias`; };
  return (
    <div className="grid gap-6">
      <div className="grid grid-cols-2 gap-6 lg:grid-cols-5">{k.map(([l, v, sub]) => <div key={l} className="grid gap-1 border-t border-ink pt-3"><span className="text-sm text-muted">{l}</span><strong className="font-serif text-[32px] leading-none font-medium">{int(v)}</strong><span className="text-xs text-muted">{sub}</span></div>)}</div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-10 w-[300px] items-center gap-2 rounded-lg border border-[#C8BEAA] bg-surface px-3"><Search size={16} aria-hidden className="text-muted" /><input type="search" className="w-full bg-transparent text-sm outline-none" placeholder="Buscar por nome, e-mail ou ID" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></label>
        <Select label="Plano" value={plan} onChange={(v) => { setPlan(v); setPage(1); }} options={[['pro', 'Pro'], ['free', 'Grátis']]} />
        <Select label="Estado" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[['active', 'Ativas'], ['disabled', 'Suspensas'], ['unverified', 'E-mail não confirmado']]} />
      </div>
      <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Pessoa', 'Plano', 'Especialidade', 'Último acesso', 'Papel', 'Estado'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
        <tbody>{items.map((a) => (
          <tr key={a.id} className="border-b border-line">
            <td className="py-3 pr-4"><Link to={`/admin/usuarios/${a.id}`} className="flex items-center gap-3 text-ink no-underline"><span className="grid size-8 place-items-center rounded-full bg-[#EAE3D4] text-xs font-semibold text-muted">{initials(a.name ?? a.email)}</span><span>{a.name ? <><strong className="block">{a.name}</strong><span className="text-xs text-muted">{a.email}</span></> : <strong className="block">{a.email}</strong>}</span></Link></td>
            <td className="py-3 pr-4"><Pill c={a.sub && PRO.includes(a.sub) ? ['Pro', 'bg-primary-soft text-primary'] : ['Grátis', 'bg-[#EAE3D4] text-muted']} /></td>
            <td className="py-3 pr-4">{a.area ?? '—'}</td><td className="py-3 pr-4 text-muted">{seen(a.last_seen)}</td>
            <td className="py-3 pr-4 text-muted">{({ reader: 'Leitor', editor: 'Editor', admin: 'Admin' } as Record<string, string>)[a.role]}</td>
            <td className="py-3"><Pill c={acctState(a)} /></td>
          </tr>))}
          {!items.length && <tr><td colSpan={6} className="py-12 text-center text-muted">Nenhuma conta encontrada.</td></tr>}</tbody></table>
      <div className="flex items-center justify-between text-sm text-muted"><span>Mostrando {items.length ? (page - 1) * 10 + 1 : 0}–{(page - 1) * 10 + items.length} de {int(total)} · e-mails mascarados na lista</span>
        <div className="flex gap-2"><button type="button" className="btn btn-ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button><button type="button" className="btn btn-ghost" disabled={page * 10 >= total} onClick={() => setPage(page + 1)}>Próxima</button></div></div>
    </div>
  );
}

type AcctDetail = { user: AnyRec & { id: string; email: string; name: string | null; status: string; verified_at: string | null; created_at: string; has_password: number }; subscription: AnyRec | null; areas: string[]; usage: Record<string, number>; timeline: { action: string; created_at: string; actor: string }[]; reads: { kind: string; created_at: string; title: string }[]; comments: { body: string; status: string; created_at: string; title: string }[]; tickets: { id: string; protocol: string; subject: string; category: string; status: string; created_at: string }[] };
const AUDIT_PT: Record<string, string> = { 'user.role': 'Papel alterado', 'user.status': 'Situação da conta alterada', 'auth.login': 'Entrou', 'auth.promoted': 'Promovido a admin' };
export function AccountDetail({ id }: { id: string }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState('Visão geral');
  const r = useQuery({ queryKey: ['admin', 'account', id], queryFn: () => api<AcctDetail>(`/admin/accounts/${id}`) });
  const m = useMutation({ mutationFn: (status: 'active' | 'disabled') => api(`/admin/users/${id}`, { method: 'PATCH', body: { status } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }) });
  const act = useMutation({
    mutationFn: (path: 'password-reset' | 'sessions/revoke') => api<{ revoked?: number }>(`/admin/users/${id}/${path}`, { method: 'POST', body: {} }),
    onSuccess: (d, path) => { toast(path === 'password-reset' ? 'Link de nova senha enviado por e-mail.' : `${d.revoked ?? 0} sessão(ões) encerrada(s).`); void qc.invalidateQueries({ queryKey: ['admin'] }); },
  });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const { user: u, subscription: sub, areas, usage, timeline } = r.data;
  const name = u.name ?? u.email;
  const state = acctState({ status: u.status, verified_at: u.verified_at, sub: sub ? String(sub.status) : null });
  const btn = 'flex h-9 items-center justify-center rounded-lg border px-3 text-sm';
  const suspended = u.status === 'disabled';
  return (
    <div className="grid gap-6">
      <div className="grid gap-1"><Link to="/admin/usuarios" className="text-sm text-muted no-underline hover:text-ink">← Usuários</Link><h2 className="m-0 font-serif text-[28px] font-semibold">{name}</h2><p className="m-0 text-sm text-muted">{sub && PRO.includes(String(sub.status)) ? `Assinante ${txt(sub.plan)} desde ${ddmm(String(sub.created_at))}` : 'Plano grátis'} · ID {u.id}</p></div>
      {sub?.status === 'past_due' && <div className="rounded-xl bg-[#F6EACD] px-5 py-4 text-sm"><strong className="text-[#7C4E06]">Pagamento recusado</strong><p className="m-0">O gateway (modo de teste) recusou a renovação. Veja em Transações.</p></div>}
      <div className="flex flex-wrap gap-6 border-b border-line text-sm">{ACCT_TABS.map((t) => <button key={t} type="button" onClick={() => setTab(t)} className={`-mb-px border-b-2 pb-2 ${tab === t ? 'border-[#7A1E2C] font-medium' : 'border-transparent text-muted'}`}>{t}</button>)}</div>
      {tab !== 'Visão geral' ? <AcctTab tab={tab} d={r.data} /> :
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="grid content-start gap-8">
          <section className="grid gap-3"><div className="border-b border-ink pb-2"><h3 className="m-0 font-serif text-[22px] font-semibold">Dados da conta</h3></div>
            <Dl rows={[['Nome', u.name], ['E-mail', `${u.email} · ${u.verified_at ? 'confirmado' : 'não confirmado'}`], ['Perfil', u.profile ?? u.signup_profile], ['Especialidades', areas.length ? areas.join(', ') : null], ['Criada em', fmtDateTime(u.created_at)], ['Login', u.has_password ? 'E-mail e senha' : 'Código por e-mail']]} /></section>
          <section className="grid gap-3"><div className="border-b border-ink pb-2"><h3 className="m-0 font-serif text-[22px] font-semibold">Uso nos últimos 30 dias</h3></div>
            <div className="grid grid-cols-3 gap-6">{([['Estudos lidos', usage.read30], ['Sessões', usage.sessions30], ['Salvos', usage.bookmarks], ['Comentários', usage.comments], ['Chamados de suporte', usage.tickets], ['Sessões ativas', usage.activeSessions]] as const).map(([l, v]) => <div key={l} className="grid gap-1 border-t border-line pt-3"><span className="text-sm text-muted">{l}</span><strong className="font-serif text-[28px] leading-none font-medium">{int(v ?? 0)}</strong></div>)}</div></section>
          <section className="grid gap-3"><div className="border-b border-ink pb-2"><h3 className="m-0 font-serif text-[22px] font-semibold">Linha do tempo</h3></div>
            <ol className="m-0 grid list-none p-0">{timeline.map((t, i) => <li key={i} className="flex gap-4 border-b border-line py-3 text-sm"><span className="w-28 shrink-0 text-muted">{fmtDateTime(t.created_at)}</span><span>{AUDIT_PT[t.action] ?? t.action} <span className="text-muted">· {t.actor}</span></span></li>)}
              {!timeline.length && <li className="py-6 text-center text-sm text-muted">Nenhum registro na auditoria.</li>}</ol></section>
        </div>
        <div className="grid content-start gap-4">
          <section className="grid gap-3 rounded-xl border border-line bg-surface p-5">
            <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-full bg-[#EAE3D4] font-semibold text-muted">{initials(name)}</span><div><strong>{name}</strong><p className="m-0 text-xs text-muted">{areas[0] ?? 'Sem especialidade'}</p></div></div>
            <div className="flex gap-2"><Pill c={sub && PRO.includes(String(sub.status)) ? ['Pro', 'bg-primary-soft text-primary'] : ['Grátis', 'bg-[#EAE3D4] text-muted']} /><Pill c={state} /></div>
            <Dl rows={[['Próxima cobrança', sub?.current_period_end ? ddmm(String(sub.current_period_end)) : null], ['Renovação', sub ? (sub.cancel_at_period_end ? 'cancelamento agendado' : 'automática') : null]]} />
          </section>
          <section className="grid gap-2 rounded-xl border border-line bg-surface p-5">
            <h3 className="m-0 text-[15px] font-semibold">Ações da conta</h3>
            <span title="A troca de plano é feita pela pessoa em Assinatura; o painel ainda não cobra nem altera assinaturas." className={`${btn} cursor-not-allowed border-line text-muted`}>Alterar plano</span>
            <button type="button" disabled={act.isPending} className={`${btn} border-line hover:bg-[#EAE3D4]`} onClick={() => { if (confirm(`Enviar a ${u.email} um link para criar nova senha?`)) act.mutate('password-reset'); }}>Redefinir senha por e-mail</button>
            <button type="button" disabled={act.isPending} className={`${btn} border-line hover:bg-[#EAE3D4]`} onClick={() => { if (confirm(`Encerrar todas as sessões de ${name}? A pessoa precisa entrar de novo.`)) act.mutate('sessions/revoke'); }}>Encerrar sessões ativas</button>
            <button type="button" disabled={m.isPending} className={`${btn} border-primary text-primary hover:bg-primary-soft`} onClick={() => { if (confirm(suspended ? `Reativar a conta de ${name}?` : `Suspender a conta de ${name}? A pessoa perde o acesso. Fica na auditoria.`)) m.mutate(suspended ? 'active' : 'disabled'); }}>{suspended ? 'Reativar conta' : 'Suspender conta'}</button>
            <button type="button" className={`${btn} border-line hover:bg-[#EAE3D4]`} onClick={() => setTab('Privacidade e LGPD')}>Excluir ou anonimizar dados</button>
            {(m.error ?? act.error) && <p role="alert" className="m-0 text-sm text-danger">{((m.error ?? act.error) as Error).message}</p>}
            <p className="m-0 text-xs text-muted">Toda ação fica na auditoria com seu nome.</p>
          </section>
        </div>
      </div>}
    </div>
  );
}

// ---------- 07 · Visão financeira (Figma 4542:7156) ----------
const brlK = (c: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: c >= 100_000 ? 0 : 2 }).format(c / 100);
export function Finance() {
  const r = useQuery({ queryKey: ['admin', 'finance'], queryFn: () => api<{ mrrCents: number; active: number; canceled30: number; churn: number | null; series: { month: string; cents: number }[] }>('/admin/finance') });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const d = r.data;
  const max = Math.max(100, ...d.series.map((x) => x.cents));
  const pts = d.series.map((x, i) => `${(i / (d.series.length - 1)) * 600},${200 - (x.cents / max) * 180}`).join(' ');
  const kpi: [string, string, string][] = [['MRR', brlK(d.mrrCents), `${d.active} assinaturas ativas`], ['Receita bruta', 'sem medição', 'o valor cobrado fica no gateway'], ['Receita líquida', '[PENDENTE]', 'depende de taxas e impostos'], ['Churn', d.churn === null ? 'sem dados' : `${(d.churn * 100).toFixed(1).replace('.', ',')}%`, `${d.canceled30} cancelamentos em 30 dias`]];
  const mes = (m: string) => new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`));
  return (
    <div className="grid gap-8">
      <div className="rounded-xl bg-[#F6EACD] px-5 py-4 text-sm"><strong className="text-[#7C4E06]">Gateway em modo de teste</strong><p className="m-0">Nenhuma cobrança real acontece. Os números servem para validar telas e relatórios.</p></div>
      <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">{kpi.map(([l, v, sub]) => <div key={l} className="grid gap-1 border-t border-ink pt-3"><span className="text-sm text-muted">{l}</span><strong className="font-serif text-[32px] leading-none font-medium">{v}</strong><span className="text-xs text-muted">{sub}</span></div>)}</div>
      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <section className="grid gap-3"><h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">MRR em 12 meses</h3>
          <svg viewBox="0 0 600 210" className="chart-draw h-52 w-full" role="img" aria-label="MRR estimado por mês"><polygon points={`0,200 ${pts} 600,200`} fill="#7A1E2C" opacity="0.08" /><polyline points={pts} fill="none" stroke="#7A1E2C" strokeWidth="2" /></svg>
          <div className="flex justify-between text-xs text-muted"><span>{mes(d.series[0]!.month)}</span><span>{mes(d.series.at(-1)!.month)}</span></div>
          <p className="m-0 text-xs text-muted">Estimado pelas datas de criação e cancelamento das assinaturas.</p></section>
        <section className="grid content-start gap-3"><h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">Da bruta à líquida</h3>
          <Dl rows={[['Receita bruta', 'sem medição'], ['Taxas do gateway', '[PENDENTE]'], ['Impostos', '[PENDENTE · contador]'], ['Reembolsos', 'sem medição'], ['Receita líquida', '[PENDENTE]']]} />
          <p className="m-0 text-xs text-muted">Taxas e impostos saem dos parâmetros abaixo quando forem definidos.</p></section>
      </div>
      <section className="grid gap-3"><h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">Parâmetros configuráveis</h3>
        <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Parâmetro', 'Valor atual', 'Vigente desde', 'Alterado por'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
          <tbody>{['Taxa do gateway', 'Alíquota de impostos', 'Divisão entre sócios', 'Prazo de reembolso sem análise'].map((p) => <tr key={p} className="border-b border-line"><td className="py-3 pr-4 font-medium">{p}</td><td className="py-3 pr-4 text-[#7C4E06]">[PENDENTE]</td><td className="py-3 pr-4">—</td><td className="py-3">—</td></tr>)}</tbody></table>
        <p className="m-0 text-xs text-muted">Edição dos parâmetros ainda não implementada no servidor.</p></section>
    </div>
  );
}

// ---------- 10 · Auditoria (Figma 4534:8267) ----------
const CRITICAL = /approve|role|status|public_note|promoted|publish|delete|refund/;
const AREA_PT: Record<string, string> = { review: 'Revisão', user: 'Usuários', auth: 'Acesso', edition: 'Edições', article: 'Integridade', support: 'Suporte', congress: 'Congressos', flag: 'Sistema', plan: 'Financeiro', coupon: 'Financeiro', comment: 'Comunidade' };
export function Audit() {
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const [days, setDays] = useState('7');
  const [crit, setCrit] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const params = new URLSearchParams({ page: String(page), ...(q && { q }), ...(area && { area }), ...(days && { days }) });
  const r = useQuery({ queryKey: ['admin', 'audit', String(params)], queryFn: () => api<{ items: { action: string; target_type: string | null; target_id: string | null; detail: string; created_at: string; actor: string | null }[]; total: number; areas: string[] }>(`/admin/audit?${params}`), placeholderData: (p) => p });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const rows = r.data.items.filter((x) => !crit || CRITICAL.test(x.action));
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-10 w-[300px] items-center gap-2 rounded-lg border border-[#C8BEAA] bg-surface px-3"><Search size={16} aria-hidden className="text-muted" /><input type="search" className="w-full bg-transparent text-sm outline-none" placeholder="Buscar por pessoa, ação ou ID" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></label>
        <Select label="Área" value={area} onChange={(v) => { setArea(v); setPage(1); }} options={r.data.areas.map((a) => [a, AREA_PT[a] ?? a])} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#7A1E2C]" checked={crit} onChange={(e) => setCrit(e.target.checked)} />Só ações críticas</label>
        <span className="ml-auto"><Select label="Período" value={days} onChange={(v) => { setDays(v); setPage(1); }} options={[['1', 'Últimas 24 h'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias'], ['365', 'Último ano']]} /></span>
      </div>
      <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Quando', 'Pessoa', 'Ação', 'Alvo', 'Área', 'Tipo'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map((x, i) => { const a = x.action.split('.')[0] ?? ''; return (
          <tr key={i} className="cursor-pointer border-b border-line align-top hover:bg-[#EAE3D4]/40" onClick={() => setOpen(i)}>
            <td className="py-3 pr-4 whitespace-nowrap text-muted">{fmtDateTime(x.created_at)}</td><td className="py-3 pr-4 font-medium">{x.actor ?? 'Sistema'}</td>
            <td className="py-3 pr-4">{x.action}</td><td className="max-w-[220px] truncate py-3 pr-4 text-xs text-muted" title={x.detail}>{[x.target_type, x.target_id].filter(Boolean).join(' · ') || '—'}</td>
            <td className="py-3 pr-4 text-muted">{AREA_PT[a] ?? a}</td>
            <td className="py-3"><Pill c={CRITICAL.test(x.action) ? ['Crítica', 'bg-primary-soft text-primary'] : ['Normal', 'bg-[#EAE3D4] text-muted']} /></td>
          </tr>); })}
          {!rows.length && <tr><td colSpan={6} className="py-12 text-center text-muted">Nenhum registro no período.</td></tr>}</tbody></table>
      {open !== null && rows[open] && <AuditDetail x={rows[open]} onClose={() => setOpen(null)} onRelated={(t) => { setQ(t); setPage(1); setOpen(null); }} />}
      <div className="flex items-center justify-between text-sm text-muted"><span>Mostrando {rows.length ? (page - 1) * 20 + 1 : 0}–{(page - 1) * 20 + r.data.items.length} de {int(r.data.total)} registros · registro imutável</span>
        <div className="flex gap-2"><button type="button" className="btn btn-ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button><button type="button" className="btn btn-ghost" disabled={page * 20 >= r.data.total} onClick={() => setPage(page + 1)}>Próxima</button></div></div>
    </div>
  );
}

// ---------- 09 · Integrações (Figma 4545:9246) ----------
const INT_STATE: Record<string, [string, string]> = { on: ['Conectada', 'bg-success-soft text-success'], test: ['Modo de teste', 'bg-[#F6EACD] text-[#7C4E06]'], console: ['Só no console', 'bg-[#F6EACD] text-[#7C4E06]'], off: ['Desligada', 'bg-[#EAE3D4] text-muted'], none: ['Não implementada', 'bg-[#EAE3D4] text-muted'] };
export function Integrations() {
  const r = useQuery({ queryKey: ['admin', 'integrations'], queryFn: () => api<{ items: { name: string; use: string; state: string; key: boolean | null }[] }>('/admin/integrations') });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  return (
    <div className="grid gap-6">
      <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Integração', 'Estado', 'Chave', ''].map((h, i) => <th key={i} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
        <tbody>{r.data.items.map((x) => (
          <tr key={x.name} className="border-b border-line">
            <td className="py-3 pr-4"><strong>{x.name}</strong><p className="m-0 text-xs text-muted">{x.use}</p></td>
            <td className="py-3 pr-4"><Pill c={INT_STATE[x.state] ?? INT_STATE.off!} /></td>
            <td className="py-3 pr-4 text-muted">{x.key === null ? 'sem chave' : x.key ? 'configurada no servidor' : 'não configurada'}</td>
            <td className="py-3 text-right"><span className="text-sm text-muted" title="Chaves só mudam nas variáveis do servidor">{x.state === 'none' ? 'Ligar indisponível' : 'Gerenciar no servidor'}</span></td>
          </tr>))}</tbody></table>
      <div className="flex gap-3 rounded-xl bg-[#EAE3D4] px-5 py-4 text-sm"><Info size={18} aria-hidden className="mt-0.5 shrink-0 text-muted" /><div><strong>Nenhuma chave aparece aqui</strong><p className="m-0 text-muted">As chaves ficam só nas variáveis do servidor. Esta tela mostra apenas se cada uma está configurada.</p></div></div>
    </div>
  );
}

// ---------- 10 · Segurança e LGPD (Figma 4534:7562) ----------
const LGPD_PT: Record<string, string> = { acesso: 'Cópia dos dados', correcao: 'Correção', exclusao: 'Exclusão ou anonimização', portabilidade: 'Portabilidade', revogacao: 'Revogação de consentimento', compartilhamento: 'Com quem compartilhamos' };
export function SecurityLgpd() {
  const r = useQuery({ queryKey: ['admin', 'security'], queryFn: () => api<{ requests: { id: string; protocol: string; name: string; kind: string; status: string; created_at: string; has_account: number }[]; loginFailures7: number; team: number; events: { action: string; created_at: string; actor: string | null }[] }>('/admin/security') });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const d = r.data;
  const due = (iso: string) => new Date(Date.parse(iso) + 15 * 86_400_000).toISOString();
  const open = d.requests.filter((x) => !['respondida', 'encerrada'].includes(x.status));
  const soonest = open.map((x) => due(x.created_at)).sort()[0];
  const kpi: [string, string, string][] = [['Pedidos LGPD abertos', String(open.length), soonest ? `prazo mais curto: ${ddmm(soonest)}` : 'nenhum em aberto'], ['Logins com falha', int(d.loginFailures7), 'últimos 7 dias'], ['Equipe com 2 fatores', `0 de ${d.team}`, '2 fatores ainda não existe'], ['Último backup verificado', '[PENDENTE]', 'depende do banco gerenciado']];
  return (
    <div className="grid gap-8">
      <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">{kpi.map(([l, v, sub]) => <div key={l} className="grid gap-1 border-t border-ink pt-3"><span className="text-sm text-muted">{l}</span><strong className="font-serif text-[32px] leading-none font-medium">{v}</strong><span className="text-xs text-muted">{sub}</span></div>)}</div>
      <section className="grid gap-3"><div className="flex items-end justify-between border-b border-ink pb-2"><h3 className="m-0 font-serif text-[22px] font-semibold">Pedidos de titulares</h3><span className="text-xs text-muted">LGPD art. 18 · prazo de referência 15 dias</span></div>
        <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Protocolo', 'Titular', 'Pedido', 'Recebido', 'Prazo', 'Estado'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
          <tbody>{d.requests.map((x) => <tr key={x.id} className="border-b border-line"><td className="py-3 pr-4"><Link to={`/admin/solicitacoes/${x.id}`} className="text-ink">{x.protocol}</Link></td><td className="py-3 pr-4"><strong>{x.name}</strong><p className="m-0 text-xs text-muted">{x.has_account ? 'com conta' : 'sem conta'}</p></td><td className="py-3 pr-4">{LGPD_PT[x.kind] ?? x.kind}</td><td className="py-3 pr-4 text-muted">{ddmm(x.created_at)}</td><td className="py-3 pr-4">{ddmm(due(x.created_at))}</td><td className="py-3 text-muted">{x.status.replace('_', ' ')}</td></tr>)}
            {!d.requests.length && <tr><td colSpan={6} className="py-10 text-center text-muted">Nenhum pedido de titular.</td></tr>}</tbody></table></section>
      <div className="grid gap-8 lg:grid-cols-2">
        <section className="grid content-start gap-3"><div className="flex items-end justify-between border-b border-ink pb-2"><h3 className="m-0 font-serif text-[22px] font-semibold">Eventos de segurança</h3><Link to="/admin/auditoria" className="text-sm font-medium text-primary no-underline">Ver auditoria →</Link></div>
          <ol className="m-0 grid list-none p-0">{d.events.map((e, i) => <li key={i} className="flex gap-4 border-b border-line py-3 text-sm"><span className="w-28 shrink-0 text-muted">{fmtDateTime(e.created_at)}</span><span>{e.action} <span className="text-muted">· {e.actor ?? 'Sistema'}</span></span></li>)}
            {!d.events.length && <li className="py-6 text-center text-sm text-muted">Sem eventos.</li>}</ol></section>
        <section className="grid content-start gap-3"><h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">Políticas</h3>
          {([['2 fatores obrigatório para a equipe', 'Ainda não implementado', false], ['Sessão expira', 'Configurado no servidor (SESSION_DAYS)', true], ['Restringir painel a IPs aprovados', 'Ainda não implementado', false], ['Mascarar e-mail em listas', 'Ligado na lista de usuários', true]] as const).map(([t, sub, on]) => <div key={t} className="flex items-center justify-between gap-3 border-b border-line py-3 text-sm"><div><strong>{t}</strong><p className="m-0 text-xs text-muted">{sub}</p></div><span aria-label={on ? 'ligado' : 'desligado'} className={`h-5 w-9 rounded-full p-0.5 ${on ? 'bg-success' : 'bg-[#C8BEAA]'}`}><span className={`block size-4 rounded-full bg-white ${on ? 'translate-x-4' : ''}`} /></span></div>)}</section>
      </div>
    </div>
  );
}

// ---------- 08 · Analytics de produto (Figma 4641:14695) ----------
type AnalyticsDto = { visitors: number; home: number; pages: { path: string; n: number }[]; users: number; signups: number; opened: number; completed: number; subscribed: number; active7: number; cohorts: { cohort: string; size: number; cells: number[] }[] };
const pctTxt = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1).replace('.', ',')}%` : '—');
export function Analytics() {
  const [tab, setTab] = useState('Funis');
  const r = useQuery({ queryKey: ['admin', 'analytics'], queryFn: () => api<AnalyticsDto>('/admin/analytics') });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const d = r.data;
  const kpi: [string, string, string][] = [['Visitantes únicos', d.visitors.toLocaleString('pt-BR'), 'por dia, somados em 30 dias'], ['Cadastros', d.signups.toLocaleString('pt-BR'), 'últimos 30 dias'], ['Grátis → Pro', pctTxt(d.subscribed, d.signups), `${d.subscribed} de ${d.signups}`], ['Leitores ativos 7 dias', d.active7.toLocaleString('pt-BR'), `${pctTxt(d.active7, d.users)} da base`]];
  const steps: [string, number | null][] = [['Visitou a capa', d.home], ['Criou conta', d.signups], ['Abriu um estudo', d.opened], ['Leu até o fim', d.completed], ['Assinou', d.subscribed]];
  const top = Math.max(1, ...steps.map(([, v]) => v ?? 0));
  const mes = (m: string) => new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`));
  return (
    <div className="grid gap-8">
      <div className="flex gap-6 border-b border-line text-sm">{['Funis', 'Retenção', 'Páginas'].map((t) => { const ok = true; return <button key={t} type="button" disabled={!ok} title={ok ? undefined : 'Sem medição de eventos anônimos ainda'} onClick={() => setTab(t)} className={`-mb-px border-b-2 pb-2 ${tab === t ? 'border-[#7A1E2C] font-medium' : 'border-transparent text-muted'} disabled:opacity-50`}>{t}</button>; })}</div>
      <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">{kpi.map(([l, v, sub]) => <div key={l} className="grid gap-1 border-t border-ink pt-3"><span className="text-sm text-muted">{l}</span><strong className="font-serif text-[32px] leading-none font-medium">{v}</strong><span className="text-xs text-muted">{sub}</span></div>)}</div>
      {tab === 'Funis' && <section className="grid gap-3"><h3 className="m-0 flex justify-between border-b border-ink pb-2 font-serif text-[22px] font-semibold">Funil: da capa à assinatura<span className="font-sans text-xs font-normal text-muted">30 dias · leitores logados</span></h3>
        {steps.map(([l, v]) => <div key={l} className="grid grid-cols-[140px_1fr_64px_96px] items-center gap-4 border-b border-line py-3 text-sm"><span>{l}</span><div className="h-2 rounded-full bg-[#EAE3D4]">{v !== null && <div className="h-2 rounded-full bg-[#C9BFAA]" style={{ width: `${(v / top) * 100}%` }} />}</div><strong className="text-right tabular-nums">{v === null ? '—' : v.toLocaleString('pt-BR')}</strong><span className="text-muted tabular-nums">{v === null ? 'sem medição' : pctTxt(v, top)}</span></div>)}
        <p className="m-0 text-xs text-muted">Visitas contadas sem cookie e sem IP: um identificador aleatório por aba, misturado com o dia.</p></section>}
      {tab === 'Páginas' && <section className="grid gap-3"><h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">Páginas mais visitadas</h3>{d.pages.length ? <Dl rows={d.pages.map((p) => [p.path, `${p.n} visita(s)`])} /> : <Nada>Nenhuma visita registrada ainda.</Nada>}</section>}
      {tab === 'Retenção' || tab === 'Funis' ? <section className="grid gap-3"><h3 className="m-0 flex justify-between border-b border-ink pb-2 font-serif text-[22px] font-semibold">Retenção por coorte de cadastro<span className="font-sans text-xs font-normal text-muted">% que voltou a ler</span></h3>
        {d.cohorts.length === 0 ? <Nada>Sem cadastros nos últimos 6 meses.</Nada> : <table className="text-sm"><thead><tr className="text-left text-xs text-muted"><th className="py-2 pr-4 font-medium">Coorte</th>{Array.from({ length: 6 }, (_, k) => <th key={k} className="py-2 pr-1 font-medium">Mês {k}</th>)}</tr></thead>
          <tbody>{d.cohorts.map((c) => <tr key={c.cohort}><td className="py-1 pr-4 font-medium">{mes(c.cohort)} <span className="text-xs text-muted">({c.size})</span></td>{c.cells.slice(0, 6).map((v, k) => <td key={k} className="py-1 pr-1"><span className="block w-14 rounded px-2 py-1.5 text-xs" style={{ background: `rgba(122,30,44,${0.12 + (v / 100) * 0.78})`, color: v > 50 ? '#fff' : undefined }}>{v}%</span></td>)}</tr>)}</tbody></table>}
      </section> : null}
    </div>
  );
}

// ---------- 11 · Configurações gerais (Figma 4546:7850) ----------
type SettingsDto = { brand: string; timezone: string; editionHour: string; paywall: boolean; graceDays: number; aiMaxPerDay: number; emailProvider: string; sessionDays: number };
const CFG_TABS = ['Geral', 'Marca', 'E-mails', 'Documentos legais', 'Idioma e fuso', 'Limites do plano gratuito'];
export function GeneralSettings() {
  const [tab, setTab] = useState('Documentos legais');
  const r = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api<SettingsDto>('/admin/settings') });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const d = r.data;
  const rows: Record<string, [string, string][]> = {
    Geral: [['Edição diária', `${d.editionHour} (${d.timezone})`], ['Máximo de análises por dia', String(d.aiMaxPerDay)], ['Duração da sessão', `${d.sessionDays} dias`]],
    Marca: [['Nome', d.brand], ['Logo', 'Bloco IN/DI vetorial (artefato Indi — Branding)'], ['Cores', 'vinho #7A1E2C, papel #F4EFE3, tinta #1C1A17']],
    'E-mails': [['Envio de e-mail de acesso', d.emailProvider === 'console' ? 'console (sem envio real)' : d.emailProvider], ['Remetente', 'configurado no servidor']],
    'Idioma e fuso': [['Idioma', 'Português do Brasil'], ['Fuso', d.timezone], ['Datas no banco', 'UTC']],
    'Limites do plano gratuito': [['Paywall', d.paywall ? 'ligado' : 'desligado'], ['Carência após falha de pagamento', `${d.graceDays} dias`], ['Estudos grátis por mês', '[PENDENTE]']],
  };
  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap gap-6 border-b border-line text-sm">{CFG_TABS.map((t) => <button key={t} type="button" onClick={() => setTab(t)} className={`-mb-px border-b-2 pb-2 ${tab === t ? 'border-[#7A1E2C] font-medium' : 'border-transparent text-muted'}`}>{t}</button>)}</div>
      {tab === 'Documentos legais' ? <LegalDocs /> : <section className="grid gap-3"><h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">{tab}</h3><Dl rows={rows[tab] ?? []} /><p className="m-0 text-xs text-muted">Valores lidos da configuração do servidor. Alterar exige mudar a variável e publicar de novo.</p></section>}
    </div>
  );
}

// + Nova campanha: cria um cupom de desconto que o checkout já aceita.
function NewCampaign() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ code: '', reais: '10', duration: 'forever' as 'forever' | 'once', validUntil: '' });
  const m = useMutation({
    mutationFn: () => api('/admin/coupons', { method: 'POST', body: { code: f.code.trim().toUpperCase(), discountCents: Math.round(Number(f.reais.replace(',', '.')) * 100), duration: f.duration, validUntil: f.validUntil || null } }),
    onSuccess: () => { setOpen(false); setF({ code: '', reais: '10', duration: 'forever', validUntil: '' }); toast('Campanha criada.'); void qc.invalidateQueries({ queryKey: ['admin'] }); },
  });
  return <>
    <button type="button" className="btn btn-primary font-sans text-sm" onClick={() => setOpen(true)}>+ Nova campanha</button>
    {open && <Drawer title="Nova campanha" onClose={() => setOpen(false)}>
      <form className="grid gap-4 font-sans text-base font-normal" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <label className="grid gap-1 text-sm font-semibold">Código do cupom<input className="input !min-h-10 font-normal uppercase" required pattern="[A-Za-z0-9]{3,20}" maxLength={20} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="EX.: RESIDENCIA" /></label>
        <label className="grid gap-1 text-sm font-semibold">Desconto por mês (R$)<input className="input !min-h-10 font-normal" required inputMode="decimal" value={f.reais} onChange={(e) => setF({ ...f, reais: e.target.value })} /></label>
        <fieldset className="m-0 grid gap-1 border-0 p-0 text-sm"><legend className="mb-1 font-semibold">Duração</legend>
          <label className="flex items-center gap-2"><input type="radio" name="dur" className="accent-[#7A1E2C]" checked={f.duration === 'forever'} onChange={() => setF({ ...f, duration: 'forever' })} />Enquanto a assinatura durar</label>
          <label className="flex items-center gap-2"><input type="radio" name="dur" className="accent-[#7A1E2C]" checked={f.duration === 'once'} onChange={() => setF({ ...f, duration: 'once' })} />Só na primeira cobrança</label>
        </fieldset>
        <label className="grid gap-1 text-sm font-semibold">Válida até (opcional)<input type="date" className="input !min-h-10 font-normal" value={f.validUntil} onChange={(e) => setF({ ...f, validUntil: e.target.value })} /></label>
        {m.error && <p role="alert" className="m-0 text-sm text-danger">{(m.error as ApiError).message}</p>}
        <button className="btn btn-primary justify-self-end" disabled={m.isPending}>Criar campanha</button>
      </form>
    </Drawer>}
  </>;
}
function CouponToggle({ code, active }: { code: string; active: boolean }) {
  const qc = useQueryClient();
  const m = useMutation({ mutationFn: () => api(`/admin/coupons/${code}`, { method: 'PATCH', body: { active: !active } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }) });
  return <button type="button" className="bg-transparent text-xs font-semibold text-primary" disabled={m.isPending} onClick={() => m.mutate()}>{active ? 'Encerrar' : 'Reativar'}</button>;
}

// ---------- 08 · Marketing (Figma 4544:8195) ----------
export function Marketing() {
  const r = useQuery({ queryKey: ['admin', 'marketing'], queryFn: () => api<{ paid: number; origins: { source: string; n: number }[]; coupons: { code: string; active: number; valid_until: string | null; created_at: string; subs: number; activeSubs: number }[] }>('/admin/marketing') });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const d = r.data;
  const estado = (c: { active: number; valid_until: string | null }) => (!c.active || (c.valid_until && c.valid_until < new Date().toISOString()) ? ['Encerrada', 'bg-[#EAE3D4]'] : ['Ativa', 'bg-success-soft']);
  return (
    <div className="grid gap-8">
      <div className="grid gap-8 lg:grid-cols-2">
        <section className="grid content-start gap-3"><h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">Origem dos cadastros</h3>
          {d.origins.length ? (() => { const top = Math.max(1, ...d.origins.map((o) => o.n)); return d.origins.map((o) => <div key={o.source} className="grid grid-cols-[160px_1fr_48px] items-center gap-3 border-b border-line py-2 text-sm"><span>{o.source}</span><div className="h-1.5 rounded-full bg-[#EAE3D4]"><div className="h-1.5 rounded-full bg-[#7A1E2C]" style={{ width: `${(o.n / top) * 100}%` }} /></div><strong className="text-right tabular-nums">{o.n}</strong></div>); })() : <Nada>Nenhum cadastro nos últimos 30 dias.</Nada>}
          <p className="m-0 text-xs text-muted">Últimos 30 dias. Origem vem do link (utm_source) ou do site de onde a pessoa chegou; contas antigas aparecem como "não informado".</p></section>
        <section className="grid content-start gap-3"><h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">Custo de aquisição</h3>
          <Dl rows={[['Investimento em mídia', '[PENDENTE · informar no parâmetro]'], ['Assinaturas pagas', d.paid.toLocaleString('pt-BR')], ['Custo por assinante', 'não calculado sem investimento']]} />
          <p className="m-0 text-xs text-muted">Não estimamos gasto. O valor entra quando o marketing registrar o investimento real.</p></section>
      </div>
      <section className="grid gap-3"><h3 className="m-0 flex items-center justify-between border-b border-ink pb-2 font-serif text-[22px] font-semibold">Campanhas<NewCampaign /></h3>
        {d.coupons.length === 0 ? <Nada>Nenhum cupom criado.</Nada> : <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Campanha', 'Canal', 'Período', 'Assinaturas', 'Ativas', 'Estado'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
          <tbody>{d.coupons.map((c) => { const [e, cls] = estado(c); return <tr key={c.code} className="border-b border-line"><td className="py-3 pr-4"><strong className="block">{c.code}</strong><span className="text-xs text-muted">cupom {c.code}</span></td><td className="py-3 pr-4 text-muted">—</td><td className="py-3 pr-4">{fmtDateTime(c.created_at).split(' ')[0]}{c.valid_until ? ` – ${fmtDateTime(c.valid_until).split(' ')[0]}` : ''}</td><td className="py-3 pr-4 tabular-nums">{c.subs}</td><td className="py-3 pr-4 tabular-nums">{c.activeSubs}</td><td className="py-3"><span className="flex items-center gap-3"><span className={`rounded-full px-2 py-0.5 text-xs ${cls}`}>{e}</span><CouponToggle code={c.code} active={!!c.active} /></span></td></tr>; })}</tbody></table>}
      </section>
    </div>
  );
}

// ---------- 08 · Newsletter e notificações (Figma 4544:8862) ----------
export function Newsletter() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('Edição do dia');
  const [aud, setAud] = useState<'all' | 'pro'>('all');
  const [confirm, setConfirm] = useState('');
  const [subj, setSubj] = useState<string | null>(null);
  const r = useQuery({ queryKey: ['admin', 'newsletter'], queryFn: () => api<{ edition: { edition_date: string; number: number; status: string } | null; items: { slot: string; title: string }[]; count: number; users: number }>('/admin/newsletter') });
  const st = useQuery({ queryKey: ['admin', 'newsletter-stats'], queryFn: () => api<{ consenting: number; consentingPro: number; sends: { kind: string; subject: string; recipients: number; failed: number; created_at: string; by: string }[] }>('/admin/newsletter/stats') });
  const send = useMutation({ mutationFn: (kind: 'test' | 'real') => api<{ recipients: number; failed: number }>('/admin/newsletter/send', { method: 'POST', body: { kind, audience: aud, subject, confirm } }), onSuccess: (x, kind) => { setConfirm(''); qc.invalidateQueries({ queryKey: ['admin', 'newsletter-stats'] }); toast(kind === 'test' ? 'Teste enviado para o seu e-mail' : `Enviada para ${x.recipients} pessoa(s)${x.failed ? `, ${x.failed} falharam` : ''}`); }, onError: (e) => toast((e as Error).message, { error: true }) });
  if (r.isLoading || st.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const d = r.data;
  const S = st.data;
  const head = d.items[0];
  const auto = head ? `${head.title.slice(0, 40)}${d.count > 1 ? ` e mais ${d.count - 1} estudos` : ''}` : '';
  const subject = (subj ?? auto).slice(0, 60);
  const published = d.edition?.status === 'published';
  return (
    <div className="grid gap-8">
      <div className="flex gap-6 border-b border-line text-sm">{['Edição do dia', 'Histórico de envios'].map((t) => <button key={t} type="button" onClick={() => setTab(t)} className={`-mb-px border-b-2 pb-2 ${tab === t ? 'border-[#7A1E2C] font-medium' : 'border-transparent text-muted'}`}>{t}</button>)}</div>
      {tab === 'Histórico de envios' ? (S?.sends.length ? <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Quando', 'Tipo', 'Assunto', 'Destinatários', 'Falhas', 'Por'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead><tbody>{S.sends.map((x, i) => <tr key={i} className="border-b border-line"><td className="py-2 pr-4">{fmtDateTime(x.created_at)}</td><td className="py-2 pr-4">{x.kind === 'test' ? 'Teste' : 'Envio'}</td><td className="py-2 pr-4">{x.subject}</td><td className="py-2 pr-4 tabular-nums">{x.recipients}</td><td className="py-2 pr-4 tabular-nums">{x.failed}</td><td className="py-2">{x.by}</td></tr>)}</tbody></table> : <Nada>Nenhum envio feito.</Nada>)
      : !d.edition ? <Nada>Nenhuma edição composta ainda.</Nada> :
        <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
          <div className="grid content-start gap-6">
            {!published && <div className="rounded-xl bg-[#F6EACD] px-5 py-4 text-sm"><strong className="text-[#7C4E06]">A edição mais recente ainda não foi publicada</strong><p className="m-0">Só edição publicada (revisada por editor) pode ser enviada.</p></div>}
            <label className="grid gap-1 text-sm">Assunto<input className="input" value={subject} maxLength={60} onChange={(e) => setSubj(e.target.value)} /><span className="text-xs text-muted">{subject.length} de 60 caracteres</span></label>
            <section className="grid gap-3"><h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">Público</h3>
              {([['all', 'Assinantes e gratuitos com consentimento', S?.consenting ?? 0], ['pro', 'Só assinantes com consentimento', S?.consentingPro ?? 0]] as const).map(([k, l, n]) => <label key={k} className="flex items-start gap-2 text-sm"><input type="radio" name="pub" className="mt-1 accent-[#7A1E2C]" checked={aud === k} onChange={() => setAud(k)} /><span><span className="block">{l}</span><span className="text-xs text-muted">{n.toLocaleString('pt-BR')} pessoa(s)</span></span></label>)}
              <p className="m-0 text-xs text-muted">Quem não deu consentimento de e-mail nunca recebe, mesmo se o filtro incluir. O leitor liga ou desliga em Configurações da conta.</p></section>
            <div className="flex flex-wrap items-end gap-3"><button type="button" className="btn" disabled={!published || subject.length < 5 || send.isPending} onClick={() => send.mutate('test')}>Enviar teste para mim</button>
              <label className="grid gap-1 text-xs">Digite ENVIAR para o envio real<input className="input !min-h-9 w-32" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
              <button type="button" className="btn btn-primary" disabled={!published || confirm !== 'ENVIAR' || subject.length < 5 || send.isPending} onClick={() => send.mutate('real')}>Enviar agora</button></div>
          </div>
          <aside className="grid content-start gap-3 rounded-xl border border-line bg-white p-5 text-sm"><strong className="font-serif text-lg">Index Discovery</strong><span className="text-xs text-muted">Edição nº {d.edition.number} · {d.edition.edition_date} · {d.count} estudos</span>
            {head && <p className="m-0 font-serif text-xl font-semibold">{head.title}</p>}
            {d.items.slice(1).map((i) => <p key={i.title} className="m-0 border-t border-line pt-2 font-medium">{i.title}</p>)}
            <p className="m-0 text-xs text-muted">Você recebe porque aceitou receber e-mails.</p></aside>
        </div>}
    </div>
  );
}

// ---------- 10 · Matriz de permissões (Figma 4534:6613). Espelha as regras do servidor (requireRole); não é editável. ----------
const PERMS: [string, string, boolean][] = [
  ['Biblioteca de artigos', 'ver · editar', true], ['Aprovar publicação', 'crítica', true], ['Integridade científica', 'ver · nota pública', true],
  ['Moderar comentários', 'editar', true], ['Responder suporte', 'editar', true], ['Usuários · dados pessoais', 'ver (e-mail mascarado)', false],
  ['Suspender ou mudar papel de conta', 'crítica', false], ['Visão financeira', 'ver', false], ['Planos e cupons', 'editar', false],
  ['Feature flags', 'crítica', false], ['Integrações', 'ver estado', false], ['Configurações gerais', 'ver', false],
];
export function PermissionMatrix() {
  const box = (on: boolean) => <span aria-label={on ? 'Acesso total' : 'Sem acesso'} className={`inline-block size-4 rounded border ${on ? 'border-[#7A1E2C] bg-[#7A1E2C]' : 'border-[#C8BEAA]'}`} />;
  return (
    <div className="grid gap-4">
      <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted"><th className="py-2 pr-4 font-medium">Permissão</th>{['Administrador', 'Editor', 'Leitor'].map((h) => <th key={h} className="py-2 text-center font-medium">{h}</th>)}</tr></thead>
        <tbody>{PERMS.map(([p, sub, ed]) => <tr key={p} className="border-b border-line"><td className="py-3 pr-4"><strong className="block">{p}</strong><span className="text-xs text-muted">{sub}</span></td><td className="text-center">{box(true)}</td><td className="text-center">{box(ed)}</td><td className="text-center">{box(false)}</td></tr>)}</tbody></table>
      <div className="flex gap-6 text-xs text-muted"><span className="flex items-center gap-2">{box(true)} Acesso total</span><span className="flex items-center gap-2">{box(false)} Sem acesso</span></div>
      <div className="rounded-xl bg-[#EAE3D4] px-5 py-4 text-sm"><strong>A matriz mostra as regras atuais do servidor</strong><p className="m-0 text-muted">O acesso vem de três papéis (administrador, editor e leitor). A função na equipe (editor-chefe, revisor, suporte, financeiro, marketing) é definida na aba Papéis e organiza o trabalho; quem precisa de área de administrador recebe o papel administrador. Toda mudança fica na auditoria.</p></div>
    </div>
  );
}
export function TeamTabs({ people }: { people: React.ReactNode }) {
  const [tab, setTab] = useState('Pessoas');
  return (
    <div className="grid gap-6">
      <div className="flex gap-6 border-b border-line text-sm">{['Pessoas', 'Papéis', 'Matriz de permissões'].map((t) => { const ok = true; return <button key={t} type="button" disabled={!ok} title={ok ? undefined : 'Ainda não implementado no servidor'} onClick={() => setTab(t)} className={`-mb-px border-b-2 pb-2 ${tab === t ? 'border-[#7A1E2C] font-medium' : 'border-transparent text-muted'} disabled:opacity-50`}>{t}</button>; })}</div>
      {tab === 'Pessoas' ? people : tab === 'Papéis' ? <StaffFunctions /> : <PermissionMatrix />}
    </div>
  );
}

function AuditDetail({ x, onClose, onRelated }: { x: { action: string; target_type: string | null; target_id: string | null; detail: string; created_at: string; actor: string | null }; onClose: () => void; onRelated: (t: string) => void }) {
  let det: Record<string, unknown> = {};
  try { det = JSON.parse(x.detail) as Record<string, unknown>; } catch { /* detalhe fora do formato: mostra vazio */ }
  const entries = Object.entries(det);
  return (
    <Drawer title={x.action} onClose={onClose}>
      <div className="grid gap-5 text-sm">
        <span className="text-xs text-muted">{fmtDateTime(x.created_at)} (UTC−3)</span>
        <Dl rows={[['Pessoa', x.actor ?? 'Sistema'], ['Área', AREA_PT[x.action.split('.')[0] ?? ''] ?? x.action.split('.')[0]], ['Alvo', [x.target_type, x.target_id].filter(Boolean).join(' · ') || '—'], ['Origem', 'sem dados (IP e navegador não são guardados)']]} />
        <section className="grid gap-2"><h4 className="m-0 font-serif text-lg font-semibold">Detalhe registrado</h4>
          {entries.length ? <div className="rounded-lg border border-line bg-white/60 font-mono text-xs">{entries.map(([k, v]) => <div key={k} className="border-b border-line px-3 py-2 last:border-0">{k}: {typeof v === 'string' ? v : JSON.stringify(v)}</div>)}</div> : <Nada>Sem detalhe registrado.</Nada>}</section>
        <div className="flex justify-end gap-2">{x.target_id && <button type="button" className="btn" onClick={() => onRelated(x.target_id!)}>Ver registros relacionados</button>}</div>
      </div>
    </Drawer>
  );
}

// ---------- 05 · Abas do perfil do usuário (Figma 4634:13273 a 4636:14397) ----------
const ACCT_TABS = ['Visão geral', 'Atividade', 'Leitura', 'Comentários', 'Suporte', 'Pagamentos', 'Privacidade e LGPD', 'Notas internas'];
function AcctTab({ tab, d }: { tab: string; d: AcctDetail }) {
  const list = (rows: { when: string; text: React.ReactNode; tag: string }[], empty: string) => rows.length
    ? <ol className="m-0 grid list-none p-0">{rows.map((x, i) => <li key={i} className="flex items-center gap-4 border-b border-line py-3 text-sm"><span className="w-32 shrink-0 text-muted">{fmtDateTime(x.when)}</span><span className="flex-1">{x.text}</span><span className="rounded-full bg-[#EAE3D4] px-2 py-0.5 text-xs">{x.tag}</span></li>)}</ol>
    : <Nada>{empty}</Nada>;
  const reads = d.reads.map((r) => ({ when: r.created_at, text: `${r.kind === 'complete' ? 'Leu até o fim' : 'Abriu'}: ${r.title}`, tag: 'Leitura' }));
  const body =
    tab === 'Atividade' ? list([...reads, ...d.timeline.map((t) => ({ when: t.created_at, text: AUDIT_PT[t.action] ?? t.action, tag: 'Conta' })), ...d.tickets.map((t) => ({ when: t.created_at, text: `Abriu o chamado ${t.protocol}`, tag: 'Suporte' }))].sort((a, b) => b.when.localeCompare(a.when)).slice(0, 40), 'Nenhuma atividade registrada.')
    : tab === 'Leitura' ? list(reads, 'Nenhuma leitura registrada.')
    : tab === 'Comentários' ? list(d.comments.map((c) => ({ when: c.created_at, text: <><span className="block">{c.body}</span><span className="text-xs text-muted">em {c.title}</span></>, tag: c.status })), 'Nenhum comentário.')
    : tab === 'Suporte' ? list(d.tickets.map((t) => ({ when: t.created_at, text: <Link to={`/admin/solicitacoes`} className="text-ink">{t.protocol} · {t.subject}</Link>, tag: t.status.replace('_', ' ') })), 'Nenhum chamado.')
    : tab === 'Pagamentos' ? <Nada>Sem dados: os eventos do gateway (modo de teste) não são ligados à conta nesta tela. Veja em Transações.</Nada>
    : tab === 'Privacidade e LGPD' ? <Privacy d={d} />
    : <InternalNotes id={d.user.id} />;
  return <section className="grid gap-3"><h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">{tab}</h3>{body}{tab === 'Atividade' && <p className="m-0 text-xs text-muted">Não registramos IP nem localização.</p>}</section>;
}

// ---------- 03 · Detalhe da fonte (Figma 4536:6980, 4638:14081 a 4638:14863) ----------
type SourceDetailDto = { source: { slug: string; name: string; kind: string; status: string; enabled: number; official_url: string; license_notes: string | null; last_success_at: string | null; last_error: string | null; rate_limit_per_sec: number | null }; month: number; total: number; runs: { created_at: string; updated_at: string; status: string; type: string; last_error: string | null }[]; ingestion: { started_at: string; finished_at: string | null; status: string; found: number; inserted: number; duplicates: number; error: string | null }[]; history: { action: string; created_at: string; actor: string }[] };
export function SourceDetail({ slug }: { slug: string }) {
  const [tab, setTab] = useState('Visão geral');
  const [only, setOnly] = useState(false);
  const r = useQuery({ queryKey: ['admin', 'source', slug], queryFn: () => api<SourceDetailDto>(`/admin/sources/${slug}`) });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const { source: s, runs } = r.data;
  const failed = runs.filter((x) => x.status === 'failed' || x.status === 'blocked');
  const shown = only ? failed : runs;
  const dur = (a: string, b: string) => { const sec = Math.round((Date.parse(b) - Date.parse(a)) / 1000); return sec > 0 && sec < 3600 ? `${sec} s` : '—'; };
  return (
    <div className="grid gap-6">
      <div className="grid gap-1"><Link to="/admin/fontes" className="text-sm text-muted no-underline hover:text-ink">← Fontes</Link><h2 className="m-0 font-serif text-[28px] font-semibold">{s.name}</h2><p className="m-0 text-sm text-muted">{s.kind} · {r.data.month} estudos neste mês · {s.enabled ? 'coleta ativa' : 'pausada'}</p></div>
      <div className="flex flex-wrap gap-6 border-b border-line text-sm">{['Visão geral', 'Indicadores e classificação', 'Regras de elegibilidade', 'Execuções', 'Histórico'].map((t) => <button key={t} type="button" onClick={() => setTab(t)} className={`-mb-px border-b-2 pb-2 ${tab === t ? 'border-[#7A1E2C] font-medium' : 'border-transparent text-muted'}`}>{t}{t === 'Execuções' && <span className="ml-1 text-xs text-primary">{runs.length}</span>}</button>)}</div>
      {tab === 'Visão geral' && <Dl rows={[['Endereço oficial', s.official_url], ['Situação', s.status], ['Último sucesso', s.last_success_at ? fmtDateTime(s.last_success_at) : null], ['Último erro', s.last_error], ['Limite de requisições', s.rate_limit_per_sec ? `${s.rate_limit_per_sec}/s` : null], ['Estudos no total', r.data.total], ['Licença e uso', s.license_notes]]} />}
      {tab === 'Indicadores e classificação' && <Dl rows={[['JCR', '[PENDENTE]'], ['SJR', '[PENDENTE]']]} />}
      {tab === 'Regras de elegibilidade' && <><Dl rows={[['Idade máxima para análise', 'definida no servidor (ANALYZE_MAX_AGE_DAYS)'], ['Tipos de estudo priorizados', 'ensaios e revisões sistemáticas primeiro'], ['Regras por fonte', '[PENDENTE] · não editáveis por aqui']]} /><p className="m-0 text-xs text-muted">As regras valem para todas as fontes e ficam no código do servidor.</p></>}
      {tab === 'Execuções' && <section className="grid gap-3"><h3 className="m-0 flex items-center justify-between border-b border-ink pb-2 font-serif text-[22px] font-semibold">Execuções<span className="flex gap-1 font-sans text-xs font-normal"><button type="button" className={`rounded px-2 py-1 ${!only ? 'bg-white font-medium' : 'text-muted'}`} onClick={() => setOnly(false)}>Todas {runs.length}</button><button type="button" className={`rounded px-2 py-1 ${only ? 'bg-white font-medium' : 'text-muted'}`} onClick={() => setOnly(true)}>Com falha {failed.length}</button></span></h3>
        {shown.length ? <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Início', 'Tipo', 'Duração', 'Resultado'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
          <tbody>{shown.map((x, i) => <tr key={i} className="border-b border-line"><td className="py-2 pr-4">{fmtDateTime(x.created_at)}</td><td className="py-2 pr-4 text-muted">{x.type}</td><td className="py-2 pr-4 tabular-nums">{x.status === 'completed' ? dur(x.created_at, x.updated_at) : '—'}</td><td className="py-2" title={x.last_error ?? undefined}><span className={`rounded-full px-2 py-0.5 text-xs ${x.status === 'completed' ? 'bg-success-soft' : x.status === 'failed' || x.status === 'blocked' ? 'bg-primary-soft text-primary' : 'bg-[#EAE3D4]'}`}>{x.status === 'completed' ? 'Ok' : x.status}</span></td></tr>)}</tbody></table> : <Nada>Nenhuma execução registrada.</Nada>}
        {r.data.ingestion.length > 0 && <><h4 className="m-0 mt-4 font-serif text-lg font-semibold">Coletas por tema</h4><table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Início', 'Duração', 'Encontrados', 'Novos', 'Duplicados', 'Resultado'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
          <tbody>{r.data.ingestion.filter((x) => !only || x.status === 'failed').map((x, i) => <tr key={i} className="border-b border-line"><td className="py-2 pr-4">{fmtDateTime(x.started_at)}</td><td className="py-2 pr-4 tabular-nums">{x.finished_at ? dur(x.started_at, x.finished_at) : '—'}</td><td className="py-2 pr-4 tabular-nums">{x.found}</td><td className="py-2 pr-4 tabular-nums">{x.inserted}</td><td className="py-2 pr-4 tabular-nums">{x.duplicates}</td><td className="py-2" title={x.error ?? undefined}><span className={`rounded-full px-2 py-0.5 text-xs ${x.status === 'completed' ? 'bg-success-soft' : x.status === 'failed' ? 'bg-primary-soft text-primary' : 'bg-[#EAE3D4]'}`}>{x.status === 'completed' ? (x.inserted ? 'Ok' : 'Ok · nada novo') : x.status}</span></td></tr>)}</tbody></table></>}</section>}
      {tab === 'Histórico' && (r.data.history.length ? <ol className="m-0 grid list-none p-0">{r.data.history.map((h, i) => <li key={i} className="flex gap-4 border-b border-line py-3 text-sm"><span className="w-32 shrink-0 text-muted">{fmtDateTime(h.created_at)}</span><span>{h.action} <span className="text-muted">· {h.actor}</span></span></li>)}</ol> : <Nada>Nenhuma mudança registrada na auditoria.</Nada>)}
    </div>
  );
}

// ---------- 03 · IA: Prompts, Histórico e Qualidade (Figma 4638:15080 a 4638:15845) ----------
type AiDetailDto = { prompts: { task: string; prompt_version: string | null; calls: number; last: string; cost_usd: number | null }[]; history: { created_at: string; task: string; model: string; prompt_version: string | null; input_tokens: number; output_tokens: number; cost_usd: number | null; status: string; title: string | null }[]; quality: { status: string; n: number }[]; scores: { score: number; n: number }[] };
const usd = (v: number | null) => (v == null ? '—' : `US$ ${v.toFixed(4).replace('.', ',')}`);
export function AiTabs({ costs }: { costs: React.ReactNode }) {
  const [tab, setTab] = useState('Custos');
  const r = useQuery({ queryKey: ['admin', 'ai-detail'], queryFn: () => api<AiDetailDto>('/admin/ai-detail'), enabled: tab !== 'Custos' });
  const th = (h: string[]) => <thead><tr className="border-b border-line text-left text-xs text-muted">{h.map((x) => <th key={x} className="py-2 pr-4 font-medium">{x}</th>)}</tr></thead>;
  const body = () => {
    if (r.isLoading) return <Loading />;
    if (r.error || !r.data) return <ErrorState error={r.error} />;
    const d = r.data;
    if (tab === 'Prompts') return d.prompts.length ? <><table className="w-full text-sm">{th(['Tarefa', 'Versão', 'Chamadas', 'Último uso', 'Custo estimado'])}<tbody>{d.prompts.map((p, i) => <tr key={i} className="border-b border-line"><td className="py-2 pr-4 font-medium">{p.task}</td><td className="py-2 pr-4 font-mono text-xs">{p.prompt_version ?? '—'}</td><td className="py-2 pr-4 tabular-nums">{p.calls}</td><td className="py-2 pr-4">{fmtDateTime(p.last)}</td><td className="py-2 tabular-nums">{usd(p.cost_usd)}</td></tr>)}</tbody></table><p className="m-0 text-xs text-muted">Prompts ficam versionados no código do servidor; mudar um exige nova versão. Edição por aqui não existe.</p></> : <Nada>Nenhuma chamada de IA registrada.</Nada>;
    if (tab === 'Histórico') return d.history.length ? <table className="w-full text-sm">{th(['Quando', 'Tarefa', 'Estudo', 'Modelo', 'Tokens', 'Custo', 'Resultado'])}<tbody>{d.history.map((h, i) => <tr key={i} className="border-b border-line"><td className="py-2 pr-4 whitespace-nowrap">{fmtDateTime(h.created_at)}</td><td className="py-2 pr-4">{h.task}</td><td className="max-w-[260px] truncate py-2 pr-4" title={h.title ?? undefined}>{h.title ?? '—'}</td><td className="py-2 pr-4 text-xs text-muted">{h.model}</td><td className="py-2 pr-4 tabular-nums">{(h.input_tokens + h.output_tokens).toLocaleString('pt-BR')}</td><td className="py-2 pr-4 tabular-nums">{usd(h.cost_usd)}</td><td className="py-2">{h.status}</td></tr>)}</tbody></table> : <Nada>Nenhuma chamada registrada.</Nada>;
    const tot = d.quality.reduce((a, x) => a + x.n, 0);
    return <><Dl rows={d.quality.map((q) => [STATUS_PT[q.status] ?? q.status, `${q.n} (${tot ? Math.round((q.n / tot) * 100) : 0}%)`])} /><p className="m-0 text-xs text-muted">Situação das análises geradas.</p>
      <h4 className="m-0 font-serif text-lg font-semibold">Nota dos revisores (1 a 5)</h4>
      {d.scores.length ? <Dl rows={d.scores.map((x) => [`Nota ${x.score}`, `${x.n} revisão(ões)`])} /> : <Nada>Nenhum revisor deu nota ainda. A nota é opcional na decisão da revisão médica.</Nada>}</>;
  };
  return (
    <div className="grid gap-6">
      <div className="flex gap-6 border-b border-line text-sm">{['Custos', 'Prompts', 'Histórico', 'Qualidade'].map((t) => <button key={t} type="button" onClick={() => setTab(t)} className={`-mb-px border-b-2 pb-2 ${tab === t ? 'border-[#7A1E2C] font-medium' : 'border-transparent text-muted'}`}>{t}</button>)}</div>
      {tab === 'Custos' ? costs : body()}
    </div>
  );
}

function Privacy({ d }: { d: AcctDetail }) {
  const qc = useQueryClient();
  const [typed, setTyped] = useState('');
  const m = useMutation({ mutationFn: () => api(`/admin/users/${d.user.id}/anonymize`, { method: 'POST', body: { confirm: typed } }), onSuccess: () => { setTyped(''); qc.invalidateQueries({ queryKey: ['admin'] }); } });
  const u = d.user as AcctDetail['user'] & { email_consent?: number; email_consent_at?: string | null; anonymized_at?: string | null };
  return (
    <div className="grid gap-6">
      <Dl rows={[['Pedidos LGPD', d.tickets.filter((t) => t.category === 'privacidade').length || 'nenhum'], ['Consentimento de e-mail', u.email_consent ? `sim, desde ${fmtDateTime(String(u.email_consent_at))}` : 'não'], ['Anonimizada', u.anonymized_at ? fmtDateTime(u.anonymized_at) : 'não']]} />
      {!u.anonymized_at && <section className="grid gap-3 rounded-xl border border-line bg-white/60 p-5 text-sm">
        <strong className="font-serif text-lg">Anonimizar dados</strong>
        <p className="m-0 text-muted">Apaga e-mail, nome, perfil, foto e senha, encerra as sessões e remove o texto dos comentários. Fica o registro na auditoria. Não tem volta.</p>
        <label className="grid gap-1">Digite ANONIMIZAR para confirmar<input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} /></label>
        {m.error && <p role="alert" className="m-0 text-danger">{(m.error as Error).message}</p>}
        <div><button type="button" className="btn btn-primary" disabled={typed !== 'ANONIMIZAR' || m.isPending} onClick={() => m.mutate()}>Anonimizar conta</button></div>
      </section>}
    </div>
  );
}
function InternalNotes({ id }: { id: string }) {
  const qc = useQueryClient();
  const [body, setBody] = useState('');
  const r = useQuery({ queryKey: ['admin', 'notes', id], queryFn: () => api<{ items: { id: string; body: string; created_at: string; author: string }[] }>(`/admin/users/${id}/notes`) });
  const m = useMutation({ mutationFn: () => api(`/admin/users/${id}/notes`, { method: 'POST', body: { body } }), onSuccess: () => { setBody(''); qc.invalidateQueries({ queryKey: ['admin', 'notes', id] }); } });
  return (
    <div className="grid gap-4">
      <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim().length >= 3) m.mutate(); }}>
        <label className="grid gap-1 text-sm">Nova nota (só a equipe vê)<textarea className="input !h-24" value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} /></label>
        {m.error && <p role="alert" className="m-0 text-danger">{(m.error as Error).message}</p>}
        <div><button type="submit" className="btn btn-primary" disabled={body.trim().length < 3 || m.isPending}>Salvar nota</button></div>
      </form>
      {r.isLoading ? <Loading /> : r.data?.items.length ? <ol className="m-0 grid list-none p-0">{r.data.items.map((n) => <li key={n.id} className="grid gap-1 border-b border-line py-3 text-sm"><span className="text-xs text-muted">{fmtDateTime(n.created_at)} · {n.author}</span><span className="whitespace-pre-wrap">{n.body}</span></li>)}</ol> : <Nada>Nenhuma nota interna.</Nada>}
    </div>
  );
}

// ---------- 11 · Documentos legais versionados (Figma 4546:7850) ----------
type LegalDoc = { id: string; kind: string; version: number; status: string; body: string; editor_reviewed: number; legal_reviewed: number; effective_on: string | null; created_at: string; published_at: string | null; accepts: number };
const LEGAL: [string, string, string][] = [['termos', 'Termos de uso', 'pede aceite no próximo acesso'], ['privacidade', 'Política de privacidade', 'LGPD · pede aceite'], ['comunidade', 'Regras da comunidade', 'comentários'], ['cookies', 'Política de cookies', 'banner do site']];
function LegalDocs() {
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['admin', 'legal'], queryFn: () => api<{ items: LegalDoc[] }>('/admin/legal') });
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');
  const inv = () => qc.invalidateQueries({ queryKey: ['admin', 'legal'] });
  const create = useMutation({ mutationFn: (kind: string) => api<{ id: string }>('/admin/legal', { method: 'POST', body: { kind, body: text } }), onSuccess: () => { setText(''); inv(); } });
  const patch = useMutation({ mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => api(`/admin/legal/${id}`, { method: 'PATCH', body }), onSuccess: inv });
  const pub = useMutation({ mutationFn: (id: string) => api(`/admin/legal/${id}/publish`, { method: 'POST', body: {} }), onSuccess: inv });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const docs = r.data.items;
  const draftAny = docs.find((d) => d.status === 'draft');
  const err = (create.error ?? patch.error ?? pub.error) as Error | null;
  const kindOpen = open ?? draftAny?.kind ?? null;
  const cur = (k: string) => docs.find((d) => d.kind === k && d.status === 'published');
  const draft = (k: string) => docs.find((d) => d.kind === k && d.status === 'draft');
  const d = kindOpen ? draft(kindOpen) : undefined;
  const prev = kindOpen ? cur(kindOpen) : undefined;
  return (
    <>
      {draftAny && <div className="rounded-xl bg-[#F6EACD] px-5 py-4 text-sm"><strong className="text-[#7C4E06]">{LEGAL.find((x) => x[0] === draftAny.kind)?.[1]} v{draftAny.version} em rascunho</strong><p className="m-0">Publicar pede aceite de novo de todos os leitores no próximo acesso (termos e privacidade). Revisão jurídica: {draftAny.legal_reviewed ? 'feita' : 'pendente'}.</p></div>}
      {err && <p role="alert" className="m-0 text-danger">{err.message}</p>}
      <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Documento', 'Versão vigente', 'Publicada em', 'Aceites', 'Rascunho', ''].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
        <tbody>{LEGAL.map(([k, n, sub]) => { const c = cur(k); const dr = draft(k); return <tr key={k} className="border-b border-line"><td className="py-3 pr-4"><strong className="block">{n}</strong><span className="text-xs text-muted">{sub}</span></td><td className="py-3 pr-4">{c ? `v${c.version}` : '—'}</td><td className="py-3 pr-4">{c?.published_at ? fmtDateTime(c.published_at).split(' ')[0] : '—'}</td><td className="py-3 pr-4 tabular-nums">{c ? (k === 'termos' || k === 'privacidade' ? c.accepts.toLocaleString('pt-BR') : 'não exige') : '—'}</td><td className="py-3 pr-4">{dr ? <span className="rounded-full bg-[#F6EACD] px-2 py-0.5 text-xs text-[#7C4E06]">v{dr.version} em revisão</span> : '—'}</td><td className="py-3 text-right"><button type="button" className="btn" onClick={() => { setOpen(k); setText(''); }}>Abrir</button></td></tr>; })}</tbody></table>
      {kindOpen && <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="grid content-start gap-3"><h3 className="m-0 border-b border-ink pb-2 font-serif text-[22px] font-semibold">{LEGAL.find((x) => x[0] === kindOpen)?.[1]} {prev ? `· v${prev.version}` : ''}{d ? ` → v${d.version}` : ''}</h3>
          {d ? <><textarea className="input !h-64 font-mono text-xs" defaultValue={d.body} key={d.id} onBlur={(e) => { if (e.target.value !== d.body) patch.mutate({ id: d.id, body: { body: e.target.value } }); }} aria-label="Texto do rascunho" />
            {prev && <details className="text-sm"><summary className="cursor-pointer">Ver comparação com a versão vigente</summary><div className="mt-2 grid gap-1 rounded-lg border border-line bg-white/60 p-3 text-xs">{lineDiff(prev.body, d.body).map(([t, l], i) => <div key={i} className={t === '-' ? 'bg-primary-soft' : t === '+' ? 'bg-success-soft' : ''}>{t} {l}</div>)}</div></details>}</>
            : <><p className="m-0 text-sm text-muted">{prev ? 'Nenhum rascunho. Escreva a nova versão abaixo.' : 'Ainda não há versão publicada. Escreva a primeira.'}</p>
              <textarea className="input !h-48" value={text} onChange={(e) => setText(e.target.value)} placeholder={prev ? prev.body.slice(0, 200) : 'Texto do documento (o jurídico revisa antes de publicar).'} aria-label="Texto da nova versão" />
              <div><button type="button" className="btn btn-primary" disabled={text.trim().length < 20 || create.isPending} onClick={() => create.mutate(kindOpen)}>Criar rascunho</button></div></>}
        </section>
        {d && <aside className="grid content-start gap-3 rounded-xl border border-line bg-white/60 p-5 text-sm"><strong>Publicar v{d.version}</strong>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#7A1E2C]" checked={!!d.editor_reviewed} onChange={(e) => patch.mutate({ id: d.id, body: { editorReviewed: e.target.checked } })} /> Revisão do editor-chefe</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#7A1E2C]" checked={!!d.legal_reviewed} onChange={(e) => patch.mutate({ id: d.id, body: { legalReviewed: e.target.checked } })} /> Revisão jurídica</label>
          <label className="grid gap-1">Data de vigência<input type="date" className="input" value={d.effective_on ?? ''} onChange={(e) => patch.mutate({ id: d.id, body: { effectiveOn: e.target.value || null } })} /></label>
          <button type="button" className="btn btn-primary" disabled={!d.editor_reviewed || !d.legal_reviewed || !d.effective_on || pub.isPending} onClick={() => pub.mutate(d.id)}>Publicar versão {d.version}</button>
          <p className="m-0 text-xs text-muted">Disponível quando os 3 itens estiverem marcados. Versão publicada não muda depois.</p></aside>}
      </div>}
    </>
  );
}
function lineDiff(a: string, b: string): ['-' | '+' | ' ', string][] {
  const A = a.split('\n'); const B = b.split('\n'); const sa = new Set(A); const sb = new Set(B);
  return [...A.filter((l) => !sb.has(l)).map((l) => ['-', l] as ['-', string]), ...B.map((l) => [sa.has(l) ? ' ' : '+', l] as [' ' | '+', string])];
}

const FN_PT: Record<string, string> = { 'editor-chefe': 'Editor-chefe', revisor: 'Revisor médico', suporte: 'Suporte', financeiro: 'Financeiro', marketing: 'Marketing' };
function StaffFunctions() {
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['admin', 'staff'], queryFn: () => api<{ items: { id: string; email: string; role: string; status: string; staff_function: string | null }[] }>('/admin/users') });
  const m = useMutation({ mutationFn: ({ id, fn }: { id: string; fn: string | null }) => api(`/admin/users/${id}/function`, { method: 'PATCH', body: { fn } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'staff'] }); toast('Função atualizada'); }, onError: (e) => toast((e as Error).message, { error: true }) });
  if (r.isLoading) return <Loading />;
  if (r.error || !r.data) return <ErrorState error={r.error} />;
  const staff = r.data.items.filter((u) => u.role !== 'reader');
  return staff.length ? (
    <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted">{['Pessoa', 'Papel de acesso', 'Função na equipe'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
      <tbody>{staff.map((u) => <tr key={u.id} className="border-b border-line"><td className="py-3 pr-4 font-medium">{u.email}</td><td className="py-3 pr-4">{u.role === 'admin' ? 'Administrador' : 'Editor'}</td>
        <td className="py-3"><select aria-label={`Função de ${u.email}`} className="input !min-h-9 !w-auto" value={u.staff_function ?? ''} onChange={(e) => m.mutate({ id: u.id, fn: e.target.value || null })}><option value="">Sem função definida</option>{Object.entries(FN_PT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td></tr>)}</tbody></table>
  ) : <Nada>Ninguém na equipe além de leitores.</Nada>;
}


type DeepRow = { id: string; status: 'ready' | 'blocked' | 'generating'; model: string | null; promptVersion: string | null; errors: string[]; updatedAt: string; slug: string; title: string; isDemo: boolean };
const DEEP_PT: Record<string, string> = { ready: 'Pronto', blocked: 'Bloqueado na conferência', generating: 'Gerando' };
/** Modo Interativo (Pro): o que a IA preparou para cada análise, o que a conferência barrou e o que está em versão antiga do prompt. */
export function Interactive({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'ready' | 'blocked' | 'stale'>('all');
  const q = useQuery({ queryKey: ['admin', 'interactive'], queryFn: () => api<{ promptVersion: string; counts: Record<string, number>; stale: number; items: DeepRow[]; usage30d: { generations: number; feedback: number; costUsd: number | null }; plan: { freeDailyReads: number; freeSaves: number } }>('/admin/interactive') });
  const reset = useMutation({ mutationFn: (id: string) => api(`/admin/interactive/${id}`, { method: 'DELETE' }), onSuccess: () => { toast('Conteúdo descartado; será gerado de novo quando um leitor Pro abrir.'); qc.invalidateQueries({ queryKey: ['admin', 'interactive'] }); } });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} />;
  const d = q.data;
  const isStale = (r: DeepRow) => r.status === 'ready' && r.promptVersion !== d.promptVersion && r.promptVersion !== 'demo';
  const rows = d.items.filter((r) => filter === 'all' || (filter === 'stale' ? isStale(r) : r.status === filter));
  const kpis: [string, string, string][] = [
    ['Prontos', String(d.counts.ready ?? 0), `prompt atual ${d.promptVersion}`],
    ['Bloqueados', String(d.counts.blocked ?? 0), 'barrados pela conferência automática'],
    ['Em versão antiga', String(d.stale), 'refeitos ao abrir, se a IA estiver ligada'],
    ['Gerações em 30 dias', String(d.usage30d.generations), d.usage30d.costUsd == null ? 'custo: sem dados' : `custo US$ ${d.usage30d.costUsd.toFixed(2)}`],
    ['Explicações avaliadas', String(d.usage30d.feedback), 'retornos do "explique com suas palavras", 30 dias'],
  ];
  return (
    <div className="grid gap-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {kpis.map(([l, v, h]) => <div key={l} className="rounded-xl border border-line bg-surface p-4"><p className="m-0 text-sm text-muted">{l}</p><p className="m-0 mt-1 font-serif text-3xl tabular-nums">{v}</p><p className="m-0 mt-1 text-xs text-muted">{h}</p></div>)}
      </div>
      <p className="m-0 text-sm text-muted">Recurso do plano Pro. O plano Grátis lê {d.plan.freeDailyReads} artigos completos por dia e salva até {d.plan.freeSaves}; quem é da equipe vê tudo.</p>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filtrar">
        {([['all', 'Todos'], ['ready', 'Prontos'], ['blocked', 'Bloqueados'], ['stale', 'Versão antiga']] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={filter === k} className={`btn h-9 ${filter === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter(k)}>{l}</button>)}
      </div>
      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line text-left text-muted"><th className="px-4 py-3 font-medium">Artigo</th><th className="px-4 py-3 font-medium">Situação</th><th className="px-4 py-3 font-medium">Modelo e prompt</th><th className="px-4 py-3 font-medium">Atualizado</th><th className="px-4 py-3" /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-line align-top last:border-0">
                <td className="px-4 py-3"><Link to={`/artigos/${r.slug}/interativo`} className="text-ink">{r.title}</Link>{r.isDemo && <span className="ml-2 text-xs text-muted">demonstração</span>}
                  {r.status === 'blocked' && r.errors.length > 0 && <ul className="m-0 mt-1 pl-4 text-xs text-danger">{r.errors.slice(0, 3).map((e) => <li key={e}>{e}</li>)}</ul>}</td>
                <td className="px-4 py-3">{DEEP_PT[r.status]}{isStale(r) && <span className="block text-xs text-muted">versão antiga</span>}</td>
                <td className="px-4 py-3 text-muted">{r.model ?? '—'}<span className="block text-xs">{r.promptVersion ?? '—'}</span></td>
                <td className="px-4 py-3 text-muted">{fmtDateTime(r.updatedAt)}</td>
                <td className="px-4 py-3 text-right">{!r.isDemo && <button type="button" className="btn btn-ghost h-9" disabled={!isAdmin || reset.isPending} title={isAdmin ? 'Apaga este conteúdo; a IA prepara outro na próxima abertura' : 'Só administradores'} onClick={() => reset.mutate(r.id)}>Gerar de novo</button>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="px-4 py-12 text-center text-muted">Nenhum conteúdo do Modo Interativo aqui.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TopicEdit({ t, onClose }: { t: TopicRow; onClose: () => void }) {
  const qc = useQueryClient();
  const [label, setLabel] = useState(t.label);
  const [enabled, setEnabled] = useState(!!t.enabled);
  const m = useMutation({
    mutationFn: () => api(`/admin/topics/${t.id}`, { method: 'PATCH', body: { label: label.trim(), enabled } }),
    onSuccess: () => { toast('Categoria salva.'); void qc.invalidateQueries({ queryKey: ['admin'] }); void qc.invalidateQueries({ queryKey: ['topics'] }); onClose(); },
  });
  return (
    <Drawer title={`Editar ${LEVEL_PT[t.level]?.toLowerCase() ?? 'categoria'}`} onClose={onClose}>
      <form className="grid gap-4 text-sm" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <label className="grid gap-1 font-semibold">Nome<input required minLength={2} maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} className="input font-normal" /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Visível no site e na coleta automática</label>
        <p className="m-0 text-xs text-muted">{t.studies} estudos e {t.followers} seguidores. Ocultar não apaga artigos.</p>
        {m.error && <p role="alert" className="m-0 text-danger">{(m.error as Error).message}</p>}
        <div className="flex justify-end gap-2"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button><button type="submit" className="btn btn-primary" disabled={m.isPending}>Salvar</button></div>
      </form>
    </Drawer>
  );
}

/** Despublicar = arquivar: o artigo some do site (capa, busca e página) sem apagar nada; a análise publicada fica intacta. */
function ArchiveAction({ id, archived, className }: { id: string; archived: boolean; className: string }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => api<{ changed: number }>('/admin/library/bulk', { method: 'POST', body: { ids: [id], action: archived ? 'unarchive' : 'archive' } }),
    onSuccess: () => { toast(archived ? 'Artigo de volta ao site.' : 'Artigo despublicado e arquivado. Nada foi apagado.'); void qc.invalidateQueries({ queryKey: ['admin'] }); },
    onError: (e) => toast((e as Error).message),
  });
  return (
    <button type="button" role="menuitem" disabled={m.isPending} className={className}
      onClick={() => { if (confirm(archived ? 'Desarquivar e voltar a mostrar no site?' : 'Despublicar e arquivar este artigo? Ele some do site; nada é apagado e dá para desfazer.')) m.mutate(); }}>
      {archived ? <><Archive size={16} aria-hidden />Desarquivar</> : <><Ban size={16} aria-hidden />Despublicar e arquivar</>}
    </button>
  );
}
