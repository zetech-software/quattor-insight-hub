import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const nativeRequire = createRequire(import.meta.url);
function render(page, { search = "", session = null, role = null, loading = false } = {}) {
  const source = readFileSync(new URL(`../src/pages/${page}.tsx`, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  }, reportDiagnostics: true });
  assert.deepEqual(code.diagnostics, []);
  const passthrough = ({ children }) => React.createElement("div", null, children);
  const button = ({ children, asChild, type }) => asChild ? children : React.createElement("button", { type }, children);
  const dependencies = {
    "react-router-dom": {
      Link: ({ children, to }) => React.createElement("a", { href: to }, children),
      Navigate: ({ to }) => React.createElement("a", { href: to }, "redirect"),
      useLocation: () => ({ search }),
      useNavigate: () => () => {},
      useSearchParams: () => [new URLSearchParams(search)],
    },
    "@/components/ui/card": new Proxy({}, { get: () => passthrough }),
    "@/components/ui/button": { Button: button },
    "@/components/ui/input": { Input: (p) => React.createElement("input", { type: p.type, id: p.id }) },
    "@/components/ui/label": { Label: ({ children }) => React.createElement("label", null, children) },
    "@/components/ui/badge": { Badge: passthrough },
    "lucide-react": new Proxy({}, { get: () => passthrough }),
    "@/assets/qu4ttuor-logo.svg": { default: "/qu4_logo.svg" },
    "@/hooks/useAuth": { useAuth: () => ({ session, role, loading }) },
    "@/hooks/use-toast": { toast() {} },
    "@/lib/subscriptionPlans": { isSinglePurchase: () => false },
    "@/integrations/supabase/client": { supabase: {} },
  };
  const exports = {};
  vm.runInNewContext(code.outputText, { exports, URLSearchParams, require: (id) => dependencies[id] ?? nativeRequire(id) });
  return renderToStaticMarkup(React.createElement(exports.default));
}

test("retorno do checkout não dá acesso e oferece recuperação a quem está sem sessão", () => {
  const html = render("Assinatura", { search: "?checkout=sucesso" });
  assert.match(html, /Aguardando a confirmação do pagamento/);
  assert.match(html, /retorno do checkout ainda não confirma a compra/);
  assert.match(html, /href="\/login\?acesso=compra"/);
  assert.doesNotMatch(html, /href="\/conteudos"/);
});

test("cliente autenticado vê o conteúdo; cancelamento e carregamento não exibem recuperação", () => {
  const html = render("Assinatura", { search: "?checkout=sucesso", session: {}, role: "client" });
  assert.match(html, /href="\/conteudos"/);
  assert.doesNotMatch(html, /acesso=compra/);
  assert.doesNotMatch(render("Assinatura", { search: "?checkout=cancelado" }), /acesso=compra/);
  assert.doesNotMatch(render("Assinatura", { search: "?checkout=sucesso", loading: true }), /acesso=compra/);
});

test("atalho de compra abre recuperação com instrução condicional; login normal permanece intacto", () => {
  const html = render("Login", { search: "?acesso=compra" });
  assert.match(html, /Recuperar Senha/);
  assert.match(html, /mesmo e-mail informado no pagamento/);
  assert.doesNotMatch(html, /type="password"/);
  assert.match(render("Login"), /type="password"/);
});
