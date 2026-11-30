// Páginas de erro (Figma FINAL, seção 04 · telas 37 a 44). Uma estrutura só; o texto muda por tipo.
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Ban, Clock, Lock, LogIn, SearchX, ServerCrash, WifiOff, Wrench } from 'lucide-react';
import { ApiError } from '../lib/api';

export type ErrorKind = '401' | '403' | '404' | '429' | '500' | '503' | '504' | 'offline';

type Action = { label: string; to?: string; retry?: true };
const COPY: Record<ErrorKind, { icon: typeof Ban; kicker: string; code: string; title: string; lead: string; actions: Action[]; steps: string[]; help: string }> = {
  '404': {
    icon: SearchX, kicker: 'Página não encontrada', code: 'Erro 404 · código ERR-404', title: 'Não encontramos esta página',
    lead: 'O endereço pode ter mudado, o estudo pode ter sido removido ou o link estava incompleto.',
    actions: [{ label: 'Ir para a edição de hoje', to: '/jornal' }, { label: 'Ver edições anteriores', to: '/edicoes' }],
    steps: ['Confira se o endereço foi digitado corretamente.', 'Procure o estudo pela área ou pelo tema no menu de seções.', 'Se você chegou por um link do próprio jornal, avise o suporte para corrigirmos.'],
    help: 'Achou um link quebrado dentro do jornal?',
  },
  '401': {
    icon: LogIn, kicker: 'Sua sessão terminou', code: 'Erro 401 · sessão expirada', title: 'Entre de novo para continuar',
    lead: 'Por segurança, encerramos sessões sem uso depois de um tempo. Seus salvos e interesses continuam na conta.',
    actions: [{ label: 'Entrar de novo', to: '/entrar' }, { label: 'Continuar sem conta', to: '/jornal' }],
    steps: ['Entre com o mesmo e-mail que você usa no jornal.', 'Se esqueceu a senha, use a opção de entrar com código ou recupere a senha.', 'Se a sessão cai toda hora, fale com o suporte.'],
    help: 'Não consegue entrar?',
  },
  '403': {
    icon: Lock, kicker: 'Acesso restrito', code: 'Erro 403 · código ERR-403', title: 'Você não tem acesso a esta página',
    lead: 'Esta área é reservada a outro perfil de conta, como assinantes ou a equipe editorial.',
    actions: [{ label: 'Ir para a edição de hoje', to: '/jornal' }, { label: 'Ver planos de assinatura', to: '/assinatura' }],
    steps: ['Confira se você entrou com a conta certa.', 'Se é assinante e o acesso sumiu, verifique a sua assinatura.', 'Se acredita que deveria ter acesso, fale com o suporte.'],
    help: 'Acha que isso é um engano?',
  },
  '429': {
    icon: Ban, kicker: 'Muitas tentativas seguidas', code: 'Erro 429 · muitas tentativas', title: 'Calma, é só aguardar um pouco',
    lead: 'Recebemos muitas tentativas em pouco tempo, como pedidos de código de acesso. Para proteger sua conta, pausamos por alguns minutos.',
    actions: [{ label: 'Voltar para a capa', to: '/jornal' }],
    steps: ['Espere alguns minutos antes de tentar de novo.', 'Use o código mais recente que chegou no seu e-mail.', 'Se continuar bloqueado, fale com o suporte.'],
    help: 'Continua bloqueado?',
  },
  '500': {
    icon: ServerCrash, kicker: 'Algo deu errado do nosso lado', code: 'Erro 500 · código ERR-500', title: 'Tivemos um problema inesperado',
    lead: 'A falha foi no nosso sistema, não em algo que você fez.',
    actions: [{ label: 'Tentar de novo', retry: true }, { label: 'Ir para a edição de hoje', to: '/jornal' }],
    steps: ['Recarregue a página em alguns instantes.', 'Se estava preenchendo algo, copie o texto antes de recarregar.', 'Se o erro se repetir, envie o código acima ao suporte.'],
    help: 'Se o problema continuar, envie o código acima para o suporte.',
  },
  '503': {
    icon: Wrench, kicker: 'Em manutenção', code: 'Erro 503 · manutenção', title: 'O jornal está em manutenção',
    lead: 'Estamos atualizando a plataforma. Voltamos em instantes.',
    actions: [{ label: 'Tentar de novo', retry: true }],
    steps: ['Aguarde alguns minutos e recarregue a página.', 'A edição diária continua sendo publicada às 06:00 (horário de Brasília).', 'Se a manutenção passar de uma hora, fale com o suporte.'],
    help: 'Precisa de algo com urgência?',
  },
  '504': {
    icon: Clock, kicker: 'O servidor demorou demais', code: 'Erro 504 · código ERR-504', title: 'A página demorou para responder',
    lead: 'Nossos servidores não responderam a tempo. Isso costuma passar sozinho.',
    actions: [{ label: 'Tentar de novo', retry: true }, { label: 'Ir para a edição de hoje', to: '/jornal' }],
    steps: ['Aguarde alguns segundos e toque em Tentar de novo.', 'Se estiver lendo um artigo longo, volte à capa e abra o artigo de novo.', 'Se o erro se repetir por mais de alguns minutos, fale com o suporte.'],
    help: 'Se o problema continuar, envie o código acima para o suporte.',
  },
  offline: {
    icon: WifiOff, kicker: 'Você está sem internet', code: 'Sem conexão', title: 'Você está sem conexão',
    lead: 'Não conseguimos falar com o jornal. Verifique sua internet e tente de novo.',
    actions: [{ label: 'Tentar de novo', retry: true }, { label: 'Ver estudos salvos', to: '/salvos' }],
    steps: ['Confira se o Wi‑Fi ou os dados móveis estão ligados.', 'Desative o modo avião, se estiver ativo.', 'Se estiver em uma rede de hospital ou empresa, ela pode bloquear o acesso.'],
    help: 'A conexão voltou e o erro continua?',
  },
};

