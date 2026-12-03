// Casca do painel da equipe, copiada do Figma "Telas Jornal Médico (Copy Tsuji)", página Dashboard (03/12/2026):
// barra lateral escura em sanfona por departamento, cartão da conta no rodapé com menu, cabeçalho com trilha.
// A UI só esconde; quem autoriza cada rota é o servidor (requireRole).
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity, ArrowLeftRight, BarChart3, Bell, BookOpen, CalendarDays, ChevronDown, ChevronRight, CircleUser, ClipboardCheck, Cpu, Database,
  Download, ExternalLink, Flag, LayoutDashboard, Layers, LibraryBig, LifeBuoy, Lock, LogOut, Mail, Megaphone, Menu, MessageSquare,
  Newspaper, Plug, Repeat, ScrollText, Search, Settings, ShieldAlert, ShieldCheck, Star, Tags, Ticket, ToggleRight, Users, UsersRound,
  Wallet, Workflow,
} from 'lucide-react';
import type { Me } from '@jm/contracts';
import { api, ApiError, fmtDateTime } from '../lib/api';
import { ErrorState, Loading } from '../components/ui';
import { Q1, Q2, Q3COLS, Q3ROWS, Q4, Q6, Q7, Q9, TITLES } from './Avaliacao';

type Icon = typeof BookOpen;
export type NavItem = { path: string; label: string; icon: Icon; role?: 'admin'; soon?: boolean; badge?: (o: Overview) => number };
export type Dept = { id: string; label: string; items: NavItem[]; role?: 'admin' };
type Overview = { reviews: Record<string, number>; jobs: Record<string, number>; openReports: number; duplicateCandidates: number };

// Nomes, ordem e ícones iguais ao Figma (página Dashboard, barra lateral v2).
export const DEPTS: Dept[] = [
  { id: 'editorial', label: 'Editorial', items: [
    { path: 'biblioteca', label: 'Biblioteca de artigos', icon: LibraryBig },
    { path: 'revisao', label: 'Revisão médica', icon: ClipboardCheck, badge: (o) => o.reviews.in_review ?? 0 },
    { path: 'edicoes', label: 'Edições', icon: Newspaper },
    { path: 'congressos', label: 'Congressos', icon: CalendarDays },
    { path: 'integridade', label: 'Integridade científica', icon: ShieldAlert, badge: (o) => o.reviews.blocked ?? 0 },
  ] },
  { id: 'conteudo', label: 'Conteúdo e inteligência', items: [
    { path: 'fontes', label: 'Fontes científicas', icon: Database },
    { path: 'jobs', label: 'Automações', icon: Workflow, badge: (o) => (o.jobs.failed ?? 0) + (o.jobs.blocked ?? 0) },
    { path: 'custos', label: 'Inteligência artificial', icon: Cpu },
    { path: 'interativo', label: 'Modo Interativo', icon: Layers, soon: true },
    { path: 'categorias', label: 'Categorias', icon: Tags, soon: true },
  ] },
  { id: 'comunidade', label: 'Comunidade', items: [
    { path: 'usuarios', label: 'Usuários', icon: Users, role: 'admin' },
    { path: 'comentarios', label: 'Comentários', icon: MessageSquare },
    { path: 'relatos', label: 'Denúncias e relatos', icon: Flag, badge: (o) => o.openReports ?? 0 },
    { path: 'solicitacoes', label: 'Central de suporte', icon: LifeBuoy },
    { path: 'avaliacoes', label: 'Avaliações', icon: Star },
  ] },
  { id: 'financeiro', label: 'Financeiro', role: 'admin', items: [
    { path: 'financeiro', label: 'Visão financeira', icon: Wallet, soon: true },
    { path: 'assinaturas', label: 'Assinaturas', icon: Repeat },
    { path: 'transacoes', label: 'Transações', icon: ArrowLeftRight },
    { path: 'planos', label: 'Planos e cupons', icon: Ticket },
  ] },
  { id: 'crescimento', label: 'Crescimento', items: [
    { path: 'analytics', label: 'Analytics de produto', icon: BarChart3, soon: true },
    { path: 'marketing', label: 'Marketing', icon: Megaphone, soon: true },
    { path: 'newsletter', label: 'Newsletter e notificações', icon: Mail, soon: true },
  ] },
  { id: 'sistema', label: 'Sistema', role: 'admin', items: [
    { path: 'monitoramento', label: 'Monitoramento', icon: Activity },
    { path: 'flags', label: 'Feature flags', icon: ToggleRight },
    { path: 'integracoes', label: 'Integrações', icon: Plug, soon: true },
  ] },
  { id: 'administracao', label: 'Administração', role: 'admin', items: [
    { path: 'equipe', label: 'Equipe e permissões', icon: UsersRound },
    { path: 'gestao', label: 'Gestão da equipe', icon: BarChart3 },
    { path: 'seguranca', label: 'Segurança e LGPD', icon: Lock, soon: true },
    { path: 'auditoria', label: 'Auditoria', icon: ScrollText },
    { path: 'configuracoes', label: 'Configurações gerais', icon: Settings, soon: true },
  ] },
];

