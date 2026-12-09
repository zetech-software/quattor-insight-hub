# Cobrança — travas de liberação

A cobrança está tecnicamente preparada, mas **desativada** até a homologação
comercial. Hoje ela depende de **duas liberações independentes**:

1. **`BILLING_ENABLED`** — segredo de ambiente das funções de pagamento.
   Precisa estar definido como `"true"`.
2. **Trava de homologação no código** — constante `BILLING_HOMOLOGATED` em
   `supabase/functions/_shared/stripe.ts`. Precisa estar `true`.

`isBillingEnabled()` só devolve `true` quando **as duas** estão ligadas.
Enquanto qualquer uma estiver desligada:

- `create-checkout` recusa a criação de checkout (nenhuma cobrança é possível);
- `provision-client` recusa o provisionamento automático de cliente;
- `payments-webhook` continua validando assinatura e registrando os eventos em
  `payment_events`, porém **sem criar conta nem liberar assinatura**;
- `/assinatura` permanece acessível em modo informativo (`billingReady: false`,
  botão "Assinatura em breve", sem pagamento).

## Estado atual

- `BILLING_ENABLED`: ligado (`true`) — o segredo foi mantido, nada foi removido.
- `BILLING_HOMOLOGATED`: **ligado (`true`)** desde 08/12/2026, autorizado pelo dono só para
  homologação em sandbox. Sem planos de produção nem chave Live, não há cobrança real.

## Ao entrar na homologação comercial

Antes de qualquer teste de cobrança, **revisar as duas travas**:

1. Conferir o valor de `BILLING_ENABLED`.
2. Conferir `BILLING_HOMOLOGATED` em `supabase/functions/_shared/stripe.ts` e
   reimplantar as funções de pagamento após qualquer mudança
   (`create-checkout`, `payments-webhook`, `provision-client`, `public-plans`).
3. Só então cadastrar planos com preço e executar os testes em ambiente de teste.

## Trava separada para novas vendas no modo real

O checkout em sandbox usa a chave de servidor de teste e as travas já existentes. Novos checkouts reais só ficam disponíveis com uma chave de servidor Live e `BILLING_LIVE_CHECKOUT_ENABLED=true`, além das travas existentes. **Durante homologação, mantenha essa opção ausente ou desligada.** Sem a opção, o catálogo de produção continua visível, com pagamentos indisponíveis.

A trava adicional não desliga webhooks, cancelamentos ou cobranças já agendadas de contratos existentes na Stripe; ela impede apenas abrir novas sessões Live pelo app. A disponibilidade do botão comprova forma e configuração local da chave, não que a Stripe a aceita.

Para verificar sem usar segredos nem dinheiro real: `node --test tests/stripe-checkout-guard.test.mjs` (Node 24). Depois, confirme no sandbox isolado uma compra aprovada, uma recusada, renovação, recuperação e primeiro acesso. Aplique a configuração no painel seguro, sem colar chaves em conversa ou commit.
