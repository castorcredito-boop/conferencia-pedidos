import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SETORES, SETOR_LABEL, type Setor } from "@/lib/pedidos";
import { emailParaLogin } from "@/lib/login";
import { salvarUsuario } from "@/lib/usuarios";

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
    <div className="mt-4 space-y-4">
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
