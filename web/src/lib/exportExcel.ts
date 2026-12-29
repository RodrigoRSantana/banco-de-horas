import * as XLSX from "xlsx";
import { Folga, fmtDataBR, fmtDias, fmtH, Ganha } from "./engine";

export function exportarExcelRH(ganhas: Ganha[], folgas: Folga[], horasPorDia: number) {
  const totalGozadas = folgas.reduce((s, f) => s + f.horas_usadas, 0);
  const totalRestante = ganhas.reduce((s, g) => s + g.saldo_restante, 0);
  const totalGanhas = totalGozadas + totalRestante;
  const saldoAcerto = ganhas
    .filter((g) => g.tipo.toUpperCase().includes("ACERTO"))
    .reduce((s, g) => s + g.saldo_restante, 0);
  const saldoToler = ganhas
    .filter((g) => g.tipo.toUpperCase().includes("TOLER"))
    .reduce((s, g) => s + g.saldo_restante, 0);
  const saldoFeriado = ganhas
    .filter((g) => !g.tipo.toUpperCase().includes("TOLER") && !g.tipo.toUpperCase().includes("ACERTO"))
    .reduce((s, g) => s + g.saldo_restante, 0);

  const resumo = [
    { Indicador: "Data de Emissão", Valor: new Date().toLocaleString("pt-PT") },
    { Indicador: "Total de Horas Ganhas", Valor: fmtH(totalGanhas) },
    { Indicador: "Total de Horas Gozadas", Valor: fmtH(totalGozadas) },
    { Indicador: "Saldo Disponível (Horas)", Valor: fmtH(totalRestante) },
    { Indicador: "Saldo Disponível (Dias)", Valor: fmtDias(totalRestante, horasPorDia) },
    { Indicador: "Saldo de Acerto 40h (1º a gastar)", Valor: fmtH(saldoAcerto) },
    { Indicador: "Saldo de Tolerância (2º a gastar)", Valor: fmtH(saldoToler) },
    { Indicador: "Saldo de Feriados (3º a gastar)", Valor: fmtH(saldoFeriado) },
  ];

  const sheetGanhas = [...ganhas]
    .sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id)
    .map((g) => ({
      Data: fmtDataBR(g.data),
      Tipo: g.tipo,
      "Horas Trabalhadas": g.horas_trabalhadas,
      "Horas Ganhas": g.horas_ganhas,
      "Saldo Restante": g.saldo_restante,
      Observação: g.observacao,
    }));

  const sheetFolgas = [...folgas]
    .sort((a, b) => a.data_folga.localeCompare(b.data_folga) || a.id - b.id)
    .map((f) => ({
      "Data da Folga": fmtDataBR(f.data_folga),
      "Horas da Folga": f.horas_usadas,
      "Origem (FIFO)": f.origem,
      Observação: f.observacao,
    }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo), "Resumo");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetGanhas), "Feriados e Tolerâncias");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetFolgas), "Dias Gozados");
  XLSX.writeFile(wb, "Relatorio_Horas_Extras.xlsx");
}
