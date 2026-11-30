import { Link, Navigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designLabels, type ArticleCard, type EditionSummary } from '@jm/contracts';
import { api, fmtLongDate, useMe } from '../lib/api';
import { ListRow } from '../components/ArticleCard';
import { Empty, ErrorState, Loading, PageTitle } from '../components/ui';

function PersonalList({ path, title, empty, kicker }: { path: string; title: string; empty: string; kicker: string }) {
  const me = useMe();
  const q = useQuery({ queryKey: [path, me.data?.id], enabled: !!me.data, queryFn: () => api<{ items: ArticleCard[] }>(path) });
  if (me.isLoading) return <Wrap><Loading /></Wrap>;
  if (!me.data) return <Navigate to="/entrar" replace />;
  return (
    <Wrap>
      <PageTitle kicker={kicker} title={title} />
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} retry={() => q.refetch()} />}
      {q.data && q.data.items.length === 0 && <Empty title={empty}><Link to="/jornal" className="link">Ir para a edição de hoje</Link></Empty>}
      {q.data && q.data.items.length > 0 && (
        <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
          <p className="m-0 mb-3 text-sm text-muted">{q.data.items.length} {q.data.items.length === 1 ? 'estudo' : 'estudos'} {path === '/bookmarks' ? 'salvos' : 'lidos'}</p>
          <ul className="m-0 grid list-none gap-3 p-0">{q.data.items.map((a) => <SavedCard key={a.id} a={a} removable={path === '/bookmarks'} />)}</ul>
        </section>
      )}
    </Wrap>
  );
}

/** Cartão do acervo pessoal (Figma FINAL 18): área e desenho, título, resumo, "Ler análise" e "Remover dos salvos". */
function SavedCard({ a, removable }: { a: ArticleCard; removable: boolean }) {
  const qc = useQueryClient();
  const remove = useMutation({ mutationFn: () => api(`/bookmarks/${a.id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['/bookmarks'] }) });
  return (
    <li className="rounded-md border border-line bg-paper p-4">
      <p className="kicker m-0 text-primary">{[a.topics[0]?.label, designLabels[a.studyDesign]].filter(Boolean).join(' · ')}</p>
      <h2 className="mt-1 mb-1 text-xl font-semibold leading-snug"><Link to={`/artigos/${a.slug}`} className="headline-link text-ink hover:underline">{a.headline}</Link></h2>
      {a.inShort && <p className="m-0 text-sm text-muted">{a.inShort}</p>}
      <p className="mt-2 mb-0 text-sm"><Link to={`/artigos/${a.slug}`} className="link">Ler análise</Link>{removable && <> · <button type="button" className="link" disabled={remove.isPending} onClick={() => remove.mutate()}>Remover dos salvos</button></>}</p>
    </li>
  );
}

const Wrap = ({ children }: { children: React.ReactNode }) => <div className="mx-auto max-w-4xl px-4 pb-10">{children}</div>;

export const Salvos = () => <PersonalList path="/bookmarks" kicker="Acervo pessoal" title="Salvos" empty="Você ainda não salvou nenhum estudo" />;
export const Historico = () => <PersonalList path="/history" kicker="Acervo pessoal" title="Histórico de leitura" empty="Nenhuma leitura registrada" />;

export function Edicoes() {
  const q = useQuery({ queryKey: ['editions'], queryFn: () => api<{ items: EditionSummary[] }>('/editions') });
  return (
    <Wrap>
      <PageTitle kicker="Arquivo" title="Edições anteriores">Cada edição preserva sua composição original; avisos de correção e retratação aparecem atualizados.</PageTitle>
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} retry={() => q.refetch()} />}
      {q.data && q.data.items.length === 0 && <Empty title="Nenhuma edição publicada ainda" />}
      <ul className="m-0 list-none rounded-lg border border-line bg-surface p-4 empty:hidden sm:p-5">
        {q.data?.items.map((e) => (
          <li key={e.date} className="border-b border-line py-4 last:border-b-0">
            <Link to={`/edicoes/${e.date}`} className="headline-link grid gap-1">
              <span className="kicker text-muted">Edição nº {e.number} · {e.items} {e.items === 1 ? 'estudo' : 'estudos'}{e.isDemo ? ' · demonstração' : ''}</span>
              <h2 className="m-0 font-serif text-xl font-bold first-letter:uppercase">{fmtLongDate(e.date)}</h2>
              {e.headline && <span className="text-muted">{e.headline}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </Wrap>
  );
}

export function MaisLidos() {
  const q = useQuery({ queryKey: ['rankings'], queryFn: () => api<{ criterion: string; month: string; items: (ArticleCard & { readers: number })[] }>('/rankings/monthly') });
  return (
    <Wrap>
      <PageTitle kicker="Ranking do mês" title="Mais lidos">{q.data?.criterion}</PageTitle>
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} retry={() => q.refetch()} />}
      {q.data && q.data.items.length === 0 && <Empty title="Ainda não há leitores suficientes neste mês">O ranking só aparece quando cada estudo atinge o número mínimo de leitores únicos, para não expor a leitura de poucas pessoas.</Empty>}
      <ol className="m-0 list-none p-0">
        {q.data?.items.map((a, i) => (
          <li key={a.id} className="grid grid-cols-[2.5rem_1fr] items-start">
            <span className="tnum pt-4 font-serif text-2xl font-bold text-muted">{i + 1}</span>
            <ul className="m-0 list-none p-0"><ListRow a={a} /></ul>
          </li>
        ))}
      </ol>
    </Wrap>
  );
}
