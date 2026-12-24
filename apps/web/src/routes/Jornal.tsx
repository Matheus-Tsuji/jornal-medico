import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { EditionDto } from '@jm/contracts';
import { api, fmtDate, useMe } from '../lib/api';
import { CapaCard, CapaLead } from '../components/ArticleCard';
import { DemoBanner, Empty, ErrorState, Loading } from '../components/ui';
import TrendingPanel from '../components/TrendingPanel';


export default function Jornal() {
  const { date } = useParams();
  const me = useMe();
  const q = useQuery({
    queryKey: ['edition', date ?? 'latest', me.data?.id ?? 'anon'],
    queryFn: () => api<{ edition: EditionDto | null }>(date ? `/editions/${date}` : '/editions/latest'),
  });

  if (q.isLoading) return <div className="mx-auto max-w-6xl px-4"><Loading label="Carregando a edição" lines={6} /></div>;
  if (q.error) return <div className="mx-auto max-w-6xl px-4"><ErrorState error={q.error} retry={() => q.refetch()} /></div>;
  const e = q.data?.edition;
  if (!e) {
    return (
      <div className="mx-auto max-w-6xl px-4">
        <Empty title="Ainda não há edição publicada">
          Nenhum estudo foi aprovado pela equipe editorial até agora. Preferimos uma edição curta a completar a página com conteúdo sem revisão.
        </Empty>
      </div>
    );
  }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const all = [e.headline, ...e.secondary, ...e.sections.flatMap((s) => s.items)].filter((x): x is NonNullable<typeof x> => !!x);
  // Para você: a seleção pessoal (ou geral, sem login); a manchete abre quando não há seleção.
  const picks = e.forYou.length ? e.forYou : [e.headline, ...e.secondary].filter((x): x is NonNullable<typeof x> => !!x);
  const [forYouLead, ...rest] = picks;
  const forYouRest = rest.slice(0, 4); // grade 2×2 do Figma

  return (
    <>
      {e.isDemo && <DemoBanner />}
      <div className="mx-auto max-w-6xl px-4">
        {date && date !== today && (
          <p className="m-0 border-b border-line py-2 text-sm text-muted">
            Você está lendo uma edição anterior. Avisos de correção ou retratação aparecem atualizados. <Link to="/jornal" className="link">Ir para a edição mais recente</Link>
          </p>
        )}
        {!date && !e.isPreview && e.date !== today && (
          <p className="m-0 border-b border-line py-2 text-sm text-muted">
            A edição de hoje ainda não foi publicada; esta é a mais recente disponível.
          </p>
        )}
        {e.isPreview && e.staleSince && (
          <p className="m-0 border-b border-line py-2 text-sm text-muted">
            Sem estudos novos desde {fmtDate(e.staleSince, { day: 'numeric', month: 'long' })}; esta é a seleção mais recente disponível.
          </p>
        )}
        {e.coverageNote && !e.isDemo && !e.isPreview && <p className="m-0 border-b border-line py-2 text-sm text-warning">{e.coverageNote}</p>}


        {/* Figma 14.2 · Capa: artigo em destaque + grade 2×2 (esquerda); foto e Em alta (direita). */}
        <section className="grid gap-8 py-6 lg:grid-cols-[minmax(0,1.62fr)_minmax(0,1fr)]">
          <section aria-labelledby="destaque" className="lg:border-r lg:border-line lg:pr-8">
            {(!me.data || me.data.isGuest) && (
              <p className="-mx-4 mb-4 flex justify-between border-y border-line px-4 py-3 text-xs text-muted md:hidden">Entre para personalizar sua capa <Link to="/entrar" className="font-semibold text-primary no-underline">Entrar</Link></p>
            )}
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 max-lg:border-0 lg:border-b lg:border-ink lg:pb-1">
              <h2 id="destaque" className="kicker m-0 max-lg:text-primary lg:text-ink">Artigo em destaque<span className="lg:hidden"> · {me.data && !me.data.isGuest ? 'Para você' : 'Seleção geral'}</span></h2>
              <p className="m-0 text-xs text-muted max-lg:hidden">
                {me.data && !me.data.isGuest ? <>Pelos seus interesses · <Link to="/configuracoes" className="link">Ajustar</Link></> : <>Seleção geral · <Link to="/entrar" className="link">Entre para personalizar</Link></>}
              </p>
            </div>
            <img src="/img/capa-pressao-arterial.webp" alt="" className="mb-4 aspect-[3/2] w-full rounded-lg object-cover lg:hidden" />
            {forYouLead ? <CapaLead a={forYouLead} reasons={forYouLead.reasons} /> : <p className="text-muted">Sem estudos nesta edição.</p>}
            {forYouRest.length > 0 && (
              <div className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2">
                {forYouRest.map((a) => <div key={a.id} className="border-t border-line pt-4 max-sm:border-[#e2d9c6]"><CapaCard a={a} reasons={a.reasons} /></div>)}
              </div>
            )}
          </section>
          <div className="grid content-start gap-6">
            <figure className="m-0 hidden lg:block">
              <img src="/img/capa-pressao-arterial.webp" alt="" className="aspect-[4/3] w-full rounded-sm object-cover" />
              <figcaption className="mt-2 text-xs text-muted">Imagem ilustrativa</figcaption>
            </figure>
            <TrendingPanel items={all} />
          </div>
        </section>

        {/* Seções temáticas: três colunas, filete na cor do tema */}
        {e.sections.map((s) => (
          <section key={s.topic.slug} aria-labelledby={`sec-${s.topic.slug}`} className="py-6">
            <div className="topic-rule mb-4 flex items-baseline justify-between pt-2" style={{ '--topic': s.topic.color ?? undefined } as React.CSSProperties}>
              <h2 id={`sec-${s.topic.slug}`} className="topic-text m-0 font-serif text-2xl font-bold">{s.topic.label}</h2>
              <Link to={`/temas/${s.topic.slug}`} className="link text-sm">Ver a seção</Link>
            </div>
            <div className="grid gap-x-8 gap-y-6 md:grid-cols-2 lg:grid-cols-3">
              {s.items.map((a) => <CapaCard key={a.id} a={a} summary />)}
            </div>
          </section>
        ))}

        <p className="rule-top m-0 py-6 text-center text-sm text-muted">
          {e.isPreview ? 'Fim da prévia de ' : 'Fim da edição de '}{fmtDate(e.date, { day: 'numeric', month: 'long' })}
        </p>
      </div>
    </>
  );
}
