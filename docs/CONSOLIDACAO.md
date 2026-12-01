# Branch de consolidação — `consolidation/release`

Branch única que reúne o trabalho válido dos PRs #1, #2, #3 e #4 e fecha as
lacunas de cobrança, acesso e produtos. **Nada foi mesclado na `main`, publicado
ou aplicado em produção.** `BILLING_HOMOLOGATED` continua `false`.

## Composição

| Origem | O que foi aproveitado | O que ficou de fora e por quê |
|---|---|---|
| PR #4 (base) | Contratos Stripe por produto, checkout autenticado e validado contra a Stripe, webhook com reconciliação e reserva, franquia mensal atômica, ambiente de teste isolado, testes Deno e SQL | — |
| PR #2 (mesclado) | Perfis só editáveis pelo Dono, conta desativada bloqueada no banco, prova real de troca de senha, sessão corrigida, isolamento da Regina, CSV seguro, lockfile, CI, correções de lint | Webhook e helper Stripe: mantida a versão do PR #4 |
| PR #1 (portado) | Motor de cálculo no servidor (`save-calculation`), cotas e telemetria da Regina, paginação (`readTable`), classificação de tópicos | Tailwind 4 e remoção dos plugins de preview da Lovable (alteram visual e ferramentas) |
| PR #3 (adaptado) | Estorno total de compra avulsa revoga o direito do módulo | Checkout (usa variável antes de declarar), portão de acesso (libera toda conta sem assinatura), migração com IDs de produção |
| Novo | Cadastro público, portal do cliente, prevenção de assinatura duplicada, plano manual, módulos de Minicursos e Biblioteca News, catálogo administrativo, preservação do acesso legado | — |

## Migrações e ordem de aplicação

Num banco novo, aplicar na ordem: `supabase/migrations/*.sql` e depois
`drizzle/migrations/*.sql`, ambos por nome de arquivo. A cadeia completa é
executada do zero em PostgreSQL real pelo teste `src/test/security/database.test.ts`.

Arquivos novos ou alterados nesta branch:

| Arquivo | Efeito |
|---|---|
| `drizzle/migrations/0012_preserve_legacy_access.sql` | Contrato legado em `active`/`trial`, sem vencimento ou com vencimento futuro, continua dando acesso à Calculadora |
| `drizzle/migrations/0013_consolidation_access_assistant_and_content.sql` | Papel `client` na criação da conta; cota e telemetria da Regina; tabelas `course_modules` e `news_posts`; `set_legacy_plan` |
| `drizzle/migrations/0005_...sql` (ajuste) | Passou a ser idempotente (tabela já criada pela trilha Supabase). Em banco já aplicado o efeito é nulo |

**Ordem de publicação:** migrações → funções → frontend, na mesma janela. Depois
da migração do PR #4, inserções diretas na tabela `calculations` são recusadas: o
frontend antigo deixa de salvar até ser atualizado.

## Funções publicadas

| Função | Finalidade | JWT |
|---|---|---|
| `create-checkout` | Sessão de checkout; exige login, e-mail confirmado, papel de cliente e conta ativa; recusa segunda assinatura ativa do mesmo produto | próprio |
| `payments-webhook` | Eventos da Stripe com reserva por objeto e leitura do estado atual; `charge.refunded` tratado | `verify_jwt = false` |
| `create-portal-session` | Portal do cliente da Stripe (cancelar, cartão, faturas) | próprio |
| `save-calculation` | Recalcula o resultado no servidor e grava com consumo de franquia | próprio |
| `course-media` | Devolve o vídeo do módulo só com direito de acesso | próprio |
| `pet-chat` | Regina com validação de entrada, cota (10/min, 100/dia), limite de saída e timeout | próprio |
| `manage-clients` | Ação nova `set-legacy-plan` (só admin) | próprio |

## Variáveis de ambiente (servidor)

| Nome | Uso |
|---|---|
| `PAYMENTS_RETURN_ORIGINS` | Origens HTTPS exatas do retorno do checkout e do portal |
| `BILLING_SANDBOX_PROJECT_REF` | Referência do projeto isolado de homologação |
| `BILLING_ENABLED` | Trava comercial de produção |
| `REGINA_REQUIRES_DIESEL` | `true` exige assinatura Diesel para usar a Regina. **Padrão `false`** (decisão pendente) |
| `LOVABLE_API_KEY`, `STRIPE_*_API_KEY`, `PAYMENTS_*_WEBHOOK_SECRET`, `SUPABASE_*` | Já usadas pelo PR #4 |

## Regras em vigor nesta branch

- **Cadastro público:** a conta nasce com papel `client`, sem assinatura e sem contrato. Nenhum produto pago é liberado por criar a conta. O acesso vem da Stripe ou do plano manual dado pelo Dono.
- **Clientes antigos e convidados:** mantêm o acesso à Calculadora enquanto a assinatura legada estiver em `active`/`trial` sem vencimento. Comprador novo sem assinatura não tem acesso.
- **Franquia:** mês civil em Brasília; cada cálculo salvo consome 1; reenvio idêntico não consome; excluir não devolve; Superior ilimitado.
- **Minicurso:** direito de 30 dias a partir da confirmação do pagamento; módulo sem compra não entrega o vídeo.
- **Estorno:** total de compra avulsa revoga o módulo. Parcial não altera nada. Estorno de assinatura só é registrado.
- **Cálculo:** só as entradas saem do navegador; os resultados são recalculados no servidor.

