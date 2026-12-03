// Avaliação e sugestões · uma pergunta por vez (Figma "Index Discovery", seção de mesmo nome).
// Envia para POST /api/v1/platform-evaluations (backend: apps/server/src/api/routes-evaluation.ts).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useBlocker, useNavigate } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle, Check, CircleCheck, Frown, Image as ImageIcon, Laugh, Loader2, Meh, Smile } from 'lucide-react';
import { EVALUATION_ROUTE, EVALUATION_SCREENSHOT_MAX_BYTES, type PlatformEvaluationInput } from '@jm/contracts';
import { api } from '../lib/api';
import { EVALUATED_KEY } from '../components/EvaluationReminder';

const TOTAL = 10;
type R5 = 1 | 2 | 3 | 4 | 5 | 'nao_sei';
interface A {
  q1?: number; q2?: string; q3: { quality?: R5; clarity?: R5; reliability?: R5 };
  q4: string[] | 'nenhum'; q4Other: string; q5: string; q6: string[] | 'nao_utilizei'; q7?: string;
  q8?: boolean; q8Desc: string; q8Shot: { filename: string; mime: string; dataBase64: string; size: number } | null;
  q9?: string; q10?: number; anonymous: boolean;
}
const empty: A = { q3: {}, q4: [], q4Other: '', q5: '', q6: [], q8Desc: '', q8Shot: null, anonymous: true };

export const Q1 = [[1, 'Muito insatisfeito', Frown], [2, 'Insatisfeito', Frown], [3, 'Neutro', Meh], [4, 'Satisfeito', Smile], [5, 'Muito satisfeito', Laugh]] as const;
export const Q2 = [['nao_contribui', 'Não contribui'], ['pouco', 'Contribui pouco'], ['moderado', 'Contribui moderadamente'], ['muito', 'Contribui muito'], ['extremamente_util', 'É extremamente útil']] as const;
export const Q3ROWS = [['quality', 'Qualidade científica'], ['clarity', 'Clareza dos resumos'], ['reliability', 'Confiabilidade das informações']] as const;
export const Q3COLS: [R5, string, string][] = [[1, '1', 'Muito ruim'], [2, '2', 'Ruim'], [3, '3', 'Razoável'], [4, '4', 'Bom'], [5, '5', 'Excelente'], ['nao_sei', '—', 'Não sei avaliar']];
export const Q4 = [['design', 'Design e organização das telas'], ['navegacao', 'Navegação e facilidade de uso'], ['busca', 'Busca e filtros de artigos'], ['resumos', 'Qualidade dos resumos'], ['variedade', 'Variedade e relevância dos artigos'], ['modo_interativo', 'Modo Interativo'], ['quiz_flashcards_feynman', 'Quiz, flashcards e método Feynman'], ['desempenho', 'Desempenho e velocidade'], ['personalizacao', 'Personalização de conteúdo'], ['preco', 'Preço e planos de assinatura'], ['outros', 'Outros']] as const;
export const Q6 = [['selecao_diaria', 'Seleção diária de artigos'], ['resumos', 'Resumos científicos'], ['indicadores', 'Indicadores e dados estatísticos'], ['busca', 'Busca de artigos'], ['modo_interativo', 'Modo Interativo'], ['quiz', 'Quiz'], ['flashcards', 'Flashcards'], ['feynman', 'Explique você mesmo (método Feynman)'], ['personalizacao', 'Personalização por especialidade']] as const;
export const Q7 = [['muito_dificil', 'Muito difícil'], ['dificil', 'Difícil'], ['razoavel', 'Razoável'], ['facil', 'Fácil'], ['muito_facil', 'Muito fácil']] as const;
export const Q9 = [['muito_ruim', 'Muito ruim'], ['ruim', 'Ruim'], ['razoavel', 'Razoável'], ['bom', 'Bom'], ['excelente', 'Excelente'], ['nao_assinante', 'Ainda não sou assinante']] as const;

