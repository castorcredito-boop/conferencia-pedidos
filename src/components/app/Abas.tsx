import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, RotateCcw, Search, Send, Undo2, CheckCheck } from "lucide-react";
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
  SETORES, SETOR_LABEL, STATUS_LABEL, exportarCsv, formatarData, limparNumero, parseLote,
  type Evento, type Pedido, type Setor, type StatusPedido,
} from "@/lib/pedidos";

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
  const destinos = SETORES.filter((s) => s !== setor);
  const [destino, setDestino] = useState<Setor>(destinos[0]!);
  const [lote, setLote] = useState("");
  const [obs, setObs] = useState("");
  const [enviando, setEnviando] = useState(false);
  const numeros = parseLote(lote);

  async function enviar() {
    if (!numeros.length) return;
    setEnviando(true);
    let ok = 0;
    const duplicados: string[] = [];
    for (const numero of numeros) {
      const { error } = await supabase.from("pedidos").insert({
        numero, setor_origem: setor, setor_destino: destino, observacao: obs.trim() || null, criado_por_email: email,
      });
      if (!error) ok++;
      else if (error.code === "23505") duplicados.push(numero);
      else { toast.error(`Erro no pedido ${numero}: ${error.message}`); break; }
    }
    setEnviando(false);
    qc.invalidateQueries({ queryKey: ["pedidos"] });
    if (ok) toast.success(`${ok} pedido(s) enviado(s) para ${SETOR_LABEL[destino]}.`);
    if (duplicados.length) toast.warning(`Já estão em aberto nesse setor: ${duplicados.join(", ")}`);
    setLote(""); setObs("");
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
      <Painel titulo="Enviar novos pedidos">
        <div className="grid gap-4">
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
            <Textarea rows={6} className="font-mono" placeholder={"Um por linha (ou cole uma coluna do Excel)\n12345\n12346"} value={lote} onChange={(e) => setLote(e.target.value)} />
            <p className="text-xs text-muted-foreground">{numeros.length} pedido(s) identificado(s)</p>
          </div>
          <div className="grid gap-2">
            <Label>Observação (opcional)</Label>
            <Input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Vale para todos os pedidos do lote" />
          </div>
          <Button onClick={enviar} disabled={!numeros.length || enviando}>
            <Send className="size-4" /> {enviando ? "Enviando..." : `Enviar ${numeros.length || ""} pedido(s)`}
          </Button>
        </div>
      </Painel>
      <Painel titulo={`Enviados aguardando conferência (${pendentes.length})`}>
        {pendentes.length === 0 ? <Vazio texto="Nenhum pedido seu aguardando." /> : (
          <ul className="divide-y">
            {pendentes.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div><Num v={p.numero} /> <span className="text-muted-foreground">→ {SETOR_LABEL[p.setor_destino]}</span></div>
                <span className="text-xs text-muted-foreground">{formatarData(p.updated_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Painel>
    </div>
  );
}

/* ---------------- Conferência ---------------- */
export function AbaConferencia({ pedidos, email }: { pedidos: Pedido[]; email: string }) {
  const qc = useQueryClient();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [filtro, setFiltro] = useState("");
  const [devolver, setDevolver] = useState<Pedido | null>(null);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const visiveis = pedidos.filter((p) => p.numero.includes(limparNumero(filtro)));
  const todos = visiveis.length > 0 && visiveis.every((p) => sel.has(p.id));

  function alternar(id: string) {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id); else n.add(id);
    setSel(n);
  }

  async function confirmar() {
    setOcupado(true);
    const ids = [...sel];
    const { error } = await supabase.from("pedidos")
      .update({ status: "confirmado", resolvido_por_email: email, resolvido_em: new Date().toISOString() })
      .in("id", ids);
    setOcupado(false);
    if (error) { toast.error(error.message); return; }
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
    if (error) { toast.error(error.message); return; }
    toast.success(`Pedido ${devolver.numero} devolvido.`);
    setDevolver(null); setMotivo("");
    qc.invalidateQueries({ queryKey: ["pedidos"] });
  }

  return (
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
      {visiveis.length === 0 ? <Vazio texto="Sua fila está vazia." /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="w-8 pb-2"><Checkbox checked={todos} onCheckedChange={() => setSel(todos ? new Set() : new Set(visiveis.map((p) => p.id)))} /></th>
                <th className="pb-2">Pedido</th><th className="pb-2">De</th><th className="pb-2">Enviado</th><th className="pb-2">Observação</th><th />
              </tr>
            </thead>
            <tbody className="divide-y">
              {visiveis.map((p) => (
                <tr key={p.id} className="align-top">
                  <td className="py-2"><Checkbox checked={sel.has(p.id)} onCheckedChange={() => alternar(p.id)} /></td>
                  <td className="py-2"><Num v={p.numero} /></td>
                  <td className="py-2">{SETOR_LABEL[p.setor_origem]}</td>
                  <td className="py-2 text-xs text-muted-foreground">{formatarData(p.updated_at)}<br />{p.criado_por_email}</td>
                  <td className="max-w-xs py-2 text-muted-foreground">{p.observacao}</td>
                  <td className="py-2 text-right">
                    <Button size="sm" variant="ghost" onClick={() => setDevolver(p)}><Undo2 className="size-4" /> Devolver</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={!!devolver} onOpenChange={(o) => !o && setDevolver(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Devolver pedido {devolver?.numero}</DialogTitle></DialogHeader>
          <Textarea autoFocus rows={4} placeholder="Motivo da devolução" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDevolver(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={enviarDevolutiva} disabled={!motivo.trim() || ocupado}>Enviar devolutiva</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Painel>
  );
}

/* ---------------- Devolvidos ---------------- */
export function AbaDevolvidos({ pedidos }: { pedidos: Pedido[] }) {
  const qc = useQueryClient();
  const [obs, setObs] = useState<Record<string, string>>({});

  async function reenviar(p: Pedido) {
    const { error } = await supabase.from("pedidos")
      .update({ status: "aguardando", observacao: obs[p.id]?.trim() || p.observacao, resolvido_em: null, resolvido_por_email: null })
      .eq("id", p.id);
    if (error) { toast.error(error.message); return; }
    toast.success(`Pedido ${p.numero} reenviado para ${SETOR_LABEL[p.setor_destino]}.`);
    qc.invalidateQueries({ queryKey: ["pedidos"] });
  }

  return (
    <Painel titulo="Pedidos devolvidos para correção">
      {pedidos.length === 0 ? <Vazio texto="Nenhum pedido devolvido." /> : (
        <ul className="grid gap-3">
          {pedidos.map((p) => (
            <li key={p.id} className="rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><Num v={p.numero} /> <span className="text-sm text-muted-foreground">devolvido por {SETOR_LABEL[p.setor_destino]} · {p.resolvido_por_email} · {formatarData(p.resolvido_em)}</span></div>
              </div>
              <p className="mt-2 rounded bg-muted px-3 py-2 text-sm"><span className="font-medium">Motivo:</span> {p.devolutiva}</p>
              <div className="mt-3 flex gap-2">
                <Input placeholder="Nova observação (opcional)" value={obs[p.id] ?? ""} onChange={(e) => setObs({ ...obs, [p.id]: e.target.value })} />
                <Button onClick={() => reenviar(p)}><RotateCcw className="size-4" /> Reenviar</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Painel>
  );
}

/* ---------------- Busca ---------------- */
export function AbaBusca() {
  const [termo, setTermo] = useState("");
  const [buscado, setBuscado] = useState<string | null>(null);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [carregando, setCarregando] = useState(false);

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    const n = limparNumero(termo);
    if (!n) return;
    setCarregando(true);
    const { data, error } = await supabase.from("pedido_eventos").select("*").eq("numero", n).order("created_at", { ascending: false });
    setCarregando(false);
    if (error) { toast.error(error.message); return; }
    setEventos(data ?? []);
    setBuscado(n);
  }

  return (
    <Painel titulo="Histórico completo do pedido">
      <form onSubmit={buscar} className="flex max-w-md gap-2">
        <Input className="font-mono" placeholder="Número do pedido" value={termo} onChange={(e) => setTermo(e.target.value)} />
        <Button type="submit" disabled={carregando}><Search className="size-4" /> Buscar</Button>
      </form>
      {buscado !== null && (
        eventos.length === 0 ? <Vazio texto={`Nenhum registro para o pedido ${buscado}.`} /> : (
          <ol className="mt-6 border-l-2 border-border pl-5">
            {eventos.map((ev) => (
              <li key={ev.id} className="relative pb-5">
                <span className="absolute -left-[27px] top-1 size-3 rounded-full bg-accent" />
                <p className="text-sm font-medium">{ev.acao}</p>
                {ev.detalhe && <p className="text-sm text-muted-foreground">{ev.detalhe}</p>}
                <p className="text-xs text-muted-foreground">{formatarData(ev.created_at)} · {ev.usuario_email}{ev.setor ? ` (${SETOR_LABEL[ev.setor]})` : ""}</p>
              </li>
            ))}
          </ol>
        )
      )}
    </Painel>
  );
}

/* ---------------- Registros ---------------- */
export function AbaRegistros({ pedidos, setor }: { pedidos: Pedido[]; setor: Setor }) {
  const [status, setStatus] = useState<"todos" | StatusPedido>("todos");
  const [filtro, setFiltro] = useState("");
  const meus = useMemo(
    () => pedidos.filter((p) => p.setor_origem === setor || p.setor_destino === setor),
    [pedidos, setor],
  );
  const visiveis = meus.filter((p) => (status === "todos" || p.status === status) && p.numero.includes(limparNumero(filtro)));

  return (
    <Painel
      titulo={`Registros do setor (${visiveis.length})`}
      acoes={
        <div className="flex flex-wrap gap-2">
          <Input className="h-9 w-36 font-mono" placeholder="Filtrar nº" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
          <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
            <SelectTrigger className="h-9 w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os status</SelectItem>
              <SelectItem value="aguardando">Aguardando</SelectItem>
              <SelectItem value="devolvido">Devolvidos</SelectItem>
              <SelectItem value="confirmado">Confirmados</SelectItem>
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" onClick={() => exportarCsv(visiveis, `pedidos-${setor.toLowerCase()}.csv`)}>
            <Download className="size-4" /> Excel
          </Button>
        </div>
      }
    >
      {visiveis.length === 0 ? <Vazio texto="Nenhum registro." /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr><th className="pb-2">Pedido</th><th className="pb-2">Origem → Destino</th><th className="pb-2">Status</th><th className="pb-2">Atualizado</th><th className="pb-2">Detalhe</th></tr>
            </thead>
            <tbody className="divide-y">
              {visiveis.slice(0, 500).map((p) => (
                <tr key={p.id} className="align-top">
                  <td className="py-2"><Num v={p.numero} /></td>
                  <td className="py-2">{SETOR_LABEL[p.setor_origem]} → {SETOR_LABEL[p.setor_destino]}</td>
                  <td className="py-2"><StatusBadge status={p.status} /></td>
                  <td className="py-2 text-xs text-muted-foreground">{formatarData(p.updated_at)}</td>
                  <td className="max-w-xs py-2 text-muted-foreground">{p.status === "devolvido" ? p.devolutiva : p.observacao}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Painel>
  );
}
