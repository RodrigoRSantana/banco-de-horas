"use client";

import { useState } from "react";
import { Lock, Zap } from "lucide-react";
import { supabase } from "@/lib/supabase";

export function AuthGate() {
  const [modo, setModo] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ type: "error" | "ok"; text: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMsg(null);
    try {
      if (modo === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMsg({
          type: "ok",
          text: "Conta criada! Se o Supabase pedir confirmação de e-mail, verifique sua caixa de entrada; caso contrário já pode entrar.",
        });
      }
    } catch (err: unknown) {
      const text = err instanceof Error ? err.message : "Erro ao autenticar";
      setMsg({ type: "error", text });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#131B2E]/90 border border-slate-700/50 p-7 shadow-2xl backdrop-blur">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center mb-3">
            <Zap className="w-6 h-6 text-sky-400" />
          </div>
          <h1 className="text-2xl font-bold text-slate-100">Banco de Horas</h1>
          <p className="text-sm text-slate-400 mt-1">
            {modo === "login" ? "Entre para acessar seu saldo na nuvem" : "Crie sua conta pessoal"}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">E-mail</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seu@email.com"
              className="w-full rounded-xl bg-slate-900/90 border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">Senha</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl bg-slate-900/90 border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-sky-400"
            />
          </div>

          {msg && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                msg.type === "error"
                  ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                  : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              }`}
            >
              {msg.text}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white font-semibold py-2.5 text-sm transition disabled:opacity-50"
          >
            <Lock className="w-4 h-4" />
            {loading ? "Aguarde..." : modo === "login" ? "Entrar" : "Criar Conta"}
          </button>
        </form>

        <div className="mt-5 text-center">
          <button
            type="button"
            onClick={() => {
              setModo(modo === "login" ? "signup" : "login");
              setMsg(null);
            }}
            className="text-xs text-sky-400 hover:text-sky-300"
          >
            {modo === "login" ? "Primeira vez? Criar conta" : "Já tenho conta · Entrar"}
          </button>
        </div>
      </div>
    </div>
  );
}
