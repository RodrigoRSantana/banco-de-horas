import { describe, expect, it } from "vitest";
import {
  analisarVencimento,
  Folga,
  Ganha,
  recalcularSaldosEOrigens,
  simularFolga,
} from "./engine";

describe("Motor FIFO (engine.ts)", () => {
  it("consome por ordem cronológica antes da data de corte e prioriza Tolerância após", () => {
    const ganhas: Ganha[] = [
      { id: 1, data: "2025-10-01", tipo: "Feriado", horas_trabalhadas: 8, horas_ganhas: 6, saldo_restante: 6, observacao: "" },
      { id: 2, data: "2025-10-10", tipo: "Tolerância", horas_trabalhadas: 8, horas_ganhas: 8, saldo_restante: 8, observacao: "" },
      { id: 3, data: "2025-11-15", tipo: "Feriado", horas_trabalhadas: 8, horas_ganhas: 6, saldo_restante: 6, observacao: "" },
    ];
    const folgas: Folga[] = [
      { id: 1, data_folga: "2025-10-20", horas_usadas: 6, origem: "", observacao: "" },
      { id: 2, data_folga: "2025-12-01", horas_usadas: 8, origem: "", observacao: "" },
    ];

    const res = recalcularSaldosEOrigens(ganhas, folgas, "2025-11-12");
    const map = new Map(res.ganhasAtualizadas.map((g) => [g.id, g.saldo_restante]));
    expect(map.get(1)).toBe(0);
    expect(map.get(2)).toBe(0);
    expect(map.get(3)).toBe(6);
    expect(res.folgasAtualizadas[1].origem).toContain("10/10/2025");
  });

  it("desempata entradas na mesma data pelo menor id", () => {
    const ganhas: Ganha[] = [
      { id: 10, data: "2026-01-10", tipo: "Feriado", horas_trabalhadas: 8, horas_ganhas: 6, saldo_restante: 6, observacao: "" },
      { id: 11, data: "2026-01-10", tipo: "Feriado", horas_trabalhadas: 4, horas_ganhas: 3, saldo_restante: 3, observacao: "" },
    ];
    const folgas: Folga[] = [
      { id: 1, data_folga: "2026-01-15", horas_usadas: 6, origem: "", observacao: "" },
    ];

    const res = recalcularSaldosEOrigens(ganhas, folgas);
    const map = new Map(res.ganhasAtualizadas.map((g) => [g.id, g.saldo_restante]));
    expect(map.get(10)).toBe(0);
    expect(map.get(11)).toBe(3);
  });

  it("não consome horas lançadas no futuro", () => {
    const ganhas: Ganha[] = [
      { id: 1, data: "2026-05-01", tipo: "Feriado", horas_trabalhadas: 8, horas_ganhas: 6, saldo_restante: 6, observacao: "" },
    ];
    const folgas: Folga[] = [
      { id: 1, data_folga: "2026-04-01", horas_usadas: 6, origem: "", observacao: "" },
    ];

    const res = recalcularSaldosEOrigens(ganhas, folgas);
    expect(res.ganhasAtualizadas[0].saldo_restante).toBe(6);
    expect(res.folgasAtualizadas[0].faltou).toBe(6);
  });

  it("simula folga sem mutar entradas originais", () => {
    const ganhas: Ganha[] = [
      { id: 1, data: "2026-01-01", tipo: "Tolerância", horas_trabalhadas: 8, horas_ganhas: 8, saldo_restante: 8, observacao: "" },
      { id: 2, data: "2026-02-01", tipo: "Feriado", horas_trabalhadas: 8, horas_ganhas: 6, saldo_restante: 6, observacao: "" },
    ];
    const res = simularFolga(ganhas, [], "2026-03-01", 8);
    expect(res.faltou).toBe(0);
    expect(res.saldoAposTotal).toBe(6);
    expect(res.saldoAposToler).toBe(0);
    expect(res.saldoAposFeriado).toBe(6);
  });

  it("consome Acerto 40h com prioridade zero antes de Tolerância e Feriado", () => {
    const ganhas: Ganha[] = [
      { id: 1, data: "2025-12-01", tipo: "Tolerância", horas_trabalhadas: 8, horas_ganhas: 8, saldo_restante: 8, observacao: "" },
      { id: 2, data: "2025-12-10", tipo: "Feriado", horas_trabalhadas: 8, horas_ganhas: 6, saldo_restante: 6, observacao: "" },
      { id: 3, data: "2026-01-02", tipo: "Acerto 40h", horas_trabalhadas: 16, horas_ganhas: 16, saldo_restante: 16, observacao: "Acerto RH" },
    ];
    const folgas: Folga[] = [
      { id: 1, data_folga: "2026-01-15", horas_usadas: 8, origem: "", observacao: "" },
    ];

    const res = recalcularSaldosEOrigens(ganhas, folgas, "2025-11-12");
    const map = new Map(res.ganhasAtualizadas.map((g) => [g.id, g.saldo_restante]));
    expect(map.get(3)).toBe(8);
    expect(map.get(1)).toBe(8);
    expect(map.get(2)).toBe(6);
    expect(res.folgasAtualizadas[0].origem).toContain("02/01/2026");
  });

  it("detecta horas antigas acima da validade", () => {
    const ganhas: Ganha[] = [
      { id: 1, data: "2020-01-01", tipo: "Feriado", horas_trabalhadas: 8, horas_ganhas: 6, saldo_restante: 6, observacao: "" },
      { id: 2, data: "2099-01-01", tipo: "Feriado", horas_trabalhadas: 8, horas_ganhas: 6, saldo_restante: 6, observacao: "" },
    ];
    const { antigas, totalAntigas } = analisarVencimento(ganhas, 12);
    expect(antigas).toHaveLength(1);
    expect(totalAntigas).toBe(6);
  });
});
