// Lembrete "Avalie o Index Discovery": aparece quando a pessoa sai de um artigo, quando volta para "Hoje"
// e a cada 10 minutos em qualquer página. Some depois que ela envia a avaliação.
// Backend: GET /api/v1/platform-evaluations/status e POST /api/v1/platform-evaluations/reminder-events.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { MessageSquareHeart, X } from 'lucide-react';
import { EVALUATION_ROUTE } from '@jm/contracts';
import { api } from '../lib/api';

export const EVALUATED_KEY = 'indi:avaliacao-enviada';
export const REMINDER_INTERVAL_MS = 10 * 60_000;
type Trigger = 'saiu_do_artigo' | 'voltou_para_hoje' | 'intervalo_10min';
const FORM = '/avaliacao';
const log = (trigger: Trigger, action: 'mostrado' | 'aceito' | 'dispensado') =>
  void api(`${EVALUATION_ROUTE}/reminder-events`, { method: 'POST', body: { trigger, action } }).catch(() => undefined);

export default function EvaluationReminder() {
  const path = useLocation().pathname;
  const prev = useRef<string | null>(null);
  const [shown, setShown] = useState<Trigger | null>(null);
  const status = useQuery({ queryKey: ['evaluation-status'], queryFn: () => api<{ answered: boolean }>(`${EVALUATION_ROUTE}/status`), staleTime: 10 * 60_000 });
  const answered = !!status.data?.answered;
  const show = (t: Trigger) => setShown((cur) => cur ?? t);

  // Decide se o lembrete pedido aparece mesmo (já avaliou, está no formulário ou no admin: não).
  const loggedFor = useRef<Trigger | null>(null);
  useEffect(() => {
    if (!shown) { loggedFor.current = null; return; }
    if (answered || localStorage.getItem(EVALUATED_KEY) || path.startsWith(FORM) || path.startsWith('/admin')) { setShown(null); return; }
    if (loggedFor.current !== shown) { loggedFor.current = shown; log(shown, 'mostrado'); }
  }, [shown, answered, path]);

  // Saiu do artigo / voltou para Hoje (troca de página dentro do site).
  useEffect(() => {
    const from = prev.current;
    prev.current = path;
    if (from === null || from === path) return;
    if (from.startsWith('/artigos/') && !path.startsWith('/artigos/')) show('saiu_do_artigo');
    else if (path === '/jornal') show('voltou_para_hoje');
  }, [path]);

  // A cada 10 minutos, onde quer que a pessoa esteja.
  useEffect(() => {
    const t = window.setInterval(() => setShown((cur) => cur ?? 'intervalo_10min'), REMINDER_INTERVAL_MS);
    return () => window.clearInterval(t);
  }, []);

  if (!shown || path.startsWith(FORM)) return null;
  const close = (action: 'aceito' | 'dispensado') => { log(shown, action); setShown(null); };
  return createPortal(
    <aside className="ev-reminder" role="dialog" aria-labelledby="ev-rem-t" aria-describedby="ev-rem-d">
      <button type="button" className="ev-reminder-x" aria-label="Fechar" onClick={() => close('dispensado')}><X size={16} aria-hidden /></button>
      <MessageSquareHeart size={22} className="text-primary" aria-hidden />
      <h2 id="ev-rem-t" className="m-0 mt-2 font-serif text-lg">Avalie o Index Discovery</h2>
      <p id="ev-rem-d" className="m-0 mt-1 text-sm text-muted">São 10 perguntas rápidas, de 2 a 3 minutos. Sua opinião nos ajuda a melhorar o site.</p>
      <div className="mt-3 flex gap-2">
        <Link to={FORM} className="btn btn-primary !min-h-10 flex-1" onClick={() => close('aceito')}>Avaliar agora</Link>
        <button type="button" className="btn btn-ghost !min-h-10" onClick={() => close('dispensado')}>Agora não</button>
      </div>
    </aside>,
    document.body,
  );
}
