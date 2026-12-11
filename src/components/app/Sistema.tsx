import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { LogOut, FileText, AlertTriangle, Clock, ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EMPRESA_LABEL, SETOR_LABEL, chavePedido, type Pedido, type Setor } from "@/lib/pedidos";
import { AbaEnviar, AbaConferencia, AbaDevolvidos, AbaBusca, AbaConsultaDiaria, AbaPendentesFinanceiro, AbaClassificarEmpresas } from "./Abas";
import { AbaAcessos } from "./AbaAcessos";
import { TrocarSenha } from "./TrocarSenha";
import { emailParaLogin } from "@/lib/login";
import { TourSistema } from "./TourSistema";

export function Sistema({ session }: { session: Session }) {
  const qc = useQueryClient();
  const [abaAtiva, setAbaAtiva] = useState("conferencia");
  const perfil = useQuery({
    queryKey: ["perfil", session.user.id],
    queryFn: async () => {
      const [s, a, t] = await Promise.all([supabase.rpc("meu_setor"), supabase.rpc("sou_admin"), supabase.rpc("preciso_trocar_senha")]);
      if (s.error) throw s.error;
      if (a.error) throw a.error;
      if (t.error) throw t.error;
      return { setor: (s.data ?? null) as Setor | null, admin: !!a.data, trocar: !!t.data };
    },
  });

  const pedidos = useQuery({
    queryKey: ["pedidos"], enabled: !!perfil.data?.setor && !perfil.data?.trocar,
    refetchInterval: 10000, refetchOnWindowFocus: true,
    queryFn: async () => {
      const ontem = new Date(); ontem.setDate(ontem.getDate() - 1); ontem.setHours(0, 0, 0, 0);
      const desde = ontem.toISOString();
      const { data, error } = await supabase.from("pedidos").select("*").is("excluido_em", null)
        .or(`status.neq.confirmado,and(status.eq.confirmado,updated_at.gte.${desde})`).order("seq", { ascending: true });
      if (error) throw error; return (data as Pedido[]) ?? [];
    },
  });

  const setorAtual = perfil.data?.setor ?? null;
  const listaAtual = pedidos.data ?? [];
  const pendenciasConferencia = setorAtual
    ? listaAtual.filter((p) => p.setor_destino === setorAtual && p.status === "aguardando")
    : [];
  const pendenciasDevolvidos = setorAtual
    ? listaAtual.filter((p) => p.setor_origem === setorAtual && p.status === "devolvido")
    : [];
  const agora = Date.now();
  const limiteHoras = 8 * 60 * 60 * 1000;
  const maisAntigaConferencia = pendenciasConferencia
    .map((p) => ({ pedido: p, desde: p.updated_at ?? p.created_at, aba: "conferencia" as const }))
    .sort((a, b) => new Date(a.desde).getTime() - new Date(b.desde).getTime())[0];
  const maisAntigaDevolvido = pendenciasDevolvidos
    .map((p) => ({ pedido: p, desde: p.resolvido_em ?? p.updated_at ?? p.created_at, aba: "devolvidos" as const }))
    .sort((a, b) => new Date(a.desde).getTime() - new Date(b.desde).getTime())[0];
  const vencidas = [
    ...(maisAntigaConferencia && agora - new Date(maisAntigaConferencia.desde).getTime() > limiteHoras ? [maisAntigaConferencia] : []),
    ...(maisAntigaDevolvido && agora - new Date(maisAntigaDevolvido.desde).getTime() > limiteHoras ? [maisAntigaDevolvido] : []),
  ].sort((a, b) => new Date(a.desde).getTime() - new Date(b.desde).getTime());
  const abaBloqueada = pedidos.isLoading ? null : (vencidas[0]?.aba ?? null);

  useEffect(() => {
    if (abaBloqueada) setAbaAtiva(abaBloqueada);
  }, [abaBloqueada]);

  function tempoPendente(desde: string) {
    const minutos = Math.max(0, Math.floor((agora - new Date(desde).getTime()) / 60000));
    const horas = Math.floor(minutos / 60);
    const resto = minutos % 60;
    return horas > 0 ? `${horas}h ${resto}min` : `${resto}min`;
  }

  const controleFinanceiro = useQuery({
    queryKey: ["controle-financeiro"],
    enabled: perfil.data?.setor === "FINANCEIRO" && !perfil.data?.trocar,
    refetchInterval: 30000, refetchOnWindowFocus: true,
    queryFn: async () => {
      const recebidos: Pedido[] = [];
      for (let inicio = 0; ; inicio += 1000) {
        const { data, error } = await supabase.from("pedidos").select("*")
          .eq("setor_destino", "FINANCEIRO").eq("status", "confirmado")
          .is("excluido_em", null).not("resolvido_em", "is", null)
          .order("resolvido_em", { ascending: true }).range(inicio, inicio + 999);
        if (error) throw error; recebidos.push(...((data ?? []) as Pedido[]));
        if (!data || data.length < 1000) break;
      }
      const numeros = [...new Set(recebidos.map((p) => p.numero))];
      const envios: { numero: string; empresa_codigo: string | null; created_at: string }[] = [];
      for (let i = 0; i < numeros.length; i += 100) {
        const { data, error } = await supabase.from("pedidos").select("numero,empresa_codigo,created_at")
          .eq("setor_origem", "FINANCEIRO").is("excluido_em", null).in("numero", numeros.slice(i, i + 100));
        if (error) throw error; envios.push(...(data ?? []));
      }
      const datasEnvio = new Map<string, string[]>();
      for (const envio of envios) {
        const chave = chavePedido(envio.empresa_codigo, envio.numero);
        const datas = datasEnvio.get(chave) ?? [];
        datas.push(envio.created_at);
        datasEnvio.set(chave, datas);
      }
      const { data: retirados, error: erroRetiradas } = await supabase
        .from("pedidos_parados_retirados")
        .select("pedido_id");
      if (erroRetiradas) throw erroRetiradas;
      const idsRetirados = new Set((retirados ?? []).map((item) => item.pedido_id));

      return recebidos.filter((p) => {
        if (idsRetirados.has(p.id)) return false;
        // Compara com a criação do registro de recebimento: o envio pode ser gravado antes da confirmação física.
        const recebidoEm = p.created_at;
        return !(datasEnvio.get(chavePedido(p.empresa_codigo, p.numero)) ?? []).some((data) => data > recebidoEm);
      }).sort((a, b) => {
        const dataA = new Date(a.resolvido_em ?? a.created_at).getTime();
        const dataB = new Date(b.resolvido_em ?? b.created_at).getTime();
        return dataA - dataB || a.seq - b.seq;
      });
    },
  });

  const pedidosAntigosSemEmpresa = useQuery({
    queryKey: ["pedidos-antigos-sem-empresa"],
    enabled: !!perfil.data?.admin && !perfil.data?.trocar,
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const antigos: Pedido[] = [];
      for (let pagina = 0; ; pagina++) {
        const { data, error } = await supabase.from("pedidos").select("*")
          .is("empresa_codigo", null).is("excluido_em", null)
          .in("status", ["aguardando", "devolvido"])
          .order("created_at", { ascending: true })
          .range(pagina * 1000, pagina * 1000 + 999);
        if (error) throw error;
        antigos.push(...((data ?? []) as Pedido[]));
        if (!data || data.length < 1000) break;
      }
      return antigos;
    },
  });

  useEffect(() => {
    const ch = supabase
      .channel("pedidos-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "pedidos" }, () => {
        qc.invalidateQueries({ queryKey: ["pedidos"] });
        qc.invalidateQueries({ queryKey: ["controle-financeiro"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [qc]);

  async function sair() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
  }

  if (perfil.isLoading) return <div className="min-h-screen bg-background" />;
  if (perfil.data?.trocar) {
    return <TrocarSenha onSair={sair} onPronto={() => qc.invalidateQueries({ queryKey: ["perfil"] })} />;
  }

  const setor = perfil.data?.setor ?? null;
  const admin = perfil.data?.admin ?? false;

  if (!setor && !admin) {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4">
        <div className="w-full max-w-md rounded-xl border bg-card p-8 shadow-card">
          <h1 className="text-xl font-semibold">Acesso não liberado</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            O e-mail <span className="font-medium text-foreground">{emailParaLogin(session.user.email ?? "")}</span> não está cadastrado em nenhum setor. Peça ao administrador para liberar seu acesso.
          </p>
          <Button className="mt-6 w-full" variant="outline" onClick={sair}>
            <LogOut className="size-4" /> Sair
          </Button>
        </div>
      </main>
    );
  }

  if (!setor) {
    return (
      <div className="min-h-screen bg-background">
        <header className="border-b bg-card">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
            <p className="text-sm font-semibold">Administração de acessos · {emailParaLogin(session.user.email ?? "")}</p>
            <div className="flex items-center gap-2"><TourSistema abaAtual="admin" setor={null} admin /><Button variant="ghost" size="sm" onClick={sair}><LogOut className="size-4" /> Sair</Button></div>
          </div>
        </header>
        <main className="mx-auto max-w-4xl grid gap-4 px-4 py-6" data-tour-area="admin">
          <AbaAcessos />
          {(pedidosAntigosSemEmpresa.data ?? []).length > 0 && <AbaClassificarEmpresas pedidos={pedidosAntigosSemEmpresa.data ?? []} />}
        </main>
      </div>
    );
  }

  const lista = pedidos.data ?? [];
  const minhaFila = lista.filter((p) => p.setor_destino === setor && p.status === "aguardando");
  const meusPendentes = lista.filter((p) => p.setor_origem === setor && p.status === "aguardando");
  const devolvidos = pendenciasDevolvidos;
  const hoje = new Date().toDateString();
  // Confirmados hoje: pedidos que este setor recebeu e confirmou, separados por empresa.
  const confirmadosHoje = lista.filter(
    (p) => p.status === "confirmado" && p.resolvido_em && new Date(p.resolvido_em).toDateString() === hoje && p.setor_destino === setor,
  );
  const ORDEM_EMPRESAS = ["10", "30", "20", "09"] as const;
  const confirmadosPorEmpresa = ORDEM_EMPRESAS.map((codigo) => ({
    nome: EMPRESA_LABEL[codigo],
    valor: confirmadosHoje.filter((p) => p.empresa_codigo === codigo).length,
  }));
  const totalConfirmadosHoje = confirmadosPorEmpresa.reduce((soma, e) => soma + e.valor, 0);

  const stats = [
    { label: "Na minha fila", valor: minhaFila.length, tom: "text-accent" },
    { label: "Enviados aguardando", valor: meusPendentes.length, tom: "text-foreground" },
    { label: "Devolvidos p/ mim", valor: devolvidos.length, tom: "text-destructive" },
    { label: "Confirmados hoje", valor: totalConfirmadosHoje, tom: "text-success", detalhe: confirmadosPorEmpresa },
  ];

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <FileText className="size-5" />
            </div>
            <div>
              <p className="text-base font-bold leading-tight">Conferência de Pedidos</p>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>Setor</span>
                <span className="rounded-md bg-primary/10 px-2 py-0.5 text-sm font-bold text-primary">{SETOR_LABEL[setor]}</span>
                <span aria-hidden="true">·</span>
                <span className="text-xs">{emailParaLogin(session.user.email ?? "")}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <TourSistema abaAtual={abaAtiva} setor={setor} admin={admin} />
            <Button variant="ghost" size="sm" onClick={sair}>
              <LogOut className="size-4" /> Sair
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map((s) =>
            "detalhe" in s && s.detalhe ? (
              <div key={s.label} className="rounded-lg border bg-card p-4 text-center shadow-card">
                <p className="text-sm font-bold">{s.label}:</p>
                <p className={`mt-1 font-mono text-4xl font-bold ${s.tom}`}>{s.valor}</p>
                <ul className="mx-auto mt-3 grid w-fit grid-cols-2 gap-x-6 gap-y-1 text-sm">
                  {s.detalhe.map((d) => (
                    <li key={d.nome} className="flex justify-between gap-2">
                      <span className="font-semibold">{d.nome}:</span>
                      <span className="font-mono">{d.valor}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div key={s.label} className="rounded-lg border bg-card p-4 shadow-card">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">{s.label}</p>
                <p className={`mt-1 font-mono text-3xl font-semibold ${s.tom}`}>{s.valor}</p>
              </div>
            ),
          )}
        </section>

        {(minhaFila.length > 0 || devolvidos.length > 0) && (
          <section className="mt-5 grid gap-2" aria-label="Avisos de pendências">
            {minhaFila.length > 0 && (
              <div className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 ${vencidas.some((p) => p.aba === "conferencia") ? "border-destructive bg-destructive/10" : "border-warning bg-warning/10"}`}>
                <div className="flex min-w-0 items-start gap-2">
                  {vencidas.some((p) => p.aba === "conferencia") ? <AlertTriangle className="mt-0.5 size-5 text-destructive" /> : <Clock className="mt-0.5 size-5 text-warning" />}
                  <div>
                    <p className="text-sm font-semibold">{minhaFila.length} pedido(s) aguardando conferência</p>
                    <p className="text-xs text-muted-foreground">A fila precisa ser conferida: confirme o recebimento físico ou registre a devolução.</p>
                    {maisAntigaConferencia && <p className="mt-1 text-xs font-medium">Pendência mais antiga: há {tempoPendente(maisAntigaConferencia.desde)}.</p>}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => setAbaAtiva("conferencia")} disabled={!!abaBloqueada && abaBloqueada !== "conferencia"}>
                  Ir para Conferência <ArrowRight className="size-4" />
                </Button>
              </div>
            )}
            {devolvidos.length > 0 && (
              <div className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 ${vencidas.some((p) => p.aba === "devolvidos") ? "border-destructive bg-destructive/10" : "border-warning bg-warning/10"}`}>
                <div className="flex min-w-0 items-start gap-2">
                  {vencidas.some((p) => p.aba === "devolvidos") ? <AlertTriangle className="mt-0.5 size-5 text-destructive" /> : <Clock className="mt-0.5 size-5 text-warning" />}
                  <div>
                    <p className="text-sm font-semibold">{devolvidos.length} pedido(s) devolvido(s) aguardando providência</p>
                    <p className="text-xs text-muted-foreground">Verifique o motivo e corrija/reenvie o pedido ou exclua o registro, se necessário.</p>
                    {maisAntigaDevolvido && <p className="mt-1 text-xs font-medium">Devolução mais antiga: há {tempoPendente(maisAntigaDevolvido.desde)}.</p>}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => setAbaAtiva("devolvidos")} disabled={!!abaBloqueada && abaBloqueada !== "devolvidos"}>
                  Ir para Devolvidos <ArrowRight className="size-4" />
                </Button>
              </div>
            )}
          </section>
        )}
        {abaBloqueada && (
          <div role="alert" className="mt-3 rounded-lg border-2 border-destructive bg-destructive/10 p-4">
            <p className="flex items-center gap-2 font-semibold text-destructive"><AlertTriangle className="size-5" /> Setor temporariamente bloqueado</p>
            <p className="mt-1 text-sm">Há uma pendência há mais de 8 horas sem devolutiva. Para continuar usando o sistema, regularize primeiro a fila de {abaBloqueada === "conferencia" ? "Conferência" : "Devolvidos"}. As demais telas ficam bloqueadas até a atualização da pendência.</p>
          </div>
        )}

        <Tabs value={abaAtiva} onValueChange={(value) => {
          if (!abaBloqueada || value === abaBloqueada) setAbaAtiva(value);
        }} className="mt-6">
          <TabsList className="flex h-auto flex-wrap justify-start">
            <TabsTrigger value="conferencia" disabled={!!abaBloqueada && abaBloqueada !== "conferencia"}>Conferência ({minhaFila.length})</TabsTrigger>
            <TabsTrigger value="enviar" disabled={!!abaBloqueada}>Enviar pedidos</TabsTrigger>
            <TabsTrigger value="devolvidos" disabled={!!abaBloqueada && abaBloqueada !== "devolvidos"}>Devolvidos ({devolvidos.length})</TabsTrigger>
            <TabsTrigger value="busca" disabled={!!abaBloqueada}>Buscar pedido</TabsTrigger>
            <TabsTrigger value="consulta-diaria" disabled={!!abaBloqueada}>Consulta diária</TabsTrigger>
            {setor === "FINANCEIRO" && <TabsTrigger value="controle-financeiro" disabled={!!abaBloqueada}>Pedidos parados ({(controleFinanceiro.data ?? []).length})</TabsTrigger>}
            {admin && (pedidosAntigosSemEmpresa.data ?? []).length > 0 && <TabsTrigger value="empresas-antigas" disabled={!!abaBloqueada}>Empresas antigas ({(pedidosAntigosSemEmpresa.data ?? []).length})</TabsTrigger>}
            {admin && <TabsTrigger value="acessos" disabled={!!abaBloqueada}>Acessos</TabsTrigger>}
          </TabsList>
          <TabsContent value="conferencia" data-tour-area="conferencia"><AbaConferencia pedidos={minhaFila} email={session.user.email ?? ""} setor={setor} /></TabsContent>
          <TabsContent value="enviar" data-tour-area="enviar"><AbaEnviar setor={setor} email={session.user.email ?? ""} pendentes={meusPendentes} /></TabsContent>
          <TabsContent value="devolvidos" data-tour-area="devolvidos"><AbaDevolvidos pedidos={devolvidos} /></TabsContent>
          <TabsContent value="busca" data-tour-area="busca"><AbaBusca setor={setor} /></TabsContent>
          <TabsContent value="consulta-diaria" data-tour-area="consulta-diaria"><AbaConsultaDiaria setor={setor} /></TabsContent>
          {setor === "FINANCEIRO" && <TabsContent value="controle-financeiro" data-tour-area="controle-financeiro"><AbaPendentesFinanceiro pedidos={controleFinanceiro.data ?? []} email={session.user.email ?? ""} /></TabsContent>}
          {admin && (pedidosAntigosSemEmpresa.data ?? []).length > 0 && <TabsContent value="empresas-antigas" data-tour-area="empresas-antigas"><AbaClassificarEmpresas pedidos={pedidosAntigosSemEmpresa.data ?? []} /></TabsContent>}
          {admin && <TabsContent value="acessos" data-tour-area="acessos"><AbaAcessos /></TabsContent>}
        </Tabs>
      </main>
    </div>
  );
}
