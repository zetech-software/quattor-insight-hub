# Qu4ttuor: interface e indicadores

Esta entrega não depende das novas contas. Não altera contas e papéis, catálogo, preços, fórmulas, regras de assinatura, cancelamento, webhook ou concessão de conteúdo.

- Painel dos Sócios: diferencia conta habilitada, acesso comercial vigente e uso da calculadora. O banco devolve dados agregados (7, 30 ou 90 dias, horário de Brasília). A consulta usa as permissões existentes, sem elevar o acesso de nenhum perfil.
- Catálogo: distingue indisponibilidade de catálogo vazio, oferece nova tentativa e exibe pagamento único sem sufixo mensal. O retorno do checkout não afirma que houve pagamento, estorno ou disparo de e-mail.
- Leitura pública: valida o método e o ambiente sem devolver identificadores da Stripe. Endereços atuais do catálogo e os preços existentes permanecem os mesmos.

## Verificação e ordem de aplicação

1. Confirmar que o backend alvo tem as colunas já utilizadas pela aplicação nos planos e assinaturas (incluindo `payment_mode`); usar ambiente isolado no teste com Auth.
2. Aplicar a migration de indicadores antes de publicar o front. Publicar também a atualização de `public-plans`. O painel deve continuar apresentando erro recuperável caso a consulta esteja indisponível, sem transformar indisponibilidade em zeros.
3. Conferir os três períodos no Painel dos Sócios e, no ambiente do cliente, a calculadora e o catálogo. Não executar compras reais.
4. Os PRs anteriores continuam como rascunhos separados. Se esta entrega for adotada, atualizar a numeração e histórico das migrations nos outros rascunhos antes de aplicá-los.

Verificação SQL isolada: `npm ci --prefix tests/sql` e `npm test --prefix tests/sql`. A suíte usa banco em memória e dados sintéticos.
