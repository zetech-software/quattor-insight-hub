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

**Resultado (01/12/2026): `rk_test_` da Qu4ttuor APROVADA** — 7 operações necessárias com 200 (Prices leitura; Checkout Sessions criar, ler com itens, listar por payment_intent; Subscriptions leitura; Subscriptions + Invoices com `latest_invoice`; Customer portal criar sessão) e 5 recursos negados com 403 (Customers, Charges, Refunds, Balance, Payouts). Liberada a criação da `rk_live_` idêntica.

## Segredos (Lovable → More → Settings → Secrets)
`STRIPE_LIVE_API_KEY` (rk_live), `PAYMENTS_LIVE_WEBHOOK_SECRET` (whsec do endpoint live), `STRIPE_DIRECT_MODE=true`, `STRIPE_DIRECT_LIVE_ALLOWED=true`, `PAYMENTS_RETURN_ORIGINS=https://quattor-insight-hub.lovable.app` (+ domínio próprio, se houver), `BILLING_ENABLED=false` (até o passo final). `REGINA_REQUIRES_DIESEL`: não definir (Regina para todos, confirmado). **Não** definir `BILLING_LOCAL_SANDBOX` nem `BILLING_SANDBOX_PROJECT_REF` em produção.

## Janela de manutenção (fora do horário comercial) — ~60–90 min
| # | Passo | Duração | Critério para seguir / interromper |
|---|---|---|---|
**Ordem-chave:** as migrations entram **antes** do merge. Assim, quando a Lovable sincronizar a `main` e regenerar
`types.ts`, ela lê o esquema **já atualizado** — o risco de tipos gerados a partir do esquema antigo não existe.

| # | Passo | Duração | Critério para seguir / interromper |
|---|---|---|---|
| 0 | **Congelamento:** avisar a equipe (José Vicente e demais editores) — ninguém usa o chat/editor da Lovable até o passo 8; não aceitar rascunhos; não clicar em Publish fora do passo 8 | — | Confirmação de todos os editores |
| 1 | Backup: confirmar backup diário do dia + **Export data** | 10 min | Sem export concluído → **parar** |
| 2 | Pré-checagem (somente leitura): `drizzle.__drizzle_migrations` = 7; contagens de `calculations` (7), `profiles` (3), `user_roles` (3), `subscriptions` (1) anotadas | 2 min | Diferente do esperado → parar e reavaliar |
| 3 | Migrations 0007→0013 no SQL editor, **uma por vez, na ordem do journal** (0010 depende de 0007–0009; 0013 depende de 0011) | 10 min | Qualquer erro → parar; R2 |
| 3b | `scripts/deploy/00-registrar-migrations-drizzle.sql` | 1 min | `drizzle.__drizzle_migrations` = 14 |
| 4 | Validação do banco: tabelas novas (`stripe_contracts`, `stripe_webhook_leases`, `diesel_usage`, `diesel_usage_requests`, `course_modules`, `news_posts`) e funções (`has_product_access`, `save_diesel_calculation`, `get_diesel_usage`, `set_legacy_plan`, `reserve_regina_interaction`) existem; contagens do passo 2 inalteradas | 3 min | Divergência → R2 |
| 5 | Merge `consolidation/release` → `main` (fast-forward; branch sincronizada antes da janela) | 2 min | GitHub aceita sem conflito |
| 6 | Aguardar sync da Lovable (Settings → Git: "In sync"); observar **commits automáticos** da Lovable na `main` (ex.: `types.ts`) | 5 min | Sem "diverged" |
| 7 | **Conferência do `types.ts`:** se a Lovable gerou commit, o arquivo deve conter as tabelas e funções do passo 4; workflow **Verify** do GitHub verde no último commit da `main` (typecheck, testes, build) | 10 min | Faltou tabela/função ou Verify vermelho → **R4**; não seguir sem verde |
| 8 | Chat da Lovable: implantar todas as Edge Functions; depois **Publish** | 10 min | OPTIONS 200 nas funções novas; login e calculadora salvam |
| 9 | Auth: habilitar cadastro (More → Users → Settings), manter confirmação de e-mail; cadastro real de teste recebe o e-mail | 5 min | E-mail recebido e confirmado |
| 10 | `01-catalogo-producao.sql` + `02-plano-manual-conta-interna.sql` (**autorizado**: Básico mensal) + segredos live (`BILLING_ENABLED=false`) | 10 min | 6 Diesel ativos, 3 inativos; conta interna com plano e 7 cálculos; `public-plans` lista só Diesel |
| 11 | Stripe live: endpoint `…/functions/v1/payments-webhook?env=live` com os 12 eventos; segredo em `PAYMENTS_LIVE_WEBHOOK_SECRET` | 5 min | Envio de teste assinado aceito |
| 12 | **Somente com autorização expressa**: `BILLING_HOMOLOGATED = true` (commit → `main` → Verify verde → implantar funções) e `BILLING_ENABLED=true`; compra real mínima e estorno | 15 min | Contrato `paid`, acesso liberado, estorno revoga |

