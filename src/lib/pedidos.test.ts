import { describe, expect, it } from "vitest";
import { limparNumero, parseLote, diasNoSetor, chavePedido, empresaLabel } from "./pedidos";

describe("números de pedido", () => {
  it("remove espaços e .0 final como na planilha", () => {
    expect(limparNumero(" 12 345.0 ")).toBe("12345");
  });
  it("lote ignora vazios e duplicados", () => {
    expect(parseLote("100\n101, 100;\n\n102")).toEqual(["100", "101", "102"]);
  });
});

import { loginParaEmail, emBlocos, SENHA_INICIAL, LIMITE_LOTE } from "./login";
describe("login e lotes", () => {
  it("login vira e-mail interno", () => { expect(loginParaEmail("Joao.Silva")).toBe("joao.silva@castor.local"); });
  it("senha de primeiro acesso é 123456", () => { expect(SENHA_INICIAL).toBe("123456"); });
  it("limite de 500 por envio", () => { expect(LIMITE_LOTE).toBe(500); });
  it("blocos mantêm a ordem", () => { expect(emBlocos([1,2,3,4,5], 2)).toEqual([[1,2],[3,4],[5]]); });
});


describe("dias no setor", () => {
  const agora = new Date("2026-11-18T12:00:00Z").getTime();
  const data = (dias: number) => new Date(agora - dias * 86400000).toISOString();

  it("calcula dias completos desde a confirmação do recebimento", () => {
    expect(diasNoSetor(data(0), agora)).toBe(0);
    expect(diasNoSetor(data(1), agora)).toBe(1);
    expect(diasNoSetor(data(12), agora)).toBe(12);
  });

  it("não retorna dias negativos para datas futuras e trata data ausente", () => {
    expect(diasNoSetor(data(-2), agora)).toBe(0);
    expect(diasNoSetor(null, agora)).toBe(0);
  });
});


describe("identificação de pedidos por empresa", () => {
  it("preserva o zero à esquerda e identifica corretamente as quatro empresas", () => {
    expect(empresaLabel("09")).toBe("Nordeste (09)");
    expect(empresaLabel("10")).toBe("Ourinhos (10)");
    expect(empresaLabel("20")).toBe("Sul (20)");
    expect(empresaLabel("30")).toBe("Minas (30)");
  });

  it("não confunde o mesmo número entre empresas diferentes", () => {
    expect(chavePedido("10", "12345")).not.toBe(chavePedido("30", "12345"));
    expect(chavePedido("20", "12345")).not.toBe(chavePedido("09", "12345"));
  });

  it("mantém distinguíveis os registros antigos sem empresa informada", () => {
    expect(chavePedido(null, "12345")).not.toBe(chavePedido("10", "12345"));
  });
});
