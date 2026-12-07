import { useEffect, useMemo, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Compass, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Setor } from "@/lib/pedidos";

type Modo = "manual" | "tour";
type Etapa = { titulo: string; texto: string };

const MANUAL = [
  {
    grupo: "Visão geral",
    itens: [
      ["Indicadores do início", "Os cartões mostram quantos pedidos estão na sua fila para conferir, quantos você enviou e ainda aguardam resposta, quantos foram devolvidos para você e quantos foram confirmados hoje. Os números mudam conforme as movimentações do sistema."],
      ["Avisos de pendências", "Quando houver pedidos aguardando conferência ou providência sobre devolvidos, o sistema mostra um aviso com a quantidade e o tempo da pendência mais antiga. Use o botão do aviso para abrir a tela correspondente."],
      ["Bloqueio por mais de 8 horas", "Se uma conferência ou devolução ficar sem devolutiva por mais de 8 horas, o setor é direcionado à tela pendente e as demais telas ficam temporariamente bloqueadas. Regularize a pendência para voltar a navegar normalmente."],
      ["Atualização e acesso", "As informações são atualizadas automaticamente. O nome do setor e o usuário conectado aparecem no cabeçalho. O botão Sair encerra a sessão."]
    ]
  },
  {
    grupo: "Enviar pedidos",
    itens: [
      ["Empresa dos pedidos", "Selecione a empresa à qual pertencem os números que serão enviados. A empresa é usada para identificar corretamente cada pedido."],
      ["Setor de destino", "Escolha o setor que receberá os pedidos para conferência. O setor de origem é preenchido automaticamente com o seu setor."],
      ["Números dos pedidos", "Cole ou digite os números, preferencialmente um por linha. Também é possível colar uma coluna do Excel. O sistema informa quantos números identificou e permite enviar até 500 por vez."],
      ["Observação", "Campo opcional. A observação será aplicada a todos os pedidos daquele lote e ajuda o setor de destino a entender alguma informação adicional."],
      ["Enviar e lista de enviados", "O botão envia o lote. Ao lado, a lista mostra os pedidos enviados por você que ainda aguardam conferência. Enquanto o destino não confirmar, é possível cancelar um envio pelo ícone de X."]
    ]
  },
  {
    grupo: "Conferência",
    itens: [
      ["Fila de recebimento físico", "A lista apresenta os pedidos enviados ao seu setor e que aguardam confirmação. Confira os números com o material físico recebido."],
      ["Filtros por empresa e número", "Use os botões de empresa para limitar a lista e o campo Filtrar nº para localizar um pedido. O total geral indica o tamanho da fila, independentemente do filtro."],
      ["Selecionar e Confirmar", "Marque individualmente os pedidos ou use a caixa do cabeçalho para selecionar todos os pedidos visíveis que podem ser confirmados. Depois clique em Confirmar para registrar o recebimento."],
      ["Faltou / Devolver", "Use Faltou quando o pedido não veio no material físico. Use Devolver para informar outra divergência. O motivo da devolução é registrado e fica disponível para o setor que enviou."],
      ["Pedido físico fora da relação", "Se chegou um pedido que não aparece na lista, informe o número, a empresa e o setor de origem em Chegou um pedido físico que não está na relação?. A observação é opcional. Registre para que o outro setor confirme o envio."]
    ]
  },
  {
    grupo: "Devolvidos",
    itens: [
      ["Motivo da devolução", "Cada registro mostra o pedido devolvido e a justificativa informada pelo setor que conferiu."],
      ["Nº correto e nova observação", "Se o número estiver incorreto, informe o número correto. A nova observação é opcional e pode complementar a correção."],
      ["Reenviar", "Depois de corrigir o que for necessário, clique em Reenviar para encaminhar novamente o pedido ao fluxo de conferência."],
      ["Excluir", "Use Excluir somente quando o registro não deve mais seguir no fluxo. A exclusão exige confirmação."]
    ]
  },
  {
    grupo: "Buscar pedido",
    itens: [
      ["Modo de busca", "Escolha Por número para localizar um pedido pelo número, Por data de envio para pesquisar pela data em que foi encaminhado, ou Por data de recebimento para consultar quando foi confirmado pelo setor de destino."],
      ["Empresa e filtros", "Quando disponíveis, os filtros ajudam a restringir a pesquisa à empresa ou ao período desejado."],
      ["Resultado e histórico", "A consulta apresenta os registros encontrados e permite acompanhar setor de origem, destino, situação e movimentações relacionadas ao pedido."]
    ]
  },
  {
    grupo: "Consulta diária",
    itens: [
      ["Data da consulta", "Selecione o dia que deseja analisar e clique em Consultar dia."],
      ["Pedidos enviados", "O indicador e a lista mostram os pedidos enviados pelo seu setor na data selecionada."],
      ["Recebidos e confirmados", "O indicador e a lista mostram os pedidos recebidos e confirmados pelo seu setor naquela data. A consulta separa envios e recebimentos para facilitar a conferência da movimentação diária."]
    ]
  },
  {
    grupo: "Pedidos parados · Financeiro",
    itens: [
      ["Lista de pedidos parados", "Esta aba é exclusiva do Financeiro e reúne pedidos confirmados que foram recebidos pelo setor e ainda não tiveram um novo envio que os retire da condição de parados."],
      ["Filtros e ordenação", "Use os filtros disponíveis na tela para localizar pedidos e priorizar os mais antigos."],
      ["Retirar da lista", "Quando houver uma providência que justifique retirar um pedido do acompanhamento, utilize a ação correspondente e informe o motivo solicitado. O registro da retirada fica armazenado."]
    ]
  },
  {
    grupo: "Administração",
    itens: [
      ["Acessos", "Área exclusiva do administrador. Permite cadastrar usuários e associá-los a um setor, redefinir a senha inicial para 123456 ou remover um acesso. Oriente o usuário a trocar a senha no primeiro acesso."],
      ["Saúde e proteção do banco", "Exibe indicadores de uso do banco, quantidade de pedidos, eventos do histórico e acessos cadastrados, além da evolução do tamanho das tabelas."],
      ["Backup independente", "Mostra a situação da configuração de backup e a data do último backup. Quando disponível, o administrador pode executar um backup manual."],
      ["Empresas antigas sem classificação", "Quando houver pedidos antigos sem empresa informada, o administrador deve selecionar a empresa correta e classificar o registro. Isso evita duplicidade e permite que o fluxo continue."]
    ]
  }
];

