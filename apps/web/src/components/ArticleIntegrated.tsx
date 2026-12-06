// Artigo V3 · "Compreensão Científica Integrada" (Figma, canvas 14): a leitura guiada que ficava no modo aprofundamento
// passa para o próprio artigo. Dados da análise (extração validada) + blocos da leitura guiada (IA, conferidos na fonte).
// Sem leitura guiada pronta, cada bloco usa só a análise; o que faltar aparece como "não informado".
import { Fragment, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { designLabels, type ArticleCard, type ArticleDetail, type DeepDive, type EvidenceResultDto } from '@jm/contracts';
import { fmtCi, fmtNum, fmtVal } from '../lib/api';
import { ConfoundingDiagram, ScopeDiagram } from './DeepDiagrams';

type An = NonNullable<ArticleDetail['analysis']>;

const Missing = ({ children = 'Não informado no material disponível ou não se aplica a esse desenho de estudo.' }: { children?: ReactNode }) => <p className="m-0 text-muted italic">{children}</p>;
const Para = ({ v }: { v: string | null | undefined }) => (v ? <p className="m-0 max-w-[72ch] leading-relaxed">{v}</p> : <Missing />);
const H3 = ({ children }: { children: ReactNode }) => <h3 className="m-0 mt-8 mb-3 font-serif text-[1.6rem] leading-tight font-semibold text-primary">{children}</h3>;
const H4 = ({ children }: { children: ReactNode }) => <h4 className="m-0 mt-6 mb-2 text-base font-semibold">{children}</h4>;

export function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="rule-top scroll-mt-20 py-8">
      <h2 id={id} className="m-0 mb-2 font-serif text-[2rem] leading-tight font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function FactTable({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="m-0 overflow-hidden rounded-sm bg-surface">
      {rows.map(([k, v]) => (
        <div key={k} className="grid gap-1 border-b border-line px-4 py-3 last:border-b-0 sm:grid-cols-[11rem_1fr] sm:gap-4">
          <dt className="text-sm font-semibold text-muted">{k}</dt>
          <dd className="m-0 text-[0.95rem]">{v ?? <span className="text-muted">Não informado no resumo consultado</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Pergunta clínica em PICO/PECO, em cartão (Figma 10.9 · "O que foi comparado?"). */
function PicoCard({ a, an }: { a: ArticleDetail; an: An }) {
  const exp = ['cohort', 'case_control', 'cross_sectional'].includes(a.studyDesign);
  const outcomes = [...new Set(an.results.map((r) => r.outcome))].slice(0, 4).join(', ');
  const rows: [string, string, string | null | undefined][] = [
    ['P', 'População', an.population.description],
    [exp ? 'E' : 'I', exp ? 'Exposição' : 'Intervenção', an.interventionOrExposure],
    ['C', 'Comparadores', an.comparator],
    ['O', 'Desfechos', outcomes || null],
  ];
  return (
    <section aria-labelledby="pico" className="mt-8 rounded-lg border border-line bg-surface p-5">
      <p className="m-0 text-xs font-semibold tracking-wide text-primary uppercase">Pergunta clínica em {exp ? 'PECO' : 'PICO'}</p>
      <h3 id="pico" className="m-0 mt-2 mb-4 font-serif text-2xl font-semibold">O que foi comparado?</h3>
      <ul className="m-0 grid list-none p-0">
        {rows.map(([l, t, v]) => (
          <li key={t} className="grid grid-cols-[2rem_1fr] gap-3 border-b border-line py-3 last:border-b-0">
            <span className="grid size-7 place-items-center rounded bg-line/60 text-xs font-bold text-primary" aria-hidden>{l}</span>
            <span><span className="block text-sm font-semibold">{t}</span><span className="block text-[0.95rem]">{v || <span className="text-muted">Não informado no resumo consultado</span>}</span></span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const outcomeKey = (r: EvidenceResultDto) => r.id;

/** Gráfico de estimativas e IC de TODOS os resultados com intervalo (eixo log para razões). */
function ForestPlot({ results }: { results: EvidenceResultDto[] }) {
  const rows = results.filter((r) => r.estimate !== null && r.confidenceInterval && r.measureKind === 'ratio' && r.confidenceInterval.lower > 0);
  if (rows.length < 1) return null;
  const vals = rows.flatMap((r) => [r.confidenceInterval!.lower, r.confidenceInterval!.upper]).concat(1);
  const lo = Math.log(Math.min(...vals)), hi = Math.log(Math.max(...vals));
  const pad = (hi - lo) * 0.08 || 0.2;
  const x = (v: number) => ((Math.log(v) - lo + pad) / (hi - lo + 2 * pad)) * 100;
  return (
    <figure className="m-0 mt-4 rounded-lg bg-surface p-4" role="group" aria-label={`Gráfico de efeito: estimativas e intervalos de confiança de ${rows.length} resultado(s); os mesmos números estão na tabela.`}>
      <div className="grid gap-2.5">
        {rows.map((r, i) => (
          <Fragment key={r.id}>
          {r.comparator !== rows[i - 1]?.comparator && new Set(rows.map((x) => x.comparator)).size > 1 && (
            <p className={`m-0 text-xs font-semibold tracking-wide text-primary ${i ? 'mt-3 border-t border-line pt-3' : ''}`}>vs {r.comparator ?? 'comparador não informado'}</p>
          )}
          <div className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,11rem)]">
            <p className="m-0 text-sm leading-snug font-semibold">{r.outcome}</p>
            <div className="relative h-5" aria-hidden>
              <span className="absolute inset-y-0 border-l border-dashed border-muted/60" style={{ left: `${x(1)}%` }} />
              <span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-accent" style={{ left: `${x(r.confidenceInterval!.lower)}%`, width: `${x(r.confidenceInterval!.upper) - x(r.confidenceInterval!.lower)}%` }} />
              <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 bg-primary" style={{ left: `${x(r.estimate!)}%` }} />
            </div>
            <p className="tnum m-0 text-xs text-muted sm:text-right">{r.measure} <strong className="text-sm text-ink">{fmtVal(r.estimate, r.estimateRaw)}</strong> ({fmtCi(r.confidenceInterval!)})</p>
          </div>
          </Fragment>
        ))}
      </div>
      <figcaption className="mt-3 text-xs text-muted">Escala logarítmica · Quadrado = estimativa · Linha horizontal = IC {fmtNum(rows[0]!.confidenceInterval!.level)}% · Linha tracejada = 1 (sem diferença).</figcaption>
    </figure>
  );
}

/** Figma 14.1 · "Principais resultados": um desfecho por linha, com barra do intervalo, estimativa grande e leitura curta.
 *  Só medidas de razão com IC (a linha 1 é "sem diferença"); a certeza por desfecho só aparece se vier do estudo. */
export function MainResults({ results }: { results: EvidenceResultDto[] }) {
  const rows = results.filter((r) => r.estimate !== null && r.confidenceInterval && r.measureKind === 'ratio' && r.confidenceInterval.lower > 0).slice(0, 6);
  if (!rows.length) return null;
  const vals = rows.flatMap((r) => [r.confidenceInterval!.lower, r.confidenceInterval!.upper]).concat(1);
  const lo = Math.log(Math.min(...vals)), hi = Math.log(Math.max(...vals));
  const pad = (hi - lo) * 0.08 || 0.2;
  const x = (v: number) => ((Math.log(v) - lo + pad) / (hi - lo + 2 * pad)) * 100;
  const reading = (r: EvidenceResultDto) => r.confidenceInterval!.lower > 1 ? 'Possível aumento' : r.confidenceInterval!.upper < 1 ? 'Possível redução' : 'Efeito permanece incerto';
  return (
    <section aria-labelledby="principais" className="mb-5 rounded-lg bg-surface p-5">
      <h3 id="principais" className="m-0 font-serif text-2xl font-semibold">Principais resultados</h3>
      <div className="mt-3 hidden grid-cols-[minmax(0,11rem)_minmax(0,1fr)_6.5rem_6rem] gap-4 border-b border-line pb-1 text-[0.65rem] font-semibold tracking-wide text-muted uppercase sm:grid">
        <span>Desfecho / base</span><span>Estimativa e incerteza</span><span>{rows[0]!.measure ?? 'Medida'} · IC {fmtNum(rows[0]!.confidenceInterval!.level)}%</span><span>Certeza</span>
      </div>
      <ul className="m-0 grid list-none p-0" role="list">
        {rows.map((r) => (
          <li key={r.id} className="grid items-center gap-x-4 gap-y-2 border-b border-line py-4 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_6.5rem_6rem]">
            <div className="grid gap-0.5">
              <p className="m-0 text-sm font-semibold">{r.outcome}</p>
              {r.sampleSize && <p className="m-0 text-xs text-muted">{r.sampleSize.toLocaleString('pt-BR')} participantes</p>}
              <p className="m-0 text-xs text-muted">{reading(r)}</p>
            </div>
            <div className="relative h-5" aria-hidden>
              <span className="absolute inset-y-[-0.5rem] border-l border-dashed border-muted/70" style={{ left: `${x(1)}%` }} />
              <span className="absolute top-1/2 h-px -translate-y-1/2 bg-primary" style={{ left: `${x(r.confidenceInterval!.lower)}%`, width: `${x(r.confidenceInterval!.upper) - x(r.confidenceInterval!.lower)}%` }} />
              <span className="absolute top-1/2 h-2.5 -translate-y-1/2 border-l border-primary" style={{ left: `${x(r.confidenceInterval!.lower)}%` }} />
              <span className="absolute top-1/2 h-2.5 -translate-y-1/2 border-l border-primary" style={{ left: `${x(r.confidenceInterval!.upper)}%` }} />
              <span className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" style={{ left: `${x(r.estimate!)}%` }} />
            </div>
            <p className="tnum m-0"><span className="block font-serif text-3xl font-semibold">{fmtVal(r.estimate, r.estimateRaw)}</span><span className="text-xs text-muted">{fmtNum(r.confidenceInterval!.lower)}–{fmtNum(r.confidenceInterval!.upper)}</span></p>
            <p className="m-0 text-xs text-muted">Não informada</p>
          </li>
        ))}
      </ul>
      <p className="m-0 mt-3 text-xs text-muted">Escala logarítmica · Ponto = estimativa · Barra = intervalo de confiança · Linha tracejada = 1 (sem diferença). Certeza por desfecho aparece quando o estudo a informa.</p>
      <a href="#resultados" className="mt-2 inline-flex min-h-11 items-center text-xs font-semibold text-primary">Ver resultados completos e medidas adicionais ↓</a>
    </section>
  );
}

/** "Anatomia do resultado": escolha um desfecho e veja medida, estimativa e limites do intervalo. */
function ResultAnatomy({ results }: { results: EvidenceResultDto[] }) {
  const rows = results.filter((r) => r.estimate !== null);
  const [sel, setSel] = useState(rows[0] ? outcomeKey(rows[0]) : '');
  const r = rows.find((x) => outcomeKey(x) === sel) ?? rows[0];
  if (!r) return null;
  const cards: [string, ReactNode][] = [
    ['Medida', r.measure ?? '—'],
    ['Estimativa', fmtVal(r.estimate, r.estimateRaw)],
    ['Limite inferior', r.confidenceInterval ? fmtVal(r.confidenceInterval.lower) : '—'],
    ['Limite superior', r.confidenceInterval ? fmtVal(r.confidenceInterval.upper) : '—'],
  ];
  return (
    <>
      <H3>Anatomia do resultado</H3>
      <p className="m-0 mb-3 text-sm text-muted">Selecione um desfecho da tabela. O contexto permanece visível.</p>
      <div role="radiogroup" aria-label="Desfecho" className="flex flex-wrap gap-2">
        {rows.slice(0, 8).map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={x.id === r.id} onClick={() => setSel(outcomeKey(x))}
            className={`btn !min-h-10 text-sm ${x.id === r.id ? 'btn-primary' : 'btn-ghost'}`}>{x.outcome}</button>
        ))}
      </div>
      <div className="mt-4 rounded-lg bg-line/40 p-5">
        <p className="m-0 text-xs font-semibold tracking-wide text-primary uppercase">Resultado selecionado</p>
        <p className="m-0 mt-1 font-serif text-[1.7rem] font-semibold">{r.outcome}</p>
        <p className="m-0 text-sm text-muted">{[r.comparator && `vs ${r.comparator}`, r.timepoint].filter(Boolean).join(' · ')}</p>
        <p className="m-0 mt-4 text-xs font-semibold text-primary">Medida, estimativa e IC {r.confidenceInterval ? `${fmtNum(r.confidenceInterval.level)}%` : ''}</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-4">
          {cards.map(([k, v]) => <div key={k} className="rounded-md bg-surface p-3"><p className="m-0 text-xs text-muted">{k}</p><p className="tnum m-0 font-serif text-2xl font-semibold text-primary">{v}</p></div>)}
        </div>
        {r.sampleSize && <p className="m-0 mt-3 text-xs text-muted">Base: {r.sampleSize.toLocaleString('pt-BR')} participantes</p>}
      </div>
    </>
  );
}

const BiblioRow = ({ k, v, src }: { k: string; v: ReactNode; src: string }) => (
  <div className="grid grid-cols-[1fr_auto] gap-3 border-b border-line py-2.5 text-sm sm:grid-cols-[1fr_10rem_9rem]"><span>{k}</span><span className="font-semibold">{v}</span><span className="text-xs text-primary max-sm:hidden">{src}</span></div>
);

/** Perfil bibliográfico (Figma 10.9 · Leitura rápida): o que o INDI sabe hoje; o resto fica "A verificar". */
/** Dados mínimos do perfil bibliográfico: servem ao artigo (ArticleDetail) e aos cards (ArticleCard). */
export type BiblioSource = Pick<ArticleCard, 'journal' | 'sourceName' | 'doi' | 'pmid' | 'pmcid' | 'retractionStatus'> & { journalQualis?: ArticleCard['journalQualis']; journalClassification?: ArticleDetail['journalClassification'] };

export function BiblioProfile({ a, compact = false }: { a: BiblioSource; compact?: boolean }) {
  const qualis = a.journalClassification ?? a.journalQualis;
  const toCheck = <span className="text-muted">A verificar</span>;
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => ref.current?.showModal()}
        className={`flex w-full items-center justify-between gap-3 rounded-lg border border-line bg-surface text-left text-ink hover:border-primary ${compact ? 'px-4 py-3' : 'mt-5 p-5'}`}>
        <span><span className={`block font-serif font-semibold ${compact ? 'text-lg' : 'text-2xl'}`}>Perfil bibliográfico</span><span className="block text-sm text-muted">Periódico, indicadores e acesso à publicação</span></span>
        <ChevronRight size={18} aria-hidden className="shrink-0 text-muted" />
      </button>
      {/* Painel: entra pela direita no computador e sobe de baixo no celular. */}
      <dialog ref={ref} aria-labelledby={`biblio-${a.doi ?? a.pmid ?? 'x'}`} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }} className="sheet border-0 bg-paper p-0 text-ink backdrop:bg-black/50">
        <div className="grid gap-5 p-6">
          <div className="flex items-start justify-between gap-3">
            <div><h2 id={`biblio-${a.doi ?? a.pmid ?? 'x'}`} className="m-0 font-serif text-2xl font-semibold">Perfil bibliográfico</h2><p className="m-0 text-sm text-muted">Periódico, indicadores e acesso à publicação</p></div>
            <button type="button" aria-label="Fechar" className="grid size-9 shrink-0 place-items-center rounded-md bg-transparent text-muted hover:text-ink" onClick={() => ref.current?.close()}><X size={18} aria-hidden /></button>
          </div>
          <div>
            <p className="m-0 text-xs font-semibold tracking-wide text-primary uppercase">Periódico</p>
            <p className="m-0 mt-1 font-serif text-2xl font-semibold">{a.journal ?? a.sourceName}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {([['Qualis CAPES', qualis ? `${qualis.stratum}${qualis.cycle ? ` (${qualis.cycle})` : ''}` : 'Não classificado', 'Sucupira'], ['Indexação', a.pmid ? 'PubMed / MEDLINE' : a.sourceName, 'NLM Catalog']] as const).map(([k, v, src]) => (
                <div key={k} className="rounded-md bg-line/40 p-3"><p className="m-0 flex justify-between text-sm font-semibold">{k}<span className="text-xs font-normal text-primary">{src}</span></p><p className="m-0 mt-1 text-lg font-semibold text-primary">{v}</p></div>
              ))}
            </div>
          </div>
          <div>
            <p className="m-0 mb-1 text-xs font-semibold tracking-wide text-primary uppercase">Publicação</p>
            <BiblioRow k="DOI" v={a.doi ?? '—'} src="Crossref" />
            <BiblioRow k="PMID" v={a.pmid ?? '—'} src="PubMed" />
            <BiblioRow k="Citações recebidas" v={toCheck} src="OpenAlex" />
          </div>
          <div>
            <p className="m-0 mb-1 text-xs font-semibold tracking-wide text-primary uppercase">Acesso e integridade editorial</p>
            <BiblioRow k="Acesso ao texto integral" v={a.pmcid ? 'Aberto (PMC)' : toCheck} src="PubMed Central" />
            <BiblioRow k="Situação editorial" v={a.retractionStatus === 'retracted' ? 'Retratada' : a.retractionStatus === 'none' ? 'Sem aviso registrado' : toCheck} src="Crossref" />
          </div>
          <p className="m-0 text-xs text-muted">Indicadores bibliométricos não representam uma avaliação da qualidade metodológica da publicação.</p>
        </div>
      </dialog>
    </>
  );
}

export default function ArticleIntegrated({ a, an, deep }: { a: ArticleDetail; an: An; deep: DeepDive | null }) {
  const b = deep?.blocks;
  const m = deep?.measure;
  return (
    <div className="mt-2">
      <HowToRead an={an} />
      <Block id="contexto" title="O artigo explicado">
        <div className="grid gap-x-10 gap-y-2 sm:grid-cols-2">
          <div><H3>Contexto</H3><Para v={an.context} /></div>
          <div><H3>Objetivo</H3><Para v={an.objective} /></div>
        </div>
        {deep?.sections.introducao.guidingQuestion && (
          <div className="mt-8">
            <p className="m-0 text-xs font-semibold tracking-wide text-primary uppercase">Pergunta que orienta a leitura</p>
            <p className="m-0 mt-1 text-lg font-semibold">{deep.sections.introducao.guidingQuestion}</p>
          </div>
        )}
        <PicoCard a={a} an={an} />
      </Block>

      <Block id="desenho" title="Metodologia ilustrada">
        <H4>Desenho e população</H4>
        <FactTable rows={[
          ['Desenho', designLabels[an.studyDesign]],
          ['Amostra', an.population.sampleSize?.toLocaleString('pt-BR')],
          ['População', an.population.description],
          ['Seguimento', an.population.followUp],
          ['Intervenção', an.interventionOrExposure],
          ['Comparador', an.comparator],
        ]} />
        <H3>Relatado pelos autores</H3><Para v={an.methods} />
        {(b?.methodSummary || deep?.sections.metodologia.paragraphs[0]) && <><H3>Explicação metodológica do INDI</H3><Para v={b?.methodSummary ?? deep?.sections.metodologia.paragraphs[0]} /></>}
        <div className="mt-8"><ConfoundingDiagram c={b?.confounding ?? null} design={an.studyDesign} /></div>
      </Block>
      <Transparency an={an} />

      <Block id="resultados" title="Resultados e interpretação estatística">
        {m && (
          <>
            <H3>O que é {/^[A-Z]{2,4}\b/.test(m.name) ? `a ${m.name.split(' ')[0]}` : `a medida (${m.name})`}?</H3>
            <div className="rounded-lg bg-line/40 p-5">
              <p className="m-0 text-xs font-semibold tracking-wide text-primary uppercase">Como é obtida?</p>
              <p className="m-0 mt-3 text-center font-serif text-xl font-semibold">{m.howObtained}</p>
            </div>
            <p className="m-0 mt-3 max-w-[72ch] leading-relaxed">{m.whatIs}</p>
            <H3>Como interpretar?</H3>
            <ul className="m-0 grid list-none gap-2 p-0">{m.interpretation.map((i) => <li key={i.condition} className="grid gap-1 sm:grid-cols-[12rem_1fr]"><span className="font-semibold">{i.condition}</span><span>{i.meaning}</span></li>)}</ul>
          </>
        )}
        <H3>Tabela de resultados</H3>
        <ResultsByContext results={an.results} />
        <H4>Estimativas e intervalos de confiança</H4>
        <ForestPlot results={an.results} />
        <ResultAnatomy results={an.results} />
        {m && <><H3>O que não permite concluir?</H3><Para v={m.cannotConclude} /></>}
        <p className="m-0 mt-5 max-w-[72ch] text-xs text-muted">P-valor e intervalo de confiança são reportados por desfecho, como na fonte. Resultado não significativo não prova ausência de efeito.</p>
      </Block>

      <Block id="importancia" title="Fundamentação epidemiológica">
        <Applicability an={an} />
        <H3>Comparabilidade entre populações</H3>
        <p className="m-0 text-sm text-muted">Diagrama conceitual · as camadas representam recortes de população, não proporções.</p>
        <ScopeDiagram scope={b?.scope ?? null} population={an.population.description} />
        <section id="limitacoes" aria-labelledby="limitacoes-t" className="scroll-mt-20">
          <H4><span id="limitacoes-t">Limitações e vieses</span></H4>
          {an.limitations.length ? <ul className="m-0 grid list-none gap-2 p-0">{an.limitations.map((l) => <li key={l}>• {l}</li>)}</ul> : <Missing />}
          <div className="mt-4"><FactTable rows={[
            ['Risco de viés', an.riskOfBias.status === 'preliminary_signals' ? an.riskOfBias.rationale : 'Não avaliado formalmente.'],
            ['Avaliação do INDI', 'Não avaliada independentemente.'],
          ]} /></div>
        </section>
        <H3>Precisão e certeza da evidência</H3>
        <Para v={b?.precisionNote ?? 'Um intervalo amplo sinaliza imprecisão. A certeza do conjunto de evidências também depende de fatores como risco de viés e aplicabilidade.'} />
        <p className="m-0 mt-4 text-xs text-muted">Conteúdo informativo. Não constitui recomendação de conduta para pacientes nem indica mudança de protocolo.</p>
      </Block>
    </div>
  );
}

/** Tabela de resultados agrupada por comparação (Figma: um quadro por contexto/comparador). */
function ResultsByContext({ results }: { results: EvidenceResultDto[] }) {
  if (!results.length) return <Missing>Este tipo de publicação não traz resultados quantitativos estruturados.</Missing>;
  const groups = new Map<string, EvidenceResultDto[]>();
  for (const r of results) { const k = r.comparator ? `vs ${r.comparator}` : 'Resultados'; groups.set(k, [...(groups.get(k) ?? []), r]); }
  return (
    <div className="grid gap-6">
      {[...groups].map(([g, rs]) => (
        <div key={g} className="min-w-0">
          {groups.size > 1 && <p className="m-0 mb-1 text-sm font-semibold">{g}</p>}
          <table className="results-table tnum w-full border-collapse text-left text-sm">
            <thead><tr className="border-b border-line text-xs text-muted">{['Desfecho', 'Medida', 'Estimativa', 'IC', 'Base', 'p-valor'].map((h) => <th key={h} scope="col" className="py-2 pr-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {rs.map((r) => (
                <tr key={r.id} className="border-b border-line align-top">
                  <th scope="row" className="py-2.5 pr-3 font-semibold">{r.outcome}{r.timepoint && <span className="block text-xs font-normal text-muted">{r.timepoint}</span>}</th>
                  <td className="py-2.5 pr-3"><span className="result-label">Medida</span>{r.measure ?? '—'}</td>
                  <td className="py-2.5 pr-3 font-semibold"><span className="result-label">Estimativa</span>{fmtVal(r.estimate, r.estimateRaw)}</td>
                  <td className="py-2.5 pr-3"><span className="result-label">IC</span>{r.confidenceInterval ? fmtCi(r.confidenceInterval) : <span className="text-muted">não informado</span>}</td>
                  <td className="py-2.5 pr-3"><span className="result-label">Base</span>{r.sampleSize ? r.sampleSize.toLocaleString('pt-BR') : <span className="text-muted">—</span>}</td>
                  <td className="py-2.5"><span className="result-label">p-valor</span>{r.pValue?.raw ?? <span className="text-muted">não informado</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

/** Painel recolhível dos quadros 14.1 (Transparência, Aplicabilidade). */
function Panel({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <details open className="group mt-8 rounded-xl bg-line/50 p-6">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-4">
        <span><span className="block font-serif text-2xl font-semibold">{title}</span><span className="mt-1 block text-sm text-muted">{sub}</span></span>
        <span className="shrink-0 text-sm font-semibold text-primary"><span className="group-open:hidden">Expandir</span><span className="hidden group-open:inline">Recolher</span></span>
      </summary>
      <div className="mt-5">{children}</div>
    </details>
  );
}
const Tile = ({ kicker, children }: { kicker: string; children: ReactNode }) => (
  <div className="rounded-lg bg-surface p-4"><p className="m-0 mb-2 text-sm font-semibold text-primary">{kicker}</p>{children}</div>
);

/** Figma 14.1 · Interpretação: quatro chaves de leitura montadas só com o que a análise informa. */
function HowToRead({ an }: { an: An }) {
  const ratio = an.results.filter((r) => r.confidenceInterval);
  const crosses = ratio.some((r) => { const n = r.measureKind === 'ratio' ? 1 : 0; return r.confidenceInterval!.lower <= n && r.confidenceInterval!.upper >= n; });
  const cards: [string, string, string][] = [
    ['01 · Precisão', !ratio.length ? 'Sem intervalos' : crosses ? 'Intervalos amplos' : 'Leia o intervalo',
      !ratio.length ? 'O material não traz intervalos de confiança estruturados.' : crosses ? 'Em resultados incertos, os dados admitem efeitos menores ou maiores. Leia o ponto junto ao intervalo.' : 'O ponto é a melhor estimativa; o intervalo mostra a faixa compatível com os dados.'],
    ['02 · Risco de viés', an.riskOfBias.status === 'preliminary_signals' ? 'Sinais preliminares' : 'Métodos a conferir',
      an.riskOfBias.status === 'preliminary_signals' ? an.riskOfBias.rationale ?? 'Sinais apontados na análise.' : 'Julgamentos detalhados não consultados. Nenhum desenho garante, sozinho, baixo risco de viés.'],
    ['03 · Aplicabilidade', 'Contexto específico', an.population.description ? `${an.population.description} Não equivale automaticamente a outras populações.` : 'População não descrita no material disponível.'],
    ['04 · Limite da síntese', an.inputScope === 'full_text' ? 'Baseada no texto integral' : 'Baseada no resumo',
      an.inputScope === 'full_text' ? 'Materiais suplementares podem trazer detalhes que não entraram aqui.' : 'Texto integral não analisado. Informação ausente aqui pode existir na publicação completa.'],
  ];
  return (
    <section aria-labelledby="como-ler" className="mt-10">
      <h2 id="como-ler" className="m-0 mb-4 font-serif text-3xl font-semibold">Como ler estes resultados</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {cards.map(([k, t, d]) => <div key={k} className="rounded-lg bg-surface p-5"><p className="m-0 font-semibold text-primary">{k}</p><p className="m-0 mt-3 font-serif text-xl font-semibold">{t}</p><p className="m-0 mt-2 text-sm text-muted">{d}</p></div>)}
      </div>
      <p className="m-0 mt-3 text-sm text-muted">Certeza informada pelos autores, por desfecho. Sem nota única de qualidade.</p>
    </section>
  );
}

/** Figma 14.1 · Transparência: financiamento e conflitos, com o aviso de que ausência não é declaração. */
function Transparency({ an }: { an: An }) {
  const absent = 'Ausência de informação não equivale à declaração de ausência.';
  return (
    <Panel title="Financiamento e conflitos de interesse" sub="Declarações disponíveis e o que ainda exige conferência.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Tile kicker="FINANCIAMENTO"><p className="m-0 text-lg font-semibold">{an.funding ?? 'Não informado no material consultado.'}</p>{!an.funding && <p className="m-0 mt-3 text-sm text-muted">{absent}</p>}</Tile>
        <Tile kicker="CONFLITOS DE INTERESSE"><p className="m-0 text-lg font-semibold">{an.conflictsOfInterest ?? 'Não informados no material consultado.'}</p>{!an.conflictsOfInterest && <p className="m-0 mt-3 text-sm text-muted">{absent}</p>}</Tile>
      </div>
      <p className="m-0 mt-4 text-sm text-muted">As declarações ajudam a contextualizar a leitura; não determinam, isoladamente, o risco de viés.</p>
    </Panel>
  );
}

/** Figma 14.1 · Aplicabilidade: quem foi estudado, em qual contexto e o que conferir antes de extrapolar. */
function Applicability({ an }: { an: An }) {
  const ctx = [an.interventionOrExposure, an.comparator && `vs ${an.comparator}`, an.population.followUp && `seguimento: ${an.population.followUp}`].filter(Boolean).join(' · ');
  return (
    <Panel title="A quem estes resultados se referem?" sub="População, contexto e limites para extrapolar a comparação.">
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile kicker="01 · Quem foi estudado"><p className="m-0 text-sm">{an.population.description ?? 'Não descrito no material consultado.'}</p></Tile>
        <Tile kicker="02 · Em qual contexto"><p className="m-0 text-sm">{ctx || 'Não descrito no material consultado.'}</p></Tile>
        <Tile kicker="03 · Antes de extrapolar"><p className="m-0 text-sm">Comparar população, intervenção, cuidado habitual e seguimento com o contexto de interesse.</p></Tile>
      </div>
      <p className="m-0 mt-5 font-semibold">Alcance dos resultados</p>
      <Para v={an.applicability ?? an.clinicalImplications} />
      <p className="m-0 mt-4 text-xs text-muted">Mapa de leitura do INDI · Não constitui recomendação de conduta nem uma classificação automática de aplicabilidade.</p>
    </Panel>
  );
}
