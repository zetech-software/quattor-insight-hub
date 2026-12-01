// Valida se uma chave restrita da Stripe tem EXATAMENTE as permissões que o Quattor usa.
// Uso: node scripts/deploy/verify-restricted-key.mjs <arquivo .env> [NOME_DA_VARIAVEL] [price_id]
//   padrão: STRIPE_RESTRICTED_TEST_KEY e o preço de teste do minicurso.
// A chave é lida do arquivo e nunca é impressa. Só aceita rk_test_ (modo de teste).
// Operações positivas criam apenas uma sessão de Checkout de teste (expirada em seguida) e
// uma sessão do portal de teste; as negativas são somente leitura.
import { readFileSync } from "node:fs";

const [file, varName = "STRIPE_RESTRICTED_TEST_KEY", priceId = "price_1UhriiC9Hplquc9GkXSdJSPG"] = process.argv.slice(2);
const env = Object.fromEntries(readFileSync(file, "utf8").replace(/^﻿/, "").split(/\r?\n/)
  .map((l) => l.match(/^(\w+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]));
const key = env[varName] ?? "";
if (!/^rk_test_/.test(key)) { console.error(`${varName} ausente ou não é rk_test_ (a validação roda só em modo de teste).`); process.exit(2); }

const api = async (method, path, form) => {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method, headers: { authorization: `Bearer ${key}`, "content-type": "application/x-www-form-urlencoded" },
    body: form ? new URLSearchParams(form) : undefined,
  });
  return { status: r.status, body: await r.json() };
};
const results = [];
const check = (name, ok, detail) => results.push({ name, ok, detail });

// --- Permissões NECESSÁRIAS (devem funcionar) ---
const price = await api("GET", `prices/${priceId}`);
check("Prices: leitura (create-checkout confere o preço)", price.status === 200, price.status);

const cs = await api("POST", "checkout/sessions", { mode: "payment", "line_items[0][price]": priceId, "line_items[0][quantity]": "1", success_url: "https://example.com/ok", cancel_url: "https://example.com/x" });
check("Checkout Sessions: criar", cs.status === 200, cs.status);
if (cs.body.id) {
  const rd = await api("GET", `checkout/sessions/${cs.body.id}?expand[]=line_items`);
  check("Checkout Sessions: ler com itens (webhook/reconciliação)", rd.status === 200, rd.status);
  await api("POST", `checkout/sessions/${cs.body.id}/expire`);
}
const lst = await api("GET", "checkout/sessions?limit=1&payment_intent=pi_inexistente");
check("Checkout Sessions: listar por payment_intent (estorno)", lst.status === 200, lst.status);

const subs = await api("GET", "subscriptions?limit=1&status=all");
check("Subscriptions: leitura (reconciliação)", subs.status === 200, subs.status);
const sub = subs.body.data?.[0];
if (sub) {
  const one = await api("GET", `subscriptions/${sub.id}?expand[]=latest_invoice`);
  check("Subscriptions + Invoices: ler com latest_invoice", one.status === 200, one.status);
  const portal = await api("POST", "billing_portal/sessions", { customer: sub.customer, return_url: "https://example.com/conta" });
  check("Customer portal: criar sessão", portal.status === 200, portal.status);
} else {
  check("Subscriptions + Invoices / Customer portal", false, "sem assinatura de teste para testar");
}

// --- Permissões que NÃO devem existir (somente leitura; esperado 403) ---
for (const [name, path] of [["Customers", "customers?limit=1"], ["Charges", "charges?limit=1"], ["Refunds", "refunds?limit=1"],
  ["Balance", "balance"], ["Payouts", "payouts?limit=1"]]) {
  const r = await api("GET", path);
  check(`Sem acesso a ${name}`, r.status === 403 || r.status === 401, r.status === 200 ? "PERMISSÃO EXCESSIVA" : r.status);
}

for (const r of results) console.log(`${r.ok ? "OK  " : "FALHA"} ${r.name} (${r.detail})`);
const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `\n${failed.length} verificação(ões) falharam.` : "\nChave com permissões mínimas e suficientes.");
process.exit(failed.length ? 1 : 0);
