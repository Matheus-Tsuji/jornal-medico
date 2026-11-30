// Diagramas didáticos do modo aprofundamento (Figma FINAL 13.3, 13.5 e 13.6). Genéricos por desenho de estudo:
// não trazem números; o único dado do artigo usado é a descrição da população (na conclusão).
import type { ReactNode } from 'react';
import type { StudyDesign } from '@jm/contracts';

const Box = ({ children, strong }: { children: ReactNode; strong?: boolean }) => (
  <div className={`rounded-md px-3 py-2 text-center text-sm font-semibold ${strong ? 'bg-primary text-on-primary' : 'bg-primary-soft text-primary'}`}>{children}</div>
);
const Arrow = ({ down }: { down?: boolean }) => <span aria-hidden className={`grid place-items-center text-muted ${down ? '' : 'max-sm:rotate-90'}`}>{down ? '↓' : '→'}</span>;

function Card({ kicker, title, sub, children, caption }: { kicker: string; title: string; sub: string; children: ReactNode; caption?: string }) {
  return (
    <figure className="m-0 mt-8 rounded-lg border border-line bg-surface p-5">
      <p className="kicker m-0 text-primary">{kicker}</p>
      <p className="mt-1 mb-0 font-serif text-lg font-semibold">{title}</p>
      <p className="m-0 text-xs text-muted">{sub}</p>
      <div className="mt-4">{children}</div>
      {caption && <figcaption className="mt-3 text-xs text-muted">{caption}</figcaption>}
    </figure>
  );
}

const STEPS: Partial<Record<StudyDesign, [string, string][]>> = {
  systematic_review: [['Identificar', 'Localizar estudos e remover duplicatas.'], ['Selecionar', 'Examinar títulos, resumos e textos completos.'], ['Avaliar', 'Extrair dados e avaliar risco de viés.'], ['Sintetizar', 'Comparar e reunir resultados adequados.']],
  rct: [['Recrutar', 'Participantes que cumprem os critérios.'], ['Randomizar', 'Sorteio para intervenção ou controle.'], ['Acompanhar', 'Mesmo seguimento nos dois grupos.'], ['Comparar', 'Desfecho entre os grupos sorteados.']],
  case_control: [['Casos', 'Pessoas que já têm o desfecho.'], ['Controles', 'Pessoas comparáveis, sem o desfecho.'], ['Olhar para trás', 'Medir exposições passadas.'], ['Comparar', 'Chance de exposição entre os grupos.']],
  cross_sectional: [['População', 'Amostra num único momento.'], ['Medir', 'Exposição e desfecho ao mesmo tempo.'], ['Descrever', 'Prevalências e associações.'], ['Cuidado', 'Sem sequência temporal: não indica causa.']],
};
STEPS.meta_analysis = STEPS.systematic_review;
STEPS.cluster_rct = STEPS.rct;

/** Metodologia ilustrada: fluxo do desenho do estudo. null para desenhos sem diagrama. */
export function DesignDiagram({ design }: { design: StudyDesign }) {
  if (design === 'cohort') {
    return (
      <Card kicker="Metodologia descomplicada" title="Como funciona um estudo de coorte?" sub="Exemplo didático do desenho, não os dados deste artigo." caption="Por que utilizar esse desenho? Para investigar a ocorrência de desfechos em grupos com diferentes exposições ao longo do tempo.">
        <div className="mx-auto grid max-w-md gap-2">
          <Box strong>População inicial</Box>
          <Arrow down />
          <div className="grid grid-cols-2 gap-6"><Box>Expostos</Box><Box>Não expostos</Box></div>
          <p className="kicker m-0 text-center text-[0.65rem] text-muted">Acompanhamento</p>
          <div className="grid grid-cols-4 gap-2 text-xs">{['Evento', 'Sem evento', 'Evento', 'Sem evento'].map((t, i) => <div key={i} className="rounded border border-line px-1 py-1.5 text-center">{t}</div>)}</div>
          <p className="m-0 text-center text-sm font-semibold">Comparação da ocorrência do desfecho</p>
        </div>
      </Card>
    );
  }
  const steps = STEPS[design];
  if (!steps) return null;
  return (
    <Card kicker="Metodologia ilustrada" title="Como a evidência chega ao resultado" sub="Fluxo didático do desenho; os detalhes desta publicação devem ser conferidos na fonte original.">
      <ol className="m-0 grid list-none gap-2 p-0 sm:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
        {steps.flatMap(([t, d], i) => [
          <li key={t} className="rounded-md bg-primary-soft p-3"><span className="text-xs text-primary tnum">{String(i + 1).padStart(2, '0')}</span><span className="block font-semibold">{t}</span><span className="block text-xs text-muted">{d}</span></li>,
          ...(i < steps.length - 1 ? [<li key={`${t}-seta`} aria-hidden className="grid place-items-center text-muted max-sm:rotate-90">→</li>] : []),
        ])}
      </ol>
    </Card>
  );
}

/** Leitura crítica: o que é um fator de confusão (exemplo hipotético, sem dados). */
export function ConfoundingDiagram({ design }: { design: StudyDesign }) {
  if (design === 'rct' || design === 'cluster_rct') return null; // o sorteio já protege contra confundimento conhecido e desconhecido
  return (
    <Card kicker="Leitura crítica · exemplo hipotético" title="Como funciona o confundimento?" sub="Uma terceira variável pode influenciar a associação observada." caption="Se o fator de confusão estiver associado à exposição e também ao desfecho, ele pode produzir uma associação aparente. Por isso estudos observacionais ajustam para esses fatores, e ainda assim pode sobrar confundimento residual.">
      <div className="mx-auto grid max-w-md gap-2">
        <div className="mx-auto w-48"><Box strong>Fator de confusão</Box></div>
        <div className="grid grid-cols-2 text-center text-muted" aria-hidden><span>↙</span><span>↘</span></div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2"><Box>Exposição</Box><span className="text-muted">? →</span><Box>Desfecho</Box></div>
        <p className="m-0 text-center text-sm font-semibold">Associação que precisa ser investigada</p>
      </div>
    </Card>
  );
}

/** Até onde vale a conclusão: população do estudo dentro da população em que se quer aplicar. */
export function ApplicabilityDiagram({ population }: { population: string | null | undefined }) {
  return (
    <Card kicker="Validade e aplicabilidade" title="Até onde a conclusão vale?" sub="O resultado descreve a população estudada; aplicá-lo a outras pessoas exige cautela.">
      <div className="grid items-center gap-4 sm:grid-cols-[1fr_auto_10rem]">
        <div className="rounded-lg border border-line p-3">
          <p className="kicker m-0 text-center text-[0.65rem] text-muted">População-alvo</p>
          <div className="mt-2 rounded-md bg-primary p-3 text-center text-sm text-on-primary"><span className="kicker block text-[0.65rem] opacity-80">População do estudo</span>{population || 'Descrita na publicação original'}</div>
        </div>
        <span aria-hidden className="text-center text-muted max-sm:rotate-90">→</span>
        <div className="rounded-md border border-dashed border-line p-3 text-center text-sm text-muted">Outras populações<span className="block text-xs">validade a verificar</span></div>
      </div>
    </Card>
  );
}
