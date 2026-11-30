-- Central de ajuda (Figma FINAL, seção 04 · telas 47, 48 e 50): solicitações com protocolo e conversa com a equipe.
-- Pedidos do titular (LGPD) usam a mesma tabela com category = 'privacidade' e lgpd_kind preenchido.
CREATE TABLE support_tickets (
  id TEXT PRIMARY KEY,
  protocol TEXT NOT NULL UNIQUE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('duvida','problema','pedido','sugestao','lgpd')),
  category TEXT NOT NULL CHECK (category IN ('acesso','assinatura','leitura','estudos','tecnico','privacidade','outro')),
  lgpd_kind TEXT CHECK (lgpd_kind IN ('acesso','correcao','exclusao','portabilidade','revogacao','compartilhamento')),
  subject TEXT NOT NULL,
  error_code TEXT,
  page TEXT,
  tech_info TEXT,
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','em_andamento','aguardando_voce','respondida','encerrada')),
  rating INTEGER CHECK (rating BETWEEN 1 AND 5),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_support_user ON support_tickets(user_id, updated_at);
CREATE INDEX idx_support_status ON support_tickets(status, updated_at);
CREATE TABLE support_messages (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author TEXT NOT NULL CHECK (author IN ('leitor','equipe')),
  author_id TEXT,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_support_messages ON support_messages(ticket_id, created_at);
