// Diagramas do modo aprofundamento (modelo do Figma FINAL 13.3, 13.5 e 13.6). O desenho é fixo; os textos de cada
// bloco vêm da IA (blocks do aprofundamento) e falam DESTE estudo. Sem dado da IA, cai no exemplo didático genérico.
import type { ReactNode } from 'react';
import type { DeepBlocks, StudyDesign } from '@jm/contracts';

const Box = ({ children, strong, sub }: { children: ReactNode; strong?: boolean; sub?: string }) => (
  <div className={`rounded-md px-3 py-2 text-center text-sm font-semibold ${strong ? 'bg-primary text-on-primary' : 'bg-primary-soft text-primary'}`}>
    {children}{sub && <span className="block text-xs font-normal opacity-80">{sub}</span>}
  </div>
);
const Arrow = ({ down }: { down?: boolean }) => <span aria-hidden className={`grid place-items-center text-muted ${down ? '' : 'max-sm:rotate-90'}`}>{down ? '↓' : '→'}</span>;

export function Card({ kicker, title, sub, children, caption }: { kicker: string; title: string; sub?: string; children: ReactNode; caption?: string }) {
  return (
    <figure className="m-0 mt-8 rounded-lg border border-line bg-surface p-5">
      <p className="kicker m-0 text-primary">{kicker}</p>
      <p className="mt-1 mb-0 font-serif text-lg font-semibold">{title}</p>
      {sub && <p className="m-0 text-xs text-muted">{sub}</p>}
      <div className="mt-4">{children}</div>
      {caption && <figcaption className="mt-3 text-xs text-muted">{caption}</figcaption>}
    </figure>
  );
}

const STEPS: Partial<Record<StudyDesign, [string, string][]>> = {
  systematic_review: [['Identificar', 'Localizar estudos e remover duplicatas.'], ['Selecionar', 'Examinar títulos, resumos e textos completos.'], ['Avaliar', 'Extrair dados e avaliar risco de viés.'], ['Sintetizar', 'Comparar e reunir resultados adequados.']],
  rct: [['Recrutar', 'Participantes que cumprem os critérios.'], ['Randomizar', 'Sorteio para intervenção ou controle.'], ['Acompanhar', 'Mesmo seguimento nos dois grupos.'], ['Comparar', 'Desfecho entre os grupos sorteados.']],
  cohort: [['Definir a coorte', 'Grupo acompanhado ao longo do tempo.'], ['Medir a exposição', 'Expostos e não expostos.'], ['Acompanhar', 'Registrar quem tem o desfecho.'], ['Comparar', 'Ocorrência do desfecho entre os grupos.']],
  case_control: [['Casos', 'Pessoas que já têm o desfecho.'], ['Controles', 'Pessoas comparáveis, sem o desfecho.'], ['Olhar para trás', 'Medir exposições passadas.'], ['Comparar', 'Chance de exposição entre os grupos.']],
  cross_sectional: [['População', 'Amostra num único momento.'], ['Medir', 'Exposição e desfecho ao mesmo tempo.'], ['Descrever', 'Prevalências e associações.'], ['Cuidado', 'Sem sequência temporal: não indica causa.']],
};
STEPS.meta_analysis = STEPS.systematic_review;
STEPS.cluster_rct = STEPS.rct;

