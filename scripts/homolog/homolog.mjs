// Auxiliar de homologação LOCAL (supabase start + Stripe modo de teste).
// Uso: node scripts/homolog/homolog.mjs <comando> [args]
//   LOCAL_STACK_ENV=<saida de `supabase status -o env`>  HOMOLOG_STATE=<json de usuarios sinteticos>
// Recusa rodar contra qualquer coisa que nao seja 127.0.0.1 e chave sk_test_.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { randomUUID } from "node:crypto";

const parseEnv = (p) => Object.fromEntries(readFileSync(p, "utf8").replace(/^﻿/, "").split(/\r?\n/)
  .map((l) => l.match(/^(\w+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]));
const S = parseEnv(process.env.LOCAL_STACK_ENV);
const F = parseEnv(new URL("../../supabase/functions/.env.homolog", import.meta.url));
const API = S.API_URL;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(API)) throw new Error("Somente pilha local");
if (!/^sk_test_/.test(F.STRIPE_SANDBOX_API_KEY ?? "")) throw new Error("Somente chave de teste");
const STATE = process.env.HOMOLOG_STATE;
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 1));

const j = async (r) => { const t = await r.text(); try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: t }; } };
const anon = { apikey: S.ANON_KEY, "content-type": "application/json" };
const svc = { apikey: S.SERVICE_ROLE_KEY, authorization: `Bearer ${S.SERVICE_ROLE_KEY}`, "content-type": "application/json" };
const stripe = async (path, method = "GET", form) => j(await fetch(`https://api.stripe.com/v1/${path}`, {
  method, headers: { authorization: `Bearer ${F.STRIPE_SANDBOX_API_KEY}`, "content-type": "application/x-www-form-urlencoded" },
  body: form ? new URLSearchParams(form) : undefined,
}));
const rest = async (q) => (await j(await fetch(`${API}/rest/v1/${q}`, { headers: svc }))).body;
const signIn = async (tag) => {
  const u = state[tag];
  const r = await j(await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: anon, body: JSON.stringify({ email: u.email, password: u.password }) }));
  return r.body.access_token ? r.body.access_token : (console.log("login", r.status, r.body.error_code ?? r.body.msg), null);
};
const fn = async (name, token, body) => j(await fetch(`${API}/functions/v1/${name}`, {
  method: "POST", headers: { ...anon, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
}));

const cmd = {
  async signup(tag) {
    const email = `${tag}.${Date.now()}@homolog.test`;
    const password = `Homolog-${randomUUID()}-9`;
    const r = await j(await fetch(`${API}/auth/v1/signup`, { method: "POST", headers: anon, body: JSON.stringify({ email, password, data: { full_name: `Cliente sintetico ${tag}` } }) }));
    const id = r.body.id ?? r.body.user?.id;
    state[tag] = { email, password, id }; save();
    console.log("signup", r.status, "uid", id, "confirmado:", !!(r.body.email_confirmed_at ?? r.body.user?.email_confirmed_at));
    console.log("login antes de confirmar:", (await signIn(tag)) ? "PERMITIDO" : "negado");
    // Confirmação pelo e-mail capturado no Mailpit local.
    const list = await j(await fetch(`${S.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent("to:" + email)}`));
    const msg = list.body.messages?.[0];
    if (!msg) return console.log("e-mail de confirmação: NÃO encontrado");
    const full = await j(await fetch(`${S.MAILPIT_URL}/api/v1/message/${msg.ID}`));
    const link = (full.body.Text ?? "").match(/https?:\/\/\S*verify\S*/)?.[0];
    console.log("e-mail de confirmação recebido:", msg.Subject, "| link:", !!link);
    if (link) await fetch(link.replace(/&amp;/g, "&"), { redirect: "manual" });
    const roles = await rest(`user_roles?user_id=eq.${id}&select=role`);
    const prof = await rest(`profiles?user_id=eq.${id}&select=is_active`);
    console.log("papéis:", roles.map((x) => x.role).join(",") || "(nenhum)", "| perfil ativo:", prof[0]?.is_active);
    console.log("login após confirmar:", (await signIn(tag)) ? "ok" : "negado");
  },
  async unconfirmed(tag) {
    const email = `${tag}.${Date.now()}@homolog.test`;
    const password = `Homolog-${randomUUID()}-9`;
    const r = await j(await fetch(`${API}/auth/v1/admin/users`, { method: "POST", headers: svc, body: JSON.stringify({ email, password, email_confirm: false }) }));
    state[tag] = { email, password, id: r.body.id }; save();
    console.log("usuário sem confirmação", r.status, "confirmado:", !!r.body.email_confirmed_at);
  },
  async setActive(tag, value) {
    const r = await j(await fetch(`${API}/rest/v1/profiles?user_id=eq.${state[tag].id}`, { method: "PATCH", headers: { ...svc, prefer: "return=representation" }, body: JSON.stringify({ is_active: value === "true" }) }));
    console.log("perfil is_active", r.status, JSON.stringify(r.body?.[0]?.is_active));
  },
  async checkout(tag, plan, extra) {
    const token = tag === "-" ? null : await signIn(tag);
    const body = { planCode: plan, returnUrl: "http://localhost:8080/conta", requestId: randomUUID(), hosted: true };
    if (extra === "evil-return") body.returnUrl = "https://evil.example/x";
    const r = await fn("create-checkout", token, body);
    console.log("create-checkout", plan, r.status, r.body.checkoutUrl ? "URL de checkout gerada" : JSON.stringify(r.body));
    if (r.body.checkoutUrl) { state[tag].lastCheckout = r.body.checkoutUrl; save(); console.log(r.body.checkoutUrl); }
  },
  async portal(tag) {
    const r = await fn("create-portal-session", await signIn(tag), { returnUrl: "http://localhost:8080/conta" });
    console.log("portal", r.status, r.body.portalUrl ? "URL do portal gerada" : JSON.stringify(r.body));
    if (r.body.portalUrl) console.log(r.body.portalUrl);
  },
  async status(tag) {
    const id = state[tag].id;
    const c = await rest(`stripe_contracts?user_id=eq.${id}&select=plan_code,mode,status,cancel_at_period_end,access_until,object_id,environment`);
    console.log("contratos:", JSON.stringify(c));
    const ev = await rest(`payment_events?select=event_id,event_type,status,attempts,error&order=created_at.desc&limit=12`);
    console.log("eventos recentes:", JSON.stringify(ev));
  },
  async access(tag) {
    const token = await signIn(tag);
    for (const p of ["diesel", "news", "course"]) {
      const r = await j(await fetch(`${API}/rest/v1/rpc/has_product_access`, { method: "POST", headers: { ...anon, authorization: `Bearer ${token}` }, body: JSON.stringify({ p_product: p }) }));
      console.log("acesso", p, r.status, JSON.stringify(r.body));
    }
  },
  // Assinatura criada direto na API de teste, com os mesmos metadados que o create-checkout grava.
  // card: pm_card_visa (aprovado) | pm_card_chargeCustomerFail (anexa, mas a cobrança é recusada)
  async sub(tag, plan, card = "pm_card_visa", clock = "noclock") {
    const u = state[tag];
    const [p] = await rest(`subscription_plans?environment=eq.test&code=eq.${plan}&select=stripe_price_id`);
    let clockId;
    if (clock === "clock") {
      const c = await stripe("test_helpers/test_clocks", "POST", { frozen_time: String(Math.floor(Date.now() / 1000)), name: `homolog-${tag}` });
      clockId = c.body.id; u.clock = clockId;
    }
    const cus = await stripe("customers", "POST", { email: u.email, ...(clockId ? { test_clock: clockId } : {}) });
    const pm = await stripe(`payment_methods/${card}/attach`, "POST", { customer: cus.body.id });
    const pmId = pm.body.id ?? card;
    await stripe(`customers/${cus.body.id}`, "POST", { "invoice_settings[default_payment_method]": pmId });
    const s = await stripe("subscriptions", "POST", {
      customer: cus.body.id, "items[0][price]": p.stripe_price_id,
      "metadata[integration]": "quattor", "metadata[planCode]": plan, "metadata[userId]": u.id,
      payment_behavior: "allow_incomplete",
    });
    u.sub = s.body.id; u.customer = cus.body.id; save();
    console.log("assinatura", s.status, s.body.id, "status:", s.body.status, clockId ? `relógio ${clockId}` : "");
  },
  async advance(tag, days) {
    const u = state[tag];
    const c = await stripe(`test_helpers/test_clocks/${u.clock}`);
    const to = c.body.frozen_time + Number(days) * 86400;
    const r = await stripe(`test_helpers/test_clocks/${u.clock}/advance`, "POST", { frozen_time: String(to) });
    console.log("relógio avançado", r.status, r.body.status);
  },
  async events(type, n = "5") {
    const r = await stripe(`events?limit=${n}${type !== "-" ? `&type=${type}` : ""}`);
    for (const e of r.body.data ?? []) console.log(e.id, e.type, new Date(e.created * 1000).toISOString(), e.data.object.id);
  },
  async stripe(path, method, ...kv) {
    const form = kv.length ? Object.fromEntries(kv.map((s) => s.split("="))) : undefined;
    const r = await stripe(path, method ?? "GET", form);
    console.log(r.status, JSON.stringify(r.body).slice(0, 1500));
  },
  async sql() { console.log("use docker exec psql"); },
};
const [c, ...a] = process.argv.slice(2);
await cmd[c](...a);
