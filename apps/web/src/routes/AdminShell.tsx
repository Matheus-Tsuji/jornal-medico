// Casca do painel da equipe, copiada do Figma "Telas Jornal Médico (Copy Tsuji)", página Dashboard (03/12/2026):
// barra lateral escura em sanfona por departamento, cartão da conta no rodapé com menu, cabeçalho com trilha.
// A UI só esconde; quem autoriza cada rota é o servidor (requireRole).
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3, BookOpen, Building2, ChevronDown, ChevronRight, CircleUser, ExternalLink, LayoutDashboard, LogOut,
  MessageSquare, Settings, ShieldCheck, Wallet, Bell, Cpu,
} from 'lucide-react';
import type { Me } from '@jm/contracts';
import { api, ApiError, fmtDateTime } from '../lib/api';
import { ErrorState, Loading } from '../components/ui';

export type NavItem = { path: string; label: string; role?: 'admin'; soon?: boolean };
export type Dept = { id: string; label: string; icon: typeof BookOpen; items: NavItem[]; role?: 'admin' };

export const DEPTS: Dept[] = [
  { id: 'editorial', label: 'Editorial', icon: BookOpen, items: [
    { path: 'revisao', label: 'Revisão médica' }, { path: 'edicoes', label: 'Edições' }, { path: 'congressos', label: 'Congressos' },
    { path: 'relatos', label: 'Integridade científica' }, { path: 'biblioteca', label: 'Biblioteca de artigos' },
  ] },
  { id: 'conteudo', label: 'Conteúdo e inteligência', icon: Cpu, items: [
    { path: 'fontes', label: 'Fontes' }, { path: 'jobs', label: 'Ingestão e automações' }, { path: 'custos', label: 'IA e custos' },
    { path: 'interativo', label: 'Modo Interativo', soon: true }, { path: 'categorias', label: 'Categorias', soon: true },
  ] },
  { id: 'comunidade', label: 'Comunidade', icon: MessageSquare, items: [
    { path: 'comentarios', label: 'Comentários' }, { path: 'solicitacoes', label: 'Suporte' }, { path: 'avaliacoes', label: 'Avaliações' },
  ] },
  { id: 'financeiro', label: 'Financeiro', icon: Wallet, role: 'admin', items: [
    { path: 'planos', label: 'Planos e cupons' }, { path: 'assinaturas', label: 'Assinaturas' }, { path: 'transacoes', label: 'Transações' },
  ] },
  { id: 'crescimento', label: 'Crescimento', icon: BarChart3, items: [
    { path: 'analytics', label: 'Analytics de produto', soon: true }, { path: 'marketing', label: 'Marketing', soon: true }, { path: 'newsletter', label: 'Newsletter e notificações', soon: true },
  ] },
  { id: 'sistema', label: 'Sistema', icon: Settings, role: 'admin', items: [
    { path: 'flags', label: 'Feature flags' }, { path: 'monitoramento', label: 'Monitoramento', soon: true }, { path: 'integracoes', label: 'Integrações', soon: true },
  ] },
  { id: 'administracao', label: 'Administração', icon: Building2, role: 'admin', items: [
    { path: 'usuarios', label: 'Usuários' }, { path: 'equipe', label: 'Gestão da equipe' }, { path: 'auditoria', label: 'Auditoria' },
  ] },
];

export const findItem = (tab: string) => {
  for (const d of DEPTS) for (const i of d.items) if (i.path === tab) return { dept: d, item: i };
  return null;
};

