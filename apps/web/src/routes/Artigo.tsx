import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, GraduationCap, Bookmark, BookmarkCheck, Check, ChevronDown, Copy, ExternalLink, Flag } from 'lucide-react';
import { designLabels, type ArticleDetail, type DeepDiveDto } from '@jm/contracts';
import { api, ApiError, fmtDate, fmtDateTime, useMe, useTopics } from '../lib/api';
import type { LayoutCtx } from '../components/Layout';
import { ErrorState, KeyResultPanel, Loading, StatusChips } from '../components/ui';
import { NoticeSequence, type SequenceNotice } from '../components/EditorialNotice';
import { abntReference } from '../lib/abnt';
import Comments from '../components/Comments';
import ArticleIntegrated, { BiblioProfile } from '../components/ArticleIntegrated';

const Missing = ({ children = 'Não informado no material disponível ou não se aplica a esse desenho de estudo.' }: { children?: ReactNode }) => <p className="m-0 text-muted italic">{children}</p>;

function ReportDialog({ articleId, onClose }: { articleId: string; onClose: () => void }) {
  const [msg, setMsg] = useState('');
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const m = useMutation({ mutationFn: () => api<{ message: string }>('/reports', { method: 'POST', body: { articleId, message: msg } }) });
  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(92vw,520px)] border border-line bg-surface p-5 text-ink backdrop:bg-black/40" aria-labelledby="rep-t">
      <h2 id="rep-t" className="m-0 font-serif text-xl font-bold">Sinalizar possível erro científico</h2>
      <p className="text-sm text-muted">Use para números, desenho ou interpretação que pareçam errados. Para dizer que o tema não interessa, use “menos deste tema”.</p>
      {m.isSuccess ? (
        <p role="status" className="font-medium text-primary">{m.data.message}</p>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="grid gap-3">
          <label className="grid gap-1 text-sm font-medium">O que parece errado?
            <textarea className="input min-h-28 py-2" value={msg} onChange={(e) => setMsg(e.target.value)} required minLength={10} maxLength={2000} />
          </label>
          {m.error && <p role="alert" className="m-0 text-sm text-danger">{(m.error as ApiError).message}</p>}
          <div className="flex gap-2">
            <button className="btn btn-primary" disabled={m.isPending || msg.trim().length < 10}>Enviar</button>
            <button type="button" className="btn btn-ghost" onClick={() => ref.current?.close()}>Cancelar</button>
          </div>
        </form>
      )}
      {m.isSuccess && <button type="button" className="btn btn-ghost mt-3" onClick={() => ref.current?.close()}>Fechar</button>}
    </dialog>
  );
}

