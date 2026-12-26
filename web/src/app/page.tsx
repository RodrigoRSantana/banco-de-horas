"use client";

import { useEffect, useState } from "react";
import { Session } from "@supabase/supabase-js";
import { AuthGate } from "@/components/AuthGate";
import { Dashboard } from "@/components/Dashboard";
import { supabase } from "@/lib/supabase";

export default function HomePage() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, sess) => {
      setSession(sess);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">
        Carregando...
      </div>
    );
  }

  return session ? <Dashboard /> : <AuthGate />;
}
