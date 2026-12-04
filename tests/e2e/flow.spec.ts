import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const SHOTS = 'docs/screenshots';
mkdirSync(SHOTS, { recursive: true });

/** Login pelo fluxo real da UI; o código vem da caixa postal local de desenvolvimento. */
async function login(page: Page, email: string) {
  await page.goto('/entrar');
  await page.getByRole('button', { name: 'Entrar com código por e-mail' }).click();
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Receber código' }).click();
  await expect(page.getByLabel('Código')).toBeVisible();
  // Sem provedor de e-mail no teste: o código é lido da caixa postal local (não aparece mais na tela).
  let code = '';
  await expect.poll(async () => {
    const r = await page.request.get(`/api/v1/dev/outbox?email=${encodeURIComponent(email)}`);
    code = ((await r.json()) as { items: { body: string }[] }).items[0]?.body.match(/\d{6}/)?.[0] ?? '';
    return code;
  }).toMatch(/^\d{6}$/);
  await page.getByLabel('Código').fill(code);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

test('leitor: login, onboarding, edição, detalhe, salvar e persistência', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/jornal$/); // sem landing: abre direto em Hoje (2026-11-26)

  await login(page, 'leitora-e2e@example.com');
  await expect(page).toHaveURL(/boas-vindas/);
  await page.getByRole('button', { name: 'Escolher meus interesses' }).click();
  await page.getByLabel('Diabetes', { exact: true }).check();
  await page.getByRole('button', { name: 'Revisar' }).click();
  await expect(page.getByText('Sua capa vai priorizar estes temas:')).toBeVisible();
  await expect(page.locator('.topic-card').getByText('Diabetes', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir a edição de hoje' }).click();

  await expect(page).toHaveURL(/\/jornal$/);
  await expect(page.getByText('Edição de demonstração.')).toBeVisible();
  const forYou = page.locator('section[aria-labelledby="para-voce"]');
  await expect(forYou.getByText('Você segue Diabetes').first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/jornal-desktop.png`, fullPage: true });

  // Detalhe científico
  // A capa abre com a seleção pessoal (Para você); a manchete editorial é o demo-001.
  await expect(page.locator('#conteudo').getByRole('link', { name: 'Ler a análise completa' }).first()).toBeVisible();
  await page.goto('/artigos/demo-001');
  await expect(page.getByRole('heading', { name: 'Leitura rápida' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Nesta análise' })).toHaveCount(0); // índice removido a pedido (2026-11-19)
  const mainResult = page.getByRole('region', { name: 'Resultado geral' });
  await expect(mainResult.getByText('Desfecho', { exact: true })).toBeVisible();
  const metrics = mainResult.getByRole('table', { name: 'Dados do resultado geral' });
  await expect(metrics.getByRole('columnheader')).toHaveText(['HR', 'IC 95%', 'p-valor']);
  await expect(metrics).toContainText('0,64 a 0,95');
  await expect(page.getByRole('table', { name: /Pergunta do estudo no formato/ })).toHaveCount(0);
  await expect(mainResult.getByRole('table')).toHaveCount(1);
  await page.getByRole('link', { name: 'Ver limitações, vieses e conflitos' }).click();
  await expect(page).toHaveURL(/#limitacoes$/);
  await expect(page.getByRole('heading', { name: 'Limitações, vieses e conflitos' })).toBeInViewport();
  await expect(page.locator('table.results-table')).toContainText('0,64 a 0,95');
  await expect(page.getByRole('group', { name: /Gráfico de efeito/ })).toContainText('Desfecho composto cardiovascular'); // nome completo, sem reticências
  await expect(page.getByRole('group', { name: /Gráfico de efeito/ })).toBeVisible();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Salvo' })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${SHOTS}/artigo-desktop.png`, fullPage: true });

  // Persistência após recarregar
  await page.goto('/salvos');
  await expect(page.getByRole('heading', { name: /meta pressórica intensiva/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: /meta pressórica intensiva/ })).toBeVisible();

  // Preferências editáveis
  await page.goto('/configuracoes');
  await page.getByRole('checkbox', { name: 'Insuficiência cardíaca' }).check();
  await page.getByRole('button', { name: 'Salvar interesses' }).click();
  await expect(page.getByText('Interesses salvos.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Insuficiência cardíaca' })).toBeChecked();

  // Leitor não acessa o painel
  await page.goto('/admin');
  await expect(page.getByText('Acesso restrito à equipe editorial')).toBeVisible();
  const api = await page.request.get('/api/v1/admin/reviews');
  expect(api.status()).toBe(403);
});

