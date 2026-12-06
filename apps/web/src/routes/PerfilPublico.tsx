// Perfil de outro leitor (tela "17 · Perfil público" do Figma). Só existe para quem tornou o perfil público.
import { Avatar, InterestPills, SocialLinks } from '../components/ProfileBits';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FollowStats, ProfileListItem, PublicProfile } from '@jm/contracts';
import { api, useMe } from '../lib/api';
import { Loading } from '../components/ui';
import Connections from '../components/Connections';
import { useState } from 'react';


/** Seguidores, seguindo e "Seguir" (Figma 17 · Perfil público). Só para perfil público de outra pessoa. */
function FollowBox({ p }: { p: PublicProfile }) {
  const me = useMe();
  const qc = useQueryClient();
  const [conn, setConn] = useState<'followers' | 'following' | null>(null);
  const toggle = useMutation({
    mutationFn: () => api<FollowStats>(`/profiles/${encodeURIComponent(p.id)}/follow`, { method: p.follow.iFollow ? 'DELETE' : 'PUT' }),
    onSuccess: (follow) => qc.setQueryData(['/profiles', p.id], { ...p, follow }),
  });
  if (!p.isPublic) return null;
  const self = me.data?.id === p.id;
  const canFollow = !!me.data && !me.data.isGuest && !self;
  return (
    <div className="grid gap-2 max-sm:w-full">
      <div className="tnum grid grid-cols-2 gap-6 text-center">
                <button type="button" onClick={() => setConn('followers')} className="grid bg-transparent"><span className="text-xl font-semibold text-primary">{p.follow.followers}</span><span className="text-xs text-primary">Seguidores</span></button>
                <button type="button" onClick={() => setConn('following')} className="grid bg-transparent"><span className="text-xl font-semibold text-primary">{p.follow.following}</span><span className="text-xs text-primary">Seguindo</span></button>
              </div>
      {canFollow && <button type="button" className={`btn ${p.follow.iFollow ? 'btn-ghost' : 'btn-primary'}`} disabled={toggle.isPending} onClick={() => toggle.mutate()}>{p.follow.iFollow ? 'Seguindo' : 'Seguir'}</button>}
      {!me.data || me.data.isGuest ? <Link to="/entrar" className="btn btn-primary no-underline">Seguir</Link> : null}
      <Connections base={`/profiles/${encodeURIComponent(p.id)}`} owner={p.displayName} stats={p.follow} kind={conn} onClose={() => setConn(null)} />
    </div>
  );
}

