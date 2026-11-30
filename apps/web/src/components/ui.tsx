import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, FlaskConical } from 'lucide-react';
import { ErrorPage, kindOf } from './ErrorPage';
import type { ArticleCard, EvidenceGrade, KeyResult } from '@jm/contracts';
import { ApiError, fmtCi, fmtNum, fmtP, fmtVal } from '../lib/api';

export function Loading({ label = 'Carregando…', lines = 3 }: { label?: string; lines?: number }) {
  return (
    <div role="status" aria-live="polite" className="py-8">
      <span className="sr-only">{label}</span>
      <div className="skeleton mb-4 h-8 w-3/4" aria-hidden />
      {Array.from({ length: lines }, (_, i) => <div key={i} className="skeleton mb-2 h-4" style={{ width: `${90 - i * 12}%` }} aria-hidden />)}
    </div>
  );
}

/** Falha ao carregar: a página de erro do Figma (401, 403, 404, 429, 5xx ou sem conexão) no lugar do conteúdo. */
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const e = error instanceof ApiError ? error : null;
  const kind = kindOf(error);
  // 4xx sem tela própria (ex.: validação): mostra a mensagem do servidor.
  const detail = e && e.status >= 400 && e.status < 500 && !['401', '403', '404', '429'].includes(kind) ? e.message : undefined;
  return <ErrorPage kind={kind} retry={retry} detail={detail} requestId={e?.requestId} />;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="my-8 border-t border-b border-line py-10 text-center">
      <p className="font-serif text-xl font-semibold">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-prose text-muted">{children}</div>}
    </div>
  );
}


export function DemoBanner() {
  return (
    <div className="border-y border-warning bg-warning-soft text-warning">
      <p className="mx-auto flex max-w-6xl items-start gap-2 px-4 py-2 text-sm font-medium">
        <FlaskConical size={18} className="mt-0.5 shrink-0" aria-hidden />
        <span>
          <strong>Edição de demonstração.</strong> Todos os estudos desta tela são fictícios e servem só para mostrar o formato. Não use para decisões clínicas.
        </span>
      </p>
    </div>
  );
}

export function StatusChips({ a }: { a: Pick<ArticleCard, 'isDemo' | 'reviewStatus' | 'retractionStatus'> & Partial<Pick<ArticleCard, 'evidence' | 'journalQualis'>> & { accessStatus?: string } }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {/* A nota do estudo vem primeiro e em destaque (pedido do Matheus, 2026-11-16). O aviso de que a análise é
          automática e ainda não revisada fica no banner da capa (PreviewBanner), não em cada card. */}
      {a.evidence && <EvidenceChips a={{ evidence: a.evidence, journalQualis: a.journalQualis ?? null }} />}
      {a.retractionStatus === 'retracted' && <span className="chip chip-danger"><AlertTriangle size={12} aria-hidden /> Retratado</span>}
      {a.isDemo && <span className="chip chip-demo">Fictício · demonstração</span>}
      {a.reviewStatus === 'corrected' && <span className="chip chip-demo">Corrigido</span>}
      {a.reviewStatus === 'reviewed' && <span className="chip chip-ok">Revisado por editor</span>}
    </span>
  );
}

/** Uma linha com o resultado geral: "HR 0,78 (IC 95% 0,64 a 0,95; p = 0,01)". */
export function ResultLine({ k }: { k: KeyResult }) {
  const parts = [k.ci ? `IC ${fmtNum(k.ci.level)}% ${fmtCi(k.ci)}` : null, fmtP(k.p, k.pRaw)].filter(Boolean);
  if (k.estimate == null && !k.estimateRaw && parts.length === 0) return null; // nada reportado: sem linha vazia com "—"
  return (
    <p className="tnum m-0 text-sm">
      <span className="text-muted">{k.outcome}: </span>
      <strong>{k.measure ? `${k.measure} ` : ''}{fmtVal(k.estimate, k.estimateRaw)}{k.unit === '%' ? '%' : k.unit ? ` ${k.unit}` : ''}</strong>
      {parts.length > 0 && <span className="text-muted"> ({parts.join('; ')})</span>}
    </p>
  );
}

