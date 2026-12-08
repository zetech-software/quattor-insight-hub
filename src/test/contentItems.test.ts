import { describe, expect, it } from "vitest";
import { buildStoragePath, isValidContentUrl, validateContentForm } from "@/lib/contentItems";

const base = { title: "E-book", planCode: "news_mensal", url: "", hasFile: false, hasStoredFile: false };

describe("cadastro de conteúdo pago", () => {
  it("todo conteúdo precisa estar ligado a um plano", () => {
    expect(validateContentForm({ ...base, planCode: "", source: "link", url: "https://exemplo.com/a.pdf" }))
      .toBe("Escolha o plano que libera este conteúdo.");
  });

  it("o material vem de um arquivo enviado ou de um link, nunca vazio", () => {
    expect(validateContentForm({ ...base, source: "upload" })).toBe("Selecione o arquivo para enviar.");
    expect(validateContentForm({ ...base, source: "upload", hasFile: true })).toBeNull();
    expect(validateContentForm({ ...base, source: "upload", hasStoredFile: true })).toBeNull();
    expect(validateContentForm({ ...base, source: "link", url: "" })).not.toBeNull();
    expect(validateContentForm({ ...base, source: "link", url: "https://exemplo.com/a.pdf" })).toBeNull();
  });

  it("só aceita links http ou https", () => {
    expect(isValidContentUrl("https://exemplo.com/video")).toBe(true);
    expect(isValidContentUrl("javascript:alert(1)")).toBe(false);
    expect(isValidContentUrl("exemplo.com/video")).toBe(false);
  });

  it("gera um caminho de arquivo único e sem caracteres especiais", () => {
    expect(buildStoragePath("Módulo 1 – aula.pdf", "abc")).toBe("abc/Modulo-1-aula.pdf");
    expect(buildStoragePath("a.pdf")).not.toBe(buildStoragePath("a.pdf"));
  });
});
