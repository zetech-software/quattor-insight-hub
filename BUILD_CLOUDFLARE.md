# Build no Cloudflare

Esta aplicação usa Bun 1.5.0 na raiz. O arquivo `bun.lock` é a referência para a instalação reproduzível; não utilize `npm ci` ou regenere o lockfile da raiz pelo npm.

## Verificação em ambiente isolado

Configure a versão do Bun como `1.5.0` e execute na raiz:

```sh
bun --version
bun install --frozen-lockfile --ignore-scripts
bun run build
```

No Cloudflare, use os mesmos comandos de instalação e build. Confira o diretório de saída e o tipo de aplicação no projeto antes de configurar qualquer implantação.

Forneça as variáveis de build no ambiente de destino; variáveis `VITE_*` são públicas no bundle do navegador. Configure segredos de runtime separadamente e nunca os inclua no repositório ou nas variáveis públicas. Utilize ambientes e dados de teste para validar o build; não execute migrações, testes de integração ou chamadas contra serviços de produção.

O build e a instalação acima não realizam o deploy. Valide-os no ambiente de destino sem credenciais de produção antes de integrar estas alterações.

O arquivo binário legado `bun.lockb`, quando presente, foi preservado. Confirme que a instalação com Bun 1.5.0 utiliza o lockfile textual `bun.lock`.

O lockfile contém referências ao cache de pacotes do Lovable. Confirme que os artefatos são acessíveis no ambiente externo; se não forem, regenere o lockfile com o registro apropriado em uma alteração controlada e valide a integridade antes do deploy.

A suíte SQL isolada em `tests/sql` é um projeto separado e continua utilizando seu próprio `package-lock.json` e os comandos npm descritos na documentação específica.
