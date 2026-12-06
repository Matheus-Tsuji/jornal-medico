// Visão geral do painel, copiada do Figma "Desktop · Visão geral · v2" (página Dashboard, nó 4522:3905).
// Layout fixo; só os dados mudam. O que o sistema ainda não mede aparece como "sem dados", nunca inventado.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, CheckCircle2, LifeBuoy, Newspaper, Plus, UserRound } from 'lucide-react';
import { api, fmtDateTime } from '../lib/api';
import { ErrorState, Loading } from '../components/ui';
import { CsvButton, H2 } from './AdminShell';

type Pending = { priority: 'Alta' | 'Média' | 'Baixa'; label: string; count: number; owner: string; to: string; action: string };
export type Dash = {
  days: number;
  users: { total: number; newPeriod: number; newPrev: number; staff: number; activeReaders7d: number };
  money: { pro: number; proNew: number; canceledPeriod: number; failedPayments: number; mrrCents: number; grossPeriodCents: number } | null;
  growth: { week: string; users: number; pro: number | null }[];
  funnel: { collected: number; duplicates: number; eligible: number; analyzed: number; inReview: number; approved: number };
  mostRead: { title: string; slug: string; n: number }[];
  specialties: { label: string; n: number }[];
  pending: Pending[];
  edition: { edition_date: string; number: number; status: string; items: number } | null;
  activity: { created_at: string; action: string; target_type: string | null; actor: string | null }[];
  lastIngest: string | null;
  sources: { total: number; ok: number };
};

const PERIODS: [string, number][] = [['Hoje', 1], ['Ontem', 2], ['7 dias', 7], ['30 dias', 30], ['90 dias', 90], ['12 meses', 365]];
const int = (v: number) => new Intl.NumberFormat('pt-BR').format(v);
const brl = (c: number) => (c >= 100_000 * 100 ? `R$ ${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(c / 100_000)} mil` : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(c / 100));
const pct = (a: number, b: number) => (b ? `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format((a / b) * 100)}%` : '—');
const delta = (a: number, b: number) => (b ? `${a >= b ? '+' : ''}${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(((a - b) / b) * 100)}% vs. ${int(b)}` : a ? `+${int(a)} no período` : 'sem variação');
const ACTIONS: Record<string, string> = {
  'review.approve': 'aprovou a análise', 'review.reject': 'rejeitou a análise', 'review.request_changes': 'pediu ajustes na análise', 'edition.publish': 'publicou a edição',
  'user.created': 'nova conta criada', 'user.role_changed': 'papel alterado', 'user.email_verified': 'e-mail confirmado', 'session.revoked': 'sessão encerrada',
};

const TARGETS: Record<string, string> = { user: 'conta', analysis: 'análise', edition: 'edição', session: 'sessão', article: 'artigo', comment: 'comentário', ticket: 'solicitação', plan: 'plano', coupon: 'cupom', flag: 'recurso' };