const initials = (me: Me) => (me.displayName || me.email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
const roleLabel = (r: string) => (r === 'admin' ? 'Administrador' : r === 'editor' ? 'Editor' : 'Leitor');

function Sidebar({ me, tab }: { me: Me; tab: string }) {
  const current = findItem(tab)?.dept.id ?? (tab ? '' : 'home');
  const [open, setOpen] = useState<string>(current);
  useEffect(() => setOpen(current), [current]);
  const itemCls = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-9 items-center gap-2.5 rounded-lg px-3 text-sm no-underline ${isActive ? 'bg-[#2E2A25] font-semibold text-white' : 'text-[#D9D1C2] hover:bg-[#26231F]'}`;
  return (
    <aside className="sticky top-0 flex h-dvh w-[264px] shrink-0 flex-col bg-[#1C1A17] px-3 py-5 text-[#D9D1C2]">
      <Link to="/admin" className="mb-5 flex items-center gap-2.5 px-2 no-underline">
        <span className="grid size-8 place-items-center rounded bg-[#7A1E2C] font-serif text-[0.6rem] leading-[0.7rem] font-semibold text-white">IN<br />DI</span>
        <span><span className="block text-sm font-semibold text-white">Index Discovery</span><span className="block text-xs text-[#A39C8F]">Painel da equipe</span></span>
      </Link>
      <nav aria-label="Painel" className="-mx-1 flex-1 overflow-y-auto px-1">
        <NavLink to="/admin" end className={itemCls}><LayoutDashboard size={16} aria-hidden /> Visão geral</NavLink>
        {DEPTS.filter((d) => !d.role || me.role === 'admin').map((d) => {
          const items = d.items.filter((i) => !i.role || me.role === 'admin');
          const isOpen = open === d.id;
          return (
            <div key={d.id} className="mt-3">
              <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? '' : d.id)} className="flex min-h-8 w-full items-center justify-between px-3 text-xs font-medium text-[#A39C8F] hover:text-white">
                {d.label}{isOpen ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
              </button>
              {isOpen && <div className="mt-1 grid gap-0.5">{items.map((i) => (i.soon
                ? <span key={i.path} className="flex min-h-9 items-center justify-between rounded-lg px-3 text-sm text-[#6F685D]" title="Ainda não implementado">{i.label}<span className="text-[0.65rem]">em breve</span></span>
                : <NavLink key={i.path} to={`/admin/${i.path}`} className={itemCls}>{i.label}</NavLink>))}</div>}
            </div>
          );
        })}
      </nav>
      <AccountCard me={me} />
    </aside>
  );
}

function AccountCard({ me }: { me: Me }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  const qc = useQueryClient();
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  const logout = async () => { await api('/auth/logout', { method: 'POST' }); qc.clear(); nav('/'); };
  const go = (p: string) => { setOpen(false); nav(p); };
  return (
    <div ref={ref} className="relative mt-3 border-t border-[#2E2A25] pt-3">
      {open && (
        <div role="menu" className="absolute bottom-full left-0 z-30 mb-2 w-[272px] rounded-xl border border-line bg-surface py-2 text-ink shadow-[0_8px_24px_rgba(28,26,23,0.16)]">
          <div className="flex items-center gap-3 px-4 pt-2 pb-3"><Avatar me={me} size={36} /><span className="min-w-0"><span className="block truncate font-semibold">{me.displayName || 'Sua conta'}</span><span className="block truncate text-xs text-muted">{me.email}</span></span></div>
          <hr className="m-0 border-line" />
          {[['Meu perfil', '/admin/conta/dados', CircleUser], ['Segurança da conta', '/admin/conta/seguranca', ShieldCheck], ['Notificações', '/admin/conta/notificacoes', Bell], ['Preferências', '/admin/conta/preferencias', Settings]].map(([l, p, I]) => {
            const Icon = I as typeof Bell;
            return <button key={l as string} role="menuitem" type="button" onClick={() => go(p as string)} className="flex min-h-10 w-full items-center gap-2.5 px-4 text-left text-sm font-medium hover:bg-paper"><Icon size={16} aria-hidden className="text-muted" />{l as string}</button>;
          })}
          <hr className="my-1 border-line" />
          <button role="menuitem" type="button" onClick={() => go('/')} className="flex min-h-10 w-full items-center gap-2.5 px-4 text-left text-sm font-medium hover:bg-paper"><ExternalLink size={16} aria-hidden className="text-muted" />Ver o site como leitor</button>
          <hr className="my-1 border-line" />
          <button role="menuitem" type="button" onClick={() => { setOpen(false); setConfirm(true); }} className="flex min-h-10 w-full items-center gap-2.5 px-4 text-left text-sm font-medium text-primary hover:bg-paper"><LogOut size={16} aria-hidden />Sair</button>
        </div>
      )}
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left ${open ? 'bg-[#2E2A25]' : 'hover:bg-[#26231F]'}`}>
        <Avatar me={me} size={30} />
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{me.displayName || me.email}</span><span className="block text-xs text-[#A39C8F]">{roleLabel(me.role)}</span></span>
      </button>
      {confirm && (
        <Dialog title="Sair do painel?" onClose={() => setConfirm(false)}>
          <p className="m-0 text-muted">Você sai só deste aparelho. Alterações não salvas serão perdidas.</p>
          <div className="flex justify-end gap-3"><button type="button" className="btn btn-ghost" onClick={() => setConfirm(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={logout}>Sair</button></div>
        </Dialog>
      )}
    </div>
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} className="m-auto w-[480px] max-w-[92vw] rounded-2xl border-0 bg-surface p-0 text-ink backdrop:bg-[#1C1A17]/45">
      <div className="grid gap-4 p-7"><h2 className="m-0 font-serif text-2xl font-semibold">{title}</h2>{children}</div>
    </dialog>
  );
}

