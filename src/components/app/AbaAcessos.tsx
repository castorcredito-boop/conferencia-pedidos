import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SETORES, SETOR_LABEL, type Setor } from "@/lib/pedidos";

export function AbaAcessos() {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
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
    mutationFn: async (v: { email: string; setor: Setor }) => {
      const { error } = await supabase.from("acessos").upsert(v);
      if (error) throw error;
    },
    onSuccess: () => {
      setEmail("");
      toast.success("Acesso salvo");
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
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) {
      toast.error("E-mail inválido");
      return;
    }
    salvar.mutate({ email: e, setor });
  }

  return (
    <div className="mt-4 space-y-4">
      <form onSubmit={enviar} className="flex flex-wrap gap-2 rounded-lg border bg-card p-4 shadow-card">
        <Input className="min-w-64 flex-1" placeholder="email@castor.ind.br" value={email} onChange={(e) => setEmail(e.target.value)} />
        <select className="h-9 rounded-md border bg-background px-3 text-sm" value={setor} onChange={(e) => setSetor(e.target.value as Setor)}>
          {SETORES.map((s) => <option key={s} value={s}>{SETOR_LABEL[s]}</option>)}
        </select>
        <Button type="submit" disabled={salvar.isPending}>Liberar acesso</Button>
      </form>
      <p className="text-xs text-muted-foreground">Cada e-mail fica preso a um setor. Para mudar de setor, cadastre o mesmo e-mail de novo com o setor novo.</p>
      {SETORES.map((s) => {
        const itens = (acessos.data ?? []).filter((a) => a.setor === s);
        return (
          <div key={s} className="rounded-lg border bg-card shadow-card">
            <p className="border-b px-4 py-2 text-sm font-semibold">{SETOR_LABEL[s]} ({itens.length})</p>
            {itens.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">Nenhum e-mail.</p>}
            {itens.map((a) => (
              <div key={a.email} className="flex items-center justify-between border-b px-4 py-2 text-sm last:border-0">
                <span>{a.email}</span>
                <Button variant="ghost" size="sm" onClick={() => confirm(`Remover acesso de ${a.email}?`) && remover.mutate(a.email)}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
