import { useEffect, useState } from "react";
import { HelpCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Setor } from "@/lib/pedidos";

type AjudaSelecionada = { titulo: string; texto: string };

const EXPLICACOES: Array<{ termos: string[]; texto: string }> = [
  { termos: ["empresa dos pedidos", "empresa do pedido", "empresa"], texto: "Selecione a empresa à qual o pedido pertence. Essa identificação evita misturar pedidos de empresas diferentes e é usada nas consultas e no histórico." },
  { termos: ["setor de destino"], texto: "Escolha o setor que receberá os pedidos para conferir o recebimento físico. O setor de origem é preenchido automaticamente pelo seu acesso." },
  { termos: ["setor de origem"], texto: "Indica o setor que está informando o pedido. Confira se corresponde ao setor que está enviando ou registrando a movimentação." },
  { termos: ["números dos pedidos", "numero do pedido", "nº do pedido", "pedido"], texto: "Informe o número do pedido. Na tela Enviar pedidos, você pode colar vários números, de preferência um por linha, até o limite indicado na tela." },
  { termos: ["observação", "nova observação"], texto: "Campo opcional para acrescentar uma informação que ajude o outro setor a identificar ou tratar o pedido. No envio em lote, a observação vale para todos os pedidos enviados juntos." },
  { termos: ["motivo da devolução", "motivo da retirada", "motivo"], texto: "Descreva de forma clara o motivo da devolução ou da retirada. Essa informação fica registrada para o outro setor e para consulta no histórico." },
  { termos: ["filtrar nº", "filtrar número", "filtrar pedido", "pedido"], texto: "Digite parte ou todo o número para localizar mais rapidamente o pedido na lista. Apagar o conteúdo remove esse filtro." },
  { termos: ["filtrar data", "data de entrada", "data da consulta", "dia da consulta"], texto: "Selecione a data que deseja consultar. A pesquisa considera as movimentações registradas naquele dia." },
  { termos: ["dias no setor", "filtrar dias"], texto: "Informe a quantidade de dias para restringir a lista aos pedidos que estão há esse tempo no setor." },
  { termos: ["ordem", "filtrar ordem"], texto: "Use este campo para localizar uma posição específica na ordem apresentada na lista." },
  { termos: ["modo de busca", "por número", "por data"], texto: "Escolha o critério da pesquisa: número do pedido, data em que foi enviado ou data em que foi recebido. Depois preencha o campo solicitado e execute a busca." },
  { termos: ["senha", "login", "usuário"], texto: "Confira os dados de acesso antes de salvar. O login identifica o usuário no sistema e o setor define quais filas e funções ele poderá utilizar." },
  { termos: ["confirmar", "selecionar"], texto: "Marque somente os pedidos que foram conferidos fisicamente. A confirmação registra o recebimento pelo setor." },
];

function normalizar(valor: string) {
  return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function obterAjuda(alvo: HTMLElement): AjudaSelecionada {
  const grupo = alvo.closest("div.grid");
  const rotulo = grupo?.querySelector("label")?.textContent?.trim();
  const nome = alvo.getAttribute("aria-label") || rotulo || alvo.getAttribute("placeholder") || alvo.getAttribute("name") || "Este campo";
  const nomeNormalizado = normalizar(nome);
  const explicacao = EXPLICACOES.find((item) => item.termos.some((termo) => nomeNormalizado.includes(normalizar(termo))));
  if (explicacao) return { titulo: nome, texto: explicacao.texto };

  if (alvo.matches('[role="combobox"]')) {
    return { titulo: nome, texto: "Abra a lista e selecione a opção correspondente. A escolha define o filtro ou a informação que será usada nesta operação." };
  }
  if (alvo.matches('input[type="date"]')) {
    return { titulo: nome, texto: "Selecione a data desejada no calendário para filtrar ou consultar as movimentações do sistema." };
  }
  if (alvo.matches("textarea")) {
    return { titulo: nome, texto: "Digite ou cole as informações neste campo. Confira o conteúdo antes de enviar ou salvar." };
  }
  if (alvo.matches('[role="checkbox"], input[type="checkbox"]')) {
    return { titulo: nome, texto: "Marque ou desmarque esta opção para selecionar o item correspondente. Confira a seleção antes de confirmar uma ação." };
  }
  return { titulo: nome, texto: "Preencha este campo com a informação solicitada. Se estiver em dúvida, confira o nome do campo e as instruções exibidas na própria tela antes de continuar." };
}

export function TourSistema({ setor, admin = false }: { abaAtual: string; setor: Setor | null; admin?: boolean }) {
  const [modoAjuda, setModoAjuda] = useState(false);
  const [selecionada, setSelecionada] = useState<AjudaSelecionada | null>(null);

  useEffect(() => {
    if (!modoAjuda) return;
    function capturarClique(evento: PointerEvent) {
      const alvoOriginal = evento.target;
      if (!(alvoOriginal instanceof Element)) return;
      const alvo = alvoOriginal.closest<HTMLElement>('input:not([type="hidden"]), textarea, select, [role="combobox"], [role="checkbox"], [role="radio"], [contenteditable="true"]');
      if (!alvo || alvo.closest('[data-ajuda-painel="true"]')) return;
      evento.preventDefault();
      evento.stopPropagation();
      setSelecionada(obterAjuda(alvo));
    }
    document.addEventListener("pointerdown", capturarClique, true);
    return () => document.removeEventListener("pointerdown", capturarClique, true);
  }, [modoAjuda]);

  function alternarAjuda() {
    setSelecionada(null);
    setModoAjuda((ativo) => !ativo);
  }

  const contexto = setor ? `Setor: ${setor}` : admin ? "Área administrativa" : "Ajuda do sistema";

  return (
    <>
      <Button variant={modoAjuda ? "default" : "outline"} size="sm" onClick={alternarAjuda} className="gap-2" aria-pressed={modoAjuda}>
        <HelpCircle className="size-4" /> Ajuda
      </Button>
      {modoAjuda && (
        <div data-ajuda-painel="true" className="fixed bottom-4 right-4 z-[100] w-[min(24rem,calc(100vw-2rem))] rounded-lg border bg-card p-4 shadow-xl" role="status" aria-live="polite">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold">
              <HelpCircle className="size-4 text-primary" /> Ajuda contextual
            </div>
            <button type="button" onClick={alternarAjuda} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label="Fechar ajuda">
              <X className="size-4" />
            </button>
          </div>
          {selecionada ? (
            <>
              <p className="mt-3 text-sm font-semibold">{selecionada.titulo}</p>
              <p className="mt-1 text-sm text-muted-foreground">{selecionada.texto}</p>
              <p className="mt-3 text-xs text-muted-foreground">{contexto} · Clique em outro campo para consultar outra explicação.</p>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm text-muted-foreground">Modo de ajuda ativado. Clique em um campo da tela para ver para que ele serve e como utilizá-lo. Nenhuma informação será alterada enquanto você consulta a ajuda.</p>
              <p className="mt-3 text-xs text-muted-foreground">{contexto}</p>
            </>
          )}
          <Button size="sm" variant="outline" className="mt-3 w-full" onClick={alternarAjuda}>Concluir ajuda</Button>
        </div>
      )}
    </>
  );
}
