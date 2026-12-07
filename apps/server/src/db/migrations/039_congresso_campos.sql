-- Congressos: prazo de inscrição, preço (texto livre conferido no site oficial) e destaque na agenda.
ALTER TABLE congresses ADD COLUMN registration_until TEXT;
ALTER TABLE congresses ADD COLUMN price TEXT;
ALTER TABLE congresses ADD COLUMN featured INTEGER NOT NULL DEFAULT 0;
