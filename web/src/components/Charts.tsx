"use client";

import { useMemo, useState } from "react";
import { Folga, fmtDataBR, fmtH, Ganha } from "@/lib/engine";

export function DonutSaldo({
  saldoAcerto,
  saldoToler,
  saldoFeriado,
}: {
  saldoAcerto: number;
  saldoToler: number;
  saldoFeriado: number;
}) {
  const total = saldoAcerto + saldoToler + saldoFeriado;
  const radius = 58;
  const circ = 2 * Math.PI * radius;
  const acertoPct = total > 0 ? saldoAcerto / total : 0;
  const tolerPct = total > 0 ? saldoToler / total : 0;
  const feriadoPct = total > 0 ? saldoFeriado / total : 0;

  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-6 py-2">
      <div className="relative w-40 h-40 shrink-0">
        <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
          <circle
            cx="80"
            cy="80"
            r={radius}
            fill="none"
            stroke="rgba(148,163,184,0.12)"
            strokeWidth="20"
          />
          {total > 0 && (
            <>
              <circle
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke="#38BDF8"
                strokeWidth="20"
                strokeDasharray={`${feriadoPct * circ} ${circ}`}
                strokeDashoffset={0}
              />
              <circle
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke="#34D399"
                strokeWidth="20"
                strokeDasharray={`${tolerPct * circ} ${circ}`}
                strokeDashoffset={-(feriadoPct * circ)}
              />
              <circle
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke="#A78BFA"
                strokeWidth="20"
                strokeDasharray={`${acertoPct * circ} ${circ}`}
                strokeDashoffset={-((feriadoPct + tolerPct) * circ)}
              />
            </>
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-bold text-slate-100">{fmtH(total)}</span>
          <span className="text-xs text-slate-400">livres</span>
        </div>
      </div>

      <div className="space-y-2.5 text-sm w-full sm:w-auto">
        <div className="flex items-center justify-between gap-6">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-violet-400 inline-block" />
            <span className="text-slate-300">Acerto 40h (1º)</span>
          </div>
          <span className="font-semibold text-slate-100">{fmtH(saldoAcerto)}</span>
        </div>
        <div className="flex items-center justify-between gap-6">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-emerald-400 inline-block" />
            <span className="text-slate-300">Tolerância (2º)</span>
          </div>
          <span className="font-semibold text-slate-100">{fmtH(saldoToler)}</span>
        </div>
        <div className="flex items-center justify-between gap-6">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-sky-400 inline-block" />
            <span className="text-slate-300">Feriados (3º)</span>
          </div>
          <span className="font-semibold text-slate-100">{fmtH(saldoFeriado)}</span>
        </div>
      </div>
    </div>
  );
}

export function DiasAbertosBar({ ganhas }: { ganhas: Ganha[] }) {
  const abertos = useMemo(
    () =>
      [...ganhas]
        .filter((g) => g.saldo_restante > 0)
        .sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id),
    [ganhas]
  );

  if (abertos.length === 0) {
    return <p className="text-sm text-slate-400 py-8 text-center">Nenhum saldo restante para exibir.</p>;
  }

  const maxH = Math.max(...abertos.map((a) => a.saldo_restante), 1);

  return (
    <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
      {abertos.map((item) => {
        const pct = Math.max((item.saldo_restante / maxH) * 100, 6);
        const tipoUp = item.tipo.toUpperCase();
        const isAcerto = tipoUp.includes("ACERTO");
        const isToler = tipoUp.includes("TOLER");
        const textColor = isAcerto ? "text-violet-400" : isToler ? "text-emerald-400" : "text-sky-400";
        const barColor = isAcerto ? "bg-violet-400" : isToler ? "bg-emerald-400" : "bg-sky-400";
        return (
          <div key={item.id} className="group">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-300 font-medium">
                {fmtDataBR(item.data)} ·{" "}
                <span className={textColor}>{item.tipo}</span>
                {item.observacao ? ` — ${item.observacao}` : ""}
              </span>
              <span className="font-semibold text-slate-100">{fmtH(item.saldo_restante)}</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-800/80 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${barColor}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function EvolucaoChart({ ganhas, folgas }: { ganhas: Ganha[]; folgas: Folga[] }) {
  const [janela, setJanela] = useState<"3M" | "6M" | "1A" | "Tudo">("Tudo");

  const pontos = useMemo(() => {
    const eventos = new Map<string, { g: number; f: number }>();
    for (const g of ganhas) {
      const cur = eventos.get(g.data) ?? { g: 0, f: 0 };
      cur.g += g.horas_ganhas;
      eventos.set(g.data, cur);
    }
    for (const f of folgas) {
      const cur = eventos.get(f.data_folga) ?? { g: 0, f: 0 };
      cur.f += f.horas_usadas;
      eventos.set(f.data_folga, cur);
    }
    const datas = [...eventos.keys()].sort();
    let acG = 0;
    let acF = 0;
    const serie = datas.map((d) => {
      const e = eventos.get(d)!;
      acG += e.g;
      acF += e.f;
      return { data: d, ganhas: acG, gozadas: acF, saldo: acG - acF };
    });

    if (janela === "Tudo" || serie.length === 0) return serie;
    const meses = janela === "3M" ? 3 : janela === "6M" ? 6 : 12;
    const corte = new Date();
    corte.setMonth(corte.getMonth() - meses);
    const corteStr = corte.toISOString().slice(0, 10);
    const filtrado = serie.filter((p) => p.data >= corteStr);
    return filtrado.length > 0 ? filtrado : serie.slice(-1);
  }, [ganhas, folgas, janela]);

  if (pontos.length === 0) {
    return <p className="text-sm text-slate-400 py-8 text-center">Sem dados para evolução.</p>;
  }

  const W = 760;
  const H = 220;
  const padL = 38;
  const padR = 14;
  const padT = 14;
  const padB = 28;
  const maxY = Math.max(...pontos.map((p) => Math.max(p.ganhas, p.gozadas, p.saldo)), 10);
  const minY = Math.min(...pontos.map((p) => p.saldo), 0);
  const spanY = maxY - minY || 1;

  const toX = (i: number) =>
    pontos.length === 1 ? W / 2 : padL + (i / (pontos.length - 1)) * (W - padL - padR);
  const toY = (v: number) => padT + ((maxY - v) / spanY) * (H - padT - padB);

  const pathLine = (key: "ganhas" | "gozadas" | "saldo") =>
    pontos.map((p, i) => `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(p[key]).toFixed(1)}`).join(" ");

  const areaSaldo = `${pathLine("saldo")} L${toX(pontos.length - 1).toFixed(1)},${toY(0).toFixed(
    1
  )} L${toX(0).toFixed(1)},${toY(0).toFixed(1)} Z`;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-4 text-xs text-slate-300">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" /> Saldo
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" /> Ganhas (acum.)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-400 inline-block" /> Gozadas (acum.)
          </span>
        </div>
        <div className="inline-flex rounded-lg bg-slate-900/90 p-1 border border-slate-700/60">
          {(["3M", "6M", "1A", "Tudo"] as const).map((op) => (
            <button
              key={op}
              onClick={() => setJanela(op)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                janela === op ? "bg-sky-500 text-white" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {op}
            </button>
          ))}
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 overflow-visible">
        {[0, 0.5, 1].map((t) => {
          const val = minY + t * spanY;
          const y = toY(val);
          return (
            <g key={t}>
              <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="rgba(148,163,184,0.12)" />
              <text x={padL - 6} y={y + 4} textAnchor="end" className="fill-slate-500 text-[10px]">
                {Math.round(val)}h
              </text>
            </g>
          );
        })}
        <path d={areaSaldo} fill="rgba(56,189,248,0.14)" />
        <path d={pathLine("ganhas")} fill="none" stroke="#10B981" strokeWidth="2" />
        <path d={pathLine("gozadas")} fill="none" stroke="#F43F5E" strokeWidth="2" />
        <path d={pathLine("saldo")} fill="none" stroke="#38BDF8" strokeWidth="2.5" />
        <text x={padL} y={H - 6} className="fill-slate-500 text-[10px]">
          {fmtDataBR(pontos[0].data)}
        </text>
        <text x={W - padR} y={H - 6} textAnchor="end" className="fill-slate-500 text-[10px]">
          {fmtDataBR(pontos[pontos.length - 1].data)}
        </text>
      </svg>
    </div>
  );
}

export function MapaAtividade({
  ganhas,
  folgas,
}: {
  ganhas: Ganha[];
  folgas: Folga[];
}) {
  const anos = useMemo(() => {
    const s = new Set<number>([new Date().getFullYear()]);
    ganhas.forEach((g) => s.add(Number(g.data.slice(0, 4))));
    folgas.forEach((f) => s.add(Number(f.data_folga.slice(0, 4))));
    return [...s].sort((a, b) => b - a);
  }, [ganhas, folgas]);

  const [ano, setAno] = useState<number>(anos[0] ?? new Date().getFullYear());
  const [hoverInfo, setHoverInfo] = useState<string>("Passe o mouse ou toque num dia");

  const grid = useMemo(() => {
    const mov = new Map<string, number>();
    ganhas.forEach((g) => {
      if (g.data.startsWith(`${ano}-`)) mov.set(g.data, (mov.get(g.data) ?? 0) + g.horas_ganhas);
    });
    folgas.forEach((f) => {
      if (f.data_folga.startsWith(`${ano}-`))
        mov.set(f.data_folga, (mov.get(f.data_folga) ?? 0) - f.horas_usadas);
    });

    const start = new Date(Date.UTC(ano, 0, 1));
    const end = new Date(Date.UTC(ano, 11, 31));
    const weeks: { date: string; val: number; dow: number }[][] = [];
    let currentWeek: { date: string; val: number; dow: number }[] = [];

    const startDow = (start.getUTCDay() + 6) % 7; // Mon=0..Sun=6
    for (let i = 0; i < startDow; i++) {
      currentWeek.push({ date: "", val: 0, dow: i });
    }

    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
      const iso = d.toISOString().slice(0, 10);
      const dow = (d.getUTCDay() + 6) % 7;
      currentWeek.push({ date: iso, val: mov.get(iso) ?? 0, dow });
      if (dow === 6) {
        weeks.push(currentWeek);
        currentWeek = [];
      }
    }
    if (currentWeek.length > 0) weeks.push(currentWeek);
    return weeks;
  }, [ganhas, folgas, ano]);

  const cellColor = (val: number, hasDate: boolean) => {
    if (!hasDate) return "bg-transparent";
    if (val > 0) return "bg-emerald-400";
    if (val < 0) return "bg-rose-500";
    return "bg-slate-800/90";
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <span className="text-xs text-slate-400">{hoverInfo}</span>
        <select
          value={ano}
          onChange={(e) => setAno(Number(e.target.value))}
          className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-200"
        >
          {anos.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>
      <div className="overflow-x-auto pb-2">
        <div className="inline-flex gap-1">
          {grid.map((week, wi) => (
            <div key={wi} className="flex flex-col gap-1">
              {week.map((cell, di) => (
                <div
                  key={`${wi}-${di}`}
                  onMouseEnter={() => {
                    if (cell.date) {
                      setHoverInfo(
                        `${fmtDataBR(cell.date)} · Movimento: ${cell.val > 0 ? "+" : ""}${cell.val}h`
                      );
                    }
                  }}
                  onClick={() => {
                    if (cell.date) {
                      setHoverInfo(
                        `${fmtDataBR(cell.date)} · Movimento: ${cell.val > 0 ? "+" : ""}${cell.val}h`
                      );
                    }
                  }}
                  className={`w-3 h-3 rounded-[3px] transition-transform hover:scale-125 ${cellColor(
                    cell.val,
                    Boolean(cell.date)
                  )}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-4 text-[11px] text-slate-400 mt-2">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-400 inline-block" /> Dia ganho
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[2px] bg-rose-500 inline-block" /> Folga gozada
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[2px] bg-slate-800 inline-block" /> Sem movimento
        </span>
      </div>
    </div>
  );
}

export function FluxoMensal({ ganhas, folgas }: { ganhas: Ganha[]; folgas: Folga[] }) {
  const meses = useMemo(() => {
    const map = new Map<string, { g: number; f: number }>();
    ganhas.forEach((g) => {
      const m = g.data.slice(0, 7);
      const cur = map.get(m) ?? { g: 0, f: 0 };
      cur.g += g.horas_ganhas;
      map.set(m, cur);
    });
    folgas.forEach((f) => {
      const m = f.data_folga.slice(0, 7);
      const cur = map.get(m) ?? { g: 0, f: 0 };
      cur.f += f.horas_usadas;
      map.set(m, cur);
    });
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-12)
      .map(([mes, v]) => ({ mes, ...v }));
  }, [ganhas, folgas]);

  if (meses.length === 0) {
    return <p className="text-sm text-slate-400 py-6 text-center">Sem dados mensais.</p>;
  }

  const maxV = Math.max(...meses.map((m) => Math.max(m.g, m.f)), 8);

  return (
    <div className="grid grid-cols-6 sm:grid-cols-12 gap-2 items-end h-44 pt-4">
      {meses.map((m) => (
        <div key={m.mes} className="flex flex-col items-center h-full justify-end gap-1">
          <div className="flex items-end gap-1 h-32 w-full justify-center">
            <div
              title={`${m.mes} Ganhas: ${fmtH(m.g)}`}
              className="w-2.5 rounded-t bg-emerald-400/90"
              style={{ height: `${Math.max((m.g / maxV) * 100, m.g > 0 ? 6 : 0)}%` }}
            />
            <div
              title={`${m.mes} Gozadas: ${fmtH(m.f)}`}
              className="w-2.5 rounded-t bg-rose-500/90"
              style={{ height: `${Math.max((m.f / maxV) * 100, m.f > 0 ? 6 : 0)}%` }}
            />
          </div>
          <span className="text-[10px] text-slate-400">{m.mes.slice(2)}</span>
        </div>
      ))}
    </div>
  );
}
