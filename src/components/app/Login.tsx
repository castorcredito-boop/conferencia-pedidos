import { useState } from "react";
import { toast } from "sonner";
import { FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginParaEmail, marcarLoginHoje } from "@/lib/login";

export function Login() {
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    const email = loginParaEmail(login);
    if (!email || !senha) { toast.error("Informe login e senha."); return; }
    setCarregando(true);
    marcarLoginHoje();
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    setCarregando(false);
    if (error) toast.error("Login ou senha incorretos. Se esqueceu a senha, peça ao administrador para resetar.");
  }

  async function google() {
    marcarLoginHoje();
    const r = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } });
    if (r.error) toast.error("Não foi possível entrar com o Google.");
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4">
      <form onSubmit={entrar} className="w-full max-w-sm rounded-xl border bg-card p-8 shadow-card">
        <div className="mb-6 flex size-12 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <FileText className="size-6" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">Conferência de Pedidos</h1>
        <p className="mt-2 text-sm text-muted-foreground">Entre com o login e a senha criados pelo administrador.</p>
        <div className="mt-6 grid gap-2"><Label>Login</Label><Input autoFocus autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} /></div>
        <div className="mt-4 grid gap-2"><Label>Senha</Label><Input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} /></div>
        <Button type="submit" disabled={carregando} className="mt-6 w-full" size="lg">{carregando ? "Entrando..." : "Entrar"}</Button>
        <p className="mt-4 text-center text-xs text-muted-foreground">Primeiro acesso: senha 123456.</p>
        <Button type="button" variant="link" onClick={google} className="mt-4 w-full text-xs">Administrador: entrar com Google</Button>
      </form>
    </main>
  );
}