const TIER_LABEL = { A: 'grupo A', B: 'grupo B', C: 'grupo C' } as const;
const tierOf = (g: EvidenceGrade) => g[0] as keyof typeof TIER_LABEL;
const GRADE_SCALE = [['A', 'Metanálise, revisão sistemática, ensaio randomizado'], ['B', 'Coorte, caso-controle, diretriz'], ['C', 'Demais desenhos']] as const;

/** Selo "Evidência A1" (nota do estudo) e "Qualis A1" (nota da revista na CAPES). */
export function EvidenceChips({ a }: { a: Pick<ArticleCard, 'evidence' | 'journalQualis'> }) {
  const t = tierOf(a.evidence.grade);
  return (
    <>
      <span className={`grade-badge grade-badge-${t}`} title={`Classificação automática do jornal: ${a.evidence.reasons.join(' · ')}`}>
        <span className="sr-only">Força da evidência do estudo (classificação automática): </span>
        <strong className="grade-badge-grade">{a.evidence.grade}</strong>
        <span className="grade-badge-label">{TIER_LABEL[t].replace(/^e/, 'E')}</span>
      </span>
      {a.journalQualis && (
        <span className="chip" title={`Qualis CAPES ${a.journalQualis.cycle} da revista. Classifica a revista, não o estudo.`}>
          <span className="sr-only">Classificação da revista: </span>Qualis {a.journalQualis.stratum}
        </span>
      )}
    </>
  );
}

