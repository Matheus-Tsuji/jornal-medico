// Comentários do artigo: cartão com foto, nome, tempo relativo, menu, texto, "útil / não útil" e respostas em um nível.
// Qualquer um lê; só conta com e-mail comenta, avalia e responde. A equipe oculta pelo painel (moderação).
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CornerUpLeft, MoreHorizontal, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react';
import type { CommentDto } from '@jm/contracts';
import { api, useMe } from '../lib/api';
import { ReportButton } from './ReportButton';

const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
/** "Há 2 h", "Ontem", "Há 3 dias"; acima de 30 dias, a data. */
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.round((now - Date.parse(iso)) / 1000);
  if (s < 60) return 'Agora';
  if (s < 3600) return `Há ${Math.floor(s / 60)} min`;
  if (s < 86_400) return `Há ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86_400);
  if (d < 30) { const t = rtf.format(-d, 'day'); return t[0]!.toUpperCase() + t.slice(1); }
  return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
}

function Face({ c, size }: { c: CommentDto; size: 'lg' | 'sm' }) {
  const cls = size === 'lg' ? 'size-10 text-sm' : 'size-8 text-xs';
  return (
    <span className={`grid ${cls} shrink-0 place-items-center overflow-hidden rounded-full bg-primary-soft font-semibold text-primary ring-1 ring-line`} aria-hidden>
      {c.avatarUrl ? <img src={c.avatarUrl} alt="" className="size-full object-cover" /> : c.authorName[0]!.toUpperCase()}
    </span>
  );
}

/** Menu ⋯ do próprio comentário (por ora, só Apagar). Fecha ao clicar fora ou com Esc. */
function CommentMenu({ onDelete, busy }: { onDelete: () => void; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label="Opções do comentário" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-paper hover:text-ink">
        <MoreHorizontal size={18} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="comment-menu absolute top-9 right-0 z-10 min-w-36 rounded-lg border border-line bg-surface p-1 shadow-lg">
          <button type="button" role="menuitem" disabled={busy} onClick={() => { setOpen(false); onDelete(); }}
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-danger hover:bg-danger-soft">
            <Trash2 size={15} aria-hidden /> Apagar
          </button>
        </div>
      )}
    </div>
  );
}

function Composer({ slug, parentId, autoFocus, onDone, placeholder }: { slug: string; parentId?: string; autoFocus?: boolean; onDone?: () => void; placeholder: string }) {
  const qc = useQueryClient();
  const [body, setBody] = useState('');
  const send = useMutation({
    mutationFn: () => api<CommentDto>(`/articles/${slug}/comments`, { method: 'POST', body: { body, parentId: parentId ?? null } }),
    onSuccess: () => { setBody(''); void qc.invalidateQueries({ queryKey: ['comments', slug] }); onDone?.(); },
  });
  const id = `comentario-${parentId ?? 'novo'}`;
  return (
    <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim().length >= 2) send.mutate(); }}>
      <label className="sr-only" htmlFor={id}>{parentId ? 'Escreva sua resposta' : 'Escreva um comentário'}</label>
      <textarea id={id} autoFocus={autoFocus} className="input min-h-20 py-2.5 text-sm leading-relaxed" maxLength={2000} placeholder={placeholder} value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="flex items-center justify-end gap-2">
        {onDone && <button type="button" className="btn btn-ghost !min-h-9 text-sm" onClick={onDone}>Cancelar</button>}
        <button className="btn btn-primary !min-h-9 text-sm" disabled={send.isPending || body.trim().length < 2}>{send.isPending ? 'Publicando…' : parentId ? 'Responder' : 'Publicar comentário'}</button>
      </div>
      {send.error && <p role="alert" className="m-0 text-sm text-danger">{send.error.message}</p>}
    </form>
  );
}

function CommentCard({ c, replies, slug, canWrite }: { c: CommentDto; replies: CommentDto[]; slug: string; canWrite: boolean }) {
  const qc = useQueryClient();
  const [replying, setReplying] = useState(false);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['comments', slug] });
  const vote = useMutation({ mutationFn: ({ id, value }: { id: string; value: -1 | 0 | 1 }) => api(`/comments/${id}/vote`, { method: 'PUT', body: { value } }), onSuccess: refresh });
  const del = useMutation({ mutationFn: (id: string) => api(`/comments/${id}`, { method: 'DELETE' }), onSuccess: refresh });

  const one = (x: CommentDto, reply: boolean) => {
    const canVote = canWrite && !x.mine;
    const press = (v: 1 | -1) => vote.mutate({ id: x.id, value: x.myVote === v ? 0 : v });
    return (
      <article key={x.id} className={reply ? 'grid gap-2' : 'grid gap-3'} aria-label={`Comentário de ${x.authorName}`}>
        <header className="flex items-start gap-3">
          <Face c={x} size={reply ? 'sm' : 'lg'} />
          <div className="grid min-w-0 flex-1 leading-tight">
            <Link to={`/perfil/${x.authorProfileId}`} className="truncate font-semibold text-ink no-underline hover:text-primary hover:underline">{x.authorName}</Link>
            <time dateTime={x.createdAt} title={new Date(x.createdAt).toLocaleString('pt-BR')} className="text-xs text-muted">{timeAgo(x.createdAt)}</time>
          </div>
          {x.mine && <CommentMenu busy={del.isPending} onDelete={() => del.mutate(x.id)} />}
        </header>
        <p className={`m-0 whitespace-pre-wrap leading-relaxed ${reply ? 'text-sm' : 'text-[0.95rem]'}`}>{x.body}</p>
        <div className={`flex items-center gap-1 ${reply ? '' : 'border-t border-line pt-2'}`}>
          <button type="button" aria-pressed={x.myVote === 1} aria-label={`Útil (${x.likes})`} disabled={!canVote || vote.isPending} onClick={() => press(1)}
            className={`comment-act ${x.myVote === 1 ? 'is-on' : ''}`}><ThumbsUp size={16} aria-hidden /><span className="tnum">{x.likes}</span></button>
          <button type="button" aria-pressed={x.myVote === -1} aria-label={`Não útil (${x.dislikes})`} disabled={!canVote || vote.isPending} onClick={() => press(-1)}
            className={`comment-act ${x.myVote === -1 ? 'is-on' : ''}`}><ThumbsDown size={16} aria-hidden /><span className="tnum">{x.dislikes}</span></button>
          {canWrite && !x.mine && <span className="ml-auto order-last"><ReportButton id={x.id} /></span>}
          {!reply && canWrite && (
            <button type="button" aria-expanded={replying} onClick={() => setReplying((r) => !r)} className="comment-act ml-1 font-semibold !text-primary">
              <CornerUpLeft size={16} aria-hidden /> Responder
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <li className="comment-card grid gap-3 rounded-xl border border-line bg-surface p-4 [.compact-list_&]:rounded-none [.compact-list_&]:border-0 [.compact-list_&]:border-t [.compact-list_&]:px-0 [.compact-list_&]:pb-0">
      {one(c, false)}
      {(replies.length > 0 || replying) && (
        <div className="grid gap-4 border-l-2 border-line pl-4">
          {replies.map((r) => one(r, true))}
          {replying && <Composer slug={slug} parentId={c.id} autoFocus placeholder={`Responder a ${c.authorName}…`} onDone={() => setReplying(false)} />}
        </div>
      )}
    </li>
  );
}

export default function Comments({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const me = useMe();
  const list = useQuery({ queryKey: ['comments', slug], queryFn: () => api<{ items: CommentDto[] }>(`/articles/${slug}/comments`) });
  const canWrite = !!me.data && !me.data.isGuest;
  const items = list.data?.items ?? [];
  const tops = items.filter((c) => !c.parentId);
  // Respostas em ordem de chegada, abaixo do comentário principal.
  const repliesOf = (id: string) => items.filter((c) => c.parentId === id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return (
    <section aria-labelledby="comentarios" className={compact ? 'grid gap-3 rounded-lg border border-line bg-surface p-4' : 'rule-top grid gap-4 pt-6'}>
      <h2 id="comentarios" className={`m-0 font-semibold ${compact ? 'text-lg text-primary' : 'font-serif text-2xl'}`}>Comentários{items.length > 0 && <span className="font-normal text-muted tnum"> ({items.length})</span>}</h2>
      {canWrite
        ? <Composer slug={slug} placeholder="Comente ou discuta este estudo. Não inclua dados de pacientes." />
        : <p className="m-0 text-sm text-muted"><Link to="/entrar" className="link">Entre com sua conta</Link> para comentar e avaliar comentários.</p>}
      {list.isLoading && <p className="m-0 text-sm text-muted">Carregando comentários…</p>}
      {!list.isLoading && tops.length === 0 && <p className="m-0 text-sm text-muted">Ainda não há comentários. Comece a conversa.</p>}
      <ul className={`m-0 grid list-none gap-3 p-0 ${compact ? 'compact-list' : ''}`}>
        {tops.map((c) => <CommentCard key={c.id} c={c} replies={repliesOf(c.id)} slug={slug} canWrite={canWrite} />)}
      </ul>
    </section>
  );
}
