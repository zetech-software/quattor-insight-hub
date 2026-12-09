# Indicadores do Painel dos Sócios

- **Contas habilitadas:** perfis com papel de cliente, sem papel interno, cuja conta está habilitada. Não mede uso nem cobrança.
- **Acesso comercial vigente:** clientes habilitados com um contrato recorrente da Stripe vigente em produção ou acesso avulso ainda válido em produção. Uma conta é contada uma única vez no total, mas pode aparecer em vários produtos. O indicador não confirma pagamento da última fatura nem representa receita recebida. Concessões manuais, ambiente de teste, acesso expirado e contas da equipe ficam de fora.
- **Uso:** clientes distintos e conferências gravadas no período selecionado (7, 30 ou 90 dias corridos, incluindo hoje). O período usa a data de registro em horário de Brasília, e não a data informada na nota fiscal.

O painel usa exclusivamente o agregado `admin_dashboard_stats`, com as políticas de leitura existentes e uma checagem de conta interna habilitada. O navegador não precisa baixar todas as conferências, clientes ou assinaturas. O gráfico, a atividade e os totais de uso mudam com o período; os indicadores de conta e de acesso comercial mostram a posição atual. Quando há falha de consulta, o painel oferece nova tentativa em vez de mostrar zeros.

Aplicar a migração de agregados junto da publicação do painel. Para testar as regras sem dados reais, execute `tests/sql/admin_dashboard_aggregates.sql` em um banco PostgreSQL descartável ou rode os testes de interface no Vitest.
