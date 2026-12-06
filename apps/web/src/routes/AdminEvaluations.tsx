// Avaliações e sugestões (Figma "Dashboard" · 04 Comunidade: Visão geral 4558:9334, Respostas 4558:10316,
// Detalhe 4558:11254, Problemas técnicos 4638:16084). Tudo calculado das respostas reais do formulário /avaliacao.
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Eye, Info, Search } from 'lucide-react';
import { api, fmtDateTime } from '../lib/api';
import { ErrorState, Loading } from '../components/ui';
import { CsvButton, Drawer, toast } from './AdminShell';
import { Q1, Q2, Q3COLS, Q3ROWS, Q4, Q6, Q7, Q9, TITLES } from './Avaliacao';

type Status = 'nova' | 'lida' | 'encaminhada';
type A = Record<string, unknown>;
type Ev = { id: string; createdAt: string; nps: number | null; hasScreenshot: boolean; status: Status; note: string | null; who: { name: string | null; email: string } | null; answers: A };

const PERIODS = [['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias'], ['90', 'Últimos 90 dias'], ['0', 'Todo o período']] as const;
const STATUS: Record<Status, [string, string]> = { nova: ['Nova', 'bg-primary-soft text-primary'], lida: ['Lida', 'bg-[#EAE3D4] text-muted'], encaminhada: ['Encaminhada', 'bg-[#F6EACD] text-[#7C4E06]'] };
const npsClass = (n: number | null) => (n === null ? null : n >= 9 ? ['Promotor', 'bg-success-soft text-success'] : n >= 7 ? ['Neutro', 'bg-[#EAE3D4] text-muted'] : ['Detrator', 'bg-primary-soft text-primary']);
const lbl = (list: readonly (readonly unknown[])[], v: unknown) => String(list.find((x) => x[0] === v)?.[1] ?? v ?? '—');
const fmt1 = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(n);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const who = (e: Ev) => (e.who ? e.who.name || e.who.email : 'Resposta anônima');
const initials = (s: string) => s.split(/\s+/).filter((w) => !/^(dr|dra)\.?$/i.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
const problem = (e: Ev) => e.answers.q8Problem === true;
const suggestion = (e: Ev) => (typeof e.answers.q5Suggestion === 'string' && e.answers.q5Suggestion ? e.answers.q5Suggestion : null);
const count = (items: Ev[], key: string, value: unknown) => items.filter((e) => { const v = e.answers[key]; return Array.isArray(v) ? v.includes(value) : v === value; }).length;

/** Barra horizontal fina (lista de opções). */
function Bars({ rows, strong }: { rows: [string, number][]; strong?: number }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const top = strong ?? rows.reduce((b, r, i) => (r[1] > rows[b]![1] ? i : b), 0);
  return (
    <ul className="m-0 list-none p-0">
      {rows.map(([l, n], i) => (
        <li key={l} className="grid grid-cols-[minmax(0,1fr)_7rem_2.5rem] items-center gap-3 border-t border-line py-2 text-[13px]">
          <span className="truncate">{l}</span>
          <span className="h-1.5 rounded-full bg-[#E6DFD0]"><span className={`block h-full rounded-full ${i === top && n ? 'bg-primary' : 'bg-[#C9BDA5]'}`} style={{ width: `${(n / max) * 100}%` }} /></span>
          <span className="tnum text-right">{n}</span>
        </li>
      ))}
    </ul>
  );
}
const Head = ({ title, meta }: { title: string; meta: string }) => <div className="mb-2 flex items-end justify-between gap-3 border-b border-ink pb-3"><h3 className="m-0 font-serif text-[22px] font-semibold">{title}</h3><span className="text-xs text-muted">{meta}</span></div>;
const Kpi = ({ l, v, s, tone }: { l: string; v: React.ReactNode; s: React.ReactNode; tone?: string }) => <div className="border-t border-ink pt-3"><p className="m-0 text-[13px] text-muted">{l}</p><p className="tnum m-0 mt-1 font-serif text-[28px] font-semibold">{v}</p><p className={`m-0 text-xs ${tone ?? 'text-muted'}`}>{s}</p></div>;

function Overview({ items, prev, onAll }: { items: Ev[]; prev: number | null; onAll: () => void }) {
  const n = items.length;
  const scores = items.map((e) => e.nps).filter((x): x is number => x !== null);
  const prom = scores.filter((x) => x >= 9).length, det = scores.filter((x) => x <= 6).length, neu = scores.length - prom - det;
  const nps = scores.length ? Math.round(((prom - det) / scores.length) * 100) : null;
  const q1 = items.map((e) => e.answers.q1Satisfaction).filter((x): x is number => typeof x === 'number');
  const ident = items.filter((e) => e.who).length;
  const probs = items.filter(problem);
  const byScore = Array.from({ length: 11 }, (_, i) => scores.filter((x) => x === i).length);
  const maxScore = Math.max(1, ...byScore);
  const sugg = items.filter(suggestion).slice(0, 3);
  return (
    <div className="grid gap-12">
      <div className="grid grid-cols-2 gap-x-6 gap-y-6 md:grid-cols-5">
        <Kpi l="Respostas" v={n} s={prev === null ? 'no período' : `${n - prev >= 0 ? '+' : ''}${n - prev} vs período anterior`} tone={prev !== null && n >= prev ? 'text-success' : undefined} />
        <Kpi l="NPS" v={nps ?? '—'} s={`${scores.length} notas de 0 a 10`} />
        <Kpi l="Experiência geral" v={q1.length ? `${fmt1(q1.reduce((a, b) => a + b, 0) / q1.length)} de 5` : '—'} s="pergunta obrigatória" />
        <Kpi l="Identificadas" v={ident} s={`${n - ident} anônimas (${pct(n - ident, n)}%)`} />
        <Kpi l="Problemas técnicos" v={probs.length} s={`${probs.filter((e) => e.status !== 'encaminhada').length} ainda sem encaminhamento`} tone="text-primary" />
      </div>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section>
          <Head title="Recomendação (NPS)" meta="pergunta 10 · opcional" />
          <div className="mt-4 grid h-44 grid-cols-11 items-end gap-2" role="img" aria-label={`Distribuição das notas de 0 a 10: ${byScore.join(', ')}`}>
            {byScore.map((c, i) => (
              <div key={i} className="grid h-full content-end justify-items-center gap-1">
                <span className="tnum text-[11px] text-muted">{c}</span>
                <span className={`w-full rounded-t ${i >= 9 ? 'bg-[#2F6F43]' : i >= 7 ? 'bg-[#C9BDA5]' : 'bg-primary'}`} style={{ height: `${Math.max(3, (c / maxScore) * 100)}%` }} />
              </div>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-11 gap-2 text-center text-xs font-semibold">{byScore.map((_, i) => <span key={i}>{i}</span>)}</div>
          <p className="m-0 mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
            <span><span className="mr-1 inline-block size-2.5 rounded-sm bg-primary align-middle" />Detratores · 0 a 6 <strong className="text-ink">{det} · {pct(det, scores.length)}%</strong></span>
            <span><span className="mr-1 inline-block size-2.5 rounded-sm bg-[#C9BDA5] align-middle" />Neutros · 7 e 8 <strong className="text-ink">{neu} · {pct(neu, scores.length)}%</strong></span>
            <span><span className="mr-1 inline-block size-2.5 rounded-sm bg-[#2F6F43] align-middle" />Promotores · 9 e 10 <strong className="text-ink">{prom} · {pct(prom, scores.length)}%</strong></span>
          </p>
          <p className="m-0 mt-3 text-xs text-muted">NPS = % promotores − % detratores. Essa classificação existe só no painel: o formulário mostra apenas os números de 0 a 10, sem cor.</p>
        </section>
        <section>
          <Head title="Experiência geral" meta={`pergunta 1 · ${q1.length}`} />
          <Bars rows={[...Q1].reverse().map(([v, l]) => [`${v} · ${l}`, q1.filter((x) => x === v).length])} />
        </section>
      </div>

      <section>
        <Head title="Qualidade do conteúdo" meta="pergunta 3 · média de 1 a 5" />
        <table className="tnum w-full border-collapse text-left text-[13px]">
          <thead><tr className="text-xs text-muted"><th scope="col" className="py-2 font-medium">Aspecto</th><th scope="col" className="py-2 font-medium">Média</th><th scope="col" className="w-1/2 py-2 font-medium">Notas 1 → 5</th><th scope="col" className="py-2 text-right font-medium">Não sei avaliar</th></tr></thead>
          <tbody>
            {Q3ROWS.map(([k, l]) => {
              const vals = items.map((e) => (e.answers.q3Content as A | undefined)?.[k]);
              const nums = vals.filter((x): x is number => typeof x === 'number');
              const dist = [1, 2, 3, 4, 5].map((s) => nums.filter((x) => x === s).length);
              return (
                <tr key={k} className="border-t border-line">
                  <th scope="row" className="py-3 font-normal">{l}</th>
                  <td className="py-3 text-base font-semibold">{nums.length ? fmt1(nums.reduce((a, b) => a + b, 0) / nums.length) : '—'}</td>
                  <td className="py-3"><span className="flex h-2 overflow-hidden rounded-full bg-[#E6DFD0]" title={dist.map((c, i) => `${i + 1}: ${c}`).join(' · ')}>{dist.map((c, i) => <span key={i} style={{ width: `${pct(c, nums.length)}%`, opacity: 0.25 + i * 0.19 }} className="block h-full border-r border-[#F3EEE3] bg-primary last:border-0" />)}</span></td>
                  <td className="py-3 text-right text-muted">{vals.filter((x) => x === 'nao_sei').length}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <div className="grid gap-10 lg:grid-cols-2">
        <section><Head title="O que precisa melhorar" meta="pergunta 4 · várias escolhas" /><Bars rows={[...Q4.map(([v, l]) => [l, count(items, 'q4Improve', v)] as [string, number]).sort((a, b) => b[1] - a[1]), ['Nenhum, estou satisfeito', count(items, 'q4Improve', 'nenhum')]]} /></section>
        <section><Head title="Funcionalidades mais úteis" meta="pergunta 6" /><Bars rows={[...Q6.map(([v, l]) => [l, count(items, 'q6Useful', v)] as [string, number]).sort((a, b) => b[1] - a[1]), ['Ainda não utilizei', count(items, 'q6Useful', 'nao_utilizei')]]} /></section>
      </div>

      <div className="grid gap-10 lg:grid-cols-3">
        <section><Head title="Contribui para os estudos?" meta={`pergunta 2 · ${items.filter((e) => e.answers.q2Contribution).length}`} /><Bars rows={[...Q2].reverse().map(([v, l]) => [l, count(items, 'q2Contribution', v)])} /></section>
        <section><Head title="Achar artigos fora daqui" meta={`pergunta 7 · ${items.filter((e) => e.answers.q7FindOutside).length}`} /><Bars rows={[...Q7].reverse().map(([v, l]) => [l, count(items, 'q7FindOutside', v)])} /></section>
        <section><Head title="Custo-benefício" meta={`pergunta 9 · ${items.filter((e) => e.answers.q9CostBenefit).length}`} /><Bars rows={[...Q9.slice(0, 5)].reverse().map(([v, l]) => [l, count(items, 'q9CostBenefit', v)] as [string, number]).concat([[Q9[5][1], count(items, 'q9CostBenefit', 'nao_assinante')]])} /></section>
      </div>

      <section>
        <div className="flex items-end justify-between gap-3 border-b border-ink pb-3">
          <h3 className="m-0 font-serif text-[22px] font-semibold">Sugestões mais recentes</h3>
          <span className="text-xs text-muted">pergunta 5 · {items.filter(suggestion).length} escritas <button type="button" onClick={onAll} className="ml-3 bg-transparent font-semibold text-primary">Ver todas as respostas →</button></span>
        </div>
        {!sugg.length ? <p className="text-sm text-muted">Nenhuma sugestão escrita no período.</p> : (
          <ul className="m-0 list-none p-0">{sugg.map((e) => (
            <li key={e.id} className="flex gap-4 border-b border-line py-4">
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-[#EAE3D4] text-[11px] font-semibold text-muted">{e.who ? initials(who(e)) : '—'}</span>
              <div className="grid min-w-0 flex-1 gap-1"><p className="m-0 flex justify-between gap-3 text-[13px]"><span><strong>{who(e)}</strong>{!e.who && <span className="ml-2 text-xs text-muted">identidade não registrada</span>}</span><span className="text-xs text-muted">{fmtDateTime(e.createdAt)}</span></p><p className="m-0 text-sm">{suggestion(e)}</p></div>
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}

function Responses({ items, open }: { items: Ev[]; open: (e: Ev) => void }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'todas' | 'ident' | 'anon'>('todas');
  const [npsF, setNpsF] = useState('todos');
  const [onlyProb, setOnlyProb] = useState(false);
  const [page, setPage] = useState(0);
  const term = q.trim().toLowerCase();
  const list = items.filter((e) => (kind === 'todas' || (kind === 'ident') === !!e.who)
    && (npsF === 'todos' || (npsF === 'sem' ? e.nps === null : npsClass(e.nps)?.[0] === npsF))
    && (!onlyProb || problem(e))
    && (!term || [who(e), e.who?.email, suggestion(e), e.answers.q8Description].some((x) => typeof x === 'string' && x.toLowerCase().includes(term))));
  const per = 20, pages = Math.max(1, Math.ceil(list.length / per)), cur = Math.min(page, pages - 1);
  const shown = list.slice(cur * per, cur * per + per);
  const reset = <T,>(f: (v: T) => void) => (v: T) => { f(v); setPage(0); };
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-10 flex-1 items-center gap-2 rounded-lg border border-[#C8BEAA] bg-surface px-3 sm:max-w-xs"><Search size={15} aria-hidden className="text-muted" /><input type="search" aria-label="Buscar respostas" placeholder="Buscar por nome, e-mail ou texto" value={q} onChange={(e) => reset(setQ)(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm outline-none" /></label>
        <div role="tablist" aria-label="Identificação" className="flex rounded-lg bg-[#EAE3D4] p-[3px]">
          {([['todas', 'Todas', items.length], ['ident', 'Identificadas', items.filter((e) => e.who).length], ['anon', 'Anônimas', items.filter((e) => !e.who).length]] as const).map(([k, l, c]) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => reset(setKind)(k)} className={`rounded-md px-3 py-1.5 text-[13px] ${kind === k ? 'bg-white font-semibold text-ink shadow-sm' : 'font-medium text-muted'}`}>{l} <span className="tnum text-xs text-muted">{c}</span></button>
          ))}
        </div>
        <select aria-label="Filtrar por NPS" value={npsF} onChange={(e) => reset(setNpsF)(e.target.value)} className="min-h-10 rounded-lg border border-[#C8BEAA] bg-surface px-3 text-[13px]">
          <option value="todos">NPS: todos</option><option value="Promotor">Promotores</option><option value="Neutro">Neutros</option><option value="Detrator">Detratores</option><option value="sem">Sem nota</option>
        </select>
        <label className="flex min-h-10 items-center gap-2 rounded-lg border border-[#C8BEAA] bg-surface px-3 text-[13px]"><input type="checkbox" checked={onlyProb} onChange={(e) => reset(setOnlyProb)(e.target.checked)} /> Com problema técnico</label>
      </div>
      {!list.length ? <p className="text-sm text-muted">Nenhuma resposta com esses filtros.</p> : (
        <div className="overflow-x-auto">
          <table className="tnum w-full min-w-[56rem] border-collapse text-left text-[13px]">
            <thead><tr className="text-xs text-muted">{['Quem respondeu', 'Enviada', 'Experiência', 'Recomendação', 'Problema', 'Sugestão', 'Estado'].map((h) => <th key={h} scope="col" className="pb-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>{shown.map((e) => { const c = npsClass(e.nps); const s = suggestion(e); return (
              <tr key={e.id} tabIndex={0} onClick={() => open(e)} onKeyDown={(k) => { if (k.key === 'Enter') open(e); }} className="cursor-pointer border-t border-line hover:bg-[#EAE3D4]/60 focus-visible:bg-[#EAE3D4]/60">
                <td className="py-3 pr-3"><span className="flex items-center gap-3">
                  <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-[#EAE3D4] text-[11px] font-semibold text-muted">{e.who ? initials(who(e)) : <Eye size={14} />}</span>
                  <span className="grid min-w-0"><span className={`truncate font-semibold ${e.who ? '' : 'text-muted'}`}>{who(e)}</span><span className="truncate text-xs text-muted">{e.who ? e.who.email : 'sem nome nem e-mail'}</span></span></span></td>
                <td className="py-3 pr-3 text-muted">{fmtDateTime(e.createdAt)}</td>
                <td className="py-3 pr-3">{typeof e.answers.q1Satisfaction === 'number' ? `${e.answers.q1Satisfaction} · ${lbl(Q1, e.answers.q1Satisfaction)}` : '—'}</td>
                <td className="py-3 pr-3">{e.nps === null ? <span className="text-muted">sem nota</span> : <><strong className="mr-2 text-sm">{e.nps}</strong>{c && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${c[1]}`}>{c[0]}</span>}</>}</td>
                <td className="py-3 pr-3">{problem(e) ? <span className="inline-flex items-center gap-1 font-semibold text-primary"><AlertTriangle size={14} aria-hidden />Sim</span> : <span className="text-muted">Não</span>}</td>
                <td className="max-w-[16rem] py-3 pr-3"><span className="line-clamp-2">{s ?? '—'}</span></td>
                <td className="py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[e.status][1]}`}>{STATUS[e.status][0]}</span></td>
              </tr>); })}</tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between text-[13px] text-muted">
        <span>Mostrando {list.length ? cur * per + 1 : 0}–{Math.min(list.length, cur * per + per)} de {list.length}</span>
        <span className="flex gap-2"><button type="button" className="btn btn-ghost !min-h-10" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Anterior</button><button type="button" className="btn btn-ghost !min-h-10" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Próxima</button></span>
      </div>
      <p className="m-0 flex gap-3 rounded-lg bg-[#EAE3D4] p-4 text-[13px]"><Info size={16} aria-hidden className="mt-0.5 shrink-0" /><span><strong className="block">Respostas anônimas não guardam identidade</strong>Quando a pessoa marca "enviar anonimamente", o servidor não registra conta nem e-mail. Por isso não há como responder ou abrir o perfil dessas respostas.</span></p>
    </div>
  );
}

function Problems({ items, open, forward }: { items: Ev[]; open: (e: Ev) => void; forward: (e: Ev) => void }) {
  const [onlyOpen, setOnlyOpen] = useState(false);
  const all = items.filter(problem);
  const pending = all.filter((e) => e.status !== 'encaminhada');
  const list = onlyOpen ? pending : all;
  return (
    <div className="grid gap-10">
      <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
        <Kpi l="Problemas relatados" v={all.length} s="pergunta 8" />
        <Kpi l="Sem encaminhamento" v={pending.length} s="encaminhe ao suporte" tone="text-primary" />
        <Kpi l="Com captura de tela" v={all.filter((e) => e.hasScreenshot).length} s="anexo enviado no formulário" />
        <Kpi l="Encaminhados" v={all.length - pending.length} s="ao suporte ou produto" tone="text-success" />
      </div>
      <section>
        <div className="flex items-end justify-between gap-3 border-b border-ink pb-3">
          <h3 className="m-0 font-serif text-[22px] font-semibold">Relatos</h3>
          <div role="tablist" aria-label="Relatos" className="flex rounded-lg bg-[#EAE3D4] p-[3px]">
            {([[false, 'Todos', all.length], [true, 'Sem encaminhamento', pending.length]] as const).map(([k, l, c]) => <button key={l} type="button" role="tab" aria-selected={onlyOpen === k} onClick={() => setOnlyOpen(k)} className={`rounded-md px-3 py-1 text-[13px] ${onlyOpen === k ? 'bg-white font-semibold shadow-sm' : 'text-muted'}`}>{l} <span className="tnum text-xs text-muted">{c}</span></button>)}
          </div>
        </div>
        {!list.length ? <p className="text-sm text-muted">Nenhum problema técnico relatado no período.</p> : (
          <table className="w-full border-collapse text-left text-[13px]">
            <thead><tr className="text-xs text-muted">{['Relato', 'Quem', 'Enviado', 'Encaminhamento'].map((h) => <th key={h} scope="col" className="py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>{list.map((e) => (
              <tr key={e.id} className="border-t border-line">
                <td className="py-3 pr-3"><button type="button" onClick={() => open(e)} className="bg-transparent text-left text-ink hover:underline">{typeof e.answers.q8Description === 'string' && e.answers.q8Description ? e.answers.q8Description : 'Sem descrição'}</button>{e.hasScreenshot && <span className="ml-2 text-xs text-muted">· com captura</span>}</td>
                <td className="py-3 pr-3 text-muted">{who(e)}</td>
                <td className="py-3 pr-3 text-muted">{fmtDateTime(e.createdAt)}</td>
                <td className="py-3">{e.status === 'encaminhada' ? <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS.encaminhada[1]}`}>Encaminhado</span> : <button type="button" className="btn btn-ghost !min-h-9 text-[13px]" onClick={() => forward(e)}>Encaminhar ao suporte</button>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function Detail({ e, save, onClose }: { e: Ev; save: (p: { status?: Status; note?: string | null }) => void; onClose: () => void }) {
  const [note, setNote] = useState(e.note ?? '');
  const a = e.answers;
  const c = npsClass(e.nps);
  const answered = ['q1Satisfaction', 'q2Contribution', 'q3Content', 'q4Improve', 'q5Suggestion', 'q6Useful', 'q7FindOutside', 'q8Problem', 'q9CostBenefit', 'q10Nps'].filter((k) => a[k] !== null && a[k] !== undefined).length;
  const many = (list: readonly (readonly unknown[])[], v: unknown, none: string, noneLabel: string) => (v === none ? noneLabel : Array.isArray(v) ? v.map((x) => lbl(list, x)).join(' · ') : '—');
  const rows: [string, React.ReactNode][] = [
    ['Experiência geral', typeof a.q1Satisfaction === 'number' ? `${a.q1Satisfaction} · ${lbl(Q1, a.q1Satisfaction)}` : '—'],
    ['Contribui para os estudos', lbl(Q2, a.q2Contribution)],
    ['Qualidade do conteúdo', <dl key="q3" className="m-0 grid grid-cols-[auto_1fr] gap-x-8">{Q3ROWS.map(([k, l]) => { const v = (a.q3Content as A | undefined)?.[k]; const col = Q3COLS.find((x) => x[0] === v); return [<dt key={`${k}t`}>{l}</dt>, <dd key={`${k}d`} className="m-0">{col ? (v === 'nao_sei' ? col[2] : `${col[1]} · ${col[2]}`) : '—'}</dd>]; })}</dl>],
    ['Precisa melhorar', <>{many(Q4, a.q4Improve, 'nenhum', 'Nenhum, estou satisfeito')}{typeof a.q4Other === 'string' && a.q4Other && <span className="block text-muted">Outros: {a.q4Other}</span>}</>],
    ['Sugestões', suggestion(e) ? `"${suggestion(e)}"` : '—'],
    ['Mais úteis', a.q6Useful === null || a.q6Useful === undefined ? '—' : many(Q6, a.q6Useful, 'nao_utilizei', 'Ainda não utilizei')],
    ['Achar artigos fora daqui', a.q7FindOutside ? lbl(Q7, a.q7FindOutside) : '—'],
    ['Problema técnico', a.q8Problem === null || a.q8Problem === undefined ? '—' : a.q8Problem ? <>Sim{typeof a.q8Description === 'string' && a.q8Description ? ` · "${a.q8Description}"` : ''}{e.hasScreenshot && <a href={`/api/v1/admin/evaluations/${e.id}/screenshot`} target="_blank" rel="noreferrer" className="mt-2 flex w-fit items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-[13px] font-semibold text-ink no-underline"><Eye size={14} aria-hidden />Ver captura de tela</a>}</> : 'Não'],
    ['Custo-benefício', a.q9CostBenefit ? lbl(Q9, a.q9CostBenefit) : '—'],
    ['Recomendação', e.nps === null ? '—' : <span className="flex items-center gap-2"><strong>{e.nps}</strong>{c && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${c[1]}`}>{c[0]}</span>}<span className="text-xs text-muted">classificação só do painel</span></span>],
  ];
  return (
    <Drawer title={e.who ? `Resposta de ${who(e)}` : 'Resposta anônima'} onClose={onClose}>
      <p className="m-0 text-sm text-muted">Enviada {fmtDateTime(e.createdAt)} · {answered} de 10 perguntas respondidas</p>
      <div className="flex items-center gap-3 rounded-lg bg-[#EAE3D4] p-4">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-sm font-semibold text-muted">{e.who ? initials(who(e)) : <Eye size={16} />}</span>
        <span className="grid min-w-0"><strong className="truncate">{who(e)}</strong><span className="truncate text-xs text-muted">{e.who ? e.who.email : 'Sem nome, e-mail ou conta registrados'}</span></span>
      </div>
      <dl className="m-0 grid">{rows.map(([t, v], i) => <div key={t} className="grid gap-1 border-t border-line py-3 text-sm"><dt className="text-xs text-muted">{String(i + 1).padStart(2, '0')} · {t}<span className="sr-only"> ({TITLES[i]})</span></dt><dd className="m-0 font-medium break-words">{v}</dd></div>)}</dl>
      <label className="grid gap-1 text-sm"><span className="text-xs text-muted">Nota interna (só a equipe vê)</span><textarea rows={3} maxLength={2000} value={note} onChange={(x) => setNote(x.target.value)} onBlur={() => { if (note.trim() !== (e.note ?? '')) save({ note: note.trim() || null }); }} className="rounded-lg border border-line bg-surface p-3" /></label>
      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        {e.status === 'nova' && <button type="button" className="btn btn-ghost" onClick={() => save({ status: 'lida' })}>Marcar como lida</button>}
        {e.status !== 'encaminhada' && <button type="button" className="btn btn-primary" onClick={() => save({ status: 'encaminhada' })}>Encaminhar ao suporte</button>}
        {e.status === 'encaminhada' && <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS.encaminhada[1]}`}>Encaminhada</span>}
      </div>
    </Drawer>
  );
}

export default function Evaluations() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'evaluations'], queryFn: () => api<{ items: Ev[] }>('/admin/evaluations') });
  const [tab, setTab] = useState<'geral' | 'respostas' | 'problemas'>('geral');
  const [days, setDays] = useState('30');
  const [selId, setSelId] = useState<string | null>(null);
  const [now] = useState(() => Date.now()); // referência fixa do período enquanto a tela está aberta
  const patch = useMutation({
    mutationFn: ({ id, ...b }: { id: string; status?: Status; note?: string | null }) => api(`/admin/evaluations/${id}`, { method: 'PATCH', body: b }),
    onSuccess: (_r, v) => { void qc.invalidateQueries({ queryKey: ['admin', 'evaluations'] }); if (v.status === 'encaminhada') toast('Resposta encaminhada ao suporte.'); },
  });
  const all = useMemo(() => q.data?.items ?? [], [q.data]);
  const { items, prev } = useMemo(() => {
    const d = Number(days);
    if (!d) return { items: all, prev: null };
    const from = now - d * 86_400_000, before = from - d * 86_400_000;
    const t = (e: Ev) => new Date(e.createdAt).getTime();
    return { items: all.filter((e) => t(e) >= from), prev: all.filter((e) => t(e) >= before && t(e) < from).length };
  }, [all, days, now]);
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const sel = all.find((e) => e.id === selId) ?? null;
  const open = (e: Ev) => { setSelId(e.id); if (e.status === 'nova') patch.mutate({ id: e.id, status: 'lida' }); };
  const fresh = items.filter((e) => e.status === 'nova').length;
  return (
    <div className="admin-enter grid gap-8">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Avaliações" className="flex flex-1 gap-6 border-b border-line">
          {([['geral', 'Visão geral', null], ['respostas', 'Respostas', items.length], ['problemas', 'Problemas técnicos', items.filter(problem).length]] as const).map(([k, l, c]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px border-b-2 bg-transparent pb-2.5 text-sm ${tab === k ? 'border-primary font-semibold text-ink' : 'border-transparent text-muted'}`}>{l}{c !== null && <span className={`tnum ml-1.5 text-xs ${tab === k ? 'text-primary' : 'text-muted'}`}>{c}</span>}</button>
          ))}
        </div>
        <select aria-label="Período" value={days} onChange={(e) => setDays(e.target.value)} className="min-h-10 rounded-lg border border-[#C8BEAA] bg-surface px-3 text-[13px]">{PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <CsvButton name="avaliacoes" rows={items.map((e) => ({ data: e.createdAt, quem: who(e), email: e.who?.email ?? '', experiencia: e.answers.q1Satisfaction ?? '', nps: e.nps ?? '', problema: problem(e) ? 'sim' : 'não', sugestao: suggestion(e) ?? '', estado: STATUS[e.status][0] }))}
          cols={[['data', 'Enviada'], ['quem', 'Quem'], ['email', 'E-mail'], ['experiencia', 'Experiência'], ['nps', 'NPS'], ['problema', 'Problema'], ['sugestao', 'Sugestão'], ['estado', 'Estado']]} />
      </div>
      {tab === 'respostas' && <p className="-mt-4 mb-0 text-[13px] text-muted">{items.length} no período · {fresh} {fresh === 1 ? 'nova' : 'novas'} · quem respondeu identificado aparece com nome e e-mail</p>}
      {!all.length ? <p className="text-muted">Nenhuma resposta ainda. O formulário fica em /avaliacao.</p>
        : tab === 'geral' ? <Overview items={items} prev={prev} onAll={() => setTab('respostas')} />
        : tab === 'respostas' ? <Responses items={items} open={open} />
        : <Problems items={items} open={open} forward={(e) => patch.mutate({ id: e.id, status: 'encaminhada' })} />}
      {sel && <Detail key={sel.id} e={sel} save={(p) => patch.mutate({ id: sel.id, ...p })} onClose={() => setSelId(null)} />}
    </div>
  );
}
