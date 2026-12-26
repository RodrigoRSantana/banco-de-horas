import { Configs, Folga, Ganha } from "./engine";
import { supabase } from "./supabase";

let legacyClaimed = false;

export async function carregarTudo(): Promise<{
  ganhas: Ganha[];
  folgas: Folga[];
  configs: Configs;
}> {
  if (!legacyClaimed) {
    await supabase.rpc("claim_legacy_data");
    legacyClaimed = true;
  }

  const [resG, resF, resC] = await Promise.all([
    supabase.from("ganhas").select("*").order("data", { ascending: false }).order("id", { ascending: false }),
    supabase.from("folgas").select("*").order("data_folga", { ascending: false }).order("id", { ascending: false }),
    supabase.from("configuracoes").select("*"),
  ]);

  if (resG.error) throw resG.error;
  if (resF.error) throw resF.error;
  if (resC.error) throw resC.error;

  const cfgMap = new Map<string, string>((resC.data ?? []).map((r) => [r.chave, r.valor]));
  const configs: Configs = {
    horas_por_dia: Number(cfgMap.get("horas_por_dia") ?? 8),
    data_corte_regra: cfgMap.get("data_corte_regra") ?? "2025-11-12",
    horas_padrao_feriado: Number(cfgMap.get("horas_padrao_feriado") ?? 6),
    validade_meses: Number(cfgMap.get("validade_meses") ?? 12),
  };

  return {
    ganhas: (resG.data ?? []).map((g) => ({
      ...g,
      horas_trabalhadas: Number(g.horas_trabalhadas),
      horas_ganhas: Number(g.horas_ganhas),
      saldo_restante: Number(g.saldo_restante),
    })),
    folgas: (resF.data ?? []).map((f) => ({
      ...f,
      horas_usadas: Number(f.horas_usadas),
    })),
    configs,
  };
}

export async function recalcularNoSupabase(dataCorte: string): Promise<void> {
  const { error } = await supabase.rpc("recalcular_banco", { p_data_corte: dataCorte });
  if (error) throw error;
}

export async function salvarGanha(
  payload: Omit<Ganha, "id" | "saldo_restante">,
  dataCorte: string,
  editId?: number
): Promise<void> {
  if (editId !== undefined) {
    const { error } = await supabase.from("ganhas").update(payload).eq("id", editId);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("ganhas")
      .insert({ ...payload, saldo_restante: payload.horas_ganhas });
    if (error) throw error;
  }
  await recalcularNoSupabase(dataCorte);
}

export async function salvarFolga(
  payload: Omit<Folga, "id" | "origem">,
  dataCorte: string,
  editId?: number
): Promise<void> {
  if (editId !== undefined) {
    const { error } = await supabase.from("folgas").update(payload).eq("id", editId);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("folgas").insert({ ...payload, origem: "" });
    if (error) throw error;
  }
  await recalcularNoSupabase(dataCorte);
}

export async function excluirRegistro(
  tabela: "ganhas" | "folgas",
  id: number,
  dataCorte: string
): Promise<void> {
  const { error } = await supabase.from(tabela).delete().eq("id", id);
  if (error) throw error;
  await recalcularNoSupabase(dataCorte);
}

export async function salvarConfigs(configs: Configs): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) throw new Error("Usuário não autenticado.");

  const rows = [
    { user_id: userId, chave: "horas_por_dia", valor: String(configs.horas_por_dia) },
    { user_id: userId, chave: "data_corte_regra", valor: configs.data_corte_regra },
    { user_id: userId, chave: "horas_padrao_feriado", valor: String(configs.horas_padrao_feriado) },
    { user_id: userId, chave: "validade_meses", valor: String(configs.validade_meses) },
  ];
  const { error } = await supabase
    .from("configuracoes")
    .upsert(rows, { onConflict: "user_id,chave" });
  if (error) throw error;
  await recalcularNoSupabase(configs.data_corte_regra);
}
