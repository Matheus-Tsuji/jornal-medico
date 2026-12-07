// Denunciar comentário, conversa ou resposta de outra pessoa. A equipe decide em Painel > Comentários > Denunciados.
import { useMutation } from '@tanstack/react-query';
import { Flag } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';

const MOTIVOS: [string, string][] = [['paciente', 'Expõe dado de paciente'], ['publicidade', 'Publicidade'], ['ofensa', 'Ofensa ou assédio'], ['desinformacao', 'Desinformação'], ['outro', 'Outro motivo']];

export function ReportButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('paciente');
  const m = useMutation({ mutationFn: () => api('/community/report', { method: 'POST', body: { id, reason } }) });
  if (m.isSuccess) return <span role="status" className="text-xs text-muted">Denúncia enviada. A equipe vai analisar.</span>;
  if (!open) return <button type="button" className="inline-flex items-center gap-1 bg-transparent p-0 text-xs text-muted hover:text-ink" onClick={() => setOpen(true)}><Flag size={13} aria-hidden />Denunciar</button>;
  return (
    <form className="flex flex-wrap items-center gap-2 text-xs" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <label className="sr-only" htmlFor={`motivo-${id}`}>Motivo da denúncia</label>
      <select id={`motivo-${id}`} className="input h-8 py-0 text-xs" value={reason} onChange={(e) => setReason(e.target.value)}>{MOTIVOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <button className="btn h-8 px-3 text-xs" disabled={m.isPending}>Enviar</button>
      <button type="button" className="bg-transparent p-0 text-muted hover:text-ink" onClick={() => setOpen(false)}>Cancelar</button>
      {m.error && <span role="alert" className="text-danger">{(m.error as Error).message}</span>}
    </form>
  );
}
