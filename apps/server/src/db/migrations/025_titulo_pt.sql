-- Tradução fiel do título original (pedido do Matheus, 2026-11-30): a manchete exibida é o título traduzido,
-- sem acréscimos. O original continua em original_title.
ALTER TABLE articles ADD COLUMN title_pt TEXT;
ALTER TABLE articles ADD COLUMN title_pt_model TEXT;
