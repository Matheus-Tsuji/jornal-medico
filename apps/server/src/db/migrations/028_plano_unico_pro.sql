-- Planos de 2026-12-03 (decisão do Matheus): só Grátis (sem linha aqui) e Pro a R$ 29,90/mês.
-- O Básico fica inativo, não é apagado: assinaturas antigas continuam apontando para ele.
UPDATE plans SET active = 0 WHERE slug = 'basico';
UPDATE plans SET price_cents = 2990, active = 1, description = 'Análise completa de todos os estudos, Modo Interativo, congressos, saúde pública e recursos de assinante.' WHERE slug = 'pro';
