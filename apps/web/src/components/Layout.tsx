import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Bookmark, CalendarDays, ChevronDown, PanelLeft, LayoutGrid, Newspaper, Star, ChevronRight, Clock, Mail, Menu, Monitor, Moon, Search, SlidersHorizontal, Sun, UserRound, X } from 'lucide-react';
import { IndiLogo, IndiMark } from './Brand';
import SubscriptionPrompt from './SubscriptionPrompt';
import { useQuery } from '@tanstack/react-query';
import type { EditionDto, SubscriptionDto } from '@jm/contracts';
import { api, fmtLongDate, useConfig, useMe, useTopics } from '../lib/api';
import ScrollRow from './ScrollRow';
import { startSiteMotion } from '../lib/motion';
import { useReadingPrefs } from '../lib/prefs';
import EvaluationReminder from './EvaluationReminder';
import SiteSignals from './SiteSignals';

export type LayoutCtx = ReturnType<typeof useReadingPrefs>;


// Cartão do leitor no cabeçalho: avatar, nome, atalhos (Salvos, Histórico) e Entrar ou menu da conta.
function ReaderCard() {
  const me = useMe();
  if (me.isLoading) return <span className="h-14 w-72" aria-hidden />;
  const u = me.data;
  const guest = !u || u.isGuest;
  if (guest) return null; // visitante vê só o botão Entrar
  const name = !u || u.isGuest ? 'Visitante' : u.displayName ?? u.email.split('@')[0]!;
  return (
    <div className="reader-card">
      <span className="reader-avatar overflow-hidden" aria-hidden>{u.avatarUrl ? <img src={u.avatarUrl} alt="" className="size-full object-cover" /> : name[0]!.toUpperCase()}</span>
      <div className="grid gap-0.5">
        <Link to="/perfil" className="text-sm font-semibold text-ink no-underline hover:underline">{name}</Link>
        {guest
          ? <Link to="/entrar" className="link text-[13px]">Entre para personalizar sua capa</Link>
          : <Link to="/configuracoes" className="link text-[13px]">Preferências da capa</Link>}
      </div>
      {/* Perfil: abre a tela de perfil, onde ficam Salvos, Histórico, Preferências, Assinatura e Sair. */}
      <Link to="/perfil" className="btn btn-ghost !min-h-11"><UserRound size={16} aria-hidden /> Perfil</Link>
    </div>
  );
}

const themeLabel = { system: 'Automático', light: 'Claro', dark: 'Escuro' } as const;

