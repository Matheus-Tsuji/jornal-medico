// Cadastro estendido (Figma FINAL, seção 05). SÓ FRONTEND por enquanto (pedido do Matheus, 2026-11-30):
// a API ainda não tem estes campos, então ficam num rascunho NESTE navegador até o backend existir.
// ponytail: localStorage como ponte; trocar por PATCH /me quando o backend do cadastro estendido sair.

export type Field = { key: string; label: string; kind: 'select' | 'multi' | 'text' | 'country' | 'countries'; options?: string[]; placeholder?: string; hint?: string };
export type Section = { key: string; title: string; fields: Field[] };

export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
export const COUNTRIES = ['Brasil', 'Angola', 'Argentina', 'Bolívia', 'Cabo Verde', 'Chile', 'Colômbia', 'Equador', 'Espanha', 'Estados Unidos', 'França', 'Guiné-Bissau', 'Itália', 'México', 'Moçambique', 'Paraguai', 'Peru', 'Portugal', 'Reino Unido', 'São Tomé e Príncipe', 'Timor-Leste', 'Uruguai', 'Venezuela', 'Outro país'];

const years = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String(to - i));
const now = new Date().getFullYear();

export const SECTIONS: Section[] = [
  {
    key: 'formacao', title: 'Formação e carreira', fields: [
      { key: 'area', label: 'Área de formação', kind: 'select', options: ['Medicina', 'Odontologia', 'Medicina e Odontologia', 'Outra área da saúde'], placeholder: 'Selecione sua área' },
      { key: 'etapaMedicina', label: 'Etapa profissional — Medicina', kind: 'select', options: ['Estudante', 'Interno(a)', 'Médico(a) generalista', 'Residente', 'Especialista', 'Pós-graduando(a)', 'Docente ou pesquisador(a)'], placeholder: 'Selecione uma etapa' },
      { key: 'etapaOdontologia', label: 'Etapa profissional — Odontologia', kind: 'select', options: ['Estudante', 'Cirurgião(ã)-dentista clínico(a) geral', 'Residente', 'Especialista', 'Pós-graduando(a)', 'Docente ou pesquisador(a)'], placeholder: 'Selecione uma etapa' },
    ],
  },
  {
    key: 'graduacao', title: 'Graduação', fields: [
      { key: 'pais', label: 'País de graduação', kind: 'country', placeholder: 'Buscar ou selecionar país' },
      { key: 'instituicao', label: 'Instituição de ensino', kind: 'text', placeholder: 'Pesquisar instituição', hint: 'Não encontrou na lista? Digite o nome completo.' },
      { key: 'tipo', label: 'Tipo de instituição', kind: 'select', options: ['Pública federal', 'Pública estadual', 'Pública municipal', 'Privada', 'Comunitária ou filantrópica', 'Estrangeira'], placeholder: 'Selecione o tipo de instituição' },
      { key: 'periodo', label: 'Período — estudantes e internos', kind: 'select', options: Array.from({ length: 12 }, (_, i) => `${i + 1}º período`), placeholder: 'Selecione o período' },
      { key: 'previsao', label: 'Previsão de conclusão', kind: 'select', options: years(now, now + 7).reverse(), placeholder: 'Selecione a previsão' },
      { key: 'ano', label: 'Ano de graduação', kind: 'select', options: years(1960, now), placeholder: 'Selecione o ano de graduação' },
    ],
  },
  {
    key: 'especialidades', title: 'Especialidades e cursos', fields: [
      { key: 'concluidas', label: 'Especialidades concluídas', kind: 'text', placeholder: 'Ex.: Cardiologia; Clínica médica', hint: 'Separe com ponto e vírgula. Não encontrou a sua? Escreva como no certificado.' },
      { key: 'andamento', label: 'Formações em andamento', kind: 'text', placeholder: 'Ex.: Residência em Pediatria (R2)' },
      { key: 'dados', label: 'Dados da formação', kind: 'text', placeholder: 'Instituição, início e previsão de término (opcional)' },
    ],
  },
  {
    key: 'academicas', title: 'Atividades acadêmicas', fields: [
      { key: 'atividades', label: 'Selecione suas atividades', kind: 'multi', options: ['Liga acadêmica', 'Monitoria', 'Iniciação científica', 'Extensão', 'Mestrado', 'Doutorado', 'Pós-doutorado'] },
      { key: 'pesquisa', label: 'Pesquisa e docência', kind: 'multi', options: ['Publico artigos científicos', 'Oriento alunos', 'Dou aulas na graduação', 'Dou aulas na pós-graduação', 'Participo de comitê de ética'] },
      { key: 'outras', label: 'Outras respostas', kind: 'select', options: ['Nenhuma das anteriores', 'Prefiro não informar'], placeholder: 'Selecione uma resposta' },
      { key: 'instituicao', label: 'Instituição', kind: 'text', placeholder: 'Pesquisar instituição (opcional)' },
    ],
  },
  {
    key: 'atuacao', title: 'Atuação profissional', fields: [
      { key: 'areasMedicina', label: 'Áreas de atuação — Medicina', kind: 'multi', options: ['Atenção primária', 'Cardiologia', 'Cirurgia', 'Clínica médica', 'Endocrinologia', 'Ginecologia e obstetrícia', 'Medicina intensiva', 'Pediatria', 'Psiquiatria', 'Urgência e emergência', 'Outra'] },
      { key: 'areasOdontologia', label: 'Áreas de atuação — Odontologia', kind: 'multi', options: ['Clínica geral', 'Endodontia', 'Implantodontia', 'Odontopediatria', 'Ortodontia', 'Periodontia', 'Prótese dentária', 'Cirurgia bucomaxilofacial', 'Saúde coletiva', 'Outra'] },
      { key: 'modalidades', label: 'Modalidades', kind: 'multi', options: ['Presencial', 'Telessaúde', 'Plantão', 'Ambulatório', 'Consultório'] },
      { key: 'ambientes', label: 'Ambientes', kind: 'multi', options: ['Hospital', 'Unidade básica de saúde', 'Clínica ou consultório', 'Pronto atendimento', 'Universidade', 'Indústria ou gestão'] },
      { key: 'setor', label: 'Setor', kind: 'select', options: ['Público', 'Privado', 'Público e privado', 'Filantrópico', 'Terceiro setor'], placeholder: 'Selecione o setor' },
      { key: 'vinculos', label: 'Vínculos', kind: 'multi', options: ['CLT', 'Servidor(a) público(a)', 'Autônomo(a)', 'Pessoa jurídica', 'Cooperativa', 'Bolsista'] },
      { key: 'paises', label: 'País de exercício profissional', kind: 'countries', placeholder: 'Buscar e selecionar países' },
    ],
  },
];