/** Metodologia ilustrada (Figma 13.3): etapas de como a evidência DESTE estudo foi produzida. */
export function MethodFlow({ flow, design }: { flow: DeepBlocks['methodFlow']; design: StudyDesign }) {
  const steps: [string, string][] | undefined = flow?.steps.map((s) => [s.title, s.description]) ?? STEPS[design];
  if (!steps?.length) return null;
  return (
    <Card kicker="Metodologia ilustrada" title={flow?.title ?? 'Como a evidência chega ao resultado'} sub={flow?.subtitle ?? 'Fluxo didático do desenho; os detalhes desta publicação devem ser conferidos na fonte original.'} caption={flow?.note}>
      <ol className="m-0 grid list-none gap-2 p-0 sm:auto-cols-fr sm:grid-flow-col">
        {steps.map(([t, d], i) => (
          <li key={t} className="relative rounded-md bg-primary-soft p-3">
            <span className="text-xs text-primary tnum">{String(i + 1).padStart(2, '0')}</span>
            <span className="block font-semibold">{t}</span>
            <span className="block text-xs text-muted">{d}</span>
            {i < steps.length - 1 && <span aria-hidden className="absolute top-1/2 -right-2 hidden -translate-y-1/2 text-primary sm:block">→</span>}
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** Metodologia descomplicada: como funciona um estudo de coorte (exemplo didático; o Figma usa o mesmo em todo estudo). */
export function CohortExample({ design }: { design: StudyDesign }) {
  const own = design === 'cohort';
  return (
    <Card kicker="Metodologia descomplicada" title="Como funciona um estudo de coorte?" sub={own ? 'Exemplo didático do desenho deste estudo, sem os dados do artigo.' : 'Exemplo didático de outro delineamento; não representa este artigo.'} caption="Por que utilizar esse desenho? Para investigar a ocorrência de desfechos em grupos com diferentes exposições ao longo do tempo.">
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

/** Leitura crítica (Figma 13.5): confundimento com a exposição, o desfecho e a variável citados neste estudo. */
export function ConfoundingDiagram({ c, design }: { c: DeepBlocks['confounding']; design: StudyDesign }) {
  if (!c && (design === 'rct' || design === 'cluster_rct')) return null; // o sorteio já protege contra confundimento
  return (
    <Card kicker={c ? 'Leitura crítica · aplicada ao estudo' : 'Leitura crítica · exemplo hipotético'} title="Como funciona o confundimento?" sub="Uma terceira variável pode influenciar a associação observada."
      caption={c?.explanation ?? 'Se o fator de confusão estiver associado à exposição e também ao desfecho, ele pode produzir uma associação aparente. Estudos observacionais ajustam para esses fatores, e ainda assim pode sobrar confundimento residual.'}>
      <div className="mx-auto grid max-w-lg gap-2">
        <div className="mx-auto w-56"><Box strong sub="Possível confundidor">{c?.confounder ?? 'Fator de confusão'}</Box></div>
        <div className="grid grid-cols-2 text-center text-primary" aria-hidden><span>↙</span><span>↘</span></div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <Box sub="Exposição">{c?.exposure ?? 'Exposição'}</Box><span className="font-semibold text-primary">?</span><Box sub="Desfecho">{c?.outcome ?? 'Desfecho'}</Box>
        </div>
        <p className="m-0 text-center text-sm font-semibold">Associação que precisa ser investigada</p>
      </div>
    </Card>
  );
}

const Dots = ({ n, tone }: { n: number; tone: string }) => (
  <div className="grid grid-cols-5 justify-items-center gap-2" aria-hidden>{Array.from({ length: n }, (_, i) => <span key={i} className={`size-3 rounded-full ${tone}`} />)}</div>
);

/** Alcance da conclusão (Figma 13.6): população-alvo ⊃ universo amostral ⊃ população de estudo → população externa. */
export function ScopeDiagram({ scope, population }: { scope: DeepBlocks['scope']; population: string | null | undefined }) {
  const s = scope ?? { targetPopulation: 'População em que se quer aplicar o resultado', sampleUniverse: 'De onde vieram os participantes', studyPopulation: population || 'Descrita na publicação original', participants: null, externalPopulation: 'Outros contextos', externalValidity: '' };
  return (
    <div className="mt-4 grid items-center gap-4 md:grid-cols-[minmax(0,1fr)_auto_14rem]">
      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="kicker m-0 text-[0.65rem] text-muted">População-alvo</p>
        <p className="m-0 text-sm">{s.targetPopulation}</p>
        <div className="mt-3 rounded-lg border border-line bg-paper p-4">
          <p className="kicker m-0 text-[0.65rem] text-muted">Universo amostral</p>
          <p className="m-0 text-sm">{s.sampleUniverse}</p>
          <div className="mt-3 rounded-md bg-primary-soft p-4">
            <p className="kicker m-0 text-[0.65rem] text-primary">População de estudo</p>
            <p className="m-0 mb-3 text-sm">{s.studyPopulation}</p>
            <Dots n={15} tone="bg-primary" />
            {s.participants && <p className="m-0 mt-3 text-center text-sm font-semibold tnum">{s.participants}</p>}
          </div>
        </div>
      </div>
      <span aria-hidden className="text-center text-2xl text-muted max-md:rotate-90">→</span>
      <div className="rounded-xl border-2 border-dashed border-muted p-4 text-center">
        <p className="kicker m-0 text-[0.65rem] text-muted">População externa</p>
        <div className="my-4"><Dots n={10} tone="bg-line" /></div>
        <p className="m-0 text-sm text-muted">{s.externalPopulation}</p>
      </div>
    </div>
  );
}

const CausalRow = ({ n, title, children }: { n: string; title: string; children: ReactNode }) => (
  <div className="border-b-2 border-line pb-5">
    <p className="m-0 mb-3 font-semibold">{n}. {title}</p>
    {children}
  </div>
);
const CausalChip = ({ children }: { children: ReactNode }) => <div className="rounded-md bg-primary-soft px-3 py-3 text-center text-sm font-semibold text-primary">{children}</div>;

/** Anatomia da causalidade (Figma 13.6): três modelos conceituais, iguais para todo estudo. */
export function CausalityModels() {
  return (
    <div className="mt-4 grid gap-5">
      <CausalRow n="01" title="Relação causal direta"><div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3"><CausalChip>Exposição</CausalChip><Arrow /><CausalChip>Desfecho</CausalChip></div></CausalRow>
      <CausalRow n="02" title="Relação causal indireta"><div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2"><CausalChip>Exposição</CausalChip><Arrow /><CausalChip>Mediador</CausalChip><Arrow /><CausalChip>Desfecho</CausalChip></div></CausalRow>
      <CausalRow n="03" title="Associação explicada por confundimento">
        <div className="mx-auto w-1/2 min-w-40"><CausalChip>Terceira variável</CausalChip></div>
        <div className="grid grid-cols-2 text-center text-primary" aria-hidden><span>↙</span><span>↘</span></div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3"><CausalChip>Exposição</CausalChip><span className="text-xs text-muted">associação</span><CausalChip>Desfecho</CausalChip></div>
      </CausalRow>
      <p className="m-0 text-xs text-muted">Modelos epidemiológicos conceituais. Não representam os dados deste estudo.</p>
    </div>
  );
}

const SHOTS = [[0, 0], [-0.7, 0.5], [0.5, -0.6], [0.8, 0.6], [-0.6, -0.4], [0.3, 0.9], [-0.2, -0.9], [0.9, -0.1]] as const;
const Target = ({ label, spread, shift }: { label: string; spread: number; shift: number }) => (
  <figure className="m-0 grid justify-items-center gap-2">
    <svg viewBox="-60 -60 120 120" className="size-36" aria-hidden>
      {[55, 42, 29, 16].map((r) => <circle key={r} r={r} className="fill-surface stroke-line" strokeWidth={1.5} />)}
      {SHOTS.map(([x, y], i) => <circle key={i} cx={x * spread + shift} cy={y * spread - shift / 2} r={3.5} className="fill-primary" />)}
    </svg>
    <figcaption className="text-sm font-semibold">{label}</figcaption>
  </figure>
);

/** Precisão e validade (Figma 13.6): os quatro alvos clássicos. */
export function PrecisionTargets() {
  return (
    <div className="mt-4 grid grid-cols-2 gap-6">
      <Target label="Preciso e centrado" spread={5} shift={0} />
      <Target label="Preciso com viés" spread={5} shift={26} />
      <Target label="Impreciso e centrado" spread={34} shift={0} />
      <Target label="Impreciso com viés" spread={30} shift={22} />
    </div>
  );
}

/** Ensaios randomizados (Figma 13.5, leitura crítica): o sorteio distribui os fatores de confusão entre os grupos. */
export function RandomizationDiagram() {
  return (
    <Card kicker="Leitura crítica · ensaio randomizado" title="Por que o sorteio protege contra o confundimento?" sub="Fatores conhecidos e desconhecidos tendem a se distribuir igualmente entre os grupos."
      caption="Ainda assim, perdas de seguimento, falta de cegamento e desvios do protocolo podem introduzir vieses depois do sorteio.">
      <div className="mx-auto grid max-w-lg gap-2">
        <Box strong>Participantes elegíveis</Box>
        <Arrow down />
        <div className="mx-auto w-44"><Box sub="Randomização">Sorteio</Box></div>
        <div className="grid grid-cols-2 text-center text-primary" aria-hidden><span>↙</span><span>↘</span></div>
        <div className="grid grid-cols-2 gap-6"><Box sub="Intervenção">Grupo A</Box><Box sub="Comparador">Grupo B</Box></div>
        <div className="grid grid-cols-2 gap-6" aria-hidden>{[0, 1].map((g) => <Dots key={g} n={10} tone="bg-muted/60" />)}</div>
        <p className="m-0 text-center text-sm font-semibold">Grupos comparáveis no início do estudo</p>
      </div>
    </Card>
  );
}

/** Entendendo os vieses (Figma 13.5): desempenho na população original × população independente. */
export function ExternalValidityDots() {
  const grid = (seed: number, faded: boolean) => (
    <div className="grid grid-cols-6 gap-3 rounded-lg bg-line/50 p-5" aria-hidden>
      {Array.from({ length: 24 }, (_, i) => {
        const hit = (i * 7 + seed) % 5 < 2;
        return <span key={i} className={`size-3.5 rounded-full ${hit ? (faded && i % 3 === 0 ? 'bg-primary/40' : 'bg-primary') : 'bg-muted/50'}`} />;
      })}
    </div>
  );
  return (
    <figure className="m-0 mt-4">
      <div className="grid items-center gap-4 sm:grid-cols-[1fr_auto_1fr]">
        <div className="grid gap-2 text-center">{grid(1, false)}<span className="text-sm font-semibold">População original</span></div>
        <span aria-hidden className="text-center text-xl text-primary max-sm:rotate-90">→</span>
        <div className="grid gap-2 text-center">{grid(4, true)}<span className="text-sm font-semibold">População independente</span><span className="text-xs text-primary">Desempenho a verificar</span></div>
      </div>
      <figcaption className="mt-3 text-xs text-muted">Representação conceitual da validade externa: um resultado obtido numa população pode não se repetir em outra.</figcaption>
    </figure>
  );
}
