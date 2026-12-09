# Qu4ttuor: roteiro de apresentação

## Antes da reunião

- Valide em uma janela separada pelo menos um login individual de sócio. Use uma sessão autorizada. Não exiba credenciais, dados de clientes ou arquivos internos durante o compartilhamento de tela.
- Abra o catálogo público (/assinatura) em outra aba. Mostre mensal, anual e o minicurso avulso de R$ 15. Não clique para comprar em produção.
- Para o painel, use filtros de período e mostre como separar contas habilitadas de uso real. Se não houver dados, explique que a plataforma ainda não foi alimentada.
- Para a Calculadora, use o cenário fictício abaixo. Mostre o cálculo e o botão **Baixar laudo em PDF**. Não salve o exemplo em produção para preencher o Histórico; se ele estiver vazio, mostre os filtros sem criar registros.
- Mostre o ambiente da Equipe Técnica e de Cliente apenas se houver sessões autorizadas previamente verificadas.

## Como contar a história

A plataforma confere o recebimento de diesel, mostra a diferença em relação à nota e gera um laudo. O painel dá aos sócios visão da operação, com acesso individual. A etapa seguinte é subir os materiais e validar a venda, do pagamento à abertura do conteúdo, em ambiente de teste.

## Depois da reunião

1. Separar a lista de minicursos, títulos, descrições, módulos e arquivos definitivos. Não criar produto duplicado na Stripe.
2. Organizar os materiais por plano já existente. Primeiro validar os arquivos fictícios num backend separado e só depois cadastrar os arquivos reais no ambiente correto.
3. Validar o minicurso avulso no sandbox até recuperar acesso com o e-mail da compra e abrir o material privado. O botão de recuperação não confirma pagamento, não dá acesso e não garante entrega de e-mail.
4. Conciliar chave e webhook Live e confirmar as regras de 101 inserções, Diesel + News e crédito na troca de faixa antes de liberar as vendas correspondentes.

## Exemplo fictício para a Calculadora

Use o caso de referência `base_25_30` dos testes, sem dados de empresa ou de cliente.

| Campo | Valor |
|---|---:|
| Volume da NF | 10.000 L |
| Peso líquido | 8.350 kg |
| Massa específica a 20 °C na NF | 840 kg/m³ |
| Temperatura da amostra | 25 °C |
| Densidade da amostra | 0,838 kg/L |
| Temperatura no caminhão | 30 °C |
| Situação da seta | 0 L |

Para o exemplo, use uma data permitida, NF fictícia e placa de teste, se a interface solicitar. O volume recebido esperado é 10.000 L; o V20 de referência é aproximadamente 9.918,64 L. O botão de PDF pode usar o cálculo atual antes de salvar.
