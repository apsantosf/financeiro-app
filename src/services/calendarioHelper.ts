// src/services/calendarioHelper.ts

export interface AvisoDataNaoUtil {
  data_br: string;
  motivo: string;
  dia_util_anterior: string;
  dia_util_curto: string;
  dia_util_posterior: string;
  dia_util_post_curto: string;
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

function deslocarDias(base: Date, delta: number): Date {
  const dt = new Date(base);
  dt.setDate(dt.getDate() + delta);
  return dt;
}

function feriadosAno(ano: number): Record<string, string> {
  const pascoa = calcularPascoa(ano);

  return {
    [`${ano}-01-01`]: "Confraternização Universal",
    [`${ano}-01-26`]: "Aniversário de Santos",
    [formatarIsoLocal(deslocarDias(pascoa, -48))]: "Carnaval (Segunda)",
    [formatarIsoLocal(deslocarDias(pascoa, -47))]: "Carnaval (Terça)",
    [formatarIsoLocal(deslocarDias(pascoa, -2))]: "Sexta-Feira Santa",
    [`${ano}-04-21`]: "Tiradentes",
    [`${ano}-05-01`]: "Dia do Trabalho",
    [formatarIsoLocal(deslocarDias(pascoa, 60))]: "Corpus Christi",
    [`${ano}-07-09`]: "Revolução Constitucionalista (SP)",
    [`${ano}-09-07`]: "Independência do Brasil",
    [`${ano}-09-08`]: "Nossa Sra. do Monte Serrat",
    [`${ano}-10-12`]: "Nossa Sra. Aparecida",
    [`${ano}-11-02`]: "Finados",
    [`${ano}-11-15`]: "Proclamação da República",
    [`${ano}-11-20`]: "Consciência Negra",
    [`${ano}-12-25`]: "Natal",
  };
}

function motivoNaoUtil(dt: Date): string | null {
  const iso = formatarIsoLocal(dt);
  const feriados = feriadosAno(dt.getFullYear());
  const diaSemana = dt.getDay();

  const partes: string[] = [];
  if (diaSemana === 6) partes.push("Sábado");
  else if (diaSemana === 0) partes.push("Domingo");
  if (feriados[iso]) partes.push(feriados[iso]);

  return partes.length > 0 ? partes.join(" / ") : null;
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

  const utilPost = new Date(dt);
  do {
    utilPost.setDate(utilPost.getDate() + 1);
  } while (motivoNaoUtil(utilPost) !== null);

  return {
    data_br: formatarBr(dt),
    motivo,
    dia_util_anterior: formatarBr(utilAnt),
    dia_util_curto: formatarCurto(utilAnt),
    dia_util_posterior: formatarBr(utilPost),
    dia_util_post_curto: formatarCurto(utilPost),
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
