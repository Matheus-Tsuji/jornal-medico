// Conversa de uma solicitação (Figma 48): mensagens do leitor e da equipe, usada pelo leitor e pelo painel editorial.
import { supportCategoryLabels, supportStatusLabels, type SupportStatus, type SupportTicketDto } from '@jm/contracts';
import { fmtDate, fmtDateTime } from '../lib/api';

const STATUS_TONE: Record<SupportStatus, string> = {
  aberta: 'border-line text-muted', em_andamento: 'border-line text-ink', aguardando_voce: 'border-warning bg-warning-soft text-warning',
  respondida: 'border-primary bg-primary-soft text-primary', encerrada: 'border-line text-muted',
};

export const StatusChip = ({ s }: { s: SupportStatus }) => <span className={`chip ${STATUS_TONE[s]}`}>{supportStatusLabels[s]}</span>;

export function TicketTable({ items, onOpen, selected }: { items: SupportTicketDto[]; onOpen: (id: string) => void; selected?: string | null }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <thead><tr className="border-b border-line text-xs text-muted uppercase">{['Protocolo', 'Assunto', 'Categoria', 'Situação', 'Atualizada em'].map((h) => <th key={h} scope="col" className="py-2 pr-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody>
          {items.map((t) => (
            <tr key={t.id} className={`border-b border-line ${selected === t.id ? 'bg-primary-soft' : ''}`}>
              <td className="py-2 pr-3 font-semibold tnum">{t.protocol}</td>
              <td className="py-2 pr-3"><button type="button" className="link text-left" onClick={() => onOpen(t.id)}>{t.subject}</button></td>
              <td className="py-2 pr-3">{supportCategoryLabels[t.category]}</td>
              <td className="py-2 pr-3"><StatusChip s={t.status} /></td>
              <td className="py-2 pr-3 tnum">{fmtDate(t.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Messages({ t, readerLabel = 'Você' }: { t: SupportTicketDto; readerLabel?: string }) {
  return (
    <ol className="m-0 grid list-none gap-3 p-0">
      {t.messages?.map((m, i) => (
        <li key={i} className={`rounded-md border p-3 text-sm ${m.author === 'equipe' ? 'border-primary/30 bg-primary-soft' : 'border-line bg-surface'}`}>
          <p className="m-0 mb-1 text-xs text-muted"><strong className="text-ink">{m.author === 'equipe' ? 'Equipe de suporte' : readerLabel}</strong> · {fmtDateTime(m.createdAt)}</p>
          <p className="m-0 whitespace-pre-wrap">{m.body}</p>
        </li>
      ))}
    </ol>
  );
}
