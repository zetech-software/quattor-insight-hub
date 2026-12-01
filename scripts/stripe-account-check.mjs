// Verificacao SOMENTE LEITURA da conta Stripe da Qu4ttuor.
// Usa exclusivamente GET. Nao cria, altera nem remove nada na Stripe.
//
// Uso:
//   STRIPE_RO_KEY=rk_live_... node scripts/stripe-account-check.mjs            (conta de producao)
//   STRIPE_RO_KEY=rk_test_...  node scripts/stripe-account-check.mjs            (conta de teste)
//
// Aceita apenas chave RESTRITA de leitura (rk_). Para cria-la: Dashboard da Stripe ->
// Developers -> API keys -> "Create restricted key" -> nenhum acesso de escrita
// (Read only para Account, Balance, Customers, Prices, Products, Webhooks).
// O relatorio oculta numeros de documento, conta bancaria e fim de chave.

const key = process.env.STRIPE_RO_KEY ?? '';
const mode = process.env.STRIPE_RO_KEY?.startsWith('rk_test_') ? 'test' : 'live';
if (!key.startsWith('rk_')) {
  console.error('Informe STRIPE_RO_KEY com uma chave restrita de leitura (rk_test_... ou rk_live_...).');
  process.exit(2);
}
const API = 'https://api.stripe.com';
const headers = { Authorization: `Bearer ${key}`, 'Stripe-Version': '2026-03-25.dahlia' };

