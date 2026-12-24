// Contratos compartilhados entre web e servidor.
// Entradas da API são validadas com zod nos dois lados; saídas são tipos TS.
import { z } from 'zod';

// ---------- Entradas da API ----------
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254))
  // Domínio reservado das contas de visitante: nunca é um e-mail de verdade.
  .refine((e) => !e.endsWith('@visitante.invalid'), 'E-mail inválido.');

/** Evento de webhook de assinatura (provedor-agnóstico). */
export const billingEventSchema = z.object({
  id: z.string().min(1).max(200),
  type: z.enum(['subscription.activated', 'subscription.renewed', 'payment.failed', 'subscription.canceled']),
  data: z.object({ subscriptionId: z.string().min(1).max(200), currentPeriodEnd: z.iso.datetime().optional() }),
});
export type BillingEvent = z.infer<typeof billingEventSchema>;

export const requestCodeInput = z.strictObject({ email: emailSchema });
/** Login mantém suporte a senhas antigas a partir de oito caracteres. */
export const passwordAuthInput = z.strictObject({ email: emailSchema, password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres.').max(128) });
/** Cadastro: também o nome de exibição (espaços, acentos e maiúsculas permitidos). */
export const MIN_REGISTER_PASSWORD_LENGTH = 12;
export const passwordRegisterInput = passwordAuthInput.extend({
  password: z.string().min(MIN_REGISTER_PASSWORD_LENGTH, `Use pelo menos ${MIN_REGISTER_PASSWORD_LENGTH} caracteres na nova senha.`).max(128),
  displayName: z.string().trim().min(2, 'Informe seu nome (pelo menos 2 letras).').max(80, 'Nome muito longo.'),
});
/** Recuperação de senha: pedido do link e troca da senha com o token recebido por e-mail. */
export const forgotPasswordInput = z.strictObject({ email: emailSchema });
export const resetPasswordInput = z.strictObject({
  token: z.string().min(20).max(200),
  password: z.string().min(MIN_REGISTER_PASSWORD_LENGTH, `Use pelo menos ${MIN_REGISTER_PASSWORD_LENGTH} caracteres na nova senha.`).max(128),
});
export const verifyCodeInput = z.strictObject({
  email: emailSchema,
  code: z.string().regex(/^\d{6}$/, 'O código tem 6 dígitos.'),
});

export const professionalProfiles = ['medico', 'residente', 'estudante', 'outro'] as const;

// ---------- Perfil profissional (opcional; público só se o próprio usuário ligar) ----------
const httpsLink = z.string().trim().max(300).pipe(z.url()).refine((u) => u.startsWith('https://'), 'Use um link https://.');
const line = (max: number) => z.string().trim().min(1).max(max);
export const profileDetailsSchema = z.strictObject({
  /** Especialidade e foco, ex.: "Cardiologia · Prevenção cardiovascular". */
  headline: z.string().trim().max(120).nullable(),
  about: z.string().trim().max(1500).nullable(),
  education: z.array(line(160)).max(20),
  certificates: z.array(line(160)).max(30),
  /** Publicações informadas pelo próprio usuário (o Indi não confere). */
  publications: z.array(z.strictObject({
    title: line(250),
    venue: z.string().trim().max(160).nullable(),
    year: z.number().int().min(1900).max(2100).nullable(),
    url: httpsLink.nullable(),
  })).max(30),
  socials: z.strictObject({ linkedin: httpsLink.nullable(), instagram: httpsLink.nullable(), orcid: httpsLink.nullable(), lattes: httpsLink.nullable() }),
  isPublic: z.boolean(),
});
export type ProfileDetails = z.infer<typeof profileDetailsSchema>;
export const emptyProfileDetails: ProfileDetails = {
  headline: null, about: null, education: [], certificates: [], publications: [],
  socials: { linkedin: null, instagram: null, orcid: null, lattes: null }, isPublic: false,
};

/** O que outro usuário vê de um perfil público (sem e-mail, sem atividade de leitura). */
export interface FollowStats { followers: number; following: number; iFollow: boolean }
/** Item das listas Seguidores/Seguindo (Figma 17.4/17.5): só perfis públicos aparecem. */
export interface ProfileConnection { id: string; name: string; headline: string | null; avatarUrl: string | null; iFollow: boolean }
export interface ProfileComment { id: string; body: string; createdAt: string; article: { slug: string; headline: string } }

export interface PublicProfile {
  /** Seguidores e seguindo (só contagens; a lista não é exposta). */
  follow: FollowStats;
  id: string;
  displayName: string;
  avatarUrl: string | null;
  /** false: o leitor não publicou o perfil; só o nome aparece. */
  isPublic: boolean;
  headline: string | null;
  about: string | null;
  education: string[];
  certificates: string[];
  publications: ProfileDetails['publications'];
  socials: ProfileDetails['socials'];
  interests: { slug: string; label: string }[];
}

export const updateMeInput = z.strictObject({
  profile: z.enum(professionalProfiles).nullable().optional(),
  personalizationEnabled: z.boolean().optional(),
  onboarded: z.literal(true).optional(),
});

export const updatePreferencesInput = z.strictObject({
  topics: z.array(z.string().max(80)).max(200),
  sources: z.array(z.string().max(80)).max(50).default([]),
});

export const followTopicInput = z.strictObject({ follow: z.boolean() });

export const readEventInput = z.strictObject({
  articleId: z.string().max(64),
  kind: z.enum(['open', 'complete']),
});

export const feedbackInput = z.strictObject({
  articleId: z.string().max(64),
  value: z.enum(['relevant', 'not_relevant', 'less_of_topic']),
});

export const errorReportInput = z.strictObject({
  articleId: z.string().max(64),
  message: z.string().trim().min(10, 'Descreva o problema em pelo menos 10 caracteres.').max(2000),
});

export const reviewDecisionInput = z.strictObject({
  decision: z.enum(['approve', 'reject', 'request_changes']),
  justification: z.string().trim().min(5, 'Justifique a decisão.').max(2000),
  /** Aprovar análise bloqueada pelo validador exige confirmação explícita e justificativa substantiva (30+ caracteres). */
  overrideBlocked: z.boolean().optional(),
  /** Nota de 1 a 5 que o revisor dá à qualidade da análise da IA (opcional). */
  qualityScore: z.number().int().min(1).max(5).optional(),
  edits: z
    .strictObject({
      editorialHeadline: z.string().trim().min(5).max(200).optional(),
      summary: z.string().trim().min(20).max(1500).optional(),
      inShort: z.string().trim().min(10).max(400).optional(),
    })
    .optional(),
});

export const paymentMethods = ['card', 'pix', 'boleto'] as const;
export const checkoutInput = z.strictObject({
  planId: z.string().max(64),
  method: z.enum(paymentMethods).default('card'),
  /** Cupom aplicado; null quando o leitor remove o cupom de lançamento. */
  coupon: z.string().trim().toUpperCase().max(40).nullable().optional(),
});
export interface Coupon { code: string; discountCents: number; duration: 'forever' | 'once'; validUntil: string | null }

export const idParam = z.object({ id: z.string().max(64) });
export const slugParam = z.object({ slug: z.string().max(200) });
export const topicSlugParam = z.object({ slug: z.string().max(80) });
export const authResponseSchema = z.object({ ok: z.literal(true), onboarded: z.boolean() });
export const adminProcessJobsResponse = z.object({ processed: z.number().int().nonnegative() });
export const adminIngestionInput = z.strictObject({ topic: z.string().max(80).optional() });
export const adminProcessJobsInput = z.strictObject({ max: z.number().int().min(1).max(20).default(5) });
export const adminPublishEditionInput = z.strictObject({ editionId: z.string().max(64).optional(), revision: z.string().max(64).optional() });
export const adminReportInput = z.strictObject({ status: z.enum(['open', 'investigating', 'resolved', 'dismissed']) });
export const adminFlagInput = z.strictObject({ enabled: z.boolean() });
export const adminPlanInput = z.strictObject({ name: z.string().min(2).max(60).optional(), priceCents: z.number().int().min(0).max(1_000_000).optional(), active: z.boolean().optional() });
export const adminUserInput = z.strictObject({ role: z.enum(['reader', 'editor', 'admin']).optional(), status: z.enum(['active', 'disabled']).optional() });

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data no formato AAAA-MM-DD.');
export const articleListQuery = z.object({
  topic: z.string().max(80).optional(),
  design: z.string().max(40).optional(),
  source: z.string().max(40).optional(),
  days: z.coerce.number().int().min(1).max(3650).optional(),
  sort: z.enum(['recent', 'priority']).default('recent'),
  q: z.string().trim().max(120).optional(),
  /** Onde procurar o termo de q: tudo, título, autor, DOI ou PMID. */
  field: z.enum(['all', 'title', 'author', 'doi', 'pmid']).default('all'),
  /** Período por data de publicação (AAAA-MM-DD), inclusive. */
  from: isoDay.optional(),
  to: isoDay.optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
/** Mesmos filtros da lista, sem paginação: base do gráfico de período da busca. */
export const articleTimelineQuery = articleListQuery.omit({ from: true, to: true, cursor: true, limit: true, sort: true });

// ---------- Saída estruturada da IA (contrato do modelo) ----------
// Sem limites de tamanho aqui: o JSON Schema estrito vai para o provedor; os limites
// são checados pelo validador determinístico do servidor.
export const studyDesigns = [
  'rct', 'cluster_rct', 'cohort', 'case_control', 'cross_sectional', 'systematic_review',
  'meta_analysis', 'narrative_review', 'guideline', 'case_report', 'diagnostic_accuracy',
  'economic_evaluation', 'qualitative', 'other', 'unknown',
] as const;
export type StudyDesign = (typeof studyDesigns)[number];

export const locators = ['title', 'abstract', 'result', 'table', 'section', 'metadata'] as const;
export const reviewFlags = [
  'requires_human_review', 'insufficient_input', 'conflicting_data', 'possible_prompt_injection',
  'numeric_uncertainty', 'retraction_or_correction', 'validation_failed',
] as const;

const nstr = z.string().nullable();

export const aiResultSchema = z.strictObject({
  outcome: z.string(),
  outcomeType: z.enum(['primary', 'secondary', 'safety', 'subgroup', 'other', 'unknown']),
  measure: nstr,
  measureKind: z.enum(['ratio', 'difference', 'proportion', 'mean', 'other']).nullable(),
  estimate: z.number().nullable(),
  estimateRaw: nstr,
  unit: nstr,
  comparator: nstr,
  population: nstr,
  timepoint: nstr,
  confidenceInterval: z
    .strictObject({ level: z.number(), lower: z.number(), upper: z.number(), raw: z.string() })
    .nullable(),
  pValue: z
    .strictObject({ raw: z.string(), operator: z.enum(['=', '<', '<=', '>', '>=']), value: z.number() })
    .nullable(),
  sampleSize: z.number().int().nullable(),
  adjusted: z.boolean().nullable(),
  evidenceRef: z.strictObject({ locator: z.enum(locators), quote: nstr }),
  missingReason: nstr,
});
export type AiResult = z.infer<typeof aiResultSchema>;

export const aiAnalysisSchema = z.strictObject({
  inputScope: z.enum(['abstract_only', 'full_text', 'metadata_only']),
  language: z.literal('pt-BR'),
  editorialHeadline: nstr,
  summary: nstr,
  inShort: nstr,
  plainResult: nstr,
  context: nstr,
  objective: nstr,
  studyDesign: z.enum(studyDesigns),
  population: z.strictObject({ description: nstr, sampleSize: z.number().int().nullable(), followUp: nstr }),
  interventionOrExposure: nstr,
  comparator: nstr,
  methods: nstr,
  results: z.array(aiResultSchema),
  clinicalImplications: nstr,
  applicability: nstr,
  limitations: z.array(z.string()),
  riskOfBias: z.strictObject({
    status: z.enum(['not_assessed', 'preliminary_signals']),
    method: nstr,
    rationale: nstr,
  }),
  funding: nstr,
  conflictsOfInterest: nstr,
  claims: z.array(
    z.strictObject({
      text: z.string(),
      locator: z.enum(locators),
      quote: nstr,
      support: z.enum(['direct', 'partial', 'editorial_interpretation']),
      origin: z.enum(['authors', 'observed_data', 'editorial']),
    }),
  ),
  missingFields: z.array(
    z.strictObject({
      field: z.string(),
      reason: z.enum(['not_reported_in_available_material', 'not_applicable', 'requires_full_text']),
    }),
  ),
  reviewFlags: z.array(z.enum(reviewFlags)),
  editorialPriority: z.strictObject({ score: z.number(), rationale: z.string() }),
});
export type AiAnalysis = z.infer<typeof aiAnalysisSchema>;

// ---------- Saídas da API ----------
export type Role = 'reader' | 'editor' | 'admin';

export interface ApiError { code: string; message: string; requestId: string }

export interface Me {
  id: string;
  /** Vazio para visitante. */
  email: string;
  isGuest: boolean;
  role: Role;
  profile: string | null;
  /** Nome de exibição escolhido no cadastro; null para contas antigas e visitantes. */
  displayName: string | null;
  /** Perfil profissional; vazio para visitante. */
  details: ProfileDetails;
  personalizationEnabled: boolean;
  onboarded: boolean;
  entitled: boolean;
  preferences: { topics: string[]; sources: string[] };
  /** Caminho da foto do perfil (servida pela API) ou null. */
  avatarUrl: string | null;
}

export interface Topic {
  id: string;
  slug: string;
  parentSlug: string | null;
  level: 'area' | 'subarea' | 'tema';
  label: string;
  enabled: boolean;
  color: string | null;
}

export interface Source {
  id: string; slug: string; name: string; kind: string; officialUrl: string; status: string; enabled: boolean;
}

/** Força da evidência do estudo: letra = desenho, número = precisão/amostra/incerteza (A1 é a mais forte). */
export const evidenceGrades = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3'] as const;
export type EvidenceGrade = (typeof evidenceGrades)[number];

export interface KeyResult {
  /** Frase em português claro sobre o resultado (redação por IA, validada; null em análises antigas). */
  plain?: string | null;
  outcome: string;
  measure: string | null;
  estimate: number | null;
  estimateRaw: string | null;
  unit: string | null;
  ci: { level: number; lower: number; upper: number; raw: string } | null;
  pRaw: string | null;
  p: { operator: '=' | '<' | '<=' | '>' | '>='; value: number } | null;
  /** PICO/PECO: população, intervenção ou exposição e comparação, como a análise extraiu (null quando ausentes). */
  population?: string | null;
  intervention?: string | null;
  comparator?: string | null;
}

const cardKeyResult = z.object({
  plain: z.string().nullable().optional(), outcome: z.string(),
  measure: z.string().nullable(), estimate: z.number().nullable(), estimateRaw: z.string().nullable(),
  unit: z.string().nullable(), ci: z.object({ level: z.number(), lower: z.number(), upper: z.number(), raw: z.string() }).nullable(),
  pRaw: z.string().nullable(),
  p: z.object({ operator: z.enum(['=', '<', '<=', '>', '>=']), value: z.number() }).nullable(),
  population: z.string().nullable().optional(), intervention: z.string().nullable().optional(), comparator: z.string().nullable().optional(),
});

const articleCardSchema = z.object({
  id: z.string(), slug: z.string(), headline: z.string(), originalTitle: z.string(), inShort: z.string().nullable(),
  studyDesign: z.enum(studyDesigns), publicationType: z.string(), journal: z.string().nullable(), sourceName: z.string(),
  pubDate: z.string().nullable(), doi: z.string().nullable(), pmid: z.string().nullable(), pmcid: z.string().nullable(),
  topics: z.array(z.object({ slug: z.string(), label: z.string(), color: z.string().nullable() })),
  isDemo: z.boolean(), retractionStatus: z.enum(['none', 'corrected', 'retracted']), accessStatus: z.string(),
  keyResult: cardKeyResult.nullable(), evidence: z.object({ grade: z.enum(evidenceGrades), reasons: z.array(z.string()) }),
  journalQualis: z.object({ stratum: z.string(), cycle: z.string() }).nullable(), readingMinutes: z.number(),
  reviewStatus: z.enum(['reviewed', 'demo', 'corrected', 'retracted', 'ai_unreviewed']),
  bookmarked: z.boolean().optional(), read: z.boolean().optional(), reasons: z.array(z.string()).optional(),
});

export const articleListResponse = z.object({ items: z.array(articleCardSchema), nextCursor: z.string().nullable() });

export type ArticleCard = z.infer<typeof articleCardSchema>;

export interface EvidenceResultDto extends AiResult { id: string }

export interface ArticleDetail extends ArticleCard {
  authors: string[];
  doi: string | null;
  pmid: string | null;
  pmcid: string | null;
  canonicalUrl: string | null;
  processedAt: string;
  reviewedAt: string | null;
  reviewerLabel: string | null;
  analysisVersion: number;
  promptVersion: string;
  model: string;
  locked: boolean;
  /** Por que a análise está fechada: visitante sem conta ou limite diário do plano Grátis. */
  lockReason: 'guest' | 'daily_limit' | null;
  /** Leituras completas que ainda restam hoje no Grátis (null no Pro). */
  freeReadsLeft: number | null;
  /** Leitor com Pro (ou equipe): perfil bibliográfico, Modo Interativo e marca-texto. */
  pro: boolean;
  journalClassification: { system: string; stratum: string; cycle: string; sourceUrl: string } | null;
  /** Imagem do artigo, só quando a equipe enviou uma com crédito (Figma FINAL 10 · com imagem). */
  image: ArticleImage | null;
  analysis: (Omit<AiAnalysis, 'results'> & { results: EvidenceResultDto[] }) | null;
  summary: string | null;
  corrections: { date: string; note: string }[];
}

export interface EditionDto {
  id: string;
  date: string;
  number: number;
  version: number;
  publishedAt: string | null;
  isDemo: boolean;
  /** Prévia montada na hora com análises de IA ainda não revisadas (não é edição publicada). */
  isPreview?: boolean;
  /** Prévia: quantos estudos o ciclo diário trouxe nas últimas 36 h (vêm primeiro na capa). */
  freshCount?: number;
  todayCount?: number;
  /** Prévia: data da última análise quando não há nada novo há mais de 14 dias; null = em dia. */
  staleSince?: string | null;
  coverageNote: string | null;
  headline: ArticleCard | null;
  secondary: ArticleCard[];
  sections: { topic: { slug: string; label: string; color: string | null }; items: ArticleCard[] }[];
  forYou: ArticleCard[];
  totalReadingMinutes: number;
}

export interface EditionSummary { date: string; number: number; isDemo: boolean; headline: string | null; items: number }

export interface Plan { id: string; slug: string; name: string; priceCents: number; currency: 'BRL'; interval: 'month' | 'year'; active: boolean; description: string }

export interface SubscriptionDto {
  status: 'none' | 'incomplete' | 'trialing' | 'active' | 'past_due' | 'canceled';
  plan: Plan | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  provider: string | null;
  entitled: boolean;
  /** Valor mensal contratado (já com cupom), cupom e forma de pagamento. */
  amountCents: number | null;
  couponCode: string | null;
  paymentMethod: (typeof paymentMethods)[number] | null;
}

export interface Paged<T> { items: T[]; nextCursor: string | null }

export interface PublicConfig {
  brandName: string;
  realContent: boolean;
  paywall: boolean;
  paymentProvider: string;
  devOutbox: boolean;
  /** false em produção sem provedor de e-mail: só o acesso de visitante funciona. */
  emailLogin: boolean;
  /** Vitrine sem banco persistente: o que o leitor salva pode se perder. */
  ephemeral: boolean;
  features: Record<string, boolean>;
  editionHour: string;
  timezone: string;
}

export const designLabels: Record<StudyDesign, string> = {
  rct: 'Ensaio clínico randomizado',
  cluster_rct: 'Ensaio randomizado por conglomerados',
  cohort: 'Coorte',
  case_control: 'Caso-controle',
  cross_sectional: 'Transversal',
  systematic_review: 'Revisão sistemática',
  meta_analysis: 'Metanálise',
  narrative_review: 'Revisão narrativa',
  guideline: 'Diretriz',
  case_report: 'Relato de caso',
  diagnostic_accuracy: 'Acurácia diagnóstica',
  economic_evaluation: 'Avaliação econômica',
  qualitative: 'Qualitativo',
  other: 'Outro',
  unknown: 'Desenho não identificado',
};

// Documentos oficiais e descoberta bibliográfica não são análises editoriais.
export interface MonitoredDocument {
  id: string;
  source: string;
  kind: 'regulation' | 'publication';
  title: string;
  identifier: string;
  description: string | null;
  date: string | null;
  dateLabel: string;
  url: string;
  stage: string;
  technology: boolean;
}
export interface MonitorSource {
  id: string; name: string; kind: 'regulation' | 'publication';
  url: string; mode: 'automatic' | 'reference'; scope: string;
  /** Campo da fonte; ausente = Medicina/saúde em geral. */
  field?: 'odontologia';
  lastSuccessAt: string | null; error: string | null;
}
export interface MonitorDto { items: MonitoredDocument[]; sources: MonitorSource[] }

// ---------- Modo aprofundamento (Figma FINAL, seção 08) ----------
// Saída da IA por artigo, gerada a partir da extração já validada + abstract. Sem limites de tamanho no schema
// (vai como JSON Schema estrito ao provedor); os limites ficam no validador do servidor.
const deepSection = z.strictObject({
  heading: z.string(),
  paragraphs: z.array(z.string()),
  /** Número em destaque (ex.: "0,78" · "HR do desfecho principal") com o cuidado de interpretação. */
  highlight: z.strictObject({ value: z.string(), label: z.string(), detail: z.string().nullable(), caution: z.string().nullable() }).nullable(),
  concepts: z.array(z.strictObject({ term: z.string(), definition: z.string() })),
  guidingQuestion: z.string().nullable(),
  faq: z.array(z.strictObject({ question: z.string(), answer: z.string() })),
});
const titledText = z.strictObject({ title: z.string(), text: z.string() });
/** Blocos do modelo do Figma (13.1 a 13.6). Cada texto é escrito pela IA sobre ESTE estudo; o desenho fica no frontend. */
export const deepBlocksSchema = z.strictObject({
  /** Resumo: parágrafo depois do número em destaque (o que limita a interpretação). */
  resumoClosing: z.string().nullable(),
  /** Introdução: o que observar ao avançar na leitura. */
  readingGoal: z.string().nullable(),
  /** Metodologia ilustrada: etapas de como a evidência deste estudo foi produzida (3 a 5). */
  methodFlow: z.strictObject({ title: z.string(), subtitle: z.string(), steps: z.array(z.strictObject({ title: z.string(), description: z.string() })), note: z.string() }).nullable(),
  /** Caixa de síntese do método, logo abaixo do fluxo. */
  methodSummary: z.string().nullable(),
  /** Fundamentação epidemiológica (sanfona): delineamento, seleção, busca/coleta, análise. */
  methodFoundations: z.array(z.strictObject({ topic: z.string(), explanation: z.string() })),
  /** Nota do cartão "Resultado da publicação". */
  resultNote: z.string().nullable(),
  /** Exemplo de confundimento aplicado ao estudo (variável citada na fonte). null quando não houver. */
  confounding: z.strictObject({ exposure: z.string(), outcome: z.string(), confounder: z.string(), explanation: z.string() }).nullable(),
  /** Entendendo os vieses: vieses relevantes para ESTE estudo. */
  biases: z.array(titledText),
  /** Validade e aplicabilidade · Informações relatadas pelos autores · Fundamentação metodológica. */
  discussionNotes: z.array(titledText),
  /** Conclusão dos autores: trecho literal do abstract e a tradução. */
  authorsConclusion: z.strictObject({ original: z.string(), translation: z.string() }).nullable(),
  /** Anatomia da conclusão: a frase-chave e suas características (natureza associativa, delimitação populacional…). */
  conclusionAnatomy: z.strictObject({ sentence: z.string(), traits: z.array(titledText) }).nullable(),
  /** Alcance da conclusão: população-alvo, universo amostral, população de estudo e população externa. */
  scope: z.strictObject({
    targetPopulation: z.string(), sampleUniverse: z.string(), studyPopulation: z.string(), participants: z.string().nullable(),
    externalPopulation: z.string(), externalValidity: z.string(),
  }).nullable(),
  /** Fundamentos da causalidade aplicados ao estudo. */
  causality: z.string().nullable(),
  /** Fundamentos para interpretação: associação e causalidade, magnitude e relevância clínica… */
  interpretationKeys: z.array(titledText),
  /** Precisão e validade aplicadas ao estudo (legenda dos alvos). */
  precisionNote: z.string().nullable(),
});
export type DeepBlocks = z.infer<typeof deepBlocksSchema>;
export const emptyDeepBlocks: DeepBlocks = {
  resumoClosing: null, readingGoal: null, methodFlow: null, methodSummary: null, methodFoundations: [], resultNote: null, confounding: null,
  biases: [], discussionNotes: [], authorsConclusion: null, conclusionAnatomy: null, scope: null, causality: null, interpretationKeys: [], precisionNote: null,
};
export const deepDiveSchema = z.strictObject({
  sections: z.strictObject({
    resumo: deepSection, introducao: deepSection, metodologia: deepSection,
    resultados: deepSection, discussao: deepSection, conclusao: deepSection,
  }),
  blocks: deepBlocksSchema,
  /** Como ler a medida principal (risco relativo, HR, AUC…). null quando o estudo não tem medida numérica. */
  measure: z.strictObject({
    name: z.string(),
    whatIs: z.string(),
    howObtained: z.string(),
    interpretation: z.array(z.strictObject({ condition: z.string(), meaning: z.string() })),
    cannotConclude: z.string(),
    complementary: z.string(),
  }).nullable(),
  quiz: z.array(z.strictObject({ question: z.string(), options: z.array(z.string()), correctIndex: z.number().int(), explanation: z.string() })),
  flashcards: z.array(z.strictObject({ topic: z.string(), front: z.string(), back: z.string() })),
});
export type DeepDive = z.infer<typeof deepDiveSchema>;
export const deepSectionKeys = ['resumo', 'introducao', 'metodologia', 'resultados', 'discussao', 'conclusao'] as const;

export type DeepDiveDto =
  | { status: 'ready'; content: DeepDive; model: string; promptVersion: string; createdAt: string; isDemo: boolean }
  | { status: 'missing'; canGenerate: boolean; reason: string | null }
  | { status: 'blocked'; reason: string };

export const explainInput = z.strictObject({ text: z.string().trim().min(40, 'Escreva pelo menos duas frases.').max(2000, 'Use no máximo 2.000 caracteres.') });
export const explainFeedbackSchema = z.strictObject({
  understood: z.array(z.string()),
  missing: z.array(z.string()),
  misconceptions: z.array(z.string()),
  suggestion: z.string(),
});
export type ExplainFeedback = z.infer<typeof explainFeedbackSchema>;

// ---------- Central de ajuda e pedidos LGPD (Figma FINAL, seção 04) ----------
export const supportCategories = ['acesso', 'assinatura', 'leitura', 'estudos', 'tecnico', 'privacidade', 'outro'] as const;
export const supportCategoryLabels: Record<(typeof supportCategories)[number], string> = {
  acesso: 'Acesso e conta', assinatura: 'Assinatura e pagamento', leitura: 'Leitura e edição diária', estudos: 'Estudos e correções',
  tecnico: 'Problemas técnicos', privacidade: 'Privacidade e dados', outro: 'Outro',
};
export const lgpdKinds = ['acesso', 'correcao', 'exclusao', 'portabilidade', 'revogacao', 'compartilhamento'] as const;
export const supportStatusLabels = { aberta: 'Aberta', em_andamento: 'Em andamento', aguardando_voce: 'Aguardando você', respondida: 'Respondida', encerrada: 'Encerrada' } as const;
export type SupportStatus = keyof typeof supportStatusLabels;

const supportText = (max: number, msg: string) => z.string().trim().min(1, msg).max(max);
export const supportTicketInput = z.strictObject({
  kind: z.enum(['duvida', 'problema', 'pedido', 'sugestao']),
  category: z.enum(supportCategories),
  name: supportText(120, 'Informe seu nome.'),
  email: emailSchema,
  subject: supportText(160, 'Escreva um resumo em uma linha.'),
  body: z.string().trim().min(10, 'Descreva o que aconteceu (pelo menos 10 caracteres).').max(5000),
  errorCode: z.string().trim().regex(/^[A-Z]{2,5}-\d{3}$/, 'Código no formato ERR-504.').nullable().optional(),
  page: z.string().trim().max(200).nullable().optional(),
  /** Só quando o leitor marca "Enviar informações técnicas". Nada é coletado sem a marcação. */
  techInfo: z.strictObject({ browser: z.string().max(300), page: z.string().max(300), at: z.string().max(40) }).nullable().optional(),
});
export const lgpdRequestInput = z.strictObject({
  lgpdKind: z.enum(lgpdKinds),
  name: supportText(120, 'Informe seu nome completo.'),
  email: emailSchema,
  details: z.string().trim().max(3000).nullable().optional(),
});
export const supportReplyInput = z.strictObject({ body: z.string().trim().min(1, 'Escreva a mensagem.').max(5000) });
export const supportCloseInput = z.strictObject({ rating: z.number().int().min(1).max(5).nullable().optional() });

export interface SupportTicketDto {
  id: string; protocol: string; kind: string; category: (typeof supportCategories)[number]; lgpdKind: string | null;
  subject: string; status: SupportStatus; rating: number | null; createdAt: string; updatedAt: string;
  messages?: { author: 'leitor' | 'equipe'; body: string; createdAt: string }[];
  attachments?: SupportAttachmentDto[];
}

// ---------- Backend das telas novas do Figma FINAL (2026-11-30) ----------

/** Cadastro estendido (seção 05 do Figma): textos curtos e listas curtas, nada de dado de saúde. */
const shortText = z.string().trim().max(300);
const shortList = z.array(z.string().trim().min(1).max(120)).max(40);
export const signupProfileSchema = z.strictObject({
  pessoais: z.record(z.string().max(40), shortText).optional(),
  secoes: z.record(z.string().max(40), z.record(z.string().max(40), z.union([shortText, shortList]))).optional(),
  interesses: z.strictObject({ pesquisa: shortList, tipos: shortList, idiomas: shortList }).optional(),
});
export type SignupProfile = z.infer<typeof signupProfileSchema>;

export const commentInput = z.strictObject({ body: z.string().trim().min(2, 'Escreva o comentário.').max(2000, 'Use até 2.000 caracteres.'), parentId: z.string().max(64).nullable().optional() });
export const commentVoteInput = z.strictObject({ value: z.union([z.literal(-1), z.literal(0), z.literal(1)]) });
export interface CommentDto {
  id: string; parentId: string | null; body: string; authorName: string; authorProfileId: string | null; avatarUrl: string | null;
  createdAt: string; mine: boolean; likes: number; dislikes: number; myVote: -1 | 0 | 1;
}
/** Comunidade (Figma 18 · Conversas em cartas): comentário principal com o artigo de contexto. */
export interface CommunityAuthor { id: string | null; name: string; headline: string | null; avatarUrl: string | null }
/** Carta da Comunidade: comentário principal de um artigo (kind 'comment') ou conversa aberta pelo leitor (kind 'thread'). */
export interface CommunityPost {
  id: string; kind: 'comment' | 'thread'; title: string | null; topic: string | null; body: string; createdAt: string; replies: number;
  author: CommunityAuthor;
  article: { slug: string; headline: string; topic: string | null; design: string } | null;
  ref: string | null;
}
export interface CommunityFeed {
  items: CommunityPost[];
  inDiscussion: { slug: string; label: string; replies: number; href: string }[];
  participation: { following: number; replies: number } | null;
}
export const communityTabs = ['para-voce', 'recentes', 'sem-resposta'] as const;
/** Tópico da Comunidade que não é área de artigo (Figma: "Saúde pública e regulação"). */
export const PUBLIC_HEALTH_TOPIC = { slug: 'saude-publica-regulacao', label: 'Saúde pública e regulação' } as const;
/** Referência colada pelo leitor: DOI ou link https. Só é exibida; o servidor nunca a busca. */
export const communityRef = z.string().trim().max(300).refine((v) => /^10\.\d{4,9}\/\S+$/.test(v) || /^https:\/\/[^\s]+$/.test(v), 'Cole um DOI (10.xxxx/...) ou um link https.');
export const threadInput = z.strictObject({
  title: z.string().trim().min(5, 'Dê um título à conversa.').max(140, 'Use até 140 caracteres no título.'),
  topic: z.string().min(1, 'Escolha um tópico.').max(80),
  body: z.string().trim().min(10, 'Escreva a mensagem.').max(4000, 'Use até 4.000 caracteres.'),
  articleSlug: z.string().max(200).nullable().optional(),
  ref: communityRef.nullable().optional(),
});
export const threadReplyInput = z.strictObject({ body: z.string().trim().min(2, 'Escreva a resposta.').max(2000, 'Use até 2.000 caracteres.') });
export interface CommunityThread {
  id: string; title: string; body: string; createdAt: string; mine: boolean;
  topic: { slug: string; label: string }; author: CommunityAuthor;
  article: { slug: string; headline: string } | null; ref: string | null;
  replies: { id: string; body: string; createdAt: string; mine: boolean; author: CommunityAuthor }[];
}

export const adminCommentInput = z.strictObject({ status: z.enum(['visible', 'hidden']), reason: z.string().trim().max(300).nullable().optional() });

export const congressStatuses = ['confirmado', 'adiado', 'cancelado'] as const;
const httpsUrl = z.string().trim().url().max(500).refine((u) => u.startsWith('https://'), 'Use um endereço https://.');
export const congressInput = z.strictObject({
  name: z.string().trim().min(3).max(200), area: z.string().trim().min(2).max(80),
  startsOn: isoDay, endsOn: isoDay, location: z.string().trim().max(120).nullable(),
  siteUrl: httpsUrl, source: z.string().trim().max(200).nullable(),
  status: z.enum(congressStatuses).default('confirmado'), statusDocument: z.string().trim().max(500).nullable().optional(),
  registrationUntil: isoDay.nullable().optional(), price: z.string().trim().max(80).nullable().optional(), featured: z.boolean().optional(),
}).refine((c) => c.endsOn >= c.startsOn, { message: 'O fim precisa ser igual ou depois do início.', path: ['endsOn'] });
/** Situação calculada pela data (America/Sao_Paulo) quando o evento não foi cancelado nem adiado. */
export type CongressPhase = 'em_breve' | 'acontecendo' | 'encerrado';
export interface CongressDto {
  id: string; name: string; area: string; startsOn: string; endsOn: string; location: string | null; siteUrl: string; source: string | null;
  status: (typeof congressStatuses)[number]; statusDocument: string | null; phase: CongressPhase;
  registrationUntil: string | null; price: string | null; featured: boolean;
}

/** Imagem do artigo: arquivo enviado pela equipe, sempre com crédito e fonte (Figma "artigo com imagem"). Nunca gerada por IA. */
export const ARTICLE_IMAGE_MAX_BYTES = 1_500_000;
export const articleImageInput = z.strictObject({
  mime: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  dataBase64: z.string().min(4).max(Math.ceil(ARTICLE_IMAGE_MAX_BYTES / 3) * 4 + 8).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Arquivo inválido.'),
  alt: z.string().trim().min(3).max(300), credit: z.string().trim().min(2).max(200),
  sourceUrl: httpsUrl.nullable(), license: z.string().trim().max(120).nullable(),
});
export interface ArticleImage { url: string; alt: string; credit: string; sourceUrl: string | null; license: string | null }

export const supportAttachmentMimes = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'] as const;
export const SUPPORT_ATTACHMENT_MAX_BYTES = 2_000_000;
export const supportAttachmentInput = z.strictObject({
  filename: z.string().trim().min(1).max(120),
  mime: z.enum(supportAttachmentMimes),
  dataBase64: z.string().min(4).max(Math.ceil(SUPPORT_ATTACHMENT_MAX_BYTES / 3) * 4 + 8).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Arquivo inválido.'),
});
export interface SupportAttachmentDto { id: string; filename: string; mime: string; sizeBytes: number; author: 'leitor' | 'equipe'; createdAt: string }

// ---------- Foto do perfil ----------
export const AVATAR_MAX_BYTES = 600_000;
export const avatarInput = z.strictObject({
  mime: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  dataBase64: z.string().min(4).max(Math.ceil(AVATAR_MAX_BYTES / 3) * 4 + 8).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Arquivo inválido.'),
});
export interface ProfileListItem { id: string; displayName: string; headline: string | null; avatarUrl: string | null; isPublic: boolean }

// ---------- Avaliação e sugestões da plataforma (Figma "Index Discovery" · "Avaliação e sugestões · uma pergunta por vez") ----------
// Rota do backend: POST /api/v1/platform-evaluations (ver apps/server/src/api/routes-evaluation.ts).
export const EVALUATION_ROUTE = '/platform-evaluations';
export const EVALUATION_SCREENSHOT_MAX_BYTES = 1_000_000;
const rating5 = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal('nao_sei')]);
export const EVALUATION_IMPROVE = ['design', 'navegacao', 'busca', 'resumos', 'variedade', 'modo_interativo', 'quiz_flashcards_feynman', 'desempenho', 'personalizacao', 'preco', 'outros'] as const;
export const EVALUATION_USEFUL = ['selecao_diaria', 'resumos', 'indicadores', 'busca', 'modo_interativo', 'quiz', 'flashcards', 'feynman', 'personalizacao'] as const;
export const platformEvaluationInput = z.strictObject({
  // 1 a 4 obrigatórias
  q1Satisfaction: z.number().int().min(1).max(5),
  q2Contribution: z.enum(['nao_contribui', 'pouco', 'moderado', 'muito', 'extremamente_util']),
  q3Content: z.strictObject({ quality: rating5, clarity: rating5, reliability: rating5 }),
  q4Improve: z.union([z.literal('nenhum'), z.array(z.enum(EVALUATION_IMPROVE)).min(1).max(EVALUATION_IMPROVE.length)]),
  q4Other: z.string().trim().max(300).nullable().default(null),
  // 5 a 10 opcionais (null = pulada)
  q5Suggestion: z.string().trim().max(2000).nullable().default(null),
  q6Useful: z.union([z.literal('nao_utilizei'), z.array(z.enum(EVALUATION_USEFUL)).min(1).max(EVALUATION_USEFUL.length)]).nullable().default(null),
  q7FindOutside: z.enum(['muito_dificil', 'dificil', 'razoavel', 'facil', 'muito_facil']).nullable().default(null),
  q8Problem: z.boolean().nullable().default(null),
  q8Description: z.string().trim().max(2000).nullable().default(null),
  q8Screenshot: z.strictObject({
    filename: z.string().trim().min(1).max(120),
    mime: z.enum(['image/png', 'image/jpeg', 'image/webp']),
    dataBase64: z.string().min(4).max(Math.ceil(EVALUATION_SCREENSHOT_MAX_BYTES / 3) * 4 + 8).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Arquivo inválido.'),
  }).nullable().default(null),
  q9CostBenefit: z.enum(['muito_ruim', 'ruim', 'razoavel', 'bom', 'excelente', 'nao_assinante']).nullable().default(null),
  q10Nps: z.number().int().min(0).max(10).nullable().default(null),
  anonymous: z.boolean().default(true),
});
export type PlatformEvaluationInput = z.input<typeof platformEvaluationInput>;
// Lembrete "avalie o sistema": a UI registra quando mostrou e o que a pessoa fez.
export const evaluationReminderInput = z.strictObject({
  trigger: z.enum(['saiu_do_artigo', 'voltou_para_hoje', 'intervalo_10min']),
  action: z.enum(['mostrado', 'aceito', 'dispensado']),
});

// ---- Lotes de agentes externos (Dot, ChatGPT agendado) — contrato único, versionado (prompt INDI v3.1 §9–10) ----
// O servidor é a única autoridade: o lote PROPÕE itens, licença e checkpoint; nada aqui aprova, publica ou ativa fonte.
// Objetos estritos: campos de escalada (status, approved, published, metadata livre…) fazem o lote ou o item ser recusado.
export const INTAKE_SCHEMA_VERSION = 'indi.intake.v1';
export const intakeCategories = ['article', 'guideline', 'institutional_news', 'legal_act', 'event'] as const;
export const intakeAgents = ['dot', 'chatgpt_agendado'] as const;
const intakeId = z.string().min(1).max(128).regex(/^[A-Za-z0-9._:-]+$/, 'Use só letras, dígitos, ".", "_", ":" e "-".');
const intakeSlug = z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9-]*$/);
const intakeHttps = z.string().max(2048).pipe(z.url()).refine((u) => u.startsWith('https://'), 'Só https.');
const isoDateTime = z.iso.datetime({ offset: true });