export const TITLES = [
  'Como você avalia sua experiência geral com a plataforma?',
  'O quanto o Index Discovery contribui para sua atualização científica e seus estudos?',
  'Como você avalia a qualidade, a clareza e a confiabilidade dos conteúdos apresentados?',
  'Quais aspectos da plataforma você acredita que precisam ser melhorados?',
  'O que você gostaria que fosse adicionado ou alterado no Index Discovery?',
  'Quais funcionalidades da plataforma você considera mais úteis?',
  'Você encontra facilidade para localizar os artigos e conteúdos do seu interesse fora da plataforma?',
  'Você encontrou algum erro ou dificuldade durante a utilização da plataforma?',
  'Como você avalia o custo-benefício da assinatura do Index Discovery?',
  'De 0 a 10, qual a probabilidade de você recomendar o Index Discovery a um colega?',
];

const answered = (a: A, n: number): boolean => {
  switch (n) {
    case 1: return a.q1 !== undefined;
    case 2: return a.q2 !== undefined;
    case 3: return Q3ROWS.every(([k]) => a.q3[k] !== undefined);
    case 4: return a.q4 === 'nenhum' || a.q4.length > 0;
    case 5: return a.q5.trim() !== '';
    case 6: return a.q6 === 'nao_utilizei' || a.q6.length > 0;
    case 7: return a.q7 !== undefined;
    case 8: return a.q8 !== undefined;
    case 9: return a.q9 !== undefined;
    default: return a.q10 !== undefined;
  }
};
const REQUIRED_MSG = ['Escolha uma opção da escala.', 'Escolha uma opção.', 'Avalie os três aspectos.', 'Marque ao menos uma opção.'];

function toPayload(a: A): PlatformEvaluationInput {
  return {
    q1Satisfaction: a.q1!, q2Contribution: a.q2 as PlatformEvaluationInput['q2Contribution'],
    q3Content: a.q3 as PlatformEvaluationInput['q3Content'],
    q4Improve: a.q4 as PlatformEvaluationInput['q4Improve'],
    q4Other: a.q4 !== 'nenhum' && a.q4.includes('outros') && a.q4Other.trim() ? a.q4Other.trim() : null,
    q5Suggestion: a.q5.trim() || null,
    q6Useful: a.q6 === 'nao_utilizei' || a.q6.length ? (a.q6 as PlatformEvaluationInput['q6Useful']) : null,
    q7FindOutside: (a.q7 ?? null) as PlatformEvaluationInput['q7FindOutside'],
    q8Problem: a.q8 ?? null,
    q8Description: a.q8 ? a.q8Desc.trim() || null : null,
    q8Screenshot: a.q8 && a.q8Shot ? { filename: a.q8Shot.filename, mime: a.q8Shot.mime as 'image/png', dataBase64: a.q8Shot.dataBase64 } : null,
    q9CostBenefit: (a.q9 ?? null) as PlatformEvaluationInput['q9CostBenefit'],
    q10Nps: a.q10 ?? null,
    anonymous: a.anonymous,
  };
}

function Choice({ type, checked, disabled, onChange, children, wide }: { type: 'radio' | 'checkbox'; checked: boolean; disabled?: boolean; onChange: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`ev-choice ${checked ? 'is-on' : ''} ${disabled ? 'is-off' : ''} ${wide ? 'sm:col-span-2' : ''}`}>
      <input type={type} checked={checked} disabled={disabled} onChange={onChange} className="sr-only" />
      <span aria-hidden className={`ev-mark ${type}`}>{checked && (type === 'radio' ? <span /> : <Check size={13} strokeWidth={3} />)}</span>
      <span>{children}</span>
    </label>
  );
}

function Counter({ v, max }: { v: string; max: number }) {
  return <p className="m-0 mt-1 text-right text-xs text-muted">{v.length} / {max.toLocaleString('pt-BR')}</p>;
}

function readFile(f: File): Promise<string> {
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] ?? '');
    r.onerror = () => fail(r.error);
    r.readAsDataURL(f);
  });
}