export const findItem = (tab: string) => {
  for (const d of DEPTS) for (const i of d.items) if (i.path === tab) return { dept: d, item: i };
  return null;
};

const initials = (me: Me) => (me.displayName || me.email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
const roleLabel = (r: string) => (r === 'admin' ? 'Administrador' : r === 'editor' ? 'Editor' : 'Leitor');

function Sidebar({ me, tab, mobileOpen, onSearch }: { me: Me; tab: string; mobileOpen: boolean; onSearch: () => void }) {
  const current = findItem(tab)?.dept.id ?? (tab ? '' : 'editorial');
  const [open, setOpen] = useState<string>(current);
  useEffect(() => setOpen(current), [current]);
  const ov = useQuery({ queryKey: ['admin', '/admin/overview'], queryFn: () => api<Overview>('/admin/overview'), staleTime: 60_000 });
  const itemCls = ({ isActive }: { isActive: boolean }) =>
    `flex h-9 items-center gap-2.5 rounded-md px-3 text-sm no-underline transition-colors ${isActive ? 'bg-[#342F29] font-semibold text-[#FFFCF5]' : 'text-[#D9D1C2] hover:bg-[#282521]'}`;
  return (
    <aside className={`${mobileOpen ? 'fixed inset-y-0 left-0 z-40 flex' : 'hidden'} h-dvh w-[264px] shrink-0 flex-col bg-[#1C1A17] px-4 py-5 text-[#D9D1C2] lg:sticky lg:top-0 lg:flex`}>
      <Link to="/admin" className="mb-5 flex items-center gap-2.5 no-underline">
        <span aria-hidden className="grid size-9 shrink-0 place-content-center rounded-[2px] bg-[#7A1E2C] text-center font-serif text-[13px] leading-[14px] font-bold text-[#F4EFE3]"><span>IN</span><span>DI</span></span>
        <span><span className="block text-sm font-semibold text-[#E8E2D4]">Index Discovery</span><span className="block text-xs text-[#AAA192]">Painel da equipe</span></span>
      </Link>
      <button type="button" onClick={onSearch} className="mb-4 flex h-[37px] items-center gap-2 rounded-lg bg-[#282521] px-3 text-[13px] text-[#AAA192]"><Search size={16} strokeWidth={1.5} aria-hidden /> Buscar<kbd className="ml-auto rounded border border-[#3A352E] px-1.5 font-sans text-[11px] font-medium">Ctrl K</kbd></button>
      <nav aria-label="Painel" className="-mx-1 flex-1 overflow-y-auto px-1">
        <NavLink to="/admin" end className={itemCls}><LayoutDashboard size={20} strokeWidth={1.5} aria-hidden /> Visão geral</NavLink>
        {DEPTS.filter((d) => !d.role || me.role === 'admin').map((d) => {
          const items = d.items.filter((i) => !i.role || me.role === 'admin');
          const total = ov.data ? items.reduce((a, i) => a + (i.badge?.(ov.data) ?? 0), 0) : 0;
          const isOpen = open === d.id;
          return (
            <div key={d.id} className="mt-2">
              <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? '' : d.id)} className="flex h-[29px] w-full items-center gap-2 px-1 text-xs font-semibold text-[#AAA192] hover:text-[#E8E2D4]">
                <span className="flex-1 text-left">{d.label}</span>{!isOpen && total > 0 && <span className="tnum font-medium">{total}</span>}{isOpen ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
              </button>
              {isOpen && <div className="mt-0.5 grid gap-0.5">{items.map((i) => {
                const n = ov.data && i.badge ? i.badge(ov.data) : 0;
                return (
                  <NavLink key={i.path} to={`/admin/${i.path}`} className={itemCls}>
                    <i.icon size={18} strokeWidth={1.5} aria-hidden className="shrink-0" /><span className="flex-1 truncate">{i.label}</span>{n > 0 && <span className="tnum text-xs font-medium text-[#AAA192]">{n}</span>}
                  </NavLink>
                );
              })}</div>}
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
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  useEffect(() => { document.title = `${title} · Painel · Index Discovery`; setMenu(false); }, [title]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(true); } };
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  }, []);
  const dense = typeof localStorage !== 'undefined' && localStorage.getItem('admin:densidade') === 'compacta';
  return (
    <div className={`flex min-h-dvh bg-[#F3EEE3] text-ink ${dense ? 'admin-dense' : ''}`}>
      <a href="#painel" className="skip-link">Pular para o conteúdo</a>
      <Sidebar me={me} tab={tab} mobileOpen={menu} onSearch={() => setSearch(true)} />
      {menu && <button type="button" aria-label="Fechar menu" className="fixed inset-0 z-30 bg-[#1C1A17]/45 lg:hidden" onClick={() => setMenu(false)} />}
      <main id="painel" tabIndex={-1} className="min-w-0 flex-1 px-5 py-6 outline-none md:px-12 md:py-8">
        <div className="mx-auto grid max-w-[1080px] gap-9">
          <div className="flex items-center justify-between gap-3 lg:hidden">
            <button type="button" className="btn btn-ghost" onClick={() => setMenu(true)}><Menu size={16} aria-hidden /> Menu</button>
            <button type="button" className="btn btn-ghost" onClick={() => setSearch(true)} aria-label="Buscar"><Search size={16} aria-hidden /></button>
          </div>
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="grid gap-2">
              <p className="m-0 text-[13px] text-muted">{['Painel', ...crumbs].join('  /  ')}</p>
              <h1 className="m-0 font-serif text-[32px] leading-tight font-semibold tracking-[-0.01em]">{title}</h1>
              {subtitle && <p className="m-0 text-sm text-muted">{subtitle}</p>}
            </div>
            <div className="flex items-center gap-3"><Notifications />{actions}</div>
          </header>
          <div key={title} className="admin-enter grid gap-9">{children}</div>
        </div>
      </main>
      {search && <CommandSearch me={me} onClose={() => setSearch(false)} />}
    </div>
  );
}

/** Central de notificações: pendências reais tiradas de /admin/overview (nada inventado). */
function Notifications() {
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ['admin', '/admin/overview'], queryFn: () => api<{ reviews: Record<string, number>; jobs: Record<string, number>; openReports: number; duplicateCandidates: number }>('/admin/overview'), staleTime: 60_000 });
  const d = q.data;
  const all: [number, string, string][] = d ? [
    [d.reviews.in_review ?? 0, 'análises aguardando revisão', '/admin/revisao'], [d.reviews.blocked ?? 0, 'análises bloqueadas', '/admin/revisao'],
    [(d.jobs.failed ?? 0) + (d.jobs.blocked ?? 0), 'jobs com falha', '/admin/jobs'], [d.openReports ?? 0, 'relatos de erro abertos', '/admin/relatos'],
    [d.duplicateCandidates ?? 0, 'possíveis artigos duplicados', '/admin/biblioteca'],
  ] : [];
  const list = all.filter((x) => x[0] > 0);
  const nav = useNavigate();
  return (
    <div className="relative">
      <button type="button" aria-label={`Notificações${list.length ? ` (${list.length})` : ''}`} aria-expanded={open} onClick={() => setOpen(!open)} className="relative grid size-10 place-items-center rounded-lg border border-[#C8BEAA] bg-surface">
        <Bell size={16} aria-hidden />{list.length > 0 && <span className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-primary text-[0.6rem] font-semibold text-white">{list.length}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-80 rounded-xl border border-line bg-surface p-2 shadow-[0_8px_24px_rgba(28,26,23,0.16)]">
          <p className="m-0 px-3 py-2 text-sm font-semibold">Pendências</p>
          {!list.length ? <p className="m-0 px-3 pb-3 text-sm text-muted">Nada pendente agora.</p> : list.map(([n, l, to]) => (
            <button key={l} type="button" onClick={() => { setOpen(false); nav(to); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-paper"><span className="tnum min-w-6 font-semibold text-primary">{n}</span>{l}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Busca global (Ctrl K): telas do painel e artigos da biblioteca. */
function CommandSearch({ me, onClose }: { me: Me; onClose: () => void }) {
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const screens = DEPTS.filter((d) => !d.role || me.role === 'admin').flatMap((d) => d.items.filter((i) => !i.soon && (!i.role || me.role === 'admin')).map((i) => ({ label: i.label, dept: d.label, to: `/admin/${i.path}` })))
    .concat([{ label: 'Meu perfil', dept: 'Minha conta', to: '/admin/conta/dados' }, { label: 'Visão geral', dept: 'Painel', to: '/admin' }]);
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const hits = q ? screens.filter((x) => norm(x.label).includes(norm(q))) : screens.slice(0, 6);
  const arts = useQuery({ queryKey: ['admin', 'library', 'cmd', q], enabled: q.trim().length >= 3, queryFn: () => api<{ items: { slug: string; original_title: string }[] }>(`/admin/library?q=${encodeURIComponent(q.trim())}`) });
  const go = (to: string) => { onClose(); nav(to); };
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} className="mx-auto mt-[12vh] w-[640px] max-w-[92vw] rounded-2xl border-0 bg-surface p-0 text-ink backdrop:bg-[#1C1A17]/45">
      <div className="flex items-center gap-3 border-b border-line px-5 py-4"><Search size={18} aria-hidden className="text-muted" /><input autoFocus aria-label="Buscar no painel" placeholder="Buscar telas ou artigos (título, DOI, PMID)" className="w-full bg-transparent text-base outline-none" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) go(hits[0].to); }} /><kbd className="rounded border border-line px-1.5 text-xs text-muted">Esc</kbd></div>
      <div className="max-h-[50vh] overflow-y-auto p-2">
        <p className="m-0 px-3 pt-2 pb-1 text-xs font-medium text-muted">Telas</p>
        {hits.map((h) => <button key={h.to} type="button" onClick={() => go(h.to)} className="flex w-full justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-paper"><span className="font-medium">{h.label}</span><span className="text-xs text-muted">{h.dept}</span></button>)}
        {q.trim().length >= 3 && <>
          <p className="m-0 px-3 pt-3 pb-1 text-xs font-medium text-muted">Artigos</p>
          {arts.isLoading ? <p className="m-0 px-3 py-2 text-sm text-muted">Buscando…</p> : !arts.data?.items.length ? <p className="m-0 px-3 py-2 text-sm text-muted">Nenhum artigo.</p> : arts.data.items.slice(0, 6).map((a) => <button key={a.slug} type="button" onClick={() => go(`/artigos/${a.slug}`)} className="block w-full truncate rounded-lg px-3 py-2 text-left text-sm hover:bg-paper">{a.original_title}</button>)}
        </>}
      </div>
    </dialog>
  );
}

/** Exporta as linhas visíveis como CSV (separador ;, para abrir direto no Excel em pt-BR). */
export function CsvButton({ name, rows, cols }: { name: string; rows: Record<string, unknown>[]; cols: [string, string][] }) {
  const run = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [cols.map((c) => esc(c[1])).join(';'), ...rows.map((r) => cols.map((c) => esc(r[c[0]])).join(';'))].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  return <button type="button" className="btn btn-ghost" onClick={run} disabled={!rows.length}><Download size={16} aria-hidden /> Exportar CSV</button>;
}

/** Preferências locais deste navegador (não vão para o servidor). */
function Prefs() {
  const [dense, setDense] = useState(() => localStorage.getItem('admin:densidade') ?? 'confortavel');
  const [start, setStart] = useState(() => localStorage.getItem('admin:inicio') ?? '');
  const save = (k: string, v: string, set: (v: string) => void) => { localStorage.setItem(k, v); set(v); };
  return (
    <section className="grid max-w-xl gap-5">
      <label className="grid gap-1 text-sm font-medium">Densidade das tabelas
        <select className="input" value={dense} onChange={(e) => save('admin:densidade', e.target.value, setDense)}><option value="confortavel">Confortável</option><option value="compacta">Compacta</option></select>
      </label>
      <label className="grid gap-1 text-sm font-medium">Tela inicial ao abrir /admin
        <select className="input" value={start} onChange={(e) => save('admin:inicio', e.target.value, setStart)}><option value="">Visão geral</option>{DEPTS.flatMap((d) => d.items.filter((i) => !i.soon)).map((i) => <option key={i.path} value={i.path}>{i.label}</option>)}</select>
      </label>
      <p className="m-0 text-xs text-muted">Salvo só neste navegador.</p>
    </section>
  );
}

export function Soon({ label }: { label: string }) {
  return <div className="rounded-xl border border-line bg-surface p-6"><p className="m-0 font-semibold">{label} ainda não foi implementado</p><p className="mt-1 mb-0 text-sm text-muted">A tela está desenhada no Figma e entra numa próxima fase.</p></div>;
}

// ---------- Avaliações e sugestões ----------
type Evaluation = { id: string; createdAt: string; nps: number | null; hasScreenshot: boolean; who: { name: string | null; email: string } | null; answers: Record<string, unknown> };
const npsClass = (n: number | null) => (n === null ? null : n >= 9 ? ['Promotor', 'text-success bg-success-soft'] : n >= 7 ? ['Neutro', 'text-muted bg-[#EAE3D4]'] : ['Detrator', 'text-primary bg-primary-soft']);
const lbl = (list: readonly (readonly unknown[])[], v: unknown) => String(list.find((x) => x[0] === v)?.[1] ?? v);
const many = (list: readonly (readonly unknown[])[], v: unknown, none: string) => (v === none ? 'Nenhum' : Array.isArray(v) ? v.map((x) => lbl(list, x)).join(' · ') : '—');
// Respostas do formulário com o texto das perguntas e das opções, como o leitor viu.
const ANSWERS: [string, string, (v: unknown) => string][] = [
  ['q1Satisfaction', TITLES[0]!, (v) => `${v} · ${lbl(Q1, v)}`],
  ['q2Contribution', TITLES[1]!, (v) => lbl(Q2, v)],
  ['q3Content', TITLES[2]!, (v) => Q3ROWS.map(([k, l]) => `${l}: ${lbl(Q3COLS, (v as Record<string, unknown> | null)?.[k])}`).join(' · ')],
  ['q4Improve', TITLES[3]!, (v) => many(Q4, v, 'nenhum')],
  ['q4Other', 'Outros (pergunta 4)', (v) => String(v ?? '—')],
  ['q5Suggestion', TITLES[4]!, (v) => String(v ?? '—')],
  ['q6Useful', TITLES[5]!, (v) => (v === null ? '—' : v === 'nao_utilizei' ? 'Ainda não utilizei' : many(Q6, v, ''))],
  ['q7FindOutside', TITLES[6]!, (v) => (v === null ? '—' : lbl(Q7, v))],
  ['q8Problem', TITLES[7]!, (v) => (v === null ? '—' : v ? 'Sim' : 'Não')],
  ['q8Description', 'Descrição do problema', (v) => String(v ?? '—')],
  ['q9CostBenefit', TITLES[8]!, (v) => (v === null ? '—' : lbl(Q9, v))],
  ['q10Nps', TITLES[9]!, (v) => (v === null ? '—' : `${v} de 10`)],
];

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
        <dl className="m-0 grid">{ANSWERS.filter(([k, , f]) => k in sel.answers && (f((sel.answers as Record<string, unknown>)[k]) !== '—' || !k.match(/Other|Description/))).map(([k, t, f], i) => <div key={k} className="grid gap-1 border-t border-line py-3 text-sm"><dt className="text-muted">{/^q\d/.test(k) && !/Other|Description/.test(k) ? `${k.match(/^q(\d+)/)![1]}. ` : ''}{t}</dt><dd className="m-0 font-medium break-words" data-i={i}>{f((sel.answers as Record<string, unknown>)[k] ?? null)}</dd></div>)}</dl>
        {sel.hasScreenshot && <img alt="Captura enviada pelo leitor" src={`/api/v1/admin/evaluations/${sel.id}/screenshot`} className="max-w-full rounded-lg border border-line" />}
      </Drawer>}
    </>
  );
}

