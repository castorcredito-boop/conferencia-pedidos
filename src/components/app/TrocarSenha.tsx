import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SENHA_INICIAL } from "@/lib/login";

export function TrocarSenha({ onPronto, onSair }: { onPronto: () => void; onSair: () => void }) {
  const [s1, setS1] = useState("");
  const [s2, setS2] = useState("");
  const [ok, setOk] = useState(false);

  async function salvar(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (s1.length < 6) { toast.error("A senha precisa ter pelo menos 6 caracteres."); return; }
    if (s1 === SENHA_INICIAL) { toast.error("Escolha uma senha diferente da de primeiro acesso."); return; }
    if (s1 !== s2) { toast.error("As senhas não conferem."); return; }
    setOk(true);
    const { error } = await supabase.auth.updateUser({ password: s1 });
    if (error) { setOk(false); toast.error("Não foi possível salvar a senha. Tente outra."); return; }
    const { error: erroMarca } = await supabase.rpc("senha_trocada");
    if (erroMarca) { setOk(false); toast.error("Senha salva, mas não foi possível concluir. Tente novamente."); return; }
    toast.success("Senha criada com sucesso.");
    onPronto();
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4">
      <form onSubmit={salvar} className="w-full max-w-sm rounded-xl border bg-card p-8 shadow-card">
        <h1 className="text-xl font-semibold">Crie sua senha</h1>
        <p className="mt-2 text-sm text-muted-foreground">Este é seu primeiro acesso (ou sua senha foi resetada). Crie uma senha pessoal.</p>
        <div className="mt-6 grid gap-2"><Label>Nova senha</Label><Input type="password" autoComplete="new-password" value={s1} onChange={(e) => setS1(e.target.value)} /></div>
        <div className="mt-4 grid gap-2"><Label>Repita a senha</Label><Input type="password" autoComplete="new-password" value={s2} onChange={(e) => setS2(e.target.value)} /></div>
        <Button type="submit" className="mt-6 w-full" disabled={ok}>Salvar senha</Button>
        <Button type="button" variant="ghost" className="mt-2 w-full" onClick={onSair}>Sair</Button>
      </form>
    </main>
  );
}
