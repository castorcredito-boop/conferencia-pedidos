import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { LogOut, FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SETOR_LABEL, type Pedido, type Setor } from "@/lib/pedidos";
import { AbaEnviar, AbaConferencia, AbaDevolvidos, AbaBusca, AbaRegistros } from "./Abas";
import { AbaAcessos } from "./AbaAcessos";
import { TrocarSenha } from "./TrocarSenha";
import { emailParaLogin } from "@/lib/login";

export function Sistema({ session }: { session: Session }) {
  const qc = useQueryClient();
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
    queryKey: ["pedidos"],
    enabled: !!perfil.data?.setor && !perfil.data?.trocar,
    refetchInterval: 10000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      // Busca em páginas de 1000 (limite do servidor por consulta). Confirmados: só últimos 60 dias.
      const desde = new Date(Date.now() - 60 * 864e5).toISOString();
      const todos: Pedido[] = [];
      for (let de = 0; true; de += 1000) {
        const { data, error } = await supabase
          .from("pedidos")
          .select("*")
          .is("excluido_em", null)
          .or(`status.neq.confirmado,updated_at.gte.${desde}`)
          .order("seq", { ascending: true })
          .range(de, de + 999);
        if (error) throw error;
        todos.push(...(data as Pedido[]));
        if (data.length < 1000) break;
      }
      return todos;
    },
  });

  useEffect(() => {
    const ch = supabase
      .channel("pedidos-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "pedidos" }, () => {
        qc.invalidateQueries({ queryKey: ["pedidos"] });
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
            <Button variant="ghost" size="sm" onClick={sair}><LogOut className="size-4" /> Sair</Button>
          </div>
        </header>
        <main className="mx-auto max-w-3xl px-4 py-6"><AbaAcessos /></main>
      </div>
    );
  }

  const lista = pedidos.data ?? [];
  const minhaFila = lista.filter((p) => p.setor_destino === setor && p.status === "aguardando");
  const meusPendentes = lista.filter((p) => p.setor_origem === setor && p.status === "aguardando");
  const devolvidos = lista.filter((p) => p.setor_origem === setor && p.status === "devolvido");
  const hoje = new Date().toDateString();
  const confirmadosHoje = lista.filter(
    (p) => p.status === "confirmado" && p.resolvido_em && new Date(p.resolvido_em).toDateString() === hoje && (p.setor_destino === setor || p.setor_origem === setor),
  );

  const stats = [
    { label: "Na minha fila", valor: minhaFila.length, tom: "text-accent" },
    { label: "Enviados aguardando", valor: meusPendentes.length, tom: "text-foreground" },
    { label: "Devolvidos p/ mim", valor: devolvidos.length, tom: "text-destructive" },
    { label: "Confirmados hoje", valor: confirmadosHoje.length, tom: "text-success" },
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
              <p className="text-sm font-semibold leading-tight">Conferência de Pedidos</p>
              <p className="text-xs text-muted-foreground">
                Setor <span className="font-medium text-foreground">{SETOR_LABEL[setor]}</span> · {emailParaLogin(session.user.email ?? "")}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={sair}>
            <LogOut className="size-4" /> Sair
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="rounded-lg border bg-card p-4 shadow-card">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">{s.label}</p>
              <p className={`mt-1 font-mono text-3xl font-semibold ${s.tom}`}>{s.valor}</p>
            </div>
          ))}
        </section>

        <Tabs defaultValue="conferencia" className="mt-6">
          <TabsList className="flex h-auto flex-wrap justify-start">
            <TabsTrigger value="conferencia">Conferência ({minhaFila.length})</TabsTrigger>
            <TabsTrigger value="enviar">Enviar pedidos</TabsTrigger>
            <TabsTrigger value="devolvidos">Devolvidos ({devolvidos.length})</TabsTrigger>
            <TabsTrigger value="busca">Buscar pedido</TabsTrigger>
            <TabsTrigger value="registros">Registros</TabsTrigger>
            {admin && <TabsTrigger value="acessos">Acessos</TabsTrigger>}
          </TabsList>
          <TabsContent value="conferencia"><AbaConferencia pedidos={minhaFila} email={session.user.email ?? ""} setor={setor} /></TabsContent>
          <TabsContent value="enviar"><AbaEnviar setor={setor} email={session.user.email ?? ""} pendentes={meusPendentes} /></TabsContent>
          <TabsContent value="devolvidos"><AbaDevolvidos pedidos={devolvidos} /></TabsContent>
          <TabsContent value="busca"><AbaBusca /></TabsContent>
          <TabsContent value="registros"><AbaRegistros pedidos={lista} setor={setor} /></TabsContent>
          {admin && <TabsContent value="acessos"><AbaAcessos /></TabsContent>}
        </Tabs>
      </main>
    </div>
  );
}