// Ações rápidas (Figma 4546:10367): menu com os atalhos mais usados; letras de atalho funcionam com o menu aberto.
const QUICK: [string, string, typeof Plus, string, boolean?][] = [
  ['Novo artigo', '/admin/biblioteca?novo=1', Plus, 'N'],
  ['Montar edição', '/admin/edicoes', Newspaper, 'E'],
  ['Responder chamado', '/admin/solicitacoes', LifeBuoy, 'R'],
  ['Convidar pessoa', '/admin/equipe?convidar=1', UserRound, 'C'],
  ['Registrar incidente', '/admin/integridade', AlertTriangle, 'I', true],
];
function QuickActions() {
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      const hit = QUICK.find(([, , , k]) => k.toLowerCase() === e.key.toLowerCase());
      if (hit && !(e.target instanceof HTMLInputElement)) { setOpen(false); nav(hit[1]); }
    };
    document.addEventListener('mousedown', out); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', key); };
  }, [open, nav]);
  return (
    <div ref={box} className="relative">
      <button type="button" className="btn btn-ghost" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>Ações rápidas</button>
      {open && (
        <div role="menu" className="absolute top-full right-0 z-30 mt-2 grid w-72 rounded-xl border border-line bg-[#F8F4EA] p-1.5 shadow-lg">
          {QUICK.map(([label, to, Icon, k, danger]) => (
            <Link key={label} role="menuitem" to={to} onClick={() => setOpen(false)} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] no-underline hover:bg-[#EAE3D4] ${danger ? 'mt-1 border-t border-line text-[#7A1E2C]' : 'text-ink'}`}>
              <Icon size={17} aria-hidden /><span className="flex-1">{label}</span><kbd className="font-sans text-xs text-muted">{k}</kbd>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function OverviewHeaderActions() {
  return (
    <>
      <QuickActions />
      <Link to="/admin/jobs" className="btn btn-primary">Rodar ingestão</Link>
    </>
  );
}

export default function AdminOverview() {
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ['admin', 'dashboard', days], queryFn: () => api<Dash>(`/admin/dashboard?days=${days}`) });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const d = q.data!;
  const m = d.money;
  const free = d.users.total - (m?.pro ?? 0) - d.users.staff;
  const urgent = d.pending.filter((p) => p.count > 0);
  return (
    <div className="admin-enter grid gap-12">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Período" className="flex rounded-lg bg-[#EAE3D4] p-[3px]">
          {PERIODS.map(([l, n]) => <button key={l} role="tab" type="button" aria-selected={days === n} onClick={() => setDays(n)} className={`rounded-md px-3 py-1.5 text-[13px] ${days === n ? 'bg-white font-semibold text-ink shadow-sm' : 'font-medium text-muted'}`}>{l}</button>)}
        </div>
        <span className="ml-auto"><CsvButton name="visao-geral" rows={d.pending.map((p) => ({ ...p }))} cols={[['priority', 'Prioridade'], ['label', 'Pendência'], ['count', 'Quantidade'], ['owner', 'Responsável']]} /></span>
      </div>

      <div className="grid gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-4">
        <Status tone={d.sources.ok < d.sources.total ? 'warn' : 'ok'} kicker="Sistema" title={d.sources.ok < d.sources.total ? `${d.sources.total - d.sources.ok} fonte(s) com erro` : 'Funcionando'} body={d.lastIngest ? `Última coleta ${fmtDateTime(d.lastIngest)}.` : 'Nenhuma coleta registrada ainda.'} to="/admin/monitoramento" cta="Ver monitoramento" />
        <Status tone={d.edition?.status === 'published' ? 'ok' : 'warn'} kicker="Edição" title={d.edition ? `Edição nº ${d.edition.number} · ${d.edition.status === 'published' ? 'publicada' : 'rascunho'}` : 'Nenhuma edição montada'} body={d.edition ? `${d.edition.items} estudo(s) · ${d.edition.edition_date.split('-').reverse().join('/')}` : 'A montagem automática roda às 06:00.'} to="/admin/edicoes" cta="Abrir edição" />
        <Status tone={d.funnel.inReview ? 'warn' : 'ok'} kicker="Ciência" title={`${int(d.funnel.inReview)} análise(s) em revisão`} body={`${int(d.pending[1]!.count)} bloqueada(s) por integridade.`} to="/admin/revisao" cta="Revisar" />
        <Status tone={m?.failedPayments ? 'bad' : 'ok'} kicker="Usuários e pagamentos" title={m ? `${int(m.failedPayments)} pagamento(s) recusado(s)` : 'Restrito a administradores'} body={m ? 'Gateway em modo de teste.' : 'Peça acesso a um administrador.'} to="/admin/transacoes" cta="Ver transações" />
      </div>

      <section className="grid gap-5">
        <H2 meta={`${PERIODS.find((p) => p[1] === days)?.[0]} · comparado ao período anterior`}>Indicadores principais</H2>
        <div className="grid grid-cols-2 gap-x-6 gap-y-7 md:grid-cols-4">
          <Kpi l="Usuários cadastrados" v={int(d.users.total)} s={`+${int(d.users.newPeriod)} no período`} up />
          <Kpi l="Novos cadastros" v={int(d.users.newPeriod)} s={delta(d.users.newPeriod, d.users.newPrev)} up={d.users.newPeriod >= d.users.newPrev} />
          <Kpi l="Assinantes ativos" v={m ? int(m.pro) : null} s={m ? `+${int(m.proNew)} no período` : undefined} up />
          <Kpi l="Usuários gratuitos" v={int(Math.max(0, free))} s="contas sem assinatura" />
          <Kpi l="Grátis que viraram Pro" v={m ? int(m.proNew) : null} s="no período" />
          <Kpi l="Receita recorrente mensal" v={m ? brl(m.mrrCents) : null} s="MRR · assinaturas ativas" />
          <Kpi l="Receita recorrente anual" v={m ? brl(m.mrrCents * 12) : null} s="MRR × 12" />
          <Kpi l="Receita bruta" v={m ? brl(m.grossPeriodCents) : null} s="assinaturas criadas no período" />
          <Kpi l="Receita líquida" v={null} s="taxas e impostos: [PENDENTE]" />
          <Kpi l="Conversão Grátis → Pro" v={m ? pct(m.pro, d.users.total - d.users.staff) : null} s="assinantes ÷ contas" />
          <Kpi l="Cancelamento (churn)" v={m ? pct(m.canceledPeriod, m.pro + m.canceledPeriod) : null} s={m ? `${int(m.canceledPeriod)} cancelamento(s)` : undefined} />
          <Kpi l="Leitores ativos em 7 dias" v={int(d.users.activeReaders7d)} s="leram ao menos um estudo" />
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="grid content-start gap-4">
          <H2 meta={`${int(urgent.reduce((a, p) => a + p.count, 0))} ${urgent.reduce((a, p) => a + p.count, 0) === 1 ? 'item' : 'itens'} · por prioridade`}>Central de pendências</H2>
          <table className="tnum w-full border-collapse text-left text-sm">
            <thead><tr className="text-xs text-muted">{['Prioridade', 'Pendência', 'Qtd.', 'Responsável', ''].map((h) => <th key={h} scope="col" className="pb-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>{d.pending.map((p) => (
              <tr key={p.label} className={`border-t border-line ${p.count ? '' : 'text-muted'}`}>
                <td className="py-2.5"><span className={`rounded px-2 py-0.5 text-xs font-semibold ${p.priority === 'Alta' ? 'bg-primary-soft text-primary' : p.priority === 'Média' ? 'bg-[#F6EACD] text-[#7C4E06]' : 'bg-[#EAE3D4] text-muted'}`}>{p.priority}</span></td>
                <td className="py-2.5 font-semibold">{p.label}</td>
                <td className="py-2.5 font-semibold">{int(p.count)}</td>
                <td className="py-2.5 text-muted">{p.owner}</td>
                <td className="py-2.5 text-right"><Link to={p.to} className="inline-flex items-center gap-1 font-semibold text-primary no-underline">{p.action}<ArrowRight size={14} aria-hidden /></Link></td>
              </tr>))}</tbody>
          </table>
        </div>
        <aside className="grid content-start gap-4 self-start rounded-xl border border-line bg-surface p-5">
          <div className="flex items-start justify-between gap-2"><h3 className="m-0 font-serif text-xl font-semibold">{d.edition ? `Edição nº ${d.edition.number}` : 'Próxima edição'}</h3><span className={`rounded px-2 py-0.5 text-xs font-semibold ${d.edition?.status === 'published' ? 'bg-success-soft text-success' : 'bg-primary-soft text-primary'}`}>{d.edition?.status === 'published' ? 'Publicada' : 'Pendente'}</span></div>
          <p className="m-0 text-xs text-muted">Publicação automática às 06:00 (Brasília)</p>
          <div className="grid grid-cols-3 gap-2 border-y border-line py-3">
            <Mini n={d.edition?.items ?? 0} l="selecionados" /><Mini n={d.funnel.approved} l="aprovados" /><Mini n={d.funnel.inReview} l="pendentes" tone />
          </div>
          <ul className="m-0 grid list-none gap-2 p-0 text-[13px]">
            <Check ok={!!d.edition} t={d.edition ? 'Editorial: edição montada' : 'Editorial: nenhuma edição montada'} />
            <Check ok={!d.funnel.inReview} t={`Científico: ${int(d.funnel.inReview)} análise(s) sem revisão`} />
            <Check ok={!d.pending[1]!.count} t={`Integridade: ${int(d.pending[1]!.count)} bloqueio(s)`} />
          </ul>
          <Link to="/admin/edicoes" className="btn btn-ghost">Abrir edição</Link>
        </aside>
      </section>

      <section className="grid gap-5">
        <H2 meta="últimas 12 semanas">Crescimento</H2>
        <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
          <LineChart data={d.growth} />
          <div className="grid content-start gap-4">
            <p className="m-0 text-sm font-semibold">Usuários por plano</p>
            <PlanBar a={Math.max(0, free)} b={m?.pro ?? 0} c={d.users.staff} />
            {[['Grátis', Math.max(0, free), '#C8BEAA'], ['Pro · R$ 29,90', m?.pro ?? 0, '#1C1A17'], ['Equipe', d.users.staff, '#8C8577']].map(([l, n, c]) => (
              <div key={l as string} className="flex items-center gap-2 text-sm"><span className="size-2.5 rounded-sm" style={{ background: c as string }} /><span className="flex-1">{l}</span><span className="tnum font-semibold">{int(n as number)}</span><span className="tnum w-12 text-right text-xs text-muted">{pct(n as number, d.users.total)}</span></div>
            ))}
            <p className="m-0 text-xs text-muted">Total: {int(d.users.total)} contas. Gateway em modo teste.</p>
            <p className="m-0 mt-3 text-sm font-semibold">De cadastro a assinatura</p>
            <Funnel rows={[['Cadastros', d.users.newPeriod], ['Assinaram o Pro', m?.proNew ?? 0]]} />
          </div>
        </div>
      </section>

      <section className="grid gap-5">
        <H2 meta={d.lastIngest ? `última coleta ${fmtDateTime(d.lastIngest)}` : 'sem coleta registrada'}>Operação editorial</H2>
        <div className="grid gap-8 md:grid-cols-3">
          <Bars title="Do PubMed à capa" rows={[['Coletados', d.funnel.collected], ['Sem duplicatas', d.funnel.collected - d.funnel.duplicates], ['Elegíveis', d.funnel.eligible], ['Analisados', d.funnel.analyzed], ['Em revisão médica', d.funnel.inReview], ['Aprovados', d.funnel.approved]]} />
          <Bars title="Artigos mais lidos hoje" rows={d.mostRead.map((r) => [r.title, r.n])} empty="Nenhuma leitura registrada hoje." />
          <Bars title="Especialidades mais acessadas" rows={d.specialties.map((r) => [r.label, r.n])} empty="Sem leituras no período." percent />
        </div>
      </section>

      <section className="grid gap-8 md:grid-cols-2">
        <div className="grid content-start gap-4">
          <H2 meta="agora">Saúde operacional</H2>
          <ul className="m-0 grid list-none p-0 text-sm">
            {[['Banco de dados', 'respondendo', true], ['Fontes científicas', `${d.sources.ok} de ${d.sources.total} funcionando`, d.sources.ok === d.sources.total], ['Pagamentos', 'Gateway em modo teste', true], ['Automações', `${int(d.pending[6]!.count)} falha(s)`, !d.pending[6]!.count], ['Última coleta', d.lastIngest ? fmtDateTime(d.lastIngest) : 'sem registro', !!d.lastIngest], ['Disponibilidade', 'sem medição externa', null]].map(([l, v, ok]) => (
              <li key={l as string} className="grid grid-cols-[16px_160px_1fr] items-center gap-2 border-t border-line py-2.5"><span className={`size-2 rounded-full ${ok === null ? 'bg-[#C8BEAA]' : ok ? 'bg-success' : 'bg-[#B7791F]'}`} /><span className="text-muted">{l as string}</span><span className={ok === false ? 'font-medium text-[#7C4E06]' : ''}>{v as string}</span></li>
            ))}
          </ul>
        </div>
        <div className="grid content-start gap-4">
          <H2 meta={<Link to="/admin/auditoria" className="text-primary no-underline">Auditoria</Link>}>Atividade recente</H2>
          {!d.activity.length ? <p className="m-0 text-sm text-muted">Nenhuma ação registrada ainda.</p> : (
            <table className="w-full border-collapse text-left text-sm"><tbody>{d.activity.map((a, i) => (
              <tr key={i} className="border-t border-line"><td className="tnum py-2.5 pr-3 text-muted">{fmtDateTime(a.created_at).split(' ').pop()}</td><td className="py-2.5 pr-3"><span className="font-semibold">{a.actor ?? 'Sistema'}</span> {ACTIONS[a.action] ?? a.action}</td><td className="py-2.5 text-muted">{TARGETS[a.target_type ?? ''] ?? a.target_type ?? ''}</td></tr>
            ))}</tbody></table>
          )}
        </div>
      </section>
    </div>
  );
}

function Status({ tone, kicker, title, body, to, cta }: { tone: 'ok' | 'warn' | 'bad'; kicker: string; title: string; body: string; to: string; cta: string }) {
  return (
    <div className="grid content-start gap-1.5 bg-[#F3EEE3] p-4">
      <p className="m-0 flex items-center gap-1.5 text-xs text-muted"><span className={`size-1.5 rounded-full ${tone === 'ok' ? 'bg-success' : tone === 'warn' ? 'bg-[#B7791F]' : 'bg-primary'}`} />{kicker}</p>
      <p className="m-0 text-[15px] leading-snug font-semibold">{title}</p>
      <p className="m-0 text-xs text-muted">{body}</p>
      <Link to={to} className="mt-1 inline-flex items-center gap-1 text-[13px] font-semibold text-primary no-underline">{cta}<ArrowRight size={13} aria-hidden /></Link>
    </div>
  );
}

function Kpi({ l, v, s, up }: { l: string; v: string | null; s?: string; up?: boolean }) {
  return (
    <div className="grid gap-1 border-t border-line pt-3">
      <p className="m-0 text-[13px] text-muted">{l}</p>
      <p className={`tnum m-0 font-serif text-[30px] leading-tight font-semibold ${v === null ? 'text-[#B8AF9F]' : ''}`}>{v ?? '—'}</p>
      <p className={`m-0 text-xs ${v === null ? 'text-muted' : up ? 'text-success' : 'text-muted'}`}>{v === null ? (s ?? 'sem dados') : s}</p>
    </div>
  );
}

const Mini = ({ n, l, tone }: { n: number; l: string; tone?: boolean }) => <div><p className={`tnum m-0 font-serif text-2xl font-semibold ${tone && n ? 'text-primary' : ''}`}>{int(n)}</p><p className="m-0 text-xs text-muted">{l}</p></div>;
const Check = ({ ok, t }: { ok: boolean; t: string }) => <li className={`flex items-start gap-2 ${ok ? '' : 'text-[#7C4E06]'}`}>{ok ? <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-success" aria-hidden /> : <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden />}{t}</li>;

function LineChart({ data }: { data: Dash['growth'] }) {
  const W = 640, H = 220, P = 28;
  const max = Math.max(4, ...data.map((d) => d.users));
  const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, data.length - 1);
  const y = (v: number) => H - P - (v / max) * (H - 2 * P);
  const path = (k: 'users' | 'pro') => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[k] ?? 0).toFixed(1)}`).join(' ');
  const last = data[data.length - 1];
  return (
    <figure className="m-0 grid gap-2">
      <figcaption className="flex gap-4 text-xs text-muted"><span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-ink" />Usuários cadastrados</span><span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-primary" />Assinantes</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Usuários e assinantes nas últimas 12 semanas">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={P} x2={W - P} y1={y(max * t)} y2={y(max * t)} stroke="#E0D8C8" /><text x={0} y={y(max * t) + 4} fontSize="10" fill="#8C8577">{int(Math.round(max * t))}</text></g>)}
        <path d={path('users')} fill="none" stroke="#1C1A17" strokeWidth="2" className="chart-draw" />
        {data[0]?.pro !== null && <path d={path('pro')} fill="none" stroke="#7A1E2C" strokeWidth="2" className="chart-draw" />}
        {last && <><circle cx={x(data.length - 1)} cy={y(last.users)} r="3.5" fill="#1C1A17" /><text x={x(data.length - 1)} y={y(last.users) - 8} fontSize="11" fontWeight="600" textAnchor="end">{int(last.users)}</text></>}
        {data.filter((_, i) => i % 4 === 0 || i === data.length - 1).map((d) => { const i = data.indexOf(d); return <text key={d.week} x={x(i)} y={H - 6} fontSize="10" fill="#8C8577" textAnchor="middle">{d.week.slice(8, 10)}/{d.week.slice(5, 7)}</text>; })}
      </svg>
    </figure>
  );
}

function PlanBar({ a, b, c }: { a: number; b: number; c: number }) {
  const t = Math.max(1, a + b + c);
  return <div className="flex h-2.5 overflow-hidden rounded-sm bg-[#EAE3D4]"><span className="grow-bar bg-[#C8BEAA]" style={{ width: `${(a / t) * 100}%` }} /><span className="grow-bar bg-[#1C1A17]" style={{ width: `${(b / t) * 100}%` }} /><span className="grow-bar bg-[#8C8577]" style={{ width: `${(c / t) * 100}%` }} /></div>;
}

function Funnel({ rows }: { rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return <div className="grid gap-2">{rows.map(([l, n]) => <div key={l} className="grid gap-1 text-sm"><div className="flex justify-between"><span>{l}</span><span className="tnum font-semibold">{int(n)}</span></div><div className="h-1.5 rounded-sm bg-[#EAE3D4]"><div className="grow-bar h-full rounded-sm bg-[#1C1A17]" style={{ width: `${(n / max) * 100}%` }} /></div></div>)}</div>;
}

function Bars({ title, rows, empty, percent }: { title: string; rows: [string, number][]; empty?: string; percent?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const sum = rows.reduce((a, r) => a + r[1], 0);
  return (
    <div className="grid content-start gap-3">
      <p className="m-0 text-sm font-semibold">{title}</p>
      {!rows.length ? <p className="m-0 border-t border-line pt-3 text-sm text-muted">{empty}</p> : rows.map(([l, n], i) => (
        <div key={l} className="grid grid-cols-[1fr_88px_44px] items-center gap-3 border-t border-line pt-2.5 text-sm">
          <span className="truncate font-medium" title={l}>{l}</span>
          <span className="h-1.5 rounded-sm bg-[#EAE3D4]"><span className={`grow-bar block h-full rounded-sm ${i === 0 ? 'bg-[#1C1A17]' : 'bg-[#C8BEAA]'}`} style={{ width: `${(n / max) * 100}%` }} /></span>
          <span className="tnum text-right font-semibold">{percent ? pct(n, sum) : int(n)}</span>
        </div>
      ))}
    </div>
  );
}
