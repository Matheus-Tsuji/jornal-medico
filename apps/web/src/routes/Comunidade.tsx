// Comunidade (Figma 18.1 · Conversas em cartas): cada carta mostra quem comentou, o artigo de contexto e o comentário.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import type { CommunityFeed } from '@jm/contracts';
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
  const me = useMe();
  const topics = useTopics();
  const q = useQuery({ queryKey: ['community', tab, me.data?.id ?? 'anon'], queryFn: () => api<CommunityFeed>(`/community/feed?tab=${tab}`) });
  const areas = (topics.data ?? []).filter((t) => t.level === 'area' && t.enabled);
  const d = q.data;

  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-8">
      <h1 className="m-0 font-serif text-3xl font-bold">Comunidade</h1>
      <div className="flex flex-wrap items-center gap-3 lg:pl-[13.5rem]">
        <div role="tablist" aria-label="Conversas" className="flex flex-1 flex-wrap gap-1">
          {TABS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`min-h-10 rounded-lg px-6 text-sm font-semibold ${tab === k ? 'bg-[#fbf8f1] text-ink shadow-sm' : 'bg-transparent text-ink/80'}`}>{label}</button>
          ))}
        </div>
        <Link to="/busca" className="btn btn-ghost !min-h-10 !px-3 no-underline" aria-label="Buscar artigos"><Search size={16} aria-hidden /></Link>
        <Link to="/jornal" className="btn btn-primary !min-h-10 no-underline" title="Escolha um artigo e comente para abrir uma conversa">Iniciar conversa</Link>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[12.5rem_minmax(0,1fr)_15rem]">
        <nav aria-label="Comunidade" className="hidden rounded-xl bg-[#1f1c19] p-3 text-[#f2ece2] lg:grid lg:gap-1">
          <p className="m-0 px-2 pt-1 pb-2 font-serif text-lg font-semibold">Navegação</p>
          <p className="kicker m-0 px-2 text-[0.62rem] text-white/60">Seu espaço</p>
          <button type="button" className="side-link is-active !bg-white/15" onClick={() => setTab('para-voce')}>Conversas da edição</button>
          <Link to="/perfil" className="side-link">Minhas contribuições</Link>
          <p className="kicker m-0 mt-2 px-2 text-[0.62rem] text-white/60">Tópicos</p>
          {areas.map((a) => <Link key={a.slug} to={`/areas/${a.slug}`} className="side-link !min-h-9 text-[0.8rem]">{a.label}</Link>)}
        </nav>

        <section aria-label="Conversas">
          {q.isLoading ? <Loading /> : !d?.items.length ? (
            <p className="rounded-xl border border-line bg-[#fbf8f1] p-6 text-sm text-muted">
              {tab === 'sem-resposta' ? 'Toda conversa já recebeu resposta.' : 'Ainda não há conversas. Abra um artigo e deixe o primeiro comentário.'}
            </p>
          ) : (
            <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
              {d.items.map((p) => (
                <li key={p.id} className="grid content-start gap-3 rounded-xl border border-line bg-[#fbf8f1] p-3.5">
                  <div className="flex items-center gap-2.5">
                    {p.author.avatarUrl
                      ? <img src={p.author.avatarUrl} alt="" className="size-8 rounded-full object-cover" />
                      : <span className="grid size-8 place-items-center rounded-full bg-[#f1e4e4] text-sm font-semibold text-primary" aria-hidden>{p.author.name[0]!.toUpperCase()}</span>}
                    <span className="grid min-w-0">
                      {p.author.id ? <Link to={`/perfil/${p.author.id}`} className="truncate text-sm font-semibold text-ink no-underline">{p.author.name}</Link> : <span className="text-sm font-semibold">{p.author.name}</span>}
                      <span className="truncate text-[11px] text-muted">{[p.author.headline, ago(p.createdAt)].filter(Boolean).join(' · ')}</span>
                    </span>
                  </div>
                  <div className="grid gap-1 rounded-md bg-[#efe8da] p-3">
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

        <aside className="grid gap-5 rounded-xl border border-line bg-[#fbf8f1] p-4">
          <section className="grid gap-2">
            <h2 className="m-0 font-serif text-xl font-semibold">Em discussão hoje</h2>
            {d?.inDiscussion.length ? d.inDiscussion.map((t) => (
              <Link key={t.slug} to={`/artigos/${t.articleSlug}#comentarios`} className="grid border-b border-line pb-2 no-underline">
                <span className="text-sm font-semibold text-primary">{t.label}</span>
                <span className="text-[11px] text-muted">{t.replies} {t.replies === 1 ? 'mensagem' : 'mensagens'}</span>
              </Link>
            )) : <p className="m-0 text-xs text-muted">Nenhuma conversa hoje ainda.</p>}
          </section>
          <section className="grid gap-1.5 border-t border-ink pt-4">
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
    </div>
  );
}
