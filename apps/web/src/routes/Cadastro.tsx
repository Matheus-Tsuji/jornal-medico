// Cadastro estendido (Figma FINAL, seção 05): vem logo depois de "Criar conta".
// Dados pessoais, formação e interesses científicos gravam na conta (/me/cadastro); temas seguidos vão para /me/preferences.
import { useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import type { Topic } from '@jm/contracts';
import { api, ApiError, useMe, useTopics } from '../lib/api';
import { COUNTRIES, LANGUAGES, PUBLICATION_TYPES, RESEARCH_TOPICS, SECTIONS, UFS, pullDraft, readDraft, validBirth, writeDraft, type Field } from '../lib/cadastro';
import { Loading } from '../components/ui';

function Shell({ kicker, title, lead, back, children }: { kicker?: string; title: string; lead?: string; back?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-[16rem_minmax(0,1fr)] md:gap-12 md:py-14">
      <header className="md:sticky md:top-20 md:self-start">
        {back}
        {kicker && <p className="kicker m-0 text-muted">{kicker}</p>}
        <h1 className="mt-2 mb-0 font-serif text-3xl leading-tight font-semibold">{title}</h1>
        {lead && <p className="mt-3 mb-0 font-serif text-muted">{lead}</p>}
      </header>
      <div className="min-w-0 md:border-l md:border-line md:pl-12">{children}</div>
    </div>
  );
}

const LocalNote = () => <p className="m-0 text-xs text-muted">Estes dados ficam na sua conta e você pode mudá-los quando quiser em Perfil.</p>;

/** Abre a tela só depois de trazer o cadastro da conta (as telas leem o rascunho ao montar). */
export function comCadastro<P extends object>(Tela: ComponentType<P>) {
  return function ComCadastro(props: P) {
    const q = useQuery({ queryKey: ['cadastro'], queryFn: pullDraft, staleTime: 0, gcTime: 0 });
    return q.isLoading ? <div className="mx-auto max-w-5xl px-4 py-10"><Loading /></div> : <Tela {...props} />;
  };
}

/** Seleção múltipla em chips (Figma: listas com "Selecione…"). */
function MultiChips({ id, options, value, onChange }: { id: string; options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div id={id} role="group" className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o);
        return <button key={o} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])} className={`chip !px-3 !py-1 ${on ? 'chip-ok' : ''}`}>{o}</button>;
      })}
    </div>
  );
}

function CountryInput({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="relative">
      <input id={id} list={`${id}-lista`} className="input !pr-9" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="country-name" />
      <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
      <datalist id={`${id}-lista`}>{COUNTRIES.map((c) => <option key={c} value={c} />)}</datalist>
    </div>
  );
}

export function DadosPessoais() {
  const nav = useNavigate();
  const saved = readDraft().pessoais ?? {};
  const [birth, setBirth] = useState(saved.nascimento ?? '');
  const [country, setCountry] = useState(saved.pais ?? '');
  const [state, setState] = useState(saved.estado ?? '');
  const [city, setCity] = useState(saved.cidade ?? '');
  const [tried, setTried] = useState(false);
  const birthErr = tried && !validBirth(birth);
  const brasil = country.trim().toLowerCase() === 'brasil';
  const mask = (v: string) => v.replace(/\D/g, '').slice(0, 8).replace(/^(\d{2})(\d)/, '$1/$2').replace(/^(\d{2}\/\d{2})(\d)/, '$1/$2');
  const submit = () => {
    setTried(true);
    if (!validBirth(birth)) return;
    writeDraft({ pessoais: { nascimento: birth, pais: country.trim(), estado: state.trim(), cidade: city.trim() } });
    nav('/perfil/formacao');
  };
  return (
    <Shell kicker="Cadastro / Perfil" title="Dados pessoais" lead="Conte-nos um pouco sobre você.">
      <form className="grid max-w-md gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        <label className="grid gap-1 text-sm font-semibold">Data de nascimento
          <span className="relative">
            <input inputMode="numeric" autoComplete="bday" className={`input !pr-9 font-normal ${birthErr ? '!border-danger' : ''}`} placeholder="DD / MM / AAAA" value={birth} onChange={(e) => setBirth(mask(e.target.value))} aria-invalid={birthErr} aria-describedby={birthErr ? 'nasc-erro' : undefined} />
            <Calendar size={16} aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
          </span>
          {birthErr && <span id="nasc-erro" role="alert" className="text-xs font-normal text-danger">Informe uma data de nascimento válida.</span>}
        </label>
        <label className="grid gap-1 text-sm font-semibold" htmlFor="pais">País de origem</label>
        <div className="-mt-3"><CountryInput id="pais" value={country} onChange={(v) => { setCountry(v); setState(''); }} placeholder="Busque ou selecione um país" /></div>
        <label className="grid gap-1 text-sm font-semibold">Estado
          {brasil
            ? <select className="input font-normal" value={state} onChange={(e) => setState(e.target.value)}><option value="">Selecione o estado</option>{UFS.map((u) => <option key={u}>{u}</option>)}</select>
            : <input className="input font-normal" disabled={!country.trim()} placeholder={country.trim() ? 'Informe o estado ou a região' : 'Selecione primeiro o país'} value={state} onChange={(e) => setState(e.target.value)} />}
          <span className="text-xs font-normal text-muted">Sem catálogo? Você poderá informar a região manualmente.</span>
        </label>
        <label className="grid gap-1 text-sm font-semibold">Cidade (opcional)
          <input className="input font-normal" autoComplete="address-level2" placeholder="Busque ou informe sua cidade" value={city} onChange={(e) => setCity(e.target.value)} disabled={brasil && !state} />
          <span className="text-xs font-normal text-muted">No Brasil, selecione a UF antes de escolher a cidade.</span>
        </label>
        <button className="btn btn-primary">Continuar</button>
        <button type="button" className="btn btn-ghost" onClick={() => nav(-1)}>Voltar</button>
        <LocalNote />
      </form>
    </Shell>
  );
}