function Avatar({ me, size }: { me: Me; size: number }) {
  return me.avatarUrl
    ? <img src={me.avatarUrl} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
    : <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-primary-soft font-semibold text-primary" style={{ width: size, height: size, fontSize: size * 0.36 }}>{initials(me)}</span>;
}

export function AdminShell({ me, tab, crumbs, title, subtitle, actions, children }: { me: Me; tab: string; crumbs: string[]; title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  useEffect(() => { document.title = `${title} · Painel · Index Discovery`; }, [title]);
  return (
    <div className="flex min-h-dvh bg-[#F3EEE3] text-ink">
      <a href="#painel" className="skip-link">Pular para o conteúdo</a>
      <Sidebar me={me} tab={tab} />
      <main id="painel" tabIndex={-1} className="min-w-0 flex-1 px-12 py-8 outline-none">
        <div className="mx-auto grid max-w-[1080px] gap-9">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="grid gap-2">
              <p className="m-0 text-[13px] text-muted">{['Painel', ...crumbs].join('  /  ')}</p>
              <h1 className="m-0 font-serif text-[32px] leading-tight font-semibold tracking-[-0.01em]">{title}</h1>
              {subtitle && <p className="m-0 text-sm text-muted">{subtitle}</p>}
            </div>
            {actions && <div className="flex gap-3">{actions}</div>}
          </header>
          {children}
        </div>
      </main>
    </div>
  );
}

export function Soon({ label }: { label: string }) {
  return <div className="rounded-xl border border-line bg-surface p-6"><p className="m-0 font-semibold">{label} ainda não foi implementado</p><p className="mt-1 mb-0 text-sm text-muted">A tela está desenhada no Figma e entra numa próxima fase.</p></div>;
}

// ---------- Avaliações e sugestões ----------
type Evaluation = { id: string; createdAt: string; nps: number | null; hasScreenshot: boolean; who: { name: string | null; email: string } | null; answers: Record<string, unknown> };
const npsClass = (n: number | null) => (n === null ? null : n >= 9 ? ['Promotor', 'text-success bg-success-soft'] : n >= 7 ? ['Neutro', 'text-muted bg-[#EAE3D4]'] : ['Detrator', 'text-primary bg-primary-soft']);
const showAnswer = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : String(v));

