import { useState } from "react";
import { toast } from "sonner";
import { PackageCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export function Login() {
  const [carregando, setCarregando] = useState(false);

  async function entrar() {
    setCarregando(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      toast.error("Não foi possível entrar com o Google.");
      setCarregando(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4">
      <div className="w-full max-w-sm rounded-xl border bg-card p-8 shadow-card">
        <div className="mb-6 flex size-12 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <PackageCheck className="size-6" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">Conferência de Pedidos</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Envio, conferência física e devolutivas entre Financeiro, Comercial e Logística.
        </p>
        <Button onClick={entrar} disabled={carregando} className="mt-8 w-full" size="lg">
          Entrar com Google
        </Button>
      </div>
    </main>
  );
}
