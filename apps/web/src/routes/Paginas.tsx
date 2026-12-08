import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api, fmtDateTime } from '../lib/api';
import { ErrorState, Loading, PageTitle } from '../components/ui';
import { ErrorPage } from '../components/ErrorPage';


// Figma 14.3 (Metodologia e fontes · texto integral · computador): índice "Nesta página" + 11 seções.
const METODOLOGIA: [string, string, string[]][] = [
  ['descoberta', 'Descoberta e monitoramento científico', [
    'A metodologia do INDI contempla o monitoramento de bases bibliográficas, periódicos científicos, sociedades científicas, instituições de ensino e pesquisa e demais fontes institucionais nacionais e internacionais previamente selecionadas.',
    'A identificação das publicações ocorre prioritariamente por meio de integrações oficiais e outros mecanismos autorizados de consulta. A cobertura das fontes está condicionada à disponibilidade técnica das integrações, às condições de acesso e às respectivas políticas de utilização.',
    'O monitoramento não pressupõe cobertura integral de toda a produção científica existente.',
  ]],
  ['selecao', 'Seleção e elegibilidade das publicações', [
    'A seleção das publicações considera critérios de pertinência temática, natureza científica, situação editorial, identificação bibliográfica e disponibilidade das informações.',
    'O feed de artigos científicos é destinado a publicações submetidas à revisão por pares. Documentos institucionais, diretrizes, comunicados oficiais e outras modalidades de conteúdo são considerados de acordo com sua natureza e apresentados em categorias apropriadas.',
    'Resultados negativos, inconclusivos ou divergentes não constituem, por si só, critérios de exclusão.',
    'A inclusão de uma publicação no INDI não representa certificação de sua qualidade metodológica, validade científica ou aplicabilidade clínica.',
  ]],
  ['acesso', 'Acesso, propriedade intelectual e licenciamento', [
    'A disponibilidade pública de uma publicação não implica autorização irrestrita para sua reprodução, adaptação, tradução, processamento automatizado ou exploração comercial.',
    'A política de utilização de conteúdo do INDI considera as condições de licenciamento, os direitos dos respectivos titulares e as hipóteses legalmente permitidas.',
    'Quando não houver autorização compatível com o uso pretendido, ou quando sua situação jurídica não puder ser suficientemente determinada, a disponibilização fica limitada aos metadados bibliográficos cuja utilização seja permitida e aos direcionamentos para as fontes originais.',
    'A presença de uma publicação na plataforma não implica a disponibilização de seu texto integral nem a substituição dos serviços oferecidos pelos respectivos periódicos e editoras.',
  ]],
  ['processamento', 'Processamento e organização das informações', [
    'O INDI utiliza recursos computacionais e modelos de inteligência artificial como instrumentos auxiliares de extração, organização e apresentação das informações científicas.',
    'O processamento considera a natureza da publicação, seus objetivos, características metodológicas, população estudada, resultados e limitações, de acordo com o material efetivamente disponível e autorizado para essa finalidade.',
    'A extensão das informações apresentadas depende da fonte utilizada, distinguindo-se conteúdos elaborados a partir de metadados, resumos científicos ou textos integrais autorizados.',
    'A ausência de informações na fonte consultada não deve ser interpretada como ausência dessas informações na publicação original.',
  ]],
  ['validacao', 'Validação e controle das informações', [
    'A metodologia prevê verificações automatizadas destinadas a identificar inconsistências, divergências e possíveis erros nas informações processadas.',
    'Essas verificações abrangem, quando aplicáveis, a correspondência entre os resultados apresentados e suas respectivas fontes, a coerência das medidas estatísticas e a preservação do contexto em que os dados foram originalmente reportados.',
    'Os mecanismos automatizados de verificação não equivalem à revisão por pares, à validação metodológica independente ou à revisão integral realizada por especialistas.',
    'Informações produzidas com auxílio de inteligência artificial estão sujeitas a limitações e imprecisões.',
  ]],
  ['compreensao', 'Compreensão científica multidimensional', [
    'A organização científica das publicações considera diferentes dimensões de análise, respeitando as particularidades de cada delineamento de pesquisa e a disponibilidade das informações.',
    'Entre essas dimensões estão as características metodológicas, a população estudada, os resultados apresentados, a magnitude dos efeitos, a precisão estatística, as potenciais fontes de viés, as limitações e os aspectos relacionados à aplicabilidade dos resultados.',
    'Essas informações são apresentadas de maneira contextualizada, sem atribuição de uma classificação global própria de qualidade ou força da evidência.',
    'O delineamento, o tamanho amostral, a significância estatística e os indicadores bibliométricos não constituem, isoladamente, critérios suficientes para estabelecer a validade científica de uma publicação.',
    'Quando disponibilizadas, classificações formais da certeza da evidência devem ser identificadas de acordo com sua origem e metodologia.',
  ]],
  ['perfil', 'Perfil da publicação', [
    'O Perfil da publicação reúne informações bibliográficas, bibliométricas e editoriais destinadas a contextualizar a produção científica e seus respectivos veículos de publicação.',
    'Podem ser apresentados dados de identificação, indexação, citações, indicadores de impacto, referências bibliográficas, condições de acesso, licenciamento e situação editorial, conforme a disponibilidade e as permissões de utilização de cada fonte.',
    'Os indicadores apresentados possuem caráter informativo e não representam uma avaliação individual da qualidade metodológica, da confiabilidade ou da relevância clínica dos estudos.',
  ]],
  ['organizacao', 'Organização editorial e personalização', [
    'A organização das publicações considera critérios de atualidade, pertinência temática, relevância editorial e preferências dos usuários.',
    'A seleção de publicações em destaque tem como finalidade facilitar a descoberta de conteúdos potencialmente relevantes aos interesses acadêmicos e profissionais do usuário.',
    'A posição de uma publicação na plataforma não representa superioridade metodológica, maior certeza científica ou recomendação de aplicação de seus resultados.',
  ]],
  ['integridade', 'Integridade editorial, correções e retratações', [
    'O acompanhamento da situação editorial das publicações considera as informações disponibilizadas pelas fontes originais e pelas bases de dados consultadas.',
    'A política de integridade editorial prevê a identificação e a sinalização de correções, erratas, expressões de preocupação e retratações, quando reconhecidas pelas fontes monitoradas.',
    'Publicações retratadas não devem permanecer entre as recomendações científicas regulares. Sua identificação poderá ser preservada para fins de transparência, contextualização e rastreabilidade.',
    'Eventuais inconsistências nos conteúdos disponibilizados pelo INDI poderão ser comunicadas por meio dos canais institucionais da plataforma.',
  ]],
  ['transparencia', 'Transparência e responsabilidade', [
    'O INDI reconhece a importância da identificação das fontes, da atribuição das informações aos seus respectivos autores e da distinção entre dados originalmente publicados e conteúdos elaborados pela plataforma.',
    'O processamento automatizado não implica a realização de revisão humana individual de todas as publicações. Quando realizada, a revisão humana deverá ser identificada de acordo com sua natureza e abrangência.',
    'A disponibilidade, a atualização e a abrangência das informações estão condicionadas às limitações das fontes consultadas e dos mecanismos de processamento utilizados.',
  ]],
  ['finalidade', 'Finalidade e limites de atuação', [
    'O Index Discovery (INDI) possui finalidade exclusivamente informativa, científica e educacional. Seus conteúdos podem ser elaborados com auxílio de inteligência artificial e estão sujeitos a limitações, imprecisões e atualizações. As informações disponibilizadas não constituem aconselhamento médico, orientação diagnóstica, prescrição terapêutica ou recomendação de conduta clínica, tampouco substituem a consulta às fontes originais, a avaliação crítica das evidências científicas ou o julgamento profissional. As decisões clínicas permanecem sob responsabilidade dos profissionais de saúde habilitados.',
  ]],
];