export function Evaluations() {
  const q = useQuery({ queryKey: ['admin', 'evaluations'], queryFn: () => api<{ summary: { total: number; withNps: number; promoters: number; passives: number; detractors: number; nps: number | null }; items: Evaluation[] }>('/admin/evaluations') });
  const [sel, setSel] = useState<Evaluation | null>(null);
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const { summary: s, items } = q.data!;
  return (
    <>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[['Respostas', s.total, 'no total'], ['NPS', s.nps ?? '—', `${s.withNps} notas`], ['Promotores', s.promoters, 'nota 9 ou 10'], ['Detratores', s.detractors, 'nota 0 a 6']].map(([l, v, d]) => (
          <div key={l as string} className="border-t border-ink pt-3"><p className="m-0 text-[13px] text-muted">{l}</p><p className="tnum m-0 font-serif text-3xl font-semibold">{v}</p><p className="m-0 text-xs text-muted">{d}</p></div>
        ))}
      </div>
      <section className="grid gap-4">
        <h2 className="m-0 border-b border-ink pb-3 font-serif text-[22px] font-semibold">Respostas</h2>
        {!items.length ? <p className="text-muted">Nenhuma resposta ainda.</p> : (
          <table className="tnum w-full border-collapse text-left text-sm">
            <thead><tr className="text-xs text-muted"><th scope="col" className="pb-2 font-medium">Quem respondeu</th><th scope="col" className="pb-2 font-medium">Data</th><th scope="col" className="pb-2 font-medium">NPS</th><th scope="col" className="pb-2 font-medium" /></tr></thead>
            <tbody>{items.map((e) => { const c = npsClass(e.nps); return (
              <tr key={e.id} className="border-t border-line">
                <td className="py-3">{e.who ? <><span className="block font-semibold">{e.who.name || e.who.email}</span><span className="text-xs text-muted">{e.who.email}</span></> : <span className="text-muted">Resposta anônima</span>}</td>
                <td className="py-3 text-muted">{fmtDateTime(e.createdAt)}</td>
                <td className="py-3">{e.nps ?? '—'} {c && <span className={`ml-1 rounded-full px-2 py-0.5 text-xs font-semibold ${c[1]}`}>{c[0]}</span>}</td>
                <td className="py-3 text-right"><button type="button" className="font-semibold text-primary" onClick={() => setSel(e)}>Ver resposta</button></td>
              </tr>); })}</tbody>
          </table>
        )}
      </section>
      {sel && <Drawer title={sel.who ? `Resposta de ${sel.who.name || sel.who.email}` : 'Resposta anônima'} onClose={() => setSel(null)}>
        <p className="m-0 text-sm text-muted">{fmtDateTime(sel.createdAt)}</p>
        <dl className="m-0 grid">{Object.entries(sel.answers).map(([k, v]) => <div key={k} className="grid grid-cols-[140px_1fr] gap-3 border-t border-line py-2.5 text-sm"><dt className="text-muted">{k.replace(/^q(\d+)/, 'Pergunta $1 · ')}</dt><dd className="m-0 font-medium break-words">{showAnswer(v)}</dd></div>)}</dl>
        {sel.hasScreenshot && <img alt="Captura enviada pelo leitor" src={`/api/v1/admin/evaluations/${sel.id}/screenshot`} className="max-w-full rounded-lg border border-line" />}
      </Drawer>}
    </>
  );
}

/** Painel lateral: cantos esquerdos arredondados e alça de arrastar (comentários do Figma de 03/12/2026). */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} className="m-0 ml-auto h-dvh max-h-dvh w-[520px] max-w-[92vw] rounded-l-2xl border-0 bg-surface p-0 text-ink backdrop:bg-[#1C1A17]/45">
      <span aria-hidden className="absolute top-1/2 left-2 h-12 w-1 -translate-y-1/2 rounded-full bg-[#C8BEAA]" />
      <div className="grid gap-4 p-7">
        <div className="flex items-start justify-between gap-3"><h2 className="m-0 font-serif text-[22px] font-semibold">{title}</h2><button type="button" className="text-muted" aria-label="Fechar" onClick={onClose}>✕</button></div>
        {children}
      </div>
    </dialog>
  );
}

