import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '@/components/ProtectedRoute';
const mock=vi.hoisted(()=>({auth:{} as Record<string,unknown>,signOut:vi.fn(),refreshProfile:vi.fn(),access:vi.fn()}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>mock.auth}));
vi.mock('@/hooks/use-toast',()=>({toast:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mock.access}}));
const profile={full_name:'Name',company_name:'Company',cnpj:'12345678901234',municipio:'City',uf:'SP',phone:'11999999999',is_active:true,must_change_password:false};
function show(props: {requiredRole?: 'admin';allowPasswordChange?:boolean;requiresBillingAccess?:boolean}={}){
  // O ProtectedRoute consulta o direito de acesso pago com React Query.
  return render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/']}><Routes>
  <Route path="/" element={<ProtectedRoute {...props}><p>private content</p></ProtectedRoute>}/>
  <Route path="/login" element={<p>login</p>}/>
  <Route path="/assinatura" element={<p>plans</p>}/>
  <Route path="/definir-nova-senha" element={<p>password form</p>}/>
  <Route path="/completar-cadastro" element={<p>profile form</p>}/>
  </Routes></MemoryRouter></QueryClientProvider>);
}
beforeEach(()=>{mock.auth={session:{user:{id:'A'}},role:'client',profile,loading:false,authError:false,signOut:mock.signOut,refreshProfile:mock.refreshProfile};mock.access.mockResolvedValue({data:true,error:null})});
afterEach(()=>{cleanup();vi.clearAllMocks()});
describe('protected routes',()=>{
  it('allows existing complete client access',()=>{show();expect(screen.getByText('private content')).toBeInTheDocument()});
  it('opens paid content only with confirmed Stripe access',async()=>{
    show({requiresBillingAccess:true});
    await waitFor(()=>expect(mock.access).toHaveBeenCalledWith('has_stripe_access',{}));
    expect(await screen.findByText('private content')).toBeInTheDocument();
  });
  it('sends a client without paid access to the plans page',async()=>{
    mock.access.mockResolvedValue({data:false,error:null});
    show({requiresBillingAccess:true});
    await waitFor(()=>expect(screen.getByText('plans')).toBeInTheDocument(),{timeout:4000});
    expect(screen.queryByText('private content')).not.toBeInTheDocument();
  });
  it('does not open paid content when the access check fails',async()=>{
    mock.access.mockResolvedValue({data:null,error:{message:'offline'}});
    show({requiresBillingAccess:true});
    // A consulta repete algumas vezes antes de declarar falha.
    await waitFor(()=>expect(screen.getByRole('alert')).toBeInTheDocument(),{timeout:9000});
    expect(screen.queryByText('private content')).not.toBeInTheDocument();
  }, 15000);
  it('does not expose content while loading',()=>{mock.auth.loading=true;show();expect(screen.queryByText('private content')).not.toBeInTheDocument()});
  it.each([{profile:null},{role:null},{authError:true}])('fails closed for incomplete authorization %j',state=>{
    Object.assign(mock.auth,state);show();expect(screen.queryByText('private content')).not.toBeInTheDocument();expect(screen.getByRole('alert')).toBeInTheDocument();
  });
  it('redirects unauthenticated access',()=>{mock.auth.session=null;show();expect(screen.getByText('login')).toBeInTheDocument()});
  it('signs out disabled accounts',()=>{mock.auth.profile={...profile,is_active:false};show();expect(screen.getByText('login')).toBeInTheDocument();expect(mock.signOut).toHaveBeenCalled()});
  it('requires password definition before ordinary routes',()=>{mock.auth.profile={...profile,must_change_password:true};show();expect(screen.getByText('password form')).toBeInTheDocument()});
  it('preserves password-change route access',()=>{mock.auth.profile={...profile,must_change_password:true};show({allowPasswordChange:true});expect(screen.getByText('private content')).toBeInTheDocument()});
  it('preserves required business profile completion',()=>{mock.auth.profile={...profile,company_name:null};show();expect(screen.getByText('profile form')).toBeInTheDocument()});
});
