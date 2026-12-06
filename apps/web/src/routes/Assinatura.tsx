// Planos e checkout (Figma FINAL, telas 51 a 58). Só existe o provedor sandbox: nenhuma cobrança real,
// nenhum dado de cartão ou CPF sai do navegador. O valor é sempre calculado no servidor.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Barcode, Check, ChevronDown, ChevronLeft, Copy, CreditCard, Lock, Printer, QrCode, Tag } from 'lucide-react';
import type { Coupon, Plan, SubscriptionDto } from '@jm/contracts';
import { api, ApiError, fmtBRL, fmtDate, useMe } from '../lib/api';
import { ErrorState, Loading } from '../components/ui';
import { IndiLogo } from '../components/Brand';

type PlansResponse = { items: Plan[]; sandbox: boolean; sandboxCompletes: boolean; launchCoupon: Coupon | null };
type Method = 'card' | 'pix' | 'boleto';

const statusLabel: Record<SubscriptionDto['status'], string> = {
  none: 'Sem assinatura', incomplete: 'Pagamento pendente', trialing: 'Em período de teste', active: 'Ativa', past_due: 'Pagamento atrasado (em carência)', canceled: 'Cancelada',
};
const methodLabel: Record<Method, string> = { card: 'Cartão (teste)', pix: 'Pix (teste)', boleto: 'Boleto (teste)' };

// Planos de 2026-12-04 (decisão do Matheus). O servidor aplica cada limite (modules/plan.ts).
const FEATURES: Record<string, string[]> = {
  gratis: ['Feed parcial liberado', 'Ler 5 artigos completos por dia', 'Salvar até 20 artigos', 'Pesquisar'],
  pro: ['Tudo do Grátis', 'Acesso completo à plataforma: congressos, saúde pública e publicações', 'Leitura ilimitada', 'Análise bibliográfica', 'Modo Interativo', 'Marca-texto', 'Salvar artigos sem limite', 'Uppar artigo (em breve)', 'Subir artigo para o perfil (temporariamente inativo)'],
};
const COMPARE: [string, boolean, boolean, boolean][] = [
  ['Feed e manchetes do dia', true, true, true], ['Pesquisar', true, true, true],
  ['Artigos completos (Grátis: 5 por dia)', true, true, true], ['Leitura ilimitada', false, false, true],
  ['Salvar artigos', true, true, true], ['Salvar sem limite (Grátis: até 20)', false, false, true],
  ['Congressos, saúde pública e publicações', false, false, true], ['Análise bibliográfica', false, false, true],
  ['Modo Interativo', false, false, true], ['Marca-texto', false, false, true],
  ['Uppar artigo (em breve)', false, false, true], ['Subir artigo para o perfil (temporariamente inativo)', false, false, true],
];
const FAQ: [string, string][] = [
  ['O preço com o JALECONOVO vai aumentar depois?', 'Não. Quem assina com o cupom de lançamento paga o valor com desconto enquanto a assinatura estiver ativa, sem reajuste.'],
  ['Posso cancelar quando quiser?', 'Sim. Em Assinatura, use “Cancelar renovação”. O acesso continua até o fim do período já pago.'],
  ['Posso trocar de plano depois?', 'Sim, a qualquer momento, em Assinatura. [REGRA DE PROPORCIONALIDADE A DEFINIR].'],
  ['Quais formas de pagamento são aceitas?', '[FORMAS DE PAGAMENTO]. Hoje o checkout funciona só em modo teste, sem cobrança.'],
  ['O plano gratuito pede cartão?', 'Não. Basta criar a conta com e-mail e senha.'],
];

const brl0 = (cents: number) => (cents % 100 === 0 ? `R$ ${cents / 100}` : fmtBRL(cents));
const priceAfter = (p: Plan, c: Coupon | null) => Math.max(0, p.priceCents - (c?.discountCents ?? 0));

