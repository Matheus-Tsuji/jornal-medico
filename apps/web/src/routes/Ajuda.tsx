// Central de ajuda (Figma FINAL, seção 04 · telas 45 a 50) e Transparência (seção 09).
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BookOpen, Check, CreditCard, KeyRound, Search, ShieldCheck, Wrench } from 'lucide-react';
import { lgpdKinds, lgpdRequestInput, supportCategoryLabels, supportTicketInput, type SupportTicketDto } from '@jm/contracts';
import { api, ApiError, useMe } from '../lib/api';
import { HELP_ARTICLES, HELP_CATEGORIES, MOST_READ, searchHelp, type HelpArticle, type HelpCategory } from '../lib/help';
import { ErrorState, Loading } from '../components/ui';
import { Messages, StatusChip, TicketTable } from '../components/SupportThread';

const ICONS = { key: KeyRound, card: CreditCard, book: BookOpen, alert: AlertTriangle, tool: Wrench, shield: ShieldCheck };
const byslug = (slug: string) => HELP_ARTICLES.find((a) => a.slug === slug);
const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : 'Não foi possível enviar. Tente de novo.');

function Crumbs({ items }: { items: [string, string?][] }) {
  return (
    <nav aria-label="Trilha" className="py-4 text-sm text-muted">
      {items.map(([label, to], i) => <span key={label}>{i > 0 && ' / '}{to ? <Link to={to} className="hover:underline">{label}</Link> : label}</span>)}
    </nav>
  );
}

function PageHead({ kicker, title, lead, children }: { kicker: string; title: string; lead?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <span className="mb-3 block h-0.5 w-8 bg-primary" aria-hidden />
        <p className="kicker m-0 text-primary">{kicker}</p>
        <h1 className="mt-1 mb-0 font-serif text-4xl font-semibold tracking-tight">{title}</h1>
        {lead && <p className="mt-2 mb-0 max-w-[60ch] text-muted">{lead}</p>}
      </div>
      {children}
    </header>
  );
}

/** Saúde da API (GET /config consulta o banco), no lugar do "[STATUS ATUAL]" do Figma. */
function PlatformStatus() {
  const q = useQuery({ queryKey: ['ready'], queryFn: () => api('/config').then(() => true, () => false), refetchInterval: 60_000, retry: false });
  const ok = q.data === true;
  return (
    <p className="m-0 flex items-center gap-2 text-xs text-muted" role="status">
      <span className={`size-2 rounded-full ${q.isLoading ? 'bg-line' : ok ? 'bg-primary' : 'bg-danger'}`} aria-hidden />
      Status da plataforma: {q.isLoading ? 'verificando…' : ok ? 'operando normalmente' : 'instabilidade detectada'}
    </p>
  );
}

function Faq({ a }: { a: HelpArticle }) {
  return (
    <details className="group border-b border-line">
      <summary className="flex min-h-12 cursor-pointer list-none items-start justify-between gap-4 py-2">
        <span><span className="kicker block text-[0.65rem] text-muted">{supportCategoryLabels[a.category]}</span><span className="text-sm font-semibold">{a.title}</span></span>
        <span aria-hidden className="text-lg text-muted group-open:hidden">+</span><span aria-hidden className="hidden text-lg text-muted group-open:inline">−</span>
      </summary>
      <p className="mt-0 mb-1 text-sm text-muted">{a.answer}</p>
      <Link to={a.action.to} className="link mb-3 inline-block text-xs">{a.action.label}</Link>
    </details>
  );
}

