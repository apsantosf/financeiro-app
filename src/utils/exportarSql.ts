// src/utils/exportarSql.ts

import {
  BancoLocal,
  CartaoCredito,
  CompraCartao,
  ContaBancaria,
  DespesaDiaria,
  Lancamento,
  ParcelaCartao,
} from "../database/db";

function sqlStr(val: string | null | undefined): string {
  if (val === null || val === undefined) return "NULL";
  return (
    "'" +
    String(val)
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "''")
      .replace(/\r/g, "\\r")
      .replace(/\n/g, "\\n") +
    "'"
  );
}

function sqlNum(val: number | null | undefined, padrao = 0): string {
  const n = Number(val ?? padrao);
  return Number.isFinite(n) ? String(n) : String(padrao);
}

function sqlIdOrNull(val: number | null | undefined): string {
  const n = Number(val ?? 0);
  return Number.isFinite(n) && n > 0 ? String(Math.trunc(n)) : "NULL";
}

function sqlDate(
  val: string | null | undefined,
  fallback: string | null = null,
): string {
  const limpo = val ? String(val).trim().slice(0, 10) : "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpo)) return sqlStr(limpo);
  return fallback ? sqlStr(fallback) : "NULL";
}

function sqlDt(
  val: string | null | undefined,
  fallback = "1970-01-01 00:00:00",
): string {
  if (!val || !String(val).trim()) return sqlStr(fallback);
  const limpo = String(val).trim().replace("T", " ").slice(0, 19);
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpo)) {
    return sqlStr(`${limpo} 00:00:00`);
  }
  return sqlStr(limpo);
}

function varConta(uuid: string | null | undefined): string {
  if (!uuid) return "NULL";
  const limpo = uuid.replace(/[^a-zA-Z0-9_]/g, "_");
  return `@conta_${limpo}`;
}

function varCartao(uuid: string | null | undefined): string {
  if (!uuid) return "NULL";
  const limpo = uuid.replace(/[^a-zA-Z0-9_]/g, "_");
  return `@cartao_${limpo}`;
}

function varCompra(uuid: string | null | undefined): string {
  if (!uuid) return "NULL";
  const limpo = uuid.replace(/[^a-zA-Z0-9_]/g, "_");
  return `@compra_${limpo}`;
}