export function Metodologia() {
  return (
    <div className="mx-auto grid max-w-[1280px] gap-8 px-4 pt-8 pb-12 xl:grid-cols-[15.5rem_minmax(0,51rem)] xl:gap-14 xl:px-20 xl:pt-14 xl:pb-16">
      {/* Figma 14.3: índice "Nesta página" numerado à esquerda; no celular vira lista curta acima do texto. */}
      <aside>
        <nav aria-label="Nesta página" className="xl:sticky xl:top-24">
          <p className="kicker m-0 pt-[3px] text-[10px] tracking-[0.1em] text-primary">Nesta página</p>
          <ol className="m-0 grid list-none gap-0 p-0 py-4">
            {METODOLOGIA.map(([id, titulo], i) => (
              <li key={id}>
                <a href={`#${id}`} className="flex gap-3 py-2.5 text-xs leading-5 text-muted no-underline hover:text-primary hover:underline">
                  <span className="w-[22px] shrink-0 text-[11px] font-semibold text-primary tnum">{String(i + 1).padStart(2, '0')}</span>
                  <span>{titulo}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="grid gap-[18px] pb-3">
          <p className="kicker m-0 text-[11px] tracking-[0.1em] text-primary">Como trabalhamos</p>
          <h1 className="m-0 font-serif text-[46px] leading-[54px] font-semibold">Metodologia e fontes</h1>
          <p className="m-0 text-[17px] leading-[29px] hyphens-auto md:text-justify">O Index Discovery (INDI) é uma plataforma de descoberta, organização e comunicação científica voltada à disseminação do conhecimento nas áreas da saúde. Sua metodologia busca facilitar o acesso à produção científica, respeitando a integridade das informações, os princípios da comunicação científica e os direitos de propriedade intelectual.</p>
        </header>
        {METODOLOGIA.map(([id, titulo, paras], i) => (
          <section key={id} id={id} aria-labelledby={`${id}-t`} className="grid scroll-mt-24 gap-4 border-t border-line pt-7 pb-8">
            <h2 id={`${id}-t`} className="m-0 font-serif text-[28px] leading-[34px] font-semibold">{i + 1}. {titulo}</h2>
            {paras.map((p) => <p key={p.slice(0, 40)} className="m-0 text-base leading-[27px] hyphens-auto md:text-justify">{p}</p>)}
          </section>
        ))}
      </div>
    </div>
  );
}

const AD = 'A DEFINIR';
// Figma 08 (Privacidade e termos · container 1120): minuta para revisão jurídica. Os trechos "A DEFINIR" aparecem em negrito.
const PRIV_TEXTO: [string, string, [string, string[]][]][] = [
  ['dados', 'Dados que coletamos', [
    ['Responsável e canais de contato', [
      'O Index Discovery — INDI organiza e apresenta informações científicas em Medicina e Odontologia. Esta página reúne a política de privacidade e as condições gerais de uso. O conteúdo abaixo é uma minuta: os campos pendentes precisam ser definidos e a operação técnica deve corresponder ao texto antes da publicação.',
      `Responsável legal, razão social ou nome, CNPJ ou identificação aplicável, endereço, canal de suporte e canal de privacidade: ${AD}. Última atualização e identificação da versão: ${AD}.`,
    ]],
    ['Acesso, cadastro e perfil de marketing', [
      'A leitura da plataforma é aberta ao público, sem restrição geral de idade. Acesso livre não significa, por si só, que todos os recursos sejam gratuitos: funcionalidades e condições de eventuais planos pagos devem ser informadas separadamente antes da contratação.',
      `O preenchimento do perfil demográfico para finalidades de marketing é destinado exclusivamente a pessoas com 18 anos ou mais e deve ser opcional, com informação clara sobre sua finalidade. Não será condição para a leitura aberta. A forma de confirmação da maioridade, o registro da escolha e os controles de alteração e retirada dessa participação: ${AD}.`,
      `O perfil demográfico poderá conter as informações efetivamente solicitadas no formulário, como faixa etária, localização em nível compatível com a finalidade, formação, área profissional e interesses. Relação final dos campos, indicação dos obrigatórios e opcionais e justificativa de necessidade de cada informação: ${AD}. Não se deve coletar informação excessiva ou usar a ficha para solicitar dados sensíveis sem avaliação específica.`,
      `Dados de conta, quando houver cadastro, poderão incluir nome, e-mail, identificador e informações necessárias à autenticação. Preferências, publicações salvas, marcações de leitura e registros de utilização devem ser tratados apenas conforme as funcionalidades adotadas. Inventário final dos dados de conta e dos eventos de utilização: ${AD}.`,
    ]],
    ['Menores de idade e dados de terceiros', [
      `O acesso ao conteúdo por menores não autoriza a coleta de seus dados para formar perfis de marketing ou direcionar publicidade comercial por perfilamento. Dados eventualmente necessários a outras funcionalidades deverão observar o melhor interesse e os requisitos legais aplicáveis. Fluxo de conta de menores, participação de responsáveis e salvaguardas: ${AD}.`,
      'O INDI não solicita prontuários, dados identificáveis de pacientes nem informações sobre a saúde do usuário para prestar seu serviço principal. Não envie nomes, exames identificados, fotografias clínicas ou documentos de terceiros. Dados indevidamente inseridos em campos livres poderão ser restringidos ou removidos, respeitadas as obrigações legais.',
    ]],
    ['Atendimento, contribuições e dados técnicos', [
      `Comentários, exercícios, relatos de erro, avaliações e contatos de suporte poderão envolver dados fornecidos voluntariamente pelo usuário. Ficha de atendimento, campos solicitados, anexos aceitos e regras de conservação: ${AD}. As informações de perfil ou comentários que forem públicas deverão ser identificadas antes da publicação.`,
      `Cookies, armazenamento local, endereço IP, datas e horários, registros de falhas e dados de navegador poderão ser necessários ao funcionamento ou à segurança, conforme a arquitetura adotada. Inventário de tecnologias, finalidades e duração: ${AD}. Tecnologias opcionais que dependam de consentimento não devem ser ativadas sem a escolha correspondente.`,
      `Se houver recursos pagos, os dados necessários à contratação, faturamento, cobrança e restituição deverão ser informados antes da compra. Modelo de pagamento e informações tratadas: ${AD}.`,
    ]],
  ]],
  ['uso', 'Para que usamos', [
    ['Administração de público, marketing e anúncios', [
      'As informações do perfil demográfico de adultos serão utilizadas para administração de público, compreensão da audiência e planejamento do marketing e dos anúncios do INDI. Essa finalidade é comercial e administrativa: o perfil não será utilizado para pesquisa científica, estudos com participantes ou produção de resultados de pesquisa.',
      `A participação nessa coleta deve ser específica e opcional, sem autorização genérica decorrente da aceitação dos termos. O INDI deverá disponibilizar informações sobre os dados utilizados e um meio de retirar a participação no marketing. Texto de consentimento, registro da escolha, controles de retirada e eventual uso de outras bases legais: ${AD}.`,
      'Os dados poderão subsidiar análises internas de audiência e planejamento de campanhas. Não serão enviados a plataformas de anúncios como listas de contatos, públicos personalizados ou identificadores para correspondência de usuários. Publicidade baseada em perfilamento não será direcionada a crianças e adolescentes.',
      `Formato dos anúncios, segmentação dentro da plataforma, canais de divulgação e eventual utilização de informações efetivamente anonimizadas: ${AD}. Agregar números não torna automaticamente os dados anônimos. Informações capazes de identificar ou permitir a reidentificação de uma pessoa continuam exigindo proteção.`,
      'Mensagens promocionais, newsletters e alertas opcionais deverão ter condições de adesão e descadastramento próprias. Comunicação indispensável à segurança ou ao cumprimento de uma contratação não deve ser confundida com publicidade.',
    ]],
    ['Operação, segurança e inteligência artificial', [
      `Dados necessários à conta e às funcionalidades serão tratados para autenticação, manutenção de preferências, atendimento, prevenção de fraudes, cumprimento de obrigações e exercício regular de direitos. A finalidade de marketing do perfil demográfico não elimina essas finalidades operacionais distintas. Finalidades e bases legais por categoria de dados: ${AD}.`,
      `O INDI poderá empregar inteligência artificial na organização e apresentação de informações científicas. A orientação definida para a operação é não enviar dados pessoais de usuários a outras plataformas. Recursos interativos que recebam textos do usuário deverão ser compatíveis com essa orientação; não basta retirar o nome se o conteúdo ainda permitir identificar alguém. Arquitetura de processamento e controles técnicos: ${AD}.`,
    ]],
    ['Compartilhamento, infraestrutura e conservação', [
      'A diretriz definida para o INDI é evitar também prestadores externos que recebam dados pessoais, além de não compartilhar esses dados para publicidade. Essa diretriz é um requisito de implantação, e não uma declaração de auditoria concluída. Hospedagem, banco de dados, autenticação, e-mail, pagamentos, suporte e serviços de inteligência artificial devem ser avaliados, pois o acesso técnico de um fornecedor também pode caracterizar tratamento.',
      `Infraestrutura, prestadores, localização do armazenamento e comprovação de compatibilidade com a diretriz de não envio de dados pessoais a outras plataformas: ${AD}. Se a operação exigir tratamento por terceiros, essa condição deverá ser definida e informada antes da coleta correspondente. A política não autoriza silenciosamente esse compartilhamento.`,
      `Eventuais obrigações de fornecimento de dados a autoridades serão atendidas nos limites legais. Prazos de conservação de cadastro, perfil de marketing, histórico de utilização, atendimento, documentos de cobrança e cópias de segurança: ${AD}. Quando aplicável, os registros de acesso a aplicações observarão o prazo legal de seis meses; isso não autoriza conservar todo o histórico do usuário pelo mesmo motivo.`,
      'O INDI deverá adotar medidas técnicas e administrativas compatíveis com os riscos. Não há garantia de segurança absoluta. Dados sem finalidade vigente deverão receber destinação adequada, ressalvadas as hipóteses legais de conservação. Incidentes sujeitos a comunicação serão tratados conforme as exigências e os prazos aplicáveis.',
    ]],
  ]],
  ['direitos', 'Seus direitos', [
    ['Privacidade e controle dos dados', [
      'O titular poderá solicitar confirmação do tratamento, acesso, correção e informações sobre uso e compartilhamento. Poderá ainda exercer, conforme os requisitos legais, direitos de portabilidade, oposição, revisão de decisões automatizadas e anonimização, bloqueio ou eliminação de dados.',
      'Quando a operação depender de consentimento, será possível revogá-lo, sem prejudicar o acesso às funcionalidades que não dependam daquela coleta. A retirada do consentimento não torna ilícitas as operações regularmente realizadas antes dela. A exclusão da conta e o cancelamento da participação no perfil de marketing devem ser tratados como solicitações distintas.',
      `Canal de privacidade, procedimento de verificação proporcional de identidade e meios de exportação, correção, exclusão e gestão de preferências: ${AD}. Não se presume que todos esses controles já estejam disponíveis na interface. As solicitações serão respondidas nos prazos legais, e eventual restrição deverá ser justificada.`,
      'A exclusão da conta não implica eliminação imediata de informações cuja conservação seja legalmente necessária. As categorias mantidas e os motivos deverão ser informados. O usuário poderá recorrer à ANPD, aos órgãos de defesa do consumidor e ao Poder Judiciário, quando cabível.',
    ]],
    ['Condições de acesso e contratação', [
      'O serviço facilita a descoberta e a compreensão de publicações, dentro das fontes e dos recursos efetivamente oferecidos. Não promete cobertura integral da literatura, identificação imediata de toda atualização ou acesso automático ao texto integral de editoras. Recursos em desenvolvimento ou demonstrativos não integram automaticamente a contratação.',
      `Planos, preços, limites de uso, periodicidade, renovação automática, teste gratuito, descontos e condições de mudança de plano: ${AD}. Essas informações devem ser exibidas antes da contratação. Parcelamento de um plano anual não deve ser apresentado como assinatura mensal sem compromisso anual.`,
      `O usuário deve ter oportunidade de consultar e guardar as condições contratadas e corrigir erros antes da confirmação. Mudanças futuras não podem contrariar a oferta contratada ou retirar direitos adquiridos. Critérios de reajuste e comunicação de alterações comerciais: ${AD}.`,
    ]],
    ['Cancelamento, cobranças e restituição', [
      `Cancelamento da renovação, exclusão da conta e pedido de reembolso têm efeitos distintos, que deverão ser explicados antes da confirmação. Canal de cancelamento, interrupção de cobranças, duração do acesso remanescente e tratamento de planos anuais: ${AD}.`,
      'Nas contratações pela internet, serão respeitados o direito de arrependimento e o prazo legal de sete dias, contado conforme a hipótese aplicável. Seu exercício não será condicionado à ausência de acesso a conteúdos nem à demonstração de insatisfação. O pedido deverá receber confirmação e as providências para restituição e comunicação ao prestador de pagamento serão adotadas conforme a legislação.',
      `Política comercial de restituição fora das hipóteses legais obrigatórias: ${AD}. Não haverá regra genérica de ausência de reembolso em qualquer circunstância. Direitos decorrentes de cobrança indevida, falha no serviço ou descumprimento da oferta permanecem assegurados.`,
    ]],
    ['Uso adequado, autoria e contribuições', [
      `O usuário deverá proteger suas credenciais e respeitar direitos de terceiros. São incompatíveis com o serviço fraudes, acesso indevido, divulgação de conteúdo ilícito, assédio e ações que comprometam a segurança. Regras de compartilhamento de conta, acessos simultâneos e contratação institucional: ${AD}.`,
      `Artigos, imagens, marcas e bases de terceiros permanecem sujeitos aos direitos dos respectivos titulares. Referenciar ou fornecer um link não transfere esses direitos. A assinatura do INDI não substitui licenças de editoras. Permissões de reprodução, exportação e compartilhamento dos conteúdos próprios do INDI: ${AD}.`,
      `O usuário mantém os direitos que possuir sobre suas contribuições. Eventual autorização ao INDI deverá se limitar às operações necessárias à funcionalidade utilizada, sem cessão genérica de autoria. Comentários não devem conter dados identificáveis de pacientes ou publicidade não autorizada. Regras de moderação, denúncia e contestação: ${AD}. Críticas científicas fundamentadas não devem ser removidas apenas por serem desfavoráveis.`,
    ]],
    ['Disponibilidade, responsabilidade e alterações', [
      'Manutenções, interrupções e falhas serão tratadas conforme a oferta contratada e os direitos aplicáveis. Não se exclui genericamente a responsabilidade do INDI por defeitos próprios, nem se transfere automaticamente essa responsabilidade a terceiros. Limitações tecnológicas não afastam obrigações legais.',
      'Alterações relevantes desta política e dos termos deverão ser destacadas, com indicação da versão e da data. O uso continuado não será considerado consentimento genérico para novas finalidades. Quando necessário, será obtida nova manifestação do usuário.',
      `Canal de suporte, reclamações e ficha de atendimento: ${AD}. Aplicam-se as leis brasileiras, preservados os direitos de acesso aos órgãos competentes e as regras de competência favoráveis ao consumidor. Atendimento prévio pelo INDI não é requisito obrigatório para exercer esses direitos.`,
    ]],
  ]],
];
const NATUREZA = 'O Index Discovery (INDI) possui finalidade exclusivamente informativa, científica e educacional. Seus conteúdos podem ser elaborados com auxílio de inteligência artificial e estão sujeitos a limitações, imprecisões e atualizações. As informações disponibilizadas não constituem aconselhamento médico, orientação diagnóstica, prescrição terapêutica ou recomendação de conduta clínica, tampouco substituem a consulta às fontes originais, a avaliação crítica das evidências científicas ou o julgamento profissional. As decisões clínicas permanecem sob responsabilidade dos profissionais de saúde habilitados.';
const pendente = (t: string) => t.split(AD).flatMap((part, i) => (i ? [<strong key={i}>{AD}</strong>, part] : [part]));

export function Privacidade() {
  return (
    <div className="mx-auto grid max-w-[1120px] gap-8 px-4 pt-8 pb-12 xl:grid-cols-[15rem_minmax(0,46rem)] xl:gap-16 xl:px-20">
      {/* Figma 08: índice "Nesta página" à esquerda; no celular vira uma lista curta acima do texto. */}
      <aside>
        <nav aria-label="Nesta página" className="grid gap-1 xl:sticky xl:top-24">
          <p className="m-0 border-b border-line pb-2 text-[15px] font-semibold text-primary">Nesta página</p>
          {[...PRIV_TEXTO.map(([id, t]) => [id, t]), ['natureza', 'Natureza do conteúdo']].map(([id, label]) => <a key={id} href={`#${id}`} className="py-2.5 text-[13px] font-medium text-ink no-underline hover:text-primary hover:underline">{label}</a>)}
        </nav>
      </aside>
      <div className="grid content-start gap-7 leading-[1.6]">
        <p className="m-0 text-xs font-semibold text-muted uppercase">Rascunho para revisão jurídica</p>
        <h1 className="m-0 text-[32px] leading-tight font-semibold">Privacidade e termos</h1>
        {PRIV_TEXTO.map(([id, titulo, blocos]) => (
          <section key={id} id={id} aria-labelledby={`${id}-t`} className="grid scroll-mt-24 gap-6 pt-4">
            <h2 id={`${id}-t`} className="m-0 text-[23px] font-semibold">{titulo}</h2>
            {blocos.map(([sub, paras]) => (
              <div key={sub} className="grid gap-2.5">
                <h3 className="m-0 text-[17px] font-semibold">{sub}</h3>
                {paras.map((p) => <p key={p.slice(0, 40)} className="m-0 text-[15px] hyphens-auto md:text-justify">{pendente(p)}</p>)}
              </div>
            ))}
          </section>
        ))}
        <section id="natureza" aria-labelledby="natureza-t" className="grid scroll-mt-24 gap-3 pt-4">
          <h2 id="natureza-t" className="m-0 text-[23px] font-semibold">Natureza do conteúdo</h2>
          <p className="m-0 text-[15px] hyphens-auto md:text-justify">{NATUREZA}</p>
        </section>
      </div>
    </div>
  );
}

export function CaixaDev() {
  const [sp] = useSearchParams();
  const email = sp.get('email') ?? '';
  const q = useQuery({
    queryKey: ['outbox', email],
    queryFn: () => api<{ notice: string; items: { to_email: string; subject: string; body: string; created_at: string }[] }>(`/dev/outbox${email ? `?email=${encodeURIComponent(email)}` : ''}`),
    refetchInterval: 3000,
  });
  return (
    <div className="mx-auto max-w-3xl px-4 pb-10">
      <PageTitle kicker="Somente desenvolvimento" title="Caixa postal local" />
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} />}
      {q.data && <p className="border-2 border-dashed border-warning p-3 text-sm font-semibold text-warning">{q.data.notice}</p>}
      <ul className="m-0 list-none p-0">
        {q.data?.items.map((m) => (
          <li key={m.created_at + m.to_email} className="border-t border-line py-3">
            <p className="m-0 text-xs text-muted">{fmtDateTime(m.created_at)} · para {m.to_email}</p>
            <p className="m-0 font-semibold" data-testid="outbox-subject">{m.subject}</p>
            <pre className="m-0 mt-1 font-sans text-sm whitespace-pre-wrap">{m.body}</pre>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const NaoEncontrado = () => <ErrorPage kind="404" />;
