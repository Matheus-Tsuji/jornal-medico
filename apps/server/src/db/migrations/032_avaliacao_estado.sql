-- Estado de leitura das respostas de avaliação no painel (Figma "Avaliações e sugestões · Respostas", coluna Estado), 2026-12-06.
ALTER TABLE platform_evaluations ADD COLUMN review_status TEXT NOT NULL DEFAULT 'nova' CHECK (review_status IN ('nova','lida','encaminhada'));
-- Nota interna da equipe sobre a resposta (só o painel vê).
ALTER TABLE platform_evaluations ADD COLUMN internal_note TEXT;
-- Marca-texto do artigo: comentário opcional do leitor sobre o trecho marcado (balão preso à marcação), 2026-12-06.
ALTER TABLE highlights ADD COLUMN note TEXT;
