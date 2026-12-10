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