function CurrentSubscription() {
  const me = useMe();
  const qc = useQueryClient();
  const sub = useQuery({ queryKey: ['subscription', me.data?.id], enabled: !!me.data && !me.data.isGuest, queryFn: () => api<SubscriptionDto>('/billing/subscription') });
  const cancel = useMutation({ mutationFn: () => api('/billing/cancel', { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['subscription'] }) });
  const s = sub.data;
  if (!s || s.status === 'none' || s.status === 'canceled' || s.status === 'incomplete') return null;
  return (
    <section aria-label="Sua assinatura" className="mt-6 rounded-lg border border-line bg-surface p-5">
      <p className="kicker m-0 text-muted">Sua situação</p>
      <p className="mt-1 mb-0 font-serif text-xl font-semibold">{statusLabel[s.status]}{s.plan ? ` · ${s.plan.name}` : ''}{s.amountCents !== null ? ` · ${fmtBRL(s.amountCents)}/mês` : ''}{s.couponCode ? ` (${s.couponCode})` : ''}</p>
      {s.currentPeriodEnd && <p className="m-0 text-sm text-muted">{s.cancelAtPeriodEnd ? 'Acesso até' : 'Próxima renovação'}: {fmtDate(s.currentPeriodEnd)}{s.cancelAtPeriodEnd ? ' (sem renovação)' : ''}</p>}
      {['active', 'trialing', 'past_due'].includes(s.status) && !s.cancelAtPeriodEnd && (
        <button type="button" className="btn btn-ghost mt-3" onClick={() => cancel.mutate()} disabled={cancel.isPending}>Cancelar renovação</button>
      )}
    </section>
  );
}

