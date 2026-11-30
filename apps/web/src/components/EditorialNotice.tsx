// Popup "Atualização editorial" (Figma FINAL, "Atualização editorial · estados de publicação"): aparece ao abrir
// um conteúdo que mudou depois de entrar no Indi (retratado, nova versão…). Uma vez por sessão para cada versão.
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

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
