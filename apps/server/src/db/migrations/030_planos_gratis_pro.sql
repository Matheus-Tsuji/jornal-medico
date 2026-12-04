-- Planos de 2026-12-04 (decisão do Matheus): Grátis lê até 5 artigos por dia e salva até 20; o resto é do Pro.
-- Uma linha por leitor, dia (fuso do app) e artigo aberto com a análise completa.
CREATE TABLE daily_reads (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  article_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, day, article_id)
);
-- Marca-texto do Pro: trechos que o leitor marcou na análise.
CREATE TABLE highlights (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id TEXT NOT NULL,
  quote TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX highlights_user_article ON highlights(user_id, article_id);
UPDATE plans SET description = 'Leitura ilimitada, congressos, saúde pública e publicações, perfil bibliográfico, Modo Interativo, marca-texto e salvos sem limite.' WHERE slug = 'pro';
