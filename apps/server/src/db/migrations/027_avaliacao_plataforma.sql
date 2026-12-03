-- Avaliação e sugestões da plataforma (Figma "Index Discovery" · "uma pergunta por vez"), 2026-12-03.
-- Envio anônimo: user_id fica NULL (nome e e-mail não ficam ligados à avaliação).
CREATE TABLE platform_evaluations (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  anonymous INTEGER NOT NULL DEFAULT 1,
  answers_json TEXT NOT NULL,
  nps INTEGER CHECK (nps BETWEEN 0 AND 10),
  screenshot_filename TEXT,
  screenshot_mime TEXT CHECK (screenshot_mime IN ('image/png','image/jpeg','image/webp')),
  screenshot_base64 TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_platform_evaluations_created ON platform_evaluations(created_at);
CREATE INDEX idx_platform_evaluations_user ON platform_evaluations(user_id, created_at);
-- Lembretes mostrados (saída do artigo, volta à capa "Hoje", a cada 10 minutos).
CREATE TABLE evaluation_reminder_events (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  trigger TEXT NOT NULL CHECK (trigger IN ('saiu_do_artigo','voltou_para_hoje','intervalo_10min')),
  action TEXT NOT NULL CHECK (action IN ('mostrado','aceito','dispensado')),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_evaluation_reminders_created ON evaluation_reminder_events(created_at);
