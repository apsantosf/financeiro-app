// src/services/syncService.ts

import {
  getConfig,
  lerBanco,
  normalizarPeriodo,
  normalizarUsuarioId,
  salvarBanco,
  setConfig,
} from "../database/db";

const SYNC_SCHEMA_VERSION = "4";

export interface ResultadoVinculo {
  id: number;
  nome: string;
  usuario: string;
  perfil: string;
}

export interface ResultadoSync {
  enviados: number;
  recebidos: number;
  pushBloqueado: boolean;
  pushIgnoradosPermissao: number;
  usuarioId: number;
  perfil: string;
  usuarioNome: string;
  servidorAgora: string;
}

function limparUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function formatarDataHoraLocal(agora = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(agora.getDate())}/${pad(agora.getMonth() + 1)}/${agora.getFullYear()} ${pad(
    agora.getHours(),
  )}:${pad(agora.getMinutes())}`;
}

function mesclarPorUuid<T extends { sync_uuid: string; pendente_sync: number }>(
  atuais: T[],
  recebidos: any[],
  normalizador?: (item: any) => any,
): number {
  if (!Array.isArray(recebidos) || recebidos.length === 0) return 0;

  let qtd = 0;
  for (const raw of recebidos) {
    if (!raw?.sync_uuid) continue;
    const item = normalizador ? normalizador(raw) : raw;
    const novo = { ...item, pendente_sync: 0 } as T;
    const idx = atuais.findIndex((x) => x.sync_uuid === item.sync_uuid);
    if (idx >= 0) {
      atuais[idx] = { ...atuais[idx], ...novo };
    } else {
      atuais.push(novo);
    }
    qtd++;
  }
  return qtd;
}

const normConta = (c: any) => ({
  ...c,
  limite_cheque_especial: Number(c.limite_cheque_especial ?? 0),
  saldo_inicial: Number(c.saldo_inicial ?? 0),
  eh_padrao: Number(c.eh_padrao ?? 0),
  usuario_id: normalizarUsuarioId(c.usuario_id),
  titular_nome: c.titular_nome ? String(c.titular_nome) : null,
});

const normCartao = (ct: any) => ({
  ...ct,
  limite: Number(ct.limite ?? 0),
  dia_fechamento: Number(ct.dia_fechamento ?? 10),
  dia_vencimento: Number(ct.dia_vencimento ?? 20),
  ativo: Number(ct.ativo ?? 1),
  conta_sync_uuid: ct.conta_sync_uuid ?? null,
  usuario_id: normalizarUsuarioId(ct.usuario_id),
  titular_nome: ct.titular_nome ? String(ct.titular_nome) : null,
});

const normLanc = (l: any) => ({
  ...l,
  periodo: normalizarPeriodo(l.periodo),
  valor: Number(l.valor ?? 0),
  cartao_sync_uuid: l.cartao_sync_uuid ?? null,
  conta_sync_uuid: l.conta_sync_uuid ?? null,
  eh_transferencia: Number(l.eh_transferencia ?? 0),
  transferencia_uuid: l.transferencia_uuid ?? null,
  observacao: l.observacao ?? null,
  excluido_em: l.excluido_em ?? null,
});

const normDiaria = (d: any) => ({
  ...d,
  valor: Number(d.valor ?? 0),
  conta_sync_uuid: d.conta_sync_uuid ?? null,
  excluido_em: d.excluido_em ?? null,
});

async function aplicarMetadadosServidor(data: any): Promise<void> {
  if (data.servidor_agora) {
    await setConfig("ultimo_sync_utc", String(data.servidor_agora));
  }
  await setConfig("sync_schema_version", SYNC_SCHEMA_VERSION);
  await setConfig("ultimo_sync", formatarDataHoraLocal());

  if (data.usuario_id !== undefined && data.usuario_id !== null) {
    await setConfig("sync_usuario_id", String(Number(data.usuario_id) || 0));
  }
  if (data.perfil) {
    await setConfig("sync_usuario_perfil", String(data.perfil));
  }
  if (data.usuario_nome) {
    await setConfig("sync_usuario_nome", String(data.usuario_nome));
  }
  if ("usuario_conta_padrao_sync_uuid" in data) {
    await setConfig(
      "sync_usuario_conta_padrao_uuid",
      data.usuario_conta_padrao_sync_uuid
        ? String(data.usuario_conta_padrao_sync_uuid)
        : "",
    );
  }
  if ("usuario_cartao_padrao_sync_uuid" in data) {
    await setConfig(
      "sync_usuario_cartao_padrao_uuid",
      data.usuario_cartao_padrao_sync_uuid
        ? String(data.usuario_cartao_padrao_sync_uuid)
        : "",
    );
  }
}

export async function vincularDispositivo(params: {
  urlPc: string;
  usuario: string;
  senha: string;
  nomeDispositivo: string;
}): Promise<ResultadoVinculo> {
  const baseUrl = limparUrl(params.urlPc);
  if (!baseUrl) throw new Error("Informe o endereço do servidor PHP no PC.");

  const resp = await fetch(`${baseUrl}/api/vincular.php`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      usuario: params.usuario.trim(),
      senha: params.senha,
      nome_dispositivo: params.nomeDispositivo.trim() || "Android",
    }),
  });

  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.ok || !data?.token) {
    throw new Error(data?.erro || `Falha ao vincular (HTTP ${resp.status}).`);
  }

  await setConfig("pc_url", baseUrl);
  await setConfig("sync_token", data.token);
  await setConfig("sync_usuario_id", String(Number(data.usuario?.id || 0)));
  await setConfig("sync_usuario_nome", data.usuario?.nome || "");
  await setConfig("sync_usuario_perfil", data.usuario?.perfil || "OPERADOR");
  await setConfig("ultimo_sync_utc", "");
  await setConfig("sync_schema_version", SYNC_SCHEMA_VERSION);
  await setConfig("ultimo_sync", "Vinculado (aguardando 1º sync)");
  await setConfig("sync_usuario_conta_padrao_uuid", "");
  await setConfig("sync_usuario_cartao_padrao_uuid", "");
  await setConfig("conta_principal_local_uuid", "");
  await setConfig("cartao_principal_local_uuid", "");
  return data.usuario as ResultadoVinculo;
}

export async function desvincularDispositivo(): Promise<void> {
  await setConfig("sync_token", "");
  await setConfig("sync_usuario_id", "");
  await setConfig("sync_usuario_nome", "");
  await setConfig("sync_usuario_perfil", "");
  await setConfig("sync_usuario_conta_padrao_uuid", "");
  await setConfig("sync_usuario_cartao_padrao_uuid", "");
  await setConfig("conta_principal_local_uuid", "");
  await setConfig("cartao_principal_local_uuid", "");
  await setConfig("ultimo_sync_utc", "");
  await setConfig("ultimo_sync", "Nunca sincronizado");
}

export async function sincronizarAgora(): Promise<ResultadoSync> {
  const [urlRaw, token, ultimoSyncUtc, schemaSalvo] = await Promise.all([
    getConfig("pc_url", ""),
    getConfig("sync_token", ""),
    getConfig("ultimo_sync_utc", ""),
    getConfig("sync_schema_version", ""),
  ]);

  const baseUrl = limparUrl(urlRaw);
  if (!baseUrl) throw new Error("Endereço do servidor PC não configurado.");
  if (!token || token === "fin_sync_2026") {
    throw new Error(
      "Aparelho ainda não vinculado. Faça o vínculo com seu usuário do PC.",
    );
  }

  // Se o esquema local mudou, força pull completo nesta rodada
  const precisaFullPull = schemaSalvo !== SYNC_SCHEMA_VERSION;
  const ultimoSyncEfetivo = precisaFullPull ? null : ultimoSyncUtc || null;

  const banco = await lerBanco();

  const push = {
    contas_bancarias: banco.contas_bancarias.filter(
      (x) => x.pendente_sync === 1,
    ),
    cartoes_credito: banco.cartoes_credito.filter((x) => x.pendente_sync === 1),
    lancamentos: banco.lancamentos.filter((x) => x.pendente_sync === 1),
    despesas_diarias: banco.despesas_diarias.filter(
      (x) => x.pendente_sync === 1,
    ),
    compras_cartao: banco.compras_cartao.filter((x) => x.pendente_sync === 1),
    parcelas_cartao: banco.parcelas_cartao.filter((x) => x.pendente_sync === 1),
  };

  const resp = await fetch(`${baseUrl}/api/sync.php`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      token,
      ultimo_sync: ultimoSyncEfetivo,
      push,
    }),
  });

  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.ok) {
    throw new Error(
      data?.erro || `Erro na sincronização (HTTP ${resp.status}).`,
    );
  }

  if (!data.push_bloqueado) {
    const marcarEnviados = (
      lista: { sync_uuid: string; pendente_sync: number }[],
      enviados: { sync_uuid: string }[],
    ) => {
      const setUuids = new Set(enviados.map((e) => e.sync_uuid));
      for (const item of lista) {
        if (setUuids.has(item.sync_uuid)) {
          item.pendente_sync = 0;
        }
      }
    };

    marcarEnviados(banco.contas_bancarias, push.contas_bancarias);
    marcarEnviados(banco.cartoes_credito, push.cartoes_credito);
    marcarEnviados(banco.lancamentos, push.lancamentos);
    marcarEnviados(banco.despesas_diarias, push.despesas_diarias);
    marcarEnviados(banco.compras_cartao, push.compras_cartao);
    marcarEnviados(banco.parcelas_cartao, push.parcelas_cartao);
  }

  const pull = data.pull || {};
  let recebidos = 0;
  recebidos += mesclarPorUuid(
    banco.contas_bancarias,
    pull.contas_bancarias,
    normConta,
  );
  recebidos += mesclarPorUuid(
    banco.cartoes_credito,
    pull.cartoes_credito,
    normCartao,
  );
  recebidos += mesclarPorUuid(banco.lancamentos, pull.lancamentos, normLanc);
  recebidos += mesclarPorUuid(
    banco.despesas_diarias,
    pull.despesas_diarias,
    normDiaria,
  );
  recebidos += mesclarPorUuid(banco.compras_cartao, pull.compras_cartao);
  recebidos += mesclarPorUuid(banco.parcelas_cartao, pull.parcelas_cartao);

  await salvarBanco(banco);
  await aplicarMetadadosServidor(data);

  const stats = data.stats_push || {};
  const enviados = Object.values(stats).reduce(
    (acc: number, v: any) => acc + Number(v || 0),
    0,
  );

  return {
    enviados,
    recebidos,
    pushBloqueado: Boolean(data.push_bloqueado),
    pushIgnoradosPermissao: Number(data.push_ignorados_permissao || 0),
    usuarioId: Number(data.usuario_id || 0),
    perfil: String(data.perfil || ""),
    usuarioNome: String(data.usuario_nome || ""),
    servidorAgora: String(data.servidor_agora || ""),
  };
}

export async function restaurarDoPc(): Promise<ResultadoSync> {
  const [urlRaw, token] = await Promise.all([
    getConfig("pc_url", ""),
    getConfig("sync_token", ""),
  ]);

  const baseUrl = limparUrl(urlRaw);
  if (!baseUrl) throw new Error("Endereço do servidor PC não configurado.");
  if (!token || token === "fin_sync_2026") {
    throw new Error(
      "Aparelho ainda não vinculado. Faça o vínculo com seu usuário do PC.",
    );
  }

  const resp = await fetch(`${baseUrl}/api/sync.php`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      token,
      ultimo_sync: null,
      push: {
        contas_bancarias: [],
        cartoes_credito: [],
        lancamentos: [],
        despesas_diarias: [],
        compras_cartao: [],
        parcelas_cartao: [],
      },
    }),
  });

  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.ok) {
    throw new Error(
      data?.erro || `Erro ao baixar base do PC (HTTP ${resp.status}).`,
    );
  }

  const bancoAtual = await lerBanco();
  const bancoLimpo: typeof bancoAtual = {
    ...bancoAtual,
    contas_bancarias: [],
    cartoes_credito: [],
    lancamentos: [],
    despesas_diarias: [],
    compras_cartao: [],
    parcelas_cartao: [],
  };

  const pull = data.pull || {};
  let recebidos = 0;
  recebidos += mesclarPorUuid(
    bancoLimpo.contas_bancarias,
    pull.contas_bancarias,
    normConta,
  );
  recebidos += mesclarPorUuid(
    bancoLimpo.cartoes_credito,
    pull.cartoes_credito,
    normCartao,
  );
  recebidos += mesclarPorUuid(
    bancoLimpo.lancamentos,
    pull.lancamentos,
    normLanc,
  );
  recebidos += mesclarPorUuid(
    bancoLimpo.despesas_diarias,
    pull.despesas_diarias,
    normDiaria,
  );
  recebidos += mesclarPorUuid(bancoLimpo.compras_cartao, pull.compras_cartao);
  recebidos += mesclarPorUuid(bancoLimpo.parcelas_cartao, pull.parcelas_cartao);

  await salvarBanco(bancoLimpo);
  await aplicarMetadadosServidor(data);

  return {
    enviados: 0,
    recebidos,
    pushBloqueado: Boolean(data.push_bloqueado),
    pushIgnoradosPermissao: Number(data.push_ignorados_permissao || 0),
    usuarioId: Number(data.usuario_id || 0),
    perfil: String(data.perfil || ""),
    usuarioNome: String(data.usuario_nome || ""),
    servidorAgora: String(data.servidor_agora || ""),
  };
}
