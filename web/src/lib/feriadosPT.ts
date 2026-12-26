export interface FeriadoPT {
  data: string; // YYYY-MM-DD
  nome: string;
}

function calcPascoa(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

function addDays(base: Date, days: number): string {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function getFeriadosPortugal(ano: number): FeriadoPT[] {
  const pascoa = calcPascoa(ano);
  const lista: FeriadoPT[] = [
    { data: `${ano}-01-01`, nome: "Ano Novo" },
    { data: addDays(pascoa, -47), nome: "Carnaval (Tolerância)" },
    { data: addDays(pascoa, -2), nome: "Sexta-feira Santa" },
    { data: addDays(pascoa, 0), nome: "Páscoa" },
    { data: `${ano}-04-25`, nome: "Dia da Liberdade (25 de Abril)" },
    { data: `${ano}-05-01`, nome: "Dia do Trabalhador" },
    { data: addDays(pascoa, 60), nome: "Corpo de Deus" },
    { data: `${ano}-06-10`, nome: "Dia de Portugal" },
    { data: `${ano}-08-15`, nome: "Assunção de Nossa Senhora" },
    { data: `${ano}-10-05`, nome: "Implantação da República" },
    { data: `${ano}-11-01`, nome: "Dia de Todos os Santos" },
    { data: `${ano}-12-01`, nome: "Restauração da Independência" },
    { data: `${ano}-12-08`, nome: "Imaculada Conceição" },
    { data: `${ano}-12-25`, nome: "Natal" },
  ];
  return lista.sort((a, b) => a.data.localeCompare(b.data));
}
