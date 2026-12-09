# Qu4ttuor: interface e indicadores

Esta entrega não depende das novas contas. Não altera contas e papéis, catálogo, preços, fórmulas, regras de assinatura, cancelamento, webhook ou concessão de conteúdo.

- Painel dos Sócios: diferencia conta habilitada, acesso comercial vigente e uso da calculadora. O banco devolve dados agregados (7, 30 ou 90 dias, horário de Brasília). A consulta usa as permissões existentes, sem elevar o acesso de nenhum perfil.
- Catálogo: distingue indisponibilidade de catálogo vazio, oferece nova tentativa e exibe pagamento único sem sufixo mensal. O retorno do checkout não afirma que houve pagamento, estorno ou disparo de e-mail.
- Leitura pública: valida o método e o ambiente sem devolver identificadores da Stripe. Endereços atuais do catálogo e os preços existentes permanecem os mesmos.

## Estado da primeira entrega

- O PR #8 entrou na `main`. O Lovable registrou o trabalho de banco no commit `11acc8f`. Os arquivos de histórico `0013` e `0014` têm SQL idêntico; preserve ambos e o journal. Não reaplique nenhum deles só para reconciliar o GitHub com o Lovable.
- Na página pública de planos, foi conferido **R$ 15,00 em pagamento único** para o minicurso. Isso confirma a exibição do catálogo, não o checkout nem a entrega de conteúdo.
- Falta validar painel e histórico com sessão autorizada. Um commit ou uma prévia não comprova que as funções de banco respondem no site publicado.

## Validação no site publicado

1. No Painel dos Sócios, alterne entre 7, 30 e 90 dias. Abra o detalhamento de clientes com conferências e confira se ele respeita o período. Se a consulta falhar, registre o erro sem interpretar a falha como zero.
2. No histórico do cliente, busque uma nota ou placa existente. Confira se a lista e o resumo usam o mesmo filtro. Se houver registros suficientes, confira a página seguinte. Abra um laudo já existente.
3. Use apenas contas autorizadas e registros existentes. Informe o que passou, falhou ou não pôde ser verificado. Esta conferência não pede nova publicação, migration, compras, alteração de dados, credenciais ou mudanças na Stripe.

Verificação SQL em ambiente local descartável: `npm ci --prefix tests/sql` e `npm test --prefix tests/sql`. Essa suíte usa banco em memória e dados sintéticos; não substitui a validação autenticada.

## Como evitar retrabalho entre GitHub e Lovable

- Comece pelo SHA atual da `main` e compare o escopo com os commits recentes do Lovable antes de editar. Use uma única frente de edição por tarefa. Se alguém já estiver alterando os mesmos arquivos no Lovable, não refaça a mudança em paralelo no GitHub.
- Use PRs para alterações de código feitas no GitHub e confira o diff contra a `main` novamente antes de integrar. O Lovable fica responsável pela aplicação no Cloud e pela publicação. Registre separadamente o SHA integrado, a confirmação da alteração no Cloud e o que foi observado no site publicado.
- Antes de qualquer nova migration, confira o journal, o conteúdo SQL e o estado no Cloud. Se a mudança já existir ou se o registro estiver ambíguo, pare nessa etapa e confirme o estado em leitura; não crie outra migration, não reaplique e não reescreva o histórico para forçar a sincronização.
- Não edite manualmente `src/integrations/supabase/types.ts` para compensar tipos omitidos na geração. Use `src/lib/databaseClient.ts` para os tipos complementares das funções de painel e histórico.
- Stripe e contas seguem em frentes separadas. Não incorpore os PRs #9 e #10 nem alterações de cobrança nessa validação.

## Complemento: conferência e histórico

- O resultado da calculadora mostra o volume da nota, o corrigido a 20 °C, o atestado e a diferença frente à nota. O PDF e o Excel ficam no próprio resultado. Não há mudança de fórmula.
- O histórico consulta apenas os registros da conta, com 25 por página. Busca e resumo usam o mesmo filtro, incluindo data, nota, placa e município. O CSV percorre todas as páginas do filtro; não se limita à página aberta.
- O indicador de clientes com conferências abre uma lista de 20 por página usando o mesmo período e horário de referência.