export function CentralAjuda() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<HelpCategory | 'todas'>('todas');
  const [other, setOther] = useState('');
  const nav = useNavigate();
  const results = useMemo(() => searchHelp(query), [query]);
  const similar = useMemo(() => searchHelp(other).slice(0, 3), [other]);
  const faqs = cat === 'todas' ? HELP_ARTICLES : HELP_ARTICLES.filter((a) => a.category === cat);
  const chips: [HelpCategory | 'todas', string][] = [['todas', 'Todas'], ['acesso', 'Acesso'], ['assinatura', 'Assinatura'], ['leitura', 'Leitura'], ['estudos', 'Estudos'], ['tecnico', 'Técnico'], ['privacidade', 'Privacidade']];
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 pb-16">
      <p className="kicker m-0 text-muted">Ajuda</p>
      <h1 className="mt-1 mb-0 font-serif text-4xl font-semibold">Central de ajuda</h1>
      <p className="mt-2 mb-0 text-muted">Encontre respostas sobre acesso, assinatura, leitura e estudos, ou fale com a nossa equipe de suporte.</p>

      <div className="mt-6 grid gap-3 rounded-lg border border-line bg-surface p-4 md:grid-cols-[1fr_auto] md:items-center">
        <form role="search" className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setQuery(q); }}>
          <label htmlFor="ajuda-busca" className="sr-only">Buscar na central de ajuda</label>
          <div className="relative flex-1"><Search size={16} aria-hidden className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" /><input id="ajuda-busca" type="search" className="input !pl-9" placeholder="Busque por um problema: não recebi o código, cancelar…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <button className="btn btn-primary">Buscar</button>
        </form>
        <PlatformStatus />
      </div>
      {query && (
        <section aria-label="Resultados da busca" className="mt-4">
          <p className="m-0 text-sm font-semibold">{results.length ? `${results.length} resultado(s)` : 'Nenhuma resposta encontrada. Abra uma solicitação.'}</p>
          <ul className="m-0 mt-2 grid list-none gap-1 p-0">{results.map((a) => <li key={a.slug}><Link to={`/ajuda/artigos/${a.slug}`} className="link text-sm">{a.title}</Link></li>)}</ul>
        </section>
      )}

      <h2 className="kicker mt-8 mb-3 text-primary">Navegue por assunto</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {HELP_CATEGORIES.map((c) => {
          const Icon = ICONS[c.icon];
          const n = HELP_ARTICLES.filter((a) => a.category === c.key).length;
          return (
            <button key={c.key} type="button" onClick={() => { setCat(c.key); document.getElementById('faq')?.scrollIntoView({ behavior: 'smooth' }); }} className="flex gap-3 rounded-lg border border-line bg-surface p-4 text-left hover:border-primary">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"><Icon size={16} aria-hidden /></span>
              <span><span className="block font-serif text-lg font-semibold">{c.title}</span><span className="block text-xs text-muted">{c.hint}</span><span className="mt-1 block text-xs text-muted">{n} {n === 1 ? 'artigo' : 'artigos'}</span></span>
            </button>
          );
        })}
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section id="faq" aria-labelledby="faq-titulo">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="faq-titulo" className="m-0 font-serif text-2xl font-semibold">Perguntas frequentes</h2><p className="m-0 text-xs text-muted">{HELP_ARTICLES.length} respostas rápidas · toque para abrir</p></div>
          <div role="radiogroup" aria-label="Filtrar perguntas" className="my-3 flex flex-wrap gap-1.5">
            {chips.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={cat === k} onClick={() => setCat(k)} className={`chip !px-3 !py-1 ${cat === k ? 'chip-ok' : ''}`}>{l}</button>)}
          </div>
          <div className="border-t border-line">{faqs.map((a) => <Faq key={a.slug} a={a} />)}</div>
          <details className="group border-b border-line" open={!!other}>
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between py-2"><span><span className="kicker block text-[0.65rem] text-muted">Outro</span><span className="text-sm font-semibold">Minha dúvida não está na lista</span></span><span aria-hidden className="text-muted">+</span></summary>
            <label htmlFor="outra" className="text-sm font-semibold">Conte em poucas palavras o que você precisa</label>
            <textarea id="outra" rows={3} className="input mt-1 py-2" placeholder="Ex.: quero receber a edição em outro horário" value={other} onChange={(e) => setOther(e.target.value)} maxLength={160} />
            <p className="m-0 text-xs text-muted">Mostramos respostas parecidas enquanto você escreve.</p>
            {similar.length > 0 && <ul className="m-0 mt-2 list-none p-0 text-sm">{similar.map((a) => <li key={a.slug}><Link to={`/ajuda/artigos/${a.slug}`} className="link">{a.title}</Link></li>)}</ul>}
            <div className="my-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" onClick={() => nav(`/ajuda/solicitacao?tipo=duvida&assunto=outro&resumo=${encodeURIComponent(other)}`)}>Continuar para o suporte</button>
              <Link to="/ajuda/solicitacoes" className="btn btn-ghost no-underline">Ver minhas solicitações</Link>
            </div>
          </details>
        </section>

        <aside className="grid content-start gap-6">
          <section aria-labelledby="mais-lidos">
            <h2 id="mais-lidos" className="m-0 mb-2 font-serif text-xl font-semibold">Artigos mais procurados</h2>
            <ol className="m-0 grid list-none gap-1 p-0">{MOST_READ.map((s, i) => <li key={s} className="flex gap-3 border-b border-line py-2 text-sm"><span className="text-muted tnum">{i + 1}</span><Link to={`/ajuda/artigos/${s}`} className="hover:underline">{byslug(s)!.title}</Link></li>)}</ol>
          </section>
          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="m-0 font-serif text-lg font-semibold">Ainda precisa de ajuda?</h2>
            <p className="mt-1 text-sm text-muted">Abra uma solicitação. Você recebe um protocolo e acompanha a resposta por aqui.</p>
            <div className="flex flex-wrap gap-2"><Link to="/ajuda/solicitacao" className="btn btn-primary !min-h-10 text-sm no-underline">Abrir solicitação</Link><Link to="/ajuda/solicitacoes" className="btn btn-ghost !min-h-10 text-sm no-underline">Minhas solicitações</Link></div>
          </section>
          <section className="text-xs text-muted">
            <p className="kicker m-0 mb-1">Atendimento</p>
            <p className="m-0">E-mail: [E-MAIL DE SUPORTE]</p>
            <p className="m-0">[DIAS E HORÁRIOS], horário de Brasília. Resposta em até [PRAZO DE RESPOSTA].</p>
            <p className="kicker mt-3 mb-1">Outros contatos</p>
            <p className="m-0">Equipe editorial · correções e retratações: use “Sinalizar erro científico” na análise.</p>
            <p className="m-0">Encarregado de dados (DPO) · LGPD: <Link to="/ajuda/lgpd" className="link">pedido do titular</Link>.</p>
            <p className="m-0">Imprensa e parcerias: [E-MAIL INSTITUCIONAL]</p>
            <p className="mt-3 mb-0">Não fazemos orientação médica nem buscas bibliográficas sob encomenda. <Link to="/ajuda/comparativo" className="link">Comparativo de suporte</Link> · <Link to="/transparencia" className="link">Transparência</Link>.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

