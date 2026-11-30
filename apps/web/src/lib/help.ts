// Conteúdo da central de ajuda (Figma FINAL, telas 45 e 49). Texto editorial sobre o próprio produto;
// dados ainda não definidos (e-mail, prazos, DPO) ficam entre colchetes, como no Figma.
import type { supportCategories } from '@jm/contracts';

export type HelpCategory = (typeof supportCategories)[number];

export const HELP_CATEGORIES: { key: HelpCategory; title: string; hint: string; icon: 'key' | 'card' | 'book' | 'alert' | 'tool' | 'shield' }[] = [
  { key: 'acesso', title: 'Acesso e conta', hint: 'Entrar, senha, código por e-mail, visitante', icon: 'key' },
  { key: 'assinatura', title: 'Assinatura e pagamento', hint: 'Planos, renovação, cancelamento, cobrança', icon: 'card' },
  { key: 'leitura', title: 'Leitura e edição diária', hint: 'Edição das 06:00, salvos, interesses, Aa', icon: 'book' },
  { key: 'estudos', title: 'Estudos e correções', hint: 'Notas A/B/C, metodologia, erratas, retratações', icon: 'alert' },
  { key: 'tecnico', title: 'Problemas técnicos', hint: 'Erros, navegador, conexão, lentidão', icon: 'tool' },
  { key: 'privacidade', title: 'Privacidade e dados (LGPD)', hint: 'Exportar, corrigir ou excluir seus dados', icon: 'shield' },
];

export interface HelpArticle {
  slug: string;
  category: HelpCategory;
  title: string;
  /** Resposta curta (pergunta frequente). */
  answer: string;
  /** Atalho mostrado na resposta curta. */
  action: { label: string; to: string };
  steps: string[];
  note?: { title: string; text: string };
  minutes: number;
}