// ---------- Gestão da equipe ----------
export function Team() {
  const q = useQuery({ queryKey: ['admin', 'team'], queryFn: () => api<{ monthStart: string; items: Record<string, string | number | null>[] }>('/admin/team') });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const items = q.data!.items;
  const total = items.reduce((a, r) => a + Number(r.reviews_month ?? 0), 0);
  return (
    <>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {[['Pessoas na equipe', items.length], ['Revisões no mês', total], ['Sem 2 fatores / e-mail não comprovado', items.filter((r) => !r.verified_at).length]].map(([l, v]) => (
          <div key={l as string} className="border-t border-ink pt-3"><p className="m-0 text-[13px] text-muted">{l}</p><p className="tnum m-0 font-serif text-3xl font-semibold">{v}</p></div>
        ))}
      </div>
      <section className="grid gap-4">
        <h2 className="m-0 border-b border-ink pb-3 font-serif text-[22px] font-semibold">Pessoas</h2>
        <table className="tnum w-full border-collapse text-left text-sm">
          <thead><tr className="text-xs text-muted">{['Pessoa', 'Papel', 'Revisões no mês', 'Total', 'Última revisão', 'Último acesso'].map((h) => <th key={h} scope="col" className="pb-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>{items.map((r) => (
            <tr key={String(r.id)} className="border-t border-line">
              <td className="py-3"><span className="block font-semibold">{r.display_name || r.email}</span><span className="text-xs text-muted">{r.email}</span></td>
              <td className="py-3">{roleLabel(String(r.role))}{r.status === 'disabled' && <span className="ml-1 text-xs text-primary">(desativado)</span>}</td>
              <td className="py-3">{r.reviews_month}</td><td className="py-3">{r.reviews_total}</td>
              <td className="py-3 text-muted">{r.last_review_at ? fmtDateTime(String(r.last_review_at)) : '—'}</td>
              <td className="py-3 text-muted">{r.last_seen_at ? fmtDateTime(String(r.last_seen_at)) : '—'}</td>
            </tr>))}</tbody>
        </table>
        <p className="m-0 text-xs text-muted">Mede só o trabalho registrado no painel (revisões). Meta de prazo e unidade de entrega por papel: [PENDENTE]. Para mudar o papel de alguém, use Usuários.</p>
      </section>
    </>
  );
}

// ---------- Meu perfil (Dados, Segurança, Notificações, Preferências) ----------
export const ACCOUNT_TABS: [string, string][] = [['dados', 'Dados'], ['seguranca', 'Segurança'], ['notificacoes', 'Notificações'], ['preferencias', 'Preferências']];

export function Account({ me, sub }: { me: Me; sub: string }) {
  return (
    <>
      <nav aria-label="Minha conta" className="flex gap-6 border-b border-line">
        {ACCOUNT_TABS.map(([p, l]) => <NavLink key={p} to={`/admin/conta/${p}`} className={({ isActive }) => `-mb-px border-b-2 pb-2.5 text-sm no-underline ${isActive ? 'border-primary font-semibold text-ink' : 'border-transparent font-medium text-muted'}`}>{l}</NavLink>)}
      </nav>
      {sub === 'seguranca' ? <Security /> : sub === 'notificacoes' || sub === 'preferencias' ? <Soon label={sub === 'notificacoes' ? 'Configurar notificações' : 'Preferências do painel'} /> : <Data me={me} />}
    </>
  );
}

function Field({ label, value, help }: { label: string; value: string; help?: string }) {
  return <div className="grid gap-1.5"><span className="text-[13px] font-medium">{label}</span><span className="rounded-lg border border-[#C8BEAA] bg-[#F3EEE3] px-3 py-2.5 text-muted">{value}</span>{help && <span className="text-xs text-muted">{help}</span>}</div>;
}

