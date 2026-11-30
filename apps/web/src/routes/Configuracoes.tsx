import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Source } from '@jm/contracts';
import { api, useMe, useTopics } from '../lib/api';
import TopicPicker from '../components/TopicPicker';
import { Loading, PageTitle } from '../components/ui';

export default function Configuracoes() {
  const me = useMe();
  const topics = useTopics();
  const sources = useQuery({ queryKey: ['sources'], queryFn: () => api<Source[]>('/sources') });
  const qc = useQueryClient();
  const nav = useNavigate();
  const [sel, setSel] = useState<string[]>([]);
  const [srcSel, setSrcSel] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState('');
  useEffect(() => {
    if (me.data) { setSel(me.data.preferences.topics); setSrcSel(me.data.preferences.sources); }
  }, [me.data]);

  const savePrefs = useMutation({
    mutationFn: () => api('/me/preferences', { method: 'PATCH', body: { topics: sel, sources: srcSel } }),
    onSuccess: () => { setMsg('Interesses salvos.'); qc.invalidateQueries(); },
  });
  const personalization = useMutation({
    mutationFn: (v: boolean) => api('/me', { method: 'PATCH', body: { personalizationEnabled: v } }),
    onSuccess: () => qc.invalidateQueries(),
  });
  const clearHistory = useMutation({ mutationFn: () => api('/me/history', { method: 'DELETE' }), onSuccess: () => { setMsg('Histórico e sinais de leitura apagados.'); qc.invalidateQueries(); } });
  const logoutAll = useMutation({ mutationFn: () => api('/auth/logout-all', { method: 'POST' }), onSuccess: () => { qc.clear(); nav('/entrar'); } });
  const del = useMutation({ mutationFn: () => api('/me', { method: 'DELETE', body: { confirm: 'EXCLUIR' } }), onSuccess: () => { qc.clear(); nav('/'); } });

  if (me.isLoading || topics.isLoading) return <div className="mx-auto max-w-4xl px-4"><Loading /></div>;
  if (!me.data) return <Navigate to="/entrar" replace />;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-10">
      <PageTitle kicker="Conta" title="Preferências" />
      {me.data.isGuest && (
        <p className="border-l-4 border-warning bg-warning-soft px-3 py-2 text-sm">
          Você está como <strong>visitante</strong>: tudo fica ligado a este navegador. <Link to="/entrar" className="link">Guardar com meu e-mail</Link> para não perder seus interesses e salvos.
        </p>
      )}
      {msg && <p role="status" className="border-l-4 border-primary bg-primary-soft px-3 py-2 text-sm">{msg}</p>}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18.5rem] lg:items-start">
        <div className="min-w-0">
          <section aria-labelledby="int" className="pt-4">
            <h2 id="int" className="m-0 mb-1 text-2xl font-bold">Temas que você segue</h2>
            <p className="m-0 mb-4 text-sm text-muted">Escolha áreas inteiras, subáreas ou temas específicos para acompanhar.</p>
            {topics.data && <TopicPicker topics={topics.data} value={sel} onChange={setSel} variant="lista" />}
            <h3 className="kicker mt-8 mb-3">Fontes seguidas</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {(sources.data ?? []).filter((s) => s.enabled).sort((x, y) => Number(x.name.length > 30) - Number(y.name.length > 30)).map((s) => (
                <label key={s.slug} className={`flex min-h-12 items-center gap-3 rounded-md border border-line bg-surface px-4 ${s.name.length > 30 ? 'sm:col-span-2' : ''}`}>
                  <input type="checkbox" className="size-5" checked={srcSel.includes(s.slug)} onChange={() => setSrcSel(srcSel.includes(s.slug) ? srcSel.filter((x) => x !== s.slug) : [...srcSel, s.slug])} /> {s.name}
                </label>
              ))}
            </div>
            <div className="rule-top mt-5 flex justify-end pt-5">
              <button type="button" className="btn btn-primary min-w-55" onClick={() => savePrefs.mutate()} disabled={savePrefs.isPending}>Salvar interesses</button>
            </div>
          </section>
        </div>

        <aside aria-label="Personalização e dados" className="grid gap-4 lg:sticky lg:top-6">
          <section aria-labelledby="pers" className="rounded-lg border border-line bg-surface p-4">
            <h2 id="pers" className="m-0 mb-3 text-xl font-semibold">Personalização</h2>
            <label className="flex items-start gap-3 border-b border-line pb-3 font-semibold">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" checked={me.data.personalizationEnabled} onChange={(e) => personalization.mutate(e.target.checked)} />
              Personalizar a seção “Para você”
            </label>
            <p className="m-0 mt-3 text-sm text-muted">Usa seus interesses e leituras para ordenar os artigos. Ao desativar, você vê a seleção geral. A capa editorial é igual para todos. Não inferimos condições de saúde nem compartilhamos sinais de leitura com terceiros.</p>
          </section>
          <p className="m-0 px-1 text-xs"><Link to="/privacidade" className="link">Privacidade e termos</Link> · <Link to="/assinatura" className="link">Assinatura</Link> · Suporte: <span className="text-muted">canal a definir [pendente]</span></p>
          {/* Figma 20 deixa "Seus dados" oculto; mantido aqui (recolhido) porque exportar e excluir são direitos do titular (LGPD). */}
          <details className="rounded-lg border border-line bg-surface p-4">
            <summary id="dados" className="cursor-pointer text-base font-semibold">Seus dados</summary>
            <div className="mt-3 grid gap-2">
              <a className="btn btn-ghost" href="/api/v1/me/export" download>Exportar meus dados (JSON)</a>
              <button type="button" className="btn btn-ghost" onClick={() => clearHistory.mutate()}>Apagar histórico e sinais</button>
              <button type="button" className="btn btn-ghost" onClick={() => logoutAll.mutate()}>Encerrar todas as sessões</button>
            </div>
            {me.data.role === 'reader' && (
              <form className="mt-4 grid gap-2 border border-danger p-3" onSubmit={(e) => { e.preventDefault(); del.mutate(); }}>
                <h3 className="m-0 text-base font-bold text-danger">Excluir conta</h3>
                <p className="m-0 text-sm">Apaga sua conta, preferências, salvos e histórico. Não pode ser desfeito. Digite <strong>EXCLUIR</strong> para confirmar.</p>
                <input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Confirmação" />
                <button className="btn btn-danger" disabled={confirm !== 'EXCLUIR' || del.isPending}>Excluir minha conta</button>
              </form>
            )}
          </details>
        </aside>
      </div>
    </div>
  );
}