test('editor: aprova análise pendente com justificativa e trilha de auditoria', async ({ page }) => {
  await login(page, 'editor-e2e@example.com');
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Central de pendências' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Indicadores principais' })).toBeVisible();
  await page.goto('/admin/revisao');
  await page.getByRole('link', { name: 'Análise fictícia usada para demonstrar a revisão editorial' }).click();
  const approve = page.getByRole('button', { name: 'Registrar decisão' });
  await page.getByRole('radio', { name: /Aprovar/ }).check();
  await expect(approve).toBeDisabled(); // sem justificativa
  await page.getByLabel('Justificativa *').fill('Conferido no teste e2e (item fictício).');
  await expect(page.getByRole('cell', { name: 'Item conferido' }).or(page.getByRole('columnheader', { name: 'Item conferido' }))).toBeVisible();
  await approve.click();
  await expect(page.getByText('Esta versão não está em revisão')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Conferido no teste e2e (item fictício).' })).toBeVisible();
  await page.goto('/admin/auditoria');
  await expect(page.getByRole('cell', { name: 'review.approve' })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/admin-auditoria.png` });
  // Casca nova do painel (Figma Dashboard 03/12/2026): avaliações e Meu perfil com sessões.
  await page.goto('/admin/biblioteca');
  await expect(page.getByRole('heading', { name: 'Biblioteca de artigos', level: 1 })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Todos/ })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/admin-biblioteca.png`, fullPage: true });
  await page.getByRole('button', { name: 'Mais ações' }).first().click();
  await page.getByRole('menuitem', { name: 'Abrir' }).click();
  await expect(page.getByText('Dados bibliográficos')).toBeVisible();
  const articleId = page.url().split('/').pop()!;
  await page.getByRole('tab', { name: 'Métricas' }).click();
  await expect(page.getByText('Leitores únicos')).toBeVisible();
  for (const [path, tab] of [['/admin/revisao', /Pendentes/], ['/admin/integridade', /Abertos/], ['/admin/congressos', /Próximos/], ['/admin/edicoes', /Mês/]] as const) {
    await page.goto(path);
    await expect(page.getByRole('tab', { name: tab })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/admin-${path.split('/')[2]}.png`, fullPage: true });
  }
  await page.goto(`/admin/integridade/${articleId}`);
  await expect(page.getByRole('heading', { name: 'Linha do tempo da investigação' })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/admin-investigacao.png`, fullPage: true });
  for (const [path, text] of [['/admin/fontes', 'Indicadores bibliométricos não são inventados'], ['/admin/jobs', 'Validação jurídica'], ['/admin/custos', 'Aprovadas sem correção'], ['/admin/categorias', 'Seguidores'], ['/admin/comentarios', 'A triagem automática está desligada'], ['/admin/relatos', 'Denúncia de comentário ainda não existe'], ['/admin/analytics', 'Retenção por coorte de cadastro'], ['/admin/newsletter', 'Histórico de envios']] as const) {
    await page.goto(path);
    await expect(page.getByText(text).first()).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/admin-${path.split('/')[2]}.png`, fullPage: true });
  }
  await page.goto('/admin/assinaturas');
  await expect(page.getByText('MRR (ativas)')).toBeVisible();
  await page.goto('/admin/avaliacoes');
  await expect(page.getByRole('heading', { name: 'Avaliações', level: 1 })).toBeVisible();
  await page.locator('button[aria-haspopup="menu"]').click();
  await page.getByRole('menuitem', { name: 'Segurança da conta' }).click();
  await expect(page.getByRole('cell', { name: 'Atual' })).toBeVisible();

  await page.goto('/regulacao');
  await page.getByText('Cadastrar documento oficial (equipe editorial)', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Órgão', exact: true }).selectOption('digital');
  await page.getByLabel('Identificação (tipo, número e ano)').fill('DEMO-REG-001');
  await page.getByLabel('Título oficial').fill('DEMO — portaria fictícia de saúde digital');
  await page.getByLabel('Ementa ou trecho literal').fill('Documento fictício para teste de telemedicina; não é uma norma real.');
  await page.getByLabel('Link oficial HTTPS').fill('https://www.gov.br/saude/pt-br/demo-reg-001');
  await page.getByLabel('Conferi a fonte oficial', { exact: false }).check();
  await page.getByRole('button', { name: 'Salvar documento oficial', exact: true }).click();
  await expect(page.getByText('Documento cadastrado.', { exact: true })).toBeVisible();
  await page.getByLabel('Tecnologia em saúde', { exact: true }).check();
  await expect(page.getByRole('heading', { name: 'DEMO — portaria fictícia de saúde digital' })).toBeVisible();
  await page.getByLabel('Buscar por assunto ou identificação').fill('nenhum-resultado');
  await expect(page.getByText('Nenhum documento disponível com estes filtros', { exact: true })).toBeVisible();
});

test('conta com senha: cria, sai e entra de novo', async ({ page }) => {
  const email = `senha-${Date.now()}@example.com`;
  await page.goto('/entrar');
  await page.getByRole('tab', { name: 'Criar conta' }).click();
  await page.getByLabel('Nome de exibição').fill('Dra. Teste da Silva');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('senha-forte-1');
  await page.getByLabel('Repita a senha').fill('senha-forte-1');
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
  // Depois de criar a conta vem o cadastro estendido (Figma FINAL, seção 05).
  await expect(page).toHaveURL(/cadastro\/dados/);
  await page.getByLabel('Data de nascimento').fill('31/02/1990');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText('Informe uma data de nascimento válida.')).toBeVisible();
  await page.getByLabel('Data de nascimento').fill('15/03/1990');
  await page.getByLabel('País de origem').fill('Brasil');
  await page.getByLabel('Estado').selectOption('SP');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { name: 'Formação e experiência' })).toBeVisible();
  await page.getByRole('link', { name: /Graduação/ }).click();
  await page.getByLabel('Tipo de instituição').selectOption('Privada');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('link', { name: /Graduação.*Privada/ })).toBeVisible();
  await page.getByRole('link', { name: 'Continuar para interesses' }).click();
  await page.getByText('Medicina e cuidado em saúde').click();
  await page.getByRole('button', { name: 'Clínica médica', exact: true }).click();
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByText('Alterações salvas com sucesso.')).toBeVisible();
  await page.context().clearCookies();
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('senha-errada');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.');
  await page.getByLabel('Senha', { exact: true }).fill('senha-forte-1');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/boas-vindas|jornal/);
});

test('visitante: entra sem e-mail e a barra de seções indica que há mais itens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/entrar');
  await page.getByRole('button', { name: 'Continuar sem conta' }).click();
  await expect(page).toHaveURL(/boas-vindas/);
  await page.getByRole('button', { name: 'Concluir depois' }).click();
  await expect(page).toHaveURL(/\/jornal$/);
  // No celular a conta fica no menu hambúrguer.
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Menu' }).getByText('Visitante', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Fechar menu' }).click();
  const sections = page.getByRole('navigation', { name: 'Seções' }).getByRole('link');
  await expect(sections.nth(0)).toHaveText('Hoje');
  await expect(sections.nth(1)).toHaveText('Congressos');
  // Comunidade é a terceira aba (antes chamada "Perfis (teste)").
  await expect(sections.nth(2)).toHaveText('Comunidade');
  // Odontologia vem logo depois de Comunidade (pedido do Matheus, 2026-12-02).
  await expect(sections.nth(3)).toHaveText('Odontologia');
  await expect(sections.nth(4)).toHaveText('Clínica médica');
  const more = page.getByRole('button', { name: 'Ver mais seções' });
  await expect(more).toBeVisible();
  await more.click();
  await expect(page.getByRole('button', { name: 'Ver seções anteriores' })).toBeVisible();
  // visitante não assina sem e-mail
  await page.goto('/assinatura');
  await expect(page.getByRole('link', { name: 'Informar e-mail para assinar' }).first()).toBeVisible();
});

for (const width of [320, 360, 390, 768, 820, 1024, 1440]) {
  test(`responsivo sem overflow horizontal em ${width}px`, async ({ page }) => {
    test.setTimeout(180_000); // muitas telas por largura
    await page.setViewportSize({ width, height: 900 });
    await login(page, `largura-${width}-e2e@example.com`); // equipe vale como Pro: vê análise, congressos e Modo Interativo
    await expect(page).not.toHaveURL(/\/entrar/);
    for (const path of ['/', '/jornal', '/artigos/demo-001', '/areas/clinica-medica', '/entrar', '/regulacao', '/publicacoes', '/congressos', '/busca?q=a', '/ajuda', '/ajuda/lgpd', '/assinatura', '/artigos/demo-001/interativo', '/recuperar-senha', '/nao-existe']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      if (path === '/jornal') {
        await expect(page.getByRole('heading', { name: 'Em alta' })).toBeVisible();
      }
      if (path === '/artigos/demo-001') {
        const details = page.locator('.publication-details');
        await expect(details).not.toHaveAttribute('open', '');
        await expect(page.getByRole('heading', { name: 'Limitações em destaque' })).toBeVisible();
        const table = page.locator('table.results-table');
        expect(await table.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await details.getByText('Ver detalhes da publicação', { exact: false }).click();
        await expect(details).toHaveAttribute('open', '');
        await expect(details.getByText('DEMO-001', { exact: false })).toBeVisible();
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${path} em ${width}px`).toBeLessThanOrEqual(0);
    }
    if (width === 390 || width === 820) {
      await page.goto('/jornal');
      await page.screenshot({ path: `${SHOTS}/jornal-${width === 390 ? "mobile-390" : "tablet-820"}.png`, fullPage: true });
      await page.goto('/artigos/demo-001');
      await page.screenshot({ path: `${SHOTS}/artigo-${width === 390 ? "mobile-390" : "tablet-820"}.png`, fullPage: true });
      await page.goto('/regulacao');
      await page.screenshot({ path: `${SHOTS}/regulacao-${width}.png`, fullPage: true });

    }
  });
}

