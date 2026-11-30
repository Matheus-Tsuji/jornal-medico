import { useMemo, useState } from 'react';
import type { Topic } from '@jm/contracts';
import { Check, Search, X } from 'lucide-react';

// Seletor de interesses no padrão de "chips" (Medium, Pinterest, Spotify): uma área por vez em abas, subáreas como
// cartões e temas como chips; busca atravessa tudo; os escolhidos ficam visíveis no topo e saem com um toque.
// Cada chip é um checkbox nativo escondido dentro do <label> (teclado, leitor de tela e testes continuam funcionando).

function Chip({ t, checked, onToggle, strong = false, tone = '', plain = false }: { t: Topic; checked: boolean; onToggle: (slug: string) => void; strong?: boolean; tone?: 'tag' | 'box' | ''; plain?: boolean }) {
  return (
    <label className={`topic-chip ${checked ? 'is-on' : ''} ${strong ? 'is-strong' : ''} ${tone ? `is-${tone}` : ''}`}>
      <input type="checkbox" className="topic-chip-input" checked={checked} onChange={() => onToggle(t.slug)} />
      {checked && !plain && <Check size={14} aria-hidden />}
      <span>{t.label}</span>
    </label>
  );
}

/** Seleção de interesses (área → subárea → tema). Só itens habilitados aparecem. */
export default function TopicPicker({ topics, value, onChange, variant = 'abas' }: { topics: Topic[]; value: string[]; onChange: (v: string[]) => void; variant?: 'abas' | 'lista' }) {
  const sel = new Set(value);
  const enabled = useMemo(() => topics.filter((t) => t.enabled), [topics]);
  const children = (slug: string) => enabled.filter((t) => t.parentSlug === slug);
  const descendants = (slug: string): string[] => children(slug).flatMap((c) => [c.slug, ...descendants(c.slug)]);
  // Cascata: marcar área/subárea marca tudo o que está dentro; desmarcar tira tudo. Desmarcar um tema tira os "pais";
  // marcar o último tema que faltava marca o pai também.
  const toggle = (slug: string) => {
    const n = new Set(sel);
    const on = !n.has(slug);
    for (const s of [slug, ...descendants(slug)]) { if (on) n.add(s); else n.delete(s); }
    for (let p = bySlug.get(slug)?.parentSlug; p; p = bySlug.get(p)?.parentSlug) {
      const kids = children(p);
      if (on && kids.length > 0 && kids.every((k) => n.has(k.slug))) n.add(p);
      else if (!on) n.delete(p);
      else break;
    }
    onChange([...n]);
  };
  const areas = enabled.filter((t) => t.level === 'area');
  const [area, setArea] = useState(areas[0]?.slug ?? '');
  const [q, setQ] = useState('');
  const bySlug = new Map(topics.map((t) => [t.slug, t]));
  const areaOf = (t: Topic): string => (t.parentSlug ? areaOf(bySlug.get(t.parentSlug) ?? t) : t.slug);
  const countIn = (a: string) => value.filter((s) => { const t = bySlug.get(s); return t && areaOf(t) === a; }).length;

  const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const hits = q.trim() ? enabled.filter((t) => norm(t.label).includes(norm(q.trim()))).slice(0, 40) : [];
  const current = areas.find((a) => a.slug === area) ?? areas[0];

  return (
    <div className="grid gap-5">
      {/* Escolhidos (a lista do Figma 20 não tem este bloco: mostra só a contagem no fim) */}
      {variant !== 'lista' && <div className="topic-selected" aria-live="polite">
        {value.length === 0 ? (
          <p className="m-0 text-sm text-muted">Nenhum tema escolhido ainda. Toque nos temas abaixo para seguir.</p>
        ) : (
          <>
            <p className="m-0 text-sm font-semibold">{value.length} {value.length === 1 ? 'escolhido' : 'escolhidos'}</p>
            <div className="flex flex-wrap gap-1.5">
              {value.map((s) => bySlug.get(s)).filter(Boolean).map((t) => (
                <button key={t!.slug} type="button" className="topic-chip is-on" onClick={() => toggle(t!.slug)} aria-label={`Remover ${t!.label}`}>
                  {t!.label} <X size={13} aria-hidden />
                </button>
              ))}
              <button type="button" className="link text-sm" onClick={() => onChange([])}>Limpar</button>
            </div>
          </>
        )}
      </div>}

      {/* Busca */}
      <label className={`topic-search ${variant === 'lista' ? 'is-flat' : ''}`}>
        {variant !== 'lista' && <Search size={18} aria-hidden className="text-muted" />}
        <span className="sr-only">Buscar tema</span>
        <input type="search" className="w-full bg-transparent outline-none" placeholder={variant === 'lista' ? 'Buscar tema, especialidade ou palavra-chave' : 'Buscar tema (ex.: diabetes, endodontia, pré-natal)'} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>

      {q.trim() ? (
        <div className="grid gap-2">
          <p className="m-0 text-sm text-muted">{hits.length ? `${hits.length} resultado${hits.length > 1 ? 's' : ''}` : 'Nenhum tema encontrado.'}</p>
          <div className="flex flex-wrap gap-2">{hits.map((t) => <Chip key={t.slug} t={t} checked={sel.has(t.slug)} onToggle={toggle} />)}</div>
        </div>
      ) : (
        variant === 'lista' ? (
          /* Todas as áreas de uma vez, em cartões (Figma FINAL 20 · Preferências): área → subáreas → temas. */
          <div className="grid gap-5">
            {areas.map((a) => {
              const subs = children(a.slug);
              const comTemas = subs.filter((sa) => children(sa.slug).length > 0);
              const soSub = subs.filter((sa) => children(sa.slug).length === 0);
              const ativa = countIn(a.slug) > 0;
              return (
                <section key={a.slug} aria-label={a.label} className="rounded-lg border border-line bg-surface p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <Chip t={a} checked={sel.has(a.slug)} onToggle={toggle} strong tone="tag" plain />
                    <button type="button" className={`rounded-md border px-3.5 py-2 text-xs ${ativa ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted'} hover:text-primary`} onClick={() => toggle(a.slug)}>{sel.has(a.slug) ? 'Remover a área toda' : 'Selecionar toda a área'}</button>
                  </div>
                  {subs.length > 0 && <p className="m-0 mt-3 mb-2 text-xs font-semibold text-muted">Subáreas</p>}
                  {comTemas.length > 0 && (
                    <div className="grid gap-5 pl-4">
                      {comTemas.map((sa) => (
                        <div key={sa.slug}>
                          <Chip t={sa} checked={sel.has(sa.slug)} onToggle={toggle} strong tone="tag" plain />
                          <p className="m-0 mt-2 mb-2 text-xs font-semibold text-muted">Temas</p>
                          <div className="flex flex-wrap gap-2 border-l-2 border-[color-mix(in_srgb,var(--color-muted)_40%,var(--color-surface))] pl-3.5">{children(sa.slug).map((x) => <Chip key={x.slug} t={x} checked={sel.has(x.slug)} onToggle={toggle} plain />)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {soSub.length > 0 && (
                    <>
                      {comTemas.length > 0 && <p className="m-0 mt-4 mb-2 text-xs font-semibold text-muted">Outras subáreas</p>}
                      <div className="flex flex-wrap gap-2">{soSub.map((sa) => <Chip key={sa.slug} t={sa} checked={sel.has(sa.slug)} onToggle={toggle} strong tone="box" plain />)}</div>
                    </>
                  )}
                </section>
              );
            })}
            <p className="m-0 text-xs text-muted" aria-live="polite">{value.length} {value.length === 1 ? 'tema selecionado' : 'temas selecionados'} · As fontes podem ser escolhidas abaixo.</p>
          </div>
        ) : (
        <>
          {/* Áreas em abas */}
          <div role="tablist" aria-label="Áreas" className="topic-tabs scroll-x">
            {areas.map((a) => {
              const n = countIn(a.slug);
              return (
                <button key={a.slug} type="button" role="tab" aria-selected={current?.slug === a.slug} onClick={() => setArea(a.slug)}>
                  {a.label}{n > 0 && <span className="topic-count tnum">{n}</span>}
                </button>
              );
            })}
          </div>

          {current && (
            <div role="tabpanel" aria-label={current.label} className="grid gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="m-0 text-sm text-muted">Siga a área inteira ou escolha só o que interessa.</p>
                <Chip t={current} checked={sel.has(current.slug)} onToggle={toggle} strong />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {children(current.slug).map((s) => (
                  <div key={s.slug} className={`topic-card ${sel.has(s.slug) ? 'is-on' : ''}`}>
                    <Chip t={s} checked={sel.has(s.slug)} onToggle={toggle} strong />
                    {children(s.slug).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">{children(s.slug).map((t) => <Chip key={t.slug} t={t} checked={sel.has(t.slug)} onToggle={toggle} />)}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
        )
      )}
    </div>
  );
}
