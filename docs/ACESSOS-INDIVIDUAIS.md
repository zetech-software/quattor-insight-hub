<!-- Entrega independente de acessos. Não aplicar junto das migrations originais do PR #6: rebasear o PR #6 sobre esta entrega antes de publicar as mudanças de cobrança. -->

# Acessos individuais da Qu4ttuor

## Preparação e entrega

1. Uma conta de proprietário já ativa e com e-mail confirmado abre **Clientes → Preparar acesso sem e-mail**.
2. Confirma por canal autorizado a identidade e reserva para a pessoa um login único no formato de e-mail. Esse login pode ser apenas um identificador interno, sem caixa postal. Verifique com quem administra o domínio que o endereço não encaminha mensagens a terceiros nem a uma caixa geral. O fluxo não envia mensagens.
3. Gera no gerenciador autorizado uma senha temporária forte, exclusiva para a conta, e a informa no formulário. O sistema não gera nem devolve a senha e não a inclui em logs ou metadados.
4. Após a confirmação de que a conta foi preparada, entrega a senha ao titular por um canal seguro aprovado, individualmente. Não publicar credenciais em grupos, documentos ou tickets.
5. A pessoa entra no endereço oficial, é encaminhada para **Definir nova senha**, e escolhe a própria senha. Antes da troca, o servidor não atribui o perfil final. A preparação e a ativação ficam registradas sem a senha em claro.

Usar **Proprietário** para cada sócio, **Equipe Técnica** para consulta do painel interno e **Cliente** para a conta operacional separada, com os dados da empresa real confirmados. Preparar login não cria plano, altera cobrança ou libera produto pago. A equipe técnica não deve usar a conta compartilhada de proprietário.

Para um login sem caixa postal, o titular não deve depender de **Esqueceu a senha?**. Em caso de perda, encaminhe a recuperação ao responsável pelo acesso, que deve confirmar a identidade antes de redefini-lo.

Este fluxo é diferente de **Convidar Cliente**, que continua enviando seu próprio e-mail de convite quando acionado. Não usar esse botão para contas cuja entrega será manual.

## Validação antes de produção

- Aplicar primeiro a migration de acessos e publicar `manage-staff`, `manage-clients`, `pet-chat`, `payments-webhook` e `provision-client` (as duas últimas só mudam a proteção de identidade), depois o front, no ambiente isolado.
- Com contas sintéticas, confirmar que a senha temporária leva obrigatoriamente à troca antes de obter acesso; só a nova senha deve funcionar após a troca.
- Validar que um sócio vê as operações administrativas, que Equipe Técnica consulta o painel sem alterar clientes, conteúdo ou assinaturas e que Cliente vê apenas seu ambiente.
- Confirmar que o processo preparado sem e-mail não dispara mensagem, que um e-mail já existente não muda de papel e que os três novos acessos estão utilizáveis antes de decidir o destino da antiga conta compartilhada.
- Se uma criação responder que a conta pode existir sem acesso, não repassar a credencial nem recriar automaticamente. Verificar a conta primeiro; nenhum perfil é concedido sem confirmação do cadastro e atualização real da senha.
