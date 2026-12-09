// Configuração validada na inicialização. Falha cedo, com mensagem clara.
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Db } from './db/index.ts';

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');
const optStr = z.string().optional().transform((v) => (v ? v : undefined));
const optNum = z.coerce.number().positive().optional().or(z.literal('').transform(() => undefined));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(8787),
  HOST: z.string().default('127.0.0.1'),
  DATABASE_URL: z.string().default('file:./data/journal.db'),
  /** Token do Turso quando DATABASE_URL é remoto (libsql://…). */
  DATABASE_AUTH_TOKEN: optStr,
  APP_TIMEZONE: z.string().default('America/Sao_Paulo'),
  EDITION_HOUR: z.string().regex(/^\d{2}:\d{2}$/).default('06:00'),
  BRAND_NAME: z.string().default('Index Discovery'),
  SESSION_SECRET: optStr,
  SESSION_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  ADMIN_EMAILS: z.string().default(''),
  AUTH_EMAIL_PROVIDER: z.enum(['console', 'resend']).default('console'),
  AUTH_EMAIL_API_KEY: optStr,
  AUTH_EMAIL_FROM: optStr,
  /** Endereço público do site, usado nos links enviados por e-mail (ex.: https://indi.com.br). */
  APP_URL: optStr,
  /** Definido pela Vercel: domínio de produção do projeto, sem https://. Serve de padrão para APP_URL. */
  VERCEL_PROJECT_PRODUCTION_URL: optStr,
  OPENAI_API_KEY: optStr,
  OPENAI_TRIAGE_MODEL: optStr,
  // Padrão: gpt-6-luna em todas as tarefas (decisão do Matheus, 2026-11-30). gpt-6.1-terra só se configurado de propósito.
  OPENAI_ANALYSIS_MODEL: optStr.transform((v) => v ?? 'gpt-6-luna'),
  OPENAI_EDITORIAL_MODEL: optStr.transform((v) => v ?? 'gpt-6-luna'),
  AI_DAILY_BUDGET_USD: optNum,
  AI_MONTHLY_BUDGET_USD: optNum,
  AI_MAX_ARTICLES_PER_DAY: z.coerce.number().int().min(0).default(20),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(256).default(6000),
  NCBI_API_KEY: optStr,
  NCBI_TOOL: z.string().default('jornal_medico'),
  NCBI_CONTACT_EMAIL: optStr,
  // Máximo de registros lidos por tema em cada busca. Precisa cobrir a janela inteira: o que passar disso não é
  // revisitado (o cursor avança). Volume real observado: até 45 em 8 dias por tema.
  INGEST_MAX_PER_TOPIC: z.coerce.number().int().min(1).max(1000).default(200),
  /** Jobs em paralelo no ciclo diário (buscas e análises esperam a rede quase todo o tempo). */
  // 8 testado em 2026-11-16: 82 análises em ~8 min, sem HTTP 429 da OpenAI.
  CYCLE_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(8),
  /** Análise que espera vaga na fila por mais que isso sai dela (com motivo; reenfileirável no painel). */
  ANALYZE_MAX_AGE_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  INGEST_OVERLAP_DAYS: z.coerce.number().int().min(0).max(30).default(3),
  PAYMENT_PROVIDER: z.enum(['sandbox']).default('sandbox'),
  PAYMENT_WEBHOOK_SECRET: optStr,
  PAYWALL_ENABLED: bool,
  /** Enquanto não há cobrança, todo leitor com conta tem o Pro (Matheus, 2026-12-08). Desligue com PRO_FOR_ALL=false. */
  PRO_FOR_ALL: z.enum(['true', 'false', '1', '0']).default('true').transform((v) => v === 'true' || v === '1'),
  BILLING_GRACE_DAYS: z.coerce.number().int().min(0).default(3),
  RECOMMENDER_URL: optStr,
  /** Token compartilhado com o serviço Python (o mesmo valor em RECOMMENDER_TOKEN lá). */
  RECOMMENDER_TOKEN: optStr,
  RANKING_MIN_READERS: z.coerce.number().int().min(1).default(3),
  WEB_DIST: optStr,
  /** Liga GET /api/v1/dev/outbox (códigos de login na tela). Só vale com NODE_ENV development/test. */
  DEV_OUTBOX: bool,
});

export type Config = z.infer<typeof schema> & {
  sessionSecret: string; adminEmails: Set<string>; dbPath: string; emailLogin: boolean;
  /** Banco de vitrine em /tmp (sem Turso): o que os leitores salvam pode se perder. */
  ephemeral?: boolean;
};

