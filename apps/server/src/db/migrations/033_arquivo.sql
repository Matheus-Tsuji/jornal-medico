-- Arquivar artigo no painel: some do site e da capa; nada é apagado e a análise publicada continua intacta.
ALTER TABLE articles ADD COLUMN archived_at TEXT;
