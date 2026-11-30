-- Comentários (pedido do Matheus, 2026-11-30): respostas em um nível e "útil / não útil" por leitor.
ALTER TABLE article_comments ADD COLUMN parent_id TEXT REFERENCES article_comments(id) ON DELETE CASCADE;
CREATE INDEX idx_article_comments_parent ON article_comments(parent_id);
CREATE TABLE comment_votes (
  comment_id TEXT NOT NULL REFERENCES article_comments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  value INTEGER NOT NULL CHECK (value IN (-1, 1)),
  created_at TEXT NOT NULL,
  PRIMARY KEY (comment_id, user_id)
);
