# Qu4ttuor: candidato de homologação

Esta versão reúne os PRs #9 (renovação e reserva), #10 (trava Live) e #12 (primeiro acesso após compra). Não é uma autorização para publicar ou liberar cobranças.

## 1. Pré-checagem obrigatória

- Usar apenas um backend separado do publicado, com banco, Auth, Storage e funções próprios. Um preview que compartilha o banco publicado não atende.
- Verificar, no destino de teste, se a recuperação 0018 já deixou as tabelas e funções esperadas. Aplicar 0019 depois; não reaplicar manualmente migrations antigas.
- Configurar apenas chaves de sandbox e o segredo do webhook correspondente por meio do painel seguro. Confirmar `BILLING_LIVE_CHECKOUT_ENABLED` ausente ou falso. Não enviar segredos no chat.
- Configurar `PAYMENTS_SANDBOX_RETURN_ORIGIN` com a origem do frontend isolado. Sem essa configuração, o catálogo de teste não oferece checkout. Não usar o domínio publicado, nem qualquer outro domínio ligado ao backend real.
- Confirmar que os avisos Stripe de teste apontam somente para a função do ambiente isolado e que o redirecionamento de recuperação de senha permite somente a origem separada.
- Conferir os planos de teste já cadastrados e usar somente conteúdo fictício. Não criar ou duplicar preços, produtos, contas reais ou material definitivo.

## 2. Roteiro de aprovação

| Cenário | Evidência que precisa aparecer |
| --- | --- |
| Minicurso avulso, comprador novo | Checkout sandbox aprovado; aviso assinado processado; cadastro sem privilégio interno; recuperação no e-mail de teste; arquivo fictício aberto pela conta certa. |
| Assinatura recorrente | Compra aprovada; renovação recusada perde acesso sem permitir contrato duplicado; recuperação reativa; cancelamento mantém somente o período já pago. |
| Sessão incompleta | Recusa de validação confirmada permite nova tentativa; falha ambígua não abre outro checkout; sessão expirada libera reserva após aviso assinado. |
| Separação de ambientes | Pagamento de teste não cria registros e não libera conteúdo no ambiente publicado; retorno e recuperação ficam na origem isolada. |
| Acessos de apresentação | Proprietário entra com a conta própria; Equipe Técnica só lê; cliente vê apenas sua área. Não usar as contas operacionais para compras de teste. |

Registrar o resultado sem dados de clientes, identificadores sensíveis ou segredos. Se algum requisito acima falhar, parar antes da publicação. Regras comerciais pendentes (101 inserções, coexistência Diesel + News e crédito na troca) não são redefinidas pelo candidato.

## Verificação local sem serviços externos

```sh
node --test tests/stripe-*.test.mjs tests/purchase-access-render.test.mjs
npm ci --prefix tests/sql
npm test --prefix tests/sql
```

Para renderização, instale também as dependências do projeto. Os testes locais usam dados sintéticos e não substituem uma compra em sandbox com backend e Auth reais. O catálogo publicado, o preço Live e a entrega real do e-mail precisam de confirmação separada antes de vender.
