// Congressos médicos no Brasil. A lista vem da API (/congresses), mantida pela equipe só com datas confirmadas em
// fonte pública. Data ou local não divulgado aparece como "a confirmar", nunca estimado.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ExternalLink, MapPin } from 'lucide-react';
import type { CongressDto } from '@jm/contracts';
import { api, fmtDate } from '../lib/api';
import { NoticeChip } from '../components/EditorialNotice';
import { ErrorState, Loading } from '../components/ui';

const FASE: Record<CongressDto['phase'], string> = { em_breve: 'Em breve', acontecendo: 'Acontecendo agora', encerrado: 'Encerrado' };

const fmt = (d: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', ...opts }).format(new Date(`${d}T00:00:00Z`));

const ehOdonto = (c: CongressDto) => /odont/i.test(c.area);
type Campo = 'medicina' | 'odontologia';

export default function Congressos() {
  const [campo, setCampo] = useState<Campo>('medicina');
  const q = useQuery({ queryKey: ['congresses'], queryFn: () => api<{ items: CongressDto[]; checkedAt: string | null }>('/congresses') });
  if (q.isLoading) return <div className="mx-auto max-w-4xl px-4 py-8"><Loading /></div>;
  if (q.error) return <div className="mx-auto max-w-4xl px-4 py-8"><ErrorState error={q.error} /></div>;
  const proximos = (q.data?.items ?? []).filter((c) => ehOdonto(c) === (campo === 'odontologia'));
  const porMes = new Map<string, CongressDto[]>();
  for (const c of proximos) {
    const mes = fmt(c.startsOn, { month: 'long', year: 'numeric' });
    porMes.set(mes, [...(porMes.get(mes) ?? []), c]);
  }
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <p className="kicker m-0 text-muted">Agenda</p>
      <h1 className="m-0 font-serif text-[33px] leading-10 font-semibold tracking-tight">Congressos</h1>
      {/* Figma 16: filtro por campo; confira sempre no site oficial antes de se inscrever ou viajar. */}
      <div role="group" aria-label="Campo" className="flex gap-3 pt-4 pb-6">
        {(['medicina', 'odontologia'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={campo === k} onClick={() => setCampo(k)} className={`btn h-12 w-44 rounded-md font-bold ${campo === k ? 'btn-primary' : 'btn-ghost text-primary'}`}>{k === 'medicina' ? 'Medicina' : 'Odontologia'}</button>
        ))}
      </div>
      {[...porMes].map(([mes, lista]) => (
        <section key={mes} className="mt-6 pt-1" aria-label={mes}>
          <h2 className="kicker m-0 mb-3 text-ink first-letter:uppercase">{mes}</h2>
          <ul className="m-0 grid list-none gap-3 p-0">
            {lista.map((c) => (
              <li key={c.id} className="congress-card grid gap-3 sm:grid-cols-[5.5rem_1fr]">
                <div className="congress-date tnum" aria-hidden>
                  <span className="text-2xl font-bold leading-none">{fmt(c.startsOn, { day: '2-digit' })}–{fmt(c.endsOn, { day: '2-digit' })}</span>
                  <span className="text-xs uppercase text-muted">{fmt(c.startsOn, { month: 'short' }).replace('.', '')}</span>
                </div>
                <div className="grid gap-1.5">
                  <p className="kicker m-0 flex flex-wrap items-center gap-2 text-primary">{c.area}{c.featured && <span className="chip">Destaque</span>}{c.status === 'confirmado' && c.phase === 'acontecendo' && <span className="chip chip-ok">{FASE[c.phase]}</span>}{c.status !== 'confirmado' && <NoticeChip label={c.status === 'cancelado' ? 'Cancelado' : 'Adiado'} notice={{ id: `congresso:${c.id}`, context: 'Congresso', title: c.status === 'cancelado' ? 'Este congresso foi cancelado' : 'Este congresso foi adiado', lead: `A organização divulgou o ${c.status === 'cancelado' ? 'cancelamento' : 'adiamento'} após a inclusão do evento no INDI.`, status: c.status === 'cancelado' ? 'Cancelado' : 'Adiado', document: c.statusDocument ?? 'Comunicado da organização.' }} />}</p>
                  <h3 className="m-0 font-serif text-lg font-bold leading-snug">{c.name}</h3>
                  <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                    <span className="inline-flex items-center gap-1"><CalendarDays size={14} aria-hidden />{fmt(c.startsOn, { day: 'numeric', month: 'long' })} a {fmt(c.endsOn, { day: 'numeric', month: 'long', year: 'numeric' })}</span>
                    <span className="inline-flex items-center gap-1"><MapPin size={14} aria-hidden />{c.location ?? 'Local a confirmar'}</span>
                    {c.registrationUntil && <span>Inscrição até {fmt(c.registrationUntil, { day: 'numeric', month: 'long' })}</span>}
                    {c.price && <span>{c.price}</span>}
                  </p>
                  <p className="m-0 flex flex-wrap items-center gap-x-4 text-sm">
                    <a href={c.siteUrl} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1">Site oficial <ExternalLink size={13} aria-hidden /></a>
                    {c.source && <span className="text-xs text-muted">Data conferida em {c.source}</span>}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {proximos.length === 0 && <p className="mt-6 text-muted">Nenhum congresso de {campo === 'medicina' ? 'Medicina' : 'Odontologia'} com data confirmada no momento.</p>}
      <p className="rule-top mt-8 pt-4 text-sm text-muted">{q.data?.checkedAt ? `Lista conferida em ${fmtDate(q.data.checkedAt, { day: 'numeric', month: 'long', year: 'numeric' })}. ` : ''}Congressos como o Brasileiro de Cardiologia e o de Medicina Intensiva de 2027 ainda não divulgaram data e entram quando forem confirmados.</p>
    </div>
  );
}
