// Recuperação de senha (Figma FINAL, seção 06): pedir o link, conferir o e-mail, criar a nova senha.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { MIN_REGISTER_PASSWORD_LENGTH, forgotPasswordInput, resetPasswordInput } from '@jm/contracts';
import { api, ApiError } from '../lib/api';
import { AuthShell } from '../components/ui';

const msg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export function RecuperarSenha() {
  const [email, setEmail] = useState('');
  const send = useMutation({
    mutationFn: () => {
      const p = forgotPasswordInput.safeParse({ email });
      if (!p.success) throw new ApiError(400, 'validation_error', 'Informe um e-mail válido.');
      return api('/auth/password/forgot', { method: 'POST', body: p.data });
    },
  });

  if (send.isSuccess) {
    return (
      <AuthShell title="Verifique seu e-mail" lead="Se houver uma conta vinculada ao e-mail informado, enviaremos as instruções para redefinir sua senha.">
        <p className="m-0 text-sm text-muted">Não recebeu? Confira a caixa de spam ou solicite outro link.</p>
        <button type="button" className="btn btn-primary" onClick={() => send.mutate()} disabled={send.isPending}>{send.isPending ? 'Enviando…' : 'Reenviar link'}</button>
        <Link to="/entrar" className="link w-fit text-sm">Voltar para entrar</Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Esqueceu sua senha?" lead="Informe o e-mail da sua conta para receber um link de recuperação.">
      <form onSubmit={(e) => { e.preventDefault(); send.mutate(); }} className="grid gap-3" noValidate>
        <label htmlFor="email" className="text-sm font-semibold">E-mail</label>
        <input id="email" type="email" inputMode="email" autoComplete="email" placeholder="seu@email.com" className="input" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={send.isError} aria-describedby={send.isError ? 'err' : undefined} />
        {send.isError && <p id="err" role="alert" className="m-0 text-sm text-danger">{msg(send.error, 'Não foi possível enviar agora. Tente de novo.')}</p>}
        <button className="btn btn-primary" disabled={send.isPending || !email}>{send.isPending ? 'Enviando…' : 'Enviar link de recuperação'}</button>
        <Link to="/entrar" className="link w-fit text-sm">Voltar para entrar</Link>
      </form>
    </AuthShell>
  );
}

export function RedefinirSenha() {
  const [sp] = useSearchParams();
  const token = sp.get('token') ?? '';
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const save = useMutation({
    mutationFn: () => {
      if (pw !== pw2) throw new ApiError(400, 'validation_error', 'As senhas não conferem.');
      const p = resetPasswordInput.safeParse({ token, password: pw });
      if (!p.success) throw new ApiError(400, p.error.issues[0]?.path[0] === 'token' ? 'invalid_token' : 'validation_error', p.error.issues[0]?.message ?? 'Confira a senha.');
      return api('/auth/password/reset', { method: 'POST', body: p.data });
    },
  });

  if (save.isSuccess) {
    return (
      <AuthShell title="Senha atualizada" lead="Sua senha foi alterada. Entre novamente para continuar.">
        <Link to="/entrar" className="btn btn-primary no-underline">Entrar</Link>
      </AuthShell>
    );
  }
  if (!token || (save.error instanceof ApiError && save.error.code === 'invalid_token')) {
    return (
      <AuthShell title="Link expirado ou inválido" lead="Este link não pode mais ser usado. Solicite outro para redefinir sua senha.">
        <p className="m-0 font-semibold">Próximo passo</p>
        <p className="m-0 text-sm text-muted">O novo link será enviado ao e-mail da sua conta.</p>
        <Link to="/recuperar-senha" className="btn btn-primary no-underline">Solicitar novo link</Link>
        <Link to="/entrar" className="link w-fit text-sm">Voltar para entrar</Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Crie uma nova senha" lead="Escolha uma nova senha para acessar sua conta.">
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="grid gap-3" noValidate>
        <label htmlFor="pw" className="text-sm font-semibold">Nova senha</label>
        <input id="pw" type="password" autoComplete="new-password" placeholder="Digite sua nova senha" className="input" value={pw} onChange={(e) => setPw(e.target.value)} minLength={MIN_REGISTER_PASSWORD_LENGTH} aria-describedby="pw-hint" />
        <p id="pw-hint" className="m-0 -mt-1 text-xs text-muted">Pelo menos {MIN_REGISTER_PASSWORD_LENGTH} caracteres.</p>
        <label htmlFor="pw2" className="text-sm font-semibold">Confirmar nova senha</label>
        <input id="pw2" type="password" autoComplete="new-password" placeholder="Digite a senha novamente" className="input" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        {save.isError && <p role="alert" className="m-0 text-sm text-danger">{msg(save.error, 'Não foi possível salvar. Tente de novo.')}</p>}
        <button className="btn btn-primary" disabled={save.isPending || !pw || !pw2}>{save.isPending ? 'Salvando…' : 'Salvar nova senha'}</button>
        <Link to="/entrar" className="link w-fit text-sm">Voltar para entrar</Link>
      </form>
    </AuthShell>
  );
}
