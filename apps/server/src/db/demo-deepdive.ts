// Modo aprofundamento do DEMO-001 (estudo FICTÍCIO). Serve para mostrar as telas sem IA configurada.
// Todos os números vêm do próprio DEMO-001 em seed-data.ts; nada aqui existe na literatura.
import type { DeepDive } from '@jm/contracts';

const s = (heading: string, paragraphs: string[], extra: Partial<DeepDive['sections']['resumo']> = {}): DeepDive['sections']['resumo'] => ({
  heading, paragraphs, highlight: null, concepts: [], guidingQuestion: null, faq: [], ...extra,
});

export const DEMO_DEEP_DIVE: DeepDive = {
  sections: {
    resumo: s('Compreendendo o efeito da meta intensiva (cenário fictício)', [
      'Neste estudo fictício de demonstração, pessoas com 70 anos ou mais e hipertensão tratada foram sorteadas para buscar uma pressão sistólica abaixo de 120 mmHg (meta intensiva) ou abaixo de 140 mmHg (meta padrão).',
      'Depois de 3 anos, o desfecho composto cardiovascular foi menos frequente no grupo da meta intensiva. O mesmo grupo teve mais episódios de hipotensão sintomática.',
      'Nenhum número desta leitura existe na literatura: o objetivo é mostrar como o modo aprofundamento organiza a interpretação de um estudo.',
    ], { highlight: { value: '0,78', label: 'HR do desfecho composto cardiovascular', detail: 'IC 95%: 0,64 a 0,95 · p = 0,01', caution: 'Um HR de 0,78 não é uma porcentagem de eventos evitados. Ele compara o ritmo de eventos entre os grupos ao longo do seguimento.' } }),
    introducao: s('Qual é a pergunta do estudo?', [
      'Baixar mais a pressão de idosos pode reduzir infartos e AVCs, mas também pode causar tontura, quedas e hipotensão. O estudo fictício tenta medir os dois lados dessa balança.',
      'Ao avançar, observe como os participantes foram sorteados, o que o HR mede e por que o aumento de hipotensão importa tanto quanto o benefício.',
    ], {
      concepts: [
        { term: 'Meta pressórica', definition: 'Valor de pressão sistólica que a equipe tenta alcançar com o tratamento.' },
        { term: 'Desfecho composto', definition: 'Soma de vários eventos (como infarto e AVC) contados como um só desfecho.' },
        { term: 'Evento adverso', definition: 'Efeito indesejado observado durante o tratamento, como a hipotensão sintomática.' },
      ],
      guidingQuestion: 'O benefício cardiovascular compensa o aumento de hipotensão em pessoas com 70 anos ou mais?',
    }),
    metodologia: s('Como o estudo foi conduzido', [
      'É um ensaio clínico randomizado, aberto e multicêntrico (tudo simulado). Randomizar distribui por sorteio as características dos participantes entre os grupos, o que reduz o confundimento.',
      'Por ser aberto, participantes e equipe sabiam a qual grupo cada pessoa pertencia, o que pode influenciar o registro de alguns eventos.',
    ], {
      faq: [
        { question: 'Por que sortear os participantes?', answer: 'O sorteio tende a equilibrar entre os grupos fatores conhecidos e desconhecidos, de modo que a diferença observada se deva principalmente à meta escolhida.' },
        { question: 'O que muda por o estudo ser aberto?', answer: 'Sem cegamento, o conhecimento do grupo pode afetar condutas e a notificação de eventos subjetivos (viés de desempenho e de aferição).' },
        { question: 'O que é análise por intenção de tratar?', answer: 'Cada participante é analisado no grupo para o qual foi sorteado, mesmo que não tenha seguido o tratamento. Isso preserva o benefício do sorteio.' },
      ],
    }),
    resultados: s('Entenda o resultado, parte por parte', [
      'Desfecho composto cardiovascular: HR 0,78 (IC 95% 0,64 a 0,95; p = 0,01) a favor da meta intensiva.',
      'Hipotensão sintomática: RR 1,45 (IC 95% 1,10 a 1,91; p = 0,008), ou seja, mais frequente no grupo intensivo.',
      'Mortalidade por todas as causas: HR 0,91 (IC 95% 0,72 a 1,15; p = 0,43). O intervalo inclui 1, então não houve diferença estatística, o que não prova ausência de efeito.',
    ]),
    discussao: s('O que pode influenciar a interpretação?', [
      'A ausência de cegamento pode ter influenciado o registro de eventos. Esse é um sinal de risco de viés, não uma prova de erro.',
      'A população tinha 70 anos ou mais e hipertensão tratada. O resultado não se transfere automaticamente para pessoas mais jovens ou com outras doenças.',
    ], {
      concepts: [
        { term: 'Viés de desempenho', definition: 'Diferenças de cuidado entre os grupos, além da intervenção estudada.' },
        { term: 'Validade externa', definition: 'Até que ponto o resultado vale para pessoas diferentes das estudadas.' },
        { term: 'Intervalo de confiança', definition: 'Faixa de valores compatíveis com os dados. Quando inclui 1 numa razão, a diferença não é estatisticamente significativa.' },
      ],
    }),
    conclusao: s('Conclusão e até onde ela vale', [
      'No cenário fictício, a meta intensiva se associou a menos eventos cardiovasculares e a mais hipotensão sintomática. A decisão real dependeria de pesar esses dois efeitos para cada paciente.',
      'Por ser conteúdo de demonstração, nada aqui deve orientar conduta clínica.',
    ]),
  },
  blocks: {
    resumoClosing: 'O mesmo grupo teve mais hipotensão sintomática, e o estudo foi aberto (sem cegamento). Por isso o benefício cardiovascular precisa ser lido junto com os eventos adversos e com o risco de viés de desempenho.',
    readingGoal: 'Ao avançar, observe como os participantes foram sorteados, o que o HR mede e por que o aumento de hipotensão importa tanto quanto o benefício.',
    methodFlow: {
      title: 'Como a evidência chega ao resultado',
      subtitle: 'Fluxo didático de um ensaio clínico randomizado; os detalhes deste estudo fictício estão na extração.',
      steps: [
        { title: 'Recrutar', description: 'Pessoas com 70 anos ou mais e hipertensão tratada.' },
        { title: 'Randomizar', description: 'Sorteio para meta intensiva ou meta padrão.' },
        { title: 'Acompanhar', description: 'Seguimento de 3 anos nos dois grupos.' },
        { title: 'Comparar', description: 'Eventos cardiovasculares e efeitos adversos entre os grupos.' },
      ],
      note: 'Em um estudo real, confira na publicação: critérios de inclusão, ocultação da alocação e perdas de seguimento.',
    },
    methodSummary: 'O sorteio equilibra os grupos; por ser aberto, quem participava sabia o grupo, o que pode influenciar o registro de eventos.',
    methodFoundations: [
      { topic: 'Delineamento', explanation: 'Ensaio clínico randomizado, aberto e multicêntrico (fictício).' },
      { topic: 'Seleção amostral', explanation: 'Participantes com 70 anos ou mais e hipertensão tratada; critérios detalhados não informados.' },
      { topic: 'Coleta de dados', explanation: 'Eventos registrados ao longo de 3 anos de seguimento.' },
      { topic: 'Método de análise', explanation: 'Análise por intenção de tratar, com HR para o desfecho composto.' },
    ],
    resultNote: 'O HR resume o ritmo de eventos ao longo do seguimento e não equivale à porcentagem de eventos evitados.',
    confounding: null,
    biases: [
      { title: 'Viés de desempenho', text: 'Sem cegamento, o cuidado e o registro de eventos podem ter sido diferentes entre os grupos, o que pode deixar o resultado mais favorável do que seria.' },
    ],
    discussionNotes: [
      { title: 'Validade e aplicabilidade', text: 'O resultado vale para pessoas com 70 anos ou mais e hipertensão tratada; não se transfere automaticamente para outros grupos.' },
      { title: 'Informações relatadas pelos autores', text: 'A extração aponta como limitações o estudo aberto e a mortalidade sem diferença estatística.' },
      { title: 'Fundamentação metodológica', text: 'Randomizar reduz o confundimento; o cegamento reduz vieses de desempenho e de aferição.' },
    ],
    authorsConclusion: null,
    conclusionAnatomy: {
      sentence: 'No cenário fictício, a meta intensiva se associou a menos eventos cardiovasculares e a mais hipotensão sintomática.',
      traits: [
        { title: 'Benefício e dano', text: 'A conclusão traz os dois lados da balança, não só o benefício.' },
        { title: 'Delimitação populacional', text: 'A afirmação se refere a pessoas com 70 anos ou mais e hipertensão tratada.' },
      ],
    },
    scope: {
      targetPopulation: 'Idosos com hipertensão',
      sampleUniverse: 'Centros participantes do estudo fictício',
      studyPopulation: 'Pessoas com 70 anos ou mais e hipertensão tratada',
      participants: '2400 participantes',
      externalPopulation: 'Pessoas mais jovens ou com outras doenças',
      externalValidity: 'O resultado precisaria ser confirmado em pessoas diferentes das estudadas antes de ser generalizado.',
    },
    causality: 'Por ser randomizado, o desenho permite inferir efeito da meta sobre os eventos, mas o estudo aberto e o conteúdo fictício limitam essa leitura.',
    interpretationKeys: [
      { title: 'Associação e causalidade', text: 'O sorteio fortalece a leitura causal, mas vieses de desempenho ainda podem influenciar o resultado.' },
      { title: 'Magnitude e relevância clínica', text: 'Um HR de 0,78 precisa ser pesado contra o RR de 1,45 para hipotensão sintomática.' },
    ],
    precisionNote: 'O IC 95% do desfecho composto (0,64 a 0,95) não inclui 1; a falta de cegamento é uma questão de validade, não de precisão.',
  },
  measure: {
    name: 'Hazard ratio (HR)',
    whatIs: 'Compara a velocidade com que os eventos acontecem em dois grupos ao longo do seguimento.',
    howObtained: 'HR = taxa de eventos no grupo intensivo ÷ taxa de eventos no grupo padrão (estimado por um modelo de sobrevida).',
    interpretation: [
      { condition: 'HR menor que 1', meaning: 'Eventos mais lentos (menos frequentes) no grupo analisado.' },
      { condition: 'HR igual a 1', meaning: 'Mesmo ritmo de eventos nos dois grupos.' },
      { condition: 'HR maior que 1', meaning: 'Eventos mais rápidos (mais frequentes) no grupo analisado.' },
    ],
    cannotConclude: 'O HR sozinho não informa a diferença absoluta de risco nem quantas pessoas precisam ser tratadas para evitar um evento.',
    complementary: 'Risco absoluto em cada grupo, intervalo de confiança, eventos adversos e características da população.',
  },
  quiz: [
    { question: 'O que um HR de 0,78 para o desfecho composto permite interpretar?', options: ['Que os eventos ocorreram em ritmo menor no grupo intensivo durante o seguimento.', 'Que quase todos os eventos cardiovasculares foram evitados.', 'Que a meta intensiva é segura para qualquer idoso.', 'Que a mortalidade caiu de forma estatisticamente significativa.'], correctIndex: 0, explanation: 'O HR compara ritmos de eventos entre grupos. Ele não é uma porcentagem de eventos evitados e não diz nada sobre segurança, que aparece no aumento de hipotensão.' },
    { question: 'O IC 95% da mortalidade vai de 0,72 a 1,15. O que isso indica?', options: ['Que a meta intensiva aumentou a mortalidade.', 'Que não houve diferença estatística, sem provar ausência de efeito.', 'Que o estudo provou que a mortalidade não muda.', 'Que o resultado é inválido.'], correctIndex: 1, explanation: 'O intervalo inclui 1, então os dados são compatíveis tanto com benefício quanto com dano pequenos. Isso não prova ausência de efeito.' },
    { question: 'Qual é a principal limitação de método apontada?', options: ['Ausência de randomização.', 'Número pequeno de participantes.', 'Estudo aberto, sem cegamento.', 'Seguimento de poucos dias.'], correctIndex: 2, explanation: 'O ensaio é aberto. O conhecimento do grupo pode influenciar condutas e o registro de eventos.' },
  ],
  flashcards: [
    { topic: 'Interpretação', front: 'Um HR de 0,78 é a porcentagem de eventos evitados?', back: 'Não. O HR compara o ritmo de eventos entre os grupos; não é uma porcentagem de eventos evitados.' },
    { topic: 'Segurança', front: 'O que o RR de 1,45 para hipotensão sintomática mostra?', back: 'Que a hipotensão foi mais frequente no grupo da meta intensiva, e isso precisa ser pesado contra o benefício.' },
    { topic: 'Intervalo de confiança', front: 'Por que a mortalidade não teve diferença estatística?', back: 'Porque o IC 95% (0,72 a 1,15) inclui 1.' },
    { topic: 'Método', front: 'Qual a vantagem do sorteio dos participantes?', back: 'Equilibrar entre os grupos fatores que poderiam confundir o resultado.' },
  ],
};