export function Assinatura() {
  const me = useMe();
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api<PlansResponse>('/billing/plans') });
  const c = plans.data?.launchCoupon ?? null;
  const bySlug = (s: string) => plans.data?.items.find((p) => p.slug === s);
  const cta = (slug: string, label: string, primary: boolean) => {
    const cls = `btn w-full no-underline ${primary ? 'bg-surface text-primary' : 'btn-primary'}`;
    if (me.data?.isGuest) return <Link to="/entrar" className={cls}>Informar e-mail para assinar</Link>;
    if (!me.data) return <Link to="/entrar" className={cls}>Entrar para assinar</Link>;
    return <Link to={`/assinatura/checkout?plano=${slug}`} className={cls}>{label}</Link>;
  };
  return (
    <div className="mx-auto max-w-5xl px-4 pt-8 pb-16">
      <p className="kicker m-0 text-muted">Assinatura</p>
      <h1 className="mt-1 mb-0 text-4xl font-bold tracking-tight">Escolha o seu plano</h1>
      <p className="mt-2 mb-0 max-w-md font-serif text-muted">Sem anúncios em nenhum plano: o jornal é mantido por quem lê. Comece grátis e assine quando quiser.</p>
      <CurrentSubscription />
      {c && (
        <div className="mt-6 rounded-md border border-primary/40 bg-primary-soft px-4 py-3 text-sm">
          <p className="m-0 flex items-center gap-2 text-primary"><Tag size={15} aria-hidden /><span><strong>Oferta de lançamento:</strong> cupom <strong>{c.code}</strong> já aplicado. {brl0(c.discountCents)} a menos por mês no Pro{c.duration === 'forever' ? ', para sempre' : ''}.</span></p>
          <p className="mt-1 mb-0 text-xs text-muted">Válido para quem assinar até {c.validUntil ? fmtDate(c.validUntil) : '[DATA FINAL DA OFERTA]'}.</p>
        </div>
      )}
      {plans.isLoading && <Loading />}
      {plans.error && <ErrorState error={plans.error} />}

      {plans.data && (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <section className="flex flex-col rounded-lg border border-line bg-surface p-5">
            {/* Mesma estrutura do Pro (faixa, preço riscado e cupom invisíveis) para preço e botão ficarem na mesma altura. */}
            <h2 className="m-0 mt-4 text-xl font-semibold">Gratuito</h2>
            <p className="mt-1 min-h-10 text-sm text-muted">Para conhecer o jornal e ler os destaques do dia.</p>
            <div className="pt-6">
              {c && <p aria-hidden className="invisible m-0 text-xs">—</p>}
              <p className="m-0 font-serif text-3xl font-semibold tnum">R$ 0 <span className="font-sans text-sm font-normal text-muted">para sempre</span></p>
              {c && <span aria-hidden className="chip invisible mt-1">—</span>}
            </div>
            <div className="mt-3" />
            {me.data && !me.data.isGuest ? <span className="btn btn-ghost w-full" aria-disabled>Incluído na sua conta</span> : <Link to="/entrar" className="btn btn-ghost w-full no-underline">Criar conta grátis</Link>}
            <ul className="mt-4 mb-0 grid list-none gap-2 p-0 text-sm">{FEATURES.gratis!.map((f) => <li key={f} className="flex gap-2"><Check size={15} aria-hidden className="mt-0.5 shrink-0 text-primary" />{f}</li>)}</ul>
          </section>
          {(['pro'] as const).map((slug) => {
            const p = bySlug(slug);
            if (!p) return null;
            const hot = true;
            return (
              <section key={slug} className={`relative flex flex-col rounded-lg border p-5 ${hot ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface'}`}>
                {hot && <p className="kicker absolute inset-x-0 -top-px m-0 rounded-t-lg bg-primary-soft py-1 text-center text-[0.65rem] text-primary">Mais escolhido</p>}
                <h2 className={`m-0 text-xl font-semibold ${hot ? 'mt-4' : ''}`}>{p.name}</h2>
                <p className={`mt-1 min-h-10 text-sm ${hot ? 'opacity-85' : 'text-muted'}`}>Análise completa, Modo Interativo e tudo o que o jornal oferece.</p>
                <div className="pt-6">
                  {c && <p className={`m-0 text-xs line-through ${hot ? 'opacity-75' : 'text-muted'}`}>{fmtBRL(p.priceCents)} por mês</p>}
                  <p className="m-0 font-serif text-3xl font-semibold tnum">{fmtBRL(priceAfter(p, c))} <span className="font-sans text-sm font-normal opacity-80">por mês</span></p>
                  {c && <span className={`chip mt-1 ${hot ? '!border-on-primary/40 !text-on-primary' : ''}`}><Tag size={11} aria-hidden /> Cupom {c.code}{c.duration === 'forever' ? ' · para sempre' : ''}</span>}
                </div>
                <div className="mt-3">{cta(slug, `Assinar o ${p.name}`, hot)}</div>
                <ul className="mt-4 mb-0 grid list-none gap-2 p-0 text-sm">{(FEATURES[slug] ?? FEATURES.pro!).map((f) => <li key={f} className="flex gap-2"><Check size={15} aria-hidden className="mt-0.5 shrink-0" />{f}</li>)}</ul>
              </section>
            );
          })}
        </div>
      )}
      {plans.data && (
        <p className="mt-3 text-xs text-muted">Valores mensais em reais. Preço cheio: {[bySlug('pro')].filter(Boolean).map((p) => `${p!.name} ${fmtBRL(p!.priceCents)}`).join(' e ')}.{c ? ` Com o ${c.code}, o valor pago na assinatura vira o seu preço mensal enquanto ela estiver ativa, sem reajuste.` : ''}</p>
      )}

      <h2 className="mt-12 mb-3 text-2xl font-bold">Compare os planos</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-left text-sm">
          <thead><tr className="border-b-2 border-ink bg-surface">
            <th scope="col" className="px-3 py-3 text-xs uppercase">Recurso</th>
            {(['gratis', 'pro'] as const).map((slug) => {
              const pl = bySlug(slug);
              const name = slug === 'gratis' ? 'Gratuito' : pl?.name ?? 'Pro';
              return (
                <th key={slug} scope="col" className={`px-3 py-3 text-center ${slug === 'pro' ? 'bg-primary-soft text-primary' : ''}`}>
                  <span className="block font-serif text-base font-semibold">{name}</span>
                  <span className="block text-xs font-normal text-muted tnum">
                    {slug === 'gratis' ? 'R$ 0' : pl ? <>{c && <s className="mr-1">{fmtBRL(pl.priceCents)}</s>}{fmtBRL(priceAfter(pl, c))}/mês</> : null}
                  </span>
                </th>
              );
            })}
          </tr></thead>
          <tbody>{COMPARE.map(([r, g, , pr]) => [r, g, pr] as const).map(([r, ...v]) => <tr key={r} className="border-b border-line"><th scope="row" className="px-3 py-3 font-normal">{r}</th>{v.map((ok, i) => <td key={i} className={`py-3 text-center ${i === 1 ? 'bg-primary-soft' : ''}`}>{ok ? <Check size={15} className="inline text-primary" aria-label="Incluído" /> : <span className="text-muted" aria-label="Não incluído">—</span>}</td>)}</tr>)}</tbody>
        </table>
      </div>

      <h2 className="mt-12 mb-3 text-2xl font-bold">Perguntas sobre os planos</h2>
      <div className="max-w-2xl border-t border-line">
        {FAQ.map(([q, a]) => (
          <details key={q} className="group border-b border-line">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold">{q}<ChevronDown size={16} aria-hidden className="text-muted transition-transform group-open:rotate-180" /></summary>
            <p className="mt-0 mb-3 text-sm text-muted">{a}</p>
          </details>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">Outra dúvida? <Link to="/ajuda/solicitacao?tipo=duvida&assunto=assinatura" className="link">Fale com o suporte</Link>.</p>
    </div>
  );
}

/** Desenho decorativo no lugar do QR do Pix: NÃO é um QR válido (modo teste). */
function FakeQr() {
  const cells = Array.from({ length: 21 * 21 }, (_, i) => ((i * 2654435761) >>> 0) % 7 < 3);
  return (
    <svg viewBox="0 0 21 21" className="size-36 rounded border border-line bg-white p-1" role="img" aria-label="Imagem ilustrativa de QR Code de teste, sem validade">
      {cells.map((on, i) => on && <rect key={i} x={i % 21} y={Math.floor(i / 21)} width={1} height={1} fill="#1c1a17" />)}
      {[[0, 0], [14, 0], [0, 14]].map(([x, y]) => <rect key={`${x}${y}`} x={x! + 0.5} y={y! + 0.5} width={6} height={6} fill="none" stroke="#1c1a17" strokeWidth={1} />)}
    </svg>
  );
}

function Countdown({ minutes }: { minutes: number }) {
  const [left, setLeft] = useState(minutes * 60);
  useEffect(() => { const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000); return () => clearInterval(t); }, []);
  return <span className="tnum">{String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}</span>;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return <button type="button" className="btn btn-ghost !min-h-10 text-sm" onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); } catch { /* sem permissão */ } }}><Copy size={15} aria-hidden /> {ok ? 'Copiado' : label}</button>;
}

