-- Recebimento de lotes de agentes externos (Dot, ChatGPT agendado): recibo durável por lote e por item.
-- Só acrescenta tabelas; nada existente muda. Itens recebidos aqui NÃO viram artigo nem análise sozinhos.
CREATE TABLE intake_batches (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL REFERENCES users(id),
  batch_id TEXT NOT NULL,
  declared_agent TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  run_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  catalog_version TEXT NOT NULL,
  assignment TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  checkpoint TEXT,
  receipt TEXT NOT NULL,
  received_at TEXT NOT NULL,
  UNIQUE (sender_id, batch_id)
);

CREATE TABLE intake_items (
  id TEXT PRIMARY KEY,
  batch_ref TEXT NOT NULL REFERENCES intake_batches(id),
  sender_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  ord INTEGER NOT NULL,
  content_hash TEXT,
  status TEXT NOT NULL CHECK (status IN ('rejected','received','duplicate','conflict','pending_homologation')),
  reasons TEXT NOT NULL DEFAULT '[]',
  source_slug TEXT,
  category TEXT,
  doi TEXT,
  pmid TEXT,
  pmcid TEXT,
  canonical_article_id TEXT,
  payload TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_intake_items_sender_item ON intake_items(sender_id, item_id);
CREATE INDEX idx_intake_items_doi ON intake_items(doi) WHERE doi IS NOT NULL;
CREATE INDEX idx_intake_items_pmid ON intake_items(pmid) WHERE pmid IS NOT NULL;
