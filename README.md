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

Prefer working locally? You need Node.js 22 and npm.

```sh
git clone <this-repository-url>
cd <repository-name>
npm ci
npm run dev
```

| Comando | O que faz |
|---|---|
| `npm test` | Testes unitários e de banco (PostgreSQL em memória com a cadeia de migrations) |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm run build` | Build de produção |

## Documentação técnica

- `docs/CONSOLIDACAO.md` — composição da branch de consolidação, migrations, funções, variáveis e decisões comerciais pendentes
- `docs/COBRANCA-TRAVAS.md` — travas de cobrança, webhooks e roteiro de homologação
- `docs/CONTROLE-INSERCOES-DIESEL.md` — regras da franquia mensal
- `docs/SECURITY-HARDENING.md` — correções de segurança
- `.env.example` — variáveis públicas e lista das variáveis de servidor
