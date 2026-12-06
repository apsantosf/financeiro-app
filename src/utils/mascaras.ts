// src/utils/mascaras.ts

const MAX_DIGITOS_MOEDA = 11; // até R$ 999.999.999,99

function formatarCentavosBR(centavosAbs: number, negativo: boolean): string {
  const limitado = Math.min(Math.max(0, Math.round(centavosAbs)), 99999999999);
  const reais = Math.floor(limitado / 100);
  const cents = String(limitado % 100).padStart(2, "0");
  const inteiroStr = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const prefixo = negativo && limitado > 0 ? "-R$ " : "R$ ";
  return `${prefixo}${inteiroStr},${cents}`;
}

export function formatarBRL(valor: number): string {
  const num = Number.isFinite(valor) ? valor : 0;
  return formatarCentavosBR(Math.round(Math.abs(num) * 100), num < 0);
}

/**
 * Formata entrada de moeda no padrão bancário (direita para esquerda):
 * "125000" -> "R$ 1.250,00"
 */
export function formatarMoedaEntrada(
  texto: string,
  permitirNegativo = false,
): string {
  const bruto = texto ?? "";
  const temMenos = permitirNegativo && bruto.includes("-");
  const digits = bruto.replace(/\D/g, "").slice(0, MAX_DIGITOS_MOEDA);

  if (!digits) {
    return temMenos ? "-" : "";
  }

  const centavos = parseInt(digits, 10);
  if (centavos === 0 && bruto.length < 4) {
    return "";
  }
  return formatarCentavosBR(centavos, temMenos);
}

export function numeroParaMoedaInput(
  valor: number | null | undefined,
  permitirNegativo = false,
): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) {
    return "";
  }
  const neg = permitirNegativo && valor < 0;
  return formatarCentavosBR(Math.round(Math.abs(valor) * 100), neg);
}

export function parseMoedaInput(
  texto: string,
  permitirNegativo = false,
): number {
  let limpo = String(texto || "")
    .trim()
    .replace(/R\$/gi, "")
    .replace(/\s+/g, "");
  if (!limpo || limpo === "-") return 0;

  const negativo = limpo.startsWith("-");
  limpo = limpo.replace(/^[+-]/, "");

  if (limpo.includes(",")) {
    limpo = limpo.replace(/\./g, "").replace(",", ".");
  }
  const num = Number(limpo);
  if (!Number.isFinite(num)) return 0;
  const arred = Math.round(Math.abs(num) * 100) / 100;
  return permitirNegativo && negativo ? -arred : arred;
}

/**
 * Formata digitação de data em dd/mm/aaaa
 */
export function formatarDataEntrada(texto: string): string {
  const digits = String(texto || "")
    .replace(/\D/g, "")
    .slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function isoParaBr(iso: string | null | undefined): string {
  if (!iso) return "";
  const limpo = String(iso).trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(limpo)) return limpo;
  const m = limpo.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

export function brParaIso(br: string | null | undefined): string | null {
  if (!br) return null;
  const limpo = String(br).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpo)) return limpo;
  const m = limpo.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;

  const d = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const y = parseInt(m[3], 10);
  if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) {
    return null;
  }

  const dt = new Date(y, mo - 1, d);
  if (
    dt.getFullYear() !== y ||
    dt.getMonth() !== mo - 1 ||
    dt.getDate() !== d
  ) {
    return null;
  }

  return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function gerarPreviaParcelas(
  valor: number,
  qtd: number,
  tipoValor: "VALOR_TOTAL" | "VALOR_PARCELA",
): string {
  if (valor <= 0 || qtd <= 1) return "";

  if (tipoValor === "VALOR_TOTAL") {
    const base = Math.floor((valor * 100) / qtd + 1e-9) / 100;
    const ultima = Math.round((valor - base * (qtd - 1)) * 100) / 100;
    if (Math.abs(ultima - base) > 0.001) {
      return `Serão lançadas ${qtd - 1} parcelas de ${formatarBRL(base)} + última de ${formatarBRL(ultima)} (Total: ${formatarBRL(valor)})`;
    }
    return `Serão lançadas ${qtd} parcelas de ${formatarBRL(base)} (Total: ${formatarBRL(valor)})`;
  }

  const total = Math.round(valor * qtd * 100) / 100;
  return `Serão lançadas ${qtd} parcelas de ${formatarBRL(valor)} (Total: ${formatarBRL(total)})`;
}