function Actions({ a }: { a: ArticleDetail }) {
  const me = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [copied, setCopied] = useState('');
  const [report, setReport] = useState(false);
  const [fb, setFb] = useState<string | null>(null);
  const need = () => { if (!me.data) { nav('/entrar'); return true; } return false; };
  const refresh = () => qc.invalidateQueries({ queryKey: ['article', a.slug] });
  const save = useMutation({
    mutationFn: () => (a.bookmarked ? api(`/bookmarks/${a.id}`, { method: 'DELETE' }) : api('/bookmarks', { method: 'POST', body: { articleId: a.id } })),
    onSuccess: refresh,
  });
  const done = useMutation({ mutationFn: () => api('/events/read', { method: 'POST', body: { articleId: a.id, kind: 'complete' } }), onSuccess: refresh });
  const feedback = useMutation({ mutationFn: (value: string) => api('/feedback', { method: 'POST', body: { articleId: a.id, value } }), onSuccess: (_d, v) => setFb(v) });
  const copy = async (what: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 2000); } catch { setCopied('erro'); }
  };
  return (
    <aside aria-label="Ações" className="grid content-start gap-2 xl:sticky xl:top-16 xl:self-start xl:max-h-[calc(100dvh-5rem)] xl:overflow-y-auto xl:pr-1 [&_.btn]:!px-2 [&_.btn]:text-sm">
      {a.canonicalUrl ? (
        <a href={a.canonicalUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary max-xl:hidden"><ExternalLink size={16} aria-hidden /> Abrir publicação original</a>
      ) : (
        <p className="m-0 border border-dashed border-line p-2 text-xs text-muted">Sem link original: item fictício de demonstração.</p>
      )}
      {!a.locked && <Link to={`/artigos/${a.slug}/interativo`} className="btn btn-ghost border-primary text-primary no-underline max-xl:hidden"><GraduationCap size={16} aria-hidden /> Modo Interativo</Link>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-ghost" aria-pressed={!!a.bookmarked} onClick={() => !need() && save.mutate()} disabled={save.isPending}>
          {a.bookmarked ? <BookmarkCheck size={16} aria-hidden /> : <Bookmark size={16} aria-hidden />} {a.bookmarked ? 'Salvo' : 'Salvar'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => !need() && done.mutate()} disabled={done.isPending || done.isSuccess}>
          <Check size={16} aria-hidden /> {done.isSuccess ? 'Lido' : 'Marcar lido'}
        </button>
      </div>
      <button type="button" className="btn btn-ghost" onClick={() => copy('cit', abntReference(a))}><Copy size={16} aria-hidden /> {copied === 'cit' ? 'Referência copiada' : 'Copiar referência (ABNT)'}</button>
      {a.doi && <button type="button" className="btn btn-ghost" onClick={() => copy('doi', a.doi!)}><Copy size={16} aria-hidden /> {copied === 'doi' ? 'DOI copiado' : 'Copiar DOI'}</button>}
      <div className="rule-top mt-2 pt-3">
        <p className="kicker m-0 mb-2 text-muted">Este estudo foi útil para você?</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn btn-ghost" aria-pressed={fb === 'relevant'} onClick={() => !need() && feedback.mutate('relevant')}>Útil</button>
          <button type="button" className="btn btn-ghost" aria-pressed={fb === 'less_of_topic'} onClick={() => !need() && feedback.mutate('less_of_topic')}>Menos deste tema</button>
        </div>
        {fb && <p role="status" className="m-0 mt-2 text-xs text-muted">Obrigado: isso ajusta apenas a ordem da sua seleção pessoal.</p>}
      </div>
      <button type="button" className="btn btn-danger mt-2" onClick={() => !need() && setReport(true)}><Flag size={16} aria-hidden /> Sinalizar erro científico</button>
      {(save.error || done.error || feedback.error) && <p role="alert" className="m-0 text-sm text-danger">{(save.error || done.error || feedback.error)?.message} Tente novamente.</p>}
      {copied === 'erro' && <p role="alert" className="m-0 text-sm text-danger">Não foi possível copiar. Selecione o texto e copie manualmente.</p>}
      {report && <ReportDialog articleId={a.id} onClose={() => setReport(false)} />}
      {/* No lugar do índice "Neste artigo": os comentários (pedido do Matheus, 2026-11-30). */}
      <div className="mt-3"><Comments slug={a.slug} compact /></div>
    </aside>
  );
}

type Basic = { slug: string; title: string; originalTitle: string; journal: string | null; sourceName: string; pubDate: string | null; doi: string | null; url: string | null };
/** Artigo existe, mas a análise ainda não foi liberada (Figma canvas 14 · "Análise indisponível"). */
function AnaliseIndisponivel({ slug }: { slug: string }) {
  const nav = useNavigate();
  const b = useQuery({ queryKey: ['article-basic', slug], queryFn: () => api<Basic>(`/articles/${slug}/basic`), retry: false });
  if (b.isLoading) return <div className="mx-auto max-w-6xl px-4"><Loading lines={4} /></div>;
  if (!b.data) return <div className="mx-auto max-w-6xl px-4 py-10"><h1 className="font-serif text-3xl">Artigo não encontrado</h1><Link to="/jornal" className="link">Voltar ao jornal</Link></div>;
  const d = b.data;
  return (
    <article className="mx-auto max-w-6xl px-4 pt-6 pb-12">
      <header className="grid gap-2">
        <h1 className="m-0 font-serif text-3xl leading-tight font-semibold text-balance sm:text-[2.6rem]">{d.title}</h1>
        <p className="m-0 text-sm text-muted">{[d.sourceName.replace(/\s*\(.*\)$/, ''), d.pubDate && fmtDate(d.pubDate)].filter(Boolean).join(' · ')}</p>
        {d.journal && <p className="m-0 text-sm text-muted italic">{d.journal}</p>}
        <p className="m-0 text-xs text-muted">Informações bibliográficas · análise indisponível</p>
      </header>
      <details className="mt-5 rounded-lg border border-line bg-surface">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-1 text-sm font-semibold text-primary">Referências · DOI <ChevronDown size={14} aria-hidden /></summary>
        <div className="grid gap-1 px-5 pb-4 text-sm"><p className="m-0">Título original: <span lang="en" className="italic">{d.originalTitle}</span></p>{d.doi && <p className="m-0">DOI: {d.doi}</p>}</div>
      </details>
      <section className="mt-6 grid justify-items-center gap-3 rounded-lg border border-line bg-surface px-6 py-10 text-center">
        <h2 className="m-0 font-serif text-2xl font-semibold">Análise indisponível</h2>
        <p className="m-0 text-muted">O INDI ainda precisa verificar se pode disponibilizar a análise desta publicação.</p>
        <div className="mt-3 flex flex-wrap justify-center gap-3">
          {d.url && <a href={d.url} target="_blank" rel="noopener noreferrer" className="btn btn-primary no-underline">Abrir publicação original</a>}
          <button type="button" className="btn btn-ghost" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/jornal'))}>Voltar</button>
        </div>
      </section>
    </article>
  );
}

export default function Artigo() {
  const { slug = '' } = useParams();
  const prefs = useOutletContext<LayoutCtx>();
  const me = useMe();
  const topics = useTopics();
  const q = useQuery({ queryKey: ['article', slug, me.data?.id ?? 'anon'], queryFn: () => api<ArticleDetail>(`/articles/${slug}`) });
  const deepQ = useQuery({ queryKey: ['deep', slug, me.data?.id ?? 'anon'], enabled: !!q.data && !q.data.locked, queryFn: () => api<DeepDiveDto>(`/articles/${slug}/aprofundamento`) });
  const qc = useQueryClient();
  const gen = useMutation({ mutationFn: () => api(`/articles/${slug}/aprofundamento`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['deep', slug] }) });
  const canGen = deepQ.data?.status === 'missing' && deepQ.data.canGenerate && !!me.data;
  useEffect(() => { if (canGen && gen.isIdle) gen.mutate(); }, [canGen, gen]);
  const deep = deepQ.data?.status === 'ready' ? deepQ.data.content : null;
  const loggedRead = useRef<string | null>(null);
  useEffect(() => {
    if (q.data && me.data && loggedRead.current !== `${me.data.id}:${q.data.id}`) {
      loggedRead.current = `${me.data.id}:${q.data.id}`;
      api('/events/read', { method: 'POST', body: { articleId: q.data.id, kind: 'open' } }).catch(() => {});
    }
  }, [q.data, me.data]);

  if (q.isLoading) return <div className="mx-auto max-w-6xl px-4"><Loading lines={8} /></div>;
  if (q.error) {
    if (q.error instanceof ApiError && q.error.status === 404) return <AnaliseIndisponivel slug={slug} />;
    return <div className="mx-auto max-w-6xl px-4"><ErrorState error={q.error} retry={() => q.refetch()} /></div>;
  }
  const a = q.data!;
  const an = a.analysis;
  const t = a.topics[0];
  const chain: { slug: string; label: string }[] = [];
  let cur = topics.data?.find((x) => x.slug === t?.slug);
  while (cur) { chain.unshift({ slug: cur.slug, label: cur.label }); cur = topics.data?.find((x) => x.slug === cur!.parentSlug); }

  // Avisos editoriais em sequência (Figma canvas 14): retratação primeiro (situação atual), depois as correções.
  const orig = a.canonicalUrl ?? (a.doi ? `https://doi.org/${a.doi}` : null);
  const fixes = [...a.corrections].reverse();
  const notices: SequenceNotice[] = [
    ...(a.retractionStatus === 'retracted' ? [{ id: `${a.id}:retracted`, tag: 'Mais recente', title: 'Esta publicação foi retratada', lead: 'A editora publicou um comunicado de retratação. Consulte o aviso oficial antes de utilizar esta publicação.', status: 'Situação atual: publicação retratada.', link: orig }] : []),
    ...fixes.map((c, k) => ({
      id: `${a.id}:fix:${c.date}`, tag: a.retractionStatus === 'retracted' || k > 0 ? 'Histórico' : 'Mais recente',
      title: a.retractionStatus === 'retracted' ? 'Correção anterior à retratação' : 'Esta análise foi atualizada',
      lead: `${fmtDate(c.date)}: ${c.note}`,
      status: a.retractionStatus === 'retracted' ? 'Este aviso integra o histórico. A situação atual continua sendo publicação retratada.' : `Nova versão da análise (v${a.analysisVersion}).`,
      link: orig,
    })),
  ];

  return (
    <article className="mx-auto max-w-6xl px-4 pb-10">
      <NoticeSequence items={notices} />
      <nav aria-label="Trilha" className="scroll-x py-3 text-sm text-muted">
        <ol className="m-0 flex list-none gap-1.5 p-0 whitespace-nowrap">
          <li><Link to="/jornal" className="hover:underline">Jornal</Link></li>
          {chain.map((c, i) => <li key={c.slug}>/ <Link to={i === 0 ? `/areas/${c.slug}` : `/temas/${c.slug}`} className="hover:underline">{c.label}</Link></li>)}
        </ol>
      </nav>

      {a.isDemo && <p className="m-0 mb-4 border-l-4 border-warning bg-warning-soft px-3 py-2 text-sm font-medium text-warning">Estudo fictício de demonstração. Nenhum número desta página existe na literatura.</p>}
      {a.retractionStatus === 'retracted' && (
        <div role="alert" className="mb-4 border-l-4 border-danger bg-danger-soft px-4 py-3">
          <p className="m-0 flex items-center gap-2 font-bold text-danger"><AlertTriangle size={18} aria-hidden /> Publicação retratada</p>
          <p className="m-0 text-sm">Os resultados abaixo não devem ser usados. A análise é mantida apenas para registro histórico.</p>
          {a.corrections.map((c) => <p key={c.date + c.note} className="m-0 mt-1 text-sm text-muted">{fmtDate(c.date)}: {c.note}</p>)}
        </div>
      )}
      {a.reviewStatus === 'corrected' && a.retractionStatus !== 'retracted' && (
        <div className="mb-4 border-l-4 border-warning bg-warning-soft px-4 py-3 text-sm">
          <p className="m-0 font-bold text-warning">Esta análise foi corrigida</p>
          {a.corrections.map((c) => <p key={c.date + c.note} className="m-0">{fmtDate(c.date)}: {c.note}</p>)}
        </div>
      )}

      <div className="grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_16.5rem]">
        <div className="article-reading min-w-0">
          <header className="grid gap-3 pb-6">
            <p className="kicker m-0 text-muted">{designLabels[a.studyDesign]} · {a.publicationType}</p>
            <h1 className="m-0 font-serif text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-[2.6rem]">{a.headline}</h1>
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <StatusChips a={a} />
              <span className="chip" title="Base onde o estudo foi encontrado">{a.sourceName.replace(/\s*\(.*\)$/, '')}</span>
              {a.pubDate && <span className="chip"><span className="sr-only">Publicado em </span>{fmtDate(a.pubDate)}</span>}
            </span>
            {a.journal && <p className="m-0 text-sm text-muted italic">{a.journal}</p>}
            <p className="m-0 text-xs text-muted">Material consultado · {an?.inputScope === 'full_text' ? 'Texto integral autorizado' : 'Resumo científico'}</p>
          </header>


          <details id="sobre" className="publication-details mb-6 border-y border-line py-2">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-primary">
              Sobre a publicação · autores e DOI
              <span className="publication-toggle ml-auto inline-flex items-center gap-1 text-xs font-normal text-muted">
                <span className="publication-toggle-label" />
                <ChevronDown size={14} aria-hidden />
              </span>
            </summary>
            <div className="grid gap-3 pb-3 pt-2">
            <p className="m-0 text-sm text-muted">Título original: <span lang="en" className="italic">{a.originalTitle}</span></p>
            <dl className="tnum m-0 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              <div><dt className="inline text-muted">Autores: </dt><dd className="inline">{a.authors.join(', ') || '—'}</dd></div>
              <div><dt className="inline text-muted">Periódico/fonte: </dt><dd className="inline">{a.journal ?? a.sourceName}</dd></div>
              <div><dt className="inline text-muted">Publicação: </dt><dd className="inline">{fmtDate(a.pubDate)}</dd></div>
              <div><dt className="inline text-muted">Processado: </dt><dd className="inline">{fmtDateTime(a.processedAt)}</dd></div>
              {a.doi && <div><dt className="inline text-muted">DOI: </dt><dd className="inline"><a className="link" href={`https://doi.org/${a.doi}`} target="_blank" rel="noopener noreferrer">{a.doi}</a></dd></div>}
              {a.pmid && <div><dt className="inline text-muted">PMID: </dt><dd className="inline">{a.pmid}</dd></div>}
              {a.pmcid && <div><dt className="inline text-muted">PMCID: </dt><dd className="inline">{a.pmcid}</dd></div>}
              <div><dt className="inline text-muted">Força da evidência do estudo: </dt><dd className="inline font-semibold">{a.evidence.grade}</dd></div>
              <div>
                <dt className="inline text-muted">Revista no Qualis CAPES: </dt>
                <dd className="inline">
                  {a.journalClassification
                    ? <><strong>{a.journalClassification.stratum}</strong> ({a.journalClassification.cycle}, <a className="link" href={a.journalClassification.sourceUrl} target="_blank" rel="noopener noreferrer">Plataforma Sucupira</a>). Classifica a revista, não o estudo.</>
                    : 'não encontrada na consulta 2021–2024'}
                </dd>
              </div>
            </dl>
            </div>
          </details>
          <div className="mb-6 grid gap-2 sm:grid-cols-2 xl:hidden">
            {a.canonicalUrl && <a href={a.canonicalUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary"><ExternalLink size={16} aria-hidden /> Abrir publicação original</a>}
            {!a.locked && <Link to={`/artigos/${a.slug}/interativo`} className="btn btn-ghost no-underline"><GraduationCap size={16} aria-hidden /> Modo Interativo</Link>}
          </div>

          {/* Imagem só quando o artigo tiver (comentário do Figma, 2026-11-30). */}
          {a.image && (
            <figure className="m-0 mb-8">
              <img src={a.image.url} alt={a.image.alt} loading="lazy" className="block aspect-[16/7] w-full rounded-md border border-line object-cover" />
              <figcaption className="mt-2 text-xs text-muted">
                Fonte: {a.image.sourceUrl ? <a href={a.image.sourceUrl} target="_blank" rel="noopener noreferrer" className="link">{a.image.credit}</a> : a.image.credit}{a.image.license && ` · ${a.image.license}`}
              </figcaption>
            </figure>
          )}

          {/* Camada 1: leitura rápida */}
          <section aria-labelledby="rapida" className="scroll-mt-20 pt-2">
            <h2 id="rapida" className="kicker m-0 mb-4 text-ink">Leitura rápida</h2>
            {a.inShort && <p className="m-0 mb-4 border-l-4 border-primary bg-primary-soft px-4 py-3 font-serif text-lg leading-relaxed"><span className="kicker mb-1 block text-primary">Em poucas palavras</span>{a.inShort}</p>}
            {a.keyResult && <div className="mb-5"><KeyResultPanel k={a.keyResult} evidence={a.evidence} design={a.studyDesign} /></div>}
            <div className="mb-6"><BiblioProfile a={a} /></div>
            {an && <div className="mb-5 border-y border-line py-4">
              <h3 className="m-0 mb-3 font-serif text-2xl font-semibold">Limitações em destaque</h3>
              {an.limitations.length
                ? <ul className="m-0 grid list-none gap-4 p-0">{an.limitations.slice(0, 2).map((l) => <li key={l}>• {l}</li>)}</ul>
                : <Missing>Limitações não informadas no material disponível.</Missing>}
              {!prefs.quick && <a href="#limitacoes" className="link mt-2 inline-flex min-h-11 items-center text-sm">Ver limitações, vieses e conflitos</a>}
            </div>}
            <div className="prose-jm font-serif text-[1.08rem]"><p>{a.summary}</p></div>
            <p className="m-0 text-xs text-muted">
              {an?.inputScope === 'abstract_only' || a.accessStatus === 'abstract_only' ? 'Análise baseada somente no abstract.' : an?.inputScope === 'full_text' ? 'Análise baseada no texto integral autorizado.' : ''}
            </p>

          </section>


          {a.locked && (
            <div className="rule-top mt-6 py-6">
              <p className="font-serif text-xl font-bold">A análise aprofundada é exclusiva para assinantes</p>
              <p className="text-muted">Inclui métodos, todos os resultados com intervalo de confiança, limitações e rastreabilidade de cada número.</p>
              <Link to="/assinatura" className="btn btn-primary">Ver planos</Link>
            </div>
          )}

          {/* Camada 2 · Compreensão Científica Integrada (Figma canvas 14 · 10.9 V3.0). */}
          {an && !prefs.quick && <ArticleIntegrated a={a} an={an} deep={deep} />}
          {an && prefs.quick && <p className="rule-top mt-6 pt-4 text-sm text-muted">Modo leitura rápida ativo. Recarregue a página para ver a análise aprofundada.</p>}
          {a.reviewStatus === 'ai_unreviewed' && (
            <p className="m-0 mt-6 border-l-2 border-warning bg-warning-soft px-3 py-2 text-xs text-warning">
              Analisado por IA ({a.model}), ainda sem revisão de editor. Confira os números na publicação original.
            </p>
          )}
        </div>
        <Actions a={a} />
      </div>
    </article>
  );
}