export function ArtigoAjuda() {
  const { slug = '' } = useParams();
  const a = byslug(slug);
  const [voted, setVoted] = useState<'sim' | 'nao' | null>(null);
  if (!a) return <ErrorState error={new ApiError(404, 'not_found', 'Artigo de ajuda não encontrado.')} />;
  const cat = HELP_CATEGORIES.find((c) => c.key === a.category)!;
  const related = HELP_ARTICLES.filter((x) => x.category === a.category && x.slug !== a.slug).slice(0, 3);
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16">
      <Crumbs items={[['Central de ajuda', '/ajuda'], [cat.title], [a.title]]} />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <article>
          <p className="kicker m-0 text-primary">{cat.title}</p>
          <h1 className="mt-1 mb-1 font-serif text-4xl font-semibold">{a.title}</h1>
          <p className="m-0 text-xs text-muted">{a.minutes} min de leitura</p>
          <p className="mt-6 text-lg">{a.answer}</p>
          <ol className="m-0 grid gap-3 pl-5">{a.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          {a.note && <div className="mt-6 rounded-md bg-primary-soft p-4"><p className="m-0 font-semibold">{a.note.title}</p><p className="mt-1 mb-0 text-sm">{a.note.text}</p></div>}
          <Link to={a.action.to} className="btn btn-ghost mt-6 no-underline">{a.action.label}</Link>
          <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <p className="m-0 font-semibold">Este artigo ajudou?</p>
            {voted ? <p role="status" className="m-0 text-sm text-muted">Obrigado pela resposta.{voted === 'nao' ? ' Se quiser, abra uma solicitação ao lado.' : ''}</p>
              : <><button type="button" className="btn btn-ghost !min-h-9" onClick={() => setVoted('sim')}>Sim</button><button type="button" className="btn btn-ghost !min-h-9" onClick={() => setVoted('nao')}>Não</button></>}
          </div>
        </article>
        <aside className="grid content-start gap-6">
          {related.length > 0 && <section><h2 className="m-0 mb-2 font-serif text-lg font-semibold">Artigos relacionados</h2><ul className="m-0 grid list-none gap-1 p-0 text-sm">{related.map((r) => <li key={r.slug}><Link to={`/ajuda/artigos/${r.slug}`} className="link">{r.title}</Link></li>)}</ul></section>}
          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="m-0 font-serif text-lg font-semibold">Não resolveu?</h2>
            <p className="mt-1 text-sm text-muted">Abra uma solicitação com o assunto já preenchido.</p>
            <Link to={`/ajuda/solicitacao?assunto=${a.category}&resumo=${encodeURIComponent(a.title)}`} className="btn btn-primary !min-h-10 text-sm no-underline">Falar com o suporte</Link>
          </section>
        </aside>
      </div>
    </div>
  );
}

const KINDS = [
  ['duvida', 'Dúvida', 'Quero entender como algo funciona'], ['problema', 'Problema', 'Algo não está funcionando'],
  ['pedido', 'Pedido', 'Quero mudar algo na conta ou assinatura'], ['sugestao', 'Sugestão', 'Tenho uma ideia para o jornal'],
] as const;