export function gerarScriptBackupSql(
  banco: BancoLocal,
  usuarioPadraoId = 1,
): string {
  const uidPadrao = usuarioPadraoId > 0 ? Math.trunc(usuarioPadraoId) : 1;
  const contasValidas = new Set<string>();
  const cartoesValidos = new Set<string>();
  const comprasValidas = new Set<string>();

  const linhas: string[] = [
    "-- Backup gerado pelo APP Financeiro (recuperacao para MySQL / HeidiSQL)",
    "USE `financeiro`;",
    "SET NAMES utf8mb4;",
    "",
    "SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0;",
    "SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO';",
    "START TRANSACTION;",
    "",
  ];

  // 1. Contas bancarias
  banco.contas_bancarias.forEach((c: ContaBancaria) => {
    if (!c.sync_uuid) return;
    contasValidas.add(c.sync_uuid);
    const uid = sqlIdOrNull(c.usuario_id);
    const ativa = c.excluido_em ? 0 : 1;
    linhas.push(
      `INSERT INTO \`contas_bancarias\` (\`sync_uuid\`, \`nome\`, \`banco_codigo\`, \`agencia\`, \`numero_conta\`, \`limite_cheque_especial\`, \`saldo_inicial\`, \`ativa\`, \`eh_padrao\`, \`usuario_id\`, \`excluido_em\`, \`atualizado_em\`) VALUES (` +
        [
          sqlStr(c.sync_uuid),
          sqlStr(c.nome),
          "NULL",
          sqlStr(c.agencia ?? null),
          sqlStr(c.conta_corrente ?? null),
          sqlNum(c.limite_cheque_especial, 0),
          sqlNum(c.saldo_inicial, 0),
          sqlNum(ativa, 1),
          sqlNum(c.eh_padrao, 0),
          uid,
          c.excluido_em ? sqlDt(c.excluido_em) : "NULL",
          sqlDt(c.atualizado_em),
        ].join(", ") +
        ");",
    );
    linhas.push(`SET ${varConta(c.sync_uuid)} = LAST_INSERT_ID();`);
  });

  if (banco.contas_bancarias.length > 0) linhas.push("");

  // 2. Cartoes de credito
  banco.cartoes_credito.forEach((ct: CartaoCredito) => {
    if (!ct.sync_uuid) return;
    cartoesValidos.add(ct.sync_uuid);
    const uid = sqlIdOrNull(ct.usuario_id);
    const contaRef =
      ct.conta_sync_uuid && contasValidas.has(ct.conta_sync_uuid)
        ? varConta(ct.conta_sync_uuid)
        : "NULL";

    linhas.push(
      `INSERT INTO \`cartoes_credito\` (\`sync_uuid\`, \`nome\`, \`limite\`, \`dia_fechamento\`, \`dia_vencimento\`, \`ativo\`, \`conta_id\`, \`usuario_id\`, \`atualizado_em\`) VALUES (` +
        [
          sqlStr(ct.sync_uuid),
          sqlStr(ct.nome),
          sqlNum(ct.limite, 0),
          sqlNum(ct.dia_fechamento, 10),
          sqlNum(ct.dia_vencimento, 20),
          sqlNum(ct.ativo, 1),
          contaRef,
          uid,
          sqlDt(ct.atualizado_em),
        ].join(", ") +
        ");",
    );
    linhas.push(`SET ${varCartao(ct.sync_uuid)} = LAST_INSERT_ID();`);
  });

  if (banco.cartoes_credito.length > 0) linhas.push("");

  // 3. Lancamentos
  banco.lancamentos.forEach((l: Lancamento) => {
    if (!l.sync_uuid) return;
    const cartaoRef =
      l.cartao_sync_uuid && cartoesValidos.has(l.cartao_sync_uuid)
        ? varCartao(l.cartao_sync_uuid)
        : "NULL";
    const contaRef =
      l.conta_sync_uuid && contasValidas.has(l.conta_sync_uuid)
        ? varConta(l.conta_sync_uuid)
        : "NULL";

    linhas.push(
      `INSERT INTO \`lancamentos\` (\`sync_uuid\`, \`grupo_id\`, \`competencia\`, \`tipo\`, \`periodo\`, \`cartao_id\`, \`conta_id\`, \`descricao\`, \`valor\`, \`data_vencimento\`, \`usuario_id\`, \`status\`, \`frequencia\`, \`data_lancamento\`, \`data_agendamento\`, \`eh_transferencia\`, \`transferencia_uuid\`, \`observacao\`, \`excluido_em\`, \`atualizado_em\`) VALUES (` +
        [
          sqlStr(l.sync_uuid),
          sqlStr(l.grupo_id),
          sqlStr(l.competencia),
          sqlStr(l.tipo),
          l.periodo ? sqlStr(l.periodo) : "NULL",
          cartaoRef,
          contaRef,
          sqlStr(l.descricao),
          sqlNum(l.valor, 0),
          sqlDate(l.data_vencimento),
          String(uidPadrao),
          sqlStr(l.status),
          sqlStr(l.frequencia),
          l.data_lancamento ? sqlDt(l.data_lancamento) : "CURRENT_TIMESTAMP",
          sqlDate(l.data_agendamento),
          sqlNum(l.eh_transferencia, 0),
          sqlStr(l.transferencia_uuid),
          sqlStr(l.observacao),
          l.excluido_em ? sqlDt(l.excluido_em) : "NULL",
          sqlDt(l.atualizado_em),
        ].join(", ") +
        ");",
    );
  });

  if (banco.lancamentos.length > 0) linhas.push("");

  // 4. Despesas diarias
  banco.despesas_diarias.forEach((d: DespesaDiaria) => {
    if (!d.sync_uuid) return;
    const contaRef =
      d.conta_sync_uuid && contasValidas.has(d.conta_sync_uuid)
        ? varConta(d.conta_sync_uuid)
        : "NULL";

    linhas.push(
      `INSERT INTO \`despesas_diarias\` (\`sync_uuid\`, \`competencia\`, \`data_gasto\`, \`descricao\`, \`valor\`, \`usuario_id\`, \`conta_id\`, \`excluido_em\`, \`atualizado_em\`) VALUES (` +
        [
          sqlStr(d.sync_uuid),
          sqlStr(d.competencia),
          sqlDate(d.data_gasto, "1970-01-01"),
          sqlStr(d.descricao),
          sqlNum(d.valor, 0),
          String(uidPadrao),
          contaRef,
          d.excluido_em ? sqlDt(d.excluido_em) : "NULL",
          sqlDt(d.atualizado_em),
        ].join(", ") +
        ");",
    );
  });

  if (banco.despesas_diarias.length > 0) linhas.push("");

  // 5. Compras no cartao
  banco.compras_cartao.forEach((cp: CompraCartao) => {
    if (
      !cp.sync_uuid ||
      !cp.cartao_sync_uuid ||
      !cartoesValidos.has(cp.cartao_sync_uuid)
    ) {
      return;
    }
    comprasValidas.add(cp.sync_uuid);

    linhas.push(
      `INSERT INTO \`compras_cartao\` (\`sync_uuid\`, \`cartao_id\`, \`data_compra\`, \`descricao\`, \`valor_total\`, \`total_parcelas\`, \`usuario_id\`, \`atualizado_em\`) VALUES (` +
        [
          sqlStr(cp.sync_uuid),
          varCartao(cp.cartao_sync_uuid),
          sqlDate(cp.data_compra, "1970-01-01"),
          sqlStr(cp.descricao),
          sqlNum(cp.valor_total, 0),
          sqlNum(cp.total_parcelas, 1),
          String(uidPadrao),
          sqlDt(cp.atualizado_em),
        ].join(", ") +
        ");",
    );
    linhas.push(`SET ${varCompra(cp.sync_uuid)} = LAST_INSERT_ID();`);
  });

  if (banco.compras_cartao.length > 0) linhas.push("");

  // 6. Parcelas do cartao
  banco.parcelas_cartao.forEach((pc: ParcelaCartao) => {
    if (
      !pc.sync_uuid ||
      !pc.compra_sync_uuid ||
      !pc.cartao_sync_uuid ||
      !comprasValidas.has(pc.compra_sync_uuid) ||
      !cartoesValidos.has(pc.cartao_sync_uuid)
    ) {
      return;
    }

    linhas.push(
      `INSERT INTO \`parcelas_cartao\` (\`sync_uuid\`, \`compra_id\`, \`cartao_id\`, \`competencia\`, \`numero_parcela\`, \`total_parcelas\`, \`valor_parcela\`, \`conciliado\`, \`atualizado_em\`) VALUES (` +
        [
          sqlStr(pc.sync_uuid),
          varCompra(pc.compra_sync_uuid),
          varCartao(pc.cartao_sync_uuid),
          sqlStr(pc.competencia),
          sqlNum(pc.numero_parcela, 1),
          sqlNum(pc.total_parcelas, 1),
          sqlNum(pc.valor_parcela, 0),
          sqlNum(pc.conciliado, 0),
          sqlDt(pc.atualizado_em),
        ].join(", ") +
        ");",
    );
  });

  linhas.push(
    "",
    "COMMIT;",
    "SET SQL_MODE=@OLD_SQL_MODE;",
    "SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS;",
    "",
  );

  return linhas.join("\n");
}
