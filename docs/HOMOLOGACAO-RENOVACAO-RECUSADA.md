# Homologação de renovação recusada

Regra comercial registrada em 02/12: a renovação recusada não tem carência adicional na plataforma. Ao receber o evento de fatura da Stripe, o webhook consulta o contrato atual. `past_due` deixa de contar como acesso pago. Quando a Stripe confirma a recuperação e o contrato volta a `active`, o acesso pago volta. Isso não cancela o contrato na Stripe nem desliga as novas tentativas de cobrança. O cancelamento voluntário continua preservando o acesso até o fim do período pago.

A atualização é limitada ao mesmo identificador de contrato e ambiente. Compras avulsas não são alteradas. Não há mudanças no catálogo, nos preços, nas contas ou nas regras de quota e troca de faixa.

## Antes de liberar

- Usar banco, arquivos e sandbox isolados. Confirmar a chave de teste e que a chave usada pelo webhook pode ler assinaturas.
- Verificar inscrição do endpoint em `invoice.payment_failed`, `invoice.paid` e eventos de assinatura já usados. Conferir o ambiente das assinaturas legadas: um registro com ambiente incorreto ou sem ambiente não deve ser alterado automaticamente.
- Com uma assinatura sandbox já paga, simular a próxima fatura recusada. Conferir estado da Stripe, linha da assinatura, início/fim do período, conteúdo pago e o fluxo que o cliente utiliza na Calculadora. Um status alterado no banco não prova sozinho bloqueio em todas as rotas. Se qualquer acesso continuar disponível incorretamente, não liberar.
- Recuperar a fatura e confirmar que apenas o mesmo contrato retorna a ativo. Reenviar a falha antiga após a recuperação e confirmar que o acesso permanece. Validar cancelamento agendado até o fim do período pago e não alterar outro plano.
- Conferir que não há cobrança, segredo ou evento Live nos testes. Manter a venda desativada até esta verificação integrada.

Verificação local em Node 24: `node --test tests/stripe-renewal.test.mjs`. A suíte usa respostas sintéticas para Stripe e banco; não substitui assinatura real do webhook ou teste de acesso no Supabase isolado.

## Ordem da entrega e checagem do contrato
- Aplicar migration 0019 antes de implantar a nova versão de `payments-webhook`, `provision-client` e `cancel-subscription`. Regenerar tipos pelo Lovable; não editar o arquivo gerado à mão.
- Após uma recusa, o cliente perde o acesso pago; a família continua reservada enquanto o contrato antigo for recuperável. Testar que a recusa bloqueia uma nova sessão da mesma família, a recuperação reativa o acesso e a baixa definitiva libera uma nova contratação.
- Antes de publicar, reconciliar contratos existentes por ID/ambiente; não rodar teste de cobrança no banco publicado.
