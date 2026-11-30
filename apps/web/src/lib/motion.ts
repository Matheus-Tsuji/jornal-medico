// Movimento do site com GSAP: blocos e cartões entram suavemente quando aparecem na tela (em cascata),
// inclusive o que chega depois (dados carregados, troca de seção). Desligado com "reduzir movimento".
import { gsap } from 'gsap';

const REVEAL = [
  'main article[aria-labelledby^="h-"]', 'main figure', 'main table', 'main .pf-card', 'main .pf-tile', 'main .congress-card', 'main .topic-card',
  'main section.rounded-lg', 'main .rounded-lg.border', 'main details', 'main [role="radiogroup"] > *', 'main li.border-t',
].join(',');

export function startSiteMotion(root: HTMLElement): () => void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  let queue: Element[] = [];
  let timer = 0;
  const flush = () => {
    timer = 0;
    const batch = queue.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    queue = [];
    // Anima A PARTIR de escondido só quando já está na tela: nada fica invisível se o aviso de visibilidade não vier.
    gsap.from(batch, { opacity: 0, y: 18, duration: 0.6, ease: 'power3.out', stagger: 0.06, clearProps: 'transform,opacity' });
  };
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      queue.push(e.target);
    }
    if (queue.length && !timer) timer = window.setTimeout(flush, 16);
  }, { rootMargin: '0px 0px -6% 0px' });
  const scan = (node: ParentNode) => {
    node.querySelectorAll<HTMLElement>(REVEAL).forEach((el) => {
      if (el.dataset.reveal) return;
      el.dataset.reveal = '1';
      // Um bloco dentro de outro que já anima não anima de novo (evita "pulo duplo").
      if (el.parentElement?.closest('[data-reveal]')) return;
      // Só o que ainda está abaixo da tela anima ao rolar; o que já está à vista não pisca nem some.
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) return;
      io.observe(el);
    });
  };
  scan(root);
  const mo = new MutationObserver((muts) => { for (const m of muts) m.addedNodes.forEach((n) => { if (n instanceof HTMLElement) scan(n.parentElement ?? n); }); });
  mo.observe(root, { childList: true, subtree: true });
  return () => { mo.disconnect(); io.disconnect(); if (timer) clearTimeout(timer); };
}