const TOURS: Record<string, Etapa[]> = {
  inicio: [
    { titulo: "Resumo do setor", texto: "Os quatro indicadores resumem a fila, os envios aguardando resposta, as devoluções e as confirmações do dia." },
    { titulo: "Avisos importantes", texto: "Confira os avisos de Conferência e Devolvidos. Eles mostram quantidades e há quanto tempo existe uma pendência." },
    { titulo: "Regra das 8 horas", texto: "Uma pendência sem devolutiva por mais de 8 horas pode bloquear a navegação para outras telas. Resolva primeiro a fila indicada." },
    { titulo: "Abas do sistema", texto: "Use as abas para enviar, conferir, corrigir devoluções, consultar pedidos e acompanhar a movimentação diária. Algumas abas dependem do seu setor ou do perfil de administrador." }
  ],
  enviar: [
    { titulo: "Escolha a empresa", texto: "Selecione a empresa correspondente aos pedidos que serão encaminhados." },
    { titulo: "Defina o destino", texto: "Escolha o setor que receberá o lote para conferência." },
    { titulo: "Informe os números", texto: "Cole os números, de preferência um por linha. O sistema identifica a quantidade e aceita até 500 pedidos por envio." },
    { titulo: "Observação e envio", texto: "A observação é opcional e vale para todo o lote. Revise os dados e clique em Enviar. Depois acompanhe a lista de enviados aguardando conferência." }
  ],
  conferencia: [
    { titulo: "Confira a fila", texto: "Compare os pedidos listados com o material físico recebido pelo seu setor." },
    { titulo: "Filtre e selecione", texto: "Filtre por empresa ou número. Marque os pedidos recebidos corretamente e clique em Confirmar." },
    { titulo: "Registre divergências", texto: "Se faltou um pedido ou houver outro problema, use Faltou ou Devolver e informe o motivo." },
    { titulo: "Pedido físico não relacionado", texto: "Use o painel inferior para registrar um pedido que chegou fisicamente, mas não constava na relação enviada." }
  ],
  devolvidos: [
    { titulo: "Leia a devolutiva", texto: "Verifique o motivo informado pelo setor que devolveu o pedido." },
    { titulo: "Corrija os dados", texto: "Se necessário, informe o número correto e acrescente uma nova observação." },
    { titulo: "Reenvie ou exclua", texto: "Clique em Reenviar após corrigir. Se o registro não deve continuar, use Excluir e confirme a ação." }
  ],
  busca: [
    { titulo: "Escolha como pesquisar", texto: "Pesquise por número, data de envio ou data de recebimento, conforme a informação que você tem." },
    { titulo: "Preencha o filtro", texto: "Informe o número ou a data solicitada pelo modo escolhido." },
    { titulo: "Analise o histórico", texto: "Clique em Buscar e confira os registros e as movimentações do pedido." }
  ],
  "consulta-diaria": [
    { titulo: "Selecione o dia", texto: "Informe a data que deseja consultar." },
    { titulo: "Consulte as movimentações", texto: "Clique em Consultar dia para carregar os dados do setor." },
    { titulo: "Compare os totais", texto: "Veja separadamente os pedidos enviados e os recebidos e confirmados, com as respectivas listas." }
  ],
  "controle-financeiro": [
    { titulo: "Acompanhe os pedidos parados", texto: "Esta área reúne pedidos recebidos e confirmados pelo Financeiro que permanecem sem novo envio." },
    { titulo: "Priorize os mais antigos", texto: "Use os filtros disponíveis e observe a data de recebimento para organizar as providências." },
    { titulo: "Registre a retirada", texto: "Quando retirar um pedido do acompanhamento, informe o motivo solicitado. A movimentação fica registrada." }
  ],
  "empresas-antigas": [
    { titulo: "Identifique o registro", texto: "A lista reúne pedidos antigos que ainda não possuem empresa informada." },
    { titulo: "Classifique a empresa", texto: "Selecione a empresa correta para cada pedido e salve a classificação." },
    { titulo: "Evite duplicidade", texto: "A classificação permite identificar o pedido corretamente antes de novos envios." }
  ],
  acessos: [
    { titulo: "Cadastre um usuário", texto: "Informe o login, escolha o setor e clique em Criar usuário. A senha inicial é 123456." },
    { titulo: "Gerencie os acessos", texto: "Na lista por setor, use a chave para redefinir a senha ou a lixeira para remover o acesso." },
    { titulo: "Monitore o banco", texto: "A área Saúde e proteção do banco apresenta indicadores e histórico de uso." },
    { titulo: "Faça backup", texto: "Se o backup estiver configurado, use Executar backup agora quando necessário." }
  ],
  admin: [
    { titulo: "Acessos", texto: "Cadastre usuários, defina o setor e gerencie redefinições de senha ou remoções." },
    { titulo: "Saúde do banco", texto: "Acompanhe o uso do banco, os pedidos, os eventos do histórico e os acessos cadastrados." },
    { titulo: "Backup", texto: "Confira a configuração e o último backup. Se estiver disponível, é possível executar um backup manual." },
    { titulo: "Classificação de empresas", texto: "Se houver pedidos antigos sem empresa, identifique e classifique cada registro para evitar duplicidades." }
  ]
};