/** Completa segredos ausentes com valores gerados uma vez e guardados no banco (tabela app_secrets). */
export function ensureSecrets(db: Db, cfg: Config): void {
  const get = (name: string) => {
    db.run('INSERT OR IGNORE INTO app_secrets (name, value, created_at) VALUES (?,?,?)', name, randomBytes(32).toString('hex'), new Date().toISOString());
    return db.get<{ value: string }>('SELECT value FROM app_secrets WHERE name = ?', name)!.value;
  };
  if (!cfg.sessionSecret) cfg.sessionSecret = get('session_secret');
  // Em banco remoto o segredo nunca vai para o banco: sem a variável, o webhook simplesmente não existe (404).
  const remote = /^(libsql|https?|wss?):\/\//.test(cfg.dbPath);
  if (!cfg.PAYMENT_WEBHOOK_SECRET && !remote) cfg.PAYMENT_WEBHOOK_SECRET = get('payment_webhook_secret');
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // A integração Turso da Vercel cria TURSO_DATABASE_URL/TURSO_AUTH_TOKEN; os nomes próprios têm prioridade.
  env = { ...env, DATABASE_URL: env.DATABASE_URL || env.TURSO_DATABASE_URL, DATABASE_AUTH_TOKEN: env.DATABASE_AUTH_TOKEN || env.TURSO_AUTH_TOKEN };
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuração inválida: ${msg}`);
  }
  const c = parsed.data;
  const prod = c.NODE_ENV === 'production';
  if (prod) {
    // Em produção não há segredo fixo de desenvolvimento: SESSION_SECRET e PAYMENT_WEBHOOK_SECRET vêm do ambiente
    // ou são gerados uma vez e guardados no banco (ensureSecrets). Sem provedor de e-mail real, o login por código
    // fica desligado (emailLogin = false) e só o acesso de visitante funciona; o código nunca aparece na tela.
    if (c.SESSION_SECRET && c.SESSION_SECRET.length < 32) throw new Error('Produção exige SESSION_SECRET com 32 caracteres ou mais.');
    // Banco remoto (Turso): segredo guardado no próprio banco seria exposto junto com qualquer vazamento dele.
    if (/^(libsql|https?|wss?):\/\//.test(c.DATABASE_URL)) {
      if (!c.SESSION_SECRET) throw new Error('Produção com banco remoto exige SESSION_SECRET (32+ caracteres) no ambiente.');
      // O segredo do webhook só é necessário quando há cobrança real (o paywall exige gateway, nunca o sandbox).
      if (c.PAYWALL_ENABLED && !c.PAYMENT_WEBHOOK_SECRET) throw new Error('PAYWALL_ENABLED exige PAYMENT_WEBHOOK_SECRET no ambiente.');
    }
    if (c.PAYWALL_ENABLED && c.PAYMENT_PROVIDER === 'sandbox') throw new Error('PAYWALL_ENABLED=true com PAYMENT_PROVIDER=sandbox não é permitido em produção (assinatura sem pagamento).');
  } else if (!['127.0.0.1', '::1', 'localhost'].includes(c.HOST)) {
    // Fora de produção há segredos fixos e caixa postal de desenvolvimento: nunca expor na rede.
    throw new Error(`NODE_ENV=${c.NODE_ENV} só pode escutar em loopback (HOST=127.0.0.1). Use NODE_ENV=production para expor.`);
  }
  if (c.AUTH_EMAIL_PROVIDER === 'resend' && (!c.AUTH_EMAIL_API_KEY || !c.AUTH_EMAIL_FROM)) {
    throw new Error('AUTH_EMAIL_PROVIDER=resend exige AUTH_EMAIL_API_KEY e AUTH_EMAIL_FROM');
  }
  if (c.OPENAI_API_KEY && !(c.OPENAI_ANALYSIS_MODEL && c.OPENAI_EDITORIAL_MODEL)) {
    throw new Error('Com OPENAI_API_KEY, defina OPENAI_ANALYSIS_MODEL e OPENAI_EDITORIAL_MODEL (IDs do catálogo do seu projeto OpenAI). OPENAI_TRIAGE_MODEL (opcional) liga a triagem por IA antes da análise.');
  }
  for (const field of ['OPENAI_TRIAGE_MODEL', 'OPENAI_ANALYSIS_MODEL', 'OPENAI_EDITORIAL_MODEL'] as const) {
    if (c[field] && !['gpt-6.1-terra', 'gpt-6-luna'].includes(c[field])) {
      throw new Error(`${field}: use gpt-6.1-terra ou gpt-6-luna. Modelos fora desta lista não são permitidos.`);
    }
  }
  const dbPath = c.DATABASE_URL.replace(/^file:/, '');
  return {
    ...c,
    // Fora de produção, um segredo fixo de desenvolvimento evita configuração manual.
    sessionSecret: c.SESSION_SECRET ?? (prod ? '' : 'dev-only-secret-not-for-production-000000'),
    PAYMENT_WEBHOOK_SECRET: c.PAYMENT_WEBHOOK_SECRET ?? (prod ? undefined : 'dev-only-webhook-secret'),
    emailLogin: !(prod && c.AUTH_EMAIL_PROVIDER === 'console'),
    // Links de e-mail nunca usam o Host da requisição (que o cliente controla).
    APP_URL: (c.APP_URL ?? (c.VERCEL_PROJECT_PRODUCTION_URL ? `https://${c.VERCEL_PROJECT_PRODUCTION_URL}` : prod ? undefined : 'http://localhost:5173'))?.replace(/\/$/, ''),
    adminEmails: new Set(c.ADMIN_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)),
    dbPath,
  };
}