/** Painel lateral: cantos esquerdos arredondados e alça de arrastar (comentários do Figma de 03/12/2026). */
/** Painel lateral: largura fixa, entra deslizando e pode ser arrastado pela alça para a direita para fechar. */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ x: number; dx: number } | null>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const move = (e: React.PointerEvent) => {
    if (!drag.current || !ref.current) return;
    drag.current.dx = Math.max(0, e.clientX - drag.current.x);
    ref.current.style.transform = `translateX(${drag.current.dx}px)`;
  };
  const end = () => {
    const el = ref.current; const dx = drag.current?.dx ?? 0; drag.current = null;
    if (!el) return;
    el.style.transition = 'transform .28s cubic-bezier(0.32, 0.72, 0, 1)';
    if (dx > 120) { el.style.transform = 'translateX(100%)'; setTimeout(onClose, 220); } else el.style.transform = '';
    setTimeout(() => { el.style.transition = ''; }, 300);
  };
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} className="drawer m-0 ml-auto h-dvh max-h-dvh w-[520px] max-w-[92vw] overflow-visible rounded-l-2xl border-0 bg-surface p-0 text-ink backdrop:bg-[#1C1A17]/45">
      <span role="separator" aria-label="Arraste para fechar" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, dx: 0 }; }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        className="absolute top-1/2 -left-4 grid h-16 w-4 -translate-y-1/2 cursor-grab touch-none place-items-center active:cursor-grabbing"><span className="h-12 w-1 rounded-full bg-[#C8BEAA]" /></span>
      <div className="grid h-full content-start gap-4 overflow-y-auto p-7">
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
      {sub === 'seguranca' ? <Security /> : sub === 'preferencias' ? <Prefs /> : sub === 'notificacoes' ? <Soon label="Configurar notificações" /> : <Data me={me} />}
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
export const H2 = ({ children, meta }: { children: React.ReactNode; meta?: React.ReactNode }) => <div className="flex items-end justify-between gap-3 border-b border-ink pb-3"><h2 className="m-0 font-serif text-[22px] font-semibold">{children}</h2>{meta && <span className="text-[13px] font-medium text-muted">{meta}</span>}</div>;