const TEST_PIX = 'PIX-DE-TESTE-SEM-VALOR-NENHUMA-COBRANCA';
const TEST_LINE = '00000.00000 00000.000000 00000.000000 0 00000000000000';

export function Checkout() {
  const [sp, setSp] = useSearchParams();
  const me = useMe();
  const nav = useNavigate();
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api<PlansResponse>('/billing/plans') });
  const slug = 'pro';
  const method = (['card', 'pix', 'boleto'].includes(sp.get('metodo') ?? '') ? sp.get('metodo') : 'card') as Method;
  const [noCoupon, setNoCoupon] = useState(false);
  const [save, setSave] = useState(false);
  const plan = plans.data?.items.find((p) => p.slug === slug);
  const other = undefined as PlansResponse['items'][number] | undefined;
  const coupon = noCoupon ? null : plans.data?.launchCoupon ?? null;
  const total = plan ? priceAfter(plan, coupon) : 0;
  const pay = useMutation({
    mutationFn: async () => {
      const co = await api<{ externalId: string }>('/billing/checkout', { method: 'POST', body: { planId: plan!.id, method, coupon: coupon?.code ?? null } });
      await api('/billing/sandbox/complete', { method: 'POST', body: { subscription: co.externalId, outcome: 'approved' } });
    },
    onSuccess: async () => { await qc.invalidateQueries(); nav('/assinatura/confirmada'); },
  });
  const go = (k: string, v: string) => setSp((p) => { p.set(k, v); return p; }, { replace: true });
  if (plans.isLoading || me.isLoading) return <div className="mx-auto max-w-5xl px-4"><Loading /></div>;
  if (plans.error) return <ErrorState error={plans.error} />;
  if (!me.data || me.data.isGuest) return <div className="mx-auto max-w-xl px-4 py-16"><h1 className="font-serif text-3xl">Assinar</h1><p>Para assinar, <Link to="/entrar" className="link">entre ou crie a conta com e-mail</Link>: precisamos dele para recibos e para recuperar a conta.</p></div>;
  if (!plan) return <ErrorState error={new ApiError(404, 'plan_not_found', 'Plano indisponível.')} />;
  const canComplete = !!plans.data?.sandboxCompletes;
  const ctaLabel = method === 'card' ? `Assinar o ${plan.name} · ${fmtBRL(total)}/mês` : method === 'pix' ? 'Já fiz o pagamento por Pix' : `Baixar boleto · ${fmtBRL(total)}`;
  const tabs: [Method, string, typeof CreditCard][] = [['card', 'Cartão', CreditCard], ['pix', 'Pix', QrCode], ['boleto', 'Boleto', Barcode]];
  const today = new Date();
  const due = new Date(today.getTime() + 3 * 86_400_000);
  return (
    <div className="min-h-dvh bg-surface lg:bg-[linear-gradient(to_right,var(--color-paper)_50%,var(--color-surface)_50%)]">
     <div className="mx-auto grid max-w-[1152px] lg:min-h-dvh lg:grid-cols-2">
      <section className="bg-paper px-4 py-8 lg:py-12 lg:pr-14">
        <div className="grid max-w-[484px] gap-6 max-lg:mx-auto lg:sticky lg:top-12">
          <Link to="/assinatura" className="inline-flex w-fit items-center gap-2 text-ink no-underline" aria-label="Voltar para os planos"><ChevronLeft size={18} aria-hidden /><IndiLogo height={34} /></Link>
          <div className="grid gap-1.5">
            <p className="m-0 text-[15px] text-muted">Assinar o plano {plan.name}</p>
            <p className="m-0 font-serif text-5xl leading-none font-bold tnum">{fmtBRL(total)} <span className="font-sans text-[15px] font-normal text-muted">por mês{coupon?.duration === 'forever' ? ', para sempre' : ''}</span></p>
            {coupon && <p className="m-0 text-sm text-muted"><span className="line-through">{fmtBRL(plan.priceCents)}</span> · preço de lançamento com {coupon.code}</p>}
          </div>
          <div className="grid gap-3.5 rounded-lg border border-line bg-surface p-5">
            <div className="flex justify-between gap-3">
              <div><p className="m-0 font-semibold">Index Discovery {plan.name}</p><p className="m-0 text-sm text-muted">Cobrança mensal · renovação automática</p></div>
              <p className="m-0 font-semibold whitespace-nowrap tnum">{fmtBRL(plan.priceCents)}</p>
            </div>
            <ul className="m-0 grid list-none gap-2 p-0 text-sm">{(FEATURES[slug] ?? FEATURES.pro!).slice(0, 4).map((f) => <li key={f} className="flex gap-2"><Check size={16} aria-hidden className="mt-0.5 shrink-0 text-primary" />{f}</li>)}</ul>
            {other && <button type="button" className="link w-fit text-sm" onClick={() => go('plano', other.slug)}>Trocar para o {other.name} ({fmtBRL(priceAfter(other, coupon))}/mês)</button>}
          </div>
          <div className="grid gap-2.5">
          {plans.data?.launchCoupon && (
            <div className={`flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed px-3 py-2.5 text-[13px] ${coupon ? 'border-primary bg-primary-soft' : 'border-line'}`}>
              {coupon ? <><span className="inline-flex items-center gap-2 text-sm font-bold text-primary"><Tag size={14} aria-hidden />{coupon.code} aplicado</span><span className="text-muted">−{fmtBRL(coupon.discountCents)} por mês{coupon.duration === 'forever' ? ', para sempre' : ''} · <button type="button" className="link" onClick={() => setNoCoupon(true)}>Remover</button></span></>
                : <><span className="inline-flex items-center gap-2 text-muted"><Tag size={14} aria-hidden className="text-primary" />Cupom {plans.data.launchCoupon.code} removido</span><button type="button" className="link" onClick={() => setNoCoupon(false)}>Aplicar de novo</button></>}
            </div>
          )}
          <dl className="m-0 grid grid-cols-[1fr_auto] gap-y-2 text-[15px]">
            <dt className="border-t border-line pt-3">Subtotal</dt><dd className="m-0 border-t border-line pt-3 text-right tnum">{fmtBRL(plan.priceCents)}</dd>
            {coupon && <><dt className="font-semibold text-primary">Cupom {coupon.code}</dt><dd className="m-0 text-right font-semibold text-primary tnum">−{fmtBRL(coupon.discountCents)}</dd></>}
            <dt className="text-muted">Impostos</dt><dd className="m-0 text-right text-muted">[INCLUSOS NO PREÇO]</dd>
            <dt className="border-t border-line pt-3 text-[17px] font-bold">Total a pagar hoje</dt><dd className="m-0 border-t border-line pt-3 text-right text-[17px] font-bold tnum">{fmtBRL(total)}</dd>
          </dl>
          <p className="m-0 text-[13px] leading-relaxed text-muted">Próxima cobrança: {fmtBRL(total)} em {fmtDate(new Date(today.getTime() + 30 * 86_400_000).toISOString())}.{coupon?.duration === 'forever' ? ' Este passa a ser o seu preço mensal enquanto a assinatura estiver ativa, sem reajuste.' : ''} Cancele a renovação quando quiser, em Assinatura.</p>
          </div>
        </div>
      </section>

      <section className="border-line bg-surface px-4 py-8 lg:border-l lg:py-12">
        <div className="mx-auto grid max-w-[440px] gap-[22px]">
          <div className="grid gap-3">
            <h1 className="m-0 text-2xl font-semibold tracking-tight">Dados de contato</h1>
            <label className="grid gap-1.5 text-sm font-semibold">E-mail<input className="input font-normal" value={me.data.email} readOnly /></label>
          </div>
          <div className="grid gap-3">
            <h2 className="m-0 text-xl font-semibold tracking-tight">Forma de pagamento</h2>
            <div role="radiogroup" aria-label="Forma de pagamento" className="grid grid-cols-3 gap-2">
              {tabs.map(([k, l, Icon]) => (
                <button key={k} type="button" role="radio" aria-checked={method === k} onClick={() => go('metodo', k)} className={`grid justify-items-start gap-1 rounded-md px-3.5 py-3 text-sm font-semibold ${method === k ? 'border-2 border-primary bg-primary-soft text-primary' : 'border border-line bg-surface'}`}><Icon size={18} aria-hidden />{l}</button>
              ))}
            </div>

          {method === 'card' && (
            <fieldset disabled className="m-0 grid gap-3 border-0 p-0">
              <div className="grid gap-1.5">
                <legend className="float-left text-sm font-semibold">Dados do cartão</legend>
                <div className="clear-both overflow-hidden rounded border border-line">
                  <input className="input !rounded-none !border-0 !border-b !border-line" placeholder="1234 1234 1234 1234" aria-label="Número do cartão" />
                  <div className="grid grid-cols-2"><input className="input !rounded-none !border-0 !border-r !border-line" placeholder="MM / AA" aria-label="Validade" /><input className="input !rounded-none !border-0" placeholder="CVC" aria-label="CVC" /></div>
                </div>
              </div>
              <label className="grid gap-1.5 text-sm font-semibold">Nome no cartão<input className="input" /></label>
              <div className="grid grid-cols-2 gap-3"><label className="grid gap-1.5 text-sm font-semibold">CPF<input className="input font-normal" placeholder="000.000.000-00" /></label><label className="grid gap-1.5 text-sm font-semibold">País<select className="input font-normal"><option>Brasil</option></select></label></div>
            </fieldset>
          )}
          {method === 'pix' && (
            <div className="rounded-lg border border-line bg-surface p-4">
              <div className="flex items-center justify-between"><p className="kicker m-0 text-primary">Pague com Pix</p><span className="chip chip-demo">QR de teste · sem cobrança</span></div>
              <div className="mt-3 flex flex-wrap items-start gap-4">
                <FakeQr />
                <div>
                  <p className="m-0 font-serif text-3xl font-semibold tnum">{fmtBRL(total)}</p>
                  <p className="m-0 text-xs text-muted">Pagamento único da 1ª mensalidade do plano {plan.name}</p>
                  <p className="mt-2 mb-0 text-sm text-warning">Expira em <Countdown minutes={30} /></p>
                  <p className="m-0 text-xs text-muted">Aguardando pagamento…</p>
                </div>
              </div>
              <ol className="mt-3 mb-0 grid gap-1 pl-5 text-sm"><li>Abra o app do seu banco e escolha <strong>Pix</strong>.</li><li>Toque em <strong>Pagar com QR code</strong> e aponte a câmera.</li><li>Confira o valor e confirme. A assinatura é liberada na hora.</li></ol>
              <p className="mt-3 mb-1 text-sm font-semibold">Ou use o Pix copia e cola</p>
              <div className="flex gap-2"><input className="input text-xs" value={TEST_PIX} readOnly aria-label="Código Pix de teste" /><CopyButton text={TEST_PIX} label="Copiar código" /></div>
            </div>
          )}
          {method === 'boleto' && (
            <>
              <fieldset disabled className="m-0 grid gap-3 border-0 p-0">
                <label className="grid gap-1 text-sm font-semibold">Nome completo do pagador<input className="input" /></label>
                <div className="grid grid-cols-2 gap-2"><label className="grid gap-1 text-sm font-semibold">CPF<input className="input" placeholder="000.000.000-00" /></label><label className="grid gap-1 text-sm font-semibold">País<select className="input"><option>Brasil</option></select></label></div>
                <p className="m-0 text-xs text-muted">No modo teste os campos ficam bloqueados: nenhum CPF é pedido.</p>
              </fieldset>
              <div className="rounded-lg border border-line bg-surface p-4 text-sm print:border-0">
                <div className="flex items-center justify-between"><p className="kicker m-0 text-primary">Boleto bancário</p><span className="chip chip-demo">Boleto de teste · sem validade</span></div>
                <div className="mt-2 flex justify-between border-b-2 border-ink pb-1"><span className="font-serif text-lg font-semibold">[BANCO] 999-9</span><span className="text-xs text-muted">Recibo do pagador</span></div>
                <p className="kicker mt-3 mb-0 text-muted">Linha digitável</p>
                <p className="m-0 font-mono text-sm break-all">{TEST_LINE}</p>
                <div className="mt-2 flex flex-wrap gap-2"><CopyButton text={TEST_LINE} label="Copiar linha digitável" /><button type="button" className="btn btn-ghost !min-h-10 text-sm" onClick={() => window.print()}><Printer size={15} aria-hidden /> Imprimir</button></div>
                <dl className="mt-3 grid grid-cols-[9rem_1fr] gap-y-1.5 border-t border-line pt-3">
                  <dt className="text-muted">Beneficiário</dt><dd className="m-0">[RAZÃO SOCIAL] · CNPJ [CNPJ]</dd>
                  <dt className="text-muted">Data do documento</dt><dd className="m-0">{fmtDate(today.toISOString())}</dd>
                  <dt className="text-muted">Vencimento</dt><dd className="m-0 font-semibold">{fmtDate(due.toISOString())}</dd>
                  <dt className="text-muted">Valor do documento</dt><dd className="m-0 font-semibold tnum">{fmtBRL(total)}</dd>
                  <dt className="text-muted">Instruções</dt><dd className="m-0">Não receber após o vencimento.{coupon ? ` Cupom ${coupon.code} já considerado no valor.` : ''} Pagamento sujeito a compensação em [PRAZO DE COMPENSAÇÃO] dias úteis.</dd>
                </dl>
                <svg viewBox="0 0 120 14" className="mt-3 block h-12 w-full" role="img" aria-label="Código de barras ilustrativo, sem validade">{Array.from({ length: 60 }, (_, i) => <rect key={i} x={i * 2} y={0} width={(i * 7) % 3 === 0 ? 1.4 : 0.6} height={14} fill="currentColor" />)}</svg>
              </div>
            </>
          )}

          <p className="m-0 text-[13px] leading-relaxed text-muted">No Pix, o código vale por [PRAZO DO PIX] e a assinatura começa assim que o pagamento é confirmado. No boleto, a liberação leva até [PRAZO DE COMPENSAÇÃO] dias úteis.</p>
          </div>
          <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} disabled className="mt-1 size-4" /> Salvar meus dados de pagamento para as próximas cobranças</label>
          {pay.isError && <p role="alert" className="m-0 text-sm text-danger">{pay.error instanceof ApiError ? pay.error.message : 'Não foi possível concluir.'}</p>}
          <button type="button" className="btn btn-primary !min-h-[52px] rounded-lg text-base" disabled={!canComplete || pay.isPending} onClick={() => pay.mutate()}>{pay.isPending ? 'Processando…' : ctaLabel}</button>
          <p className="m-0 text-xs leading-relaxed text-muted">Ao assinar, você autoriza a cobrança mensal de {fmtBRL(total)} até cancelar a renovação, conforme os <Link to="/privacidade" className="link">Termos de uso</Link> e a <Link to="/privacidade" className="link">Política de privacidade</Link>.</p>
          <p className="m-0 flex items-start gap-1.5 text-xs leading-relaxed text-muted"><Lock size={13} aria-hidden className="mt-0.5 shrink-0" /><span>Pagamento seguro processado por [GATEWAY DE PAGAMENTO]. Não guardamos os dados do cartão. · <Link to="/ajuda/solicitacao?tipo=duvida&assunto=assinatura" className="link">Ajuda</Link></span></p>
          {/* Aviso discreto (o Figma não tem a faixa): sem gateway contratado, nada é cobrado e os campos ficam bloqueados. */}
          <p className="m-0 text-xs text-warning"><strong>Modo teste:</strong> nenhuma cobrança real; não digite dados de cartão.{!canComplete && ' Neste ambiente o pagamento de teste não pode ser concluído.'}</p>
        </div>
      </section>
     </div>
    </div>
  );
}

