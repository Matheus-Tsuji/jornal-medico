// Busca de artigos (Figma FINAL, seção 07): por título, autor, DOI ou PMID, com filtros e gráfico de período.
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Bookmark, BookmarkCheck, Search, SlidersHorizontal, X } from 'lucide-react';
import { designLabels, type ArticleCard, type Source, type StudyDesign } from '@jm/contracts';
import { api, useMe, useTopics } from '../lib/api';
import { ErrorState, Loading } from '../components/ui';

const FIELDS = [
  { v: 'all', label: 'Todos', hint: 'Pesquise por título, autor, DOI ou PMID' },
  { v: 'title', label: 'Título', hint: 'Digite o título ou parte dele' },
  { v: 'author', label: 'Autor', hint: 'Digite o sobrenome do autor' },
  { v: 'doi', label: 'DOI', hint: 'Ex.: 10.1000/xyz123 ou o link doi.org' },
  { v: 'pmid', label: 'PMID', hint: 'Ex.: 38123456' },
] as const;
const FILTER_KEYS = ['topic', 'design', 'source', 'from', 'to'] as const;

type Month = { month: string; n: number };

/** Gráfico de área dos artigos por mês (dados do banco), com o trecho escolhido em destaque. */
function PeriodChart({ months, from, to }: { months: Month[]; from: string; to: string }) {
  if (months.length < 2) return <p className="m-0 text-xs text-muted">{months.length ? `${months[0]!.n} artigo(s) em ${months[0]!.month}` : 'Sem datas para mostrar.'}</p>;
  const max = Math.max(...months.map((m) => m.n));
  const W = 240, H = 56;
  const x = (i: number) => (i / (months.length - 1)) * W;
  const y = (n: number) => H - 4 - (n / max) * (H - 10);
  const line = months.map((m, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(m.n).toFixed(1)}`).join(' ');
  const inRange = (m: string) => (!from || m >= from.slice(0, 7)) && (!to || m <= to.slice(0, 7));
  const first = months.findIndex((m) => inRange(m.month));
  const last = months.length - 1 - [...months].reverse().findIndex((m) => inRange(m.month));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-14 w-full" role="img" aria-label={`Artigos por mês, de ${months[0]!.month} a ${months.at(-1)!.month}; máximo de ${max} em um mês`}>
      {first >= 0 && <rect x={x(first)} y={0} width={Math.max(2, x(last) - x(first))} height={H} className="fill-primary-soft" />}
      <path d={`${line} L${W},${H} L0,${H} Z`} className="fill-primary/15" />
      <path d={line} fill="none" className="stroke-primary" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const fmtMes = (m: string) => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`;

/** Duas alças sobre o gráfico (Figma 07): início e fim do período, em meses. Nas pontas = sem limite. */
function RangeSlider({ months, from, to, onChange }: { months: Month[]; from: string; to: string; onChange: (from: string, to: string) => void }) {
  const last = months.length - 1;
  const idx = (m: string, fallback: number) => { const i = months.findIndex((x) => x.month >= m.slice(0, 7)); return m ? (i < 0 ? last : i) : fallback; };
  const lo = idx(from, 0);
  const hi = to ? Math.max(0, months.findLastIndex((x) => x.month <= to.slice(0, 7))) : last;
  const set = (l: number, h: number) => onChange(l > 0 ? `${months[l]!.month}-01` : '', h < last ? `${months[h]!.month}-31` : '');
  return (
    <div className="grid gap-1">
      <div className="range-dual">
        <input type="range" min={0} max={last} value={lo} aria-label="Início do período" aria-valuetext={fmtMes(months[lo]!.month)} onChange={(e) => set(Math.min(Number(e.target.value), hi), hi)} />
        <input type="range" min={0} max={last} value={hi} aria-label="Fim do período" aria-valuetext={fmtMes(months[hi]!.month)} onChange={(e) => set(lo, Math.max(Number(e.target.value), lo))} />
      </div>
      <p className="m-0 text-xs text-muted">{lo === 0 && hi === last ? 'Todo o período' : `${fmtMes(months[lo]!.month)} a ${fmtMes(months[hi]!.month)}`}</p>
    </div>
  );
}

function SaveButton({ a }: { a: ArticleCard }) {
  const me = useMe();
  const nav = useNavigate();
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: () => (a.bookmarked ? api(`/bookmarks/${a.id}`, { method: 'DELETE' }) : api('/bookmarks', { method: 'POST', body: { articleId: a.id } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['busca'] }),
  });
  return (
    <>
    <button type="button" className="btn btn-ghost !min-h-9 !px-3 text-sm" aria-pressed={!!a.bookmarked} disabled={save.isPending}
      onClick={() => (me.data ? save.mutate() : nav('/entrar'))}>
      {a.bookmarked ? <BookmarkCheck size={15} aria-hidden /> : <Bookmark size={15} aria-hidden />} {a.bookmarked ? 'Salvo' : 'Salvar'}
    </button>
    {save.error && <span role="alert" className="text-xs text-danger">{save.error.message}</span>}
    </>
  );
}

function ResultCard({ a }: { a: ArticleCard }) {
  const area = a.topics[0]?.label;
  return (
    <li className="rounded-lg border border-line bg-surface p-5">
      <p className="kicker m-0 text-primary">{[area, designLabels[a.studyDesign]].filter(Boolean).join(' / ')}</p>
      <h2 className="mt-2 mb-1 font-serif text-xl leading-snug font-semibold md:text-2xl">
        <Link to={`/artigos/${a.slug}`} className="headline-link text-ink hover:underline">{a.headline}</Link>
      </h2>
      <p className="m-0 text-xs text-muted">{[a.journal, a.sourceName.replace(/\s*\(.*\)$/, '')].filter(Boolean).join(' · ')}</p>
      <div className="mt-4 flex items-center justify-between gap-3">
        <Link to={`/artigos/${a.slug}`} className="inline-flex items-center gap-2 text-sm font-semibold text-ink no-underline hover:underline"><ArrowRight size={15} aria-hidden className="text-primary" /> Abrir artigo</Link>
        <SaveButton a={a} />
      </div>
    </li>
  );
}

export default function Busca() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get('q') ?? '';
  const field = (FIELDS.find((f) => f.v === sp.get('field'))?.v ?? 'all');
  const [text, setText] = useState(q);
  const [panel, setPanel] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const topics = useTopics();
  const sources = useQuery({ queryKey: ['sources'], queryFn: () => api<Source[]>('/sources'), staleTime: 10 * 60_000 });
  const areas = (topics.data ?? []).filter((t) => t.level === 'area' && t.enabled);

  // Rascunho dos filtros no painel; só vale ao tocar em "Aplicar filtros".
  const [draft, setDraft] = useState<Record<string, string>>({});
  const openPanel = () => { setDraft(Object.fromEntries(FILTER_KEYS.map((k) => [k, sp.get(k) ?? '']))); setPanel(true); };

  const params = useMemo(() => {
    const p = new URLSearchParams();
    if (q) { p.set('q', q); p.set('field', field); }
    for (const k of FILTER_KEYS) { const v = sp.get(k); if (v) p.set(k, v); }
    return p;
  }, [sp, q, field]);
  const active = q || FILTER_KEYS.some((k) => sp.get(k));

  const list = useInfiniteQuery({
    queryKey: ['busca', params.toString()],
    enabled: !!active,
    initialPageParam: '',
    queryFn: ({ pageParam }) => api<{ items: ArticleCard[]; nextCursor: string | null }>(`/articles?${params}${pageParam ? `&cursor=${pageParam}` : ''}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const timelineParams = new URLSearchParams(params);
  timelineParams.delete('from'); timelineParams.delete('to');
  const timeline = useQuery({ queryKey: ['timeline', timelineParams.toString()], enabled: panel, queryFn: () => api<Month[]>(`/articles/timeline?${timelineParams}`) });

  const submit = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(next)) { if (v) p.set(k, v); else p.delete(k); }
    setSp(p, { replace: !!q });
  };
  const items = list.data?.pages.flatMap((pg) => pg.items) ?? [];
  const hint = FIELDS.find((f) => f.v === field)!.hint;
  const months = timeline.data ?? [];

  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 pb-16">
      <h1 className="m-0 font-serif text-4xl font-semibold tracking-tight md:text-5xl">{active ? 'Resultados da pesquisa' : 'Busca de artigos'}</h1>
      {!active && <p className="mt-2 mb-0 text-muted">Encontre artigos pelo título, nome do autor, DOI ou PMID.</p>}

      <div className="relative mt-6 grid gap-6 lg:grid-cols-[minmax(0,52rem)_1fr]">
        <div className="min-w-0">
          <form role="search" className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); submit({ q: text.trim() || null, field: text.trim() ? field : null }); }}>
            <div className="relative flex-1">
              <Search size={17} aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
              <label htmlFor="busca" className="sr-only">Termo de busca</label>
              <input id="busca" ref={input} type="search" enterKeyHint="search" className="input !min-h-12 !pr-10 !pl-10" placeholder={hint} value={text} onChange={(e) => setText(e.target.value)} />
              {text && <button type="button" aria-label="Limpar busca" className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center text-muted" onClick={() => { setText(''); input.current?.focus(); }}><X size={17} aria-hidden /></button>}
            </div>
            <button className="btn btn-primary !min-h-12 px-6">Buscar</button>
            <button type="button" className="btn btn-ghost !min-h-12" aria-expanded={panel} aria-controls="filtros" onClick={() => (panel ? setPanel(false) : openPanel())}>
              <SlidersHorizontal size={16} aria-hidden /> <span className="sm:hidden lg:inline">Filtros</span>
            </button>
          </form>
          <div role="radiogroup" aria-label="Pesquisar por" className="mt-3 flex flex-wrap gap-1.5">
            {FIELDS.map((f) => (
              <button key={f.v} type="button" role="radio" aria-checked={field === f.v} className={`chip !px-3 !py-1 !text-xs ${field === f.v ? 'chip-ok' : ''}`}
                onClick={() => (q ? submit({ field: f.v }) : setSp((p) => { p.set('field', f.v); return p; }, { replace: true }))}>
                {f.label}
              </button>
            ))}
          </div>

          {active && (
            <div className="mt-8">
              {list.isLoading && <Loading />}
              {list.error && <ErrorState error={list.error} retry={() => list.refetch()} />}
              {list.data && (
                <>
                  <p className="m-0 mb-4 text-sm font-semibold text-muted" aria-live="polite">
                    {items.length}{list.hasNextPage ? '+' : ''} {items.length === 1 ? 'artigo encontrado' : 'artigos encontrados'}
                  </p>
                  {items.length ? (
                    <ul className="m-0 grid list-none gap-4 p-0">{items.map((a) => <ResultCard key={a.id} a={a} />)}</ul>
                  ) : (
                    <div className="py-6">
                      <h2 className="m-0 font-serif text-3xl font-semibold">Nenhum artigo encontrado</h2>
                      <p className="mt-2 max-w-[60ch] text-muted">Confira a grafia ou pesquise por um termo mais curto. Para DOI e PMID, confira se o identificador está completo.</p>
                      <button type="button" className="btn btn-primary mt-4" onClick={() => { input.current?.focus(); input.current?.select(); }}>Editar pesquisa</button>
                    </div>
                  )}
                  {list.hasNextPage && <button type="button" className="btn btn-ghost mt-6" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{list.isFetchingNextPage ? 'Carregando…' : 'Ver mais resultados'}</button>}
                </>
              )}
            </div>
          )}
        </div>

        {panel && (
          <aside id="filtros" aria-label="Filtros" className="h-fit rounded-lg border border-line bg-surface p-5 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:max-h-[85vh] max-lg:overflow-y-auto max-lg:rounded-b-none lg:sticky lg:top-16">
            <div className="flex items-center justify-between">
              <h2 className="m-0 font-serif text-2xl font-semibold">Filtros</h2>
              <button type="button" className="grid size-9 place-items-center text-muted" aria-label="Fechar filtros" onClick={() => setPanel(false)}><X size={18} aria-hidden /></button>
            </div>
            <form className="mt-4 grid gap-4" onSubmit={(e) => { e.preventDefault(); submit(draft); setPanel(false); }}>
              <fieldset className="m-0 grid gap-2 border-0 p-0">
                <legend className="mb-2 text-sm font-semibold">Período</legend>
                {timeline.isLoading ? <div className="skeleton h-14" aria-hidden /> : <PeriodChart months={months} from={draft.from ?? ''} to={draft.to ?? ''} />}
                {months.length > 1 && <RangeSlider months={months} from={draft.from ?? ''} to={draft.to ?? ''} onChange={(from, to) => setDraft((d) => ({ ...d, from, to }))} />}
              </fieldset>
              <label className="grid gap-1 text-sm font-semibold">Especialidade
                <select className="input text-sm font-normal" value={draft.topic ?? ''} onChange={(e) => setDraft((d) => ({ ...d, topic: e.target.value }))}>
                  <option value="">Todas as especialidades</option>
                  {areas.map((t) => <option key={t.slug} value={t.slug}>{t.label}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-semibold">Tipo de estudo
                <select className="input text-sm font-normal" value={draft.design ?? ''} onChange={(e) => setDraft((d) => ({ ...d, design: e.target.value }))}>
                  <option value="">Todos os tipos</option>
                  {(Object.keys(designLabels) as StudyDesign[]).map((k) => <option key={k} value={k}>{designLabels[k]}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-semibold">Fonte
                <select className="input text-sm font-normal" value={draft.source ?? ''} onChange={(e) => setDraft((d) => ({ ...d, source: e.target.value }))}>
                  <option value="">Todas as fontes</option>
                  {sources.data?.filter((s) => s.enabled).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
                </select>
              </label>
              <button className="btn btn-primary">Aplicar filtros</button>
              <button type="button" className="link w-fit text-sm" onClick={() => setDraft({})}>Limpar filtros</button>
            </form>
          </aside>
        )}
      </div>
    </div>
  );
}