// Celular: menu em gaveta (padrão de apps de notícia como NYT e Guardian): conta, seções e ajustes num só lugar.
// <dialog> nativo dá foco preso, Esc para fechar e fundo escurecido sem biblioteca.
function MobileMenu({ prefs }: { prefs: LayoutCtx }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const me = useMe();
  const topics = useTopics();
  const loc = useLocation();
  const areas = odontoFirst((topics.data ?? []).filter((t) => t.level === 'area' && t.enabled));
  const u = me.data;
  const guest = !u || u.isGuest;
  const name = guest ? 'Visitante' : u!.displayName ?? u!.email.split('@')[0]!;
  useEffect(() => { ref.current?.close(); }, [loc.pathname]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const sections: [string, string][] = [['/jornal', 'Hoje'], ['/congressos', 'Congressos'], ['/comunidade', 'Comunidade'], ...areas.map((a) => [`/areas/${a.slug}`, a.label] as [string, string]), ['/regulacao', 'Saúde pública e regulação'], ['/publicacoes', 'Publicações científicas']];
  return (
    <>
      {/* O .btn define display; o wrapper é que some no computador (md:hidden no próprio botão perdia para o .btn). */}
      <div className="lg:hidden">
        <button type="button" className="btn btn-ghost !min-h-11 !px-3" aria-label="Abrir menu" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
          <Menu size={22} aria-hidden />
        </button>
      </div>
      <dialog ref={ref} className="mobile-menu" aria-label="Menu" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === ref.current) setOpen(false); }}>
        <div className="mobile-menu-panel">
          <div className="flex items-center justify-between">
            <IndiLogo height={40} />
            <button type="button" className="btn btn-ghost !min-h-11 !px-3" aria-label="Fechar menu" onClick={() => setOpen(false)}><X size={22} aria-hidden /></button>
          </div>

          <Link to="/perfil" className="mobile-menu-user">
            <span className="reader-avatar overflow-hidden" aria-hidden>{me.data?.avatarUrl ? <img src={me.data.avatarUrl} alt="" className="size-full object-cover" /> : name[0]!.toUpperCase()}</span>
            <span className="grid flex-1"><span className="font-semibold">{name}</span><span className="text-xs text-muted">{guest ? 'Entre para personalizar sua capa' : 'Ver meu perfil'}</span></span>
            <ChevronRight size={18} aria-hidden className="text-muted" />
          </Link>
          {guest
            ? <Link to="/entrar" className="btn btn-primary">Entrar ou criar conta</Link>
            : (
              <div className="grid grid-cols-3 gap-2">
                <Link to="/salvos" className="mobile-menu-tile"><Bookmark size={18} aria-hidden />Salvos</Link>
                <Link to="/historico" className="mobile-menu-tile"><Clock size={18} aria-hidden />Histórico</Link>
                <Link to="/configuracoes" className="mobile-menu-tile"><SlidersHorizontal size={18} aria-hidden />Interesses</Link>
              </div>
            )}

          <Link to="/busca" className="btn btn-ghost no-underline"><Search size={18} aria-hidden /> Pesquisar artigos</Link>
          <nav aria-label="Seções (menu)" className="grid">
            <p className="kicker m-0 mb-1 text-muted">Seções</p>
            {sections.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/jornal'} className={({ isActive }) => `mobile-menu-link ${isActive ? 'is-active' : ''}`}>{label}<ChevronRight size={16} aria-hidden /></NavLink>
            ))}
          </nav>

          <div className="grid gap-2">
            <p className="kicker m-0 text-muted">Leitura</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={prefs.cycleTheme} className="btn btn-ghost">
                {prefs.theme === 'light' ? <Sun size={16} aria-hidden /> : prefs.theme === 'dark' ? <Moon size={16} aria-hidden /> : <Monitor size={16} aria-hidden />} {themeLabel[prefs.theme]}
              </button>
              <button type="button" onClick={prefs.cycleScale} className="btn btn-ghost">Aa · {Math.round(Number(prefs.scale) * 100)}%</button>
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}

// O cabeçalho NÃO muda de altura com a rolagem: no Safari (iOS e macOS), encolher o header pela posição do scroll
// mudava a altura da página, que mudava o scroll, que desfazia o encolhimento (flicker). Agora o logo grande rola
// normalmente e só a barra de seções fica presa no topo.
/** "Fazer upgrade" (Figma 17): leva aos planos. Some só para quem já tem assinatura paga ativa. */
function UpgradeButton() {
  const me = useMe();
  const cfg = useConfig();
  const sub = useQuery({ queryKey: ['subscription', me.data?.id], enabled: !!me.data && !me.data.isGuest, queryFn: () => api<SubscriptionDto>('/billing/subscription'), staleTime: 60_000 });
  if (me.isLoading) return null;
  if (cfg.data?.paywall && me.data?.entitled) return null;
  if (sub.data && ['active', 'trialing'].includes(sub.data.status)) return null;
  return (
    <Link to="/assinatura" className="btn btn-primary !min-h-10 !px-3.5 text-sm whitespace-nowrap no-underline max-lg:!border-primary max-lg:!bg-transparent max-lg:!text-primary">
      <Star size={15} aria-hidden className="lg:hidden" /><span className="lg:hidden">Planos</span><span className="max-lg:hidden">Fazer upgrade</span>
    </Link>
  );
}

/** Visitante: botão "Entrar" do Figma ("Cabeçalho · botão de login"). */
function LoginButton() {
  const me = useMe();
  if (me.isLoading || (me.data && !me.data.isGuest)) return null;
  return <span className="login-card"><Link to="/entrar" className="btn btn-primary !min-h-10 !px-4 lg:!min-h-11 lg:!px-8 text-sm no-underline">Entrar</Link></span>;
}

