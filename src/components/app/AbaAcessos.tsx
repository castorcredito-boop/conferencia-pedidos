import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, Trash2, Database, HardDriveDownload, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SETORES, SETOR_LABEL, type Setor } from "@/lib/pedidos";
import { emailParaLogin } from "@/lib/login";
import { salvarUsuario } from "@/lib/usuarios";

type MonitorData = {
  database: {
    capturado_em: string;
    banco_bytes: number;
    pedidos: number;
    eventos: number;
    retiradas: number;
    acessos: number;
    tabelas: { tabela: string; bytes: number }[];
  };
  history: { capturado_em: string; banco_bytes: number; pedidos: number; eventos: number; retiradas: number; acessos: number }[];
  latest_backup: string | null;
  backup_configured: boolean;
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function PainelInfraestrutura() {
  const qc = useQueryClient();
  const monitor = useQuery({
    queryKey: ["admin-monitoramento"],
    refetchInterval: 60000,
    queryFn: async (): Promise<MonitorData> => {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Sessão expirada. Entre novamente.");
      const response = await fetch("/api/admin/monitor", { headers: { Authorization: `Bearer ${token}` } });
      const body = await response.json() as MonitorData & { error?: string };
      if (!response.ok) throw new Error(body.error || "Não foi possível consultar o monitoramento.");
      return body;
    },
  });
  const backup = useMutation({
    mutationFn: async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Sessão expirada. Entre novamente.");
      const response = await fetch("/api/admin/backup", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      const body = await response.json() as { ok?: boolean; backup?: { files: number }; error?: string };
      if (!response.ok) throw new Error(body.error || "Falha ao iniciar backup.");
      return body;
    },
    onSuccess: () => {
      toast.success("Backup concluído e armazenado no Cloudflare R2.");
      qc.invalidateQueries({ queryKey: ["admin-monitoramento"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const data = monitor.data;
  const percent = data ? Math.min(100, data.database.banco_bytes / (500 * 1024 * 1024) * 100) : 0;

  return (
    <section className="rounded-lg border bg-card p-4 shadow-card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-semibold"><Database className="size-4" /> Saúde e proteção do banco</h2>
          <p className="text-xs text-muted-foreground">Área exclusiva do administrador · atualização automática a cada minuto</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => monitor.refetch()} disabled={monitor.isFetching}>
          <RefreshCw className="size-4" /> Atualizar
        </Button>
      </div>
      {monitor.isError && <p role="alert" className="text-sm text-destructive">{(monitor.error as Error).message}</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-md bg-muted p-3"><p className="text-xs text-muted-foreground">Banco utilizado</p><p className="text-xl font-semibold">{formatBytes(data.database.banco_bytes)}</p><p className="text-xs text-muted-foreground">{percent.toFixed(1)}% de 500 MB (referência Free)</p></div>
            <div className="rounded-md bg-muted p-3"><p className="text-xs text-muted-foreground">Pedidos</p><p className="text-xl font-semibold">{data.database.pedidos.toLocaleString("pt-BR")}</p></div>
            <div className="rounded-md bg-muted p-3"><p className="text-xs text-muted-foreground">Eventos do histórico</p><p className="text-xl font-semibold">{data.database.eventos.toLocaleString("pt-BR")}</p></div>
            <div className="rounded-md bg-muted p-3"><p className="text-xs text-muted-foreground">Acessos cadastrados</p><p className="text-xl font-semibold">{data.database.acessos.toLocaleString("pt-BR")}</p></div>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} /></div>
          <div className="space-y-1">
            <p className="text-sm font-medium">Tamanho por tabela</p>
            {data.database.tabelas.map((t) => <div key={t.tabela} className="flex justify-between gap-3 text-sm"><span>{t.tabela}</span><span className="font-mono text-muted-foreground">{formatBytes(t.bytes)}</span></div>)}
          </div>
          <div className="space-y-2 border-t pt-3">
            <p className="text-sm font-medium">Evolução diária do banco</p>
            {data.history.length === 0 ? <p className="text-xs text-muted-foreground">O histórico começará a ser preenchido após a primeira execução diária do Worker.</p> : (
              <div className="space-y-2">
                {data.history.slice(0, 7).reverse().map((item) => {
                  const max = Math.max(...data.history.slice(0, 7).map((point) => point.banco_bytes), 1);
                  return <div key={item.capturado_em} className="grid grid-cols-[6rem_1fr_5rem] items-center gap-2 text-xs">
                    <span className="text-muted-foreground">{new Date(item.capturado_em).toLocaleDateString("pt-BR")}</span>
                    <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(1, item.banco_bytes / max * 100)}%` }} /></div>
                    <span className="text-right font-mono">{formatBytes(item.banco_bytes)}</span>
                  </div>;
                })}
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground">Medição: {new Date(data.database.capturado_em).toLocaleString("pt-BR")}</p>
          <div className="border-t pt-3 space-y-2">
            <div className="flex items-center gap-2"><HardDriveDownload className="size-4" /><span className="text-sm font-medium">Backup independente</span></div>
            <p className="text-sm text-muted-foreground">{data.backup_configured ? (data.latest_backup ? `Último backup: ${data.latest_backup}` : "Bucket configurado; aguardando o primeiro backup.") : "Bucket R2 ainda não configurado no Cloudflare."}</p>
            <Button size="sm" onClick={() => backup.mutate()} disabled={!data.backup_configured || backup.isPending}>
              <HardDriveDownload className="size-4" /> {backup.isPending ? "Gerando backup..." : "Executar backup agora"}
            </Button>
          </div>
        </>
      )}
      {!data && monitor.isLoading && <p className="text-sm text-muted-foreground">Carregando indicadores...</p>}
    </section>
  );
}

export function AbaAcessos() {
  const qc = useQueryClient();
  const [login, setLogin] = useState("");
  const [setor, setSetor] = useState<Setor>("FINANCEIRO");

  const acessos = useQuery({
    queryKey: ["acessos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("acessos").select("*").order("setor").order("email");
      if (error) throw error;
      return data;
    },
  });

  const salvar = useMutation({
    mutationFn: (v: { login: string; setor: Setor | null }) => salvarUsuario(v),
    onSuccess: (r, v) => {
      setLogin("");
      toast.success(v.setor ? (r.criado ? "Usuário criado. Senha de primeiro acesso: 123456" : "Usuário salvo e senha resetada para 123456") : "Senha resetada para 123456");
      qc.invalidateQueries({ queryKey: ["acessos"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remover = useMutation({
    mutationFn: async (e: string) => {
      const { error } = await supabase.from("acessos").delete().eq("email", e);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["acessos"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  function enviar(ev: React.FormEvent) {
    ev.preventDefault();
    if (!login.trim()) return;
    salvar.mutate({ login, setor });
  }

  return (
    <div className="mt-4 space-y-4">\n      <PainelInfraestrutura />
      <form onSubmit={enviar} className="flex flex-wrap gap-2 rounded-lg border bg-card p-4 shadow-card">
        <Input className="min-w-64 flex-1" placeholder="Login (ex.: joao.silva)" value={login} onChange={(e) => setLogin(e.target.value)} />
        <select className="h-9 rounded-md border bg-background px-3 text-sm" value={setor} onChange={(e) => setSetor(e.target.value as Setor)}>
          {SETORES.map((s) => <option key={s} value={s}>{SETOR_LABEL[s]}</option>)}
        </select>
        <Button type="submit" disabled={salvar.isPending}>Criar usuário</Button>
      </form>
      <p className="text-xs text-muted-foreground">O usuário entra com o login e a senha 123456 e cria a própria senha. Se esquecer, clique na chave para resetar para 123456. Para mudar de setor, crie o mesmo login de novo com o setor novo.</p>
      {SETORES.map((s) => {
        const itens = (acessos.data ?? []).filter((a) => a.setor === s);
        return (
          <div key={s} className="rounded-lg border bg-card shadow-card">
            <p className="border-b px-4 py-2 text-sm font-semibold">{SETOR_LABEL[s]} ({itens.length})</p>
            {itens.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">Nenhum usuário.</p>}
            {itens.map((a) => (
              <div key={a.email} className="flex items-center justify-between border-b px-4 py-2 text-sm last:border-0">
                <span>{emailParaLogin(a.email)}{a.trocar_senha && <span className="ml-2 text-xs text-muted-foreground">(aguardando 1º acesso)</span>}</span>
                <div>
                  <Button variant="ghost" size="sm" title="Resetar senha para 123456" onClick={() => confirm(`Resetar a senha de ${emailParaLogin(a.email)} para 123456?`) && salvar.mutate({ login: a.email, setor: null })}>
                    <KeyRound className="size-4" />
                  </Button>
                  <Button variant="ghost" size="sm" title="Remover acesso" onClick={() => confirm(`Remover acesso de ${emailParaLogin(a.email)}?`) && remover.mutate(a.email)}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
