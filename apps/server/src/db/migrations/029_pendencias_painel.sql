-- 2026-12-04: dados que o painel mostrava como [PENDENTE] (pedido do Matheus).
ALTER TABLE feature_flags ADD COLUMN rollout_percent INTEGER NOT NULL DEFAULT 100 CHECK (rollout_percent BETWEEN 0 AND 100);
ALTER TABLE users ADD COLUMN signup_source TEXT;
ALTER TABLE users ADD COLUMN email_consent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN email_consent_at TEXT;
ALTER TABLE users ADD COLUMN staff_function TEXT;
ALTER TABLE users ADD COLUMN anonymized_at TEXT;
ALTER TABLE editorial_reviews ADD COLUMN quality_score INTEGER CHECK (quality_score BETWEEN 1 AND 5);

CREATE TABLE user_notes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_user_notes_user ON user_notes(user_id, created_at);

CREATE TABLE legal_documents (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('termos','privacidade','comunidade','cookies')),
  version INTEGER NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','published','superseded')),
  editor_reviewed INTEGER NOT NULL DEFAULT 0,
  legal_reviewed INTEGER NOT NULL DEFAULT 0,
  effective_on TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  published_at TEXT,
  published_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (kind, version)
);
CREATE TABLE legal_acceptances (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES legal_documents(id) ON DELETE CASCADE,
  accepted_at TEXT NOT NULL,
  PRIMARY KEY (user_id, document_id)
);

CREATE TABLE newsletter_sends (
  id TEXT PRIMARY KEY,
  edition_id TEXT REFERENCES editions(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('test','real')),
  subject TEXT NOT NULL,
  recipients INTEGER NOT NULL,
  failed INTEGER NOT NULL DEFAULT 0,
  sent_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

-- Visitas anônimas: só dia, página e um identificador aleatório da aba (sem cookie, sem IP, sem conta).
CREATE TABLE page_views (
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  visitor TEXT NOT NULL,
  PRIMARY KEY (day, path, visitor)
);
