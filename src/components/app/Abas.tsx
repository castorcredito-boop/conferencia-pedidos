import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, RotateCcw, Search, Send, Undo2, CheckCheck, Trash2, PackagePlus, PackageX, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  SETORES, SETOR_LABEL, STATUS_LABEL, EMPRESAS, empresaLabel, exportarCsv, formatarData, limparNumero, parseLote, diasNoSetor,
  type Evento, type Pedido, type Setor, type StatusPedido, type EmpresaCodigo,
} from "@/lib/pedidos";
import { emBlocos, LIMITE_LOTE, emailParaLogin } from "@/lib/login";

function Painel({ titulo, acoes, children }: { titulo: string; acoes?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <h2 className="font-semibold">{titulo}</h2>
        {acoes}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Vazio({ texto }: { texto: string }) {
  return <p className="py-10 text-center text-sm text-muted-foreground">{texto}</p>;
}

function StatusBadge({ status }: { status: StatusPedido }) {
  const cls =
    status === "confirmado" ? "bg-success text-success-foreground" :
    status === "devolvido" ? "bg-destructive text-destructive-foreground" :
    "bg-warning text-warning-foreground";
  return <Badge className={`border-0 ${cls}`}>{STATUS_LABEL[status]}</Badge>;
}

const Num = ({ v }: { v: string }) => <span className="font-mono font-semibold">{v}</span>;

/* ---------------- Enviar ---------------- */
export function AbaEnviar({ setor, email, pendentes }: { setor: Setor; email: string; pendentes: Pedido[] }) {
  const qc = useQueryClient();
  const hojeIso = () => {
    const hoje = new Date();
    return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
  };

  async function excluirEnvio(p: Pedido) {
    if (!confirm(`Excluir o envio do pedido ${p.numero} para ${SETOR_LABEL[p.setor_destino]}?`)) return;
    const { error } = await supabase.rpc("cancelar_envio_pedido", { p_id: p.id });
    if (error) {
      toast.error(error.message || "Não foi possível excluir este envio.", { duration: 12000 });
      return;
    }
    toast.success(`Envio do pedido ${p.numero} excluído.`);
    qc.invalidateQueries({ queryKey: ["pedidos"] });
  }

  const destinos = SETORES.filter((s) => s !== setor);
  const [destino, setDestino] = useState<Setor>(destinos[0] ?? "COMERCIAL");
  const [empresaCodigo, setEmpresaCodigo] = useState<EmpresaCodigo | "">("");
  const [lote, setLote] = useState("");
  const [obs, setObs] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [sucesso, setSucesso] = useState(false);
  const [retirada, setRetirada] = useState<Pedido | null>(null);
  const [dataRetirada, setDataRetirada] = useState("");
  const [confirmandoRetirada, setConfirmandoRetirada] = useState(false);
  const numeros = parseLote(lote);

  // Pedidos do Estofados ficam no topo; os demais mantêm a ordem original
  const pendentesOrdenados = [...pendentes].sort(
    (a, b) => Number(b.setor_destino === "ESTOFADOS") - Number(a.setor_destino === "ESTOFADOS"),
  );

  function abrirRetirada(p: Pedido) {
    setDataRetirada(hojeIso());
    setRetirada(p);
  }

  async function confirmarRetirada() {
    if (!retirada) return;
    if (!dataRetirada) {
      toast.error("Informe a data em que o Estofados retirou o pedido.");
      return;
    }
    setConfirmandoRetirada(true);
    const { error } = await supabase.rpc("confirmar_retirada_estofados", { p_id: retirada.id, p_data: dataRetirada });
    setConfirmandoRetirada(false);
    if (error) {
      toast.error(error.message || "Não foi possível confirmar a retirada.", { duration: 12000 });
      return;
    }
    toast.success(`Retirada do pedido ${retirada.numero} confirmada.`);
    setRetirada(null);
    qc.invalidateQueries({ queryKey: ["pedidos"] });
  }

  async function enviar() {
    if (!empresaCodigo) { toast.error("Selecione a empresa dos pedidos antes de enviar."); return; }
    if (!numeros.length) return;
    if (numeros.length > LIMITE_LOTE) { toast.error(`Envie no máximo ${LIMITE_LOTE} pedidos por vez. Você colou ${numeros.length}.`); return; }
    setSucesso(false);
    setEnviando(true);
    try {
      // Descobre quais já estão em aberto nesse setor (em blocos, para não estourar o tamanho da consulta)
      const abertosEmpresa = new Set<string>();
      const antigosSemEmpresa = new Set<string>();
      for (const bloco of emBlocos(numeros, 150)) {
        const { data, error } = await supabase.from("pedidos").select("numero,empresa_codigo")
          .eq("setor_destino", destino).neq("status", "confirmado").is("excluido_em", null)
          .or(`empresa_codigo.eq.${empresaCodigo},empresa_codigo.is.null`).in("numero", bloco);
        if (error) throw error;
        data.forEach((d) => {
          if (d.empresa_codigo === null) antigosSemEmpresa.add(d.numero);
          else if (d.empresa_codigo === empresaCodigo) abertosEmpresa.add(d.numero);
        });
      }
      const bloqueados = new Set([...abertosEmpresa, ...antigosSemEmpresa]);
      const novos = numeros.filter((n) => !bloqueados.has(n));
      let ok = 0;
      // Insere em blocos, na ordem digitada (a coluna seq guarda essa ordem)
      for (const bloco of emBlocos(novos, 100)) {
        const { error } = await supabase.from("pedidos").insert(bloco.map((numero) => ({
          numero, empresa_codigo: empresaCodigo, setor_origem: setor, setor_destino: destino, observacao: obs.trim() || null, criado_por_email: email,
        })));
        if (error) throw error;
        ok += bloco.length;
      }
      if (ok) setSucesso(true);
      if (ok) toast.success("Pedidos enviados com sucesso. Para a validação do envio, leve os pedidos para o setor conferir imediatamente.", { duration: 10000 });
      if (abertosEmpresa.size) toast.warning(`Já estavam em aberto para ${empresaLabel(empresaCodigo)} nesse setor: ${[...abertosEmpresa].join(", ")}`, { duration: 10000 });
      if (antigosSemEmpresa.size) toast.warning(`Há pedidos antigos sem empresa informada. Não foram reenviados para evitar duplicidade: ${[...antigosSemEmpresa].join(", ")}. Identifique esses registros antes de tentar novamente.`, { duration: 12000 });
      if (bloqueados.size) setLote([...bloqueados].join("\n"));
      else { setLote(""); setObs(""); }
    } catch (e) {
      const erro = e as { code?: string; message?: string };
      if (erro.message?.includes("pedido antigo sem empresa")) {
        toast.error("Há um pedido antigo sem empresa informada com esse número e destino. O administrador precisa classificá-lo antes do novo envio.");
      } else if (erro.code === "23505") {
        toast.error("Um ou mais pedidos dessa empresa já estão ativos no setor de destino. Confira a lista antes de reenviar.");
      } else {
        const detalhe = erro.message?.trim();
        toast.error(
          detalhe
            ? `Falha ao enviar: ${detalhe}`
            : "Não foi possível enviar. Confira a conexão e as permissões do banco.",
          { duration: 14000 },
        );
      }
      console.error("Falha no envio de pedidos:", e);
    } finally {
      setEnviando(false);
      qc.invalidateQueries({ queryKey: ["pedidos"] });
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
      <Painel titulo="Enviar novos pedidos">
        {sucesso && <p role="status" className="mb-4 border-l-4 border-success bg-muted p-3 text-sm text-foreground">Pedidos enviados com sucesso. Para a validação do envio, leve os pedidos para o setor conferir imediatamente.</p>}
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label>Empresa dos pedidos</Label>
            <Select value={empresaCodigo} onValueChange={(v) => setEmpresaCodigo(v as EmpresaCodigo)}>
              <SelectTrigger><SelectValue placeholder="Selecione a empresa" /></SelectTrigger>
              <SelectContent>{EMPRESAS.map((empresa) => <SelectItem key={empresa.codigo} value={empresa.codigo}>{empresa.nome} ({empresa.codigo})</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Setor de destino</Label>
            <Select value={destino} onValueChange={(v) => setDestino(v as Setor)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {destinos.map((s) => <SelectItem key={s} value={s}>{SETOR_LABEL[s]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Números dos pedidos</Label>
            <Textarea rows={6} className="font-mono" placeholder={"Até 500 por vez — um por linha (ou cole uma coluna do Excel)\n12345\n12346"} value={lote} onChange={(e) => setLote(e.target.value)} />
            <p className="text-xs text-muted-foreground">{numeros.length} pedido(s) identificado(s)</p>
          </div>
          <div className="grid gap-2">
            <Label>Observação (opcional)</Label>
            <Input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Vale para todos os pedidos do lote" />
          </div>
          <Button onClick={enviar} disabled={!empresaCodigo || !numeros.length || enviando}>
            <Send className="size-4" /> {enviando ? "Enviando..." : `Enviar ${numeros.length || ""} pedido(s)`}
          </Button>
        </div>
      </Painel>
      <Painel titulo={`Enviados aguardando conferência (${pendentes.length})`}>
        {pendentes.length === 0 ? <Vazio texto="Nenhum pedido seu aguardando." /> : (
          <ul className="divide-y">
            {pendentesOrdenados.map((p) => {
              const estofados = p.setor_destino === "ESTOFADOS";
              return (
                <li key={p.id} className={`flex items-center justify-between gap-3 py-2 text-sm ${estofados ? "bg-muted/40" : ""}`}>
                  <div>
                    <span className="mr-2 text-xs font-semibold text-primary">{empresaLabel(p.empresa_codigo)}</span>
                    <Num v={p.numero} /> <span className="text-muted-foreground">→ {SETOR_LABEL[p.setor_destino]}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{formatarData(p.updated_at)}</span>
                    {estofados && (
                      <Button size="sm" variant="outline" onClick={() => abrirRetirada(p)}>
                        Retirada confirmada
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => excluirEnvio(p)}
                      aria-label={`Excluir envio do pedido ${p.numero}`}
                      title="Excluir este envio (só enquanto o destino não confirmou)"
                      className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Painel>
      <Dialog open={!!retirada} onOpenChange={(aberto) => { if (!aberto) setRetirada(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar retirada pelo Estofados</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Pedido <Num v={retirada?.numero ?? ""} />. Informe a data em que o Estofados retirou o físico. Se foi hoje, mantenha a data atual.
          </p>
          <div className="grid gap-2">
            <Label>Data da retirada</Label>
            <Input type="date" max={hojeIso()} value={dataRetirada} onChange={(e) => setDataRetirada(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRetirada(null)}>Cancelar</Button>
            <Button onClick={confirmarRetirada} disabled={confirmandoRetirada}>
              {confirmandoRetirada ? "Confirmando..." : "Confirmar retirada"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}


/* ---------------- Conferência ---------------- */
export function AbaConferencia({ pedidos, email, setor }: { pedidos: Pedido[]; email: string; setor: Setor }) {
  const qc = useQueryClient();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [filtro, setFiltro] = useState("");
  const [filtroEmpresa, setFiltroEmpresa] = useState<"todas" | EmpresaCodigo>("todas");
  const [devolver, setDevolver] = useState<Pedido | null>(null);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const outros = SETORES.filter((s) => s !== setor);
  const [extraNum, setExtraNum] = useState("");
  const [extraEmpresa, setExtraEmpresa] = useState<EmpresaCodigo | "">("");
  const [extraDe, setExtraDe] = useState<Setor>(outros[0] ?? "COMERCIAL");
  const [extraObs, setExtraObs] = useState("");

  async function registrarExtra() {
    const numero = limparNumero(extraNum);
    if (!numero) return;
    if (!extraEmpresa) { toast.error("Selecione a empresa do pedido físico."); return; }
    setOcupado(true);
    const { error } = await supabase.from("pedidos").insert({
      numero, empresa_codigo: extraEmpresa, setor_origem: setor, setor_destino: extraDe, divergencia: true, criado_por_email: email,
      observacao: extraObs.trim() || "Pedido físico recebido sem estar na relação",
    });
    setOcupado(false);
    if (error) {
      toast.error(error.code === "23505"
        ? `O pedido ${numero} da ${empresaLabel(extraEmpresa)} já está em aberto nesse setor.`
        : error.message?.includes("pedido antigo sem empresa")
          ? "Existe um pedido antigo sem empresa informada com esse número e destino. Peça ao administrador para classificá-lo."
          : "Não foi possível concluir. Confira sua conexão, acesso e atualização do banco e tente novamente.");
      return;
    }
    toast.success(`Pedido ${numero} (${empresaLabel(extraEmpresa)}) enviado para ${SETOR_LABEL[extraDe]} confirmar o envio.`);
    setExtraNum(""); setExtraObs(""); setExtraEmpresa("");
    qc.invalidateQueries({ queryKey: ["pedidos"] });
  }

  const visiveis = pedidos.filter((p) =>
    (filtroEmpresa === "todas" || p.empresa_codigo === filtroEmpresa) &&
    p.numero.includes(limparNumero(filtro))
  );
  const totaisPorEmpresa = EMPRESAS.map((empresa) => ({
    ...empresa,
    quantidade: pedidos.filter((p) => p.empresa_codigo === empresa.codigo).length,
  }));
  const selecionaveis = visiveis.filter((p) => !!p.empresa_codigo);
  const todos = selecionaveis.length > 0 && selecionaveis.every((p) => sel.has(p.id));

  function alternar(id: string) {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id); else n.add(id);
    setSel(n);
  }

  async function confirmar() {
    setOcupado(true);
    const ids = [...sel];
    let feitos = 0;
    for (const bloco of emBlocos(ids, 100)) {
      const { error } = await supabase.from("pedidos")
        .update({ status: "confirmado", resolvido_por_email: email, resolvido_em: new Date().toISOString() })
        .in("id", bloco);
      if (error) {
        setOcupado(false);
        toast.error(`${feitos} confirmado(s), mas houve uma falha no restante. Tente confirmar de novo.`);
        qc.invalidateQueries({ queryKey: ["pedidos"] });
        return;
      }
      feitos += bloco.length;
    }
    setOcupado(false);
    toast.success(`${ids.length} pedido(s) confirmado(s).`);
    setSel(new Set());
    qc.invalidateQueries({ queryKey: ["pedidos"] });
  }

  async function enviarDevolutiva() {
    if (!devolver || !motivo.trim()) return;
    setOcupado(true);
    const { error } = await supabase.from("pedidos")
      .update({ status: "devolvido", devolutiva: motivo.trim(), resolvido_por_email: email, resolvido_em: new Date().toISOString() })
      .eq("id", devolver.id);
    setOcupado(false);
    if (error) { toast.error("Não foi possível concluir. Confira sua conexão, acesso e atualização do banco e tente novamente."); return; }
    toast.success(`Pedido ${devolver.numero} (${empresaLabel(devolver.empresa_codigo)}) devolvido.`);
    setDevolver(null); setMotivo("");
    qc.invalidateQueries({ queryKey: ["pedidos"] });
  }

  return (
    <div className="grid gap-4">
    <Painel
      titulo="Aguardando recebimento físico"
      acoes={
        <div className="flex gap-2">
          <Input className="h-9 w-40 font-mono" placeholder="Filtrar nº" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
          <Button size="sm" onClick={confirmar} disabled={!sel.size || ocupado}>
            <CheckCheck className="size-4" /> Confirmar ({sel.size})
          </Button>
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap gap-2">
        <Button size="sm" variant={filtroEmpresa === "todas" ? "default" : "outline"} onClick={() => setFiltroEmpresa("todas")}>
          Todos ({pedidos.length})
        </Button>
        {totaisPorEmpresa.map((empresa) => (
          <Button key={empresa.codigo} size="sm" variant={filtroEmpresa === empresa.codigo ? "default" : "outline"} onClick={() => setFiltroEmpresa(empresa.codigo)}>
            {empresa.nome} ({empresa.quantidade})
          </Button>
        ))}
        <span className="self-center text-xs text-muted-foreground">Total geral: {pedidos.length} pedido(s)</span>
      </div>
      {visiveis.length === 0 ? <Vazio texto="Sua fila está vazia para este filtro." /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="w-8 pb-2"><Checkbox disabled={!selecionaveis.length} checked={todos} onCheckedChange={() => setSel(todos ? new Set() : new Set(selecionaveis.map((p) => p.id)))} /></th>
                <th className="pb-2">Pedido</th><th className="pb-2">De</th><th className="pb-2">Enviado</th><th className="pb-2">Observação</th><th />
              </tr>
            </thead>
            <tbody className="divide-y">
              {visiveis.map((p) => (
                <tr key={p.id} className="align-top">
                  <td className="py-2"><Checkbox disabled={!p.empresa_codigo} checked={sel.has(p.id)} onCheckedChange={() => alternar(p.id)} /></td>
                  <td className="py-2"><div className="mb-1 text-xs font-semibold text-primary">{empresaLabel(p.empresa_codigo)}</div><Num v={p.numero} />{!p.empresa_codigo && <><Badge className="ml-2 border-0 bg-warning text-warning-foreground">Aguardando empresa</Badge><p className="mt-1 text-xs text-muted-foreground">O administrador precisa identificar a empresa antes da conferência.</p></>}{p.divergencia && <Badge className="ml-2 border-0 bg-warning text-warning-foreground">Confirmar envio</Badge>}</td>
                  <td className="py-2">{SETOR_LABEL[p.setor_origem]}{p.divergencia && <p className="text-xs text-muted-foreground">recebeu o físico sem relação — vocês enviaram?</p>}</td>
                  <td className="py-2 text-xs text-muted-foreground">{formatarData(p.updated_at)}<br />{emailParaLogin(p.criado_por_email ?? "")}</td>
                  <td className="max-w-xs py-2 text-muted-foreground">{p.observacao}</td>
                  <td className="py-2 text-right">
                    {!p.divergencia && (
                      <Button size="sm" variant="ghost" disabled={!p.empresa_codigo || ocupado} onClick={() => { setDevolver(p); setMotivo("Pedido não veio no físico (faltou)"); }}><PackageX className="size-4" /> Faltou</Button>
                    )}
                    <Button size="sm" variant="ghost" disabled={!p.empresa_codigo || ocupado} onClick={() => { setDevolver(p); setMotivo(p.divergencia ? "Não enviamos este pedido" : ""); }}><Undo2 className="size-4" /> {p.divergencia ? "Não enviei" : "Devolver"}</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={!!devolver} onOpenChange={(o) => !o && setDevolver(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Devolver pedido {devolver?.numero} · {empresaLabel(devolver?.empresa_codigo)}</DialogTitle></DialogHeader>
          <Textarea autoFocus rows={4} placeholder="Motivo da devolução" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDevolver(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={enviarDevolutiva} disabled={!motivo.trim() || ocupado}>Enviar devolutiva</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Painel>
    <Painel titulo="Chegou um pedido físico que não está na relação?">
      <div className="grid gap-3 md:grid-cols-[10rem_13rem_12rem_1fr_auto] md:items-end">
        <div className="grid gap-2"><Label>Nº do pedido</Label><Input className="font-mono" value={extraNum} onChange={(e) => setExtraNum(e.target.value)} /></div>
        <div className="grid gap-2"><Label>Empresa do pedido</Label>
          <Select value={extraEmpresa} onValueChange={(v) => setExtraEmpresa(v as EmpresaCodigo)}>
            <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
            <SelectContent>{EMPRESAS.map((empresa) => <SelectItem key={empresa.codigo} value={empresa.codigo}>{empresa.nome} ({empresa.codigo})</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="grid gap-2"><Label>Veio de</Label>
          <Select value={extraDe} onValueChange={(v) => setExtraDe(v as Setor)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{outros.map((s) => <SelectItem key={s} value={s}>{SETOR_LABEL[s]}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="grid gap-2"><Label>Observação (opcional)</Label><Input value={extraObs} onChange={(e) => setExtraObs(e.target.value)} /></div>
        <Button onClick={registrarExtra} disabled={!limparNumero(extraNum) || !extraEmpresa || ocupado}><PackagePlus className="size-4" /> Registrar</Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">O setor que enviou recebe o pedido na conferência dele. Ao confirmar, fica registrado como enviado e recebido.</p>
    </Painel>
    </div>
  );
}

/* ---------------- Devolvidos ---------------- */
export function AbaDevolvidos({ pedidos }: { pedidos: Pedido[] }) {
  const qc = useQueryClient();
  const [obs, setObs] = useState<Record<string, string>>({});
  const [num, setNum] = useState<Record<string, string>>({});
  const [excluir, setExcluir] = useState<Pedido | null>(null);

  async function reenviar(p: Pedido) {
    const numero = limparNumero(num[p.id] ?? "") || p.numero;
    const { error } = await supabase.from("pedidos")
      .update({ numero, status: "aguardando", observacao: obs[p.id]?.trim() || p.observacao, resolvido_em: null, resolvido_por_email: null })
      .eq("id", p.id);
    if (error) { toast.error(error.code === "23505" ? `O pedido ${numero} da ${empresaLabel(p.empresa_codigo)} já está em aberto nesse setor.` : "Não foi possível concluir. Confira sua conexão, acesso e atualização do banco e tente novamente."); return; }
    toast.success(`Pedido ${numero} (${empresaLabel(p.empresa_codigo)}) reenviado para ${SETOR_LABEL[p.setor_destino]}.`);
    qc.invalidateQueries({ queryKey: ["pedidos"] });
  }

  async function confirmarExclusao() {
    if (!excluir) return;
    const { error } = await supabase.from("pedidos").update({ excluido_em: new Date().toISOString() }).eq("id", excluir.id);
    if (error) { toast.error("Não foi possível concluir. Confira sua conexão, acesso e atualização do banco e tente novamente."); return; }
    toast.success(`Pedido ${excluir.numero} (${empresaLabel(excluir.empresa_codigo)}) excluído.`);
    setExcluir(null);
    qc.invalidateQueries({ queryKey: ["pedidos"] });
  }

  return (
    <Painel titulo="Pedidos devolvidos para correção">
      {pedidos.length === 0 ? <Vazio texto="Nenhum pedido devolvido." /> : (
        <ul className="grid gap-3">
          {pedidos.map((p) => (
            <li key={p.id} className="rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><span className="mr-2 text-xs font-semibold text-primary">{empresaLabel(p.empresa_codigo)}</span><Num v={p.numero} /> {!p.empresa_codigo && <Badge className="ml-2 border-0 bg-warning text-warning-foreground">Aguardando empresa</Badge>} <span className="text-sm text-muted-foreground">devolvido por {SETOR_LABEL[p.setor_destino]} · {emailParaLogin(p.resolvido_por_email ?? "")} · {formatarData(p.resolvido_em)}</span></div>
              </div>
              <p className="mt-2 rounded bg-muted px-3 py-2 text-sm"><span className="font-medium">Motivo:</span> {p.devolutiva}</p>
              <div className="mt-3 grid gap-2 md:grid-cols-[11rem_1fr_auto_auto]">
                <Input className="font-mono" placeholder={`Nº correto (${p.numero})`} value={num[p.id] ?? ""} onChange={(e) => setNum({ ...num, [p.id]: e.target.value })} />
                <Input placeholder="Nova observação (opcional)" value={obs[p.id] ?? ""} onChange={(e) => setObs({ ...obs, [p.id]: e.target.value })} />
                <Button disabled={!p.empresa_codigo} title={!p.empresa_codigo ? "Aguardando classificação da empresa pelo administrador" : undefined} onClick={() => reenviar(p)}><RotateCcw className="size-4" /> {limparNumero(num[p.id] ?? "") && limparNumero(num[p.id] ?? "") !== p.numero ? "Alterar e reenviar" : "Reenviar"}</Button>
                <Button variant="outline" disabled={!p.empresa_codigo} title={!p.empresa_codigo ? "Aguardando classificação da empresa pelo administrador" : undefined} onClick={() => setExcluir(p)}><Trash2 className="size-4" /> Excluir</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!excluir} onOpenChange={(o) => !o && setExcluir(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Excluir pedido {excluir?.numero} · {empresaLabel(excluir?.empresa_codigo)}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Ele sai das listas, mas continua no histórico da busca.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExcluir(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={confirmarExclusao}>Excluir</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Painel>
  );
}



/* ---------------- Classificação de pedidos legados ---------------- */
export function AbaClassificarEmpresas({ pedidos }: { pedidos: Pedido[] }) {
  const qc = useQueryClient();
  const [selecoes, setSelecoes] = useState<Record<string, EmpresaCodigo | "">>({});
  const [salvando, setSalvando] = useState<string | null>(null);
  const pendentes = pedidos
    .filter((p) => !p.empresa_codigo && p.status !== "confirmado" && !p.excluido_em)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  async function classificar(p: Pedido) {
    const codigo = selecoes[p.id];
    if (!codigo) { toast.error("Selecione a empresa correta do pedido."); return; }
    setSalvando(p.id);
    const { error } = await supabase.rpc("classificar_empresa_pedido", {
      p_pedido_id: p.id,
      p_empresa_codigo: codigo,
    });
    setSalvando(null);
    if (error) {
      toast.error(error.message || "Não foi possível classificar o pedido.");
      return;
    }
    toast.success(`Pedido ${p.numero} classificado como ${empresaLabel(codigo)}. O histórico também foi associado à empresa.`);
    setSelecoes((atual) => {
      const nova = { ...atual };
      delete nova[p.id];
      return nova;
    });
    qc.invalidateQueries({ queryKey: ["pedidos"] });
    qc.invalidateQueries({ queryKey: ["pedidos-antigos-sem-empresa"] });
  }

  return (
    <Painel titulo={`Pedidos antigos sem empresa (${pendentes.length})`}>
      <p className="mb-4 text-sm text-muted-foreground">
        Classifique somente quando conseguir confirmar a empresa na origem do pedido. Essa ação identifica também os eventos anteriores no histórico e não altera número, setor ou status.
      </p>
      {pendentes.length === 0 ? <Vazio texto="Não há pedidos antigos em aberto aguardando identificação." /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr><th className="pb-2">Pedido</th><th className="pb-2">Origem → Destino</th><th className="pb-2">Enviado em</th><th className="pb-2">Empresa correta</th><th /></tr>
            </thead>
            <tbody className="divide-y">
              {pendentes.map((p) => (
                <tr key={p.id}>
                  <td className="py-3"><Num v={p.numero} /> {!p.empresa_codigo && <Badge className="ml-2 border-0 bg-warning text-warning-foreground">Aguardando empresa</Badge>}</td>
                  <td className="py-3">{SETOR_LABEL[p.setor_origem]} → {SETOR_LABEL[p.setor_destino]}</td>
                  <td className="py-3 text-xs text-muted-foreground">{formatarData(p.created_at)}</td>
                  <td className="py-3">
                    <Select value={selecoes[p.id] ?? ""} onValueChange={(v) => setSelecoes((atual) => ({ ...atual, [p.id]: v as EmpresaCodigo }))}>
                      <SelectTrigger className="min-w-44"><SelectValue placeholder="Selecione a empresa" /></SelectTrigger>
                      <SelectContent>
                        {EMPRESAS.map((empresa) => <SelectItem key={empresa.codigo} value={empresa.codigo}>{empresa.nome} ({empresa.codigo})</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="py-3 text-right">
                    <Button size="sm" disabled={!selecoes[p.id] || salvando === p.id} onClick={() => classificar(p)}>
                      {salvando === p.id ? "Salvando..." : "Classificar"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Painel>
  );
}

/* ---------------- Controle de pedidos recebidos pelo Financeiro ---------------- */
export function AbaPendentesFinanceiro({ pedidos, email }: { pedidos: Pedido[]; email: string }) {
  const qc = useQueryClient();
  const [filtroOrdem, setFiltroOrdem] = useState("");
  const [filtroEmpresa, setFiltroEmpresa] = useState<"todas" | EmpresaCodigo | "sem_empresa">("todas");
  const [filtroPedido, setFiltroPedido] = useState("");
  const [filtroData, setFiltroData] = useState("");
  const [filtroDias, setFiltroDias] = useState("");
  const [retirar, setRetirar] = useState<Pedido | null>(null);
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);

  const agora = Date.now();
  const ordenados = [...pedidos]
    .sort((a, b) => {
      const dataA = new Date(a.resolvido_em ?? a.created_at).getTime();
      const dataB = new Date(b.resolvido_em ?? b.created_at).getTime();
      return dataA - dataB || a.seq - b.seq;
    })
    .map((pedido) => {
      const entrada = pedido.resolvido_em ?? pedido.created_at;
      return {
        pedido,
        entrada,
        dias: diasNoSetor(entrada, agora),
      };
    });

  const diaLocal = (iso: string) => {
    const data = new Date(iso);
    const ano = data.getFullYear();
    const mes = String(data.getMonth() + 1).padStart(2, "0");
    const dia = String(data.getDate()).padStart(2, "0");
    return `${ano}-${mes}-${dia}`;
  };

  const porColunas = ordenados
    .filter(({ pedido, entrada, dias }) => {
      const empresaOk = filtroEmpresa === "todas"
        || (filtroEmpresa === "sem_empresa" ? !pedido.empresa_codigo : pedido.empresa_codigo === filtroEmpresa);
      return empresaOk
        && (!filtroPedido || pedido.numero.toLowerCase().includes(filtroPedido.trim().toLowerCase()))
        && (!filtroData || diaLocal(entrada) === filtroData)
        && (!filtroDias || dias === Number(filtroDias));
    })
    .map((item, indice) => ({ ...item, ordem: indice + 1 }));
  const visiveis = porColunas.filter(({ ordem }) =>
    !filtroOrdem || String(ordem).includes(filtroOrdem.trim())
  );

  async function confirmarRetirada() {
    if (!retirar) return;
    const justificativa = motivo.trim();
    if (!justificativa) {
      toast.error("Informe o motivo para retirar o pedido da lista.");
      return;
    }
    setSalvando(true);
    const { error } = await supabase.from("pedidos_parados_retirados").insert({
      pedido_id: retirar.id,
      numero: retirar.numero,
      empresa_codigo: retirar.empresa_codigo,
      motivo: justificativa,
      retirado_por_email: email,
    });
    setSalvando(false);
    if (error) {
      toast.error(error.message || "Não foi possível retirar o pedido da lista.");
      return;
    }

    const { error: erroHistorico } = await supabase.from("pedido_eventos").insert({
      pedido_id: retirar.id,
      numero: retirar.numero,
      empresa_codigo: retirar.empresa_codigo,
      acao: "Pedido retirado da lista de Pedidos parados",
      detalhe: `Motivo: ${justificativa}`,
      setor: "FINANCEIRO",
      usuario_email: email,
    });
    if (erroHistorico) {
      console.error("Retirada registrada, mas não foi possível incluir o evento no histórico:", erroHistorico);
      toast.warning("O pedido foi retirado da lista, mas o registro no histórico não foi concluído. Avise o administrador.");
    } else {
      toast.success(`Pedido ${retirar.numero} retirado da lista. Motivo registrado no histórico.`);
    }
    setRetirar(null);
    setMotivo("");
    qc.invalidateQueries({ queryKey: ["controle-financeiro"] });
  }

  function limparFiltros() {
    setFiltroOrdem("");
    setFiltroEmpresa("todas");
    setFiltroPedido("");
    setFiltroData("");
    setFiltroDias("");
  }

  return (
    <Painel
      titulo="Pedidos parados no Financeiro"
      acoes={<span className="text-sm text-muted-foreground">{visiveis.length} de {ordenados.length} pedido(s)</span>}
    >
      <p className="mb-4 text-sm text-muted-foreground">
        Todos os pedidos recebidos fisicamente pelo Financeiro e ainda não encaminhados. A lista começa pelo mais antigo.
        A retirada exige justificativa e fica registrada para consulta administrativa.
      </p>
      {ordenados.length === 0 ? <Vazio texto="Não há pedidos parados no Financeiro." /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="pb-2 pr-3">Ordem</th>
                <th className="pb-2 pr-3">Unidade (empresa)</th>
                <th className="pb-2 pr-3">Número do pedido</th>
                <th className="pb-2 pr-3">Data de entrada</th>
                <th className="pb-2 pr-3">Dias no setor</th>
                <th className="pb-2">Ação</th>
              </tr>
              <tr className="align-top">
                <th className="pb-3 pr-3">
                  <Input aria-label="Filtrar ordem" className="h-8 min-w-16 text-xs" inputMode="numeric" placeholder="Nº" value={filtroOrdem} onChange={(e) => setFiltroOrdem(e.target.value)} />
                </th>
                <th className="pb-3 pr-3">
                  <Select value={filtroEmpresa} onValueChange={(v) => setFiltroEmpresa(v as typeof filtroEmpresa)}>
                    <SelectTrigger className="h-8 min-w-36 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todas">Todas</SelectItem>
                      {EMPRESAS.map((empresa) => <SelectItem key={empresa.codigo} value={empresa.codigo}>{empresa.nome} ({empresa.codigo})</SelectItem>)}
                      <SelectItem value="sem_empresa">Não informada</SelectItem>
                    </SelectContent>
                  </Select>
                </th>
                <th className="pb-3 pr-3">
                  <Input aria-label="Filtrar número do pedido" className="h-8 min-w-28 text-xs" placeholder="Pedido" value={filtroPedido} onChange={(e) => setFiltroPedido(e.target.value)} />
                </th>
                <th className="pb-3 pr-3">
                  <Input aria-label="Filtrar data de entrada" className="h-8 min-w-36 text-xs" type="date" value={filtroData} onChange={(e) => setFiltroData(e.target.value)} />
                </th>
                <th className="pb-3 pr-3">
                  <Input aria-label="Filtrar dias no setor" className="h-8 min-w-24 text-xs" inputMode="numeric" placeholder="Dias" value={filtroDias} onChange={(e) => setFiltroDias(e.target.value.replace(/[^0-9]/g, ""))} />
                </th>
                <th className="pb-3">
                  <Button size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={limparFiltros}>Limpar filtros</Button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {visiveis.map(({ pedido, ordem, entrada, dias }) => (
                <tr key={pedido.id}>
                  <td className="py-3 pr-3 font-mono font-semibold">{ordem}</td>
                  <td className="py-3 pr-3 font-medium">{empresaLabel(pedido.empresa_codigo)}</td>
                  <td className="py-3 pr-3"><Num v={pedido.numero} /></td>
                  <td className="py-3 pr-3 text-muted-foreground">{formatarData(entrada)}</td>
                  <td className="py-3 pr-3 font-semibold">{dias}</td>
                  <td className="py-3">
                    <Button size="sm" variant="outline" onClick={() => { setRetirar(pedido); setMotivo(""); }}>
                      Retirar da lista
                    </Button>
                  </td>
                </tr>
              ))}
              {visiveis.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-sm text-muted-foreground">Nenhum pedido corresponde aos filtros informados.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={!!retirar} onOpenChange={(aberto) => { if (!aberto && !salvando) { setRetirar(null); setMotivo(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Retirar pedido {retirar?.numero} da lista?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {empresaLabel(retirar?.empresa_codigo)} · A retirada não apaga o pedido nem o histórico. Informe o motivo para registrar a ação.
          </p>
          <div className="grid gap-2">
            <Label htmlFor="motivo-retirada-pedido">Motivo da retirada</Label>
            <Textarea
              id="motivo-retirada-pedido"
              rows={4}
              placeholder="Ex.: pedido cancelado, pedido separado por outro procedimento..."
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={salvando} onClick={() => { setRetirar(null); setMotivo(""); }}>Cancelar</Button>
            <Button disabled={salvando || !motivo.trim()} onClick={confirmarRetirada}>
              {salvando ? "Registrando..." : "Confirmar retirada"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Painel>
  );
}

/* ---------------- Busca ---------------- */
export function AbaBusca({ setor }: { setor: Setor }) {
  const [modo, setModo] = useState<"numero" | "envio" | "recebimento">("numero");
  const [termo, setTermo] = useState("");
  const [dataDia, setDataDia] = useState("");
  const [empresaFiltro, setEmpresaFiltro] = useState<"todas" | EmpresaCodigo | "sem_empresa">("todas");
  const [buscado, setBuscado] = useState<string | null>(null);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [carregando, setCarregando] = useState(false);

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    setCarregando(true);
    setEventos([]);
    setBuscado(null);
    try {
      const colunasHistorico = "id,numero,acao,detalhe,setor,usuario_email,created_at,empresa_codigo";
      const encontrados: Evento[] = [];

      if (modo === "numero") {
        const n = limparNumero(termo);
        if (!n) {
          toast.error("Informe o número do pedido.");
          return;
        }
        for (let pagina = 0; ; pagina++) {
          let consulta = supabase.from("pedido_eventos").select(colunasHistorico)
            .eq("numero", n);
          if (empresaFiltro === "sem_empresa") consulta = consulta.is("empresa_codigo", null);
          else if (empresaFiltro !== "todas") consulta = consulta.eq("empresa_codigo", empresaFiltro);
          if (setor !== "FINANCEIRO") consulta = consulta.neq("acao", "Pedido retirado da lista de Pedidos parados");
          const { data, error } = await consulta.order("created_at", { ascending: false })
            .range(pagina * 500, pagina * 500 + 499);
          if (error) throw error;
          encontrados.push(...((data ?? []) as Evento[]));
          if (!data || data.length < 500) break;
        }
        setEventos(encontrados);
        setBuscado(`Pedido ${n}`);
        return;
      }

      if (!dataDia) {
        toast.error("Selecione um dia para realizar a busca.");
        return;
      }

      // Intervalo local fechado-aberto: respeita o fuso do usuário e usa o índice de created_at.
      const inicioLocal = new Date(`${dataDia}T00:00:00`);
      const fimLocal = new Date(inicioLocal);
      fimLocal.setDate(fimLocal.getDate() + 1);
      const inicio = inicioLocal.toISOString();
      const fim = fimLocal.toISOString();

      const acoes = modo === "envio"
        ? ["acao.ilike.%Enviado para%", "acao.ilike.%Reenviado para%", "acao.ilike.%Envio confirmado%"]
        : ["acao.ilike.%Recebimento físico confirmado%", "acao.ilike.%Envio confirmado%"];
      if (setor === "FINANCEIRO") acoes.push("acao.eq.Pedido retirado da lista de Pedidos parados");

      for (let pagina = 0; ; pagina++) {
        let consulta = supabase.from("pedido_eventos").select(colunasHistorico)
          .gte("created_at", inicio).lt("created_at", fim)
          .or(acoes.join(","));
        if (empresaFiltro === "sem_empresa") consulta = consulta.is("empresa_codigo", null);
        else if (empresaFiltro !== "todas") consulta = consulta.eq("empresa_codigo", empresaFiltro);
        const { data, error } = await consulta.order("created_at", { ascending: false })
          .range(pagina * 500, pagina * 500 + 499);
        if (error) throw error;
        encontrados.push(...((data ?? []) as Evento[]));
        if (!data || data.length < 500) break;
      }

      setEventos(encontrados);
      setBuscado(`${modo === "envio" ? "Envios" : "Recebimentos"} em ${dataDia.split("-").reverse().join("/")}`);
    } catch (error) {
      toast.error("Não foi possível concluir. Confira sua conexão, acesso e tente novamente.");
      console.error(error);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <Painel titulo="Histórico e consulta de pedidos">
      <form onSubmit={buscar} className="grid gap-3">
        <div className="flex flex-wrap gap-2">
          <Select value={empresaFiltro} onValueChange={(v) => setEmpresaFiltro(v as typeof empresaFiltro)}>
            <SelectTrigger className="h-9 w-52"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas as empresas</SelectItem>
              {EMPRESAS.map((empresa) => <SelectItem key={empresa.codigo} value={empresa.codigo}>{empresa.nome} ({empresa.codigo})</SelectItem>)}
              <SelectItem value="sem_empresa">Empresa não informada</SelectItem>
            </SelectContent>
          </Select>
          <Button type="button" size="sm" variant={modo === "numero" ? "default" : "outline"} onClick={() => setModo("numero")}>Por número</Button>
          <Button type="button" size="sm" variant={modo === "envio" ? "default" : "outline"} onClick={() => setModo("envio")}>Por data de envio</Button>
          <Button type="button" size="sm" variant={modo === "recebimento" ? "default" : "outline"} onClick={() => setModo("recebimento")}>Por data de recebimento</Button>
        </div>
        {modo === "numero" ? (
          <div className="flex max-w-md gap-2">
            <Input className="font-mono" placeholder="Número do pedido" value={termo} onChange={(e) => setTermo(e.target.value)} />
            <Button type="submit" disabled={carregando}><Search className="size-4" /> Buscar</Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <div className="grid gap-1">
              <Label>Dia da consulta</Label>
              <Input type="date" required value={dataDia} onChange={(e) => setDataDia(e.target.value)} />
            </div>
            <Button type="submit" disabled={carregando}>
              <Search className="size-4" /> {carregando ? "Buscando..." : "Buscar neste dia"}
            </Button>
          </div>
        )}
      </form>
      {buscado !== null && (
        <>
          <p className="mt-5 text-sm font-medium">{buscado} · {eventos.length} registro(s)</p>
          {eventos.length === 0 ? <Vazio texto="Nenhum registro encontrado para a consulta informada." /> : (
            <ol className="mt-4 border-l-2 border-border pl-5">
              {eventos.map((ev) => (
                <li key={ev.id} className="relative pb-5">
                  <span className="absolute -left-[27px] top-1 size-3 rounded-full bg-accent" />
                  <p className="text-sm font-medium">{empresaLabel(ev.empresa_codigo)} · {ev.acao} · Pedido {ev.numero}</p>
                  {ev.detalhe && <p className="text-sm text-muted-foreground">{ev.detalhe}</p>}
                  <p className="text-xs text-muted-foreground">{formatarData(ev.created_at)} · {emailParaLogin(ev.usuario_email ?? "")}{ev.setor ? ` (${SETOR_LABEL[ev.setor]})` : ""}</p>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </Painel>
  );
}

/* ---------------- Consulta diária do setor ---------------- */
export function AbaConsultaDiaria({ setor }: { setor: Setor }) {
  const hoje = new Date();
  const hojeLocal = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
  const [dataDia, setDataDia] = useState(hojeLocal);
  const [envios, setEnvios] = useState<Evento[]>([]);
  const [recebimentos, setRecebimentos] = useState<Evento[]>([]);
  const [buscado, setBuscado] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [dataInicio, setDataInicio] = useState(hojeLocal);
  const [dataFimExport, setDataFimExport] = useState(hojeLocal);
  const [exportando, setExportando] = useState(false);

  async function consultarEventos(acoes: string[], inicio: string, fim: string): Promise<Evento[]> {
    const encontrados: Evento[] = [];
    for (let pagina = 0; ; pagina++) {
      const { data, error } = await supabase.from("pedido_eventos")
        .select("id,pedido_id,numero,empresa_codigo,acao,detalhe,setor,usuario_email,created_at")
        .eq("setor", setor)
        .gte("created_at", inicio)
        .lt("created_at", fim)
        .or(acoes.join(","))
        .order("created_at", { ascending: false })
        .range(pagina * 500, pagina * 500 + 499);
      if (error) throw error;
      encontrados.push(...((data ?? []) as Evento[]));
      if (!data || data.length < 500) break;
    }
    return encontrados;
  }

  async function buscar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dataDia) {
      toast.error("Selecione um dia para realizar a consulta.");
      return;
    }
    setCarregando(true);
    setBuscado(false);
    try {
      const inicioLocal = new Date(`${dataDia}T00:00:00`);
      const fimLocal = new Date(inicioLocal);
      fimLocal.setDate(fimLocal.getDate() + 1);
      const inicio = inicioLocal.toISOString();
      const fim = fimLocal.toISOString();

      const [listaEnvios, listaRecebimentos] = await Promise.all([
        consultarEventos(["acao.ilike.%Enviado para%", "acao.ilike.%Reenviado para%", "acao.ilike.%Envio confirmado%"], inicio, fim),
        consultarEventos(["acao.ilike.%Recebimento físico confirmado%"], inicio, fim),
      ]);
      setEnvios(listaEnvios);
      setRecebimentos(listaRecebimentos);
      setBuscado(true);
    } catch (error) {
      toast.error("Não foi possível consultar os pedidos do dia. Confira sua conexão e tente novamente.");
      console.error(error);
    } finally {
      setCarregando(false);
    }
  }

  async function exportar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dataInicio || !dataFimExport) {
      toast.error("Informe as duas datas.");
      return;
    }
    if (dataInicio > dataFimExport) {
      toast.error("A data inicial não pode ser depois da data final.");
      return;
    }
    const dias = (new Date(`${dataFimExport}T00:00:00Z`).getTime() - new Date(`${dataInicio}T00:00:00Z`).getTime()) / 86400000 + 1;
    if (dias > 366) {
      toast.error("Selecione no máximo 366 dias por exportação.");
      return;
    }
    setExportando(true);
    try {
      const { data: sessao } = await supabase.auth.getSession();
      const token = sessao.session?.access_token;
      if (!token) {
        toast.error("Sua sessão expirou. Entre novamente.");
        return;
      }
      const res = await fetch(`/api/exportar?inicio=${dataInicio}&fim=${dataFimExport}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const corpo = await res.json().catch(() => null) as { error?: string } | null;
        toast.error(corpo?.error ?? "Não foi possível gerar o CSV.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `pedidos_${setor}_${dataInicio}_a_${dataFimExport}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error("Não foi possível gerar o CSV agora. Tente novamente.");
      console.error(error);
    } finally {
      setExportando(false);
    }
  }

  const pedidosUnicos = (lista: Evento[]) => {
    const vistos = new Set<string>();
    return lista.filter((evento) => {
      if (vistos.has(evento.pedido_id)) return false;
      vistos.add(evento.pedido_id);
      return true;
    });
  };
  const enviosUnicos = pedidosUnicos(envios);
  const recebimentosUnicos = pedidosUnicos(recebimentos);
  const dataFormatada = dataDia.split("-").reverse().join("/");

  function listaEventos(lista: Evento[], vazio: string) {
    const unicos = pedidosUnicos(lista);
    return unicos.length === 0 ? <Vazio texto={vazio} /> : (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr><th className="pb-2">Empresa</th><th className="pb-2">Pedido</th><th className="pb-2">Movimentação</th><th className="pb-2">Data e hora</th><th className="pb-2">Usuário</th></tr>
          </thead>
          <tbody className="divide-y">
            {unicos.map((evento) => (
              <tr key={evento.id}>
                <td className="py-2 font-medium">{empresaLabel(evento.empresa_codigo)}</td>
                <td className="py-2"><Num v={evento.numero} /></td>
                <td className="py-2">{evento.acao}</td>
                <td className="py-2 text-xs text-muted-foreground">{formatarData(evento.created_at)}</td>
                <td className="py-2 text-xs text-muted-foreground">{emailParaLogin(evento.usuario_email ?? "")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <Painel titulo={`Consulta diária · ${SETOR_LABEL[setor]}`}>
        <form onSubmit={buscar} className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1">
            <Label>Data da consulta</Label>
            <Input type="date" required value={dataDia} onChange={(e) => setDataDia(e.target.value)} />
          </div>
          <Button type="submit" disabled={carregando}>
            <Search className="size-4" /> {carregando ? "Consultando..." : "Consultar dia"}
          </Button>
        </form>
        {buscado && (
          <>
            <p className="mt-4 text-sm text-muted-foreground">Movimentações de {dataFormatada} · {SETOR_LABEL[setor]}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">Pedidos enviados</p>
                <p className="mt-1 font-mono text-2xl font-semibold">{enviosUnicos.length}</p>
              </div>
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">Pedidos recebidos e confirmados</p>
                <p className="mt-1 font-mono text-2xl font-semibold">{recebimentosUnicos.length}</p>
              </div>
            </div>
          </>
        )}
      </Painel>
      <Painel titulo="Exportar período em CSV">
        <form onSubmit={exportar} className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1">
            <Label>De</Label>
            <Input type="date" required value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} />
          </div>
          <div className="grid gap-1">
            <Label>Até</Label>
            <Input type="date" required value={dataFimExport} onChange={(e) => setDataFimExport(e.target.value)} />
          </div>
          <Button type="submit" disabled={exportando}>
            <Download className="size-4" /> {exportando ? "Gerando CSV..." : "Exportar CSV"}
          </Button>
        </form>
        <p className="mt-3 text-xs text-muted-foreground">
          Inclui os pedidos do seu setor, como origem ou destino, sem os excluídos. O limite é de 366 dias por arquivo.
        </p>
      </Painel>
      {buscado && (
        <>
          <Painel titulo={`Enviados pelo setor · ${enviosUnicos.length}`}>
            {listaEventos(envios, "Nenhum pedido enviado pelo setor nesta data.")}
          </Painel>
          <Painel titulo={`Recebidos e confirmados pelo setor · ${recebimentosUnicos.length}`}>
            {listaEventos(recebimentos, "Nenhum pedido recebido e confirmado pelo setor nesta data.")}
          </Painel>
        </>
      )}
    </div>
  );
}
