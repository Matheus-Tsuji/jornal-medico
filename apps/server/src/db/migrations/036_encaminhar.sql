-- Revisão médica: "Encaminhar" atribui a análise em revisão a alguém da equipe (fica fora de analyses, que tem regras de imutabilidade).
CREATE TABLE analysis_assignments (
  analysis_id TEXT PRIMARY KEY REFERENCES analyses(id) ON DELETE CASCADE,
  assigned_to TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_analysis_assignments_user ON analysis_assignments(assigned_to);