test('acessibilidade básica: link de pular, botões com nome, foco visível, tema escuro', async ({ page }) => {
  await page.goto('/jornal');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Pular para o conteúdo' })).toBeFocused();
  const unnamed = await page.evaluate(() =>
    [...document.querySelectorAll('button, a[href]')].filter((el) => !(el.getAttribute('aria-label') || el.textContent?.trim())).length,
  );
  expect(unnamed).toBe(0);
  const outline = await page.evaluate(() => {
    const a = document.querySelector('a.skip-link') as HTMLElement;
    a.focus();
    return getComputedStyle(a).outlineStyle;
  });
  expect(outline).not.toBe('none');
  // botão de tema: Automático → Claro → Escuro, e a escolha sobrevive ao recarregar
  const themeBtn = page.getByRole('button', { name: /^Tema:/ });
  await themeBtn.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await themeBtn.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: `${SHOTS}/jornal-escuro.png` });
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe('rgb(20, 18, 15)');
});

test('leitura ampliada no celular mantém resultados acessíveis', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('jm:fs', '1.25'));
  await login(page, 'zoom-e2e@example.com');
  await expect(page).not.toHaveURL(/\/entrar/);
  await page.goto('/artigos/demo-001');
  await expect(page.locator('table.results-table')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('barra de seções fica presa no topo sem mudar a altura do cabeçalho ao rolar', async ({ page }) => {
  await page.goto('/jornal'); // o artigo não tem a barra de seções (Figma 10), então o teste usa a capa
  await expect(page.getByRole('navigation', { name: 'Seções' })).toBeVisible();
  const h = () => page.evaluate(() => document.body.scrollHeight);
  const before = await h();
  await page.evaluate(() => window.scrollTo(0, 400));
  await page.waitForTimeout(100);
  expect(await h()).toBe(before);
  const top = await page.getByRole('navigation', { name: 'Seções' }).evaluate((n) => n.getBoundingClientRect().top);
  expect(top).toBeLessThanOrEqual(1);
});

test('planos: visitante e Grátis veem o convite; o Pro (equipe) abre o Modo Interativo', async ({ page }) => {
  await page.goto('/artigos/demo-001');
  await expect(page.getByText('Entre para ler a análise completa')).toBeVisible();
  await login(page, 'gratis-e2e@example.com');
  await expect(page).not.toHaveURL(/\/entrar$/);
  await page.goto('/artigos/demo-001');
  await expect(page.getByText(/Plano Grátis: você ainda pode abrir 4 análises completas hoje/)).toBeVisible();
  await expect(page.getByRole('link', { name: /Modo Interativo · Pro/ }).first()).toBeVisible();
  await page.goto('/congressos');
  await expect(page.getByText('Os congressos fazem parte do plano Pro.')).toBeVisible();
  await page.goto('/assinatura');
  await expect(page.getByText('Ler 5 artigos completos por dia').first()).toBeVisible();
});

test('Modo Interativo: explique, quiz e flashcards do estudo de demonstração', async ({ page }) => {
  await login(page, 'interativo-e2e@example.com');
  await expect(page).not.toHaveURL(/\/entrar/);
  await page.goto('/artigos/demo-001');
  await page.getByRole('link', { name: 'Modo Interativo' }).click();
  await expect(page).toHaveURL(/\/artigos\/demo-001\/interativo/);
  await expect(page.getByRole('heading', { name: 'Explique o estudo com suas palavras' })).toBeVisible();
  await page.goto('/artigos/demo-001/interativo?secao=quiz');
  await page.getByRole('radio', { name: /ritmo menor no grupo intensivo/ }).click();
  await page.getByRole('button', { name: 'Conferir resposta' }).click();
  await expect(page.getByText(/Você acertou\.|Resposta correta:/)).toBeVisible();
  await page.goto('/artigos/demo-001/interativo?secao=flashcards');
  await page.getByRole('button', { name: 'Virar cartão' }).click();
  await expect(page.getByRole('button', { name: 'Ver pergunta' })).toBeVisible();
  await page.getByRole('link', { name: 'Sair do Modo Interativo' }).click();
  await expect(page).toHaveURL(/\/artigos\/demo-001$/);
});

test('central de ajuda: busca, abre solicitação com protocolo e acompanha a conversa', async ({ page }) => {
  await login(page, 'ajuda-e2e@example.com');
  await page.goto('/ajuda');
  await expect(page.getByRole('heading', { name: 'Central de ajuda' })).toBeVisible();
  await page.getByLabel('Buscar na central de ajuda').fill('código');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await expect(page.getByRole('region', { name: 'Resultados da busca' }).getByRole('link', { name: 'Não recebi o código de acesso por e-mail' })).toBeVisible();
  await page.goto('/ajuda/solicitacao?tipo=problema&assunto=tecnico&codigo=ERR-504');
  await page.getByLabel('Nome', { exact: true }).fill('Leitora Teste');
  await page.getByLabel('Resumo em uma linha').fill('A página do artigo não carrega (teste)');
  await page.getByLabel('Descreva o que aconteceu').fill('Solicitação fictícia criada pelo teste e2e.');
  await page.getByRole('button', { name: 'Enviar solicitação' }).click();
  await expect(page.getByText(/Protocolo IND-\d{8}-[A-Z2-9]{5}/)).toBeVisible();
  await page.getByRole('link', { name: 'Acompanhar solicitação' }).click();
  await expect(page.getByRole('region', { name: 'Conversa' }).getByText('Solicitação fictícia criada pelo teste e2e.')).toBeVisible();
});

test('planos e checkout em modo teste: cupom aplicado, boleto de teste e confirmação', async ({ page }) => {
  await login(page, 'checkout-e2e@example.com');
  await page.goto('/assinatura');
  await expect(page.getByRole('heading', { name: 'Escolha o seu plano' })).toBeVisible();
  await page.getByRole('link', { name: 'Assinar o Pro' }).click();
  await expect(page.getByText('JALECONOVO aplicado')).toBeVisible();
  await page.getByRole('radio', { name: 'Boleto' }).click();
  await expect(page.getByText('Boleto de teste · sem validade')).toBeVisible();
  await page.getByRole('button', { name: /Baixar boleto · R\$\s?19,90/ }).click();
  await expect(page.getByRole('heading', { name: 'Assinatura confirmada' })).toBeVisible();
  await expect(page.getByText('Boleto (teste)')).toBeVisible();
});

test('avaliação e sugestões: uma pergunta por vez, envio anônimo e lembrete', async ({ page }) => {
  // Lembrete ao sair de um artigo.
  await page.goto('/jornal');
  await page.locator('a[href^="/artigos/"]').first().click();
  await expect(page).toHaveURL(/\/artigos\//);
  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const reminder = page.getByRole('dialog', { name: 'Avalie o Index Discovery' });
  await expect(reminder).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/avaliacao-lembrete.png` });
  await reminder.getByRole('link', { name: 'Avaliar agora' }).click();

  await expect(page).toHaveURL(/\/avaliacao$/);
  await page.getByRole('button', { name: 'Começar' }).click();
  await page.getByRole('button', { name: 'Próxima' }).click();
  await expect(page.getByRole('alert')).toHaveText('Escolha uma opção da escala.');
  await page.getByText('Satisfeito', { exact: true }).click();
  await page.getByRole('button', { name: 'Próxima' }).click();
  await page.getByText('Contribui muito').click();
  await page.getByRole('button', { name: 'Próxima' }).click();
  await page.getByLabel('Qualidade científica: Bom').check({ force: true });
  await page.getByLabel('Clareza dos resumos: Excelente').check({ force: true });
  await page.getByLabel('Confiabilidade das informações: Não sei avaliar').check({ force: true });
  await page.screenshot({ path: `${SHOTS}/avaliacao-p3.png`, fullPage: true });
  await page.getByRole('button', { name: 'Próxima' }).click();
  await page.getByText('Busca e filtros de artigos').click();
  await page.getByRole('button', { name: 'Próxima' }).click();
  for (let i = 5; i <= 9; i++) await page.getByRole('button', { name: 'Pular pergunta' }).click();
  await expect(page.getByText('Pergunta 10 de 10')).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Nota de 0 a 10' }).getByText('9', { exact: true }).click();
  await page.getByRole('button', { name: 'Enviar avaliação' }).click();
  await expect(page.getByRole('heading', { name: 'Obrigado pela sua contribuição!' })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/avaliacao-obrigado.png` });

  // Depois de avaliar, o lembrete não volta.
  await page.getByRole('link', { name: 'Voltar para Hoje' }).click();
  await expect(page.getByRole('dialog', { name: 'Avalie o Index Discovery' })).toHaveCount(0);
});