export const HELP_ARTICLES: HelpArticle[] = [
  {
    slug: 'nao-recebi-o-codigo', category: 'acesso', title: 'Não recebi o código de acesso por e-mail', minutes: 2,
    answer: 'O código chega em instantes e vale por 10 minutos. Confira o spam e espere 30 segundos para pedir outro.',
    action: { label: 'Ver passo a passo', to: '/ajuda/artigos/nao-recebi-o-codigo' },
    steps: [
      'Confira a caixa de spam e as abas de promoções.',
      'Verifique se o e-mail foi digitado sem erros. Na tela de código, use “Trocar e-mail” para corrigir.',
      'Espere 30 segundos e toque em “Reenviar código”. Use sempre o código mais recente: um novo invalida os anteriores.',
      'Prefira entrar com e-mail e senha, se você já criou uma senha.',
    ],
    note: { title: 'Pediu muitos códigos seguidos?', text: 'Por segurança, pausamos novos envios por alguns minutos. Aguarde e tente de novo.' },
  },
  {
    slug: 'esqueci-minha-senha', category: 'acesso', title: 'Esqueci minha senha', minutes: 1,
    answer: 'Na tela Entrar, use “Esqueci minha senha” para receber um link de recuperação, ou entre com código por e-mail.',
    action: { label: 'Recuperar senha', to: '/recuperar-senha' },
    steps: ['Abra a tela Entrar e toque em “Esqueci minha senha”.', 'Informe o e-mail da conta e abra o link que enviamos. Ele vale por 30 minutos.', 'Crie a nova senha e entre de novo. As outras sessões da conta são encerradas.'],
  },
  {
    slug: 'usar-sem-conta', category: 'acesso', title: 'Posso usar o jornal sem criar conta?', minutes: 1,
    answer: 'Sim. Como visitante você lê e salva estudos só neste navegador. Ao criar a conta, seus salvos continuam nela.',
    action: { label: 'Ler sem conta', to: '/entrar' },
    steps: ['Na tela Entrar, toque em “Continuar sem conta”.', 'Seus salvos e interesses ficam só neste navegador.', 'Quando criar a conta com o mesmo navegador, tudo passa para ela.'],
  },
  {
    slug: 'sessao-expirada', category: 'acesso', title: 'Fui desconectado de repente', minutes: 1,
    answer: 'Por segurança, sessões sem uso terminam depois de um tempo, e trocar a senha encerra as outras sessões. Entre de novo.',
    action: { label: 'Entrar de novo', to: '/entrar' },
    steps: ['Entre com o mesmo e-mail que você usa no jornal.', 'Se trocou a senha em outro aparelho, use a senha nova.', 'Se a sessão cai toda hora, abra uma solicitação.'],
  },
  {
    slug: 'cancelar-renovacao', category: 'assinatura', title: 'Como cancelar a renovação da assinatura?', minutes: 1,
    answer: 'Em Assinatura, toque em “Cancelar renovação”. Você continua com acesso até o fim do período já pago.',
    action: { label: 'Abrir Assinatura', to: '/assinatura' },
    steps: ['Abra Assinatura no rodapé ou no seu perfil.', 'Toque em “Cancelar renovação” e confirme.', 'O acesso continua até o fim do período pago; não há nova cobrança.'],
  },
  {
    slug: 'cobranca-errada', category: 'assinatura', title: 'Fui cobrado duas vezes ou o valor está errado', minutes: 1,
    answer: 'Abra uma solicitação do tipo Pedido, assunto “Assinatura e pagamento”, com a data e o valor da cobrança.',
    action: { label: 'Abrir solicitação', to: '/ajuda/solicitacao?tipo=pedido&assunto=assinatura' },
    steps: ['Abra uma solicitação do tipo Pedido.', 'Escolha o assunto “Assinatura e pagamento”.', 'Informe a data e o valor. Não envie o número completo do cartão.'],
  },
  {
    slug: 'horario-da-edicao', category: 'leitura', title: 'Que horas sai a edição do dia?', minutes: 1,
    answer: 'Todo dia às 06:00 (horário de Brasília). Se ainda não apareceu, recarregue a página em alguns minutos.',
    action: { label: 'Ver a edição de hoje', to: '/jornal' },
    steps: ['A edição é publicada às 06:00, horário de Brasília.', 'Se não apareceu, recarregue a página.', 'As edições anteriores ficam em “Edições”.'],
  },
  {
    slug: 'mudar-areas', category: 'leitura', title: 'Como mudar as áreas que aparecem para mim?', minutes: 1,
    answer: 'Em Preferências você escolhe áreas e temas de interesse. A seção “Para você” passa a priorizá-los.',
    action: { label: 'Abrir Preferências', to: '/configuracoes' },
    steps: ['Abra Preferências.', 'Marque as áreas, subáreas e temas que quer acompanhar.', 'Salve. A capa geral continua igual para todos.'],
  },
  {
    slug: 'tamanho-da-letra', category: 'leitura', title: 'Como aumentar o tamanho da letra?', minutes: 1,
    answer: 'Use o botão “Aa” no topo da página. No celular, ele fica no menu.',
    action: { label: 'Ir para a capa', to: '/jornal' },
    steps: ['Toque em “Aa” no cabeçalho.', 'Cada toque troca o tamanho do texto.', 'A escolha fica guardada neste navegador.'],
  },
  {
    slug: 'notas-a1-b2-c3', category: 'estudos', title: 'O que significam as notas A1, B2, C3?', minutes: 2,
    answer: 'A letra vem do desenho do estudo (A: ensaio randomizado, revisão sistemática ou metanálise; B: coorte, caso-controle e afins; C: demais). O número piora com falta de IC ou p-valor, amostra pequena ou incerteza nos números.',
    action: { label: 'Ler a metodologia', to: '/metodologia' },
    steps: ['A letra (A, B ou C) vem do desenho do estudo.', 'O número (1 a 3) piora quando faltam intervalo de confiança e p-valor, quando a amostra é pequena e quando a validação encontrou incerteza.', 'Estudo retratado é sempre C3. Cada nota mostra o motivo em “Por que A1?”.'],
  },
  {
    slug: 'sinalizar-erro', category: 'estudos', title: 'Encontrei um erro em um estudo', minutes: 1,
    answer: 'Na própria análise, use “Sinalizar erro científico”. O relato chega à equipe editorial já ligado ao estudo.',
    action: { label: 'Abrir um estudo', to: '/jornal' },
    steps: ['Abra a análise do estudo.', 'Toque em “Sinalizar erro científico” e descreva o problema.', 'Correções geram nova versão e um aviso visível na página.'],
  },
  {
    slug: 'resumos-por-ia', category: 'estudos', title: 'Os resumos são escritos por IA?', minutes: 2,
    answer: 'A IA extrai os dados do material de origem e redige a análise; validações automáticas conferem os números, e a publicação real exige aprovação de um editor.',
    action: { label: 'Como funciona a revisão', to: '/metodologia' },
    steps: ['A IA recebe só o material autorizado (no beta, o abstract).', 'Validações conferem cada número contra a fonte; divergências bloqueiam o item.', 'Nada real é publicado sem aprovação registrada de um editor.'],
  },
  {
    slug: 'pagina-com-erro', category: 'tecnico', title: 'A página não carrega ou mostra um erro', minutes: 1,
    answer: 'Tente de novo em alguns segundos e confira a internet. Se o erro continuar, abra uma solicitação com o código que aparece no topo da página de erro.',
    action: { label: 'Abrir solicitação', to: '/ajuda/solicitacao?tipo=problema&assunto=tecnico' },
    steps: ['Recarregue a página em alguns segundos.', 'Confira o Wi‑Fi ou os dados móveis.', 'Anote o código (ex.: ERR-504) e abra uma solicitação.'],
  },
  {
    slug: 'exportar-ou-excluir-dados', category: 'privacidade', title: 'Como exportar ou excluir os meus dados?', minutes: 1,
    answer: 'Em Preferências você exporta seus dados (JSON) ou exclui a conta na hora. Para outros pedidos, use o pedido do titular.',
    action: { label: 'Abrir pedido LGPD', to: '/ajuda/lgpd' },
    steps: ['Abra seu Perfil e, no fim da página, use “Exportar meus dados” ou “Excluir conta”.', 'Para corrigir dados, revogar consentimento ou saber com quem compartilhamos, faça o pedido do titular.', 'Confirmamos a identidade pelo e-mail da conta antes de atender.'],
  },
];

export const MOST_READ = ['nao-recebi-o-codigo', 'cancelar-renovacao', 'notas-a1-b2-c3', 'sinalizar-erro', 'exportar-ou-excluir-dados', 'horario-da-edicao'];

/** Busca simples por palavras (sem acento e sem caixa) no título, na resposta e nos passos. */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function searchHelp(q: string): HelpArticle[] {
  const words = fold(q).split(/\s+/).filter((w) => w.length > 2);
  if (!words.length) return [];
  return HELP_ARTICLES
    .map((a) => ({ a, hits: words.filter((w) => fold(`${a.title} ${a.answer} ${a.steps.join(' ')}`).includes(w)).length }))
    .filter((x) => x.hits > 0)
    .sort((x, y) => y.hits - x.hits)
    .map((x) => x.a);
}
