# Contratos recorrentes da Qu4ttuor

## Comportamento do rascunho

- A Calculadora Diesel aceita uma assinatura vigente por cliente e ambiente. A Biblioteca News é uma assinatura independente. Encerrar a renovação de uma não encerra a outra. O minicurso avulso segue em `one_time_access`.
- O Checkout de recorrência exige conta de cliente ativa com e-mail confirmado. A página de planos permanece pública e compra avulsa continua sem exigir login. Para vender uma primeira assinatura a novos clientes, é necessário validar o fluxo de convite/primeiro acesso com a equipe comercial antes de publicar. O rascunho não habilita cadastro público.
- Troca de faixa Diesel antes do fim da assinatura permanece bloqueada sem cobrar nem encerrar antecipadamente. Os sócios precisam aprovar se uma troca será agendada ou imediata e se há proporcionalidade, crédito ou restituição. Cancelamento normal só interrompe a renovação.
- O servidor vincula o Checkout ao usuário confirmado. A reserva impede outra sessão na mesma família e no mesmo ambiente enquanto o pagamento estiver em andamento. Só a confirmação de pagamento provisionada ou o aviso assinado de sessão expirada libera a reserva; passar do horário de expiração na tela não prova que não houve pagamento.
- O endpoint de cancelamento recebe o UUID interno da assinatura e verifica a conta atual. Identificador Stripe e ambiente vêm do banco, não do navegador.

## Antes de considerar publicação

1. Confirmar com os sócios que Diesel e News podem coexistir. Manter o catálogo já cadastrado; não criar novos produtos para corrigir identidade de contrato.
2. Reconciliar os contratos Stripe existentes por cliente, produto, ambiente, status e identificador de assinatura. A migração conserva os registros existentes, inclusive ambiente desconhecido; não recupera automaticamente um contrato que já foi sobrescrito. Levantar também sessões recorrentes abertas antes da mudança, especialmente as não ligadas a um usuário.
3. Validar as migrações antes das funções e publicar Perfil e funções como conjunto: Perfil anterior presume uma única assinatura, e as funções novas dependem das migrações de contratos e convites da equipe. Em caso de retorno, não restaurar a restrição de uma linha por cliente enquanto houver contratos coexistentes.
4. Validar as assinaturas dos avisos Stripe para cada ambiente e garantir entrega de `checkout.session.expired` e dos eventos existentes. Homologar compra e cancelamento independentes, vencimento, renovação, recusa sem login, duas tentativas simultâneas e uma sessão que expira. Confirmar que um pagamento de teste não abre conteúdo de produção. Não usar material real nem cobranças reais na homologação.
5. Em caso de falha ao gerar sessão, se uma reserva ficar retida, verificar na Stripe se a solicitação idempotente resultou em uma sessão aberta, concluída ou expirada e conferir os avisos. Só liberar manualmente após reconciliação comprovada. Não apagar reservas por idade e não criar uma cobrança substituta sem confirmação.

Os testes locais simulam serviços externos. Eles não confirmam credenciais, webhooks implantados, acessos privados, versões publicadas ou cobranças reais.