/** "Por que A1?": explicação da nota, sempre visível como botão (a nota é central para o leitor confiar). */
export function WhyGrade({ evidence }: { evidence: ArticleCard['evidence'] }) {
  const t = tierOf(evidence.grade);
  return (
    <details className="why-grade">
      <summary>
        <span className={`grade-badge grade-badge-${t}`}><strong className="grade-badge-grade">{evidence.grade}</strong></span>
        <span className="grid">
          <span className="why-grade-title">Por que {evidence.grade}?</span>
          <span className="why-grade-hint">Veja o que pesou na nota</span>
        </span>
        <svg className="why-grade-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </summary>
      <div className="grid gap-3 p-3 text-sm">
        <ul className="m-0 grid gap-1 list-disc pl-5">{evidence.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        <div className="grade-scale">
          {GRADE_SCALE.map(([g, d]) => (
            <div key={g} aria-current={g === t ? 'true' : undefined}><strong>{g}</strong>{d}</div>
          ))}
        </div>
        <p className="m-0 text-xs text-muted">A letra vem do desenho do estudo. O número (1 a 3) cai quando falta IC ou p-valor, a amostra é menor que 500 ou há sinais de incerteza. Classificação automática do jornal, sujeita à validação editorial; não é uma avaliação GRADE e não considera a revista.</p>
      </div>
    </details>
  );
}

/** Resultado geral: frase clara, tabela com medida, IC e p, e o "Por que A1?". Só números reportados; ausências aparecem como ausências. */
// PICO (estudos experimentais: Intervenção) ou PECO (observacionais: Exposição).
const EXPERIMENTAL = new Set(['rct', 'cluster_rct']);
const OBSERVATIONAL = new Set(['cohort', 'case_control', 'cross_sectional']);

const picoKind = (design?: string) => (design && EXPERIMENTAL.has(design) ? { l: 'I', t: 'Intervenção', name: 'PICO' } : design && OBSERVATIONAL.has(design) ? { l: 'E', t: 'Exposição', name: 'PECO' } : { l: 'I/E', t: 'Intervenção ou exposição', name: 'PICO/PECO' });

/** Resultado geral: frase clara, desfecho e tabela de medida, IC e p-valor. Só números reportados; ausências aparecem como ausências. */
export function KeyResultPanel({ k, evidence, compact = false }: { k: KeyResult; evidence?: ArticleCard['evidence']; design?: string; compact?: boolean }) {
  const na = <span className="font-normal text-muted">não reportado</span>;
  return (
    <section aria-label="Resultado geral" className="tnum grid gap-2 border-t border-line pt-2 text-sm">
      <p className="kicker m-0 text-muted">Resultado geral</p>
      {k.plain && <p className={`m-0 font-serif font-semibold leading-snug ${compact ? 'text-base' : 'text-lg'}`}>{k.plain}</p>}
      <p className="key-result-outcome m-0"><span className="kicker mr-1.5 text-muted">Desfecho</span>{k.outcome}</p>
      <table className="key-result-table">
        <caption className="sr-only">Dados do resultado geral</caption>
        <thead>
          <tr>
            <th scope="col">{k.measure ?? 'Medida'}</th>
            <th scope="col">{k.ci ? 'IC ' + fmtNum(k.ci.level) + '%' : 'IC'}</th>
            {!compact && <th scope="col">p-valor</th>}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{fmtVal(k.estimate, k.estimateRaw)}{k.unit === '%' ? '%' : k.unit ? ' ' + k.unit : ''}</td>
            <td>{k.ci ? fmtCi(k.ci) : na}</td>
            {!compact && <td>{fmtP(k.p, k.pRaw) ?? na}</td>}
          </tr>
        </tbody>
      </table>
      {evidence && <WhyGrade evidence={evidence} />}
    </section>
  );
}

/** Pergunta do estudo em PICO (experimentais: Intervenção) ou PECO (observacionais: Exposição). Conteúdo de assinante (por ora aberto). */
export function PicoTable({ k, design }: { k: KeyResult; design?: string }) {
  const ie = picoKind(design);
  const rows: [string, string, string | null | undefined][] = [['P', 'População', k.population], [ie.l, ie.t, k.intervention], ['C', 'Comparação', k.comparator], ['O', 'Desfecho', k.outcome]];
  return (
    <section aria-labelledby="pico" className="mb-5">
      <h3 id="pico" className="m-0 mb-2 flex flex-wrap items-center gap-2 font-serif text-xl font-bold">Pergunta do estudo ({ie.name}) <span className="chip">Assinantes</span></h3>
      <table className="pico">
        <caption className="sr-only">Pergunta do estudo no formato {ie.name}</caption>
        <tbody>
          {rows.map(([l, t, v]) => (
            <tr key={t}>
              <th scope="row"><span className="pico-letter" aria-hidden>{l}</span><span className="pico-label">{t}</span></th>
              <td>{v || <span className="text-muted">não reportado</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function TopicKicker({ topics, extra }: { topics: ArticleCard['topics']; extra?: string }) {
  const t = topics[0];
  return (
    <p className="kicker m-0 flex flex-wrap items-center gap-x-2">
      {t && (
        <Link to={`/temas/${t.slug}`} className="topic-text hover:underline" style={{ '--topic': t.color ?? undefined } as React.CSSProperties}>
          {t.label}
        </Link>
      )}
      {extra && <span className="text-muted">{extra}</span>}
    </p>
  );
}

export function PageTitle({ kicker, title, children }: { kicker?: string; title: string; children?: ReactNode }) {
  return (
    <header className="rule-strong mb-6 pt-4">
      {kicker && <p className="kicker m-0 text-muted">{kicker}</p>}
      <h1 className="m-0 mt-1 font-serif text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
      {children && <div className="mt-2 max-w-prose text-muted">{children}</div>}
    </header>
  );
}

/** Telas de acesso (Figma FINAL 01–03 e 06): título à esquerda com fio vinho, formulário num cartão à direita. */
export function AuthShell({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:gap-16 md:py-16">
      {/* Título e texto ficam parados enquanto o formulário rola (pedido do Matheus, 2026-11-30). */}
      <header className="md:sticky md:top-20 md:self-start">
        <span className="mb-5 block h-0.5 w-8 bg-primary" aria-hidden />
        <h1 className="m-0 font-serif text-3xl font-semibold">{title}</h1>
        {lead && <p className="mt-3 mb-0 max-w-[36ch] text-sm text-muted">{lead}</p>}
      </header>
      <div className="grid h-fit gap-4 rounded-lg border border-line bg-surface p-5 md:p-7">{children}</div>
    </div>
  );
}
