# Entrega das áreas de clientes e sócios

- Clientes mantêm Calculadora, Histórico, Meus conteúdos, Regina e Perfil.
- Cada sócio usa uma conta individual do tipo Proprietário. O perfil Equipe Técnica acompanha o painel sem administrar clientes, conteúdo, permissões ou cobranças. A conta operacional de cliente segue as mesmas regras de um cliente comum; não é usado um cartão real só para demonstrar a área.
- Não substituir a conta compartilhada até os três sócios validarem o próprio acesso. Não enviar senhas ou links de primeiro acesso aos destinatários em nome do responsável. Ele faz a entrega segura individual.

## Antes de publicar

1. Confirmar acesso autorizado ao projeto Lovable e ao backend correto. Homologar com banco e Stripe isolados; preview não é prova de isolamento. Conferir a coluna `subscription_plans.payment_mode` e as demais dependências de schema no ambiente alvo.
2. Conferir se Diesel e News podem coexistir comercialmente, e qual é a regra de crédito na troca de faixa Diesel. Não ativar o novo fluxo recorrente até definir como um cliente novo recebe o primeiro acesso verificado sem perder o caminho de compra.
3. Reconciliar contratos existentes com a Stripe antes de liberar novos checkouts. O PR não reconstrói contrato que já tenha deixado de aparecer na plataforma; ajuste de preço, crédito, estorno ou cobrança real ficam fora deste rollout até aprovação.
4. Validar no sandbox: compra de cada produto, compra avulsa, coexistência, renovação, cancelamento no fim do período e acesso a conteúdo. Usar apenas arquivos fictícios até comprovar que acesso de teste não abre material real.
5. Antes de abrir a compra avulsa para novos clientes, comprovar o primeiro acesso com caixa de e-mail controlada e módulo fictício. O retorno da Stripe não autentica a conta. Hoje, quando o comprador não tem conta, o webhook cria um cadastro sem senha; não há envio automático de instruções nessa etapa. Validar da confirmação do pagamento até a abertura do arquivo, sem usar as cinco contas operacionais.
6. Verificar em sessões distintas: cliente acessa só seus dados; sócio individual consegue entrar após definir senha; Equipe Técnica lê sem alterar; os totais dos sócios separam contas habilitadas, clientes com acesso comercial vigente e clientes que fizeram conferências.
7. Aplicar migrations, funções e front como uma entrega coordenada. Conferir versão publicada, estado dos catálogos, resposta dos webhooks e a página Perfil antes de abrir a venda ao público. Não reaproveitar o banco em produção para rodar testes locais.

Não há alteração de catálogo, preço ou fórmula da Calculadora neste escopo.

## Verificação local reproduzível

Na raiz, execute `bun install --frozen-lockfile`, `bun run test`, `bun run tsc --noEmit -p tsconfig.app.json` e `bun run build`. Deixe `SECURITY_RLS_INTEGRATION` desativada para rodar apenas a suíte sem conexão externa.

Para as quatro suítes SQL com dados fictícios e PostgreSQL em memória:

```sh
npm ci --prefix tests/sql
npm test --prefix tests/sql
```

O executor cria um banco em memória por suíte. Não usa URL de banco, conta Lovable, chaves Stripe ou dados reais. As suítes exercitam as migrations 0016 e 0017 com esquemas mínimos; não substituem o teste integrado de Auth, Storage, webhook e Stripe.