export const PUBLICATION_TYPES = ['Ensaios clínicos', 'Revisões sistemáticas e metanálises', 'Estudos observacionais', 'Diretrizes', 'Relatos de caso', 'Legislação e regulação'];
export const LANGUAGES = ['Português', 'Inglês', 'Espanhol'];
export const RESEARCH_TOPICS = ['Epidemiologia', 'Bioestatística', 'Ética em pesquisa', 'Saúde digital e IA', 'Educação médica'];

export type Draft = { pessoais?: Record<string, string>; secoes?: Record<string, Record<string, string | string[]>>; interesses?: { pesquisa: string[]; tipos: string[]; idiomas: string[] } };
const KEY = 'jm-cadastro-rascunho';
export function readDraft(): Draft {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Draft; } catch { return {}; }
}
/** Mescla no rascunho; devolve false se o navegador bloquear o armazenamento. */
export function writeDraft(patch: Partial<Draft>): boolean {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readDraft(), ...patch })); return true; } catch { return false; }
}

/** "DD/MM/AAAA" válida, no passado e com idade plausível (16 a 110 anos). */
export function validBirth(s: string): boolean {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (!m) return false;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCDate() !== d || dt.getUTCMonth() !== mo - 1) return false;
  const age = (Date.now() - dt.getTime()) / (365.25 * 86_400_000);
  return age >= 16 && age <= 110;
}
