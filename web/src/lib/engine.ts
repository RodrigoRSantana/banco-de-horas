export interface Ganha {
  id: number;
  data: string; // YYYY-MM-DD
  tipo: "Feriado" | "Tolerância" | "Acerto 40h";
  horas_trabalhadas: number;
  horas_ganhas: number;
  saldo_restante: number;
  observacao: string;
}

export interface Folga {
  id: number;
  data_folga: string; // YYYY-MM-DD
  horas_usadas: number;
  origem: string;
  observacao: string;
}

export interface Configs {
  horas_por_dia: number;
  data_corte_regra: string;
  horas_padrao_feriado: number;
  validade_meses: number;
}

export function fmtH(horas: number): string {
  const h = Math.round(horas * 100) / 100;
  return Number.isInteger(h) ? `${h}h` : `${h}h`;
}

export function fmtDias(horas: number, horasPorDia = 8): string {
  if (horasPorDia <= 0) return fmtH(horas);
  const sinal = horas < 0 ? "-" : "";
  const abs = Math.abs(horas);
  const dias = Math.floor(abs / horasPorDia);
  const resto = Math.round((abs % horasPorDia) * 100) / 100;
  if (dias === 0) return `${sinal}${fmtH(resto)}`;
  if (resto === 0) return `${sinal}${dias} dia${dias > 1 ? "s" : ""}`;
  return `${sinal}${dias} dia${dias > 1 ? "s" : ""} e ${fmtH(resto)}`;
}

export function fmtDataBR(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
}

interface SaldoItem {
  id: number;
  data: string;
  tipo: string;
  saldo: number;
}

function consumirSaldos(
  saldos: SaldoItem[],
  fData: string,
  horasNecInicial: number,
  filtroTipo: "ACERTO" | "TOLER" | "FERIADO" | "NAO_ACERTO" | null = null
): { horasNec: number; origem: string } {
  let horasNec = horasNecInicial;
  let origem = "";

  for (const item of saldos) {
    if (horasNec <= 0) break;
    const tipoUpper = item.tipo.toUpperCase();
    const isAcerto = tipoUpper.includes("ACERTO");
    const isToler = tipoUpper.includes("TOLER");
    if (filtroTipo === "ACERTO" && !isAcerto) continue;
    if (filtroTipo === "NAO_ACERTO" && isAcerto) continue;
    if (filtroTipo === "TOLER" && !isToler) continue;
    if (filtroTipo === "FERIADO" && (isToler || isAcerto)) continue;
    if (item.saldo > 0 && item.data <= fData) {
      const desc = Math.round(Math.min(horasNec, item.saldo) * 10000) / 10000;
      item.saldo = Math.round((item.saldo - desc) * 10000) / 10000;
      horasNec = Math.round((horasNec - desc) * 10000) / 10000;
      origem += `${fmtH(desc)} (${fmtDataBR(item.data)}); `;
    }
  }
  return { horasNec, origem };
}

export function recalcularSaldosEOrigens(
  ganhas: Ganha[],
  folgas: Folga[],
  dataCorte = "2025-11-12"
): {
  ganhasAtualizadas: { id: number; saldo_restante: number }[];
  folgasAtualizadas: { id: number; origem: string; faltou: number }[];
} {
  const saldos: SaldoItem[] = [...ganhas]
    .sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id)
    .map((g) => ({ id: g.id, data: g.data, tipo: g.tipo, saldo: Number(g.horas_ganhas) }));

  const folgasOrd = [...folgas].sort(
    (a, b) => a.data_folga.localeCompare(b.data_folga) || a.id - b.id
  );

  const folgasAtualizadas: { id: number; origem: string; faltou: number }[] = [];

  for (const f of folgasOrd) {
    let horasNec = Number(f.horas_usadas);
    let origemTotal = "";

    // Prioridade 0 (sempre 1º a gozar): Acerto 40h
    const r0 = consumirSaldos(saldos, f.data_folga, horasNec, "ACERTO");
    horasNec = r0.horasNec;
    origemTotal += r0.origem;

    if (f.data_folga <= dataCorte) {
      const r = consumirSaldos(saldos, f.data_folga, horasNec, "NAO_ACERTO");
      horasNec = r.horasNec;
      origemTotal += r.origem;
    } else {
      const r1 = consumirSaldos(saldos, f.data_folga, horasNec, "TOLER");
      horasNec = r1.horasNec;
      origemTotal += r1.origem;
      const r2 = consumirSaldos(saldos, f.data_folga, horasNec, "FERIADO");
      horasNec = r2.horasNec;
      origemTotal += r2.origem;
    }

    if (horasNec > 0) {
      origemTotal += `[⚠️ Faltou ${fmtH(horasNec)} no saldo]`;
    }

    folgasAtualizadas.push({ id: f.id, origem: origemTotal, faltou: horasNec });
  }

  return {
    ganhasAtualizadas: saldos.map((s) => ({ id: s.id, saldo_restante: s.saldo })),
    folgasAtualizadas,
  };
}

export function simularFolga(
  ganhas: Ganha[],
  folgas: Folga[],
  dataFolga: string,
  horasDesejadas: number,
  dataCorte = "2025-11-12"
) {
  const simId = Number.MAX_SAFE_INTEGER;
  const folgasComSim: Folga[] = [
    ...folgas,
    { id: simId, data_folga: dataFolga, horas_usadas: horasDesejadas, origem: "", observacao: "" },
  ];
  const { ganhasAtualizadas, folgasAtualizadas } = recalcularSaldosEOrigens(
    ganhas,
    folgasComSim,
    dataCorte
  );
  const simRes = folgasAtualizadas.find((f) => f.id === simId)!;
  const saldoMap = new Map(ganhasAtualizadas.map((g) => [g.id, g.saldo_restante]));

  let saldoAcerto = 0;
  let saldoToler = 0;
  let saldoFeriado = 0;
  for (const g of ganhas) {
    const rest = saldoMap.get(g.id) ?? 0;
    const t = g.tipo.toUpperCase();
    if (t.includes("ACERTO")) saldoAcerto += rest;
    else if (t.includes("TOLER")) saldoToler += rest;
    else saldoFeriado += rest;
  }

  return {
    origem: simRes.origem,
    faltou: simRes.faltou,
    saldoAposTotal: Math.round((saldoAcerto + saldoToler + saldoFeriado) * 100) / 100,
    saldoAposAcerto: Math.round(saldoAcerto * 100) / 100,
    saldoAposToler: Math.round(saldoToler * 100) / 100,
    saldoAposFeriado: Math.round(saldoFeriado * 100) / 100,
  };
}

export function analisarVencimento(ganhas: Ganha[], validadeMeses = 12) {
  const hoje = new Date();
  const limite = new Date(hoje);
  limite.setMonth(limite.getMonth() - validadeMeses);
  const limiteStr = limite.toISOString().slice(0, 10);

  const antigas = ganhas
    .filter((g) => Number(g.saldo_restante) > 0 && g.data <= limiteStr)
    .sort((a, b) => a.data.localeCompare(b.data));

  const totalAntigas =
    Math.round(antigas.reduce((acc, g) => acc + Number(g.saldo_restante), 0) * 100) / 100;

  return { antigas, totalAntigas };
}
