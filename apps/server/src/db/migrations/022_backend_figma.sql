-- Backend das telas novas do Figma FINAL (2026-11-30): cadastro estendido, comentários, congressos,
-- imagem do artigo com fonte e anexos do suporte.

-- Cadastro estendido (dados pessoais, formação, interesses científicos). JSON validado pelo contrato.
ALTER TABLE users ADD COLUMN signup_profile TEXT;

-- Comentários dos leitores no artigo. Moderação: a equipe oculta (nunca edita o texto do leitor).
CREATE TABLE article_comments (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden')),
  hidden_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_article_comments ON article_comments(article_id, status, created_at);

-- Congressos: antes era uma lista fixa no frontend. Datas só de fonte pública; local ausente = NULL ("a confirmar").
CREATE TABLE congresses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  area TEXT NOT NULL,
  starts_on TEXT NOT NULL,
  ends_on TEXT NOT NULL,
  location TEXT,
  site_url TEXT NOT NULL,
  source TEXT,
  status TEXT NOT NULL DEFAULT 'confirmado' CHECK (status IN ('confirmado','adiado','cancelado')),
  status_document TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (ends_on >= starts_on)
);
CREATE INDEX idx_congresses_dates ON congresses(ends_on, starts_on);
INSERT OR IGNORE INTO congresses (id, name, area, starts_on, ends_on, location, site_url, source, created_at, updated_at) VALUES
  ('cg-sono-2026', 'Congresso Brasileiro do Sono 2026', 'Neurologia', '2026-12-02', '2026-12-05', 'São Paulo (SP)', 'https://sono2026.com.br/', 'agrupamed.com.br/congressos', '2026-11-18T00:00:00.000Z', '2026-11-18T00:00:00.000Z'),
  ('cg-cbcccp-2027', '29º Congresso Brasileiro de Cardiopatias Congênitas, Cardiologia Pediátrica, Intervenção e Cirurgia Cardíaca Pediátrica', 'Cardiologia', '2027-04-07', '2027-04-10', 'Recife (PE)', 'https://sbc.iweventos.com.br/cbcccp2027', 'agrupamed.com.br/congressos', '2026-11-18T00:00:00.000Z', '2026-11-18T00:00:00.000Z'),
  ('cg-cabnc-2027', 'XXII Congresso da Academia Brasileira de Neurocirurgia (CABNc)', 'Neurocirurgia', '2027-04-21', '2027-04-24', 'Curitiba (PR)', 'https://congressoabnc2027.com.br/', 'agrupamed.com.br/congressos', '2026-11-18T00:00:00.000Z', '2026-11-18T00:00:00.000Z'),
  ('cg-cbgo-2027', '64º Congresso Brasileiro de Ginecologia e Obstetrícia (CBGO)', 'Ginecologia e obstetrícia', '2027-05-12', '2027-05-15', NULL, 'https://cbgo2027.com.br/', 'tivita.com/conteudos/agenda-congressos-saude-2027', '2026-11-18T00:00:00.000Z', '2026-11-18T00:00:00.000Z'),
  ('cg-abto-2027', 'XX Congresso Brasileiro de Transplantes', 'Transplantes', '2027-09-22', '2027-09-25', 'Belo Horizonte (MG)', 'https://site.abto.org.br/en/xx-congresso-brasileiro-de-transplantes-2027/', 'agrupamed.com.br/congressos', '2026-11-18T00:00:00.000Z', '2026-11-18T00:00:00.000Z'),
  ('cg-sbu-2027', '41º Congresso Brasileiro de Urologia (SBU)', 'Urologia', '2027-11-20', '2027-11-23', 'Rio de Janeiro (RJ)', 'https://portaldaurologia.org.br/', 'agenciadomedico.com.br/congressos-medicos-2027', '2026-11-18T00:00:00.000Z', '2026-11-18T00:00:00.000Z');

-- Imagem do artigo (Figma "artigo com imagem"): só com crédito e fonte informados pela equipe. Nunca gerada por IA.
ALTER TABLE articles ADD COLUMN image_url TEXT;
ALTER TABLE articles ADD COLUMN image_alt TEXT;
ALTER TABLE articles ADD COLUMN image_credit TEXT;
ALTER TABLE articles ADD COLUMN image_source_url TEXT;
ALTER TABLE articles ADD COLUMN image_license TEXT;

-- Anexos do suporte (print da tela, PDF). Guardados em base64 no próprio banco; limite de tamanho na API.
CREATE TABLE support_attachments (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime TEXT NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/webp','application/pdf')),
  size_bytes INTEGER NOT NULL,
  data_base64 TEXT NOT NULL,
  author TEXT NOT NULL CHECK (author IN ('leitor','equipe')),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_support_attachments ON support_attachments(ticket_id);
