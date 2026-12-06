// Convite de assinatura para quem está no Grátis (Figma 14 · "15.1 Faixa fixa" no feed e "15.2 Painel sobre o artigo").
// Aparece depois de um tempo na página ou ao rolar até a metade; "Fechar"/"Voltar" esconde até o fim da sessão.
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useMe } from '../lib/api';

/** DESLIGADO por pedido do Matheus (2026-12-06): ligar trocando para true quando ele pedir. */
export const SUBSCRIPTION_PROMPT_ON = false;
const DELAY_MS = 45_000;
const KEY = 'jm:convite-pro-fechado';

export default function SubscriptionPrompt() {
  const me = useMe();
  const { pathname } = useLocation();
  const [show, setShow] = useState(false);
  const onArticle = pathname.startsWith('/artigos/');
  const eligible = SUBSCRIPTION_PROMPT_ON && !me.isLoading && !me.data?.entitled && (pathname === '/jornal' || onArticle);

  useEffect(() => {
    setShow(false);
    if (!eligible) return;
    try { if (sessionStorage.getItem(KEY)) return; } catch { /* sem storage: segue */ }
    const open = () => setShow(true);
    const t = setTimeout(open, DELAY_MS);
    const onScroll = () => {
      const half = (document.documentElement.scrollHeight - innerHeight) / 2;
      if (scrollY >= half) open();
    };
    addEventListener('scroll', onScroll, { passive: true });
    return () => { clearTimeout(t); removeEventListener('scroll', onScroll); };
  }, [eligible, pathname]);

  if (!eligible || !show) return null;
  const close = () => { setShow(false); try { sessionStorage.setItem(KEY, '1'); } catch { /* ok */ } };
  const guest = !me.data || me.data.isGuest;

  if (onArticle) {
    return (
      <div role="dialog" aria-labelledby="convite-titulo" className="fixed inset-x-0 bottom-0 z-40 max-md:pb-16">
        <div className="h-24 bg-gradient-to-b from-transparent to-[var(--color-paper)]" aria-hidden />
        <div className="bg-[#fbf8f1] shadow-[0_-8px_24px_rgb(0_0_0/0.08)]">
          <div className="mx-auto grid max-w-3xl gap-3 px-4 pt-4 pb-6 text-center">
            <div className="flex justify-between text-xs">
              {guest ? <Link to="/entrar" className="font-semibold text-primary no-underline">Já é assinante? Entrar</Link> : <span />}
              <button type="button" onClick={close} className="bg-transparent text-muted">Voltar</button>
            </div>
            <h2 id="convite-titulo" className="m-0 font-serif text-3xl font-semibold">Continue sua leitura no INDI</h2>
            <p className="m-0 text-sm text-muted">Você atingiu o limite de leitura do plano gratuito. Assine para continuar.</p>
            <p className="m-0 font-serif text-4xl font-semibold text-primary">R$ 29,90 <span className="font-sans text-sm font-normal text-muted">/mês</span></p>
            <Link to="/assinatura" className="btn btn-primary mx-auto w-full max-w-xs no-underline">Assinar por R$ 29,90/mês</Link>
            <button type="button" onClick={close} className="bg-transparent text-xs font-semibold text-primary">Continuar no gratuito</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div role="dialog" aria-labelledby="convite-titulo" className="fixed inset-x-0 bottom-0 z-40 bg-[#7a1e2c] text-white max-md:bottom-16">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-4">
        <div className="grid flex-1 gap-0.5">
          <p id="convite-titulo" className="m-0 font-serif text-lg font-semibold">Sua leitura científica continua aqui.</p>
          <p className="m-0 text-xs text-white/80">Gratuito ou assinatura mensal. Você escolhe.</p>
        </div>
        <p className="m-0 font-serif text-xl font-semibold">R$ 29,90/mês</p>
        <Link to="/assinatura" className="btn border-0 bg-[#fbf8f1] text-[#7a1e2c] no-underline">Assinar o INDI</Link>
        <button type="button" onClick={close} className="bg-transparent text-xs text-white/80">Fechar</button>
      </div>
    </div>
  );
}