/** Celular: visitante vê Entrar; logado vê Fazer upgrade (os dois não cabem em 320px). */
function MobileAction() {
  const me = useMe();
  return !me.data || me.data.isGuest ? <LoginButton /> : <UpgradeButton />;
}

/** Faixa fina acima do cabeçalho (data da edição e estudos do dia) nas páginas principais do jornal.
 *  Fica fora de painel, cadastro, checkout, entrada e modo aprofundamento, que têm cabeçalho próprio. */
function EditionStrip() {
  const path = useLocation().pathname;
  const me = useMe();
  const hidden = /^\/(admin|entrar|cadastro|senha|boas-vindas|assinatura\/checkout|perfil\/(formacao|interesses))|\/(aprofundamento|interativo)$/.test(path);
  // Mesma chave da capa (Jornal): uma requisição só, reaproveitada em todas as páginas.
  const q = useQuery({
    queryKey: ['edition', 'latest', me.data?.id ?? 'anon'],
    queryFn: () => api<{ edition: EditionDto | null }>('/editions/latest'),
    enabled: !hidden && !me.isLoading,
    staleTime: 5 * 60_000,
  });
  const e = q.data?.edition;
  if (hidden || !e) return null;
  return (
    <div className="border-b border-line">
      <div className="tnum mx-auto flex max-w-6xl flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-1.5 text-xs text-muted">
        {/* Celular: data curta e contagem enxuta, numa linha só. */}
        <span className="first-letter:uppercase"><span className="max-sm:hidden">{fmtLongDate(e.date)}</span><span className="sm:hidden">{new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${e.date}T12:00:00Z`))}</span></span>
        {e.todayCount !== undefined && <span>{e.todayCount} {e.todayCount === 1 ? 'estudo' : 'estudos'}<span className="max-sm:hidden"> {e.todayCount === 1 ? 'analisado' : 'analisados'}</span> hoje</span>}
      </div>
    </div>
  );
}

function Masthead({ prefs }: { prefs: LayoutCtx }) {
  const path = useLocation().pathname;
  const internal = path.startsWith('/admin'); // painel interno: sem a barra de seções (Figma 23–33). No artigo ela fica (pedido do Matheus, 2026-11-30).
  // Cadastro e modo aprofundamento: no celular o Figma mostra só o logo (sem Planos, menu nem barra de seções).
  const lean = /^\/cadastro|^\/perfil\/(formacao|interesses)|\/(aprofundamento|interativo)$/.test(path); 
  return (
    <>
    <header className="border-b border-line bg-paper">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-4 pt-4 pb-4 lg:flex-wrap lg:items-end lg:pt-7 lg:pb-6">
        {/* Encolhe com a rolagem só por transform (CSS, sem JS): a altura não muda, então o Safari não pisca. */}
        <Link to="/jornal" className="masthead-logo no-underline" aria-label="Indi — Index Discovery, edição de hoje"><span className="lg:hidden"><IndiLogo height={48} /></span><span className="hidden lg:block"><IndiLogo /></span></Link>
        <div className={`items-center gap-2 md:hidden ${lean ? 'hidden' : 'flex'}`}><MobileAction /><MobileMenu prefs={prefs} /></div>
        <div className="hidden flex-wrap items-center gap-4 xl:flex">
          <div className="flex items-center gap-1.5">
            <Link to="/busca" className="btn btn-ghost !min-h-11 !px-3 no-underline" aria-label="Pesquisar artigos" title="Pesquisar artigos"><Search size={18} aria-hidden /></Link>
            <button type="button" onClick={prefs.cycleScale} className="btn btn-ghost !min-h-11 !px-3.5" aria-label={`Tamanho do texto: ${Math.round(Number(prefs.scale) * 100)}%`}>Aa</button>
            <button type="button" onClick={prefs.cycleTheme} className="btn btn-ghost !min-h-11 !px-3.5 font-medium" aria-label={`Tema: ${themeLabel[prefs.theme]}. Clique para trocar`} title={`Tema: ${themeLabel[prefs.theme]}`}>
              {prefs.theme === 'light' ? <Sun size={16} aria-hidden /> : prefs.theme === 'dark' ? <Moon size={16} aria-hidden /> : <Monitor size={16} aria-hidden />}
              {themeLabel[prefs.theme]}
            </button>
            <UpgradeButton />
            <LoginButton />
          </div>
          <ReaderCard />
        </div>
      </div>
    </header>
    {!internal && <div data-sticky-nav className={`sticky top-0 z-20 border-b border-line bg-paper md:max-xl:hidden ${lean ? 'max-lg:hidden' : ''}`}>
      <div className="mx-auto flex max-w-6xl items-center">
        <Link to="/jornal" className="nav-seal shrink-0 pl-3" aria-label="Indi — edição de hoje" tabIndex={-1}><IndiMark height={30} /></Link>
        <div className="min-w-0 flex-1"><AreaNav /></div>
      </div>
    </div>}
    </>
  );
}

/** Odontologia logo depois de Comunidade (pedido do Matheus, 2026-12-02); as demais áreas mantêm a ordem. */
const odontoFirst = <T extends { slug: string }>(l: T[]) => [...l.filter((a) => a.slug === 'odontologia'), ...l.filter((a) => a.slug !== 'odontologia')];

function AreaNav() {
  const topics = useTopics();
  const areas = odontoFirst((topics.data ?? []).filter((t) => t.level === 'area'));
  const cls = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm ${isActive ? 'border-ink font-semibold' : 'border-transparent text-ink/80 hover:border-line'}`;
  return (
    <>
    <nav aria-label="Seções" className="border-t border-line">
      <div className="mx-auto max-w-6xl"><ScrollRow className="flex justify-center-safe px-2" label="seções">
        <NavLink to="/jornal" className={cls} end>Hoje</NavLink>
        <NavLink to="/congressos" className={cls}>Congressos</NavLink>
        {/* TEMPORÁRIO (pedido do Matheus, 2026-11-26): lista de perfis públicos para testar as telas. Remover depois. */}
        <NavLink to="/comunidade" className={cls}>Comunidade</NavLink>
        {areas.map((a) => (
          <NavLink key={a.slug} to={`/areas/${a.slug}`} className={cls}>
            {a.label}
            {!a.enabled && <span className="ml-1.5 text-[0.65rem] text-muted">em preparação</span>}
          </NavLink>
        ))}
        {/* Áreas médicas, regulação, publicações e Congressos (no lugar de Edições e Mais lidos, pedido do Matheus, 2026-11-18). */}
        <NavLink to="/regulacao" className={cls}>Saúde pública e regulação</NavLink>
        <NavLink to="/publicacoes" className={cls}>Publicações científicas</NavLink>
      </ScrollRow></div>
    </nav>
    </>
  );
}

// Contatos do rodapé (Figma "Rodapé · Institucional e contato"). [PENDENTE] endereços reais: só aparece o que estiver preenchido.
const CONTACT: { email: string | null; instagram: string | null; facebook: string | null; x: string | null } = { email: null, instagram: null, facebook: null, x: null };

function Footer() {
  const cfg = useConfig();
  const socials = ([['Instagram', CONTACT.instagram, 'https://instagram.com/'], ['Facebook', CONTACT.facebook, 'https://facebook.com/'], ['X (Twitter)', CONTACT.x, 'https://x.com/']] as const).filter(([, v]) => v);
  return (
    <footer className="mt-16 border-t-2 border-primary">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 pt-8 text-sm sm:grid-cols-[1.4fr_1fr_1.2fr]">
        <div className="grid content-start gap-3">
          <IndiLogo height={40} />
          <p className="m-0 text-xs leading-relaxed text-muted">O Index Discovery (INDI) possui finalidade exclusivamente informativa, científica e educacional. Não substitui avaliação clínica individual.</p>
        </div>
        <nav aria-label="Institucional" className="grid content-start gap-2.5">
          <p className="kicker m-0 text-primary">Institucional</p>
          <Link to="/metodologia" className="text-xs text-primary no-underline hover:underline">Metodologia e fontes</Link>
          <Link to="/congressos" className="text-xs text-primary no-underline hover:underline">Congressos</Link>
          <Link to="/assinatura" className="text-xs text-primary no-underline hover:underline">Assinatura</Link>
          <Link to="/privacidade" className="text-xs text-primary no-underline hover:underline">Privacidade e termos</Link>
          <Link to="/ajuda" className="text-xs text-primary no-underline hover:underline">Suporte</Link>
        </nav>
        <div className="grid content-start gap-3">
          <p className="kicker m-0 text-primary">Contato</p>
          {CONTACT.email
            ? <a href={`mailto:${CONTACT.email}`} className="flex items-center gap-3 text-xs text-primary no-underline"><Mail size={18} aria-hidden className="text-ink" /><span>E-mail<br /><span className="text-ink">{CONTACT.email}</span></span></a>
            : <Link to="/ajuda" className="flex items-center gap-3 text-xs text-primary no-underline"><Mail size={18} aria-hidden className="text-ink" /><span>Fale com a equipe<br /><span className="text-muted">pela central de suporte</span></span></Link>}
          {socials.length > 0 && (
            <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0 text-center text-[10px] text-primary">
              {socials.map(([name, handle, base]) => <li key={name}><a href={`${base}${handle}`} target="_blank" rel="noopener noreferrer" className="no-underline">{name}<br />@{handle}</a></li>)}
            </ul>
          )}
        </div>
      </div>
      <p className="mx-auto mt-8 max-w-6xl border-t border-line px-4 py-4 text-[11px] text-muted">Edição diária às {cfg.data?.editionHour ?? '06:00'} (horário de Brasília)</p>
    </footer>
  );
}

/** iPad e tablet (Figma 16.5 · Capa · iPad e Tablet, 768–1279 px): navegação completa numa coluna escura à esquerda. */
function TabletSidebar({ prefs, open, setOpen }: { prefs: LayoutCtx; open: boolean; setOpen: (v: boolean) => void }) {
  const me = useMe();
  const topics = useTopics();
  const [showTopics, setShowTopics] = useState(true);
  const [showLib, setShowLib] = useState(false);
  const areas = odontoFirst((topics.data ?? []).filter((t) => t.level === 'area' && t.enabled));
  const u = me.data;
  const guest = !u || u.isGuest;
  const name = guest ? 'Visitante' : u!.displayName ?? u!.email.split('@')[0]!;
  const item = ({ isActive }: { isActive: boolean }) => `side-link ${isActive ? 'is-active' : ''}`;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="side-reopen hidden md:flex xl:hidden" aria-label="Mostrar a navegação"><PanelLeft size={20} aria-hidden /></button>
    );
  }
  return (
    <aside aria-label="Navegação" className="tablet-side hidden md:flex xl:hidden">
      <div className="flex items-center justify-between px-2 pt-3 pb-2">
        <p className="m-0 text-base font-semibold">Navegação</p>
        <button type="button" onClick={() => setOpen(false)} className="side-icon" aria-label="Recolher a navegação"><PanelLeft size={20} aria-hidden /></button>
      </div>
      <div className="grid gap-1">
        <Link to="/busca" className="side-link"><Search size={16} aria-hidden /> Procurar</Link>
        <button type="button" onClick={prefs.cycleScale} className="side-link"><span className="w-4 text-xs font-semibold">Aa</span> Tamanho da letra</button>
        <button type="button" onClick={prefs.cycleTheme} className="side-link justify-between">Tema <span className="inline-flex items-center gap-1.5">{prefs.theme === 'light' ? <Sun size={15} aria-hidden /> : prefs.theme === 'dark' ? <Moon size={15} aria-hidden /> : <Monitor size={15} aria-hidden />}{themeLabel[prefs.theme]}</span></button>
      </div>
      <nav aria-label="Seções" className="mt-4 grid min-h-0 flex-1 content-start gap-1 overflow-y-auto border-t border-white/10 pt-3">
        <NavLink to="/jornal" end className={item}>Hoje</NavLink>
        <NavLink to="/congressos" className={item}>Congressos</NavLink>
        <NavLink to="/comunidade" className={item}>Comunidade</NavLink>
        <NavLink to="/publicacoes" className={item}>Publicações científicas</NavLink>
        <button type="button" className="side-group" aria-expanded={showTopics} onClick={() => setShowTopics(!showTopics)}>Tópicos <ChevronDown size={14} aria-hidden className={showTopics ? 'rotate-180' : ''} /></button>
        {showTopics && <>
          {areas.map((a) => <NavLink key={a.slug} to={`/areas/${a.slug}`} className={item}>{a.label}</NavLink>)}
          <NavLink to="/regulacao" className={item}>Saúde pública e regulação</NavLink>
        </>}
        <button type="button" className="side-group" aria-expanded={showLib} onClick={() => setShowLib(!showLib)}>Minha biblioteca <ChevronDown size={14} aria-hidden className={showLib ? 'rotate-180' : ''} /></button>
        {showLib && <>
          <NavLink to="/salvos" className={item}>Salvos</NavLink>
          <NavLink to="/historico" className={item}>Histórico</NavLink>
        </>}
      </nav>
      {guest && (
        <div className="grid gap-2.5 border-t border-white/10 px-1 pt-4">
          <p className="m-0 text-base font-semibold">Visitante</p>
          <p className="m-0 text-xs text-white/70">Entre para personalizar sua capa.</p>
          <Link to="/cadastro" className="btn w-full border-0 bg-[#fbf8f1] text-[#7a1e2c] no-underline">Criar conta grátis</Link>
          <Link to="/assinatura" className="btn btn-primary w-full no-underline">Pro · R$ 29,90/mês</Link>
        </div>
      )}
      <Link to="/perfil" className="mt-3 flex items-center gap-3 rounded-lg bg-white/5 p-3 text-white no-underline">
        <span className="grid size-9 place-items-center rounded-full bg-[#7a1e2c] text-sm font-semibold">{name[0]!.toUpperCase()}</span>
        <span className="grid"><span className="text-sm font-semibold">{name}</span><span className="text-xs text-white/60">Perfil e configurações</span></span>
      </Link>
    </aside>
  );
}

