// Popup "Atualização editorial" (Figma FINAL, "Atualização editorial · estados de publicação"): aparece ao abrir
// um conteúdo que mudou depois de entrar no Indi (retratado, nova versão…). Uma vez por sessão para cada versão.
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';

export interface NoticeContent {
  /** Chave da versão: muda quando surge outra atualização, para o aviso voltar. */
  id: string;
  context: string;
  title: string;
  lead: string;
  status: string;
  document: string;
}

export function EditorialNotice({ notice, force = false, onClose }: { notice: NoticeContent | null; force?: boolean; onClose?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!notice) return;
    const key = `jm-aviso:${notice.id}`;
    try { if (!force && sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch { /* sem storage: mostra sempre */ }
    ref.current?.showModal();
  }, [notice, force]);
  if (!notice) return null;
  return (
    <dialog ref={ref} aria-labelledby="aviso-titulo" className="editorial-notice" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <p className="editorial-notice-context m-0 mb-3 text-sm font-medium">INDI / {notice.context}</p>
      <div className="rounded-xl bg-surface p-6 text-ink shadow-xl md:p-7">
        <p className="kicker m-0 flex items-center gap-2 text-danger"><AlertTriangle size={14} aria-hidden /> Atualização editorial</p>
        <h2 id="aviso-titulo" className="mt-3 mb-0 text-2xl font-semibold tracking-tight md:text-3xl">{notice.title}</h2>
        <p className="mt-2 mb-0">{notice.lead}</p>
        <dl className="mt-5 grid grid-cols-[8.5rem_1fr] gap-x-4 gap-y-3 border-t border-line pt-4 text-sm">
          <dt className="font-semibold">Situação</dt><dd className="m-0">{notice.status}</dd>
          <dt className="font-semibold">Documento associado</dt><dd className="m-0">{notice.document}</dd>
          <dt className="font-semibold">Histórico</dt><dd className="m-0">O registro anterior fica disponível para consulta com o aviso da atualização.</dd>
        </dl>
        <form method="dialog" className="mt-6 flex justify-end"><button className="btn btn-primary" autoFocus>Entendi</button></form>
      </div>
    </dialog>
  );
}

/** Selo + botão que abre o aviso (listas de congressos e de legislação). */
export function NoticeChip({ notice, label }: { notice: NoticeContent; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="chip chip-danger" onClick={() => setOpen(true)}><AlertTriangle size={12} aria-hidden /> {label} · ver aviso</button>
      {open && <EditorialNotice notice={notice} force onClose={() => setOpen(false)} />}
    </>
  );
}

export interface SequenceNotice { id: string; tag: string; title: string; lead: string; status: string; link: string | null }

/** Sequência de avisos (Figma canvas 14 · "Sequência editorial"): retratação e correções, do mais recente ao histórico.
 *  Setas e pontos para navegar; "Concluir avisos" no último. Uma vez por sessão para o mesmo conjunto. */
export function NoticeSequence({ items }: { items: SequenceNotice[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(0);
  const key = items.map((x) => x.id).join('|');
  useEffect(() => {
    if (!items.length) return;
    try { if (sessionStorage.getItem(`jm-avisos:${key}`)) return; sessionStorage.setItem(`jm-avisos:${key}`, '1'); } catch { /* sem storage: mostra */ }
    ref.current?.showModal();
  }, [key, items.length]);
  if (!items.length) return null;
  const n = items[i]!;
  const last = i === items.length - 1;
  const arrow = 'absolute top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface text-ink shadow-md hover:text-primary';
  return (
    <dialog ref={ref} aria-labelledby="seq-titulo" className="modal-pop m-auto w-[min(28rem,calc(100%-2rem))] overflow-visible rounded-xl border-0 bg-transparent p-0 backdrop:bg-black/50" onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <div className="relative">
        {i > 0 && <button type="button" aria-label="Aviso anterior" className={`${arrow} -left-5`} onClick={() => setI(i - 1)}><ChevronLeft size={18} aria-hidden /></button>}
        {!last && <button type="button" aria-label="Próximo aviso" className={`${arrow} -right-5`} onClick={() => setI(i + 1)}><ChevronRight size={18} aria-hidden /></button>}
        <div className="rounded-xl bg-surface p-6 text-ink shadow-xl" aria-live="polite">
          <p className="m-0 text-xs font-semibold tracking-wide text-primary uppercase">Aviso {i + 1} de {items.length} · {n.tag}</p>
          <h2 id="seq-titulo" className="mt-3 mb-0 font-serif text-[1.7rem] leading-tight font-semibold">{n.title}</h2>
          <p className="mt-3 mb-0">{n.lead}</p>
          <p className="mt-3 mb-0 text-sm font-semibold text-primary">{n.status}</p>
          <div className="mt-5 border-t border-line pt-5">
            {n.link
              ? <a href={n.link} target="_blank" rel="noopener noreferrer" className="btn btn-primary w-full no-underline">Ver comunicado oficial</a>
              : <p className="m-0 text-sm text-muted">Comunicado oficial: consulte a publicação original.</p>}
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-col items-center gap-3">
        {items.length > 1 && <div className="flex gap-2" aria-hidden>{items.map((x, k) => <span key={x.id} className={`size-2 rounded-full ${k === i ? 'bg-primary' : 'bg-surface'}`} />)}</div>}
        {last && <form method="dialog"><button className="btn btn-ghost bg-surface">Concluir avisos</button></form>}
      </div>
    </dialog>
  );
}