function Data({ me }: { me: Me }) {
  return (
    <div className="flex flex-wrap gap-8">
      <div className="flex w-[280px] flex-col items-center gap-3 rounded-xl border border-line bg-surface p-6">
        <Avatar me={me} size={88} />
        <p className="m-0 font-serif text-[22px] font-semibold">{me.displayName || 'Sem nome'}</p>
        <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">{roleLabel(me.role)}</span>
        <Link to="/perfil" className="btn btn-ghost no-underline">Editar foto e nome</Link>
      </div>
      <div className="grid min-w-[320px] flex-1 grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Nome de exibição" value={me.displayName || '—'} />
        <Field label="E-mail de acesso" value={me.email} />
        <Field label="Papel" value={roleLabel(me.role)} help="Só outro administrador pode mudar o seu papel." />
        <Field label="Registro profissional (CRM)" value="[PENDENTE]" help="Regra a definir." />
      </div>
    </div>
  );
}

function Security() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['me', 'sessions'], queryFn: () => api<{ items: { id: string; createdAt: string; lastSeenAt: string | null; current: boolean }[] }>('/me/sessions') });
  const done = () => qc.invalidateQueries({ queryKey: ['me', 'sessions'] });
  const others = useMutation({ mutationFn: () => api('/me/sessions/revoke-others', { method: 'POST' }), onSuccess: done });
  const one = useMutation({ mutationFn: (id: string) => api(`/me/sessions/${id}`, { method: 'DELETE' }), onSuccess: done });
  const err = (others.error || one.error) as ApiError | null;
  return (
    <div className="grid gap-8">
      <section className="grid gap-4">
        <h2 className="m-0 border-b border-ink pb-3 font-serif text-[22px] font-semibold">Senha e login</h2>
        <div className="flex flex-wrap items-end gap-4"><div className="min-w-[280px] flex-1"><Field label="Senha" value="••••••••••" /></div><Link to="/senha" className="btn btn-ghost no-underline">Alterar senha</Link></div>
      </section>
      <section className="grid gap-4">
        <div className="flex items-end justify-between gap-3 border-b border-ink pb-3"><h2 className="m-0 font-serif text-[22px] font-semibold">Sessões ativas</h2><button type="button" className="btn btn-danger" disabled={others.isPending} onClick={() => others.mutate()}>Sair das outras sessões</button></div>
        {err && <p role="alert" className="m-0 text-danger">{err.message}</p>}
        {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : (
          <table className="w-full border-collapse text-left text-sm">
            <thead><tr className="text-xs text-muted"><th scope="col" className="pb-2 font-medium">Sessão</th><th scope="col" className="pb-2 font-medium">Último acesso</th><th scope="col" className="pb-2 font-medium" /></tr></thead>
            <tbody>{q.data!.items.map((s) => (
              <tr key={s.id} className="border-t border-line">
                <td className="py-3">Entrou em {fmtDateTime(s.createdAt)}</td>
                <td className="py-3 text-muted">{s.lastSeenAt ? fmtDateTime(s.lastSeenAt) : '—'}</td>
                <td className="py-3 text-right">{s.current ? <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">Atual</span> : <button type="button" className="font-semibold text-primary" onClick={() => one.mutate(s.id)}>Encerrar</button>}</td>
              </tr>))}</tbody>
          </table>
        )}
      </section>
    </div>
  );
}


