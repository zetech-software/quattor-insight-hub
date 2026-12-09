import { describe, expect, it } from "vitest";
import { normalizeInvitation } from "../../supabase/functions/_shared/staffInvitation";

const valid = {
  fullName: " Exemplo   Sobrenome ",
  email: " PESSOA@EXAMPLE.TEST ",
  role: "admin",
  temporaryPassword: "Exemplo-Sintetico-123!",
  verifiedRecipient: true,
};

describe("preparação de acesso individual sem e-mail", () => {
  it("normaliza a identidade e preserva exatamente a senha informada", () => {
    expect(normalizeInvitation(valid)).toEqual({
      fullName: "Exemplo Sobrenome",
      email: "pessoa@example.test",
      role: "admin",
      temporaryPassword: valid.temporaryPassword,
    });
  });

  it.each(["admin", "tech", "client"])("admite somente os perfis previstos: %s", (role) => {
    expect(normalizeInvitation({ ...valid, role })?.role).toBe(role);
    expect(normalizeInvitation({ ...valid, role: "manager" })).toBeNull();
  });

  it("rejeita senha fraca, acima do limite em bytes e identidade não verificada", () => {
    expect(normalizeInvitation({ ...valid, temporaryPassword: "Pass123!" })).toBeNull();
    expect(normalizeInvitation({ ...valid, temporaryPassword: "abc123!!" + "ó".repeat(33) })).toBeNull();
    expect(normalizeInvitation({ ...valid, verifiedRecipient: false })).toBeNull();
    expect(normalizeInvitation({ ...valid, email: "nao-e-email" })).toBeNull();
  });
});
