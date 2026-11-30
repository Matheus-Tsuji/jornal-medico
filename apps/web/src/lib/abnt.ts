// Referência ABNT NBR 6023:2018 de artigo de periódico (usada no artigo e no modo aprofundamento).
import type { ArticleDetail } from '@jm/contracts';

/** "Li Z" → "LI, Z."; "Wang LH" → "WANG, L. H."; nome de grupo fica em maiúsculas. */
function abntAuthor(name: string) {
  const parts = name.trim().split(/\s+/);
  const last = parts.at(-1) ?? '';
  if (parts.length < 2 || !/^[A-Z]{1,4}$/.test(last)) return name.toUpperCase();
  return `${parts.slice(0, -1).join(' ').toUpperCase()}, ${[...last].map((c) => `${c}.`).join(' ')}`;
}

const MESES = ['jan.', 'fev.', 'mar.', 'abr.', 'maio', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];

/** Referência de artigo de periódico conforme ABNT NBR 6023:2018 (até 3 autores; mais que isso, o primeiro + et al.). */
export function abntReference(a: Pick<ArticleDetail, 'authors' | 'originalTitle' | 'journal' | 'sourceName' | 'pubDate' | 'doi' | 'canonicalUrl'>, today = new Date()) {
  const au = a.authors.length === 0 ? '' : a.authors.length > 3 ? `${abntAuthor(a.authors[0]!)} et al. ` : `${a.authors.map(abntAuthor).join('; ')}. `;
  const url = a.doi ? `https://doi.org/${a.doi}` : a.canonicalUrl;
  const acesso = `${today.getDate()} ${MESES[today.getMonth()]} ${today.getFullYear()}`;
  return `${au}${a.originalTitle.replace(/\.$/, '')}. ${a.journal ?? a.sourceName}, ${a.pubDate?.slice(0, 4) ?? '[s. d.]'}.${a.doi ? ` DOI: ${a.doi}.` : ''}${url ? ` Disponível em: ${url}. Acesso em: ${acesso}.` : ''}`;
}