/** Celular (Figma 14.2 · Capa · Celular): barra de abas fixa embaixo. */
function BottomTabs() {
  const tabs = [['/jornal', 'Hoje', Newspaper], ['/areas/clinica-medica', 'Seções', LayoutGrid], ['/busca', 'Buscar', Search], ['/congressos', 'Congressos', CalendarDays], ['/perfil', 'Perfil', UserRound]] as const;
  return (
    <nav aria-label="Atalhos" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] md:hidden">
      {tabs.map(([to, label, Icon]) => (
        <NavLink key={to} to={to} className={({ isActive }) => `flex min-h-14 flex-col items-center justify-center gap-0.5 text-[10px] no-underline ${isActive ? 'text-primary' : 'text-muted'}`}>
          <Icon size={18} aria-hidden />{label}
        </NavLink>
      ))}
    </nav>
  );
}

export default function Layout() {
  const prefs = useReadingPrefs();
  const cfg = useConfig();
  const loc = useLocation();
  const [sideOpen, setSideOpen] = useState(true);
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  const mainRef = useRef<HTMLElement>(null);
  const inAdmin = loc.pathname.startsWith('/admin');
  useEffect(() => (mainRef.current ? startSiteMotion(mainRef.current) : undefined), [inAdmin]);
  // O painel da equipe (/admin) tem casca própria (barra lateral do Figma "Dashboard"): sem cabeçalho e rodapé do jornal.
  if (inAdmin) return <Outlet context={prefs} />;
  return (
    <>
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <TabletSidebar prefs={prefs} open={sideOpen} setOpen={setSideOpen} />
      <div className={sideOpen ? 'md:max-xl:pl-[264px]' : ''}>
      <EditionStrip />
      <Masthead prefs={prefs} />
      {cfg.data && !cfg.data.realContent && !loc.pathname.startsWith('/admin') && (
        <p className="sr-only">Este site está exibindo uma edição de demonstração com estudos fictícios.</p>
      )}
      <main ref={mainRef} id="conteudo" tabIndex={-1} className="outline-none">
        <div key={loc.pathname} className="page-enter"><Outlet context={prefs} /></div>
      </main>
      <Footer />
      </div>
      <div className="h-16 md:hidden" aria-hidden />
      <BottomTabs />
      <SubscriptionPrompt />
      <EvaluationReminder />
      <SiteSignals />
    </>
  );
}
