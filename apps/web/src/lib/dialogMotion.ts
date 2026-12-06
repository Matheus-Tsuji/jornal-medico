// Animação de saída e arrastar para fechar em todos os <dialog> com .modal-pop ou .sheet, sem mexer em cada componente.
// close() vira: marca .is-closing, espera a animação e só então fecha. Esc passa pelo mesmo caminho.
const ANIMATED = '.modal-pop, .sheet';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function installDialogMotion() {
  const proto = HTMLDialogElement.prototype;
  const nativeClose = proto.close;
  proto.close = function (this: HTMLDialogElement, rv?: string) {
    if (!this.open || !this.matches(ANIMATED) || reduced() || this.classList.contains('is-closing')) return nativeClose.call(this, rv);
    this.classList.add('is-closing');
    const done = () => { this.classList.remove('is-closing'); this.style.transform = ''; nativeClose.call(this, rv); };
    const t = setTimeout(done, 400); // garantia se a animação não disparar
    this.addEventListener('animationend', () => { clearTimeout(t); done(); }, { once: true });
  };
  document.addEventListener('cancel', (e) => {
    const d = e.target;
    if (d instanceof HTMLDialogElement && d.matches(ANIMATED)) { e.preventDefault(); d.close(); }
  }, true);

  // Alça (.sheet-grip): arrasta para a direita (computador) ou para baixo (celular); passou de 30% fecha, senão volta.
  document.addEventListener('pointerdown', (e) => {
    const grip = (e.target as Element | null)?.closest?.('.sheet-grip');
    const d = grip?.closest('dialog');
    if (!grip || !d) return;
    const down = matchMedia('(max-width: 767px)').matches;
    const start = down ? e.clientY : e.clientX;
    const size = down ? d.offsetHeight : d.offsetWidth;
    let delta = 0;
    (grip as HTMLElement).setPointerCapture(e.pointerId);
    d.style.transition = 'none';
    const move = (ev: PointerEvent) => {
      delta = Math.max(0, (down ? ev.clientY : ev.clientX) - start);
      d.style.transform = down ? `translateY(${delta}px)` : `translateX(${delta}px)`;
    };
    const up = () => {
      grip.removeEventListener('pointermove', move as EventListener);
      d.style.transition = 'transform .25s cubic-bezier(0.32, 0.72, 0, 1)';
      if (delta > size * 0.3) { d.style.transform = down ? 'translateY(100%)' : 'translateX(100%)'; setTimeout(() => { d.classList.add('is-closing'); nativeClose.call(d); d.classList.remove('is-closing'); d.style.transform = ''; d.style.transition = ''; }, 250); }
      else { d.style.transform = ''; setTimeout(() => { d.style.transition = ''; }, 260); }
    };
    grip.addEventListener('pointermove', move as EventListener);
    grip.addEventListener('pointerup', up, { once: true });
    grip.addEventListener('pointercancel', up, { once: true });
  });
}
