// Modo Interativo (Figma canvas 14): explique com suas palavras, quiz e flashcards. A leitura guiada (resumo a
// conclusão) passou para a página do artigo (Compreensão Científica Integrada).
// O conteúdo vem do servidor (IA por artigo, validado contra a fonte); os números do estudo vêm da análise.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, X } from 'lucide-react';
import { designLabels, explainInput, type ArticleDetail, type DeepDive, type DeepDiveDto, type ExplainFeedback } from '@jm/contracts';
import { api, ApiError, fmtDate, useMe } from '../lib/api';
import { gsap } from 'gsap';
import { ErrorState, Loading, StatusChips } from '../components/ui';

const STEPS = [
  { key: 'explique', label: 'Explique com suas palavras', kicker: 'Explique com suas palavras' },
  { key: 'quiz', label: 'Quiz de compreensão científica', kicker: 'Quiz de compreensão científica' },
  { key: 'flashcards', label: 'Flashcards contextualizados', kicker: 'Flashcards contextualizados' },
] as const;
type StepKey = (typeof STEPS)[number]['key'];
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
    <nav aria-label="Modo Interativo" className="grid content-start gap-4 lg:sticky lg:top-[calc(var(--deep-top,0px)+var(--deep-head,0px)+1.5rem)] lg:max-h-[calc(100dvh-var(--deep-top,0px)-var(--deep-head,0px)-2rem)] lg:self-start lg:overflow-y-auto">
      <p className="kicker m-0 text-muted">Modo Interativo</p>
      {group('', 0, 3)}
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
        <span><span className="kicker block text-[0.65rem] text-muted">Modo Interativo</span><span className="font-semibold text-primary">{cur.label}</span></span>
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
  const step = (STEPS.find((s) => s.key === sp.get('secao'))?.key ?? 'explique') as StepKey;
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
  if (a.locked) body = <p className="m-0">O Modo Interativo faz parte da análise completa. <Link to="/assinatura" className="link">Ver planos</Link>.</p>;
  else if (deep.isLoading || gen.isPending || (deep.data?.status === 'missing' && canGen && !gen.isError)) body = <div><p role="status" className="m-0 font-semibold">Preparando o Modo Interativo deste estudo…</p><p className="mt-1 text-sm text-muted">Na primeira vez pode levar até um minuto.</p><Loading lines={5} /></div>;
  else if (deep.error) body = <ErrorState error={deep.error} retry={() => deep.refetch()} />;
  else if (gen.isError) body = <div role="alert"><p className="m-0 font-semibold">Não foi possível preparar agora.</p><p className="mt-1 text-sm text-muted">{gen.error instanceof ApiError ? gen.error.message : ''}</p><button type="button" className="btn btn-ghost mt-3" onClick={() => gen.mutate()}>Tentar de novo</button></div>;
  else if (deep.data?.status === 'blocked') body = <p className="m-0">{deep.data.reason}</p>;
  else if (deep.data?.status === 'missing') body = deep.data.canGenerate && !me.data
    ? <p className="m-0"><Link to="/entrar" className="link">Entre ou continue como visitante</Link> para abrir o Modo Interativo deste estudo.</p>
    : <p className="m-0">{deep.data.reason ?? 'Ainda não disponível para este estudo.'}</p>;
  else if (d) {
    body = step === 'explique' ? <Explique slug={slug} isDemo={deep.data?.status === 'ready' && deep.data.isDemo} />
      : step === 'quiz' ? <Quiz key={slug} quiz={d.quiz} onDone={() => go('flashcards')} />
      : <Flashcards key={slug} cards={d.flashcards} />;
  }
  const heading = step === 'explique' ? 'Explique o estudo com suas palavras' : step === 'quiz' ? 'Teste sua compreensão' : 'Recorde uma ideia por vez';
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
        <Link to={`/artigos/${slug}`} className="btn btn-ghost shrink-0 self-start border-primary text-primary no-underline md:self-end">Sair do Modo Interativo</Link>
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
              {deep.data.isDemo ? 'Conteúdo fictício de demonstração.' : `Conteúdo gerado por IA (${deep.data.model}, ${deep.data.promptVersion}) a partir da análise e do abstract, com números conferidos automaticamente contra a fonte. Não revisada por editor.`} Não substitui a leitura da publicação original.
            </p>
          )}
        </section>
      </div>
    </article>
  );
}
