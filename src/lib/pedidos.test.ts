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