// ---------- Fase 2: biblioteca, assinaturas, transações ----------
const AN: Record<string, [string, string]> = {
  in_review: ['Em revisão', 'bg-[#F6EACD] text-[#7C4E06]'], blocked: ['Bloqueada', 'bg-primary-soft text-primary'], rejected: ['Rejeitada', 'bg-primary-soft text-primary'],
  published: ['Publicada', 'bg-success-soft text-success'], demo: ['Demonstração', 'bg-[#EAE3D4] text-muted'],
};
const Chip = ({ k }: { k: string | null }) => { const c = (k && AN[k]) || ['Sem análise', 'bg-[#EAE3D4] text-muted']; return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${c[1]}`}>{c[0]}</span>; };
const H2 = ({ children, meta }: { children: React.ReactNode; meta?: React.ReactNode }) => <div className="flex items-end justify-between gap-3 border-b border-ink pb-3"><h2 className="m-0 font-serif text-[22px] font-semibold">{children}</h2>{meta && <span className="text-[13px] font-medium text-muted">{meta}</span>}</div>;

export function Library() {
  const [q, setQ] = useState('');
  const [st, setSt] = useState('');
  const params = new URLSearchParams({ ...(q && { q }), ...(st && { status: st }) }).toString();
  const r = useQuery({ queryKey: ['admin', 'library', params], queryFn: () => api<{ items: Record<string, string | number | null>[]; counts: { status: string | null; n: number }[] }>(`/admin/library${params ? `?${params}` : ''}`) });
  const count = (k: string | null) => r.data?.counts.find((c) => c.status === k)?.n ?? 0;
  const tabs: [string, string, number][] = [['', 'Todos', r.data?.counts.reduce((a, c) => a + c.n, 0) ?? 0], ['in_review', 'Em revisão', count('in_review')], ['published', 'Publicados', count('published')], ['blocked', 'Bloqueados', count('blocked')], ['none', 'Sem análise', count(null)]];
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <input type="search" className="input !w-80" placeholder="Buscar por título, DOI ou PMID" aria-label="Buscar artigos" value={q} onChange={(e) => setQ(e.target.value)} />
        <div role="tablist" aria-label="Situação" className="flex rounded-lg bg-[#EAE3D4] p-[3px]">{tabs.map(([k, l, n]) => <button key={k} role="tab" aria-selected={st === k} type="button" onClick={() => setSt(k)} className={`rounded-md px-3 py-1.5 text-[13px] ${st === k ? 'bg-white font-semibold text-ink' : 'font-medium text-muted'}`}>{l} <span className="text-xs text-muted">{n}</span></button>)}</div>
      </div>
      {r.isLoading ? <Loading /> : r.error ? <ErrorState error={r.error} /> : !r.data!.items.length ? <p className="text-muted">Nenhum artigo com esses filtros.</p> : (
        <table className="tnum w-full border-collapse text-left text-sm">
          <thead><tr className="text-xs text-muted">{['Artigo', 'Fonte', 'Publicação', 'Análise', ''].map((h) => <th key={h} scope="col" className="pb-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>{r.data!.items.map((a) => (
            <tr key={String(a.id)} className="border-t border-line align-top">
              <td className="max-w-[460px] py-3"><span className="block font-semibold">{a.original_title}</span><span className="text-xs text-muted">{[a.journal, a.doi && `DOI ${a.doi}`, a.pmid && `PMID ${a.pmid}`].filter(Boolean).join(' · ')}{a.is_demo ? ' · fictício' : ''}{a.retraction_status !== 'none' ? ' · retratação' : ''}</span></td>
              <td className="py-3 text-muted">{a.source}</td>
              <td className="py-3 text-muted">{a.pub_date ? String(a.pub_date).slice(0, 10).split('-').reverse().join('/') : '—'}</td>
              <td className="py-3"><Chip k={a.analysis_status as string | null} />{a.analysis_version ? <span className="ml-1 text-xs text-muted">v{a.analysis_version}</span> : null}</td>
              <td className="py-3 text-right"><Link to={`/artigos/${a.slug}`} className="font-semibold text-primary no-underline">Abrir</Link></td>
            </tr>))}</tbody>
        </table>
      )}
    </>
  );
}

const SUB: Record<string, [string, string]> = { active: ['Ativa', 'bg-success-soft text-success'], incomplete: ['Pendente', 'bg-[#F6EACD] text-[#7C4E06]'], past_due: ['Atrasada', 'bg-primary-soft text-primary'], canceled: ['Cancelada', 'bg-[#EAE3D4] text-muted'], trialing: ['Em teste', 'bg-[#EAE3D4] text-muted'] };
const brl = (c: number | null) => (c === null || c === undefined ? '—' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(c / 100));

export function Subscriptions() {
  const r = useQuery({ queryKey: ['admin', 'subscriptions'], queryFn: () => api<{ items: Record<string, string | number | null>[]; byStatus: { status: string; n: number }[]; mrrCents: number }>('/admin/subscriptions') });
  if (r.isLoading) return <Loading />;
  if (r.error) return <ErrorState error={r.error} />;
  const d = r.data!;
  const n = (k: string) => d.byStatus.find((x) => x.status === k)?.n ?? 0;
  return (
    <>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[['MRR (ativas)', brl(d.mrrCents)], ['Ativas', n('active')], ['Pendentes', n('incomplete')], ['Canceladas', n('canceled')]].map(([l, v]) => <div key={l as string} className="border-t border-ink pt-3"><p className="m-0 text-[13px] text-muted">{l}</p><p className="tnum m-0 font-serif text-3xl font-semibold">{v}</p></div>)}
      </div>
      <section className="grid gap-4">
        <H2 meta="gateway em modo de teste">Assinaturas</H2>
        {!d.items.length ? <p className="text-muted">Nenhuma assinatura ainda.</p> : (
          <table className="tnum w-full border-collapse text-left text-sm">
            <thead><tr className="text-xs text-muted">{['Pessoa', 'Plano', 'Valor', 'Forma', 'Situação', 'Desde'].map((h) => <th key={h} scope="col" className="pb-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>{d.items.map((s) => { const c = SUB[String(s.status)] ?? [String(s.status), '']; return (
              <tr key={String(s.id)} className="border-t border-line">
                <td className="py-3"><span className="block font-semibold">{s.display_name || s.email}</span><span className="text-xs text-muted">{s.email}</span></td>
                <td className="py-3">{s.plan}{s.coupon_code ? <span className="block text-xs text-muted">cupom {s.coupon_code}</span> : null}</td>
                <td className="py-3">{brl(s.amount_cents as number | null)}</td>
                <td className="py-3 text-muted">{s.payment_method === 'card' ? 'Cartão' : s.payment_method === 'pix' ? 'Pix' : s.payment_method === 'boleto' ? 'Boleto' : '—'}</td>
                <td className="py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${c[1]}`}>{c[0]}</span>{s.cancel_at_period_end ? <span className="block text-xs text-muted">cancela no fim do período</span> : null}</td>
                <td className="py-3 text-muted">{fmtDateTime(String(s.created_at))}</td>
              </tr>); })}</tbody>
          </table>
        )}
      </section>
    </>
  );
}

