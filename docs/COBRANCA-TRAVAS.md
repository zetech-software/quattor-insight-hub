# Cobrança: travas de liberação

A configuração do código não comprova a situação dos segredos no Lovable ou da conta na Stripe. Não assumir que o modo real está ativo ou inativo olhando apenas o catálogo.

## Controle geral

`isBillingEnabled()` exige a constante `BILLING_HOMOLOGATED` e a configuração `BILLING_ENABLED`. Não use esse controle geral para pausar só novas vendas: ele também afeta a execução do webhook e o provisionamento de contratos existentes.

## Novos checkouts

- Sandbox: controle geral habilitado e chave de servidor Stripe de teste.
- Live: controle geral habilitado, chave de servidor Stripe Live e `BILLING_LIVE_CHECKOUT_ENABLED=true`.
- Durante homologação, deixe a configuração específica de Live ausente ou desligada. O catálogo de produção continua visível, mas fica indisponível para compra quando as novas funções estiverem implantadas.
- A trava só impede novas sessões pelo app. Ela não invalida sessões já abertas, não desliga webhooks e não cancela renovações ou contratos. Reconcilie as sessões abertas antes de liberar as vendas.
- A verificação do formato da chave não comprova aceitação ou permissões na Stripe.

## Validação

Execute `node --test tests/stripe-checkout-guard.test.mjs` (Node 24). Depois confira catálogo, checkout e avisos da Stripe em ambiente isolado com os produtos já cadastrados no catálogo de teste. Não mova os preços Live, não crie planos duplicados e não coloque chaves em conversa ou commit.

## Reserva de assinatura após erro de checkout

Rejeição explícita de parâmetro ausente ou desconhecido, antes da execução da Stripe, libera somente a reserva daquela conta e ambiente. Timeout, conflito, erro do provedor e respostas sem confirmação de sessão não liberam a reserva. Antes de liberar manualmente, reconcilie usando o identificador da reserva, a chave de idempotência original e os registros da Stripe. Nunca use só a idade da reserva para decidir. Ver [idempotência na Stripe](https://docs.stripe.com/api/idempotent_requests).
