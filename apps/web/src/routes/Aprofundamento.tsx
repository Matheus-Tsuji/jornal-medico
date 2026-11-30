// Modo aprofundamento (Figma FINAL, seção 08): leitura guiada em 7 partes + explicar, quiz e flashcards.
// O conteúdo vem do servidor (IA por artigo, validado contra a fonte); os números do estudo vêm da análise.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck, Check, ChevronDown, Copy, ExternalLink, Info, X } from 'lucide-react';
import { designLabels, explainInput, type ArticleDetail, type DeepBlocks, type DeepDive, type DeepDiveDto, type ExplainFeedback, type KeyResult } from '@jm/contracts';
import { api, ApiError, fmtDate, fmtVal, useMe } from '../lib/api';
import { gsap } from 'gsap';
import { abntReference } from '../lib/abnt';
import { ErrorState, Loading, PicoTable, StatusChips } from '../components/ui';
import { Card, CausalityModels, CohortExample, ConfoundingDiagram, ExternalValidityDots, MethodFlow, PrecisionTargets, RandomizationDiagram, ScopeDiagram } from '../components/DeepDiagrams';

const STEPS = [
  { key: 'resumo', label: 'Resumo', kicker: 'Resumo' },
  { key: 'introducao', label: 'Introdução', kicker: 'Introdução' },
  { key: 'metodologia', label: 'Metodologia', kicker: 'Metodologia' },
  { key: 'resultados', label: 'Resultados', kicker: 'Resultados' },
  { key: 'discussao', label: 'Discussão', kicker: 'Discussão' },
  { key: 'conclusao', label: 'Conclusão', kicker: 'Conclusão' },
  { key: 'referencias', label: 'Referências', kicker: 'Referências' },
  { key: 'explique', label: 'Explique com suas palavras', kicker: 'Explique com suas palavras' },
  { key: 'quiz', label: 'Quiz de compreensão científica', kicker: 'Quiz de compreensão científica' },
  { key: 'flashcards', label: 'Flashcards contextualizados', kicker: 'Flashcards contextualizados' },
] as const;
type StepKey = (typeof STEPS)[number]['key'];
type Section = DeepDive['sections']['resumo'];

const Paras = ({ items }: { items: string[] }) => <div className="grid gap-4">{items.map((p) => <p key={p} className="m-0 max-w-[72ch] text-[1.05rem] leading-relaxed">{p}</p>)}</div>;
const Sub = ({ children }: { children: ReactNode }) => <h3 className="mt-8 mb-3 font-serif text-xl font-semibold">{children}</h3>;

function Highlight({ h }: { h: NonNullable<Section['highlight']> }) {
  return (
    <div className="mt-6 grid gap-4 rounded-lg bg-primary-soft p-5 md:grid-cols-2 md:divide-x md:divide-line">
      <div className="border-l-4 border-primary pl-4">
        <p className="m-0 font-sans text-4xl font-bold text-primary tnum">{h.value}</p>
        <p className="m-0 font-semibold">{h.label}</p>
        {h.detail && <p className="m-0 text-sm text-muted tnum">{h.detail}</p>}
      </div>
      {h.caution && (
        <div className="md:pl-6">
          <p className="m-0 flex items-center gap-2 font-semibold text-primary"><Info size={16} aria-hidden /> Atenção à interpretação</p>
          <p className="mt-1 mb-0 text-muted">{h.caution}</p>
        </div>
      )}
    </div>
  );
}

