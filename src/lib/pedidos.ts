import type { Database } from "@/integrations/supabase/types";

export type Setor = Database["public"]["Enums"]["setor"];
export type StatusPedido = Database["public"]["Enums"]["status_pedido"];
export type Pedido = Database["public"]["Tables"]["pedidos"]["Row"];
export type Evento = Database["public"]["Tables"]["pedido_eventos"]["Row"];

export const SETORES: Setor[] = ["FINANCEIRO", "COMERCIAL", "LOGISTICA", "ESTOFADOS"];

export const SETOR_LABEL: Record<Setor, string> = {
  FINANCEIRO: "Financeiro",
  COMERCIAL: "Comercial",
  LOGISTICA: "Logística",
  ESTOFADOS: "Estofados",
};

export type EmpresaCodigo = "09" | "10" | "20" | "30";

export const EMPRESAS: { codigo: EmpresaCodigo; nome: string }[] = [
  { codigo: "10", nome: "Ourinhos" },
  { codigo: "30", nome: "Minas" },
  { codigo: "20", nome: "Sul" },
  { codigo: "09", nome: "Nordeste" },
];

export const EMPRESA_LABEL: Record<EmpresaCodigo, string> = {
  "10": "Ourinhos",
  "30": "Minas",
  "20": "Sul",
  "09": "Nordeste",
};

export function empresaLabel(codigo: string | null | undefined): string {
  if (!codigo) return "Empresa não informada";
  const nome = EMPRESA_LABEL[codigo as EmpresaCodigo];
  return nome ? `${nome} (${codigo})` : `Código desconhecido (${codigo})`;
}

/** Identifica o mesmo pedido sem confundir números iguais de empresas diferentes. */
export function chavePedido(codigo: string | null | undefined, numero: string): string {
  return `${codigo ?? "SEM_EMPRESA"}|${limparNumero(numero)}`;
}

export const STATUS_LABEL: Record<StatusPedido, string> = {
  aguardando: "Aguardando físico",
  confirmado: "Confirmado",
  devolvido: "Devolvido",
};

/** Same cleanup as the old spreadsheet: strip spaces and a trailing ".0". */
export function limparNumero(valor: string): string {
  return valor.replace(/\s+/g, "").replace(/\.0$/, "").trim();
}

/** Split a pasted batch (lines, commas, semicolons) into unique order numbers. */
export function parseLote(texto: string): string[] {
  const nums = texto
    .split(/[\n,;\t]+/)
    .map(limparNumero)
    .filter(Boolean);
  return [...new Set(nums)];
}


export type FiltroPrazoFinanceiro = 3 | 5 | 8 | 10 | "acima10";

/** Confere a idade de um recebimento em relação ao limite escolhido (dias corridos de 24 horas). */
export function estaNoFiltroPrazo(
  recebidoEm: string | null,
  filtro: FiltroPrazoFinanceiro,
  agora = Date.now(),
): boolean {
  if (!recebidoEm) return false;
  const idadeMs = Math.max(0, agora - new Date(recebidoEm).getTime());
  const dezDiasMs = 10 * 24 * 60 * 60 * 1000;
  if (filtro === "acima10") return idadeMs > dezDiasMs;
  return idadeMs <= filtro * 24 * 60 * 60 * 1000;
}

export function formatarData(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function exportarCsv(pedidos: Pedido[], nome: string) {
  const cab = ["Empresa", "Código da empresa", "Número", "Origem", "Destino", "Status", "Observação", "Devolutiva", "Enviado por", "Enviado em", "Resolvido por", "Resolvido em"];
  const linhas = pedidos.map((p) => [
    empresaLabel(p.empresa_codigo),
    p.empresa_codigo ?? "",
    p.numero,
    SETOR_LABEL[p.setor_origem],
    SETOR_LABEL[p.setor_destino],
    STATUS_LABEL[p.status],
    p.observacao ?? "",
    p.devolutiva ?? "",
    p.criado_por_email ?? "",
    formatarData(p.created_at),
    p.resolvido_por_email ?? "",
    formatarData(p.resolvido_em),
  ]);
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const csv = "\uFEFF" + [cab, ...linhas].map((l) => l.map(esc).join(";")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}
