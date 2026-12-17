// src/utils/validacaoCadastro.ts

export interface ContaChaveDuplicidade {
  sync_uuid: string;
  nome: string;
  banco_codigo?: string | null;
  agencia?: string | null;
  conta_corrente?: string | null;
  excluido_em?: string | null;
}

export interface CartaoChaveDuplicidade {
  sync_uuid: string;
  nome: string;
  ultimos_4_digitos?: string | null;
  mes_validade?: number | null;
  ano_validade?: number | null;
  excluido_em?: string | null;
}

export type ResultadoDuplicidadeCartao =
  | { tipo: "NENHUM" }
  | { tipo: "EXATO"; cartao: CartaoChaveDuplicidade }
  | {
      tipo: "MESMO_FINAL_VALIDADE_DIFERENTE";
      cartao: CartaoChaveDuplicidade;
    };

export function normalizarTexto(txt?: string | null): string {
  return String(txt ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

export function normalizarCodigo(txt?: string | null): string {
  return String(txt ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/^0+(?=.)/, "");
}

export function limparUltimos4(txt?: string | null): string {
  return String(txt ?? "")
    .replace(/\D/g, "")
    .slice(-4);
}

export function normalizarMesValidade(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  if (!Number.isFinite(n)) return null;
  const m = Math.trunc(n);
  return m >= 1 && m <= 12 ? m : null;
}

export function normalizarAnoValidade(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  if (!Number.isFinite(n)) return null;
  const a = Math.trunc(n);
  if (a >= 0 && a <= 99) return 2000 + a;
  if (a >= 2000 && a <= 2199) return a;
  return null;
}

export function formatarValidadeCartao(
  mes?: number | null,
  ano?: number | null,
): string {
  const m = normalizarMesValidade(mes);
  const a = normalizarAnoValidade(ano);
  if (!m || !a) return "";
  return `${String(m).padStart(2, "0")}/${a}`;
}

export function encontrarContaDuplicada(
  lista: ContaChaveDuplicidade[],
  candidato: Omit<ContaChaveDuplicidade, "sync_uuid" | "excluido_em">,
  ignoreUuid?: string,
): ContaChaveDuplicidade | null {
  const agCand = normalizarCodigo(candidato.agencia);
  const ccCand = normalizarCodigo(candidato.conta_corrente);
  const codCand = normalizarCodigo(candidato.banco_codigo);
  const nomeCand = normalizarTexto(candidato.nome);

  return (
    lista.find((c) => {
      if (c.excluido_em) return false;
      if (ignoreUuid && c.sync_uuid === ignoreUuid) return false;

      const ag = normalizarCodigo(c.agencia);
      const cc = normalizarCodigo(c.conta_corrente);
      const cod = normalizarCodigo(c.banco_codigo);
      const nome = normalizarTexto(c.nome);

      // Sem agência e sem conta (ex.: Carteira / Dinheiro): valida pelo nome
      if (!agCand && !ccCand) {
        return !ag && !cc && nome !== "" && nome === nomeCand;
      }

      if (ag !== agCand || cc !== ccCand) return false;

      // Se ambos tiverem código do banco, compara pelo código; senão (legado), pelo nome
      if (cod && codCand) return cod === codCand;
      return nome !== "" && nome === nomeCand;
    }) ?? null
  );
}

export function verificarDuplicidadeCartao(
  lista: CartaoChaveDuplicidade[],
  candidato: Omit<CartaoChaveDuplicidade, "sync_uuid" | "excluido_em">,
  ignoreUuid?: string,
): ResultadoDuplicidadeCartao {
  const nomeCand = normalizarTexto(candidato.nome);
  const ult4Cand = limparUltimos4(candidato.ultimos_4_digitos);
  const mesCand = normalizarMesValidade(candidato.mes_validade);
  const anoCand = normalizarAnoValidade(candidato.ano_validade);

  let mesmoFinalValDif: CartaoChaveDuplicidade | null = null;

  for (const ct of lista) {
    if (ct.excluido_em) continue;
    if (ignoreUuid && ct.sync_uuid === ignoreUuid) continue;

    const nome = normalizarTexto(ct.nome);
    if (!nome || nome !== nomeCand) continue;

    const ult4 = limparUltimos4(ct.ultimos_4_digitos);

    // Ambos sem os 4 últimos dígitos (cadastros legados): bloqueia por nome repetido
    if (!ult4Cand && !ult4) {
      return { tipo: "EXATO", cartao: ct };
    }

    if (!ult4Cand || !ult4 || ult4 !== ult4Cand) continue;

    const mes = normalizarMesValidade(ct.mes_validade);
    const ano = normalizarAnoValidade(ct.ano_validade);

    // Se algum dos dois não informou validade ou se mês e ano batem: duplicata exata
    if (!mesCand || !anoCand || !mes || !ano) {
      return { tipo: "EXATO", cartao: ct };
    }
    if (mes === mesCand && ano === anoCand) {
      return { tipo: "EXATO", cartao: ct };
    }

    mesmoFinalValDif = ct;
  }

  if (mesmoFinalValDif) {
    return { tipo: "MESMO_FINAL_VALIDADE_DIFERENTE", cartao: mesmoFinalValDif };
  }

  return { tipo: "NENHUM" };
}
