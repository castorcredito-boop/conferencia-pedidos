/**
 * Envia para o Dashboard da Análise de Crédito a contagem diária de
 * Entradas (recebidas pelo Financeiro) e Liberados (enviadas pelo Financeiro).
 *
 * Os dois sistemas têm bancos Supabase separados. Esta função lê o resumo no
 * banco da conferência (RPC resumo_movimentos_dashboard) e substitui o período
 * no banco da análise (RPC substituir_movimentos_conferencia), em uma única
 * transação. Por isso pode rodar várias vezes sem duplicar nada.
 */

/**
 * Primeiro dia que o sincronismo automático grava no Dashboard: a partir de hoje.
 * Dias anteriores não são importados; a planilha histórica (migração 0003) e os lançamentos
 * manuais anteriores permanecem como estão. O período a partir desta data é substituído a
 * cada sincronismo, então não há duplicidade.
 */
export const DESDE_DASHBOARD = "2026-12-01";

/** Código da empresa na conferência ("09") → código da unidade no Dashboard (9). */
const UNIDADES_VALIDAS = new Set([9, 10, 20, 30]);

export interface EnvDashboard {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  ANALISE_SUPABASE_URL?: string;
  ANALISE_SERVICE_ROLE_KEY?: string;
}

export interface LinhaResumo {
  dia: string;
  empresa_codigo: string;
  tipo: string;
  quantidade: number | string;
}

export interface LinhaMovimento {
  data: string;
  unidade: number;
  tipo: "Entradas" | "Liberados" | "Cancelados";
  quantidade: number;
}

/** Converte o resumo da conferência no formato gravado pela análise. Descarta o que não se encaixa. */
export function montarLinhas(resumo: LinhaResumo[]): LinhaMovimento[] {
  return resumo.flatMap((r) => {
    const unidade = Number(r.empresa_codigo);
    const quantidade = Number(r.quantidade);
    if (!UNIDADES_VALIDAS.has(unidade)) return [];
    if (r.tipo !== "Entradas" && r.tipo !== "Liberados" && r.tipo !== "Cancelados") return [];
    if (!Number.isInteger(quantidade) || quantidade <= 0) return [];
    return [{ data: r.dia, unidade, tipo: r.tipo, quantidade }];
  });
}

function cabecalhos(chave: string): Record<string, string> {
  const h: Record<string, string> = { apikey: chave, "Content-Type": "application/json" };
  if (!chave.startsWith("sb_secret_")) h.Authorization = `Bearer ${chave}`;
  return h;
}

/** Aceita a URL completa ou só o ID do projeto (ex.: "kboswttggazzynonoubo"). */
function urlAnalise(valor: string): string {
  const v = valor.trim().replace(/\/$/, "");
  return v.startsWith("http") ? v : `https://${v}.supabase.co`;
}

export async function sincronizarDashboard(env: EnvDashboard): Promise<{ linhas: number }> {
  if (!env.ANALISE_SUPABASE_URL || !env.ANALISE_SERVICE_ROLE_KEY) {
    throw new Error("Configure ANALISE_SUPABASE_URL e ANALISE_SERVICE_ROLE_KEY no Cloudflare.");
  }

  const origem = env.SUPABASE_URL.replace(/\/$/, "");
  const leitura = await fetch(`${origem}/rest/v1/rpc/resumo_movimentos_dashboard`, {
    method: "POST",
    headers: cabecalhos(env.SUPABASE_SERVICE_ROLE_KEY),
    body: JSON.stringify({ p_desde: DESDE_DASHBOARD }),
  });
  if (!leitura.ok) throw new Error("Não foi possível ler o resumo de pedidos da conferência.");
  const linhas = montarLinhas((await leitura.json()) as LinhaResumo[]);

  const destino = urlAnalise(env.ANALISE_SUPABASE_URL);
  const gravacao = await fetch(`${destino}/rest/v1/rpc/substituir_movimentos_conferencia`, {
    method: "POST",
    headers: cabecalhos(env.ANALISE_SERVICE_ROLE_KEY),
    body: JSON.stringify({ p_desde: DESDE_DASHBOARD, p_linhas: linhas }),
  });
  if (!gravacao.ok) throw new Error("Não foi possível gravar os movimentos no Dashboard da análise.");

  return { linhas: linhas.length };
}
