-- Regras do checklist da revisão médica (editáveis pelo administrador) e a marcação de cada item por análise.
CREATE TABLE review_checklist (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  position INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
INSERT INTO review_checklist (id, label, position, created_at) VALUES
  ('ck1', 'Números conferidos com a fonte', 1, '2026-12-07T00:00:00Z'),
  ('ck2', 'Desenho e população descritos sem exagero', 2, '2026-12-07T00:00:00Z'),
  ('ck3', 'Conclusão respeita o desfecho medido', 3, '2026-12-07T00:00:00Z'),
  ('ck4', 'Limitações citadas', 4, '2026-12-07T00:00:00Z'),
  ('ck5', 'Financiamento e conflitos informados', 5, '2026-12-07T00:00:00Z'),
  ('ck6', 'Referências existem na fonte', 6, '2026-12-07T00:00:00Z'),
  ('ck7', 'Imagens com licença compatível', 7, '2026-12-07T00:00:00Z'),
  ('ck8', 'Sem recomendação clínica individual', 8, '2026-12-07T00:00:00Z');
CREATE TABLE review_checks (
  analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES review_checklist(id) ON DELETE CASCADE,
  checked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  checked_at TEXT NOT NULL,
  PRIMARY KEY (analysis_id, item_id)
);
