// Perfil do leitor (tela 17 do Figma): identidade, perfil profissional editável no lugar (sobre, formação,
// certificados, publicações, redes), fontes, interesses, atalhos, aparência e conta.
import { Avatar, InterestPills, SocialLinks } from '../components/ProfileBits';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Connections from '../components/Connections';
import { Link2, LogOut, Share, Monitor, Moon, Sun, Trash2, Type, X } from 'lucide-react';
import { emptyProfileDetails, type ArticleCard, type FollowStats, type Me, type ProfileComment, type ProfileDetails, type Source } from '@jm/contracts';
import { api } from '../lib/api';
import { useMe, useTopics } from '../lib/api';
import { Loading } from '../components/ui';
import type { LayoutCtx } from '../components/Layout';

const themeLabel = { system: 'Automático', light: 'Claro', dark: 'Escuro' } as const;

type Editing = null | 'about' | 'education' | 'certificates' | 'publications' | 'socials';

function Tile({ to, letter, title, hint }: { to: string; letter: string; title: string; hint: string }) {
  return (
    <Link to={to} className="pf-tile">
      <span className="pf-tile-letter" aria-hidden>{letter}</span>
      <span className="grid"><span className="font-semibold">{title}</span><span className="text-xs text-muted">{hint}</span></span>
    </Link>
  );
}

/** Bloco de seção: título, dica, conteúdo e o "+ Adicionar"/"Editar" que abre o editor no lugar. */
function Block({ title, hint, filled, onEdit, canEdit, highlight, editLabel = 'Editar', children }: {
  title: string; hint: string; filled: boolean; onEdit: () => void; canEdit: boolean; highlight?: boolean; editLabel?: string; children?: React.ReactNode;
}) {
  return (
    <section className={`pf-block ${highlight ? 'pf-block-soft' : ''}`}>
      <h2 className="pf-block-title">{title}</h2>
      {filled ? children : <p className="pf-block-hint">{hint}</p>}
      {canEdit && <button type="button" className="pf-add" onClick={onEdit}>{filled ? editLabel : '+ Adicionar'}</button>}
    </section>
  );
}

/** Editor de lista (uma linha por item). */
function ListEditor({ value, placeholder, onSave, onCancel, saving }: { value: string[]; placeholder: string; onSave: (v: string[]) => void; onCancel: () => void; saving: boolean }) {
  const [text, setText] = useState(value.join('\n'));
  return (
    <form className="pf-editor" onSubmit={(e) => { e.preventDefault(); onSave(text.split('\n').map((s) => s.trim()).filter(Boolean)); }}>
      <textarea className="input" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label="Um item por linha" />
      <p className="m-0 text-xs text-muted">Um item por linha.</p>
      <div className="flex gap-2"><button className="btn btn-primary" disabled={saving}>Salvar</button><button type="button" className="btn btn-ghost" onClick={onCancel}>Cancelar</button></div>
    </form>
  );
}

