-- Investigação de integridade: bloquear artigo (não volta a ser publicado nem entra em edição), notas internas da equipe
-- e registro de avisos enviados a leitores que salvaram ou marcaram o estudo.
ALTER TABLE articles ADD COLUMN blocked_at TEXT;
CREATE TABLE article_notes (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_article_notes ON article_notes(article_id, created_at);
CREATE TABLE article_reader_notices (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  sent_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  recipients INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
