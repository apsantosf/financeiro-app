//   src/services/calendarioHelper.ts

export interface AvisoDataNaoUtil {
  data_br: string;
  motivo: string;
  dia_util_anterior: string;
  dia_util_curto: string;
}

function calcularPascoa(ano: number): Date {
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
  return new Date(ano, mes - 1, dia);
}

function formatarIsoLocal(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatarBr(dt: Date): string {
  const d = String(dt.getDate()).padStart(2, "0");
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const y = dt.getFullYear();
  return `${d}/${m}/${y}`;
}

function formatarCurto(dt: Date): string {
  const d = String(dt.getDate()).padStart(2, "0");
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  return `${d}/${m}`;
}

function feriadosNacionais(ano: number): Record<string, string> {
  const pascoa = calcularPascoa(ano);
  const sextaSanta = new Date(pascoa);
  sextaSanta.setDate(pascoa.getDate() - 2);

  return {
    [`${ano}-01-01`]: "Confraternização Universal",
    [formatarIsoLocal(sextaSanta)]: "Sexta-Feira Santa",
    [`${ano}-04-21`]: "Tiradentes",
    [`${ano}-05-01`]: "Dia do Trabalho",
    [`${ano}-09-07`]: "Independência do Brasil",
    [`${ano}-10-12`]: "Nossa Sra. Aparecida",
    [`${ano}-11-02`]: "Finados",
    [`${ano}-11-15`]: "Proclamação da República",
    [`${ano}-11-20`]: "Consciência Negra",
    [`${ano}-12-25`]: "Natal",
  };
}

function motivoNaoUtil(dt: Date): string | null {
  const iso = formatarIsoLocal(dt);
  const feriados = feriadosNacionais(dt.getFullYear());
  if (feriados[iso]) return feriados[iso];
  const diaSemana = dt.getDay();
  if (diaSemana === 0) return "Domingo";
  if (diaSemana === 6) return "Sábado";
  return null;
}

export function verificarDataNaoUtil(
  dataIso: string | null | undefined,
): AvisoDataNaoUtil | null {
  if (!dataIso || !/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return null;
  const [y, m, d] = dataIso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const motivo = motivoNaoUtil(dt);
  if (!motivo) return null;

  const utilAnt = new Date(dt);
  do {
    utilAnt.setDate(utilAnt.getDate() - 1);
  } while (motivoNaoUtil(utilAnt) !== null);

  return {
    data_br: formatarBr(dt),
    motivo,
    dia_util_anterior: formatarBr(utilAnt),
    dia_util_curto: formatarCurto(utilAnt),
  };
}

export function hojeIso(): string {
  return formatarIsoLocal(new Date());
}

export function competenciaHoje(): string {
  return hojeIso().slice(0, 7);
}

export function dataLimiteFechamentoIso(competencia: string): string {
  const [y, m] = competencia.split("-").map(Number);
  const proximoMes = new Date(y, m, 5); // dia 5 do mês seguinte
  return formatarIsoLocal(proximoMes);
}

export function dataLimiteFechamentoBr(competencia: string): string {
  const iso = dataLimiteFechamentoIso(competencia);
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function mesEstaFechado(competencia: string): boolean {
  return hojeIso() > dataLimiteFechamentoIso(competencia);
}

export function deslocarCompetencia(
  competencia: string,
  deltaMeses: number,
): string {
  const [y, m] = competencia.split("-").map(Number);
  const dt = new Date(y, m - 1 + deltaMeses, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

export const NOMES_MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export function tituloCompetencia(competencia: string): string {
  const [y, m] = competencia.split("-").map(Number);
  return `${NOMES_MESES[(m || 1) - 1]}/${y}`;
}