export const intakeItemSchema = z.strictObject({
  itemId: intakeId,
  sourceSlug: intakeSlug,
  channel: intakeSlug,
  category: z.enum(intakeCategories),
  identifiers: z.strictObject({
    doi: z.string().max(256).optional(),
    pmid: z.string().regex(/^\d{1,10}$/).optional(),
    pmcid: z.string().regex(/^PMC\d{1,10}$/i).optional(),
    official: z.string().max(256).optional(),
  }),
  canonicalUrl: intakeHttps,
  title: z.string().trim().min(1).max(500),
  publishedAt: isoDay.nullable(),
  retrievedAt: isoDateTime,
  queryVersion: z.string().min(1).max(64),
  evidence: z.array(z.strictObject({ url: intakeHttps, note: z.string().max(500) })).max(10).default([]),
  /** Declaração do agente: evidência a verificar, nunca autorização. */
  license: z.strictObject({ declared: z.string().max(200), evidenceUrl: intakeHttps.optional() }).nullable(),
  content: z.strictObject({ abstract: z.string().max(20_000).optional(), summary: z.string().max(5_000).optional() }),
});
export type IntakeItem = z.infer<typeof intakeItemSchema>;

/** Envelope: inválido = lote inteiro recusado, sem efeito. Itens são validados um a um depois (resultado por item). */
export const intakeEnvelopeSchema = z.strictObject({
  schemaVersion: z.literal(INTAKE_SCHEMA_VERSION),
  batchId: intakeId,
  runId: intakeId,
  generatedAt: isoDateTime,
  catalogVersion: z.string().min(1).max(64),
  operation: z.literal('item_collection'),
  /** Só informativo: quem envia é o usuário autenticado; este campo não concede autoridade. */
  agent: z.enum(intakeAgents),
  assignment: z.strictObject({
    sourceSlug: intakeSlug, channel: intakeSlug, queryVersion: z.string().min(1).max(64), category: z.enum(intakeCategories),
    window: z.strictObject({ from: isoDay, to: isoDay }),
  }),
  items: z.array(z.unknown()).min(1).max(200),
  /** Proposta de retomada: guardada como proposta, nunca avança a rotina canônica. */
  checkpoint: z.strictObject({ cursor: z.string().max(500), windowEnd: isoDay }).optional(),
});

export const intakeItemStatuses = ['rejected', 'received', 'duplicate', 'conflict', 'pending_homologation'] as const;
export interface IntakeReceipt {
  schemaVersion: typeof INTAKE_SCHEMA_VERSION;
  batchId: string;
  receiptId: string;
  receivedAt: string;
  /** true quando o mesmo lote (mesmo conteúdo) já tinha sido recebido: o recibo é o original. */
  replayed: boolean;
  checkpoint: 'none' | 'proposed';
  counts: Record<(typeof intakeItemStatuses)[number], number>;
  items: { itemId: string; status: (typeof intakeItemStatuses)[number]; reasons: string[]; canonicalArticleId?: string }[];
}
