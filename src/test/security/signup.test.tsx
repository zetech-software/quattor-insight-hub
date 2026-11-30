import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Login from '@/pages/Login';

const mock = vi.hoisted(() => ({ signUp: vi.fn(), signIn: vi.fn(), reset: vi.fn(), toast: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ session: null, role: null, loading: false }) }));
vi.mock('@/hooks/use-toast', () => ({ toast: mock.toast }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { signUp: mock.signUp, signInWithPassword: mock.signIn, resetPasswordForEmail: mock.reset } },
}));

function openSignUp() {
  render(<MemoryRouter><Login /></MemoryRouter>);
  fireEvent.click(screen.getByText('Criar conta'));
  fireEvent.change(screen.getByLabelText('Nome completo'), { target: { value: 'Cliente Novo' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'Novo@Exemplo.com.br' } });
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'Qu4ttuor2026' } });
  fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: 'Qu4ttuor2026' } });
}
function submit() { fireEvent.submit(screen.getByRole('button', { name: 'Criar conta' }).closest('form')!); }

beforeEach(() => { mock.signUp.mockResolvedValue({ data: { user: null }, error: null }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('cadastro público', () => {
  it('envia nome e e-mail normalizado, sem pedir nenhum plano ou papel', async () => {
    openSignUp();
    submit();
    await waitFor(() => expect(mock.signUp).toHaveBeenCalledTimes(1));
    expect(mock.signUp).toHaveBeenCalledWith({
      email: 'novo@exemplo.com.br',
      password: 'Qu4ttuor2026',
      options: { data: { full_name: 'Cliente Novo' } },
    });
    expect(await screen.findByText('Verifique o seu e-mail')).toBeInTheDocument();
  });
  it('não envia quando a confirmação diverge ou a senha é fraca', () => {
    openSignUp();
    fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: 'diferente1' } });
    submit();
    expect(mock.signUp).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: 'Qu4ttuor2026' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'letrasemenhumnumero' } });
    fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: 'letrasemenhumnumero' } });
    submit();
    expect(mock.signUp).not.toHaveBeenCalled();
  });
  it('mostra a mesma mensagem neutra quando o e-mail já existe', async () => {
    mock.signUp.mockResolvedValue({ data: { user: null }, error: { message: 'User already registered' } });
    openSignUp();
    submit();
    expect(await screen.findByText('Verifique o seu e-mail')).toBeInTheDocument();
    expect(screen.queryByText(/already registered/i)).not.toBeInTheDocument();
  });
  it('tela de entrada não oferece login antes de criar a conta', () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByText('Criar conta')).toBeInTheDocument();
  });
});
