// Conversa aberta na Comunidade: mensagem inicial, publicação de referência e respostas.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommunityAuthor, CommunityThread } from '@jm/contracts';
import { api, useMe } from '../lib/api';
import { Loading } from '../components/ui';
import { ReportButton } from '../components/ReportButton';

const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const refHref = (r: string) => (r.startsWith('10.') ? `https://doi.org/${r}` : r);

function Author({ a, at }: { a: CommunityAuthor; at: string }) {
  return (
    <div className="flex items-center gap-2.5">
      {a.avatarUrl ? <img src={a.avatarUrl} alt="" className="size-8 rounded-full object-cover" /> : <span aria-hidden className="grid size-8 place-items-center rounded-full bg-[#f1e4e4] text-sm font-semibold text-primary">{a.name[0]!.toUpperCase()}</span>}
      <span className="grid">
        {a.id ? <Link to={`/perfil/${a.id}`} className="text-sm font-semibold text-ink no-underline">{a.name}</Link> : <span className="text-sm font-semibold">{a.name}</span>}
        <span className="text-[11px] text-muted">{when(at)}</span>
      </span>
    </div>
  );
}

export default function Conversa() {
  const { id } = useParams();
  const key = ['community-thread', id];
  const q = useQuery({ queryKey: key, queryFn: () => api<CommunityThread>(`/community/threads/${id}`) });
  const me = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [body, setBody] = useState('');
  const reply = useMutation({ mutationFn: () => api(`/community/threads/${id}/replies`, { method: 'POST', body: { body: body.trim() } }), onSuccess: () => { setBody(''); void qc.invalidateQueries({ queryKey: key }); } });
  const delReply = useMutation({ mutationFn: (rid: string) => api(`/community/replies/${rid}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: key }) });
  const delThread = useMutation({ mutationFn: () => api(`/community/threads/${id}`, { method: 'DELETE' }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['community'] }); void nav('/comunidade'); } });
  if (q.isLoading) return <div className="mx-auto max-w-3xl px-4 py-8"><Loading /></div>;
  const t = q.data;
  if (!t) return <div className="mx-auto max-w-3xl px-4 py-8"><p>Conversa não encontrada.</p><Link to="/comunidade" className="link">Voltar à Comunidade</Link></div>;
  const guest = !me.data || me.data.isGuest;
  return (
    <div className="mx-auto grid max-w-3xl gap-5 px-4 py-6 md:py-8">
      <Link to="/comunidade" className="text-xs font-semibold text-primary no-underline">← Comunidade</Link>
      <article className="grid gap-4 rounded-xl border border-line bg-surface p-5">
        <p className="kicker m-0 text-[0.62rem] text-primary">{t.topic.label}</p>
        <h1 className="m-0 font-serif text-3xl leading-tight font-bold">{t.title}</h1>
        <Author a={t.author} at={t.createdAt} />
        <p className="m-0 text-[15px] leading-relaxed whitespace-pre-wrap">{t.body}</p>
        {t.article && <Link to={`/artigos/${t.article.slug}`} className="grid gap-0.5 rounded-md bg-line/40 p-3 text-ink no-underline"><span className="kicker text-[0.6rem] text-primary">Publicação de referência</span><span className="font-serif font-semibold">{t.article.headline}</span></Link>}
        {t.ref && <p className="m-0 text-sm"><span className="text-muted">Referência citada: </span><a href={refHref(t.ref)} target="_blank" rel="noopener noreferrer nofollow ugc" className="link break-all">{t.ref}</a></p>}
        {t.mine && <button type="button" className="justify-self-start bg-transparent p-0 text-xs text-muted hover:text-danger" onClick={() => { if (confirm('Apagar esta conversa e as respostas?')) delThread.mutate(); }}>Apagar conversa</button>}
        {!t.mine && !guest && <ReportButton id={t.id} />}
      </article>
      <section aria-labelledby="respostas-t" className="grid gap-3">
        <h2 id="respostas-t" className="m-0 font-serif text-xl font-semibold">{t.replies.length} {t.replies.length === 1 ? 'resposta' : 'respostas'}</h2>
        {t.replies.map((r) => (
          <div key={r.id} className="grid gap-2 rounded-xl border border-line bg-surface p-4">
            <Author a={r.author} at={r.createdAt} />
            <p className="m-0 text-sm leading-relaxed whitespace-pre-wrap">{r.body}</p>
            {r.mine && <button type="button" className="justify-self-start bg-transparent p-0 text-xs text-muted hover:text-danger" onClick={() => delReply.mutate(r.id)}>Apagar</button>}
            {!r.mine && !guest && <ReportButton id={r.id} />}
          </div>
        ))}
        {guest ? <p className="m-0 text-sm text-muted"><Link to="/entrar" className="link">Entre</Link> para responder.</p> : (
          <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); reply.mutate(); }}>
            <label className="grid gap-2 text-xs font-semibold">Sua resposta
              <textarea required minLength={2} maxLength={2000} rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Responda com a fonte quando citar um resultado." className="input font-normal" />
            </label>
            {reply.isError && <p role="alert" className="m-0 text-sm text-danger">{(reply.error as Error).message}</p>}
            <p className="m-0 text-[11px] text-muted">Conversa pública. Não inclua dados que identifiquem pacientes.</p>
            <button type="submit" className="btn btn-primary justify-self-end" disabled={reply.isPending || body.trim().length < 2}>Responder</button>
          </form>
        )}
      </section>
    </div>
  );
}
