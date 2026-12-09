# Conteúdos pagos: teste e produção

O ambiente do material é gravado no banco, em `content_items.environment`. Materiais que já existem e novos cadastros no painel atual ficam em `production` por padrão. Em homologação, cadastre somente materiais fictícios e indique explicitamente `test` no registro do material. Use arquivos e caminhos distintos para teste e produção.

O cliente só pode listar o material ou obter acesso a um arquivo privado se o contrato ativo ou o acesso avulso vigente corresponder ao seu usuário, ao código do plano e ao ambiente do material. Contratos recorrentes também precisam de um plano do tipo assinatura no catálogo do mesmo ambiente, mesmo que o plano não seja mais vendido. Contratos antigos sem ambiente verificável não liberam material: se houver contratos válidos assim, reconcilie-os com a Stripe antes de publicar. Não converta permissões de teste em produção.

As permissões da equipe para listar e editar materiais não mudam. Para materiais pagos, prefira o bucket privado `paid-content`; um link externo aberto ao público não se torna privado por ser cadastrado no painel. A política vale para novas emissões de links assinados do bucket. Links já emitidos expiram pelo prazo que receberam (o aplicativo solicita 10 minutos).

Antes da publicação, confira se o bucket `paid-content` está privado e se o banco destino já tem `subscription_plans.payment_mode`, dependência anterior à migração de conteúdos. Use somente materiais fictícios enquanto não houver validação com contas separadas de homologação e produção.

A regressão SQL em `tests/sql/paid_content_environments.sql` usa apenas registros fictícios. Rode-a exclusivamente em um PostgreSQL descartável e vazio, como administrador da instância local:

```sh
psql -X --host=127.0.0.1 -v ON_ERROR_STOP=1 -d qu4ttuor_sql_test -f tests/sql/paid_content_environments.sql
```

O teste simula os papéis e a solicitação de autenticação no PostgreSQL. Ele não acessa a Stripe, o Lovable, o Supabase de produção nem chama a API de Storage.
