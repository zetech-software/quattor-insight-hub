# Implantação em produção (Lovable + Stripe direta) — procedimento

Status: **rascunho para aprovação**. Nada abaixo foi executado em produção.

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
   SELECT * FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 3; -- confirmar 0006 como última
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
Pendência: criar e validar primeiro uma `rk_test_` com exatamente estas permissões.

## Segredos (Lovable → More → Settings → Secrets)
`STRIPE_LIVE_API_KEY` (rk_live), `PAYMENTS_LIVE_WEBHOOK_SECRET` (whsec do endpoint live), `STRIPE_DIRECT_MODE=true`, `STRIPE_DIRECT_LIVE_ALLOWED=true`, `PAYMENTS_RETURN_ORIGINS=https://quattor-insight-hub.lovable.app` (+ domínio próprio, se houver), `BILLING_ENABLED=false` (até o passo final), `REGINA_REQUIRES_DIESEL` (conforme decisão). **Não** definir `BILLING_LOCAL_SANDBOX` nem `BILLING_SANDBOX_PROJECT_REF` em produção.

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
| 8 | Catálogo de produção em `subscription_plans` (IDs live de `STRIPE-PRECOS-VERIFICADOS.md`) + segredos | 10 min | `public-plans` lista os 9 planos |
| 9 | Stripe live: endpoint `…/functions/v1/payments-webhook?env=live` com os 12 eventos do webhook; segredo em `PAYMENTS_LIVE_WEBHOOK_SECRET` | 5 min | Envio de teste do Dashboard retorna 200/400 assinado |
| 10 | **Somente com autorização expressa**: código `BILLING_HOMOLOGATED = true` (commit/merge/deploy) e `BILLING_ENABLED=true`; compra real de menor valor (minicurso R$ 15) e estorno | 15 min | Contrato `paid`, acesso liberado, estorno revoga |

Interrupção das calculadoras: apenas a **gravação** entre os passos 3 e 6 (~10–20 min). Consulta continua.

## Reversão
- **R1 – cobrança**: `BILLING_ENABLED=false` (efeito imediato, sem deploy).
- **R2 – banco**: More → Database → Manage → Backups → restaurar o backup do passo 1 (irreversível, alguns minutos fora do ar) **e** R3.
- **R3 – código/funções**: Lovable → histórico → restaurar versão anterior ao merge (reimplanta funções; não altera banco) ou `git revert` do merge na `main`.
- Ordem: R1 sempre primeiro; R2 só se o banco divergir; R3 junto com R2.