const summary = (v: Record<string, string | string[]> | undefined) => {
  const parts = Object.values(v ?? {}).flat().filter(Boolean) as string[];
  return parts.length ? parts.slice(0, 3).join(' · ') + (parts.length > 3 ? ' …' : '') : null;
};

export function FormacaoExperiencia() {
  const secoes = readDraft().secoes ?? {};
  return (
    <Shell kicker="Perfil / Edição" title="Formação e experiência" lead="Conte sua trajetória de formação e trabalho. Você pode atualizar essas informações quando quiser.">
      <ul className="m-0 grid list-none gap-3 p-0">
        {SECTIONS.map((s) => {
          const sum = summary(secoes[s.key]);
          return (
            <li key={s.key}>
              <Link to={`/perfil/formacao/${s.key}`} className="flex items-center justify-between gap-4 rounded-md border border-line bg-surface p-4 text-ink no-underline hover:border-ink">
                <span><span className="block font-semibold">{s.title}</span><span className="block text-sm text-muted">{sum ?? 'Não informado · Opcional'}</span></span>
                <span className="inline-flex shrink-0 items-center text-sm font-semibold text-primary">{sum ? 'Editar' : 'Adicionar'} <ChevronRight size={16} aria-hidden /></span>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-6 flex flex-wrap gap-2"><Link to="/perfil/interesses" className="btn btn-primary no-underline">Continuar para interesses</Link><Link to="/jornal" className="btn btn-ghost no-underline">Preencher depois</Link></div>
      <div className="mt-4"><LocalNote /></div>
    </Shell>
  );
}

function FieldInput({ f, value, onChange }: { f: Field; value: string | string[] | undefined; onChange: (v: string | string[]) => void }) {
  const id = `campo-${f.key}`;
  const control = f.kind === 'select'
    ? <select id={id} className="input font-normal" value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)}><option value="">{f.placeholder}</option>{f.options!.map((o) => <option key={o}>{o}</option>)}</select>
    : f.kind === 'multi'
      ? <MultiChips id={id} options={f.options!} value={(value as string[]) ?? []} onChange={onChange} />
      : f.kind === 'country'
        ? <CountryInput id={id} value={(value as string) ?? ''} onChange={onChange} placeholder={f.placeholder} />
        : f.kind === 'countries'
          ? <div className="grid gap-2"><CountryInput id={id} value="" onChange={(v) => { if (COUNTRIES.includes(v) && !((value as string[]) ?? []).includes(v)) onChange([...((value as string[]) ?? []), v]); }} placeholder={f.placeholder} /><MultiChips id={`${id}-sel`} options={(value as string[]) ?? []} value={(value as string[]) ?? []} onChange={onChange} /></div>
          : <input id={id} className="input font-normal" placeholder={f.placeholder} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} maxLength={300} />;
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-sm font-semibold">{f.label}</label>
      {control}
      {f.hint && <span className="text-xs text-muted">{f.hint}</span>}
    </div>
  );
}