export function AssinaturaConfirmada() {
  const me = useMe();
  const sub = useQuery({ queryKey: ['subscription', me.data?.id], enabled: !!me.data, queryFn: () => api<SubscriptionDto>('/billing/subscription') });
  if (sub.isLoading || me.isLoading) return <div className="mx-auto max-w-3xl px-4"><Loading /></div>;
  const s = sub.data;
  if (!s || !['active', 'trialing'].includes(s.status)) return <div className="mx-auto max-w-3xl px-4 py-12"><h1 className="font-serif text-3xl">Nenhuma assinatura ativa</h1><Link to="/assinatura" className="link">Ver planos</Link></div>;
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <span className="mb-5 block h-0.5 w-8 bg-primary" aria-hidden />
      <h1 className="m-0 flex items-center gap-3 text-3xl font-semibold"><span className="grid size-12 place-items-center rounded-full bg-primary-soft text-primary"><Check size={22} aria-hidden /></span>Assinatura confirmada</h1>
      <p className="mt-4 font-serif">Bem-vindo ao plano {s.plan?.name}. A análise completa e todas as seções já estão liberadas.</p>
      <dl className="mt-4 grid max-w-xl grid-cols-[9rem_1fr] gap-y-2 rounded-lg border border-line bg-surface p-4 text-sm">
        <dt className="text-muted">Plano</dt><dd className="m-0 text-right"><strong>{s.plan?.name} · {s.amountCents !== null ? `${fmtBRL(s.amountCents)}/mês` : ''}</strong>{s.couponCode ? ` (${s.couponCode}, sem reajuste)` : ''}</dd>
        <dt className="text-muted">Pago com</dt><dd className="m-0 text-right">{s.paymentMethod ? methodLabel[s.paymentMethod] : '—'}</dd>
        <dt className="text-muted">Próxima cobrança</dt><dd className="m-0 text-right">{s.currentPeriodEnd ? fmtDate(s.currentPeriodEnd) : '—'}</dd>
        <dt className="text-muted">Recibo</dt><dd className="m-0 text-right">não emitido no modo teste</dd>
      </dl>
      <div className="mt-6 flex flex-wrap gap-2"><Link to="/jornal" className="btn btn-primary no-underline">Ler a edição de hoje</Link><Link to="/assinatura" className="btn btn-ghost no-underline">Gerenciar assinatura</Link></div>
      <p className="mt-4 text-xs text-muted">Problema com o pagamento? <Link to="/ajuda/solicitacao?tipo=pedido&assunto=assinatura" className="link">Fale com o suporte</Link>.</p>
    </div>
  );
}
