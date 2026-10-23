import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Login } from "@/components/app/Login";
import { loginEhDeHoje } from "@/lib/login";
import { Sistema } from "@/components/app/Sistema";

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => { if (data.session && !loginEhDeHoje()) { await supabase.auth.signOut(); setSession(null); return; } setSession(data.session); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    const verificarDia = () => { if (!loginEhDeHoje()) { setSession(null); void supabase.auth.signOut(); } };
    const timer = window.setInterval(verificarDia, 30000);
    window.addEventListener("focus", verificarDia);
    return () => { data.subscription.unsubscribe(); window.clearInterval(timer); window.removeEventListener("focus", verificarDia); };
  }, []);

  if (session === undefined) return <div className="min-h-screen bg-background" />;
  if (!session) return <Login />;
  return <Sistema session={session} />;
}
