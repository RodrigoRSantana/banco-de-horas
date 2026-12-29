import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Folga, fmtDataBR, fmtDias, fmtH, Ganha } from "./engine";

export function exportarExtratoPDF(ganhas: Ganha[], folgas: Folga[], horasPorDia: number) {
  const doc = new jsPDF();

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

  doc.setFontSize(16);
  doc.text("Extrato de Banco de Horas", 14, 18);
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(`Emitido em ${new Date().toLocaleString("pt-PT")}`, 14, 24);

  autoTable(doc, {
    startY: 29,
    head: [["Indicador", "Valor"]],
    body: [
      ["Total Ganhas", fmtH(totalGanhas)],
      ["Total Gozadas", fmtH(totalGozadas)],
      ["Saldo Disponível", `${fmtH(totalRestante)} (${fmtDias(totalRestante, horasPorDia)})`],
      [
        "Acerto 40h (1º) / Tolerância (2º) / Feriados (3º)",
        `${fmtH(saldoAcerto)} / ${fmtH(saldoToler)} / ${fmtH(saldoFeriado)}`,
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [19, 27, 46] },
  });

  const y1 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFontSize(12);
  doc.setTextColor(20);
  doc.text("Dias Trabalhados (Entradas)", 14, y1);

  autoTable(doc, {
    startY: y1 + 3,
    head: [["Data", "Tipo", "Trab.", "Ganhas", "Restante", "Observação"]],
    body: [...ganhas]
      .sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id)
      .map((g) => [
        fmtDataBR(g.data),
        g.tipo,
        fmtH(g.horas_trabalhadas),
        fmtH(g.horas_ganhas),
        fmtH(g.saldo_restante),
        g.observacao || "-",
      ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [16, 185, 129] },
  });

  const y2 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFontSize(12);
  doc.text("Folgas Gozadas (Saídas)", 14, y2);

  autoTable(doc, {
    startY: y2 + 3,
    head: [["Data", "Horas", "Origem (FIFO)", "Observação"]],
    body: [...folgas]
      .sort((a, b) => a.data_folga.localeCompare(b.data_folga) || a.id - b.id)
      .map((f) => [
        fmtDataBR(f.data_folga),
        fmtH(f.horas_usadas),
        f.origem,
        f.observacao || "-",
      ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [244, 63, 94] },
  });

  doc.save("Extrato_Banco_de_Horas.pdf");
}
