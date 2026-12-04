// Sinais do site (2026-12-04): visita anônima, origem do cadastro e aceite de documentos legais atualizados.
// Visita: um id aleatório por aba (sessionStorage), sem cookie e sem IP; o servidor mistura com o dia.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, useMe } from '../lib/api';

const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
function visitor() {
  let v = sessionStorage.getItem('visita');
  if (!v) { v = hex(); sessionStorage.setItem('visita', v); }
  return v;
}
// Primeiro toque: utm_source do link ou o site de onde a pessoa veio. Guardado até a conta existir.
function captureSource() {
  if (localStorage.getItem('origem')) return;
  const utm = new URLSearchParams(location.search).get('utm_source');
  let src = utm?.trim().toLowerCase().replace(/[^\w .:/-]/g, '').slice(0, 60) || '';
  if (!src && document.referrer) { try { const h = new URL(document.referrer).hostname.replace(/^www\./, ''); if (h !== location.hostname) src = h; } catch { /* referrer inválido */ } }
  localStorage.setItem('origem', src || 'direto');
}

const KIND_PT: Record<string, string> = { termos: 'Termos de uso', privacidade: 'Política de privacidade' };

export default function SiteSignals() {
  const path = useLocation().pathname;
  const me = useMe();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  useEffect(() => { captureSource(); }, []);
  useEffect(() => { api('/track', { method: 'POST', body: { path, visitor: visitor() } }).catch(() => {}); }, [path]);
  const logged = !!me.data && !me.data.isGuest;
  useEffect(() => {
    const src = localStorage.getItem('origem');
    if (logged && src && !localStorage.getItem('origem-enviada')) api('/me/signup-source', { method: 'POST', body: { source: src } }).then(() => localStorage.setItem('origem-enviada', '1')).catch(() => {});
  }, [logged]);
  const pending = useQuery({ queryKey: ['legal-pending'], queryFn: () => api<{ items: { id: string; kind: string; version: number; body: string }[] }>('/me/legal-pending'), enabled: logged });
  const doc = pending.data?.items[0];
  if (!doc) return null;
  const accept = async () => { await api(`/me/legal/${doc.id}/accept`, { method: 'POST', body: {} }); setOpen(false); qc.invalidateQueries({ queryKey: ['legal-pending'] }); };
  return (
    <div role="dialog" aria-label={`${KIND_PT[doc.kind] ?? doc.kind} atualizados`} className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface px-5 py-4 shadow-lg">
      <div className="mx-auto grid max-w-3xl gap-3 text-sm">
        <p className="m-0"><strong>Atualizamos {KIND_PT[doc.kind] ?? doc.kind} (versão {doc.version}).</strong> Para continuar, leia e aceite a nova versão.</p>
        {open && <div className="max-h-64 overflow-y-auto rounded-lg border border-line bg-white p-3 whitespace-pre-wrap">{doc.body}</div>}
        <div className="flex gap-2"><button type="button" className="btn" onClick={() => setOpen(!open)}>{open ? 'Fechar texto' : 'Ler'}</button><button type="button" className="btn btn-primary" onClick={accept}>Li e aceito</button></div>
      </div>
    </div>
  );
}
