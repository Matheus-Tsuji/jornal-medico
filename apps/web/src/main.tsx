import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import './styles/app.css';
import { installDialogMotion } from './lib/dialogMotion';

installDialogMotion();
import Layout from './components/Layout';
import Entrar from './routes/Entrar';
import BoasVindas from './routes/BoasVindas';
import Jornal from './routes/Jornal';
import Artigo from './routes/Artigo';
import Explorar from './routes/Explorar';
import Busca from './routes/Busca';
import { comCadastro, DadosPessoais as DadosPessoaisTela, FormacaoExperiencia as FormacaoTela, InteressesCientificos as InteressesTela, SecaoFormacao as SecaoTela } from './routes/Cadastro';

const DadosPessoais = comCadastro(DadosPessoaisTela);
const FormacaoExperiencia = comCadastro(FormacaoTela);
const SecaoFormacao = comCadastro(SecaoTela);
const InteressesCientificos = comCadastro(InteressesTela);
import Aprofundamento from './routes/Aprofundamento';
import { AbrirSolicitacao, ArtigoAjuda, CentralAjuda, ComparativoSuporte, MinhasSolicitacoes, PedidoLgpd, Transparencia } from './routes/Ajuda';
import { RecuperarSenha, RedefinirSenha } from './routes/Senha';
import { Edicoes, Historico, Salvos } from './routes/Acervo';
import Congressos from './routes/Congressos';
import Perfil from './routes/Perfil';
import PerfilPublico, { ListaPerfis } from './routes/PerfilPublico';
import Comunidade from './routes/Comunidade';
import Configuracoes from './routes/Configuracoes';
import { Assinatura, AssinaturaConfirmada, Checkout } from './routes/Assinatura';
import { CaixaDev, Metodologia, NaoEncontrado, Privacidade } from './routes/Paginas';
import { ApiError } from './lib/api';
import { Loading } from './components/ui';

const Monitor = lazy(() => import('./routes/Monitor'));
const Conversa = lazy(() => import('./routes/Conversa'));
const Admin = lazy(() => import('./routes/Admin'));
const Avaliacao = lazy(() => import('./routes/Avaliacao'));

const qc = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
      refetchOnWindowFocus: false,
    },
  },
});

const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/jornal" replace /> },
  // Checkout em página própria, sem o cabeçalho do site (Figma 52 a 57).
  { path: '/assinatura/checkout', element: <Checkout /> },
  {
    element: <Layout />,
    children: [
      { path: '/entrar', element: <Entrar /> },
      { path: '/auth/callback', element: <Entrar /> },
      { path: '/boas-vindas', element: <BoasVindas /> },
      { path: '/recuperar-senha', element: <RecuperarSenha /> },
      { path: '/redefinir-senha', element: <RedefinirSenha /> },
      { path: '/busca', element: <Busca /> },
      { path: '/regulacao', element: <Suspense fallback={<Loading />}><Monitor key="regulation" kind="regulation" /></Suspense> },
      { path: '/publicacoes', element: <Suspense fallback={<Loading />}><Monitor key="publication" kind="publication" /></Suspense> },
      { path: '/jornal', element: <Jornal /> },
      { path: '/edicoes', element: <Edicoes /> },
      { path: '/edicoes/:date', element: <Jornal /> },
      { path: '/artigos/:slug', element: <Artigo /> },
      { path: '/artigos/:slug/interativo', element: <Aprofundamento /> },
      { path: '/artigos/:slug/aprofundamento', element: <Aprofundamento /> }, // endereço antigo (modo aprofundamento)
      { path: '/areas/:area', element: <Explorar /> },
      { path: '/areas/:area/:subarea', element: <Explorar /> },
      { path: '/temas/:slug', element: <Explorar /> },
      { path: '/perfil', element: <Perfil /> },
      { path: '/cadastro/dados', element: <DadosPessoais /> },
      { path: '/perfil/formacao', element: <FormacaoExperiencia /> },
      { path: '/perfil/formacao/:secao', element: <SecaoFormacao /> },
      { path: '/perfil/interesses', element: <InteressesCientificos /> },
      { path: '/perfil/:id', element: <PerfilPublico /> },
      { path: '/comunidade', element: <Comunidade /> },
      { path: '/comunidade/conversas/:id', element: <Suspense fallback={<Loading />}><Conversa /></Suspense> },
      { path: '/perfis', element: <ListaPerfis /> },
      { path: '/salvos', element: <Salvos /> },
      { path: '/historico', element: <Historico /> },
      { path: '/mais-lidos', element: <Navigate to="/jornal#em-alta" replace /> },
      { path: '/congressos', element: <Congressos /> },
      // Formulário de avaliação (envia para POST /api/v1/platform-evaluations).
      { path: '/avaliacao', element: <Suspense fallback={<Loading />}><Avaliacao /></Suspense> },
      { path: '/configuracoes', element: <Configuracoes /> },
      { path: '/assinatura', element: <Assinatura /> },
      { path: '/assinatura/sandbox', element: <Navigate to="/assinatura" replace /> },
      { path: '/assinatura/confirmada', element: <AssinaturaConfirmada /> },
      { path: '/metodologia', element: <Metodologia /> },
      { path: '/privacidade', element: <Privacidade /> },
      { path: '/ajuda', element: <CentralAjuda /> },
      { path: '/ajuda/artigos/:slug', element: <ArtigoAjuda /> },
      { path: '/ajuda/solicitacao', element: <AbrirSolicitacao /> },
      { path: '/ajuda/solicitacoes', element: <MinhasSolicitacoes /> },
      { path: '/ajuda/lgpd', element: <PedidoLgpd /> },
      { path: '/ajuda/comparativo', element: <ComparativoSuporte /> },
      { path: '/transparencia', element: <Transparencia /> },
      { path: '/dev/caixa', element: <CaixaDev /> },
      { path: '/admin/*', element: <Suspense fallback={<Loading />}><Admin /></Suspense> },
      { path: '*', element: <NaoEncontrado /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