export function SecaoFormacao() {
  const { secao = '' } = useParams();
  const nav = useNavigate();
  const s = SECTIONS.find((x) => x.key === secao);
  const [vals, setVals] = useState<Record<string, string | string[]>>(() => readDraft().secoes?.[secao] ?? {});
  const [msg, setMsg] = useState<'ok' | 'erro' | null>(null);
  if (!s) return <Shell title="Seção não encontrada"><Link to="/perfil/formacao" className="link">Voltar às seções</Link></Shell>;
  const save = () => {
    const ok = writeDraft({ secoes: { ...readDraft().secoes, [s.key]: vals } });
    setMsg(ok ? 'ok' : 'erro');
    if (ok) setTimeout(() => nav('/perfil/formacao'), 700);
  };
  return (
    <Shell title={s.title} back={<Link to="/perfil/formacao" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-ink no-underline"><ChevronLeft size={16} aria-hidden /> Voltar às seções</Link>}>
      <form className="grid max-w-xl gap-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
        {s.fields.map((f) => <FieldInput key={f.key} f={f} value={vals[f.key]} onChange={(v) => setVals((o) => ({ ...o, [f.key]: v }))} />)}
        {msg === 'ok' && <p role="status" className="m-0 text-sm text-primary">Alterações salvas neste navegador.</p>}
        {msg === 'erro' && <p role="alert" className="m-0 text-sm text-danger">Não foi possível salvar: o navegador bloqueou o armazenamento local.</p>}
        <button className="btn btn-primary">Salvar alterações</button>
        <button type="button" className="btn btn-ghost" onClick={() => nav('/perfil/formacao')}>Cancelar</button>
        <LocalNote />
      </form>
    </Shell>
  );
}

/** Agrupa a taxonomia real do jornal: Odontologia num grupo, demais áreas em Medicina. */
function groupsOf(topics: Topic[]) {
  const enabled = topics.filter((t) => t.enabled && t.level !== 'tema');
  const rootOf = (t: Topic): string => { let cur = t; while (cur.parentSlug) { const p = topics.find((x) => x.slug === cur.parentSlug); if (!p) break; cur = p; } return cur.slug; };
  return {
    medicina: enabled.filter((t) => rootOf(t) !== 'odontologia'),
    odontologia: enabled.filter((t) => rootOf(t) === 'odontologia' && t.slug !== 'odontologia'),
  };
}

function InterestGroup({ title, items, chosen, toggle }: { title: string; items: Topic[]; chosen: string[]; toggle: (slug: string) => void }) {
  return (
    <details className="group rounded-md border border-line bg-surface">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-semibold">{title}<span aria-hidden className="text-muted">+</span></summary>
      <div className="flex flex-wrap gap-1.5 px-3 pb-3">{items.map((t) => <button key={t.slug} type="button" aria-pressed={chosen.includes(t.slug)} onClick={() => toggle(t.slug)} className={`chip !px-3 !py-1 ${chosen.includes(t.slug) ? 'chip-ok' : ''}`}>{t.label}</button>)}</div>
    </details>
  );
}

function OptionalGroup({ title, options, value, onChange }: { title: string; options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <details className="rounded-md border border-line bg-surface">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-semibold"><span>{title}<span className="block text-xs font-normal text-muted">Opcional</span></span><span aria-hidden className="text-muted">+</span></summary>
      <div className="px-3 pb-3"><MultiChips id={title} options={options} value={value} onChange={onChange} /></div>
    </details>
  );
}

export function InteressesCientificos() {
  const me = useMe();
  const topics = useTopics();
  const nav = useNavigate();
  const qc = useQueryClient();
  const draft = readDraft().interesses;
  const [sel, setSel] = useState<string[] | null>(null);
  const [research, setResearch] = useState<string[]>(draft?.pesquisa ?? []);
  const [types, setTypes] = useState<string[]>(draft?.tipos ?? []);
  const [langs, setLangs] = useState<string[]>(draft?.idiomas ?? []);
  const [none, setNone] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [q, setQ] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const chosen = sel ?? me.data?.preferences.topics ?? [];
  const groups = useMemo(() => groupsOf(topics.data ?? []), [topics.data]);
  const label = (slug: string) => topics.data?.find((t) => t.slug === slug)?.label ?? slug;
  const toggle = (slug: string) => { setNone(false); setSel(chosen.includes(slug) ? chosen.filter((s) => s !== slug) : [...chosen, slug]); };
  const save = useMutation({
    mutationFn: async () => {
      await api('/me/preferences', { method: 'PATCH', body: { topics: none ? [] : chosen, sources: me.data?.preferences.sources ?? [] } });
      if (me.data && !me.data.onboarded) await api('/me', { method: 'PATCH', body: { onboarded: true } });
      writeDraft({ interesses: { pesquisa: none ? [] : research, tipos: types, idiomas: langs } });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['me'] }),
  });
  if (me.isLoading || topics.isLoading) return <div className="mx-auto max-w-5xl px-4"><Loading /></div>;
  if (!me.data) return <Shell title="Interesses científicos"><p><Link to="/entrar" className="link">Entre</Link> para escolher seus interesses.</p></Shell>;
  const matches = q.trim().length > 1 ? [...groups.medicina, ...groups.odontologia].filter((t) => t.label.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];
  return (
    <Shell kicker="Perfil / Interesses" title="Interesses científicos" lead="Escolha os assuntos e as publicações que você deseja acompanhar.">
      <div className="grid max-w-xl gap-3">
        <h2 className="m-0 font-serif text-xl font-semibold">Áreas e temas de interesse</h2>
        <p className="-mt-2 mb-0 text-xs text-muted">Pesquise ou explore os agrupamentos.</p>
        <div className="relative">
          <label htmlFor="busca-temas" className="sr-only">Buscar áreas e temas</label>
          <input id="busca-temas" className="input !pl-9" placeholder="Buscar áreas e temas" value={q} onChange={(e) => setQ(e.target.value)} />
          <Search size={16} aria-hidden className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          {matches.length > 0 && (
            <ul role="listbox" aria-label="Sugestões" className="absolute inset-x-0 top-full z-10 m-0 mt-1 list-none rounded-md border border-line bg-surface p-1 shadow-lg">
              {matches.map((t) => <li key={t.slug}><button type="button" role="option" aria-selected={chosen.includes(t.slug)} onClick={() => { toggle(t.slug); setQ(''); }} className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-primary-soft">{t.label}</button></li>)}
            </ul>
          )}
        </div>
        <p className="kicker m-0 text-muted">Suas escolhas</p>
        {chosen.length || research.length ? (
          <div className="flex flex-wrap gap-1.5">
            {chosen.map((s) => <button key={s} type="button" onClick={() => toggle(s)} className="chip chip-ok !px-3 !py-1">{label(s)} <X size={12} aria-label="remover" /></button>)}
            {research.map((s) => <button key={s} type="button" onClick={() => setResearch(research.filter((x) => x !== s))} className="chip chip-ok !px-3 !py-1">{s} <X size={12} aria-label="remover" /></button>)}
          </div>
        ) : <p className="m-0 text-sm text-muted">Nenhum interesse selecionado.</p>}
        <InterestGroup title="Medicina e cuidado em saúde" items={groups.medicina} chosen={chosen} toggle={toggle} />
        <InterestGroup title="Odontologia e saúde bucal" items={groups.odontologia} chosen={chosen} toggle={toggle} />
        <details className="rounded-md border border-line bg-surface">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-semibold">Pesquisa e temas compartilhados<span aria-hidden className="text-muted">+</span></summary>
          <div className="px-3 pb-3"><MultiChips id="pesquisa" options={RESEARCH_TOPICS} value={research} onChange={(v) => { setNone(false); setResearch(v); }} /></div>
        </details>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={none} onChange={(e) => { if (e.target.checked && (chosen.length || research.length)) { setConfirm(true); dialog.current?.showModal(); } else setNone(e.target.checked); }} />
          Ainda não defini meus interesses
        </label>
        <OptionalGroup title="Tipos de publicação" options={PUBLICATION_TYPES} value={types} onChange={setTypes} />
        <OptionalGroup title="Idiomas de leitura" options={LANGUAGES} value={langs} onChange={setLangs} />
        {save.isSuccess && <p role="status" className="m-0 rounded-md bg-primary-soft px-3 py-2 text-sm text-primary">Alterações salvas com sucesso.</p>}
        {save.isError && <p role="alert" className="m-0 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">Não foi possível salvar. Tente novamente.{save.error instanceof ApiError && save.error.status !== 500 ? ` (${save.error.message})` : ''}</p>}
        <button type="button" className="btn btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Salvando…' : save.isError ? 'Tentar novamente' : 'Salvar alterações'}</button>
        <button type="button" className="btn btn-ghost" onClick={async () => { if (!me.data!.onboarded) await api('/me', { method: 'PATCH', body: { onboarded: true } }).catch(() => {}); await qc.invalidateQueries({ queryKey: ['me'] }); nav('/jornal'); }}>{save.isSuccess ? 'Ir para a edição de hoje' : 'Escolher depois'}</button>
        <p className="m-0 text-xs text-muted">O conteúdo geral continua disponível. Áreas e temas vão para a sua conta; pesquisa, tipos de publicação e idiomas ficam neste navegador por enquanto.</p>
      </div>
      <dialog ref={dialog} aria-labelledby="alterar-titulo" className="m-auto max-w-sm rounded-lg border border-line bg-surface p-5 text-ink backdrop:bg-black/50" onClose={() => setConfirm(false)}>
        <h2 id="alterar-titulo" className="m-0 text-lg font-semibold">Alterar suas escolhas?</h2>
        <p className="mt-2 text-sm text-muted">Esta opção remove as escolhas anteriores. Você pode cancelar e mantê-las.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => dialog.current?.close()}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={() => { setSel([]); setResearch([]); setNone(true); dialog.current?.close(); }} autoFocus={confirm}>Confirmar</button>
        </div>
      </dialog>
    </Shell>
  );
}