export function Transactions() {
  const r = useQuery({ queryKey: ['admin', 'transactions'], queryFn: () => api<{ items: Record<string, string | null>[] }>('/admin/transactions') });
  if (r.isLoading) return <Loading />;
  if (r.error) return <ErrorState error={r.error} />;
  return (
    <section className="grid gap-4">
      <H2 meta="eventos recebidos do gateway (modo de teste)">Transações</H2>
      {!r.data!.items.length ? <p className="text-muted">Nenhum evento de pagamento ainda.</p> : (
        <table className="w-full border-collapse text-left text-sm">
          <thead><tr className="text-xs text-muted">{['Recebido', 'Gateway', 'Evento', 'Processado'].map((h) => <th key={h} scope="col" className="pb-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>{r.data!.items.map((t) => <tr key={String(t.id)} className="border-t border-line"><td className="py-3">{fmtDateTime(t.received_at)}</td><td className="py-3 text-muted">{t.provider}</td><td className="py-3 font-medium">{t.type}</td><td className="py-3 text-muted">{t.processed_at ? fmtDateTime(t.processed_at) : 'aguardando'}</td></tr>)}</tbody>
        </table>
      )}
      <p className="m-0 text-xs text-muted">Dados do cartão nunca aparecem aqui. Valores, taxas e reembolsos dependem do gateway real: [PENDENTE].</p>
    </section>
  );
}