## Definições confirmadas (01/12/2026) e conferência na branch

| Definição | Onde está | Conferido |
|---|---|---|
| Regina para todos os usuários cadastrados | `REGINA_REQUIRES_DIESEL` padrão `false`; rota `/regina` sem exigência de assinatura; `reserve_regina_interaction` exige só conta ativa (limite antiabuso: 10/min, 100/dia) | Sim — **não definir** `REGINA_REQUIRES_DIESEL=true` em produção |
| Minicurso R$ 15/módulo, acesso por 30 dias | Catálogo (`amount_cents=1500`, avulso); `access_until` = confirmação + 30 dias | Sim (homologado) — duração de 15 min é do conteúdo, não do sistema |
| Biblioteca News R$ 10/mês ou R$ 100/ano | Catálogo | Sim |
| Diesel Básico 1–30, R$ 100/mês ou R$ 1.000/ano | Catálogo (`monthly_calculation_limit=30`) | Sim |
| Diesel Intermediário 31–100, R$ 300/mês ou R$ 3.000/ano | Catálogo (`=100`) | Sim |
| Diesel Superior, R$ 500/mês ou R$ 5.000/ano | Catálogo (`unlimited_calculations=true`) | Sim |
| Stripe (conta Qu4ttuor, integração direta) e Lovable definitiva | `docs/IMPLANTACAO-PRODUCAO.md` | Sim |

## Regras técnicas PROPOSTAS (implementadas e testadas, aguardando aprovação comercial)

| Regra proposta | Implementação | Teste |
|---|---|---|
| Superior a partir de 101 inserções | Intermediário limitado a 100; a 101ª é recusada (`diesel_quota_exceeded`) até mudar para Superior | `supabase/tests/diesel_quota.sql` (100ª passa, 101ª bloqueada, Superior libera) |
| Cada novo cálculo = 1 inserção | `save_diesel_calculation`; repetição da mesma operação não consome de novo; edição não consome | `diesel_quota.sql` |
| Exclusão não devolve inserção | Contador mensal independe das linhas existentes | `diesel_quota.sql` |
| Reembolso integral encerra o acesso | Minicurso: automático (`refunded`). Assinatura: no Dashboard da Stripe usar **cancelar imediatamente + reembolsar**; o `customer.subscription.deleted` revoga o acesso | Homologado com Stripe de teste (minicurso e assinatura) |
| Manter as modalidades homologadas | Avulso: cartão, Pix, Boleto. Assinatura: cartão, Boleto | Homologado |

## Decisões comerciais ainda pendentes

| # | Decisão | Estado provisório |
|---|---|---|
| 1 | Renovação das inserções nos planos anuais | Renovação mensal (mês civil, horário de Brasília) |
| 2 | Tolerância para pagamento recusado | Sem tolerância: `past_due` suspende o acesso |
| 3 | Conteúdo e certificados dos Minicursos | Estrutura pronta; produto inativo no catálogo |
| 4 | Fornecimento e atualização da Biblioteca News | Estrutura pronta; produto inativo no catálogo |
| 5 | Autorização para iniciar as vendas só com a Calculadora Diesel | Catálogo de produção prepara apenas Diesel ativo |

Também registrado: precedência com dois contratos Diesel ativos (provisório: o mais generoso) e prazo do minicurso contado da confirmação do pagamento.

## Limites conhecidos

- Progresso de aula e certificado de minicurso **não** foram implementados (dependem do conteúdo e da regra do cliente).
- O conteúdo de `course_modules` e `news_posts` é inserido no banco; não há tela de edição.
- O portal do cliente precisa ser configurado no Dashboard da Stripe antes de funcionar.
- Vídeo de minicurso por caminho relativo usa o bucket privado `course-videos`, que precisa ser criado.
- Vite 8 e Tailwind 4 não foram aplicados: os plugins de preview da Lovable exigem Vite < 8 e a migração do Tailwind altera o visual.
- Arquivos `.env` versionados contêm apenas chaves públicas do Supabase. A varredura de credenciais (todas as branches e o histórico) não encontrou senha, token, chave de API nem chave privada no repositório; o `.gitignore` passa a bloquear novos arquivos `.env.*` e chaves.

## Como validar

```sh
npm ci
npm test                 # Vitest, inclui PostgreSQL real em memória com a cadeia de migrations
npm run lint
npm run typecheck
npm run build
deno test --allow-env supabase/tests/stripe_flows_test.ts
```

Os testes usam Stripe, Auth e gateway simulados. Não comprovam pagamento real,
entrega de e-mail externo nem o ambiente publicado.
