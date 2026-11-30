// Perfil de outro leitor (tela "17 · Perfil público" do Figma). Só existe para quem tornou o perfil público.
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { PublicProfile } from '@jm/contracts';
import { api } from '../lib/api';
import { Loading } from '../components/ui';

const socialLabel: Record<string, string> = { linkedin: 'LinkedIn', instagram: 'Instagram', orcid: 'ORCID', lattes: 'Lattes' };

export default function PerfilPublico() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['/profiles', id], queryFn: () => api<PublicProfile>(`/profiles/${encodeURIComponent(id)}`), retry: false });
  if (q.isLoading) return <div className="mx-auto max-w-6xl px-4"><Loading /></div>;
  if (!q.data) {
    return (
      <div className="mx-auto grid max-w-3xl gap-3 px-4 py-16 text-center">
        <h1 className="m-0 font-serif text-3xl font-bold">Perfil não encontrado</h1>
        <p className="m-0 text-muted">Este perfil não existe ou não é público.</p>
        <p className="m-0"><Link to="/jornal" className="link">Voltar para a capa</Link></p>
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
            <span className="pf-avatar" aria-hidden>{p.displayName[0]!.toUpperCase()}</span>
            <div className="grid min-w-0 flex-1 gap-1">
              <h1 className="m-0 text-3xl font-bold">{p.displayName}</h1>
              <p className="m-0 text-sm text-primary">{[p.headline, 'Perfil público'].filter(Boolean).join(' · ')}</p>
              {socials.length > 0 && (
                <p className="pf-socials">{socials.map(([k, v]) => <a key={k} href={v} target="_blank" rel="noopener noreferrer nofollow">{socialLabel[k] ?? k}</a>)}</p>
              )}
            </div>
          </header>
          {p.about && <section className="pf-block pf-block-soft"><h2 className="pf-block-title">Sobre {first}</h2><p className="m-0 whitespace-pre-line text-sm text-muted">{p.about}</p></section>}
          {p.education.length > 0 && <section className="pf-block"><h2 className="pf-block-title">Formação e especializações</h2><p className="m-0 text-sm font-medium">{p.education.join(' · ')}</p></section>}
          {p.certificates.length > 0 && <section className="pf-block"><h2 className="pf-block-title">Certificados</h2><ul className="m-0 grid list-none gap-0.5 p-0 text-sm">{p.certificates.map((c) => <li key={c}>{c}</li>)}</ul></section>}
          {empty && <p className="pf-block-hint px-1">Este leitor ainda não preencheu o perfil profissional.</p>}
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
            <p className="m-0 flex flex-wrap gap-2 pt-2">{p.interests.map((t, i) => <Link key={t.slug} to={`/temas/${t.slug}`} className={`pf-pill ${i === 0 ? 'pf-pill-solid' : ''}`}>{t.label}</Link>)}</p>
          </section>
        </aside>
      )}
    </div>
  );
}

/** TEMPORÁRIO (2026-11-26): aba "Perfis (teste)" para abrir os perfis públicos e testar as telas. Remover depois. */
export function ListaPerfis() {
  const q = useQuery({ queryKey: ['/profiles'], queryFn: () => api<{ items: { id: string; displayName: string; headline: string | null }[] }>('/profiles') });
  return (
    <div className="mx-auto grid max-w-6xl gap-4 px-4 py-8">
      <header className="grid gap-1">
        <h1 className="m-0 font-serif text-3xl font-bold">Perfis (teste)</h1>
        <p className="m-0 text-sm text-muted">Aba temporária para testar as telas. Aparecem só os perfis marcados como públicos. <Link to="/perfil" className="link">Abrir o meu perfil</Link></p>
      </header>
      {q.isLoading ? <Loading /> : (q.data?.items.length ?? 0) === 0
        ? <p className="pf-card m-0 text-sm text-muted">Nenhum perfil público ainda. Em <Link to="/perfil" className="link">Meu perfil</Link>, marque "Perfil público" para o seu aparecer aqui.</p>
        : (
          <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
            {q.data!.items.map((p) => (
              <li key={p.id}>
                <Link to={`/perfil/${p.id}`} className="pf-tile">
                  <span className="pf-tile-letter" aria-hidden>{p.displayName[0]!.toUpperCase()}</span>
                  <span className="grid"><span className="font-semibold">{p.displayName}</span><span className="text-xs text-muted">{p.headline ?? 'Sem especialidade informada'}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
