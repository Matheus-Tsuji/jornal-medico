-- A imagem do artigo é enviada pela equipe e servida pela própria API (a CSP só aceita imagens do mesmo site).
-- image_url passa a guardar o caminho interno; o arquivo fica aqui, em base64, com limite de tamanho na API.
ALTER TABLE articles ADD COLUMN image_mime TEXT CHECK (image_mime IN ('image/png','image/jpeg','image/webp'));
ALTER TABLE articles ADD COLUMN image_data_base64 TEXT;
