import { describe, expect, it } from "vitest";
import { limparNumero, parseLote } from "./pedidos";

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
  it("senha de primeiro acesso é 12345", () => { expect(SENHA_INICIAL).toBe("12345"); });
  it("limite de 500 por envio", () => { expect(LIMITE_LOTE).toBe(500); });
  it("blocos mantêm a ordem", () => { expect(emBlocos([1,2,3,4,5], 2)).toEqual([[1,2],[3,4],[5]]); });
});
