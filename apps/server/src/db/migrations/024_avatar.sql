-- Foto do perfil enviada pelo leitor (já reduzida no navegador). Servida pela própria API (CSP só aceita imagens do site).
ALTER TABLE users ADD COLUMN avatar_mime TEXT CHECK (avatar_mime IN ('image/png','image/jpeg','image/webp'));
ALTER TABLE users ADD COLUMN avatar_data_base64 TEXT;
ALTER TABLE users ADD COLUMN avatar_updated_at TEXT;