async function get(path) {
  const res = await fetch(API + path, { headers });
  const body = await res.json();
  if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}: ${body.error?.message ?? 'erro'}`);
  return body;
}
const maskTail = (v, keep = 4) => (typeof v === 'string' && v.length > keep ? v.slice(-keep).padStart(v.length, '*') : v);
const yesNo = (v) => (v === true ? 'SIM' : v === false ? 'NAO' : 'nao informado');
const out = [];
const say = (s = '') => out.push(s);

try {
  const acct = await get('/v1/account');
  say(`# Conta Stripe - verificacao somente leitura (${mode})`);
  say(`Conta: ${acct.id}  |  Pais: ${acct.country}  |  Nome: ${acct.business_profile?.name ?? acct.settings?.dashboard?.display_name ?? '-'}`);
  say('');
  say('## Habilitacao');
  say(`- Receber pagamentos (charges_enabled): ${yesNo(acct.charges_enabled)}`);
  say(`- Realizar repasses (payouts_enabled): ${yesNo(acct.payouts_enabled)}`);
  if (acct.charges_enabled === false) say(`  motivo: ${acct.requirements?.disabled_reason ?? 'nao informado'}`);
  if (acct.payouts_enabled === false) say(`  motivo: ${acct.requirements?.disabled_reason ?? 'nao informado'}`);
  say(`- Detalhes da empresa completos: ${yesNo(acct.details_submitted)}`);
  say('');

  say('## Exigencias pendentes (verification / KYC)');
  const groups = acct.requirements ?? {};
  for (const g of ['currently_due', 'past_due', 'pending_verification', 'eventually_due']) {
    say(`- ${g}: ${groups[g]?.length ? groups[g].join(', ') : 'nenhuma'}`);
  }
  say('');

  say('## Empresa (business_type / perfil)');
  say(`- Tipo: ${acct.business_type ?? '-'}  |  Moeda padrão: ${acct.default_currency ?? '-'}`);
  say(`- CNPJ/ID fiscal da empresa: ${maskTail(acct.company?.tax_id ?? acct.company?.tax_id_registrar ?? 'nao informado', 2)}`);
  say(`- Nome legal: ${acct.company?.name ?? '-'}  |  Endereço completo: ${yesNo(!!acct.company?.address?.postal_code)}`);
  say(`- Telefone: ${acct.company?.phone ? maskTail(acct.company.phone) : '-'}  |  Site: ${acct.business_profile?.url ?? '-'}`);
  say(`- MCC (ramo): ${acct.business_profile?.mcc ?? '-'}  |  E-mail: ${acct.email ?? '-'}`);
  say('');

  say('## Socios / pessoas (verificacao de identidade)');
  const persons = await get('/v1/persons?limit=20');
  for (const p of persons.data) {
    const v = p.verification ?? {};
    say(`- ${p.relationship?.title ?? 'pessoa'} ${p.relationship?.representative ? '(representante)' : ''} ${p.relationship?.owner ? '(socio)' : ''}: status=${v.status ?? '-'} `
      + `| documento exigido: ${(p.requirements?.currently_due ?? []).join(', ') || 'nenhum'} `
      + `| atrasado: ${(p.requirements?.past_due ?? []).join(', ') || 'nenhum'}`);
  }
  say(`- Total de pessoas cadastradas: ${persons.data.length}`);
  say('');

  say('## Conta bancaria para repasse');
  const bank = acct.external_accounts?.data ?? [];
  for (const b of bank) {
    say(`- ${b.bank_name ?? b.object} ${b.country ?? ''} moeda=${b.currency} ag=${maskTail(b.routing_number ?? '-', 2)} conta=${maskTail(b.last4 ?? '-', 0)} nome=${b.account_holder_name ?? '-'} `
      + `| titular: ${b.account_holder_type ?? '-'} | status: ${b.status ?? '-'}`);
  }
  if (!bank.length) say('- Nenhuma conta bancaria cadastrada.');
  say(`- Agenda de repasse: ${acct.settings?.payouts?.schedule?.interval ?? '-'}  |  metodo: ${acct.settings?.payouts?.method ?? '-'}`);
  say('');

  say('## Produtos e precos');
  const prices = await get('/v1/prices?limit=100&expand[]=data.product');
  say(`- Precos: ${prices.data.length}`);
  for (const p of prices.data) {
    const product = typeof p.product === 'object' ? p.product.name : p.product;
    say(`  ${p.active ? 'ativo' : 'inativo'}  ${(p.unit_amount / 100).toFixed(2).toUpperCase()} ${p.currency.toUpperCase()}  `
      + `${p.type}${p.recurring ? '/' + p.recurring.interval : ''}  ${product}  ${p.id}`);
  }
  say('');

  say('## Metodos de pagamento e cobranca');
  say(`- Cartao: ${yesNo(acct.capabilities?.transfers !== false && acct.charges_enabled !== undefined ? acct.charges_enabled : undefined)} (charges_enabled)`);
  say(`- Capabilities: ${JSON.stringify(acct.capabilities ?? {})}`);
  say(`- Branding/apresentacao: ${acct.settings?.branding?.icon ?? '-'}`);
  say(`- Wallets (carteiras): ${JSON.stringify(acct.settings?.payments?.wallet ?? {})}`);
  say(`- Checkout: ${JSON.stringify(acct.settings?.payments?.checkout ?? {})}`);
  say('');

  say('## Webhooks');
  const eps = await get('/v1/webhook_endpoints?limit=20');
  for (const e of eps.data) {
    say(`- ${e.status}  ${e.url.replace(/\?.*$/, '?...')}  eventos=${e.enabled_events?.length ?? 0}  criado=${new Date(e.created * 1000).toISOString().slice(0, 10)}  ${e.id}`);
  }
  if (!eps.data.length) say('- Nenhum endpoint de webhook.');
  say('');

  say('## Observacoes');
  if (acct.requirements?.currently_due?.length || acct.requirements?.past_due?.length) {
    say('- Ha exigencias abertas: a conta NAO esta regularizada ate serem resolvidas.');
  } else if (acct.charges_enabled && acct.payouts_enabled) {
    say('- Nenhuma exigencia aberta e pagamentos e repasses habilitados.');
  } else {
    say('- Sem exigencias abertas, mas pagamentos ou repasses nao aparecem habilitados.');
  }
  console.log(out.join('\n'));
} catch (e) {
  console.error('Falha na verificacao:', e.message);
  process.exit(1);
}