export function Library({ initial = '' }: { initial?: string }) {
  const [q, setQ] = useState('');
  const [st, setSt] = useState(initial);
  const params = new URLSearchParams({ ...(q && { q }), ...(st && { status: st }) }).toString();
  const r = useQuery({ queryKey: ['admin', 'library', params], queryFn: () => api<{ items: Record<string, string | number | null>[]; counts: { status: string | null; n: number }[] }>(`/admin/library${params ? `?${params}` : ''}`) });
  const count = (k: string | null) => r.data?.counts.find((c) => c.status === k)?.n ?? 0;
  const tabs: [string, string, number][] = [['', 'Todos', r.data?.counts.reduce((a, c) => a + c.n, 0) ?? 0], ['in_review', 'Em revisão', count('in_review')], ['published', 'Publicados', count('published')], ['blocked', 'Bloqueados', count('blocked')], ['none', 'Sem análise', count(null)]];
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <input type="search" className="input !w-80" placeholder="Buscar por título, DOI ou PMID" aria-label="Buscar artigos" value={q} onChange={(e) => setQ(e.target.value)} />
        <div role="tablist" aria-label="Situação" className="flex rounded-lg bg-[#EAE3D4] p-[3px]">{tabs.map(([k, l, n]) => <button key={k} role="tab" aria-selected={st === k} type="button" onClick={() => setSt(k)} className={`rounded-md px-3 py-1.5 text-[13px] ${st === k ? 'bg-white font-semibold text-ink' : 'font-medium text-muted'}`}>{l} <span className="text-xs text-muted">{n}</span></button>)}</div>
        <span className="ml-auto"><CsvButton name="biblioteca" rows={r.data?.items ?? []} cols={[['original_title', 'Título'], ['journal', 'Revista'], ['doi', 'DOI'], ['pmid', 'PMID'], ['pub_date', 'Publicação'], ['analysis_status', 'Análise']]} /></span>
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
        <div className="flex items-end justify-between gap-3"><H2 meta="gateway em modo de teste">Assinaturas</H2><CsvButton name="assinaturas" rows={d.items} cols={[['display_name', 'Nome'], ['email', 'E-mail'], ['plan', 'Plano'], ['amount_cents', 'Valor (centavos)'], ['payment_method', 'Forma'], ['status', 'Situação'], ['created_at', 'Desde']]} /></div>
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
