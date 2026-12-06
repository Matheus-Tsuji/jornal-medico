// Comunidade (Figma 18.1 · Conversas em cartas): cada carta mostra quem comentou, o artigo de contexto e o comentário.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search, X } from 'lucide-react';
import type { CommunityFeed, ProfileListItem } from '@jm/contracts';
import { api, useMe, useTopics } from '../lib/api';
import { Loading } from '../components/ui';

const TABS = [['para-voce', 'Para você'], ['recentes', 'Recentes'], ['sem-resposta', 'Sem resposta']] as const;

function ago(iso: string) {
  const min = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} ${h === 1 ? 'hora' : 'horas'}`;
  const d = Math.round(h / 24);
  return `há ${d} ${d === 1 ? 'dia' : 'dias'}`;
}

export default function Comunidade() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('para-voce');
  const [topic, setTopic] = useState('');
  const [searching, setSearching] = useState(false);
  const [who, setWho] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (searching) input.current?.focus(); }, [searching]);
  const profiles = useQuery({ queryKey: ['/profiles'], queryFn: () => api<{ items: ProfileListItem[] }>('/profiles') });
  const term = who.trim().toLowerCase();
  const people = (profiles.data?.items ?? []).filter((p) => p.isPublic && (!term || p.displayName.toLowerCase().includes(term)));
  const me = useMe();
  const topics = useTopics();
  const q = useQuery({ queryKey: ['community', tab, topic, me.data?.id ?? 'anon'], queryFn: () => api<CommunityFeed>(`/community/feed?tab=${tab}${topic ? `&topic=${topic}` : ''}`) });
  const areas = (topics.data ?? []).filter((t) => t.level === 'area' && t.enabled);
  const d = q.data;

  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 md:py-8">
      <div className="flex items-center gap-3">
        <h1 className="m-0 flex-1 font-serif text-3xl font-bold">Comunidade</h1>
        {/* Busca de perfis: o botão abre um campo para digitar o nome. */}
        <div className={`flex items-center overflow-hidden rounded-lg border border-line bg-surface transition-[width] duration-300 ${searching ? 'w-[min(18rem,calc(100vw-7rem))]' : 'w-10'}`}>
          <button type="button" aria-label={searching ? 'Fechar busca de perfis' : 'Buscar perfis'} aria-expanded={searching} onClick={() => { setSearching(!searching); if (searching) setWho(''); }} className="grid size-10 shrink-0 place-items-center bg-transparent text-ink">
            {searching ? <X size={16} aria-hidden /> : <Search size={16} aria-hidden />}
          </button>
          {searching && <input ref={input} type="search" aria-label="Nome do perfil" placeholder="Buscar perfis por nome" value={who} onChange={(e) => setWho(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setSearching(false); setWho(''); } }} className="min-w-0 flex-1 bg-transparent pr-3 text-sm outline-none" />}
        </div>
        <span className="max-md:hidden"><Link to="/jornal" className="btn btn-primary !min-h-10 no-underline" title="Escolha um artigo e comente para abrir uma conversa">Iniciar conversa</Link></span>
      </div>
      <section aria-labelledby="perfis-t" className="grid gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="perfis-t" className="m-0 font-serif text-xl font-semibold">{term ? 'Perfis encontrados' : 'Perfis na comunidade'}</h2>
          <Link to="/perfil" className="text-xs font-semibold text-primary no-underline">Meu perfil</Link>
        </div>
        {profiles.isLoading ? <Loading lines={2} /> : !people.length ? (
          <p className="m-0 rounded-xl border border-line bg-surface p-4 text-sm text-muted">{term ? 'Nenhum perfil público com esse nome.' : 'Ainda não há perfis públicos. Deixe o seu público em Meu perfil para aparecer aqui.'}</p>
        ) : (
          <ul className="m-0 flex list-none snap-x gap-3 overflow-x-auto p-0 pb-1">
            {people.slice(0, term ? 50 : 12).map((p) => (
              <li key={p.id} className="w-56 shrink-0 snap-start">
                <Link to={`/perfil/${p.id}`} className="flex h-full items-center gap-3 rounded-xl border border-line bg-surface p-3 text-ink no-underline hover:border-primary">
                  {p.avatarUrl ? <img src={p.avatarUrl} alt="" className="size-10 rounded-full object-cover" /> : <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft font-semibold text-primary">{p.displayName[0]!.toUpperCase()}</span>}
                  <span className="grid min-w-0"><span className="truncate text-sm font-semibold">{p.displayName}</span><span className="truncate text-xs text-muted">{p.headline ?? 'Ver perfil'}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Celular (Figma 18.1 · mobile): tópico num seletor e atalho para o seu espaço. */}
      <div className="flex gap-2 md:hidden">
        <select aria-label="Tópico" className="input !min-h-11 flex-1" value={topic} onChange={(e) => setTopic(e.target.value)}>
          <option value="">Todos os tópicos</option>
          {areas.map((a) => <option key={a.slug} value={a.slug}>{a.label}</option>)}
        </select>
        <Link to="/perfil" className="btn btn-ghost !min-h-11 no-underline">Meu espaço</Link>
      </div>
      <div role="tablist" aria-label="Conversas" className="grid grid-cols-3 gap-1 md:flex lg:pl-[13.5rem]">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`min-h-10 rounded-lg px-2 text-sm font-semibold md:flex-1 md:px-6 ${tab === k ? 'bg-surface text-ink shadow-sm' : 'bg-transparent text-ink/80'}`}>{label}</button>
        ))}
      </div>

      <div className="grid items-start gap-5 md:grid-cols-[12.5rem_minmax(0,1fr)] xl:grid-cols-[12.5rem_minmax(0,1fr)_15rem]">
        <nav aria-label="Comunidade" className="hidden rounded-xl bg-[#1f1c19] p-3 text-[#f2ece2] md:grid md:gap-1">
          <p className="m-0 px-2 pt-1 pb-2 font-serif text-lg font-semibold">Navegação</p>
          <p className="kicker m-0 px-2 text-[0.62rem] text-white/60">Seu espaço</p>
          <button type="button" className={`side-link ${!topic ? 'is-active !bg-white/15' : ''}`} onClick={() => setTopic('')}>Conversas da edição</button>
          <Link to="/perfil" className="side-link">Minhas contribuições</Link>
          <p className="kicker m-0 mt-2 px-2 text-[0.62rem] text-white/60">Tópicos</p>
          {areas.map((a) => <button key={a.slug} type="button" aria-pressed={topic === a.slug} onClick={() => setTopic(a.slug)} className={`side-link !min-h-9 text-left text-[0.8rem] ${topic === a.slug ? 'is-active !bg-white/15' : ''}`}>{a.label}</button>)}
        </nav>

        <section aria-label="Conversas">
          {q.isLoading ? <Loading /> : !d?.items.length ? (
            <p className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">
              {topic ? 'Nenhuma conversa neste tópico ainda.' : tab === 'sem-resposta' ? 'Toda conversa já recebeu resposta.' : 'Ainda não há conversas. Abra um artigo e deixe o primeiro comentário.'}
            </p>
          ) : (
            <ul className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2 xl:grid-cols-3">
              {d.items.map((p) => (
                <li key={p.id} className="grid content-start gap-3 rounded-xl border border-line bg-surface p-3.5">
                  <div className="flex items-center gap-2.5">
                    {p.author.avatarUrl
                      ? <img src={p.author.avatarUrl} alt="" className="size-8 rounded-full object-cover" />
                      : <span className="grid size-8 place-items-center rounded-full bg-[#f1e4e4] text-sm font-semibold text-primary" aria-hidden>{p.author.name[0]!.toUpperCase()}</span>}
                    <span className="grid min-w-0">
                      {p.author.id ? <Link to={`/perfil/${p.author.id}`} className="truncate text-sm font-semibold text-ink no-underline">{p.author.name}</Link> : <span className="text-sm font-semibold">{p.author.name}</span>}
                      <span className="truncate text-[11px] text-muted">{[p.author.headline, ago(p.createdAt)].filter(Boolean).join(' · ')}</span>
                    </span>
                  </div>
                  <div className="grid gap-1 rounded-md bg-line/40 p-3">
                    <p className="kicker m-0 text-[0.6rem] text-primary">{[p.article.topic, p.article.design].filter(Boolean).join(' · ')}</p>
                    <p className="m-0 font-serif text-lg leading-snug font-semibold">{p.article.headline}</p>
                    <Link to={`/artigos/${p.article.slug}`} className="text-[11px] font-semibold text-primary no-underline">Ver artigo</Link>
                  </div>
                  <div className="grid gap-1">
                    <p className="kicker m-0 text-[0.6rem] text-muted">Comentário</p>
                    <p className="m-0 text-sm leading-relaxed">{p.body}</p>
                  </div>
                  <div className="mt-auto flex items-center justify-between border-t border-line pt-2.5 text-[11px]">
                    <span className="text-muted">{p.replies} {p.replies === 1 ? 'resposta' : 'respostas'}</span>
                    <Link to={`/artigos/${p.article.slug}#comentarios`} className="font-semibold text-primary no-underline">Conversar</Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 mb-0 text-[11px] text-muted">Conversas sobre ciência e leitura de artigos. Não compartilhe dados de pacientes.</p>
        </section>

        <aside className="grid gap-5 rounded-xl border border-line bg-surface p-4 md:col-span-2 md:grid-cols-2 xl:col-span-1 xl:grid-cols-1">
          <section className="grid gap-2">
            <h2 className="m-0 font-serif text-xl font-semibold">Em discussão hoje</h2>
            {d?.inDiscussion.length ? d.inDiscussion.map((t) => (
              <Link key={t.slug} to={`/artigos/${t.articleSlug}#comentarios`} className="grid border-b border-line pb-2 no-underline">
                <span className="text-sm font-semibold text-primary">{t.label}</span>
                <span className="text-[11px] text-muted">{t.replies} {t.replies === 1 ? 'mensagem' : 'mensagens'}</span>
              </Link>
            )) : <p className="m-0 text-xs text-muted">Nenhuma conversa hoje ainda.</p>}
          </section>
          <section className="grid content-start gap-1.5 border-t border-ink pt-4 md:border-t-0 md:pt-0 xl:border-t xl:pt-4">
            <h2 className="m-0 font-serif text-xl font-semibold">Sua participação</h2>
            {d?.participation
              ? <><p className="m-0 text-xs text-muted">{d.participation.following} {d.participation.following === 1 ? 'conversa acompanhada' : 'conversas acompanhadas'}</p>
                <p className="m-0 text-xs text-muted">{d.participation.replies} {d.participation.replies === 1 ? 'resposta publicada' : 'respostas publicadas'}</p>
                <Link to="/perfil" className="text-xs font-semibold text-primary no-underline">Ver minhas contribuições</Link></>
              : <p className="m-0 text-xs text-muted"><Link to="/entrar" className="link">Entre</Link> para participar das conversas.</p>}
          </section>
          <section className="grid gap-1.5">
            <h2 className="m-0 font-serif text-xl font-semibold">Como participar</h2>
            <p className="m-0 text-xs text-muted">Traga uma pergunta, cite a fonte e explique seu raciocínio.</p>
            <Link to="/ajuda" className="text-xs font-semibold text-primary no-underline">Guia da comunidade</Link>
          </section>
        </aside>
      </div>
      {/* Portal: a página entra com transform, que prenderia o fixed. */}
      {createPortal(<Link to="/jornal" aria-label="Iniciar conversa" title="Escolha um artigo e comente para abrir uma conversa" className="fixed right-4 bottom-20 z-30 grid size-14 md:!hidden place-items-center rounded-xl bg-primary text-on-primary shadow-lg"><Plus size={26} aria-hidden /></Link>, document.body)}
    </div>
  );
}
