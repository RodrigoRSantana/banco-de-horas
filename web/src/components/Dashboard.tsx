"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Download,
  LogOut,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import {
  carregarTudo,
  excluirRegistro,
  recalcularNoSupabase,
  salvarConfigs,
  salvarFolga,
  salvarGanha,
} from "@/lib/db";
import {
  analisarVencimento,
  Configs,
  Folga,
  fmtDataBR,
  fmtDias,
  fmtH,
  Ganha,
  simularFolga,
} from "@/lib/engine";
import { exportarExcelRH } from "@/lib/exportExcel";
import { exportarExtratoPDF } from "@/lib/exportPdf";
import { getFeriadosPortugal } from "@/lib/feriadosPT";
import { supabase } from "@/lib/supabase";
import {
  DiasAbertosBar,
  DonutSaldo,
  EvolucaoChart,
  FluxoMensal,
  MapaAtividade,
} from "./Charts";

type Tab = "visao" | "historico" | "simulador" | "config";

export function Dashboard() {
  const [ganhas, setGanhas] = useState<Ganha[]>([]);
  const [folgas, setFolgas] = useState<Folga[]>([]);
  const [configs, setConfigs] = useState<Configs>({
    horas_por_dia: 8,
    data_corte_regra: "2025-11-12",
    horas_padrao_feriado: 6,
    validade_meses: 12,
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("visao");

  // Filtros histórico
  const [histTipo, setHistTipo] = useState<"ganhas" | "folgas">("ganhas");
  const [anoFiltro, setAnoFiltro] = useState<string>("Todos");
  const [busca, setBusca] = useState("");

  // Simulador
  const [simData, setSimData] = useState(() => new Date().toISOString().slice(0, 10));
  const [simHoras, setSimHoras] = useState<number>(8);

  // Modais & Toast
  const [modalGanha, setModalGanha] = useState<{ open: boolean; edit?: Ganha }>({ open: false });
  const [modalFolga, setModalFolga] = useState<{ open: boolean; edit?: Folga }>({ open: false });
  const [modalExcluir, setModalExcluir] = useState<{
    open: boolean;
    tabela: "ganhas" | "folgas";
    id: number;
    label: string;
  } | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await carregarTudo();
      setGanhas(data.ganhas);
      setFolgas(data.folgas);
      setConfigs(data.configs);
      setSimHoras(data.configs.horas_por_dia);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const totalGozadas = useMemo(
    () => folgas.reduce((s, f) => s + f.horas_usadas, 0),
    [folgas]
  );
  const totalRestante = useMemo(
    () => ganhas.reduce((s, g) => s + g.saldo_restante, 0),
    [ganhas]
  );
  const totalGanhas = totalGozadas + totalRestante;
  const saldoAcerto = useMemo(
    () =>
      ganhas
        .filter((g) => g.tipo.toUpperCase().includes("ACERTO"))
        .reduce((s, g) => s + g.saldo_restante, 0),
    [ganhas]
  );
  const saldoToler = useMemo(
    () =>
      ganhas
        .filter((g) => g.tipo.toUpperCase().includes("TOLER"))
        .reduce((s, g) => s + g.saldo_restante, 0),
    [ganhas]
  );
  const saldoFeriado = useMemo(
    () =>
      ganhas
        .filter((g) => !g.tipo.toUpperCase().includes("TOLER") && !g.tipo.toUpperCase().includes("ACERTO"))
        .reduce((s, g) => s + g.saldo_restante, 0),
    [ganhas]
  );

  const { totalAntigas } = useMemo(
    () => analisarVencimento(ganhas, configs.validade_meses),
    [ganhas, configs.validade_meses]
  );

  const simRes = useMemo(
    () => simularFolga(ganhas, folgas, simData, simHoras, configs.data_corte_regra),
    [ganhas, folgas, simData, simHoras, configs.data_corte_regra]
  );

  const anosDisponiveis = useMemo(() => {
    const s = new Set<string>();
    ganhas.forEach((g) => s.add(g.data.slice(0, 4)));
    folgas.forEach((f) => s.add(f.data_folga.slice(0, 4)));
    return [...s].sort((a, b) => b.localeCompare(a));
  }, [ganhas, folgas]);

  const ganhasFiltradas = useMemo(
    () =>
      ganhas.filter((g) => {
        if (anoFiltro !== "Todos" && !g.data.startsWith(anoFiltro)) return false;
        if (busca) {
          const q = busca.toLowerCase();
          return (
            g.tipo.toLowerCase().includes(q) ||
            g.observacao.toLowerCase().includes(q) ||
            fmtDataBR(g.data).includes(q)
          );
        }
        return true;
      }),
    [ganhas, anoFiltro, busca]
  );

  const folgasFiltradas = useMemo(
    () =>
      folgas.filter((f) => {
        if (anoFiltro !== "Todos" && !f.data_folga.startsWith(anoFiltro)) return false;
        if (busca) {
          const q = busca.toLowerCase();
          return (
            f.origem.toLowerCase().includes(q) ||
            f.observacao.toLowerCase().includes(q) ||
            fmtDataBR(f.data_folga).includes(q)
          );
        }
        return true;
      }),
    [folgas, anoFiltro, busca]
  );

  let statusPill = {
    cls: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
    txt: `✅ Saldo saudável · ${fmtDias(totalRestante, configs.horas_por_dia)}`,
  };
  if (totalRestante <= 0) {
    statusPill = {
      cls: "bg-rose-500/15 text-rose-300 border-rose-400/30",
      txt: "🚨 Sem saldo disponível",
    };
  } else if (totalRestante < configs.horas_por_dia) {
    statusPill = {
      cls: "bg-amber-500/15 text-amber-300 border-amber-400/30",
      txt: `⚠️ Saldo baixo (${fmtH(totalRestante)})`,
    };
  } else if (totalAntigas > 0) {
    statusPill = {
      cls: "bg-amber-500/15 text-amber-300 border-amber-400/30",
      txt: `⏳ ${fmtH(totalAntigas)} com +${configs.validade_meses} meses`,
    };
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* HERO HEADER */}
      <header className="rounded-2xl bg-[#131B2E]/90 border border-slate-700/50 p-5 sm:p-6 shadow-xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
              <Zap className="w-6 h-6 text-sky-400" /> Banco de Horas
            </h1>
            <span className={`text-xs font-semibold px-3 py-1 rounded-full border ${statusPill.cls}`}>
              {statusPill.txt}
            </span>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Sincronizado em tempo real com Supabase · Acesso web & celular
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setModalGanha({ open: true })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-3.5 py-2 text-xs sm:text-sm transition"
          >
            <Plus className="w-4 h-4" /> Ganhar
          </button>
          <button
            onClick={() => setModalFolga({ open: true })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-semibold px-3.5 py-2 text-xs sm:text-sm transition"
          >
            <Minus className="w-4 h-4" /> Gozar
          </button>
          <button
            onClick={() => exportarExcelRH(ganhas, folgas, configs.horas_por_dia)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-slate-200 font-medium px-3.5 py-2 text-xs sm:text-sm transition"
          >
            <Download className="w-4 h-4" /> Excel RH
          </button>
          <button
            onClick={() => exportarExtratoPDF(ganhas, folgas, configs.horas_por_dia)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-slate-200 font-medium px-3.5 py-2 text-xs sm:text-sm transition"
          >
            <Download className="w-4 h-4" /> PDF
          </button>
          <button
            onClick={async () => {
              setBusy(true);
              await recalcularNoSupabase(configs.data_corte_regra);
              await refresh();
              setBusy(false);
              showToast("✅ Histórico recalculado!");
            }}
            title="Recalcular FIFO"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-slate-200 p-2 text-xs transition"
          >
            <RefreshCw className={`w-4 h-4 ${busy ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={() => supabase.auth.signOut()}
            title="Sair"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-slate-300 p-2 text-xs transition"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* KPI CARDS */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {[
          {
            label: "Total Ganhas",
            val: fmtH(totalGanhas),
            sub: "Histórico acumulado",
            border: "border-t-emerald-400",
          },
          {
            label: "Total Gozadas",
            val: fmtH(totalGozadas),
            sub: `${totalGanhas > 0 ? ((totalGozadas / totalGanhas) * 100).toFixed(1) : 0}% utilizadas`,
            border: "border-t-rose-400",
          },
          {
            label: "Acerto 40h (1º)",
            val: fmtH(saldoAcerto),
            sub: `${totalRestante > 0 ? Math.round((saldoAcerto / totalRestante) * 100) : 0}% do saldo`,
            border: "border-t-violet-400",
          },
          {
            label: "Tolerância (2º)",
            val: fmtH(saldoToler),
            sub: `${totalRestante > 0 ? Math.round((saldoToler / totalRestante) * 100) : 0}% do saldo`,
            border: "border-t-emerald-300",
          },
          {
            label: "Feriados (3º)",
            val: fmtH(saldoFeriado),
            sub: `${totalRestante > 0 ? Math.round((saldoFeriado / totalRestante) * 100) : 0}% do saldo`,
            border: "border-t-sky-400",
          },
          {
            label: "Disponível",
            val: fmtDias(totalRestante, configs.horas_por_dia),
            sub: `${fmtH(totalRestante)} livres`,
            border: "border-t-indigo-400",
          },
        ].map((c) => (
          <div
            key={c.label}
            className={`rounded-xl bg-[#131B2E]/85 border border-slate-700/50 border-t-[3px] ${c.border} p-4 shadow-lg`}
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {c.label}
            </div>
            <div className="text-2xl font-bold text-slate-100 mt-1">{c.val}</div>
            <div className="text-xs text-slate-500 mt-1">{c.sub}</div>
          </div>
        ))}
      </section>

      {/* TABS */}
      <nav className="flex flex-wrap gap-2 bg-[#131B2E]/70 p-1.5 rounded-xl border border-slate-700/50">
        {[
          { id: "visao", label: "📊 Visão Geral" },
          { id: "historico", label: "🗃️ Histórico & Edição" },
          { id: "simulador", label: "🔮 Resumo & Simulador" },
          { id: "config", label: "⚙️ Configurações" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as Tab)}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition ${
              tab === t.id
                ? "bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {loading ? (
        <div className="rounded-2xl bg-[#131B2E]/80 border border-slate-700/50 p-12 text-center text-slate-400">
          Carregando dados do Supabase...
        </div>
      ) : (
        <>
          {/* TAB: VISÃO GERAL */}
          {tab === "visao" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 rounded-2xl bg-[#131B2E]/85 border border-slate-700/50 p-5">
                  <h2 className="text-base font-semibold text-slate-100 mb-3">
                    🥧 Composição do Saldo
                  </h2>
                  <DonutSaldo
                    saldoAcerto={saldoAcerto}
                    saldoToler={saldoToler}
                    saldoFeriado={saldoFeriado}
                  />
                </div>
                <div className="lg:col-span-7 rounded-2xl bg-[#131B2E]/85 border border-slate-700/50 p-5">
                  <h2 className="text-base font-semibold text-slate-100 mb-3">
                    📅 Dias Trabalhados Ainda Abertos
                  </h2>
                  <DiasAbertosBar ganhas={ganhas} />
                </div>
              </div>

              <div className="rounded-2xl bg-[#131B2E]/85 border border-slate-700/50 p-5">
                <h2 className="text-base font-semibold text-slate-100 mb-3">
                  📈 Evolução do Saldo ao Longo do Tempo
                </h2>
                <EvolucaoChart ganhas={ganhas} folgas={folgas} />
              </div>

              <div className="rounded-2xl bg-[#131B2E]/85 border border-slate-700/50 p-5">
                <h2 className="text-base font-semibold text-slate-100 mb-2">
                  🗓️ Mapa de Atividade Anual
                </h2>
                <MapaAtividade ganhas={ganhas} folgas={folgas} />
              </div>
            </div>
          )}

          {/* TAB: HISTÓRICO & EDIÇÃO */}
          {tab === "historico" && (
            <div className="rounded-2xl bg-[#131B2E]/85 border border-slate-700/50 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row gap-3 justify-between">
                <div className="inline-flex rounded-xl bg-slate-900/80 p-1 border border-slate-700/60">
                  <button
                    onClick={() => setHistTipo("ganhas")}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                      histTipo === "ganhas" ? "bg-emerald-500 text-slate-950" : "text-slate-300"
                    }`}
                  >
                    🟢 Entradas ({ganhas.length})
                  </button>
                  <button
                    onClick={() => setHistTipo("folgas")}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                      histTipo === "folgas" ? "bg-rose-500 text-white" : "text-slate-300"
                    }`}
                  >
                    🔴 Folgas ({folgas.length})
                  </button>
                </div>

                <div className="flex gap-2">
                  <select
                    value={anoFiltro}
                    onChange={(e) => setAnoFiltro(e.target.value)}
                    className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-200"
                  >
                    <option value="Todos">Todos os anos</option>
                    {anosDisponiveis.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                  <input
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Buscar obs, data ou tipo..."
                    className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-200 w-44 sm:w-64"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                {histTipo === "ganhas" ? (
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="text-slate-400 border-b border-slate-700/60">
                      <tr>
                        <th className="py-2.5 pr-3">Data</th>
                        <th className="py-2.5 pr-3">Tipo</th>
                        <th className="py-2.5 pr-3">Trab.</th>
                        <th className="py-2.5 pr-3">Ganhas</th>
                        <th className="py-2.5 pr-3">Restante</th>
                        <th className="py-2.5 pr-3">Observação</th>
                        <th className="py-2.5 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {ganhasFiltradas.map((g) => (
                        <tr key={g.id} className="hover:bg-slate-800/40">
                          <td className="py-2.5 pr-3 font-medium">{fmtDataBR(g.data)}</td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                g.tipo === "Acerto 40h"
                                  ? "bg-violet-500/15 text-violet-300"
                                  : g.tipo === "Tolerância"
                                  ? "bg-emerald-500/15 text-emerald-300"
                                  : "bg-sky-500/15 text-sky-300"
                              }`}
                            >
                              {g.tipo}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3">{fmtH(g.horas_trabalhadas)}</td>
                          <td className="py-2.5 pr-3">{fmtH(g.horas_ganhas)}</td>
                          <td className="py-2.5 pr-3 font-semibold text-slate-100">
                            {fmtH(g.saldo_restante)}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-400">{g.observacao || "—"}</td>
                          <td className="py-2.5 text-right space-x-1">
                            <button
                              onClick={() => setModalGanha({ open: true, edit: g })}
                              className="p-1.5 rounded-lg hover:bg-slate-700 text-sky-400"
                              title="Editar"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setModalExcluir({
                                  open: true,
                                  tabela: "ganhas",
                                  id: g.id,
                                  label: `${fmtDataBR(g.data)} · ${g.tipo} (${fmtH(g.horas_ganhas)})`,
                                })
                              }
                              className="p-1.5 rounded-lg hover:bg-slate-700 text-rose-400"
                              title="Excluir"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="text-slate-400 border-b border-slate-700/60">
                      <tr>
                        <th className="py-2.5 pr-3">Data</th>
                        <th className="py-2.5 pr-3">Horas</th>
                        <th className="py-2.5 pr-3">Origem (FIFO)</th>
                        <th className="py-2.5 pr-3">Observação</th>
                        <th className="py-2.5 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {folgasFiltradas.map((f) => (
                        <tr key={f.id} className="hover:bg-slate-800/40">
                          <td className="py-2.5 pr-3 font-medium">{fmtDataBR(f.data_folga)}</td>
                          <td className="py-2.5 pr-3 font-semibold">{fmtH(f.horas_usadas)}</td>
                          <td className="py-2.5 pr-3 text-slate-300 text-xs">{f.origem}</td>
                          <td className="py-2.5 pr-3 text-slate-400">{f.observacao || "—"}</td>
                          <td className="py-2.5 text-right space-x-1">
                            <button
                              onClick={() => setModalFolga({ open: true, edit: f })}
                              className="p-1.5 rounded-lg hover:bg-slate-700 text-sky-400"
                              title="Editar"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setModalExcluir({
                                  open: true,
                                  tabela: "folgas",
                                  id: f.id,
                                  label: `Folga de ${fmtDataBR(f.data_folga)} (${fmtH(f.horas_usadas)})`,
                                })
                              }
                              className="p-1.5 rounded-lg hover:bg-slate-700 text-rose-400"
                              title="Excluir"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* TAB: SIMULADOR & RESUMO */}
          {tab === "simulador" && (
            <div className="space-y-5">
              <div className="rounded-2xl bg-[#131B2E]/85 border border-slate-700/50 p-5 space-y-4">
                <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-400" /> Simulador de Folga
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                  <div className="md:col-span-3">
                    <label className="block text-xs text-slate-400 mb-1">Data pretendida</label>
                    <input
                      type="date"
                      value={simData}
                      onChange={(e) => setSimData(e.target.value)}
                      className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs text-slate-400 mb-1">Horas de folga</label>
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={simHoras}
                      onChange={(e) => setSimHoras(Number(e.target.value))}
                      className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                    />
                  </div>
                  <div className="md:col-span-7 space-y-2">
                    {simRes.faltou > 0 ? (
                      <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-4 py-2.5 text-sm text-rose-300">
                        Saldo insuficiente nessa data! Faltariam <b>{fmtH(simRes.faltou)}</b>.
                      </div>
                    ) : (
                      <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-2.5 text-sm text-emerald-300">
                        Folga viável! Saldo restante: <b>{fmtH(simRes.saldoAposTotal)}</b> (
                        {fmtDias(simRes.saldoAposTotal, configs.horas_por_dia)}).
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {simRes.origem
                        .split(";")
                        .map((p) => p.trim())
                        .filter(Boolean)
                        .map((chip, idx) => (
                          <span
                            key={idx}
                            className={`px-2.5 py-1 rounded-full text-xs border ${
                              chip.includes("Faltou")
                                ? "bg-rose-500/15 border-rose-400/30 text-rose-300"
                                : "bg-sky-500/15 border-sky-400/30 text-sky-200"
                            }`}
                          >
                            {chip}
                          </span>
                        ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-[#131B2E]/85 border border-slate-700/50 p-5">
                <h2 className="text-base font-semibold text-slate-100 mb-2">
                  📆 Fluxo Mensal (Últimos 12 Meses)
                </h2>
                <FluxoMensal ganhas={ganhas} folgas={folgas} />
              </div>
            </div>
          )}

          {/* TAB: CONFIGURAÇÕES */}
          {tab === "config" && (
            <ConfigPanel
              configs={configs}
              onSave={async (next) => {
                await salvarConfigs(next);
                await refresh();
              }}
            />
          )}
        </>
      )}

      {/* MODAL GANHA */}
      {modalGanha.open && (
        <ModalGanha
          edit={modalGanha.edit}
          configs={configs}
          onClose={() => setModalGanha({ open: false })}
          onSaved={async () => {
            const isEdit = Boolean(modalGanha.edit);
            setModalGanha({ open: false });
            await refresh();
            showToast(isEdit ? "✅ Entrada atualizada!" : "✅ Horas adicionadas com sucesso!");
          }}
        />
      )}

      {/* MODAL FOLGA */}
      {modalFolga.open && (
        <ModalFolga
          edit={modalFolga.edit}
          configs={configs}
          onClose={() => setModalFolga({ open: false })}
          onSaved={async () => {
            const isEdit = Boolean(modalFolga.edit);
            setModalFolga({ open: false });
            await refresh();
            showToast(isEdit ? "✅ Folga atualizada!" : "✅ Folga registrada e descontada!");
          }}
        />
      )}

      {/* MODAL CONFIRMAR EXCLUSÃO */}
      {modalExcluir?.open && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#131B2E] border border-slate-700 p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-100 flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-rose-400" /> Confirmar Exclusão
            </h3>
            <p className="text-sm text-slate-300">
              Tem certeza que deseja excluir <b className="text-slate-100">{modalExcluir.label}</b>?
              Os saldos serão recalculados automaticamente.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={excluindo}
                onClick={() => setModalExcluir(null)}
                className="rounded-xl px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={excluindo}
                onClick={async () => {
                  setExcluindo(true);
                  try {
                    await excluirRegistro(
                      modalExcluir.tabela,
                      modalExcluir.id,
                      configs.data_corte_regra
                    );
                    setModalExcluir(null);
                    await refresh();
                    showToast("🗑️ Registo excluído e saldos recalculados!");
                  } finally {
                    setExcluindo(false);
                  }
                }}
                className="rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-semibold px-4 py-2 text-sm disabled:opacity-50"
              >
                {excluindo ? "Excluindo..." : "Excluir"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOAST DE CONFIRMAÇÃO */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-[#131B2E] border border-emerald-400/40 text-emerald-200 px-4 py-3 text-sm font-medium shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}

function ConfigPanel({
  configs,
  onSave,
}: {
  configs: Configs;
  onSave: (c: Configs) => Promise<void>;
}) {
  const [form, setForm] = useState(configs);
  const [saving, setSaving] = useState(false);
  const [ok, setOk] = useState(false);

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        setOk(false);
        await onSave(form);
        setSaving(false);
        setOk(true);
      }}
      className="rounded-2xl bg-[#131B2E]/85 border border-slate-700/50 p-5 space-y-4 max-w-2xl"
    >
      <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
        <Settings className="w-4 h-4 text-sky-400" /> Regras e Parâmetros
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs text-slate-400 mb-1">Horas por dia útil</label>
          <input
            type="number"
            step={0.5}
            min={1}
            value={form.horas_por_dia}
            onChange={(e) => setForm({ ...form, horas_por_dia: Number(e.target.value) })}
            className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">Horas ganhas padrão (Feriado)</label>
          <input
            type="number"
            step={0.5}
            min={0.5}
            value={form.horas_padrao_feriado}
            onChange={(e) => setForm({ ...form, horas_padrao_feriado: Number(e.target.value) })}
            className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">
            Data de corte (priorizar Tolerância após)
          </label>
          <input
            type="date"
            value={form.data_corte_regra}
            onChange={(e) => setForm({ ...form, data_corte_regra: e.target.value })}
            className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">Alerta de horas paradas (meses)</label>
          <input
            type="number"
            min={1}
            value={form.validade_meses}
            onChange={(e) => setForm({ ...form, validade_meses: Number(e.target.value) })}
            className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm"
          />
        </div>
      </div>
      {ok && <p className="text-xs text-emerald-400">✅ Configurações salvas e recalculadas!</p>}
      <button
        type="submit"
        disabled={saving}
        className="rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold px-4 py-2 text-sm"
      >
        {saving ? "Salvando..." : "💾 Salvar e Recalcular"}
      </button>
    </form>
  );
}

function ModalGanha({
  edit,
  configs,
  onClose,
  onSaved,
}: {
  edit?: Ganha;
  configs: Configs;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [data, setData] = useState(edit?.data ?? new Date().toISOString().slice(0, 10));
  const [tipo, setTipo] = useState<"Feriado" | "Tolerância" | "Acerto 40h">(
    edit?.tipo ?? "Feriado"
  );
  const [ht, setHt] = useState(edit?.horas_trabalhadas ?? configs.horas_por_dia);
  const [hg, setHg] = useState(edit?.horas_ganhas ?? configs.horas_padrao_feriado);
  const [obs, setObs] = useState(edit?.observacao ?? "");
  const [saving, setSaving] = useState(false);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          await salvarGanha(
            { data, tipo, horas_trabalhadas: ht, horas_ganhas: hg, observacao: obs },
            configs.data_corte_regra,
            edit?.id
          );
          await onSaved();
        }}
        className="w-full max-w-md rounded-2xl bg-[#131B2E] border border-slate-700 p-6 space-y-4 shadow-2xl"
      >
        <h3 className="text-lg font-bold text-slate-100 flex items-center gap-2">
          <Calendar className="w-5 h-5 text-emerald-400" />
          {edit ? "Editar Entrada" : "Adicionar Horas Ganhas"}
        </h3>
        {!edit && (
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              ⚡ Preencher com Feriado Oficial (PT)
            </label>
            <select
              defaultValue=""
              onChange={(e) => {
                if (!e.target.value) return;
                const [fData, fNome] = e.target.value.split("|");
                setData(fData);
                setObs(fNome);
                const isToler = fNome.toLowerCase().includes("toler");
                setTipo(isToler ? "Tolerância" : "Feriado");
                setHg(isToler ? configs.horas_por_dia : configs.horas_padrao_feriado);
              }}
              className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-slate-200"
            >
              <option value="">Selecionar feriado de {data.slice(0, 4)}...</option>
              {getFeriadosPortugal(Number(data.slice(0, 4)) || new Date().getFullYear()).map((f) => (
                <option key={f.data} value={`${f.data}|${f.nome}`}>
                  {fmtDataBR(f.data)} · {f.nome}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Data</label>
            <input
              type="date"
              required
              value={data}
              onChange={(e) => setData(e.target.value)}
              className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Tipo</label>
            <select
              value={tipo}
              onChange={(e) => {
                const t = e.target.value as "Feriado" | "Tolerância" | "Acerto 40h";
                setTipo(t);
                if (!edit) {
                  setHg(t === "Feriado" ? configs.horas_padrao_feriado : configs.horas_por_dia);
                  if (t === "Acerto 40h" && !obs) {
                    setObs("Acerto RH (40h)");
                  }
                }
              }}
              className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm"
            >
              <option value="Acerto 40h">Acerto 40h (Prioritário)</option>
              <option value="Tolerância">Tolerância</option>
              <option value="Feriado">Feriado</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Trabalhadas</label>
            <input
              type="number"
              step={0.5}
              min={0.5}
              value={ht}
              onChange={(e) => setHt(Number(e.target.value))}
              className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Ganhas</label>
            <input
              type="number"
              step={0.5}
              min={0.5}
              value={hg}
              onChange={(e) => setHg(Number(e.target.value))}
              className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">Observação</label>
          <input
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            placeholder="Ex: Feriado 25 de Abril"
            className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-4 py-2 text-sm"
          >
            {saving ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </form>
    </div>
  );
}

function ModalFolga({
  edit,
  configs,
  onClose,
  onSaved,
}: {
  edit?: Folga;
  configs: Configs;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [dataFolga, setDataFolga] = useState(
    edit?.data_folga ?? new Date().toISOString().slice(0, 10)
  );
  const [horasUsadas, setHorasUsadas] = useState(edit?.horas_usadas ?? configs.horas_por_dia);
  const [obs, setObs] = useState(edit?.observacao ?? "");
  const [saving, setSaving] = useState(false);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          await salvarFolga(
            { data_folga: dataFolga, horas_usadas: horasUsadas, observacao: obs },
            configs.data_corte_regra,
            edit?.id
          );
          await onSaved();
        }}
        className="w-full max-w-md rounded-2xl bg-[#131B2E] border border-slate-700 p-6 space-y-4 shadow-2xl"
      >
        <h3 className="text-lg font-bold text-slate-100 flex items-center gap-2">
          <Calendar className="w-5 h-5 text-rose-400" />
          {edit ? "Editar Folga" : "Registrar Folga"}
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Data da Folga</label>
            <input
              type="date"
              required
              value={dataFolga}
              onChange={(e) => setDataFolga(e.target.value)}
              className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Horas Utilizadas</label>
            <input
              type="number"
              step={0.5}
              min={0.5}
              value={horasUsadas}
              onChange={(e) => setHorasUsadas(Number(e.target.value))}
              className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">Observação</label>
          <input
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            placeholder="Ex: Folga combinada"
            className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-semibold px-4 py-2 text-sm"
          >
            {saving ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </form>
    </div>
  );
}