export function kindOf(error: unknown): ErrorKind {
  const s = error instanceof ApiError ? error.status : 500;
  if (s === 0) return 'offline';
  const k = String(s);
  return k in COPY ? (k as ErrorKind) : '500';
}

export function ErrorPage({ kind, retry, detail, requestId }: { kind: ErrorKind; retry?: () => void; detail?: ReactNode; requestId?: string }) {
  const c = COPY[kind];
  const Icon = c.icon;
  const doRetry = retry ?? (() => window.location.reload());
  return (
    <section role="alert" aria-labelledby="erro-titulo" className="mx-auto grid max-w-6xl gap-x-12 gap-y-8 px-4 py-12 md:grid-cols-[minmax(0,1fr)_20rem] md:py-16">
      <div className="min-w-0">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"><Icon size={20} aria-hidden /></span>
          <div>
            <p className="kicker m-0 text-primary">{c.kicker}</p>
            <p className="m-0 font-serif text-sm text-muted">{c.code}{requestId ? ` · ref. ${requestId.slice(0, 8)}` : ''}</p>
          </div>
        </div>
        <h1 id="erro-titulo" className="mt-6 mb-0 text-3xl font-semibold tracking-tight md:text-4xl">{c.title}</h1>
        <p className="mt-3 mb-0 max-w-[52ch] font-serif text-lg leading-relaxed">{detail ?? c.lead}</p>
        <h2 className="kicker mt-10 mb-3 text-muted">O que você pode fazer</h2>
        <ol className="m-0 grid list-none gap-3 p-0">
          {c.steps.map((s, i) => <li key={s} className="flex gap-4"><span className="w-4 shrink-0 font-serif text-muted">{i + 1}</span><span>{s}</span></li>)}
        </ol>
        <p className="mt-8 mb-0 rounded border border-line bg-surface px-4 py-3 text-sm text-muted">{c.help} <Link to={`/ajuda/solicitacao?tipo=problema&assunto=tecnico${kind === 'offline' ? '' : `&codigo=ERR-${kind}`}`} className="link">Falar com o suporte</Link>.</p>
      </div>
      <div className="h-fit rounded-lg border border-line bg-surface p-4 md:order-none">
        <div className="grid gap-2">
          {c.actions.map((a, i) => a.retry
            ? <button key={a.label} type="button" onClick={doRetry} className={`btn ${i === 0 ? 'btn-primary' : 'btn-ghost'}`}>{a.label}</button>
            : <Link key={a.label} to={a.to!} className={`btn no-underline ${i === 0 ? 'btn-primary' : 'btn-ghost'}`}>{a.label}</Link>)}
        </div>
      </div>
    </section>
  );
}