function SectionBody({ s, concepts = true, after }: { s: Section; concepts?: boolean; after?: ReactNode }) {
  return (
    <>
      <Paras items={s.paragraphs} />
      {s.highlight && <Highlight h={s.highlight} />}
      {after}
      {concepts && s.concepts.length > 0 && (
        <>
          <Sub>Conceitos fundamentais</Sub>
          <div className="grid gap-3 sm:grid-cols-2">{s.concepts.map((c) => <div key={c.term} className="rounded-md bg-surface p-4"><p className="m-0 font-semibold">{c.term}</p><p className="mt-1 mb-0 text-sm text-muted">{c.definition}</p></div>)}</div>
        </>
      )}
      {s.guidingQuestion && (
        <div className="mt-6 rounded-lg bg-primary-soft p-5">
          <p className="m-0 font-semibold text-primary">Pergunta que orienta a leitura</p>
          <p className="mt-1 mb-0">{s.guidingQuestion}</p>
        </div>
      )}
      {s.faq.length > 0 && (
        <>
          <Sub>Metodologia descomplicada</Sub>
          <div className="border-t border-line">
            {s.faq.map((f, i) => (
              <details key={f.question} className="group border-b border-line">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-2 text-sm font-semibold">
                  <span className="text-primary tnum">{String(i + 1).padStart(2, '0')}</span> {f.question}
                  <ChevronDown size={16} aria-hidden className="ml-auto text-muted transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-0 mb-3 pl-8 text-sm text-muted">{f.answer}</p>
              </details>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** Ponto e IC numa escala log (razões) ou linear, com a linha de nulidade. Dados reais da análise. */
function EffectScale({ k, kind }: { k: KeyResult; kind?: string | null }) {
  if (k.estimate === null || !k.ci) return null;
  const ratio = k.ci.lower > 0 && (kind === 'ratio' || (!kind && /\b(RR|OR|HR|risco relativo|raz[aã]o|odds|hazard)/i.test(k.measure ?? '')));
  const nul = ratio ? 1 : 0;
  const f = (v: number) => (ratio ? Math.log(v) : v);
  const vals = [k.ci.lower, k.ci.upper, k.estimate, nul].map(f);
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.25 || 1;
  const x = (v: number) => 20 + ((f(v) - (lo - pad)) / (hi - lo + 2 * pad)) * 560;
  return (
    <figure className="m-0 mt-4" role="group" aria-label={`${k.measure ?? 'Estimativa'} ${fmtVal(k.estimate, k.estimateRaw)}, IC ${k.ci.level}% de ${fmtVal(k.ci.lower)} a ${fmtVal(k.ci.upper)}; linha do valor nulo em ${nul}`}>
      <svg viewBox="0 0 600 110" className="block w-full max-w-xl">
        <line x1={20} x2={580} y1={80} y2={80} className="stroke-line" strokeWidth={1} />
        <line x1={x(nul)} x2={x(nul)} y1={20} y2={80} className="stroke-muted" strokeWidth={1} />
        <text x={x(nul)} y={14} textAnchor="middle" className="fill-muted text-[11px]">Valor nulo ({nul})</text>
        <line x1={x(k.ci.lower)} x2={x(k.ci.upper)} y1={52} y2={52} className="stroke-primary" strokeWidth={4} strokeLinecap="round" />
        <circle cx={x(k.estimate)} cy={52} r={7} className="fill-primary" />
        <text x={x(k.estimate)} y={38} textAnchor="middle" className="fill-ink text-[13px] font-semibold">{fmtVal(k.estimate, k.estimateRaw)}</text>
        <text x={x(k.ci.lower)} y={100} textAnchor="middle" className="fill-muted text-[11px]">{fmtVal(k.ci.lower)}</text>
        <text x={x(k.ci.upper)} y={100} textAnchor="middle" className="fill-muted text-[11px]">{fmtVal(k.ci.upper)}</text>
      </svg>
    </figure>
  );
}

// ---------- Seções no modelo do Figma (13.2, 13.3, 13.5, 13.6): desenho fixo, dados da IA sobre este estudo ----------

/** Itens com título e texto separados por fio (Figma: "Validade e aplicabilidade", "Fundamentos para interpretação"…). */
function TitledList({ items }: { items: { title: string; text: string }[] }) {
  return (
    <div className="mt-2 border-t border-line">
      {items.map((x) => (
        <div key={x.title} className="border-b border-line py-4">
          <p className="m-0 font-semibold">{x.title}</p>
          <p className="mt-1 mb-0 max-w-[72ch] text-muted">{x.text}</p>
        </div>
      ))}
    </div>
  );
}

/** Sanfona numerada (Figma: "Fundamentação epidemiológica"). */
function Accordion({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="border-t border-line">
      {items.map((f, i) => (
        <details key={f.q} className="group border-b border-line">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-2 text-sm font-semibold">
            <span className="text-primary tnum">{String(i + 1).padStart(2, '0')}</span> {f.q}
            <ChevronDown size={16} aria-hidden className="ml-auto text-muted transition-transform group-open:rotate-180" />
          </summary>
          <p className="mt-0 mb-3 pl-8 text-sm text-muted">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

function Introducao({ s, b, a }: { s: Section; b: DeepBlocks; a: ArticleDetail }) {
  return (
    <>
      <Paras items={s.paragraphs} />
      {s.concepts.length > 0 && (
        <>
          <Sub>Conceitos fundamentais</Sub>
          <div className="grid gap-3 sm:grid-cols-2">{s.concepts.map((c) => <div key={c.term} className="rounded-md bg-surface p-4"><p className="m-0 font-semibold">{c.term}</p><p className="mt-1 mb-0 text-sm text-muted">{c.definition}</p></div>)}</div>
        </>
      )}
      {s.guidingQuestion && (
        <div className="mt-8 rounded-lg bg-primary-soft p-5">
          <p className="m-0 font-semibold text-primary">Pergunta que orienta a leitura</p>
          <p className="mt-1 mb-0">{s.guidingQuestion}</p>
        </div>
      )}
      {b.readingGoal && <p className="mt-8 mb-0 max-w-[72ch] text-[1.05rem] leading-relaxed">{b.readingGoal}</p>}
      {a.keyResult && <div className="mt-8"><PicoTable k={a.keyResult} design={a.studyDesign} /></div>}
    </>
  );
}

function Metodologia({ s, b, a }: { s: Section; b: DeepBlocks; a: ArticleDetail }) {
  return (
    <>
      <Paras items={s.paragraphs} />
      <MethodFlow flow={b.methodFlow} design={a.studyDesign} />
      {b.methodSummary && <p className="mt-4 mb-0 rounded-md bg-line/60 px-4 py-3 text-sm">{b.methodSummary}</p>}
      <CohortExample design={a.studyDesign} />
      {s.faq.length > 0 && (
        <>
          <Sub>Metodologia descomplicada</Sub>
          <Accordion items={s.faq.map((f) => ({ q: f.question, a: f.answer }))} />
        </>
      )}
      {b.methodFoundations.length > 0 && (
        <>
          <p className="mt-6 mb-2 font-semibold">Fundamentação epidemiológica</p>
          <Accordion items={b.methodFoundations.map((f) => ({ q: f.topic, a: f.explanation }))} />
        </>
      )}
    </>
  );
}

function Discussao({ s, b, a }: { s: Section; b: DeepBlocks; a: ArticleDetail }) {
  return (
    <>
      <Paras items={s.paragraphs} />
      {s.concepts.length > 0 && (
        <Card kicker="Epidemiologia aplicada" title="Conceitos que ajudam a ler a publicação" sub="As explicações são contextualizadas à publicação, não capítulos isolados.">
          <table className="w-full border-collapse text-left text-sm">
            <thead><tr className="border-b border-line text-xs text-muted"><th scope="col" className="py-2 pr-4 font-semibold">Conceito</th><th scope="col" className="py-2 font-semibold">Conteúdo complementar</th></tr></thead>
            <tbody>{s.concepts.map((c) => <tr key={c.term} className="border-b border-line align-top"><td className="py-2 pr-4 font-semibold">{c.term}</td><td className="py-2 text-muted">{c.definition}</td></tr>)}</tbody>
          </table>
        </Card>
      )}
      {!b.confounding && (a.studyDesign === 'rct' || a.studyDesign === 'cluster_rct') ? <RandomizationDiagram /> : <ConfoundingDiagram c={b.confounding} design={a.studyDesign} />}
      <Sub>Entendendo os vieses</Sub>
      {b.biases.length > 0 && <div className="grid gap-4">{b.biases.map((x) => <div key={x.title}><p className="m-0 font-semibold text-primary">{x.title}</p><p className="mt-1 mb-0 max-w-[72ch]">{x.text}</p></div>)}</div>}
      <ExternalValidityDots />
      {b.discussionNotes.length > 0 && <div className="mt-8"><TitledList items={b.discussionNotes} /></div>}
    </>
  );
}

function Conclusao({ s, b, a }: { s: Section; b: DeepBlocks; a: ArticleDetail }) {
  return (
    <>
      {b.authorsConclusion && (
        <>
          <Sub>Conclusão dos autores</Sub>
          <p className="kicker m-0 text-muted">Texto original</p>
          <blockquote lang="en" className="m-0 mt-2 max-w-[72ch] font-serif text-lg italic">{b.authorsConclusion.original}</blockquote>
          <p className="kicker m-0 mt-5 text-muted">Tradução</p>
          <p className="m-0 mt-2 max-w-[72ch] font-serif text-lg">{b.authorsConclusion.translation}</p>
          <p className="mt-3 mb-0 text-xs text-muted">Trecho copiado do abstract; tradução gerada por IA.</p>
        </>
      )}
      <div className={b.authorsConclusion ? 'mt-8 border-t border-line pt-2' : ''}><Paras items={s.paragraphs} /></div>
      {b.conclusionAnatomy && (
        <div className="mt-8 border-t border-line">
          <Sub>Anatomia da conclusão científica</Sub>
          <p className="m-0 border-l-4 border-primary py-2 pl-5 font-serif text-xl">{b.conclusionAnatomy.sentence}</p>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">{b.conclusionAnatomy.traits.map((x) => <div key={x.title}><p className="m-0 font-semibold">{x.title}</p><p className="mt-1 mb-0 text-sm text-muted">{x.text}</p></div>)}</div>
        </div>
      )}
      <div className="mt-8 border-t border-line">
        <Sub>Alcance da conclusão</Sub>
        <p className="m-0 text-muted">Compreender a população investigada ajuda a interpretar até onde a conclusão vale.</p>
        <ScopeDiagram scope={b.scope} population={a.keyResult?.population} />
        {b.scope?.externalValidity && <><p className="mt-6 mb-1 font-semibold">Validade externa</p><p className="m-0 max-w-[72ch]">{b.scope.externalValidity}</p></>}
      </div>
      <div className="mt-8 border-t border-line">
        <Sub>Anatomia da causalidade</Sub>
        <p className="m-0 text-muted">Uma associação estatística pode resultar de diferentes relações entre as variáveis.</p>
        <CausalityModels />
        {b.causality && <><p className="mt-6 mb-1 font-semibold">Fundamentos da causalidade</p><p className="m-0 max-w-[72ch]">{b.causality}</p></>}
      </div>
      {(b.interpretationKeys.length > 0 || b.precisionNote) && (
        <div className="mt-8 border-t border-line">
          <Sub>Fundamentos para interpretação</Sub>
          {b.interpretationKeys.length > 0 && <TitledList items={b.interpretationKeys} />}
          <p className="mt-6 mb-0 font-semibold">Precisão e validade</p>
          <PrecisionTargets />
          {b.precisionNote && <p className="mt-4 mb-0 max-w-[72ch] text-sm text-muted">{b.precisionNote}</p>}
        </div>
      )}
    </>
  );
}

function Resultados({ s, d, a }: { s: Section; d: DeepDive; a: ArticleDetail }) {
  const m = d.measure;
  const k = a.keyResult;
  return (
    <>
      <SectionBody s={s} />
      {m && (
        <>
          <Sub><span className="text-primary">O que é essa medida?</span></Sub>
          <p className="m-0"><strong>{m.name}.</strong> {m.whatIs}</p>
          <Sub><span className="text-primary">Como é obtida?</span></Sub>
          <p className="m-0 rounded-md bg-surface p-4 text-center font-serif text-lg">{m.howObtained}</p>
          <Sub><span className="text-primary">Como deve ser interpretada?</span></Sub>
          {k && <EffectScale k={k} kind={a.analysis?.results.find((r) => r.outcome === k.outcome)?.measureKind} />}
          <table className="mt-4 w-full border-collapse text-left text-sm">
            <thead><tr className="border-b border-line"><th scope="col" className="py-2 pr-4">Valor</th><th scope="col" className="py-2">Significado</th></tr></thead>
            <tbody>{m.interpretation.map((i) => <tr key={i.condition} className="border-b border-line"><td className="py-2 pr-4">{i.condition}</td><td className="py-2">{i.meaning}</td></tr>)}</tbody>
          </table>
          <Sub><span className="text-primary">O que essa medida não permite concluir?</span></Sub>
          <p className="m-0">{m.cannotConclude}</p>
          <Sub><span className="text-primary">Quais informações complementares devem ser consideradas?</span></Sub>
          <p className="m-0">{m.complementary}</p>
        </>
      )}
      {k && (
        <div className="mt-8 rounded-lg border border-line bg-surface p-5">
          <p className="kicker m-0 text-primary">Resultado da publicação</p>
          <p className="mt-2 mb-0 font-serif text-xl font-semibold tnum">{k.measure} {fmtVal(k.estimate, k.estimateRaw)}{k.ci ? ` · IC ${k.ci.level}%: ${fmtVal(k.ci.lower)} a ${fmtVal(k.ci.upper)}` : ''}{k.pRaw ? ` · ${k.pRaw}` : ''}</p>
          <p className="mt-1 mb-0 text-sm text-muted">{k.outcome}</p>
          {d.blocks.resultNote && <p className="mt-2 mb-0 text-sm text-muted">{d.blocks.resultNote}</p>}
        </div>
      )}
    </>
  );
}

/** Alça do painel (grabber): no desktop, arrastar para os lados muda a largura e soltar longe à direita fecha;
 *  no celular, arrastar para baixo fecha. Setas do teclado também ajustam a largura. */
function Grabber({ panel, onClose }: { panel: React.RefObject<HTMLDialogElement | null>; onClose: () => void }) {
  const mobile = () => window.matchMedia('(max-width: 767px)').matches;
  const clampW = (w: number) => Math.min(Math.max(w, 320), window.innerWidth * 0.9);
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = panel.current;
    if (!el) return;
    const grip = e.currentTarget;
    grip.setPointerCapture(e.pointerId);
    grip.classList.add('is-dragging');
    el.classList.add('is-dragging');
    const start = { x: e.clientX, y: e.clientY, w: el.getBoundingClientRect().width };
    const move = (ev: PointerEvent) => {
      if (mobile()) { gsap.set(el, { y: Math.max(0, ev.clientY - start.y) }); return; }
      const dx = ev.clientX - start.x;
      const w = start.w - dx;
      if (w < 320) gsap.set(el, { width: 320, x: 320 - w }); // passou do mínimo: começa a sair
      else gsap.set(el, { width: clampW(w), x: 0 });
    };
    const up = (ev: PointerEvent) => {
      grip.removeEventListener('pointermove', move);
      grip.classList.remove('is-dragging');
      el.classList.remove('is-dragging');
      const closing = mobile() ? ev.clientY - start.y > 120 : start.w - (ev.clientX - start.x) < 320 - 120;
      if (closing) { gsap.set(el, { clearProps: 'transform' }); onClose(); gsap.delayedCall(0.5, () => gsap.set(el, { clearProps: 'width' })); }
      else if (mobile()) gsap.to(el, { y: 0, duration: 0.35, ease: 'power3.out', clearProps: 'transform' });
      else gsap.set(el, { x: 0, clearProps: 'transform' });
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up, { once: true });
    grip.addEventListener('pointercancel', up, { once: true });
  };
  const key = (e: React.KeyboardEvent) => {
    const el = panel.current;
    if (!el || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    gsap.set(el, { width: clampW(el.getBoundingClientRect().width + (e.key === 'ArrowLeft' ? 40 : -40)) });
  };
  return <div className="ref-grabber" role="separator" aria-orientation="vertical" aria-label="Alça do painel: arraste para ajustar a largura ou para fora para fechar" tabIndex={0} onPointerDown={down} onKeyDown={key} />;
}

/** Referências: o abstract não traz a bibliografia do artigo; mostramos a deste artigo, com o painel lateral do Figma. */
function Referencias({ a }: { a: ArticleDetail }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  const qc = useQueryClient();
  const me = useMe();
  const nav = useNavigate();
  const save = useMutation({
    mutationFn: () => (a.bookmarked ? api(`/bookmarks/${a.id}`, { method: 'DELETE' }) : api('/bookmarks', { method: 'POST', body: { articleId: a.id } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['article', a.slug] }),
  });
  useEffect(() => { if (open) ref.current?.showModal(); else ref.current?.close(); }, [open]);
  const cite = abntReference(a);
  return (
    <>
      <p className="m-0 max-w-[72ch] rounded-md border-l-4 border-warning bg-warning-soft px-4 py-3 text-sm text-warning">
        A lista de referências citadas pelos autores não faz parte do material que podemos usar (o abstract). Por isso não mostramos panorama bibliográfico nem referências inventadas. Consulte a bibliografia completa na publicação original.
      </p>
      <Sub>Referência desta publicação</Sub>
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-start gap-4 rounded-md border border-line bg-surface p-4 text-left hover:border-ink">
        <span className="text-sm font-semibold text-primary tnum">01</span>
        <span className="grid gap-1">
          <span className="font-semibold">{a.originalTitle}</span>
          <span className="text-xs text-muted">{[a.journal ?? a.sourceName, a.pubDate?.slice(0, 4), a.doi && `DOI ${a.doi}`].filter(Boolean).join(' · ')}</span>
        </span>
      </button>
      <dialog ref={ref} aria-labelledby="ref-titulo" className="ref-panel" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === ref.current) setOpen(false); }}>
        <Grabber panel={ref} onClose={() => setOpen(false)} />
        <div className="flex items-start justify-between gap-3">
          <p className="kicker m-0 text-muted">Referência 01 · {designLabels[a.studyDesign]}</p>
          <button type="button" aria-label="Fechar" className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-paper hover:text-ink" onClick={() => setOpen(false)}><X size={18} aria-hidden /></button>
        </div>
        <h2 id="ref-titulo" className="mt-2 mb-1 font-serif text-xl font-semibold">{a.originalTitle}</h2>
        <p className="m-0 text-xs text-muted">{[a.authors.slice(0, 3).join(', ') + (a.authors.length > 3 ? ' et al.' : ''), a.pubDate && fmtDate(a.pubDate)].filter(Boolean).join(' · ')}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-xs text-muted">Periódico</dt><dd className="m-0 font-semibold">{a.journal ?? '—'}</dd></div>
          <div><dt className="text-xs text-muted">Qualis CAPES</dt><dd className="m-0 font-semibold">{a.journalQualis ? `${a.journalQualis.stratum} (${a.journalQualis.cycle})` : 'não classificado'}</dd></div>
          <div><dt className="text-xs text-muted">DOI</dt><dd className="m-0 font-semibold break-all">{a.doi ?? '—'}</dd></div>
          <div><dt className="text-xs text-muted">PMID</dt><dd className="m-0 font-semibold">{a.pmid ?? '—'}</dd></div>
        </dl>
        <p className="mt-4 mb-0 rounded bg-paper p-3 text-xs">{cite}</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {a.canonicalUrl ? <a href={a.canonicalUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary !min-h-10 text-sm no-underline"><ExternalLink size={15} aria-hidden /> Publicação original</a> : <span className="btn btn-ghost !min-h-10 text-sm" aria-disabled>Sem link original</span>}
          <button type="button" className="btn btn-ghost !min-h-10 text-sm" onClick={async () => { try { await navigator.clipboard.writeText(cite); setCopied(true); } catch { /* sem permissão */ } }}><Copy size={15} aria-hidden /> {copied ? 'Copiada' : 'Copiar referência'}</button>
          <button type="button" className="btn btn-ghost col-span-2 !min-h-10 text-sm" disabled={save.isPending} onClick={() => (me.data ? save.mutate() : nav('/entrar'))}>{a.bookmarked ? <BookmarkCheck size={15} aria-hidden /> : <Bookmark size={15} aria-hidden />} {a.bookmarked ? 'Salvo' : 'Salvar'}</button>
        </div>
      </dialog>
    </>
  );
}

const FeedbackList = ({ title, items, tone }: { title: string; items: string[]; tone: string }) => (items.length ? <div><p className={`m-0 font-semibold ${tone}`}>{title}</p><ul className="mt-1 mb-0 pl-5 text-sm">{items.map((i) => <li key={i}>{i}</li>)}</ul></div> : null);

function Explique({ slug, isDemo }: { slug: string; isDemo: boolean }) {
  const [text, setText] = useState('');
  const send = useMutation({
    mutationFn: () => {
      const p = explainInput.safeParse({ text });
      if (!p.success) throw new ApiError(400, 'validation_error', p.error.issues[0]?.message ?? 'Confira o texto.');
      return api<ExplainFeedback>(`/articles/${slug}/aprofundamento/explicacao`, { method: 'POST', body: p.data });
    },
  });
  return (
    <>
      <div className="rounded-lg border border-line bg-surface p-5">
        <p className="m-0 font-semibold">Use estas três perguntas</p>
        <p className="mt-1 mb-0">O que foi estudado? O que o resultado mostra? Qual é a principal limitação?</p>
      </div>
      <form className="mt-6 grid gap-2" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
        <label htmlFor="explicacao" className="font-semibold">Sua explicação</label>
        <textarea id="explicacao" rows={7} className="input !min-h-40 py-3" placeholder="Descreva o achado principal e os limites da sua interpretação…" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
        <p className="m-0 text-xs text-muted">Seu texto é avaliado por IA e não fica guardado.{isDemo ? ' No estudo de demonstração o retorno automático não está disponível.' : ''}</p>
        {send.isError && <p role="alert" className="m-0 text-sm text-danger">{send.error instanceof ApiError ? send.error.message : 'Não foi possível enviar.'}</p>}
        <button className="btn btn-primary justify-self-end" disabled={send.isPending || !text.trim()}>{send.isPending ? 'Avaliando…' : 'Enviar explicação'}</button>
      </form>
      {send.data && (
        <section aria-label="Retorno" className="mt-6 grid gap-4 rounded-lg bg-primary-soft p-5">
          <FeedbackList title="O que você entendeu bem" items={send.data.understood} tone="text-primary" />
          <FeedbackList title="O que faltou" items={send.data.missing} tone="text-ink" />
          <FeedbackList title="Interpretações a rever" items={send.data.misconceptions} tone="text-danger" />
          <p className="m-0 text-sm"><strong>Sugestão:</strong> {send.data.suggestion}</p>
        </section>
      )}
    </>
  );
}

function Quiz({ quiz, onDone }: { quiz: DeepDive['quiz']; onDone: () => void }) {
  const [i, setI] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const q = quiz[i]!;
  const last = i === quiz.length - 1;
  return (
    <>
      <p className="m-0 text-sm text-muted">Pergunta {i + 1} de {quiz.length}</p>
      <h3 className="mt-2 mb-4 font-serif text-xl font-semibold">{q.question}</h3>
      <div role="radiogroup" aria-label="Opções" className="grid gap-3">
        {q.options.map((o, j) => {
          // Depois de conferir: verde = resposta certa, vermelho = a escolha errada (com ícone, não só cor).
          const right = checked && j === q.correctIndex;
          const wrong = checked && j === pick && j !== q.correctIndex;
          const state = right ? 'border-2 border-success bg-success-soft' : wrong ? 'border-2 border-danger bg-danger-soft' : !checked && pick === j ? 'border-2 border-primary bg-primary-soft' : checked ? 'border-line bg-surface opacity-60' : 'border-line bg-surface hover:border-primary';
          return (
            <button key={o} type="button" role="radio" aria-checked={pick === j} disabled={checked} onClick={() => setPick(j)} className={`flex items-start gap-4 rounded-md border p-4 text-left transition-colors ${state}`}>
              <span className={`font-semibold ${right ? 'text-success' : wrong ? 'text-danger' : 'text-primary'}`}>{'ABCD'[j]}</span><span className="flex-1">{o}</span>
              {right && <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-success"><Check size={16} aria-hidden />Correta</span>}
              {wrong && <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-danger"><X size={16} aria-hidden />Sua resposta</span>}
            </button>
          );
        })}
      </div>
      {checked && <p role="status" className={`mt-4 mb-0 max-w-[72ch] rounded-md border-l-4 px-4 py-3 ${pick === q.correctIndex ? 'border-success bg-success-soft' : 'border-danger bg-danger-soft'}`}><strong className={pick === q.correctIndex ? 'text-success' : 'text-danger'}>{pick === q.correctIndex ? 'Você acertou. ' : `Resposta correta: ${'ABCD'[q.correctIndex]}. `}</strong>{q.explanation}</p>}
      <div className="mt-6 flex items-center justify-between gap-3">
        <span className="text-sm text-muted">{checked && last ? `Você acertou ${score} de ${quiz.length}.` : ''}</span>
        {!checked
          ? <button type="button" className="btn btn-primary" disabled={pick === null} onClick={() => { setChecked(true); if (pick === q.correctIndex) setScore((n) => n + 1); }}>Conferir resposta</button>
          : last
            ? <button type="button" className="btn btn-primary" onClick={onDone}>Ir aos flashcards</button>
            : <button type="button" className="btn btn-primary" onClick={() => { setI(i + 1); setPick(null); setChecked(false); }}>Próxima pergunta</button>}
      </div>
    </>
  );
}

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Flashcards: o cartão vira em 3D (GSAP, curva power3) e o próximo entra deslizando. */
function Flashcards({ cards }: { cards: DeepDive['flashcards'] }) {
  const [queue, setQueue] = useState(cards.map((_, i) => i));
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const inner = useRef<HTMLDivElement>(null);
  if (!queue.length) return <div className="rounded-lg bg-primary-soft p-6"><p className="m-0 font-semibold">Revisão concluída.</p><p className="mt-1 mb-0 text-sm">Você revisou {done} cartões deste estudo.</p><button type="button" className="btn btn-ghost mt-4" onClick={() => { setQueue(cards.map((_, i) => i)); setDone(0); }}>Revisar de novo</button></div>;
  const c = cards[queue[0]!]!;
  const k = reduceMotion() ? 0 : 1;
  const flip = () => {
    const to = !flipped;
    setFlipped(to);
    gsap.to(inner.current, { rotationY: to ? 180 : 0, duration: 0.7 * k, ease: 'power3.inOut' });
  };
  const next = (later: boolean) => {
    const el = inner.current;
    if (!el || busy) return;
    setBusy(true);
    gsap.to(el, {
      x: later ? 80 : -80, opacity: 0, duration: 0.22 * k, ease: 'power2.in',
      onComplete: () => {
        gsap.set(el, { rotationY: 0, x: later ? -80 : 80 });
        setFlipped(false);
        setQueue(([h, ...rest]) => (later ? [...rest, h!] : rest));
        if (!later) setDone((n) => n + 1);
        gsap.to(el, { x: 0, opacity: 1, duration: 0.4 * k, ease: 'power3.out', onComplete: () => setBusy(false) });
      },
    });
  };
  const face = 'col-start-1 row-start-1 grid min-h-64 place-items-center rounded-lg p-8 text-center [backface-visibility:hidden]';
  return (
    <>
      <div className="[perspective:1200px]">
        <div ref={inner} className="grid [transform-style:preserve-3d]">
          <div className={`${face} bg-primary text-on-primary`} aria-hidden={flipped}>
            <p className="kicker m-0 w-full border-b border-current/30 pb-3 text-left opacity-90">Cartão {done + 1} de {cards.length} · {c.topic}</p>
            <p className="my-6 max-w-[40ch] font-serif text-2xl leading-snug font-semibold">{c.front}</p>
            <button type="button" tabIndex={flipped ? -1 : 0} className="btn bg-surface text-ink" onClick={flip}>Virar cartão</button>
          </div>
          <div className={`${face} border-2 border-primary bg-surface text-ink [transform:rotateY(180deg)]`} aria-hidden={!flipped}>
            <p className="kicker m-0 w-full border-b border-line pb-3 text-left text-primary">Resposta · {c.topic}</p>
            <p className="my-6 max-w-[40ch] font-serif text-2xl leading-snug font-semibold">{c.back}</p>
            <button type="button" tabIndex={flipped ? 0 : -1} className="btn btn-ghost" onClick={flip}>Ver pergunta</button>
          </div>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">{flipped ? `Resposta: ${c.back}` : `Pergunta: ${c.front}`}</p>
      <div className="mt-4 flex justify-between gap-3">
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => next(true)}>Revisar depois</button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => next(false)}>{queue.length === 1 ? 'Concluir revisão' : 'Próximo cartão'}</button>
      </div>
    </>
  );
}

function StepNav({ step, go }: { step: StepKey; go: (k: StepKey) => void }) {
  const group = (title: string, from: number, to: number) => (
    <div>
      <p className="m-0 mb-2 text-sm text-muted">{title}</p>
      <ol className="m-0 grid list-none gap-1 p-0">
        {STEPS.slice(from, to).map((s, i) => (
          <li key={s.key}>
            <button type="button" aria-current={step === s.key ? 'step' : undefined} onClick={() => go(s.key)}
              className={`flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm font-semibold transition-colors ${step === s.key ? 'bg-primary-soft text-primary' : 'hover:bg-surface'}`}>
              <span className="grid size-6 shrink-0 place-items-center rounded bg-surface text-xs tnum">{from + i + 1}</span>{s.label}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
  return (
    <nav aria-label="Leitura guiada" className="grid content-start gap-4 lg:sticky lg:top-[calc(var(--deep-top,0px)+var(--deep-head,0px)+1.5rem)] lg:max-h-[calc(100dvh-var(--deep-top,0px)-var(--deep-head,0px)-2rem)] lg:self-start lg:overflow-y-auto">
      <p className="kicker m-0 text-muted">Leitura guiada</p>
      {group('Compreensão da publicação', 0, 7)}
      <div className="border-t border-line pt-4">{group('Interação e consolidação', 7, 10)}</div>
    </nav>
  );
}

/** Celular (Figma 13 · menu de seções): cartão "Leitura guiada" com a seção atual; ao tocar, abre a lista das 10 partes. */
function SectionMenu({ step, go }: { step: StepKey; go: (k: StepKey) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const cur = STEPS.find((x) => x.key === step)!;
  return (
    <div className="mt-4 lg:hidden">
      <button type="button" aria-haspopup="dialog" onClick={() => ref.current?.showModal()} className="flex w-full items-center justify-between rounded-lg bg-primary-soft px-4 py-3 text-left">
        <span><span className="kicker block text-[0.65rem] text-muted">Leitura guiada</span><span className="font-semibold text-primary">{cur.label}</span></span>
        <ChevronDown size={16} aria-hidden className="text-primary" />
      </button>
      <dialog ref={ref} aria-labelledby="secoes-titulo" className="m-auto w-[min(26rem,calc(100%-1.5rem))] max-w-none rounded-xl border border-line bg-paper p-5 text-ink backdrop:bg-black/50" onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
        <div className="flex items-start justify-between gap-3">
          <div><h2 id="secoes-titulo" className="m-0 font-serif text-2xl font-semibold">Seções da leitura</h2><p className="mt-1 mb-0 text-sm text-muted">Escolha uma parte para continuar.</p></div>
          <button type="button" aria-label="Fechar" className="grid size-9 place-items-center text-muted" onClick={() => ref.current?.close()}><X size={18} aria-hidden /></button>
        </div>
        <ol className="m-0 mt-4 grid list-none gap-2 p-0">
          {STEPS.map((x, i) => (
            <li key={x.key}>
              <button type="button" aria-current={step === x.key ? 'step' : undefined} onClick={() => { go(x.key); ref.current?.close(); }} className={`flex w-full items-center gap-3 rounded-md border px-3 py-2.5 text-left text-sm font-semibold ${step === x.key ? 'border-primary bg-primary-soft text-primary' : 'border-line bg-surface'}`}>
                <span className="tnum">{String(i + 1).padStart(2, '0')}</span>{x.label}
              </button>
            </li>
          ))}
        </ol>
      </dialog>
    </div>
  );
}

export default function Aprofundamento() {
  const { slug = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const me = useMe();
  const step = (STEPS.find((s) => s.key === sp.get('secao'))?.key ?? 'resumo') as StepKey;
  const go = (k: StepKey) => { setSp({ secao: k }, { replace: true }); window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' }); };
  const article = useQuery({ queryKey: ['article', slug, me.data?.id ?? 'anon'], queryFn: () => api<ArticleDetail>(`/articles/${slug}`) });
  const deep = useQuery({ queryKey: ['deep', slug, me.data?.id ?? 'anon'], enabled: !!article.data && !article.data.locked, queryFn: () => api<DeepDiveDto>(`/articles/${slug}/aprofundamento`) });
  const pageRef = useRef<HTMLElement>(null);
  const headRef = useRef<HTMLElement>(null);
  // Mede a barra de seções do site e o cabeçalho do estudo para empilhar os elementos fixos sem sobreposição.
  useEffect(() => {
    const page = pageRef.current, head = headRef.current;
    if (!page || !head) return;
    const nav = document.querySelector<HTMLElement>('[data-sticky-nav]');
    const sync = () => {
      page.style.setProperty('--deep-top', `${nav && getComputedStyle(nav).position === 'sticky' ? nav.offsetHeight : 0}px`);
      page.style.setProperty('--deep-head', `${head.offsetHeight}px`);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(head);
    if (nav) ro.observe(nav);
    return () => ro.disconnect();
  });
  const qc = useQueryClient();
  const gen = useMutation({
    mutationFn: () => api<{ status: string }>(`/articles/${slug}/aprofundamento`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['deep', slug] }),
  });
  const canGen = deep.data?.status === 'missing' && deep.data.canGenerate && !!me.data;
  useEffect(() => { if (canGen && gen.isIdle) gen.mutate(); }, [canGen, gen]);

  if (article.isLoading) return <div className="mx-auto max-w-6xl px-4"><Loading lines={8} /></div>;
  if (article.error) return <ErrorState error={article.error} retry={() => article.refetch()} />;
  const a = article.data!;
  const cur = STEPS.find((s) => s.key === step)!;
  const d = deep.data?.status === 'ready' ? deep.data.content : null;

  let body: ReactNode;
  if (a.locked) body = <p className="m-0">O modo aprofundamento faz parte da análise completa. <Link to="/assinatura" className="link">Ver planos</Link>.</p>;
  else if (deep.isLoading || gen.isPending || (deep.data?.status === 'missing' && canGen && !gen.isError)) body = <div><p role="status" className="m-0 font-semibold">Preparando a leitura guiada deste estudo…</p><p className="mt-1 text-sm text-muted">Na primeira vez pode levar até um minuto.</p><Loading lines={5} /></div>;
  else if (deep.error) body = <ErrorState error={deep.error} retry={() => deep.refetch()} />;
  else if (gen.isError) body = <div role="alert"><p className="m-0 font-semibold">Não foi possível preparar agora.</p><p className="mt-1 text-sm text-muted">{gen.error instanceof ApiError ? gen.error.message : ''}</p><button type="button" className="btn btn-ghost mt-3" onClick={() => gen.mutate()}>Tentar de novo</button></div>;
  else if (deep.data?.status === 'blocked') body = <p className="m-0">{deep.data.reason}</p>;
  else if (deep.data?.status === 'missing') body = deep.data.canGenerate && !me.data
    ? <p className="m-0"><Link to="/entrar" className="link">Entre ou continue como visitante</Link> para abrir o modo aprofundamento deste estudo.</p>
    : <p className="m-0">{deep.data.reason ?? 'Ainda não disponível para este estudo.'}</p>;
  else if (d) {
    const sec = step in d.sections ? d.sections[step as keyof DeepDive['sections']] : null;
    const b = d.blocks;
    body = step === 'resultados' && sec ? <Resultados s={sec} d={d} a={a} />
      : step === 'resumo' && sec ? <SectionBody s={sec} after={<>{!sec.highlight && a.keyResult && <EffectScale k={a.keyResult} kind={a.analysis?.results.find((r) => r.outcome === a.keyResult?.outcome)?.measureKind} />}{b.resumoClosing && <div className="mt-6"><Paras items={[b.resumoClosing]} /></div>}</>} />
      : step === 'introducao' && sec ? <Introducao s={sec} b={b} a={a} />
      : step === 'metodologia' && sec ? <Metodologia s={sec} b={b} a={a} />
      : step === 'discussao' && sec ? <Discussao s={sec} b={b} a={a} />
      : step === 'conclusao' && sec ? <Conclusao s={sec} b={b} a={a} />
      : sec ? <SectionBody s={sec} />
      : step === 'referencias' ? <Referencias a={a} />
      : step === 'explique' ? <Explique slug={slug} isDemo={deep.data?.status === 'ready' && deep.data.isDemo} />
      : step === 'quiz' ? <Quiz key={slug} quiz={d.quiz} onDone={() => go('flashcards')} />
      : <Flashcards key={slug} cards={d.flashcards} />;
  }
  const heading = d && step in d.sections ? d.sections[step as keyof DeepDive['sections']].heading
    : step === 'referencias' ? 'Referências do estudo' : step === 'explique' ? 'Explique o estudo com suas palavras' : step === 'quiz' ? 'Teste sua compreensão' : step === 'flashcards' ? 'Recorde uma ideia por vez' : cur.label;
  const idx = STEPS.findIndex((s) => s.key === step);

  return (
    <article ref={pageRef} className="mx-auto max-w-6xl px-4 pb-16">
      {/* No desktop, título e barra lateral ficam fixos; só o corpo da seção rola (pedido do Matheus, 2026-11-30). */}
      <header ref={headRef} className="flex flex-col gap-4 border-b border-line bg-paper pt-6 pb-6 md:flex-row md:items-end md:justify-between md:gap-8 lg:sticky lg:top-[var(--deep-top,0px)] lg:z-10">
        <div className="grid min-w-0 gap-2 md:flex-1">
          <p className="kicker m-0 text-muted">{designLabels[a.studyDesign]} · {a.publicationType}</p>
          <h1 title={a.headline} className="m-0 font-serif text-2xl leading-tight font-semibold text-balance md:text-3xl lg:line-clamp-2">{a.headline}</h1>
          <span className="inline-flex flex-wrap items-center gap-1.5"><StatusChips a={a} /><span className="chip">{a.sourceName.replace(/\s*\(.*\)$/, '')}</span>{a.pubDate && <span className="chip">{fmtDate(a.pubDate)}</span>}</span>
          {a.journal && <p className="m-0 text-sm text-muted italic">{a.journal}</p>}
        </div>
        <Link to={`/artigos/${slug}`} className="btn btn-ghost shrink-0 self-start border-primary text-primary no-underline md:self-end">Sair do modo aprofundamento</Link>
      </header>

      <SectionMenu step={step} go={go} />

      <div className="mt-6 grid gap-10 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="hidden lg:block lg:border-r lg:border-line lg:pr-6"><StepNav step={step} go={go} /></div>
        <section aria-labelledby="secao-titulo" className="min-w-0">
          <p className="kicker m-0 text-primary">{cur.kicker}</p>
          <h2 id="secao-titulo" className="mt-2 mb-6 font-serif text-3xl leading-tight font-semibold">{heading}</h2>
          {body}
          {d && (
            <div className="mt-10 flex justify-between gap-3 border-t border-line pt-6">
              {idx > 0 ? <button type="button" className="btn btn-ghost" onClick={() => go(STEPS[idx - 1]!.key)}>← {STEPS[idx - 1]!.label}</button> : <span />}
              {idx < STEPS.length - 1 && <button type="button" className="btn btn-ghost" onClick={() => go(STEPS[idx + 1]!.key)}>{STEPS[idx + 1]!.label} →</button>}
            </div>
          )}
          {d && deep.data?.status === 'ready' && (
            <p className="mt-6 mb-0 text-xs text-muted">
              {deep.data.isDemo ? 'Conteúdo fictício de demonstração.' : `Leitura guiada gerada por IA (${deep.data.model}, ${deep.data.promptVersion}) a partir da análise e do abstract, com números conferidos automaticamente contra a fonte. Não revisada por editor.`} Não substitui a leitura da publicação original.
            </p>
          )}
        </section>
      </div>
    </article>
  );
}
