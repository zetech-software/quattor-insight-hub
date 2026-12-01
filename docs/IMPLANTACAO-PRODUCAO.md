# Implantação em produção (Lovable + Stripe direta) — procedimento

Status: **rascunho para aprovação**. Nada abaixo foi executado em produção.

## Situação verificada em produção (01/12/2026, somente leitura)
- Banco: `drizzle.__drizzle_migrations` com 7 registros, último de 21/09/2026 (= 0006). Aplicar 0007→0013.
- Contas: 3, todas internas (admin com assinatura `trial`; support sem assinatura; 1 `client` **sem assinatura e com 7 cálculos**). Nenhum cliente comercial real. Após 0011–0013 a conta `client` deixa de acessar a Calculadora até receber plano manual (`set_legacy_plan`, decisão/autorização pendente). Nenhum dado é apagado.
- Backups diários disponíveis (Database → Manage → Backups), mais recente 01/12/2026, com "Restore to this backup".
- Segredos atuais: `BILLING_ENABLED`, `PAYMENTS_SANDBOX_WEBHOOK_SECRET` e `STRIPE_SANDBOX_API_KEY` (gerenciados pela Lovable, sandbox da Lovable — não da Qu4ttuor), `LOVABLE_API_KEY`, `SEED_DEMO_KEY`/`SEED_DEMO_TOKEN` (órfãos: função `seed-demo` removida e não implantada — remover).
- Créditos (30 dias): 59,8 (Build 59,3 via chat; Run 0,48 coberto pela cota gratuita). Operação do sistema ≈ custo zero; edições via chat consomem créditos.
- Lovable: GitHub bidirecional; "há alterações não publicadas"; existe **1 rascunho** aberto (incorporação anterior do PR #4, commit eab82bc) — descartar/não aceitar antes do merge para evitar conflito.
- Auth: cadastro desabilitado; confirmação de e-mail obrigatória.

## Atualização de 01/12/2026 (tarde)
- **Integração Stripe gerenciada da Lovable: desconectada** automaticamente (ambiente de teste expirado). Não reconectar, nem ativar o conector Stripe da Lovable: a integração direta usa segredos próprios (`STRIPE_LIVE_API_KEY`, `PAYMENTS_LIVE_WEBHOOK_SECRET`, `STRIPE_DIRECT_MODE`, `STRIPE_DIRECT_LIVE_ALLOWED`) e não depende de `STRIPE_SANDBOX_API_KEY`/`PAYMENTS_SANDBOX_WEBHOOK_SECRET` gerenciados. `LOVABLE_API_KEY` continua necessário apenas para a Regina.
- **Chave pública Stripe (`pk_test_`/`pk_live_`): não é necessária.** O frontend redireciona para o Checkout hospedado pela Stripe (`hosted: true`) e não usa Stripe.js; a sugestão da Lovable se aplica ao Checkout embutido, que não é usado.
- **Repositório vinculado:** `zetech-software/quattor-insight-hub`, branch sincronizada **`main`** (a Lovable sincroniza uma branch por vez; por isso não enxerga `consolidation/release`). O rascunho `eab82bc` existe só na Lovable.
- **Commits automáticos da Lovable na `main`** acontecem (ex.: `9d7acc2`, 01/12 17:51: `previewAuthStorage.ts` e `types.ts`). A branch de consolidação foi atualizada com a `main`; `types.ts` foi regenerado do banco com todas as migrations (inclui `diesel_usage`, `diesel_usage_requests`, `stripe_webhook_leases`). **Antes da janela, sincronizar de novo a branch com a `main`** (autorizado) para o merge ser fast-forward.

## Pré-requisitos (antes de marcar a janela)
1. Decisões comerciais bloqueantes fechadas (ver `CONSOLIDACAO.md`, DEC-xx): acesso de clientes antigos/convidados sem registro de assinatura; franquia dos planos anuais; restrição da Regina.
2. Levantamento somente leitura em produção (SQL editor da Lovable):
   ```sql
   -- clientes e situação de assinatura (nenhuma alteração)
   SELECT count(*) FILTER (WHERE s.user_id IS NULL)                       AS sem_registro,
          count(*) FILTER (WHERE s.status = 'active' AND (s.expires_at IS NULL OR s.expires_at > now())) AS legado_valido,
          count(*) FILTER (WHERE s.expires_at <= now())                     AS vencidos,
          count(*)                                                          AS clientes
   FROM public.user_roles r JOIN public.profiles p ON p.user_id = r.user_id AND p.is_active
   LEFT JOIN public.subscriptions s ON s.user_id = r.user_id
   WHERE r.role = 'client';
   SELECT count(*), max(created_at) FROM drizzle.__drizzle_migrations; -- esperado: 7 / 21-09-2026 (0006)
   ```
   Clientes `sem_registro` **perdem o acesso à Calculadora** após 0011/0012. Tratar conforme a decisão comercial antes da janela.
3. Ensaio local repetido com a mesma ordem (`scripts/homolog/rehearsal-*.sql`) — já aprovado em 01/12/2026.
4. Chave restrita **live** criada pelo titular (permissões abaixo) e validada antes em modo de teste.

## Chave restrita (rk_live_) — permissões mínimas
| Recurso | Permissão | Uso no código |
|---|---|---|
| Checkout Sessions | Write | `create-checkout` (criar), webhook/reconciliação (ler), estorno (listar por payment_intent) |
| Prices | Read | `create-checkout` confere preço, moeda, periodicidade e produto |
| Subscriptions | Read | reconciliação (`subscriptions.retrieve`) |
| Invoices | Read | reconciliação expande `latest_invoice` |
| Customer portal | Write | `create-portal-session` |
| Demais | None | — |
Pendência: criar e validar primeiro uma `rk_test_` com exatamente estas permissões, colando-a em
`STRIPE_RESTRICTED_TEST_KEY` no `.env.homolog` local e rodando:
`node scripts/deploy/verify-restricted-key.mjs supabase/functions/.env.homolog`
(confere as 6 operações necessárias e que Customers, Charges, Refunds, Balance e Payouts são negados).
Depois o titular cria a `rk_live_` com a mesma configuração.

## Segredos (Lovable → More → Settings → Secrets)
`STRIPE_LIVE_API_KEY` (rk_live), `PAYMENTS_LIVE_WEBHOOK_SECRET` (whsec do endpoint live), `STRIPE_DIRECT_MODE=true`, `STRIPE_DIRECT_LIVE_ALLOWED=true`, `PAYMENTS_RETURN_ORIGINS=https://quattor-insight-hub.lovable.app` (+ domínio próprio, se houver), `BILLING_ENABLED=false` (até o passo final). `REGINA_REQUIRES_DIESEL`: não definir (Regina para todos, confirmado). **Não** definir `BILLING_LOCAL_SANDBOX` nem `BILLING_SANDBOX_PROJECT_REF` em produção.

## Janela de manutenção (fora do horário comercial) — ~60–90 min
| # | Passo | Duração | Critério para seguir / interromper |
|---|---|---|---|
| 0 | Avisar clientes; congelar alterações na Lovable | — | — |
| 1 | Backup: confirmar backup diário do dia + **Export data** | 10 min | Sem export concluído → **parar** |
| 2 | Merge `consolidation/release` → `main` (fast-forward); aguardar sync na Lovable | 5 min | Lovable mostra o commit final; sem "diverged" |
| 3 | Aplicar migrations 0007→0013 no SQL editor, uma por vez, na ordem do journal | 10 min | Qualquer erro → parar e restaurar (R2) |
| 4 | Verificar: consulta do pré-requisito 2 repetida; contagem de `calculations` igual à anterior; legado válido com acesso | 5 min | Divergência → R2 |
| 5 | Pedir no chat da Lovable a implantação de todas as Edge Functions | 5–10 min | Funções novas respondem (OPTIONS 200) |
| 6 | Publish do frontend | 2–5 min | Login, calculadora salva para um cliente legado de teste |
| 7 | Auth: habilitar cadastro (More → Users → Settings), manter confirmação de e-mail | 2 min | — |
| 8 | `scripts/deploy/01-catalogo-producao.sql` (Diesel ativo; News e Minicurso inativos) + `02-plano-manual-conta-interna.sql` (autorizado) + segredos | 10 min | Conferência do script: 6 diesel ativos, 3 inativos; conta interna com plano manual e cálculos inalterados; `public-plans` lista só os 6 Diesel |
| 9 | Stripe live: endpoint `…/functions/v1/payments-webhook?env=live` com os 12 eventos do webhook; segredo em `PAYMENTS_LIVE_WEBHOOK_SECRET` | 5 min | Envio de teste do Dashboard retorna 200/400 assinado |
| 10 | **Somente com autorização expressa**: código `BILLING_HOMOLOGATED = true` (commit/merge/deploy) e `BILLING_ENABLED=true`; compra real de menor valor (minicurso R$ 15) e estorno | 15 min | Contrato `paid`, acesso liberado, estorno revoga |

Interrupção das calculadoras: apenas a **gravação** entre os passos 3 e 6 (~10–20 min). Consulta continua.

## Checklist definitivo da janela

### Antes de marcar (D-1 ou antes)
- [ ] Decisões comerciais bloqueantes respondidas pelo cliente (ver "Pendências" abaixo)
- [ ] Autorização do responsável para: merge, migrations, publicação, plano manual (Básico mensal) e, em separado, ativação da cobrança
- [ ] Rascunho da Lovable resolvido com José Vicente; edições congeladas durante a janela
- [ ] `rk_test_` criada e `verify-restricted-key.mjs` aprovado; titular cria a `rk_live_` idêntica
- [ ] Endpoint e segredo do webhook live preparados (criados no passo 9, não antes)
- [ ] Branch sincronizada com a `main` mais recente (sem commits da Lovable faltando) e CI verde no último commit de `consolidation/release`
- [ ] Integração Stripe gerenciada e conector Stripe da Lovable **desconectados** (não reconectar)

### Durante (na ordem; qualquer critério não atendido → parar e seguir a Reversão)
- [ ] 1 Backup do dia confirmado + Export data concluído
- [ ] 2 Merge fast-forward na `main`; Lovable sincronizada, sem "diverged"
- [ ] 3 Migrations 0007→0013 no SQL editor, uma por vez
- [ ] 3b `scripts/deploy/00-registrar-migrations-drizzle.sql` (registra 0007→0013; sem isso a Lovable tentaria reaplicá-las)
- [ ] 4 Conferência: 7 cálculos da conta interna; `drizzle.__drizzle_migrations` = 14
- [ ] 5 Implantação das Edge Functions pelo chat da Lovable; OPTIONS 200 nas funções novas
- [ ] 6 Publish do frontend; login e calculadora funcionando
- [ ] 7 Cadastro público ligado; confirmação de e-mail mantida; cadastro real de teste recebe e-mail
- [ ] 8 Scripts `01-catalogo-producao.sql` e `02-plano-manual-conta-interna.sql`; segredos live; `BILLING_ENABLED=false`
- [ ] 9 Webhook live criado; envio de teste aceito
- [ ] 10 (somente com autorização expressa) cobrança: `BILLING_HOMOLOGATED=true` + `BILLING_ENABLED=true`; compra real mínima e estorno

### Depois
- [ ] Remover segredos órfãos `SEED_DEMO_*`
- [ ] Registrar resultado da janela em `docs/`

## Garantias contra cobrança real antes da autorização
- `BILLING_HOMOLOGATED = false` no código (`supabase/functions/_shared/stripe.ts`): `isBillingEnabled()` é falso em qualquer ambiente live, mesmo com `BILLING_ENABLED=true`.
- Não existe `STRIPE_LIVE_API_KEY` em produção; o modo direto live também exige `STRIPE_DIRECT_LIVE_ALLOWED=true`.
- `BILLING_LOCAL_SANDBOX` só ativa com `SUPABASE_URL` local (http/kong/localhost) **e** chave `sk_test_`/`rk_test_`; em produção (`*.supabase.co`) é ignorado.
- Sem plano ativo no catálogo de produção até o passo 8.

## Pendências
- **Cliente (comerciais):** (1) renovação das inserções nos planos anuais (provisório: mensal); (2) tolerância para pagamento recusado (provisório: nenhuma); (3) conteúdo e certificados dos Minicursos; (4) conteúdo da Biblioteca News; (5) autorização para vender só a Calculadora Diesel. Regras propostas (101 → Superior, 1 cálculo = 1 inserção, exclusão não devolve, reembolso integral encerra acesso, modalidades atuais) estão implementadas e testadas, aguardando aprovação — ver `CONSOLIDACAO.md`.
- **Configuração confirmada:** `REGINA_REQUIRES_DIESEL` **não** deve ser definido como `true` (Regina para todos).
- **Operação:** reembolso integral de assinatura = Dashboard Stripe → cancelar imediatamente + reembolsar.
- **Responsável (autorizações):** plano manual Básico mensal da conta interna — **AUTORIZADO em 01/12/2026**, aplicar somente na janela (script 02, preservando os 7 cálculos); rascunho da Lovable; data da janela; ativação da cobrança.
- **Técnicas:** chave restrita (teste e live); execução da janela; remoção de `SEED_DEMO_*`; acesso ao e-mail empresarial (Titan/HostGator, fora da janela).

## Reversão
- **R1 – cobrança**: `BILLING_ENABLED=false` (efeito imediato, sem deploy).
- **R2 – banco**: More → Database → Manage → Backups → restaurar o backup do passo 1 (irreversível, alguns minutos fora do ar) **e** R3.
- **R3 – código/funções**: Lovable → histórico → restaurar versão anterior ao merge (reimplanta funções; não altera banco) ou `git revert` do merge na `main`.
- Ordem: R1 sempre primeiro; R2 só se o banco divergir; R3 junto com R2.
