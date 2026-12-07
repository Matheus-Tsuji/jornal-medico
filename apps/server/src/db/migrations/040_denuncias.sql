-- Denúncia de comentário, conversa ou resposta da comunidade. Uma por leitor e conteúdo; some da fila quando a moderação decide.
CREATE TABLE content_reports (
  content_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (reason IN ('paciente','publicidade','ofensa','desinformacao','outro')),
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  PRIMARY KEY (content_id, user_id)
);
CREATE INDEX content_reports_open ON content_reports (content_id) WHERE resolved_at IS NULL;
