# Homologação local da integração Stripe (01/12/2026)

## Ambiente
- Supabase local (`supabase start`, CLI 3.4.0, Docker) — banco, Auth, Storage e Edge Functions próprios; sem `supabase link`, sem acesso ao projeto de produção.
- Migrations: cadeia `supabase/migrations` (20) **e** `drizzle/migrations` (11), na mesma ordem do CI. `supabase start` aplica só a primeira; a segunda deve ser aplicada em seguida (ver abaixo).
- Catálogo: `scripts/homolog/seed-test-catalog.sql` (9 planos `environment=test`, IDs do modo de teste).
- Stripe: modo de teste (`sk_test_`), `STRIPE_DIRECT_MODE=true`, `BILLING_LOCAL_SANDBOX=true` (só ativa com `SUPABASE_URL` local **e** chave de teste). `BILLING_HOMOLOGATED` continua `false`.
- Webhooks: `stripe listen` (imagem oficial `stripe/stripe-cli`, Docker) → `payments-webhook?env=sandbox`, segredo `whsec_` próprio da sessão, em `supabase/functions/.env.homolog` (ignorado pelo Git).
- Auxiliar: `scripts/homolog/homolog.mjs` (recusa rodar fora de `127.0.0.1` ou sem `sk_test_`).

### Subir de novo
```
supabase start
for f in drizzle/migrations/*.sql: psql -f f   (no contêiner supabase_db_*)
psql -f scripts/homolog/seed-test-catalog.sql
supabase functions serve --env-file supabase/functions/.env.homolog
docker run -d --name quattor-stripe-listen -e STRIPE_API_KEY=<sk_test> stripe/stripe-cli listen --events <lista> --forward-to http://host.docker.internal:54321/functions/v1/payments-webhook?env=sandbox
```

## Resultados (integrado = Stripe de teste real + webhook real + banco local)

| Cenário | Tipo | Resultado |
|---|---|---|
| Cadastro público → papel `client`, perfil ativo | local | Validado (requer cadeia drizzle 0010) |
| Exigência de e-mail confirmado no checkout | local | Validado (login negado `email_not_confirmed`) |
| Confirmação de e-mail por mensagem | — | Não testado: Auth local sem confirmação; conferir no Auth hospedado |
| Checkout sem login / retorno fora da lista / plano inexistente | local | Validado (401 / 400 / 404) |
| Criação de Checkout (avulso e assinatura) com preço conferido | integrado | Validado (`cs_test_…`) |
| Assinatura mensal aprovada → contrato `active`, acesso só ao produto | integrado | Validado (Diesel sim, News/Curso não) |
| Renovação (relógio de teste +32 dias) | integrado | Validado (`access_until` avançou 1 mês) |
| Cancelamento ao fim do período | integrado | Validado (acesso mantido até o fim) |
| Fim do período → revogação | integrado | Validado (`canceled`, acesso Diesel não) |
| Pagamento recusado | integrado | Validado (`incomplete`, sem acesso, nova tentativa permitida) |
| Assinatura duplicada do mesmo produto | integrado | Validado (409 `already_subscribed`) |
| Webhook duplicado | integrado | Validado (200, `attempts=1`, sem alteração) |
| Concorrência (eventos simultâneos) | integrado | Validado (503 `busy` + reentrega processada) |
| Eventos fora de ordem | integrado | Validado (`payment_failed` antes de `created`) |
| Falha/perda de entrega e reprocessamento | integrado | Validado via `stripe events resend` |
| Portal do cliente | integrado | Validado após correção (`billingPortal`) |
| Minicurso pago com cartão (Checkout hospedado) → contrato `paid`, acesso só ao módulo, 30 dias | integrado | Validado |
| Estorno parcial (R$ 5) → mantém acesso; estorno do restante → `refunded`, acesso revogado | integrado | Validado |
| Expiração do minicurso após 30 dias | local (tempo simulado) | Validado |
| Minicurso por Boleto (assíncrono): sem acesso até compensar; `async_payment_succeeded` libera | integrado | Validado |
| Minicurso por Pix (QR de teste autorizado) | integrado | Validado |
| Assinaturas anuais (Diesel Superior ilimitado, News) | integrado | Validado |
| Métodos oferecidos: avulso = cartão/Pix/Boleto; assinatura = cartão/Boleto | integrado | Validado (Pix em assinatura só se forçado) |
| Chave restrita `rk_` com permissões mínimas | — | Pendente (etapa final; ver IMPLANTACAO-PRODUCAO.md) |

## Defeitos encontrados e corrigidos
1. `create-portal-session` chamava `stripe.billing.portal` (inexistente no SDK 22) → portal sempre falhava. Corrigido para `stripe.billingPortal`.
2. Sandbox só reconhecia `https://<ref>.supabase.co`; adicionado modo local explícito e restrito (`BILLING_LOCAL_SANDBOX`).

## Observações
- `stripe listen` perdeu a entrega de 2 eventos; em endpoint real a Stripe reenvia automaticamente. Em produção, configurar o endpoint no Dashboard (requer autorização).
- Estorno de assinatura só é registrado (regra comercial pendente — ver DEC em `CONSOLIDACAO.md`).
