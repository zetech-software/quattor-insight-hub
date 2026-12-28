# Quattor Insights Platform

Olá, tudo bem? Precisamos desenvolver um sistema integrado à consultoria da Quattor. Eu vou te mandar o design system do site deles com as logos anexas, mas é fundamental que esse sistema seja possível de rodar a planilha base, então de uma forma mais user friendly, né, pensando em user experience e pensando também num design atrativo, a planilha que eu vou anexar aqui. O sistema deve reproduzir na íntegra todas as funcionalidades da planilha de Excel e não pode ter nada quebrado, nenhuma linha que não funcione ou algo do tipo. Ele tem que necessariamente respeitar todas as formulações da planilha, ok? Outro ponto importantíssimo: é, haverá dois tipos de dashboards diferentes. Um dashboard do cliente da Quattor pra ele rodar essa planilha e um outro cliente da Quatto-- e um outro dashboard dos integrantes da Quattor enquanto sócios pra que eles consigam ter um acesso amplo de quantos clientes estão usando as planilhas, né, estão rodando as pesquisas, clientes ativos e tudo mais, porque eles vão vender isso como um SaaS, tá certo? É, se você precisar de mais alguma informação adicional, me solicite por aqui e eu já vou anexar todos os arquivos correspondentes. O site para usar como design system é https://qu4ttuorconsultoria.com.br/

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://quattor-insight-hub.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/4696ebd9-d768-4516-9bd2-72bd001fdf17).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? Use Bun 1.5.0 for the root application (see [build instructions](./BUILD_CLOUDFLARE.md)). The isolated SQL test suite still uses Node.js and npm [installed with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
bun install --frozen-lockfile --ignore-scripts
bun run dev
```