export default function PerfilPublico() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['/profiles', id], queryFn: () => api<PublicProfile>(`/profiles/${encodeURIComponent(id)}`), retry: false });
  if (q.isLoading) return <div className="mx-auto max-w-6xl px-4"><Loading /></div>;
  if (!q.data) {
    return (
      <div className="mx-auto grid max-w-3xl gap-3 px-4 py-16 text-center">
        <h1 className="m-0 font-serif text-3xl font-bold">Perfil não encontrado</h1>
        <p className="m-0 text-muted">Este perfil não existe ou foi encerrado.</p>
        <p className="m-0"><Link to="/comunidade" className="link">Voltar para a Comunidade</Link></p>
      </div>
    );
  }
  const p = q.data;
  const first = p.displayName.replace(/^(dr|dra)\.?\s+/i, '').split(' ')[0];
  const socials = Object.entries(p.socials).filter(([, v]) => v) as [string, string][];
  const empty = !p.about && !p.education.length && !p.certificates.length;
  return (
    // Figma "17 · Perfil público": cartão principal à esquerda; áreas de interesse num cartão à direita.
    <div className="mx-auto grid max-w-6xl items-start gap-5 px-4 py-8 lg:grid-cols-[1fr_17rem]">
      <div className="grid gap-5">
        <div className="pf-card">
          <header className="pf-head">
            <Avatar name={p.displayName} url={p.avatarUrl} />
            <div className="grid min-w-0 flex-1 gap-1">
              <h1 className="m-0 text-3xl font-bold">{p.displayName}</h1>
              <p className="m-0 text-sm text-primary">{[p.headline, p.isPublic ? 'Perfil público' : 'Perfil privado'].filter(Boolean).join(' · ')}</p>
              {socials.length > 0 && (
                <SocialLinks socials={p.socials} nofollow />
              )}
            </div>
            <FollowBox p={p} />
          </header>
          {p.about && <section className="pf-block pf-block-soft"><h2 className="pf-block-title">Sobre {first}</h2><p className="m-0 whitespace-pre-line text-sm text-muted">{p.about}</p></section>}
          {p.education.length > 0 && <section className="pf-block"><h2 className="pf-block-title">Formação e especializações</h2><p className="m-0 text-sm font-medium">{p.education.join(' · ')}</p></section>}
          {p.certificates.length > 0 && <section className="pf-block"><h2 className="pf-block-title">Certificados</h2><ul className="m-0 grid list-none gap-0.5 p-0 text-sm">{p.certificates.map((c) => <li key={c}>{c}</li>)}</ul></section>}
          {empty && <p className="pf-block-hint px-1">{p.isPublic ? 'Este leitor ainda não preencheu o perfil profissional.' : 'Este leitor mantém o perfil privado: só o nome aparece na Comunidade.'}</p>}
        </div>

        {p.publications.length > 0 && (
          <div className="pf-card">
            <section className="pf-block">
              <h2 className="pf-block-title">Publicações externas</h2>
              <ul className="m-0 grid list-none gap-4 p-0 pt-1">
                {p.publications.map((x, i) => (
                  <li key={i}>
                    {x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer nofollow" className="text-lg font-semibold link">{x.title}</a> : <span className="text-lg font-semibold">{x.title}</span>}
                    <span className="block text-xs text-muted">{[x.venue, x.year].filter(Boolean).join(' · ')}</span>
                  </li>
                ))}
              </ul>
              <p className="m-0 pt-2 text-xs text-muted">Informadas pelo próprio leitor; o Index Discovery não confere estas publicações.</p>
            </section>
          </div>
        )}
      </div>

      {p.interests.length > 0 && (
        <aside className="pf-card" aria-label="Áreas de interesse">
          <section className="pf-block">
            <h2 className="m-0 text-lg font-bold">Áreas de interesse</h2>
            <InterestPills items={p.interests} />
          </section>
        </aside>
      )}
    </div>
  );
}

/** Comunidade: todas as contas com e-mail; perfis públicos mostram especialidade e foto. */
export function ListaPerfis() {
  const q = useQuery({ queryKey: ['/profiles'], queryFn: () => api<{ items: ProfileListItem[] }>('/profiles') });
  return (
    <div className="mx-auto grid max-w-6xl gap-4 px-4 py-8">
      <header className="grid gap-1">
        <h1 className="m-0 font-serif text-3xl font-bold">Comunidade</h1>
        <p className="m-0 text-sm text-muted">Médicos, dentistas e estudantes que leem o Index Discovery. <Link to="/perfil" className="link">Abrir o meu perfil</Link></p>
      </header>
      {q.isLoading ? <Loading /> : (q.data?.items.length ?? 0) === 0
        ? <p className="pf-card m-0 text-sm text-muted">Ainda não há leitores com conta. <Link to="/perfil" className="link">Abrir o meu perfil</Link></p>
        : (
          <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
            {q.data!.items.map((p) => (
              <li key={p.id}>
                <Link to={`/perfil/${p.id}`} className="pf-tile">
                  <span className="pf-tile-letter overflow-hidden" aria-hidden>{p.avatarUrl ? <img src={p.avatarUrl} alt="" className="size-full object-cover" /> : p.displayName[0]!.toUpperCase()}</span>
                  <span className="grid"><span className="font-semibold">{p.displayName}</span><span className="text-xs text-muted">{p.isPublic ? (p.headline ?? 'Sem especialidade informada') : 'Perfil privado'}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
