-- Planos e checkout (Figma FINAL, telas 51 a 58): preço cheio Basic R$ 39,90 e Pro R$ 59,90; o cupom de
-- lançamento JALECONOVO tira R$ 10,00 por mês, para sempre (R$ 29,90 e R$ 49,90). Nomes conforme o Figma.
UPDATE plans SET price_cents = 3990, name = 'Basic' WHERE slug = 'basico';
UPDATE plans SET price_cents = 5990 WHERE slug = 'pro';
CREATE TABLE coupons (
  code TEXT PRIMARY KEY,
  discount_cents INTEGER NOT NULL CHECK (discount_cents > 0),
  duration TEXT NOT NULL CHECK (duration IN ('forever','once')),
  active INTEGER NOT NULL DEFAULT 1,
  valid_until TEXT,
  created_at TEXT NOT NULL
);
INSERT OR IGNORE INTO coupons (code, discount_cents, duration, active, valid_until, created_at)
  VALUES ('JALECONOVO', 1000, 'forever', 1, NULL, '2026-11-30T00:00:00.000Z');
-- O que foi contratado: valor mensal já com cupom, cupom e forma de pagamento (modo teste: nenhum dado de cartão).
ALTER TABLE subscriptions ADD COLUMN amount_cents INTEGER;
ALTER TABLE subscriptions ADD COLUMN coupon_code TEXT;
ALTER TABLE subscriptions ADD COLUMN payment_method TEXT CHECK (payment_method IN ('card','pix','boleto'));