const ROTULOS: Record<string, string> = {
  inicio: "Visão geral", enviar: "Enviar pedidos", conferencia: "Conferência",
  devolvidos: "Devolvidos", busca: "Buscar pedido", "consulta-diaria": "Consulta diária",
  "controle-financeiro": "Pedidos parados · Financeiro", "empresas-antigas": "Empresas antigas",
  acessos: "Acessos", admin: "Administração"
};

export function TourSistema({ abaAtual, setor, admin = false }: { abaAtual: string; setor: Setor | null; admin?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [modo, setModo] = useState<Modo>("manual");
  const [etapa, setEtapa] = useState(0);
  const tourKey = abaAtual || (admin ? "admin" : "inicio");
  const etapas = useMemo(() => TOURS[tourKey] ?? TOURS.inicio, [tourKey]);

  useEffect(() => { setEtapa(0); }, [tourKey]);

  useEffect(() => {
    if (!aberto || modo !== "tour") return;
    const alvo = document.querySelector(`[data-tour-area="${tourKey}"]`);
    if (!alvo) return;
    const classes = ["relative", "z-[60]", "rounded-lg", "ring-4", "ring-primary", "bg-card"];
    alvo.classList.add(...classes);
    return () => alvo.classList.remove(...classes);
  }, [aberto, modo, etapa, tourKey]);

  const abrirTour = () => { setModo("tour"); setEtapa(0); setAberto(true); };
  const abrirManual = () => { setModo("manual"); setAberto(true); };

  return (
    <>
      <Button variant="outline" size="sm" onClick={abrirManual} className="gap-2">
        <Compass className="size-4" /> Tour
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Compass className="size-5" /> Tour e manual do sistema</DialogTitle>
            <p className="text-sm text-muted-foreground">Setor: {setor ? setor : admin ? "Administrador" : "—"} · Aprenda a usar cada área sem alterar nenhum pedido.</p>
          </DialogHeader>
          <div className="flex flex-wrap gap-2 border-b pb-3">
            <Button size="sm" variant={modo === "manual" ? "default" : "outline"} onClick={() => setModo("manual")}><BookOpen className="size-4" /> Manual completo</Button>
            <Button size="sm" variant={modo === "tour" ? "default" : "outline"} onClick={abrirTour}><Play className="size-4" /> Tour desta tela</Button>
          </div>
          {modo === "manual" ? (
            <div className="space-y-5">
              <p className="text-sm text-muted-foreground">Consulte as explicações por área. Algumas funções aparecem somente para setores específicos ou para administradores.</p>
              {MANUAL.map((secao) => (
                <section key={secao.grupo} className="space-y-2">
                  <h3 className="border-b pb-1 font-semibold">{secao.grupo}</h3>
                  {secao.itens.map(([titulo, texto]) => (
                    <div key={titulo} className="rounded-md bg-muted/40 p-3">
                      <p className="text-sm font-semibold">{titulo}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{texto}</p>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div><p className="text-sm font-semibold">{ROTULOS[tourKey] ?? "Tela atual"}</p><p className="text-xs text-muted-foreground">Etapa {etapa + 1} de {etapas.length}</p></div>
                <div className="h-2 w-28 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((etapa + 1) / etapas.length) * 100}%` }} /></div>
              </div>
              <div className="min-h-36 rounded-lg border bg-card p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">Passo {etapa + 1}</p>
                <h3 className="mt-2 text-lg font-semibold">{etapas[etapa].titulo}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{etapas[etapa].texto}</p>
              </div>
              <div className="flex items-center justify-between gap-2">
                <Button variant="outline" onClick={() => setEtapa((v) => Math.max(0, v - 1))} disabled={etapa === 0}><ChevronLeft className="size-4" /> Anterior</Button>
                {etapa < etapas.length - 1 ? (
                  <Button onClick={() => setEtapa((v) => Math.min(etapas.length - 1, v + 1))}>Próximo <ChevronRight className="size-4" /></Button>
                ) : (
                  <Button onClick={() => setAberto(false)}>Concluir tour</Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
