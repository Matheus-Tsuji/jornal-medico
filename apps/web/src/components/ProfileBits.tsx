// Peças do perfil (Figma 17): redes sociais com logo e lista de interesses que recolhe quando é longa.
import { useRef, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { Link } from 'react-router';
import type { ProfileDetails } from '@jm/contracts';

// Logos em SVG próprio (o lucide não tem marcas). Formas simplificadas, só para reconhecimento.
const ICONS: Record<keyof ProfileDetails['socials'], { label: string; svg: ReactNode }> = {
  linkedin: {
    label: 'LinkedIn',
    svg: <><rect x="2" y="2" width="20" height="20" rx="3" fill="currentColor" /><path d="M7 10v7M7 7v.01M11 17v-7m0 3.2c0-1.8 1.2-3.2 2.9-3.2S17 11.2 17 13v4" stroke="var(--color-paper)" strokeWidth="2" strokeLinecap="round" fill="none" /></>,
  },
  instagram: {
    label: 'Instagram',
    svg: <><rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="2" fill="none" /><circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" fill="none" /><circle cx="17.3" cy="6.7" r="1.2" fill="currentColor" /></>,
  },
  orcid: {
    label: 'ORCID',
    svg: <><circle cx="12" cy="12" r="10" fill="currentColor" /><path d="M8.3 10.5V17M8.3 7.3v.01M11.2 17V8.2h2.4c2.3 0 3.9 1.7 3.9 4.4s-1.6 4.4-3.9 4.4z" stroke="var(--color-paper)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" /></>,
  },
  lattes: {
    label: 'Currículo Lattes',
    svg: <><rect x="2" y="2" width="20" height="20" rx="4" fill="currentColor" /><path d="M9 7v10h6.5" stroke="var(--color-paper)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" /></>,
  },
};

export function SocialLinks({ socials, nofollow = false }: { socials: ProfileDetails['socials']; nofollow?: boolean }) {
  const items = (Object.entries(socials) as [keyof ProfileDetails['socials'], string | null][]).filter((x): x is [keyof ProfileDetails['socials'], string] => !!x[1]);
  if (!items.length) return null;
  return (
    <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Redes e currículos">
      {items.map(([k, url]) => (
        <li key={k}>
          <a href={url} target="_blank" rel={`noopener noreferrer${nofollow ? ' nofollow' : ''}`} aria-label={ICONS[k].label} title={ICONS[k].label}
            className="grid size-9 place-items-center rounded-md border border-line text-primary transition-colors hover:border-primary hover:bg-primary-soft">
            <svg viewBox="0 0 24 24" className="size-5" aria-hidden>{ICONS[k].svg}</svg>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Interesses: mostra os primeiros e um botão "Mostrar mais (+N)" para o resto. */
export function InterestPills({ items, initial = 8 }: { items: { slug: string; label: string }[]; initial?: number }) {
  const [open, setOpen] = useState(false);
  const shown = open ? items : items.slice(0, initial);
  const rest = items.length - initial;
  return (
    <div className="grid gap-2 pt-1">
      <p className="m-0 flex flex-wrap gap-2">{shown.map((t, i) => <Link key={t.slug} to={`/temas/${t.slug}`} className={`pf-pill ${i === 0 ? 'pf-pill-solid' : ''}`}>{t.label}</Link>)}</p>
      {rest > 0 && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="link w-fit text-sm">
          {open ? 'Mostrar menos' : `Mostrar mais (+${rest})`}
        </button>
      )}
    </div>
  );
}

/** Recorta no centro e reduz para 256×256 (JPEG): a foto chega leve ao servidor. */
async function toAvatar(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
  const blob = await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('Imagem inválida.'))), 'image/jpeg', 0.86));
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Avatar do perfil: foto ou inicial. Para o dono, o hover mostra "Alterar foto" e um botão para remover. */
export function Avatar({ name, url, editable = false }: { name: string; url: string | null; editable?: boolean }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState('');
  const up = useMutation({
    mutationFn: async (f: File) => api('/me/avatar', { method: 'PUT', body: { mime: 'image/jpeg', dataBase64: await toAvatar(f) } }),
    onSuccess: () => { setErr(''); void qc.invalidateQueries(); },
    onError: (e) => setErr(e instanceof Error ? e.message : 'Não foi possível enviar a foto.'),
  });
  const rm = useMutation({ mutationFn: () => api('/me/avatar', { method: 'DELETE' }), onSuccess: () => void qc.invalidateQueries() });
  const face = url ? <img src={url} alt="" className="size-full rounded-full object-cover" /> : name[0]!.toUpperCase();
  if (!editable) return <span className="pf-avatar overflow-hidden" aria-hidden>{face}</span>;
  return (
    <div className="group relative flex-none">
      <button type="button" onClick={() => input.current?.click()} aria-label={url ? 'Alterar foto do perfil' : 'Adicionar foto do perfil'} className="pf-avatar relative overflow-hidden">
        {face}
        <span className="absolute inset-0 grid place-items-center rounded-full bg-black/55 text-[0.65rem] font-semibold text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
          <span className="grid justify-items-center gap-0.5"><Camera size={18} aria-hidden />{up.isPending ? 'Enviando…' : 'Alterar foto'}</span>
        </span>
      </button>
      {url && (
        <button type="button" onClick={() => rm.mutate()} aria-label="Remover foto" title="Remover foto"
          className="absolute -right-1 -bottom-1 grid size-7 place-items-center rounded-full border border-line bg-surface text-muted opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:text-danger">
          <Trash2 size={13} aria-hidden />
        </button>
      )}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) up.mutate(f); }} />
      {err && <p role="alert" className="absolute top-full left-0 m-0 mt-1 w-48 text-xs text-danger">{err}</p>}
    </div>
  );
}