Interrupção das calculadoras: apenas a **gravação** entre os passos 3 e 8 (~20–30 min); consulta continua.
O site publicado antigo segue no ar até o passo 8; a cobrança permanece desligada o tempo todo até o passo 12.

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
- [ ] 0 Editores da Lovable avisados e de acordo com o congelamento
- [ ] 1 Backup do dia confirmado + Export data concluído
- [ ] 2 Pré-checagem: 7 migrations Drizzle; 7 cálculos, 3 perfis, 3 papéis, 1 assinatura
- [ ] 3 Migrations 0007→0013 no SQL editor, uma por vez, na ordem
- [ ] 3b `00-registrar-migrations-drizzle.sql` → 14 registros
- [ ] 4 Tabelas e funções novas presentes; contagens inalteradas
- [ ] 5 Merge fast-forward na `main`
- [ ] 6 Lovable "In sync"; commits automáticos identificados
- [ ] 7 `types.ts` com tabelas/funções novas; Verify verde na `main`
- [ ] 8 Edge Functions implantadas; Publish; login e calculadora salvam
- [ ] 9 Cadastro público ligado; e-mail de confirmação recebido
- [ ] 10 Catálogo + plano manual Básico mensal (7 cálculos preservados) + segredos live; `BILLING_ENABLED=false`
- [ ] 11 Webhook live criado; envio de teste aceito
- [ ] 12 (somente com autorização expressa) ativação da cobrança; compra real mínima e estorno

### Depois
- [ ] Remover segredos órfãos `SEED_DEMO_*`
- [ ] Registrar resultado da janela em `docs/`

## Garantias contra cobrança real antes da autorização
- `BILLING_HOMOLOGATED = false` no código (`supabase/functions/_shared/stripe.ts`): `isBillingEnabled()` é falso em qualquer ambiente live, mesmo com `BILLING_ENABLED=true`.
- Não existe `STRIPE_LIVE_API_KEY` em produção; o modo direto live também exige `STRIPE_DIRECT_LIVE_ALLOWED=true`.
- `BILLING_LOCAL_SANDBOX` só ativa com `SUPABASE_URL` local (http/kong/localhost) **e** chave `sk_test_`/`rk_test_`; em produção (`*.supabase.co`) é ignorado.
- Sem plano ativo no catálogo de produção até o passo 10.

## Pendências
- **Cliente (comerciais):** (1) renovação das inserções nos planos anuais (provisório: mensal); (2) tolerância para pagamento recusado (provisório: nenhuma); (3) conteúdo e certificados dos Minicursos; (4) conteúdo da Biblioteca News; (5) autorização para vender só a Calculadora Diesel. Regras propostas (101 → Superior, 1 cálculo = 1 inserção, exclusão não devolve, reembolso integral encerra acesso, modalidades atuais) estão implementadas e testadas, aguardando aprovação — ver `CONSOLIDACAO.md`.
- **Configuração confirmada:** `REGINA_REQUIRES_DIESEL` **não** deve ser definido como `true` (Regina para todos).
- **Operação:** reembolso integral de assinatura = Dashboard Stripe → cancelar imediatamente + reembolsar.
- **Responsável (autorizações):** plano manual Básico mensal da conta interna — **AUTORIZADO em 01/12/2026**, aplicar somente na janela (script 02, preservando os 7 cálculos); rascunho da Lovable; data da janela; ativação da cobrança.
- **Técnicas:** chave restrita (teste e live); execução da janela; remoção de `SEED_DEMO_*`; acesso ao e-mail empresarial (Titan/HostGator, fora da janela).

### Itens apontados pela Lovable — situação
| Item | Situação |
|---|---|
| Portal do cliente | **Resolvido.** Produção configurada no Dashboard (atualizar cartão, faturas, cancelar no fim do período, sem troca de plano); teste salvo (`bpc_1UhroWC9Hplquc9GidfEdNwj`); defeito `billing.portal` → `billingPortal` corrigido e homologado. Em produção só depende de `PAYMENTS_RETURN_ORIGINS` (passo 10). |
| Armazenamento `course-videos` | **Não bloqueia o lançamento.** Só é usado para vídeos de Minicurso (produto inativo). Script pronto e testado: `scripts/deploy/03-bucket-course-videos.sql` (bucket privado, acesso apenas pela função `course-media` com URL assinada). Executar quando os vídeos chegarem (pendência comercial 3). |
| Prioridade entre contratos Diesel | **Resolvido provisoriamente.** Regra atual: vale o plano mais generoso (testado em `diesel_quota.sql`). O checkout bloqueia nova assinatura do mesmo produto (409 `already_subscribed`), e hoje nenhuma conta tem dois contratos. Sem impacto no lançamento; confirmação comercial opcional. |

## Reversão
- **R1 – cobrança**: `BILLING_ENABLED=false` (efeito imediato, sem deploy).
- **R2 – banco**: More → Database → Manage → Backups → restaurar o backup do passo 1 (irreversível, alguns minutos fora do ar) **e** R3.
- **R3 – código/funções**: Lovable → histórico → restaurar versão anterior ao merge (reimplanta funções; não altera banco) ou `git revert` do merge na `main`.
- **R4 – `types.ts` incompatível** (commit automático da Lovable sem as tabelas/funções novas, ou Verify vermelho na `main`):
  1. Não publicar; manter congelamento.
  2. Conferir no SQL editor que o banco tem as tabelas/funções do passo 4 (se não tiver, é R2).
  3. Pedir no chat da Lovable para regenerar os tipos do banco atual; **ou** restaurar o arquivo do merge: `git checkout <sha-do-merge> -- src/integrations/supabase/types.ts`, commit e push na `main`.
  4. Aguardar Verify verde e "In sync" antes do passo 8. Se não convergir em 15 min: R3 (voltar o código) mantendo o banco migrado — o site antigo continua lendo os dados; só a gravação de cálculos fica indisponível até nova janela.
- Ordem: R1 sempre primeiro; R4 para tipos; R2 só se o banco divergir; R3 junto com R2.
