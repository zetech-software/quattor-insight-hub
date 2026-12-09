# Entrega das áreas de clientes e sócios

- Clientes mantêm Calculadora, Histórico, Meus conteúdos, Regina e Perfil.
- Cada sócio usa uma conta individual do tipo Proprietário. O perfil Equipe Técnica acompanha o painel sem administrar clientes, conteúdo, permissões ou cobranças. A conta operacional de cliente segue as mesmas regras de um cliente comum; não é usado um cartão real só para demonstrar a área.
- Não substituir a conta compartilhada até os três sócios validarem o próprio acesso. Não enviar senhas ou links de primeiro acesso aos destinatários em nome do responsável. Ele faz a entrega segura individual.

## Antes de publicar

1. Confirmar acesso autorizado ao projeto Lovable e ao backend correto. Homologar com banco e Stripe isolados; preview não é prova de isolamento. Conferir a coluna `subscription_plans.payment_mode` e as demais dependências de schema no ambiente alvo.
2. Conferir se Diesel e News podem coexistir comercialmente, e qual é a regra de crédito na troca de faixa Diesel. Não ativar o novo fluxo recorrente até definir como um cliente novo recebe o primeiro acesso verificado sem perder o caminho de compra.
3. Reconciliar contratos existentes com a Stripe antes de liberar novos checkouts. O PR não reconstrói contrato que já tenha deixado de aparecer na plataforma; ajuste de preço, crédito, estorno ou cobrança real ficam fora deste rollout até aprovação.
4. Validar no sandbox: compra de cada produto, compra avulsa, coexistência, renovação, cancelamento no fim do período e acesso a conteúdo. Usar apenas arquivos fictícios até comprovar que acesso de teste não abre material real.
5. Verificar em sessões distintas: cliente acessa só seus dados; sócio individual consegue entrar após definir senha; Equipe Técnica lê sem alterar; os totais dos sócios separam contas habilitadas, clientes com acesso comercial vigente e clientes que fizeram conferências.
6. Aplicar migrations, funções e front como uma entrega coordenada. Conferir versão publicada, estado dos catálogos, resposta dos webhooks e a página Perfil antes de abrir a venda ao público. Não reaproveitar o banco em produção para rodar testes locais.

Não há alteração de catálogo, preço ou fórmula da Calculadora neste escopo.
