// Conexões (Figma 17.4 Seguidores / 17.5 Seguindo): diálogo com abas, busca por nome e Seguir em cada linha.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FollowStats, ProfileConnection } from '@jm/contracts';
import { api, useMe } from '../lib/api';
import { Loading } from './ui';

type Kind = 'followers' | 'following';

export default function Connections({ base, owner, stats, kind, onClose }: { base: string; owner: string; stats: FollowStats; kind: Kind | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<Kind>('followers');
  const [q, setQ] = useState('');
  const me = useMe();
  const qc = useQueryClient();
  useEffect(() => { if (kind) { setTab(kind); setQ(''); ref.current?.showModal(); } else ref.current?.close(); }, [kind]);
  const list = useQuery({ queryKey: ['connections', base, tab], enabled: !!kind, queryFn: () => api<{ items: ProfileConnection[] }>(`${base}/connections?kind=${tab}`) });
  const toggle = useMutation({
    mutationFn: (p: ProfileConnection) => api<FollowStats>(`/profiles/${p.id}/follow`, { method: p.iFollow ? 'DELETE' : 'PUT' }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['connections'] }); void qc.invalidateQueries({ queryKey: ['/me/follow'] }); void qc.invalidateQueries({ queryKey: ['/profiles'] }); },
  });
  const canFollow = !!me.data && !me.data.isGuest;
  const items = (list.data?.items ?? []).filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const initials = (n: string) => n.split(/\s+/).filter((w) => !/^(dr|dra)\.?$/i.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

  return (
    <dialog ref={ref} aria-labelledby="conexoes-titulo" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}
      className="modal-pop m-auto open:flex max-h-[min(650px,calc(100dvh-2rem))] w-[min(520px,calc(100%-2rem))] max-w-none flex-col rounded-xl border border-line bg-surface p-6 text-ink backdrop:bg-black/55">
      <div className="flex items-start justify-between gap-3">
        <div><h2 id="conexoes-titulo" className="m-0 text-2xl font-semibold">Conexões</h2><p className="m-0 mt-1 text-sm text-muted">{owner}</p></div>
        <button type="button" className="bg-transparent text-sm font-semibold text-primary" onClick={() => ref.current?.close()}>Fechar</button>
      </div>
      <div role="tablist" aria-label="Conexões" className="mt-5 grid grid-cols-2 border-b border-line">
        {([['followers', `${stats.followers} Seguidores`], ['following', `${stats.following} Seguindo`]] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px min-h-11 border-b-2 bg-transparent text-sm ${tab === k ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted'}`}>{l}</button>
        ))}
      </div>
      <input type="search" aria-label="Buscar por nome" placeholder="Buscar por nome" value={q} onChange={(e) => setQ(e.target.value)} className="input mt-4 !min-h-11" />
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
        {list.isLoading ? <Loading lines={4} /> : !items.length ? (
          <p className="m-0 py-6 text-center text-sm text-muted">{q ? 'Ninguém com esse nome.' : tab === 'followers' ? 'Ainda sem seguidores com perfil público.' : 'Ainda não segue perfis públicos.'}</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {items.map((p) => (
              <li key={p.id} className="flex items-center gap-3 border-b border-line py-2.5">
                {p.avatarUrl ? <img src={p.avatarUrl} alt="" className="size-9 rounded-full object-cover" /> : <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-line/40 text-xs font-semibold text-primary">{initials(p.name)}</span>}
                <Link to={`/perfil/${p.id}`} onClick={() => ref.current?.close()} className="grid min-w-0 flex-1 text-ink no-underline">
                  <span className="truncate text-sm font-semibold">{p.name}</span>
                  {p.headline && <span className="truncate text-xs text-muted">{p.headline}</span>}
                </Link>
                {canFollow && p.id !== me.data!.id && (
                  <button type="button" disabled={toggle.isPending} onClick={() => toggle.mutate(p)} className={`btn !min-h-10 !px-5 text-sm ${p.iFollow ? 'btn-ghost' : 'btn-primary'}`}>{p.iFollow ? 'Seguindo' : 'Seguir'}</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="m-0 mt-3 text-xs text-muted">Só aparecem perfis públicos; os números contam todos.</p>
    </dialog>
  );
}
