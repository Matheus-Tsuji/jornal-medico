// Capa: cada seção é completada até 3 estudos do mesmo tema, sem repetir o que já está na capa.
import { describe, expect, it } from 'vitest';
import type { EditionDto } from '@jm/contracts';
import { fillSections } from '../src/modules/content.ts';
import { setup } from './helpers.ts';

describe('seções da capa', () => {
  it('completa a seção com estudos visíveis do tema e não repete artigos', async () => {
    const { app, db } = await setup();
    const latest = (await app.inject({ url: '/api/v1/editions/latest' })).json().edition as EditionDto | null;
    if (latest) {
      const ids = [latest.headline, ...latest.secondary, ...latest.sections.flatMap((s) => s.items)].filter(Boolean).map((c) => c!.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    // Um tema com estudo visível: seção vazia recebe estudos dele; o que já está na capa não volta.
    const t = db.get<{ slug: string; label_pt: string }>(`SELECT t.slug, t.label_pt FROM article_topics x JOIN topics t ON t.id = x.topic_id JOIN analyses a ON a.article_id = x.article_id
      WHERE a.status = 'demo' AND a.is_demo = 1 LIMIT 1`);
    expect(t).toBeTruthy();
    const empty: EditionDto = { id: 'x', date: '2026-12-06', number: 1, version: 1, publishedAt: null, isDemo: true, coverageNote: null, headline: null, secondary: [], forYou: [], totalReadingMinutes: 0,
      sections: [{ topic: { slug: t!.slug, label: t!.label_pt, color: null }, items: [] }] };
    const filled = fillSections(db, empty, null);
    const got = filled.sections[0]!.items;
    expect(got.length).toBeGreaterThan(0);
    expect(got.length).toBeLessThanOrEqual(3);
    const again = fillSections(db, { ...empty, headline: got[0]! }, null).sections[0]!.items;
    expect(again.map((c) => c.id)).not.toContain(got[0]!.id);
  });
});