export default function Avaliacao() {
  const [step, setStep] = useState(0); // 0 abertura · 1–10 perguntas · 11 confirmação
  const [a, setA] = useState<A>(empty);
  const [err, setErr] = useState<string | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [askExit, setAskExit] = useState(false);
  const headRef = useRef<HTMLHeadingElement>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  const leaving = useRef(false);
  const navigate = useNavigate();
  const up = (p: Partial<A>) => { setA((x) => ({ ...x, ...p })); setErr(null); };

  const send = useMutation({
    mutationFn: () => api(EVALUATION_ROUTE, { method: 'POST', body: toPayload(a) }),
    onSuccess: () => { localStorage.setItem(EVALUATED_KEY, new Date().toISOString()); setStep(11); },
  });

  const count = Array.from({ length: TOTAL }, (_, i) => answered(a, i + 1)).filter(Boolean).length;
  const dirty = step >= 1 && step <= TOTAL && count > 0;

  // Sair sem enviar: aviso ao trocar de página dentro do site e ao fechar a aba.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && !send.isPending && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);
  const exitOpen = askExit || blocker.state === 'blocked';
  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (exitOpen && !d.open) d.showModal();
    if (!exitOpen && d.open) d.close();
  }, [exitOpen]);
  const stay = () => { setAskExit(false); if (blocker.state === 'blocked') blocker.reset(); };
  const leave = () => {
    if (blocker.state === 'blocked') blocker.proceed();
    else { leaving.current = true; setAskExit(false); if (window.history.length > 1) navigate(-1); else navigate('/jornal'); }
  };

  useEffect(() => { if (step > 0) headRef.current?.focus(); }, [step]);

  const next = () => {
    if (step <= 4 && !answered(a, step)) { setErr(REQUIRED_MSG[step - 1]!); return; }
    if (step < TOTAL) { setStep(step + 1); setErr(null); return; }
    const missing = [1, 2, 3, 4].find((n) => !answered(a, n));
    if (missing) { setStep(missing); setErr(REQUIRED_MSG[missing - 1]!); return; }
    send.mutate();
  };
  const skip = () => {
    const clear: Partial<A> = [{}, {}, {}, {}, {}, { q5: '' }, { q6: [] }, { q7: undefined }, { q8: undefined, q8Desc: '', q8Shot: null }, { q9: undefined }, { q10: undefined }][step] ?? {};
    setA((x) => ({ ...x, ...clear }));
    setErr(null);
    if (step < TOTAL) setStep(step + 1); else send.mutate();
  };

  const toggle = (key: 'q4' | 'q6', v: string) => {
    const cur = a[key];
    const list = Array.isArray(cur) ? cur : [];
    up({ [key]: list.includes(v) ? list.filter((x) => x !== v) : [...list, v] } as Partial<A>);
  };

  const pickShot = async (f: File | undefined) => {
    setFileErr(null);
    if (!f) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) { setFileErr('Use uma imagem PNG, JPEG ou WebP.'); return; }
    if (f.size > EVALUATION_SCREENSHOT_MAX_BYTES) { setFileErr('A captura pode ter no máximo 1 MB.'); return; }
    up({ q8Shot: { filename: f.name, mime: f.type, dataBase64: await readFile(f), size: f.size } });
  };

  if (step === 0) {
    return (
      <section className="mx-auto max-w-[680px] px-5 py-12 sm:py-16">
        <p className="kicker m-0 text-muted">Perfil / Avaliação e sugestões</p>
        <h1 className="mt-3 font-serif text-4xl">Ajude-nos a melhorar</h1>
        <p className="text-lg text-muted">Sua opinião é fundamental para a evolução do Index Discovery. Compartilhe sua experiência, avalie nossas funcionalidades e ajude-nos a construir uma plataforma cada vez melhor.</p>
        <ul className="my-6 grid gap-2 pl-5 text-sm text-muted">
          <li>10 perguntas, uma por vez · de 2 a 3 minutos.</li>
          <li>As perguntas 1 a 4 são obrigatórias; as outras você pode pular.</li>
          <li>Você pode enviar sem se identificar.</li>
        </ul>
        <button type="button" className="btn btn-primary min-w-40" onClick={() => setStep(1)}>Começar</button>
      </section>
    );
  }

  if (step === 11) {
    return (
      <section className="mx-auto max-w-[680px] px-5 py-12 sm:py-16" aria-live="polite">
        <CircleCheck size={40} className="text-primary" aria-hidden />
        <h1 className="mt-4 font-serif text-4xl">Obrigado pela sua contribuição!</h1>
        <p className="text-lg text-muted">Sua avaliação foi recebida com sucesso. Seu feedback nos ajuda a melhorar continuamente o Index Discovery e a oferecer uma experiência cada vez mais relevante para a comunidade científica.</p>
        <Link to="/jornal" className="btn btn-primary mt-4">Voltar para Hoje</Link>
        <p className="mt-6 text-sm text-muted">Você pode enviar outra avaliação quando quiser, pelo menu do seu perfil.</p>
      </section>
    );
  }

  const required = step <= 4;
  const errId = 'ev-erro';
  return (
    <section className="mx-auto max-w-[720px] px-5 py-10 sm:py-14">
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold">Pergunta {step} de {TOTAL}</span>
        <button type="button" className="ev-link text-primary" onClick={() => (count > 0 ? setAskExit(true) : leave())}>Sair</button>
      </div>
      <div className="ev-progress" role="progressbar" aria-label="Perguntas respondidas" aria-valuemin={0} aria-valuemax={TOTAL} aria-valuenow={count}>
        {Array.from({ length: TOTAL }, (_, i) => <span key={i} className={i + 1 === step ? 'is-current' : answered(a, i + 1) ? 'is-done' : ''} />)}
      </div>

      <fieldset className={`ev-q ${err ? 'has-error' : ''}`} aria-describedby={err ? errId : undefined}>
        <legend className="contents">
          <p className="m-0 mt-8 text-xs"><b className="text-muted">{String(step).padStart(2, '0')}</b> <span className={required ? 'font-semibold text-primary' : 'text-muted'}>{required ? 'Obrigatória' : 'Opcional'}</span></p>
          <h1 ref={headRef} tabIndex={-1} className="mt-2 mb-1 font-serif text-[1.7rem] leading-tight outline-none">{TITLES[step - 1]}</h1>
        </legend>
        {(step === 3) && <p className="m-0 text-sm text-muted">Avalie cada aspecto separadamente.</p>}
        {(step === 4 || step === 6) && <p className="m-0 text-sm text-muted">Marque todas que se aplicam.</p>}

        <div className="mt-4">
          {step === 1 && (
            <div className="grid grid-cols-5 gap-2" role="radiogroup">
              {Q1.map(([v, label, Icon]) => (
                <label key={v} className={`ev-face ${a.q1 === v ? 'is-on' : ''}`}>
                  <input type="radio" name="q1" className="sr-only" checked={a.q1 === v} onChange={() => up({ q1: v })} />
                  <Icon size={28} strokeWidth={1.4} aria-hidden />
                  <b className="text-xs">{v}</b>
                  <span className="text-sm">{label}</span>
                </label>
              ))}
            </div>
          )}
          {step === 2 && <div className="grid gap-2">{Q2.map(([v, l]) => <Choice key={v} type="radio" checked={a.q2 === v} onChange={() => up({ q2: v })}>{l}</Choice>)}</div>}
          {step === 3 && (
            <div className="ev-matrix overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr><th />{Q3COLS.map(([v, n, l]) => <th key={String(v)} scope="col"><b>{n}</b><span>{l}</span></th>)}</tr></thead>
                <tbody>
                  {Q3ROWS.map(([k, label]) => (
                    <tr key={k}>
                      <th scope="row">{label}</th>
                      {Q3COLS.map(([v, , l]) => (
                        <td key={String(v)}>
                          <label className="ev-cell">
                            <input type="radio" name={`q3-${k}`} className="sr-only" checked={a.q3[k] === v} onChange={() => up({ q3: { ...a.q3, [k]: v } })} aria-label={`${label}: ${l}`} />
                            <span aria-hidden className="ev-mark radio">{a.q3[k] === v && <span />}</span>
                          </label>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {step === 4 && (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                {Q4.map(([v, l]) => <Choice key={v} type="checkbox" disabled={a.q4 === 'nenhum'} checked={a.q4 !== 'nenhum' && a.q4.includes(v)} onChange={() => toggle('q4', v)}>{l}</Choice>)}
                <Choice type="checkbox" wide checked={a.q4 === 'nenhum'} onChange={() => up({ q4: a.q4 === 'nenhum' ? [] : 'nenhum' })}>Nenhum, estou satisfeito</Choice>
              </div>
              <p className="m-0 mt-2 text-xs text-muted">Esta opção desmarca as demais.</p>
              {a.q4 !== 'nenhum' && a.q4.includes('outros') && (
                <div className="ev-reveal mt-3">
                  <textarea className="ev-text" rows={2} maxLength={300} aria-label="Outros: descreva" value={a.q4Other} onChange={(e) => up({ q4Other: e.target.value })} />
                  <Counter v={a.q4Other} max={300} />
                </div>
              )}
            </>
          )}
          {step === 5 && (<><textarea className="ev-text" rows={6} maxLength={2000} aria-label="Sua sugestão" value={a.q5} onChange={(e) => up({ q5: e.target.value })} /><Counter v={a.q5} max={2000} /></>)}
          {step === 6 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {Q6.map(([v, l]) => <Choice key={v} type="checkbox" disabled={a.q6 === 'nao_utilizei'} checked={a.q6 !== 'nao_utilizei' && a.q6.includes(v)} onChange={() => toggle('q6', v)}>{l}</Choice>)}
              <Choice type="checkbox" wide checked={a.q6 === 'nao_utilizei'} onChange={() => up({ q6: a.q6 === 'nao_utilizei' ? [] : 'nao_utilizei' })}>Ainda não utilizei essas funcionalidades</Choice>
            </div>
          )}
          {step === 7 && <div className="grid gap-2">{Q7.map(([v, l]) => <Choice key={v} type="radio" checked={a.q7 === v} onChange={() => up({ q7: v })}>{l}</Choice>)}</div>}
          {step === 8 && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Choice type="radio" checked={a.q8 === false} onChange={() => up({ q8: false })}>Não</Choice>
                <Choice type="radio" checked={a.q8 === true} onChange={() => up({ q8: true })}>Sim</Choice>
              </div>
              {a.q8 && (
                <div className="ev-reveal mt-4 border-l border-line pl-4">
                  <label className="text-sm font-semibold" htmlFor="q8d">Descreva o problema</label>
                  <textarea id="q8d" className="ev-text mt-2" rows={4} maxLength={2000} value={a.q8Desc} onChange={(e) => up({ q8Desc: e.target.value })} />
                  <Counter v={a.q8Desc} max={2000} />
                  {a.q8Shot ? (
                    <div className="ev-file mt-2">
                      <span className="ev-file-ico"><ImageIcon size={16} aria-hidden /></span>
                      <span className="min-w-0 flex-1"><b className="block truncate text-sm">{a.q8Shot.filename}</b><span className="text-xs text-muted">{a.q8Shot.mime.split('/')[1]!.toUpperCase()} · {Math.round(a.q8Shot.size / 1024)} KB · anexado</span></span>
                      <button type="button" className="ev-link text-sm text-primary" onClick={() => up({ q8Shot: null })}>Remover</button>
                    </div>
                  ) : (
                    <label className="btn btn-ghost mt-2 cursor-pointer">
                      <ImageIcon size={16} aria-hidden /> Anexar captura de tela (opcional)
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void pickShot(e.target.files?.[0])} />
                    </label>
                  )}
                  {fileErr && <p role="alert" className="m-0 mt-1 text-sm text-danger">{fileErr}</p>}
                  <p className="m-0 mt-3 flex gap-1.5 text-xs text-muted"><b className="text-primary">!</b> Não anexe dados pessoais sensíveis nem informações que identifiquem pacientes (nome, prontuário, exames, rosto).</p>
                </div>
              )}
            </>
          )}
          {step === 9 && <div className="grid gap-2">{Q9.map(([v, l]) => <Choice key={v} type="radio" checked={a.q9 === v} onChange={() => up({ q9: v })}>{l}</Choice>)}</div>}
          {step === 10 && (
            <>
              <div className="ev-nps" role="radiogroup" aria-label="Nota de 0 a 10">
                {Array.from({ length: 11 }, (_, n) => (
                  <label key={n} className={a.q10 === n ? 'is-on' : ''}>
                    <input type="radio" name="q10" className="sr-only" checked={a.q10 === n} onChange={() => up({ q10: n })} />{n}
                  </label>
                ))}
              </div>
              <div className="mt-1 flex justify-between text-xs text-muted"><span>0 · Nada provável</span><span>10 · Extremamente provável</span></div>
              <div className="mt-6"><Choice type="checkbox" checked={a.anonymous} onChange={() => up({ anonymous: !a.anonymous })}>Desejo enviar minha avaliação anonimamente.</Choice></div>
              <p className="mt-6 text-sm text-muted">Suas respostas são usadas só para melhorar o Index Discovery. No envio anônimo, nome e e-mail não ficam ligados à avaliação. Capturas de tela são apagadas após a análise do problema.</p>
            </>
          )}
        </div>
        {err && <p id={errId} role="alert" className="m-0 mt-3 flex items-center gap-1.5 text-sm text-danger"><AlertCircle size={16} aria-hidden />{err}</p>}
      </fieldset>

      {send.isError && (
        <div role="alert" className="mt-6 rounded border border-danger bg-danger-soft p-4 text-sm">
          <b className="block text-danger">Não foi possível enviar sua avaliação</b>
          Suas respostas continuam aqui. Verifique sua conexão e tente de novo. Se o erro continuar, escreva para o <Link to="/ajuda" className="text-primary">Suporte</Link>.
        </div>
      )}

      <div className="mt-8 flex items-center gap-3 border-t border-line pt-6">
        <button type="button" className="btn btn-ghost min-w-32 sm:min-w-40" disabled={step === 1} onClick={() => { setStep(step - 1); setErr(null); }}>Voltar</button>
        <span className="flex-1" />
        {!required && <button type="button" className="ev-link text-sm text-muted" onClick={skip} disabled={send.isPending}>Pular pergunta</button>}
        <button type="button" className="btn btn-primary min-w-32 sm:min-w-40" onClick={next} disabled={send.isPending}>
          {send.isPending ? <><Loader2 size={16} className="animate-spin" aria-hidden /> Enviando…</> : step === TOTAL ? (send.isError ? 'Tentar de novo' : 'Enviar avaliação') : 'Próxima'}
        </button>
      </div>

      <dialog ref={dlg} className="ev-dialog" aria-labelledby="ev-sair" onCancel={(e) => { e.preventDefault(); stay(); }}>
        <h2 id="ev-sair" className="m-0 font-serif text-xl">Sair sem enviar a avaliação?</h2>
        <p className="text-sm text-muted">Você respondeu {count} de {TOTAL} perguntas. Se sair agora, essas respostas serão descartadas. Sua leitura e o Modo Interativo continuam de onde parou.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={leave}>Sair sem enviar</button>
          <button type="button" className="btn btn-primary" onClick={stay} autoFocus>Continuar avaliação</button>
        </div>
      </dialog>
    </section>
  );
}
