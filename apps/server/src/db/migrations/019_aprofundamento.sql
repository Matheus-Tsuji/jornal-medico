-- Modo aprofundamento (Figma FINAL, seção 08): conteúdo didático gerado por IA para cada análise.
-- Uma linha por análise; nova versão da análise gera novo conteúdo. 'generating' funciona como trava curta.
CREATE TABLE deep_dives (
  analysis_id TEXT PRIMARY KEY REFERENCES analyses(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('generating','ready','blocked')),
  payload TEXT,
  errors TEXT,
  model TEXT,
  prompt_version TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