const ANEXO_TIPOS = 'image/png,image/jpeg,image/webp,application/pdf';
const ANEXO_MAX = 2_000_000;
async function enviarAnexos(ticketId: string, files: File[]): Promise<number> {
  let falhas = 0;
  for (const f of files) {
    try {
      if (f.size > ANEXO_MAX) throw new Error('grande');
      const buf = new Uint8Array(await f.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      await api(`/support/tickets/${ticketId}/attachments`, { method: 'POST', body: { filename: f.name.slice(0, 120), mime: f.type, dataBase64: btoa(bin) } });
    } catch { falhas++; }
  }
  return falhas;
}
const fmtBytes = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

function Anexos({ t }: { t: SupportTicketDto }) {
  if (!t.attachments?.length) return null;
  return (
    <ul className="m-0 mt-3 grid list-none gap-1 p-0 text-sm" aria-label="Anexos">
      {t.attachments.map((a) => (
        <li key={a.id}><a className="link" href={`/api/v1/support/attachments/${a.id}`} download>{a.filename}</a> <span className="text-xs text-muted">· {fmtBytes(a.sizeBytes)} · {a.author === 'equipe' ? 'equipe' : 'você'}</span></li>
      ))}
    </ul>
  );
}

export function AbrirSolicitacao() {
  const [sp] = useSearchParams();
  const me = useMe();
  const qc = useQueryClient();
  const [form, setForm] = useState(() => ({
    kind: (KINDS.find((k) => k[0] === sp.get('tipo'))?.[0] ?? 'problema') as (typeof KINDS)[number][0],
    category: (Object.keys(supportCategoryLabels).includes(sp.get('assunto') ?? '') ? sp.get('assunto') : 'tecnico') as HelpCategory,
    name: '', email: '', subject: sp.get('resumo') ?? '', body: '', errorCode: sp.get('codigo') ?? '', page: sp.get('pagina') ?? '', tech: true,
  }));
  const set = (k: string, v: unknown) => setForm((f) => ({ ...f, [k]: v }));
  const [files, setFiles] = useState<File[]>([]);
  const email = form.email || (me.data && !me.data.isGuest ? me.data.email : '');
  const name = form.name || me.data?.displayName || '';
  const send = useMutation({
    mutationFn: () => {
      const p = supportTicketInput.safeParse({
        kind: form.kind, category: form.category, name, email, subject: form.subject, body: form.body,
        errorCode: form.errorCode.trim().toUpperCase() || null, page: form.page || null,
        techInfo: form.tech ? { browser: navigator.userAgent.slice(0, 300), page: (form.page || document.referrer || location.pathname).slice(0, 300), at: new Date().toISOString() } : null,
      });
      if (!p.success) throw new ApiError(400, 'validation_error', p.error.issues[0]?.message ?? 'Confira os campos.');
      return api<{ id: string; protocol: string }>('/support/tickets', { method: 'POST', body: p.data })
        .then(async (r) => ({ ...r, falhas: files.length ? await enviarAnexos(r.id, files) : 0 }));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['support'] }),
  });
  if (!me.isLoading && !me.data) return <div className="mx-auto max-w-3xl px-4 py-12"><h1 className="font-serif text-3xl">Abrir uma solicitação</h1><p>Para acompanhar a resposta, <Link to="/entrar" className="link">entre ou continue como visitante</Link> antes de abrir a solicitação.</p></div>;
  const quick = MOST_READ.slice(0, 4).map(byslug).filter(Boolean) as HelpArticle[];
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16">
      <Crumbs items={[['Central de ajuda', '/ajuda'], ['Abrir solicitação']]} />
      <PageHead kicker="Ajuda" title="Abrir uma solicitação" lead="Antes de enviar, veja se uma destas respostas resolve:" />
      <div className="mt-3 flex flex-wrap gap-2">{quick.map((a) => <Link key={a.slug} to={`/ajuda/artigos/${a.slug}`} className="chip !px-3 !py-1 no-underline">{a.title}</Link>)}</div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {send.isSuccess ? (
          <section role="status" className="h-fit rounded-lg border border-primary bg-primary-soft p-5">
            <p className="m-0 flex items-center gap-2 font-semibold"><Check size={18} aria-hidden /> Solicitação enviada</p>
            <p className="mt-1 mb-3">Protocolo <strong className="tnum">{send.data.protocol}</strong>. Enviamos uma cópia para o seu e-mail.</p>
            {send.data.falhas > 0 && <p role="alert" className="mt-0 mb-3 text-sm text-danger">{send.data.falhas === 1 ? 'Um anexo não foi enviado' : `${send.data.falhas} anexos não foram enviados`} (use PNG, JPEG, WebP ou PDF de até 2 MB). Você pode anexar de novo na solicitação.</p>}
            <Link to={`/ajuda/solicitacoes?id=${send.data.id}`} className="link">Acompanhar solicitação</Link>
          </section>
        ) : (
          <form className="grid gap-4 rounded-lg border border-line bg-surface p-5" onSubmit={(e) => { e.preventDefault(); send.mutate(); }} noValidate>
            <fieldset className="m-0 border-0 p-0">
              <legend className="mb-2 text-sm font-semibold">Tipo de solicitação</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {KINDS.map(([v, l, h]) => (
                  <label key={v} className={`flex cursor-pointer gap-3 rounded-md border p-3 ${form.kind === v ? 'border-primary bg-primary-soft' : 'border-line'}`}>
                    <input type="radio" name="tipo" value={v} checked={form.kind === v} onChange={() => set('kind', v)} className="mt-1 accent-[var(--color-primary)]" />
                    <span><span className="block font-semibold">{l}</span><span className="block text-xs text-muted">{h}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="grid gap-1 text-sm font-semibold">Assunto
              <select className="input font-normal" value={form.category} onChange={(e) => set('category', e.target.value)}>
                {Object.entries(supportCategoryLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <span className="text-xs font-normal text-muted">Pedidos de correção em um estudo vão direto para a equipe editorial pelo “Sinalizar erro científico”.</span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-semibold">Nome<input className="input font-normal" autoComplete="name" value={name} onChange={(e) => set('name', e.target.value)} /></label>
              <label className="grid gap-1 text-sm font-semibold">E-mail para resposta<input type="email" className="input font-normal" autoComplete="email" value={email} onChange={(e) => set('email', e.target.value)} />{me.data && !me.data.isGuest && <span className="text-xs font-normal text-muted">Preenchido com o e-mail da sua conta.</span>}</label>
              <label className="grid gap-1 text-sm font-semibold">Código do erro (opcional)<input className="input font-normal uppercase" placeholder="ERR-504" value={form.errorCode} onChange={(e) => set('errorCode', e.target.value)} maxLength={9} /><span className="text-xs font-normal text-muted">Aparece no topo das páginas de erro.</span></label>
              <label className="grid gap-1 text-sm font-semibold">Página onde aconteceu (opcional)<input className="input font-normal" placeholder="Ex.: Edição do dia, artigo, assinatura" value={form.page} onChange={(e) => set('page', e.target.value)} maxLength={200} /></label>
            </div>
            <label className="grid gap-1 text-sm font-semibold">Resumo em uma linha<input className="input font-normal" placeholder="Ex.: a página do artigo não carrega no celular" value={form.subject} onChange={(e) => set('subject', e.target.value)} maxLength={160} /></label>
            <label className="grid gap-1 text-sm font-semibold">Descreva o que aconteceu<textarea rows={6} className="input py-2 font-normal" placeholder="O que você estava fazendo, o que esperava e o que apareceu na tela." value={form.body} onChange={(e) => set('body', e.target.value)} maxLength={5000} /><span className="text-xs font-normal text-muted">Não inclua dados de pacientes.</span></label>
            <label className="flex items-start gap-3 rounded-md border border-line p-3 text-sm">
              <input type="checkbox" checked={form.tech} onChange={(e) => set('tech', e.target.checked)} className="mt-1 accent-[var(--color-primary)]" />
              <span><span className="font-semibold">Enviar informações técnicas para agilizar a análise</span><span className="mt-1 block text-xs text-muted">Navegador e versão, página e horário. A conta já vai junto com a solicitação.</span></span>
            </label>
            {send.isError && <p role="alert" className="m-0 text-sm text-danger">{errMsg(send.error)}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn btn-primary" disabled={send.isPending}>{send.isPending ? 'Enviando…' : 'Enviar solicitação'}</button>
              <span className="text-xs text-muted">Você recebe um protocolo na hora e a resposta em até [PRAZO DE RESPOSTA].</span>
            </div>
            <label className="grid gap-1 text-sm font-semibold">Anexos (opcional)
              <input type="file" multiple accept={ANEXO_TIPOS} className="text-sm font-normal" onChange={(e) => setFiles([...(e.target.files ?? [])].slice(0, 5))} />
              <span className="text-xs font-normal text-muted">Até 5 arquivos PNG, JPEG, WebP ou PDF, com no máximo 2 MB cada. Não envie exames nem dados de pacientes.</span>
            </label>
          </form>
        )}
        <aside className="grid content-start gap-4">
          <section className="rounded-lg border border-line bg-surface p-4 text-sm">
            <h2 className="m-0 mb-2 font-serif text-lg font-semibold">Como acompanhamos</h2>
            <p className="m-0">Você recebe um <strong>protocolo</strong> por e-mail.</p>
            <p className="mt-1 mb-0">A equipe responde em até [PRAZO DE RESPOSTA].</p>
            <p className="mt-1 mb-0">Você acompanha e responde em <Link to="/ajuda/solicitacoes" className="link">Minhas solicitações</Link>.</p>
          </section>
          <section className="rounded-lg border border-line bg-surface p-4 text-sm">
            <h2 className="m-0 mb-2 font-serif text-lg font-semibold">Erro em um estudo?</h2>
            <p className="m-0">Use “Sinalizar erro científico” na própria análise. O relato chega à equipe editorial já ligado ao estudo, e as correções ficam visíveis na página.</p>
            <Link to="/jornal" className="link mt-2 inline-block">Abrir um estudo</Link>
          </section>
        </aside>
      </div>
    </div>
  );
}

export function MinhasSolicitacoes() {
  const [sp, setSp] = useSearchParams();
  const me = useMe();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'abertas' | 'encerradas' | 'todas'>('abertas');
  const [reply, setReply] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const selected = sp.get('id');
  const list = useQuery({ queryKey: ['support', 'list', me.data?.id], enabled: !!me.data, queryFn: () => api<{ items: SupportTicketDto[] }>('/support/tickets') });
  const one = useQuery({ queryKey: ['support', 'one', selected], enabled: !!selected && !!me.data, queryFn: () => api<SupportTicketDto>(`/support/tickets/${selected}`) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['support'] });
  const send = useMutation({ mutationFn: () => api(`/support/tickets/${selected}/messages`, { method: 'POST', body: { body: reply } }), onSuccess: () => { setReply(''); refresh(); } });
  const close = useMutation({ mutationFn: () => api(`/support/tickets/${selected}/close`, { method: 'POST', body: { rating } }), onSuccess: refresh });
  const anexar = useMutation({ mutationFn: (fs: File[]) => enviarAnexos(selected!, fs), onSuccess: refresh });
  if (!me.isLoading && !me.data) return <div className="mx-auto max-w-3xl px-4 py-12"><h1 className="font-serif text-3xl">Minhas solicitações</h1><p><Link to="/entrar" className="link">Entre</Link> para ver suas solicitações.</p></div>;
  const items = list.data?.items ?? [];
  const open = items.filter((t) => t.status !== 'encerrada');
  const shown = tab === 'abertas' ? open : tab === 'encerradas' ? items.filter((t) => t.status === 'encerrada') : items;
  const t = one.data;
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16">
      <Crumbs items={[['Central de ajuda', '/ajuda'], ['Minhas solicitações']]} />
      <PageHead kicker="Ajuda" title="Minhas solicitações" lead="Acompanhe o andamento e responda à equipe por aqui.">
        <Link to="/ajuda/solicitacao" className="btn btn-primary no-underline">Abrir nova solicitação</Link>
      </PageHead>
      <div role="tablist" aria-label="Filtrar solicitações" className="mt-6 flex gap-1 border-b border-line">
        {([['abertas', `Abertas (${open.length})`], ['encerradas', `Encerradas (${items.length - open.length})`], ['todas', 'Todas']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-11 border-b-2 px-3 text-sm ${tab === k ? 'border-primary font-semibold' : 'border-transparent text-muted'}`}>{l}</button>
        ))}
      </div>
      <div className="mt-4">
        {list.isLoading ? <Loading /> : list.error ? <ErrorState error={list.error} retry={() => list.refetch()} /> : shown.length ? <TicketTable items={shown} selected={selected} onOpen={(id) => setSp({ id })} /> : <p className="text-muted">Nenhuma solicitação aqui.</p>}
      </div>
      {selected && (
        <section aria-label="Conversa" className="mt-8 max-w-3xl rounded-lg border border-line bg-surface p-5">
          {one.isLoading ? <Loading /> : one.error ? <ErrorState error={one.error} /> : t && (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><p className="kicker m-0 text-muted tnum">{t.protocol} · {supportCategoryLabels[t.category]}</p><h2 className="mt-1 mb-0 font-serif text-xl font-semibold">{t.subject}</h2></div>
                <StatusChip s={t.status} />
              </div>
              <div className="mt-4"><Messages t={t} /></div>
              <Anexos t={t} />
              {t.status !== 'encerrada' ? (
                <>
                  <form className="mt-4 grid gap-2" onSubmit={(e) => { e.preventDefault(); if (reply.trim()) send.mutate(); }}>
                    <label htmlFor="resposta" className="text-sm font-semibold">Sua resposta</label>
                    <textarea id="resposta" rows={4} className="input py-2" value={reply} onChange={(e) => setReply(e.target.value)} maxLength={5000} />
                    {send.isError && <p role="alert" className="m-0 text-sm text-danger">{errMsg(send.error)}</p>}
                    <div className="flex flex-wrap items-center gap-3">
                      <button className="btn btn-primary" disabled={send.isPending || !reply.trim()}>Responder</button>
                      <label className="btn btn-ghost cursor-pointer text-sm">{anexar.isPending ? 'Enviando anexo…' : 'Anexar arquivo'}
                        <input type="file" multiple accept={ANEXO_TIPOS} className="sr-only" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) anexar.mutate(fs); }} />
                      </label>
                    </div>
                    {anexar.data ? <p role="alert" className="m-0 text-sm text-danger">Algum anexo não foi enviado (PNG, JPEG, WebP ou PDF de até 2 MB; até 5 por solicitação).</p> : null}
                  </form>
                  <div className="mt-6 border-t border-line pt-4">
                    <p className="m-0 font-semibold">Esta solicitação foi resolvida?</p>
                    <p className="mt-1 mb-2 text-xs text-muted">Ao encerrar, pedimos uma nota de 1 a 5 para o atendimento.</p>
                    <div role="radiogroup" aria-label="Nota do atendimento" className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rating === n} onClick={() => setRating(n)} className={`btn !min-h-9 !px-3 ${rating === n ? 'btn-primary' : 'btn-ghost'}`}>{n}</button>)}
                    </div>
                    <button type="button" className="btn btn-ghost mt-3" disabled={close.isPending} onClick={() => close.mutate()}>Marcar como resolvida</button>
                  </div>
                </>
              ) : <p className="mt-4 mb-0 text-sm text-muted">Solicitação encerrada{t.rating ? ` · nota ${t.rating}` : ''}.</p>}
            </>
          )}
        </section>
      )}
    </div>
  );
}

const LGPD_OPTIONS: Record<(typeof lgpdKinds)[number], [string, string]> = {
  acesso: ['Acessar meus dados', 'Receba uma cópia de tudo o que guardamos sobre você.'],
  correcao: ['Corrigir dados', 'Atualize informações incompletas ou erradas.'],
  exclusao: ['Excluir minha conta e dados', 'Apaga a conta, salvos, histórico e preferências.'],
  portabilidade: ['Portabilidade', 'Receba seus dados em arquivo JSON para levar a outro serviço.'],
  revogacao: ['Revogar consentimento', 'Pare de receber comunicações opcionais.'],
  compartilhamento: ['Saber com quem compartilhamos', 'Lista de operadores e finalidades.'],
};

export function PedidoLgpd() {
  const me = useMe();
  const [kind, setKind] = useState<(typeof lgpdKinds)[number]>('acesso');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [details, setDetails] = useState('');
  const accountEmail = me.data && !me.data.isGuest ? me.data.email : '';
  const send = useMutation({
    mutationFn: () => {
      const p = lgpdRequestInput.safeParse({ lgpdKind: kind, name, email: email || accountEmail, details: details || null });
      if (!p.success) throw new ApiError(400, 'validation_error', p.error.issues[0]?.message ?? 'Confira os campos.');
      return api<{ id: string; protocol: string }>('/support/lgpd', { method: 'POST', body: p.data });
    },
  });
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16">
      <Crumbs items={[['Central de ajuda', '/ajuda'], ['Privacidade e dados']]} />
      <PageHead kicker="Privacidade e dados (LGPD)" title="Pedido do titular de dados" lead="Exerça os seus direitos previstos na Lei Geral de Proteção de Dados. Alguns pedidos você resolve na hora, sem esperar." />
      <section className="mt-6 max-w-4xl rounded-lg border border-line bg-surface p-4">
        <p className="m-0 font-semibold">Resolva agora, sem pedido</p>
        <p className="mt-1 mb-3 text-sm text-muted">Em Preferências você já pode exportar seus dados (JSON) ou excluir a conta.</p>
        <Link to="/configuracoes" className="btn btn-ghost !min-h-10 text-sm no-underline">Abrir Preferências</Link>
      </section>
      {!me.isLoading && !me.data ? <p className="mt-6"><Link to="/entrar" className="link">Entre</Link> com a conta para fazer o pedido.</p> : send.isSuccess ? (
        <section role="status" className="mt-6 max-w-4xl rounded-lg border border-primary bg-primary-soft p-5">
          <p className="m-0 font-semibold">Pedido registrado</p>
          <p className="mt-1 mb-2">Protocolo <strong className="tnum">{send.data.protocol}</strong>. Confirmamos a identidade pelo e-mail da conta antes de atender.</p>
          <Link to={`/ajuda/solicitacoes?id=${send.data.id}`} className="link">Acompanhar pedido</Link>
        </section>
      ) : (
        <form className="mt-6 grid max-w-4xl gap-4 rounded-lg border border-line bg-surface p-5" onSubmit={(e) => { e.preventDefault(); send.mutate(); }} noValidate>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2 text-sm font-semibold">O que você quer fazer?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {lgpdKinds.map((k) => (
                <label key={k} className={`flex cursor-pointer gap-3 rounded-md border p-3 ${kind === k ? 'border-primary bg-primary-soft' : 'border-line'}`}>
                  <input type="radio" name="lgpd" checked={kind === k} onChange={() => setKind(k)} className="mt-1 accent-[var(--color-primary)]" />
                  <span><span className="block font-semibold">{LGPD_OPTIONS[k][0]}</span><span className="block text-xs text-muted">{LGPD_OPTIONS[k][1]}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold">Nome completo<input className="input font-normal" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="grid gap-1 text-sm font-semibold">E-mail da conta<input type="email" className="input font-normal" autoComplete="email" value={email || accountEmail} onChange={(e) => setEmail(e.target.value)} /><span className="text-xs font-normal text-muted">Confirmamos a identidade por esse e-mail antes de atender.</span></label>
          </div>
          <label className="grid gap-1 text-sm font-semibold">Detalhes (opcional)<textarea rows={4} className="input py-2 font-normal" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={3000} /></label>
          {send.isError && <p role="alert" className="m-0 text-sm text-danger">{errMsg(send.error)}</p>}
          <button className="btn btn-primary w-fit" disabled={send.isPending}>{send.isPending ? 'Enviando…' : 'Enviar pedido'}</button>
          <p className="m-0 text-xs text-muted">Respondemos em até [PRAZO LEGAL]. Encarregado de dados (DPO): [NOME DO ENCARREGADO] · [E-MAIL DO ENCARREGADO]. <Link to="/privacidade" className="link">Política de privacidade</Link>.</p>
        </form>
      )}
    </div>
  );
}

// Tela 46: pesquisa de 24/11/2026 que comparou as páginas de suporte das referências do projeto.
const COMPARE: [string, ...string[]][] = [
  ['Busca na central de ajuda', 'Sim', 'Não', 'Sim', 'Não', 'Não', 'Sim'],
  ['Categorias de ajuda', 'Sim', 'Parcial', 'Sim', 'Sim', 'Não', 'Sim'],
  ['Artigos mais procurados', 'Sim', 'Não', 'Sim', 'Não', 'Não', 'Sim'],
  ['Base de conhecimento (artigos)', 'Sim', 'Não', 'Sim', 'Sim', 'Não', 'Sim'],
  ['Formulário com tipo de solicitação', 'Não', 'Não', 'Sim', 'Não', 'Não', 'Sim'],
  ['Anexos no formulário', 'Não', 'Não', 'Sim', 'Não', 'Sim', 'Pendente'],
  ['Dados técnicos enviados junto', 'Não', 'Não', 'Sim', 'Não', 'Sim', 'Sim'],
  ['Contatos por departamento', 'Não', 'Sim', 'Não', 'Não', 'Não', 'Sim'],
  ['Horário e prazo de atendimento', 'Não', 'Sim', 'Não', 'Não', 'Não', 'A definir'],
  ['Protocolo e acompanhamento', 'Não', 'Não', 'Não', 'Não', 'Parcial', 'Sim'],
  ['Autoatendimento de assinatura e conta', 'Sim', 'Sim', 'Não', 'Não', 'Não', 'Sim'],
  ['Pedido de dados pessoais (LGPD)', 'Não', 'Não', 'Não', 'Não', 'Não', 'Sim'],
  ['Caminho para relatar erro em estudo', 'Não', 'Parcial', 'Sim', 'Não', 'Parcial', 'Sim'],
  ['Status da plataforma', 'Não', 'Não', 'Não', 'Não', 'Não', 'Sim'],
  ['Declaração de acessibilidade', 'Sim', 'Sim', 'Sim', 'Não', 'Não', 'Pendente'],
  ['Aviso “não damos orientação médica”', 'Não', 'Sim', 'Não', 'Não', 'Sim', 'Sim'],
  ['“Este artigo ajudou?”', 'Não', 'Não', 'Não', 'Não', 'Não', 'Sim'],
];
export function ComparativoSuporte() {
  const cols = ['The Lancet (Elsevier)', 'JAMA Network', 'NLM (PubMed)', 'PubMed Help', 'Index Discovery antes', 'Index Discovery agora'];
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 pb-16">
      <PageHead kicker="Pesquisa · 24/11/2026" title="Comparativo: páginas de suporte" lead="Páginas de ajuda das referências citadas no projeto, lidas na data da pesquisa. Na coluna “agora”, “Pendente” e “A definir” marcam o que ainda não está pronto." />
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <section className="rounded-lg border border-line bg-surface p-5 text-sm">
          <h2 className="m-0 mb-2 font-serif text-xl font-semibold">O que foi implementado</h2>
          <ul className="m-0 grid gap-1 pl-5"><li>Central de ajuda com busca, 6 categorias e artigos.</li><li>Formulário com tipo de solicitação e dados técnicos opcionais.</li><li>Protocolo com acompanhamento e troca de mensagens.</li><li>Pedido do titular de dados (LGPD) com atalhos para exportar e excluir.</li><li>Artigo de ajuda com passos e “Este artigo ajudou?”.</li><li>Indicador de status da plataforma.</li></ul>
        </section>
        <section className="rounded-lg border border-line bg-surface p-5 text-sm">
          <h2 className="m-0 mb-2 font-serif text-xl font-semibold">Decisões e pendências</h2>
          <ul className="m-0 grid gap-1 pl-5"><li>Mantido o aviso de que o suporte não dá orientação médica.</li><li>Erros em estudos seguem pelo “Sinalizar erro científico”, que já existe no app.</li><li>Sem telefone e chat: só fazem sentido com equipe dedicada.</li><li>Anexos e declaração de acessibilidade ficam para depois.</li><li>Dados entre colchetes (prazos, e-mails, horários, DPO) precisam ser definidos.</li></ul>
        </section>
      </div>
      <div className="mt-8 overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
          <caption className="sr-only">Comparativo de recursos de suporte</caption>
          <thead><tr className="border-b border-line text-xs uppercase"><th scope="col" className="py-2 pr-3">Recurso</th>{cols.map((c, i) => <th key={c} scope="col" className={`py-2 pr-3 ${i === 5 ? 'bg-primary-soft' : ''}`}>{c}</th>)}</tr></thead>
          <tbody>{COMPARE.map(([r, ...v]) => <tr key={r} className="border-b border-line"><th scope="row" className="py-2 pr-3 font-normal">{r}</th>{v.map((x, i) => <td key={i} className={`py-2 pr-3 ${i === 5 ? 'bg-primary-soft' : ''} ${x === 'Sim' ? 'font-semibold text-primary' : x === 'Não' ? 'text-muted' : 'text-warning'}`}>{x}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

// Seção 09 · Transparência e controle de dados: tudo PLANEJADO; nada de medição está ativo.
export function Transparencia() {
  const rows = [
    ['scientific_content_opened', 'Medir uso de conteúdo científico', 'Conta, conteúdo, momento', 'O conteúdo abre normalmente; o evento não é registrado.'],
    ['content_saved / content_unsaved', 'Interesse explícito em conteúdo', 'Conta, conteúdo, transição confirmada', 'Salvar continua funcionando; o evento analítico não é registrado.'],
    ['source_link_selected', 'Intenção de consultar a fonte original', 'Conta, conteúdo, fonte permitida', 'O link abre normalmente; a medição não bloqueia a navegação.'],
    ['discovery_results_presented / discovery_result_selected', 'Descoberta sem resultado ou fricção na busca', 'Contagem de resultados e contexto; nunca o texto da busca', 'A busca funciona normalmente.'],
  ];
  return (
    <div className="mx-auto max-w-5xl px-4 pt-8 pb-16">
      <PageHead kicker="Privacidade · lado do usuário · planejado" title="Transparência e controle sobre a medição" lead="Como a medição de utilização será explicada e controlada, quando for decidida." />
      <p className="mt-6 rounded-md border border-warning bg-warning-soft px-4 py-3 text-sm text-warning"><strong>Em planejamento.</strong> Nenhum SDK, cookie, listener ou envio de eventos de medição está ativo. Esta tela mostra como a transparência e o controle ficariam depois de definidos finalidades, bases legais e retenção. Nada aqui decide base legal nem declara conformidade.</p>
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <section className="rounded-lg border border-primary bg-surface p-4 text-sm"><h2 className="m-0 mb-2 font-serif text-lg font-semibold">Como usaríamos dados de utilização</h2><p className="m-0">Quando a medição existir, vamos contar ações científicas de contas autenticadas (abrir um estudo, salvar, abrir a fonte) para entender o que é útil.</p><p className="mt-2 mb-0">Não gravamos o texto das suas buscas e não usamos replay de sessão, gravação de tela, captura de teclas nem identificadores entre sites. Não inferimos saúde pessoal a partir do que você lê.</p><p className="mt-2 mb-0">Abrir não prova que você leu; clicar na fonte não prova consulta integral.</p></section>
        <section className="rounded-lg border border-line bg-surface p-4 text-sm"><h2 className="m-0 mb-2 font-serif text-lg font-semibold">Seu controle</h2><label className="flex gap-2 text-muted"><input type="checkbox" disabled /> Permitir a medição da minha utilização científica</label><p className="mt-2 mb-0 text-xs text-muted">Sem caixa pré-marcada. Controle desativado enquanto a medição não existir. Se a base for consentimento, ele será específico, com prova mínima e revogação. <span className="chip">a definir</span></p><div className="mt-3 grid gap-2"><Link to="/configuracoes" className="btn btn-ghost !min-h-10 text-sm no-underline">Exportar ou excluir meus dados</Link><Link to="/ajuda/lgpd" className="btn btn-ghost !min-h-10 text-sm no-underline">Pedido do titular (LGPD)</Link></div></section>
        <section className="rounded-lg border border-line bg-surface p-4 text-sm"><h2 className="m-0 mb-2 font-serif text-lg font-semibold">Menores de 18 anos</h2><p className="m-0">Perfilamento comportamental adicional fica indisponível para contas identificadas como menores até haver tratamento aprovado. O acesso científico já autorizado não muda.</p><p className="mt-2 mb-0 text-xs text-muted">Dependência: política de idade mínima. <span className="chip">a definir</span></p></section>
      </div>
      <h2 className="mt-10 mb-3 font-serif text-2xl font-semibold">Matriz de tratamento por evento (esqueleto, sem conclusões jurídicas)</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse text-left text-sm">
          <thead><tr className="border-b border-line text-xs uppercase">{['Evento (nome técnico)', 'Finalidade', 'Dados', 'Base legal', 'Retenção', 'Efeito de recusa ou revogação'].map((h) => <th key={h} scope="col" className="py-2 pr-3">{h}</th>)}</tr></thead>
          <tbody>{rows.map(([e, f, d, r]) => <tr key={e} className="border-b border-line align-top"><td className="py-2 pr-3 font-mono text-xs">{e}</td><td className="py-2 pr-3">{f}</td><td className="py-2 pr-3">{d}</td><td className="py-2 pr-3 text-warning">[A DEFINIR/VALIDAR]</td><td className="py-2 pr-3 text-warning">[A DEFINIR]</td><td className="py-2 pr-3">{r}</td></tr>)}</tbody>
        </table>
      </div>
      <h2 className="mt-10 mb-3 font-serif text-2xl font-semibold">O que nunca vai nos eventos</h2>
      <table className="w-full border-collapse text-left text-sm">
        <thead><tr className="border-b border-line text-xs uppercase"><th scope="col" className="py-2 pr-3">Proibido</th><th scope="col" className="py-2">Motivo</th></tr></thead>
        <tbody>
          <tr className="border-b border-line"><td className="py-2 pr-3">Nome, e-mail, texto livre de busca, URL completa, referrer completo, tokens, trechos de artigos</td><td className="py-2">Cada evento tem lista permitida própria; não existe campo livre.</td></tr>
          <tr className="border-b border-line"><td className="py-2 pr-3">IP completo, user-agent bruto, coordenadas, fingerprint, identificador publicitário</td><td className="py-2">Não são atributos analíticos por padrão; segurança tem tratamento separado.</td></tr>
          <tr className="border-b border-line"><td className="py-2 pr-3">Dados clínicos, listas individuais para anunciantes</td><td className="py-2">Fora do escopo; relatórios externos desligados até decisão formal.</td></tr>
        </tbody>
      </table>
    </div>
  );
}