export default function Perfil() {
  const me = useMe();
  const prefs = useOutletContext<LayoutCtx>();
  const topics = useTopics();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [editing, setEditing] = useState<Editing>(null);
  const [tab, setTab] = useState<'sobre' | 'publicacoes' | 'comentarios'>('sobre');
  const [copied, setCopied] = useState(false);
  const real = !!me.data && !me.data.isGuest;
  const [conn, setConn] = useState<'followers' | 'following' | null>(null);
  const follow = useQuery({ queryKey: ['/me/follow', me.data?.id], enabled: real, queryFn: () => api<FollowStats>('/me/follow') });
  const comments = useQuery({ queryKey: ['/me/comments', me.data?.id], enabled: real && tab === 'comentarios', queryFn: () => api<{ items: ProfileComment[] }>('/me/comments') });
  const saved = useQuery({ queryKey: ['/bookmarks', me.data?.id], enabled: !!me.data, queryFn: () => api<{ items: ArticleCard[] }>('/bookmarks') });
  const history = useQuery({ queryKey: ['/history', me.data?.id], enabled: !!me.data, queryFn: () => api<{ items: ArticleCard[] }>('/history') });
  const sources = useQuery({ queryKey: ['/sources'], queryFn: () => api<Source[]>('/sources') });
  const save = useMutation({
    mutationFn: (d: ProfileDetails) => api<Me>('/me/details', { method: 'PUT', body: d }),
    onSuccess: (m) => { qc.setQueryData(['me'], m); setEditing(null); },
  });

  if (me.isLoading) return <div className="mx-auto max-w-6xl px-4"><Loading /></div>;
  // Sem sessão: perfil de visitante (tudo vazio), em vez de mandar para o login.
  const u: Me = me.data ?? { id: 'visitante', email: '', isGuest: true, role: 'reader', profile: null, displayName: null, details: emptyProfileDetails, personalizationEnabled: false, onboarded: false, entitled: false, preferences: { topics: [], sources: [] }, avatarUrl: null };
  const hasSession = !!me.data;
  const canEdit = hasSession && !u.isGuest;
  const d = u.details ?? emptyProfileDetails;
  const put = (patch: Partial<ProfileDetails>) => save.mutate({ ...d, ...patch });
  const name = u.isGuest ? 'Visitante' : u.displayName || u.email.split('@')[0]!;
  const role = u.role === 'admin' ? 'Administrador' : u.role === 'editor' ? 'Editor' : u.isGuest ? 'Visitante' : 'Leitor';
  const interests = (topics.data ?? []).filter((t) => u.preferences.topics.includes(t.slug));
  const mySources = (sources.data ?? []).filter((s) => u.preferences.sources.includes(s.slug));
  const socials = Object.entries(d.socials).filter(([, v]) => v) as [string, string][];
  const logout = async () => { await api('/auth/logout', { method: 'POST' }); qc.clear(); nav('/'); };
  const share = async () => {
    const url = `${location.origin}/perfil/${u.id}`;
    try { if (navigator.share) await navigator.share({ title: name, url }); else { await navigator.clipboard.writeText(url); setCopied(true); } } catch { /* cancelado */ }
  };
  const err = save.error instanceof Error ? save.error.message : null;

  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-8 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="grid min-w-0 gap-5">
      {/* Identidade (Figma 17.1 · Perfil · Sobre): nome, redes, seguidores e números de leitura */}
      <div className="pf-card">
        <header className="flex flex-wrap items-start gap-4">
          <Avatar name={name} url={u.avatarUrl} editable={canEdit} />
          <div className="grid min-w-0 flex-1 gap-0.5">
            <h1 className="m-0 font-serif text-3xl font-bold">{name}</h1>
            <p className="m-0 text-xs text-muted">{u.isGuest ? 'Sessão de visitante, sem e-mail' : u.email}</p>
            <p className="m-0 text-xs text-primary">{[d.headline, role, u.entitled ? 'Assinante' : 'Plano gratuito'].filter(Boolean).join(' · ')}</p>
            {socials.length > 0 && <div className="mt-2"><SocialLinks socials={d.socials} /></div>}
            {canEdit && editing !== 'socials' && (
              <button type="button" className="pf-add mt-1 inline-flex w-fit items-center gap-1" onClick={() => setEditing('socials')}><Link2 size={13} aria-hidden /> {socials.length ? 'Editar redes e especialidade' : 'Adicionar redes sociais'}</button>
            )}
          </div>
          {canEdit && (
            <div className="grid gap-2 max-sm:w-full">
              <div className="tnum grid grid-cols-2 gap-6 text-center">
                <button type="button" onClick={() => setConn('followers')} className="grid bg-transparent"><span className="text-xl font-semibold text-primary">{follow.data?.followers ?? 0}</span><span className="text-xs text-primary">Seguidores</span></button>
                <button type="button" onClick={() => setConn('following')} className="grid bg-transparent"><span className="text-xl font-semibold text-primary">{follow.data?.following ?? 0}</span><span className="text-xs text-primary">Seguindo</span></button>
              </div>
              {d.isPublic && <button type="button" className="btn btn-ghost !min-h-10 text-sm" onClick={share}><Share size={15} aria-hidden /> {copied ? 'Link copiado' : 'Compartilhar perfil'}</button>}
            </div>
          )}
        </header>
        {follow.data && <Connections base="/me" owner={name} stats={follow.data} kind={conn} onClose={() => setConn(null)} />}
        {editing === 'socials' && <SocialsEditor d={d} saving={save.isPending} onCancel={() => setEditing(null)} onSave={(p) => put(p)} />}
        <p className="tnum m-0 mt-4 flex gap-5 border-t border-line pt-3 text-xs text-muted">
          <span><strong className="text-sm text-ink">{saved.data?.items.length ?? 0}</strong> Salvos</span>
          <span><strong className="text-sm text-ink">{history.data?.items.length ?? 0}</strong> Lidos</span>
          <span><strong className="text-sm text-ink">{interests.length}</strong> Interesses</span>
        </p>
        {u.isGuest && (
          <p className="pf-callout">Você está como visitante. <Link to="/entrar" className="link font-semibold">Crie sua conta</Link> para montar seu perfil e guardar salvos e interesses em qualquer aparelho.</p>
        )}
      </div>

      <div role="tablist" aria-label="Perfil" className="grid grid-cols-3 border-b border-line">
        {(['sobre', 'publicacoes', 'comentarios'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`min-h-11 border-b-2 bg-transparent text-sm ${tab === t ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted'}`}>
            {t === 'sobre' ? 'Sobre' : t === 'publicacoes' ? 'Publicações' : 'Comentários'}
          </button>
        ))}
      </div>
      {err && <p className="m-0 px-1 text-sm text-danger" role="alert">{err}</p>}

      {tab === 'sobre' && <>
      <div className="pf-card">
        <Block title="Sobre mim" editLabel="Editar descrição" hint="Descrição profissional e áreas de interesse." filled={!!d.about} canEdit={canEdit && editing !== 'about'} onEdit={() => setEditing('about')}>
          <p className="m-0 whitespace-pre-line text-sm">{d.about}</p>
        </Block>
        {editing === 'about' && <AboutEditor value={d.about ?? ''} saving={save.isPending} onCancel={() => setEditing(null)} onSave={(about) => put({ about: about || null })} />}
      </div>
      <div className="pf-card">
        <Block title="Formação e especializações" editLabel="Editar formação" hint="Formação, especialidades e áreas de atuação." filled={d.education.length > 0} canEdit={canEdit && editing !== 'education'} onEdit={() => setEditing('education')}>
          <p className="m-0 text-sm">{d.education.join(' · ')}</p>
        </Block>
        {editing === 'education' && <ListEditor value={d.education} placeholder={'Graduação em Medicina\nResidência em Clínica Médica'} saving={save.isPending} onCancel={() => setEditing(null)} onSave={(education) => put({ education })} />}
      </div>
      <div className="pf-card">
        <Block title="Certificados" editLabel="Editar certificados" hint="Cursos e certificados profissionais." filled={d.certificates.length > 0} canEdit={canEdit && editing !== 'certificates'} onEdit={() => setEditing('certificates')}>
          <ul className="m-0 grid list-none gap-0.5 p-0 text-sm">{d.certificates.map((c) => <li key={c}>{c}</li>)}</ul>
        </Block>
        {editing === 'certificates' && <ListEditor value={d.certificates} placeholder="ACLS — 2025" saving={save.isPending} onCancel={() => setEditing(null)} onSave={(certificates) => put({ certificates })} />}
      </div>
      <div className="pf-card">
        <Block title="Fontes preferidas" editLabel="Editar fontes" hint="Escolha periódicos e fontes para acompanhar." filled={mySources.length > 0} canEdit={canEdit} onEdit={() => nav('/configuracoes')}>
          <p className="m-0 text-sm">{mySources.map((s) => s.name).join(' · ')}</p>
        </Block>
      </div>
      </>}

      {tab === 'publicacoes' && (
      <div className="pf-card">
        <Block title="Publicações externas" editLabel="Editar publicações" hint="Artigos em outras fontes, como ORCID e PubMed." filled={d.publications.length > 0} canEdit={canEdit && editing !== 'publications'} onEdit={() => setEditing('publications')}>
          <ul className="m-0 grid list-none gap-3 p-0">
            {d.publications.map((p, i) => (
              <li key={i} className="text-sm">
                {p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer" className="font-serif text-base font-semibold link">{p.title}</a> : <span className="font-serif text-base font-semibold">{p.title}</span>}
                <span className="block text-xs text-muted">{[p.venue, p.year].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </Block>
        {editing === 'publications' && <PublicationsEditor value={d.publications} saving={save.isPending} onCancel={() => setEditing(null)} onSave={(publications) => put({ publications })} />}
      </div>
      )}

      {tab === 'comentarios' && (
      <div className="pf-card">
        <section className="pf-block">
          <h2 className="pf-block-title">Comentários</h2>
          {comments.data?.items.length ? (
            <ul className="m-0 grid list-none gap-4 p-0">
              {comments.data.items.map((c) => (
                <li key={c.id} className="grid gap-1 border-b border-line pb-3 last:border-0">
                  <Link to={`/artigos/${c.article.slug}#comentarios`} className="font-serif text-base font-semibold text-ink no-underline hover:underline">{c.article.headline}</Link>
                  <p className="m-0 text-sm">{c.body}</p>
                  <span className="text-xs text-muted">{new Date(c.createdAt).toLocaleDateString('pt-BR')}</span>
                </li>
              ))}
            </ul>
          ) : <p className="pf-block-hint">Seus comentários nos artigos aparecem aqui.</p>}
        </section>
      </div>
      )}

      {/* Perfil público */}
      {canEdit && (
        <section aria-labelledby="pub-titulo" className="pf-card !flex items-start justify-between gap-6">
          <div className="grid gap-1.5">
            <h2 id="pub-titulo" className="m-0 text-base font-semibold">Perfil público</h2>
            <p className="m-0 max-w-[60ch] text-sm text-muted">Outros leitores veem seu nome, foto, especialidade, sobre, formação, certificados, publicações, redes e áreas de interesse. Nunca seu e-mail nem o que você lê.</p>
            <p className="m-0 flex items-center gap-2 text-xs font-semibold" aria-live="polite">
              <span className={`size-2 rounded-full transition-colors duration-300 ${d.isPublic ? 'bg-success' : 'bg-muted'}`} aria-hidden />
              <span className={d.isPublic ? 'text-success' : 'text-muted'}>{save.isPending ? 'Salvando…' : d.isPublic ? 'Visível na Comunidade' : 'Na Comunidade aparece só o seu nome'}</span>
            </p>
          </div>
          <button type="button" role="switch" aria-checked={d.isPublic} aria-labelledby="pub-titulo" disabled={save.isPending} onClick={() => put({ isPublic: !d.isPublic })} className="switch mt-0.5 shrink-0" />
        </section>
      )}

      </div>
      <aside aria-label="Atalhos do perfil" className="grid content-start gap-5">
      {/* Interesses */}
      <section aria-labelledby="interesses" className="grid gap-1">
        <h2 id="interesses" className="pf-section-title">Seus interesses</h2>
        {interests.length
          ? <InterestPills items={interests} />
          : <p className="m-0 text-xs text-muted">Nenhum tema escolhido. Escolha temas para personalizar sua capa.</p>}
        <Link to="/perfil/interesses" className="pf-add">Editar interesses</Link>
      </section>

      {/* Celular (Figma 17 · celular): um cartão só com Salvos, Histórico e os links. */}
      <div className="sm:hidden">
        <section aria-label="Atalhos" className="pf-card pf-shortcuts">
          <Link to="/salvos"><span className="font-semibold">Salvos</span><span className="text-sm text-muted">{saved.data?.items.length ?? 0} estudos guardados</span></Link>
          <Link to="/historico"><span className="font-semibold">Histórico</span><span className="text-sm text-muted">{history.data?.items.length ?? 0} {(history.data?.items.length ?? 0) === 1 ? 'leitura' : 'leituras'}</span></Link>
          <p className="m-0 text-primary"><Link to="/configuracoes" className="text-primary">Preferências</Link> · <Link to="/assinatura" className="text-primary">Assinatura</Link></p>
        </section>
      </div>
      <section aria-label="Atalhos" className="hidden gap-2 sm:grid sm:grid-cols-2 lg:grid-cols-1">
        <Tile to="/salvos" letter="S" title="Salvos" hint={`${saved.data?.items.length ?? 0} estudos guardados`} />
        <Tile to="/historico" letter="H" title="Histórico" hint={`${history.data?.items.length ?? 0} leituras`} />
        <Tile to="/configuracoes" letter="P" title="Preferências" hint="Temas, fontes e personalização" />
        <Tile to="/avaliacao" letter="A" title="Avaliação e sugestões" hint="Ajude-nos a melhorar o Index Discovery" />
        <Tile to="/perfil/formacao" letter="F" title="Formação e experiência" hint="Graduação, especialidades e atuação" />
        <Tile to="/assinatura" letter="A" title="Assinatura" hint={u.entitled ? 'Plano ativo' : 'Conheça os planos'} />
      </section>

      <section aria-labelledby="aparencia" className="grid gap-2">
        <h2 id="aparencia" className="pf-section-title">Aparência</h2>
        {/* Botões (pedido do Matheus, 2026-11-26), como na versão anterior do perfil. */}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={prefs.cycleTheme} className="btn btn-ghost">
            {prefs.theme === 'light' ? <Sun size={16} aria-hidden /> : prefs.theme === 'dark' ? <Moon size={16} aria-hidden /> : <Monitor size={16} aria-hidden />} Tema: {themeLabel[prefs.theme]}
          </button>
          <button type="button" onClick={prefs.cycleScale} className="btn btn-ghost"><Type size={16} aria-hidden /> Texto: {Math.round(Number(prefs.scale) * 100)}%</button>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        {u.role !== 'reader' ? <Link to="/admin" className="link">Painel editorial</Link> : <span />}
        {hasSession && <button type="button" onClick={logout} className="btn btn-danger"><LogOut size={16} aria-hidden /> Sair</button>}
      </div>
      {hasSession && !u.isGuest && <ContaDados role={u.role} />}
      </aside>
    </div>
  );
}

function AboutEditor({ value, onSave, onCancel, saving }: { value: string; onSave: (v: string) => void; onCancel: () => void; saving: boolean }) {
  const [text, setText] = useState(value);
  return (
    <form className="pf-editor" onSubmit={(e) => { e.preventDefault(); onSave(text.trim()); }}>
      <textarea className="input" rows={4} maxLength={1500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex.: clínico com foco em prevenção cardiovascular." aria-label="Sobre mim" />
      <div className="flex gap-2"><button className="btn btn-primary" disabled={saving}>Salvar</button><button type="button" className="btn btn-ghost" onClick={onCancel}>Cancelar</button></div>
    </form>
  );
}

function SocialsEditor({ d, onSave, onCancel, saving }: { d: ProfileDetails; onSave: (p: Partial<ProfileDetails>) => void; onCancel: () => void; saving: boolean }) {
  const [headline, setHeadline] = useState(d.headline ?? '');
  const [s, setS] = useState(d.socials);
  const field = (k: keyof ProfileDetails['socials'], label: string) => (
    <label className="grid gap-1 text-xs font-semibold">{label}
      <input className="input" type="url" inputMode="url" placeholder="https://" value={s[k] ?? ''} onChange={(e) => setS({ ...s, [k]: e.target.value.trim() || null })} />
    </label>
  );
  return (
    <form className="pf-editor" onSubmit={(e) => { e.preventDefault(); onSave({ headline: headline.trim() || null, socials: s }); }}>
      <label className="grid gap-1 text-xs font-semibold">Especialidade e foco
        <input className="input" maxLength={120} value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Ex.: Cardiologia · Prevenção cardiovascular" />
      </label>
      <div className="grid gap-2 sm:grid-cols-2">{field('linkedin', 'LinkedIn')}{field('instagram', 'Instagram')}{field('orcid', 'ORCID')}{field('lattes', 'Lattes')}</div>
      <div className="flex gap-2"><button className="btn btn-primary" disabled={saving}>Salvar</button><button type="button" className="btn btn-ghost" onClick={onCancel}>Cancelar</button></div>
    </form>
  );
}

function PublicationsEditor({ value, onSave, onCancel, saving }: { value: ProfileDetails['publications']; onSave: (v: ProfileDetails['publications']) => void; onCancel: () => void; saving: boolean }) {
  const [list, setList] = useState(value.length ? value : [{ title: '', venue: null, year: null, url: null }]);
  const set = (i: number, patch: Partial<ProfileDetails['publications'][number]>) => setList(list.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  return (
    <form className="pf-editor" onSubmit={(e) => { e.preventDefault(); onSave(list.filter((p) => p.title.trim())); }}>
      {list.map((p, i) => (
        <fieldset key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[2fr_1fr_80px]">
          <legend className="sr-only">Publicação {i + 1}</legend>
          <input className="input sm:col-span-3" placeholder="Título" value={p.title} onChange={(e) => set(i, { title: e.target.value })} aria-label="Título" />
          <input className="input" placeholder="Periódico ou fonte" value={p.venue ?? ''} onChange={(e) => set(i, { venue: e.target.value || null })} aria-label="Periódico" />
          <input className="input" type="url" placeholder="https:// (DOI, PubMed, ORCID)" value={p.url ?? ''} onChange={(e) => set(i, { url: e.target.value.trim() || null })} aria-label="Link" />
          <input className="input" type="number" min={1900} max={2100} placeholder="Ano" value={p.year ?? ''} onChange={(e) => set(i, { year: e.target.value ? Number(e.target.value) : null })} aria-label="Ano" />
          <button type="button" className="pf-add justify-self-start text-danger" onClick={() => setList(list.filter((_, j) => j !== i))}>Remover</button>
        </fieldset>
      ))}
      <button type="button" className="pf-add justify-self-start" onClick={() => setList([...list, { title: '', venue: null, year: null, url: null }])}>+ Outra publicação</button>
      <div className="flex gap-2"><button className="btn btn-primary" disabled={saving}>Salvar</button><button type="button" className="btn btn-ghost" onClick={onCancel}>Cancelar</button></div>
    </form>
  );
}

/** Seus dados (LGPD) no fim do perfil: exportar, apagar histórico, encerrar sessões e excluir a conta (com confirmação em popup). */
function ContaDados({ role }: { role: Me['role'] }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { if (open) ref.current?.showModal(); else ref.current?.close(); }, [open]);
  const clearHistory = useMutation({ mutationFn: () => api('/me/history', { method: 'DELETE' }), onSuccess: () => { setMsg('Histórico e sinais de leitura apagados.'); void qc.invalidateQueries(); } });
  const logoutAll = useMutation({ mutationFn: () => api('/auth/logout-all', { method: 'POST' }), onSuccess: () => { qc.clear(); nav('/entrar'); } });
  const del = useMutation({ mutationFn: () => api('/me', { method: 'DELETE', body: { confirm: 'EXCLUIR' } }), onSuccess: () => { qc.clear(); nav('/'); } });
  return (
    <section aria-labelledby="seus-dados" className="grid gap-2 border-t border-line pt-4 text-sm">
      <h2 id="seus-dados" className="pf-section-title">Seus dados</h2>
      <p className="m-0 flex flex-wrap gap-x-3 gap-y-1">
        <a className="link" href="/api/v1/me/export" download>Exportar meus dados</a>
        <button type="button" className="link" onClick={() => clearHistory.mutate()}>Apagar histórico</button>
        <button type="button" className="link" onClick={() => logoutAll.mutate()}>Encerrar todas as sessões</button>
      </p>
      {msg && <p role="status" className="m-0 text-xs text-primary">{msg}</p>}
      {role === 'reader'
        ? <button type="button" className="btn btn-ghost mt-2 w-fit !border-danger !text-danger hover:!bg-danger-soft" onClick={() => setOpen(true)}><Trash2 size={16} aria-hidden /> Excluir conta</button>
        : <p className="m-0 text-xs text-muted">Contas da equipe editorial são encerradas pelo administrador.</p>}
      <dialog ref={ref} aria-labelledby="excluir-titulo" className="modal-pop m-auto w-[min(28rem,calc(100%-2rem))] rounded-xl border border-line bg-surface p-6 text-ink backdrop:bg-black/55" onClose={() => { setOpen(false); setConfirm(''); }} onClick={(e) => { if (e.target === ref.current) setOpen(false); }}>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (confirm === 'EXCLUIR') del.mutate(); }}>
          <div className="flex items-start justify-between gap-3">
            <h2 id="excluir-titulo" className="m-0 text-xl font-bold text-danger">Excluir conta</h2>
            <button type="button" aria-label="Fechar" className="grid size-9 place-items-center rounded-md text-muted hover:bg-paper hover:text-ink" onClick={() => setOpen(false)}><X size={18} aria-hidden /></button>
          </div>
          <p className="m-0 text-sm">Apaga sua conta, preferências, salvos, comentários e histórico. Não pode ser desfeito. Digite <strong>EXCLUIR</strong> para confirmar.</p>
          <input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Confirmação" autoComplete="off" />
          {del.isError && <p role="alert" className="m-0 text-sm text-danger">{del.error.message}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancelar</button>
            <button className="btn btn-danger" disabled={confirm !== 'EXCLUIR' || del.isPending}>{del.isPending ? 'Excluindo…' : 'Excluir minha conta'}</button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
