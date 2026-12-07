-- Comunidade: conversa aberta pelo leitor (Figma "Iniciar conversa"), com título e tópico; a publicação de referência é opcional.
CREATE TABLE community_threads (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  topic TEXT NOT NULL,
  body TEXT NOT NULL,
  article_id TEXT REFERENCES articles(id) ON DELETE SET NULL,
  ref_text TEXT,
  status TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden')),
  hidden_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_community_threads ON community_threads(status, created_at);
CREATE TABLE community_replies (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES community_threads(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden')),
  hidden_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_community_replies ON community_replies(thread_id, status, created_at);
