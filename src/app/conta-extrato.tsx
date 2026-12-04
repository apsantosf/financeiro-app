// src/app/conta-extrato.tsx

import {
    Stack,
    useFocusEffect,
    useLocalSearchParams,
    useRouter,
} from "expo-router";
import { useCallback, useState } from "react";
import {
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { Lancamento } from "../database/db";
import {
    competenciaHoje,
    deslocarCompetencia,
    mesEstaFechado,
    tituloCompetencia,
} from "../services/calendarioHelper";
import {
    alterarStatusLancamento,
    ContaComSaldo,
    estornarLancamento,
    ExtratoConta,
    getExtratoConta,
    getResumoBancos,
    salvarLancamento,
    transferirEntreBancos,
} from "../services/financeiroService";
import { avisar, brl, parseValorBR } from "../utils/ui";

function normalizarDataIso(texto: string): string | null {
  const limpo = texto.trim();
  if (!limpo) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpo)) return limpo;
  const m = limpo.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

function hojeBr(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function formatarDataBr(iso: string | null): string {
  if (!iso || iso.length < 10) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

const COR_BADGE: Record<string, { bg: string; fg: string }> = {
  PAGO: { bg: "#198754", fg: "#fff" },
  AGENDADO: { bg: "#ffc107", fg: "#111827" },
  PENDENTE: { bg: "#6c757d", fg: "#fff" },
};

export default function TelaExtratoConta() {
  const router = useRouter();
  const params = useLocalSearchParams<{ conta_uuid?: string; comp?: string }>();
  const contaUuid = String(params.conta_uuid ?? "");

  const [comp, setComp] = useState(
    params.comp ? String(params.comp) : competenciaHoje(),
  );
  const [extrato, setExtrato] = useState<ExtratoConta | null>(null);
  const [todasContas, setTodasContas] = useState<ContaComSaldo[]>([]);

  // Modal Novo Lançamento na Conta
  const [modalNovo, setModalNovo] = useState(false);
  const [tipo, setTipo] = useState<"RECEITA" | "DESPESA" | "APLICACAO">(
    "RECEITA",
  );
  const [status, setStatus] = useState<"PAGO" | "AGENDADO" | "PENDENTE">(
    "PAGO",
  );
  const [descricao, setDescricao] = useState("");
  const [valorTxt, setValorTxt] = useState("");
  const [dataTxt, setDataTxt] = useState(hojeBr());
  const [obsTxt, setObsTxt] = useState("");

  // Modal Transferência
  const [modalTransf, setModalTransf] = useState(false);
  const [trOrigemUuid, setTrOrigemUuid] = useState("");
  const [trDestinoUuid, setTrDestinoUuid] = useState("");
  const [trValorTxt, setTrValorTxt] = useState("");
  const [trDataTxt, setTrDataTxt] = useState(hojeBr());
  const [trObs, setTrObs] = useState("");

  // Modal Alterar Status
  const [itemStatus, setItemStatus] = useState<Lancamento | null>(null);
  const [stStatus, setStStatus] = useState<"PENDENTE" | "AGENDADO" | "PAGO">(
    "PAGO",
  );

  // Modal Estorno
  const [itemEstorno, setItemEstorno] = useState<Lancamento | null>(null);

  const fechado = mesEstaFechado(comp);

  const carregar = useCallback(async () => {
    if (!contaUuid) return;
    const [ext, resBancos] = await Promise.all([
      getExtratoConta(contaUuid, comp),
      getResumoBancos(comp),
    ]);
    setExtrato(ext);
    setTodasContas(resBancos.todasContas);
  }, [contaUuid, comp]);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  function abrirNovo() {
    setTipo("RECEITA");
    setStatus("PAGO");
    setDescricao("");
    setValorTxt("");
    setDataTxt(hojeBr());
    setObsTxt("");
    setModalNovo(true);
  }

  async function handleSalvarNovo() {
    try {
      const valor = parseValorBR(valorTxt);
      const dataIso = dataTxt.trim() ? normalizarDataIso(dataTxt) : null;
      if (dataTxt.trim() && !dataIso) {
        avisar("Data inválida", "Use DD/MM/AAAA ou AAAA-MM-DD.");
        return;
      }
      const dia = dataIso ? Number(dataIso.split("-")[2]) : 1;
      await salvarLancamento({
        competencia: comp,
        tipo,
        periodo: tipo === "DESPESA" ? (dia <= 25 ? "ATE_25" : "APOS_25") : null,
        descricao,
        valor,
        status,
        frequencia: "UNICO",
        qtd_meses: 1,
        data_agendamento: null,
        data_vencimento: dataIso,
        conta_sync_uuid: contaUuid,
        observacao: obsTxt,
      });
      setModalNovo(false);
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível salvar.");
    }
  }

  function abrirTransferencia() {
    if (todasContas.length < 2) return;
    const dest =
      todasContas.find((c) => c.sync_uuid !== contaUuid)?.sync_uuid ??
      todasContas[0].sync_uuid;
    setTrOrigemUuid(contaUuid);
    setTrDestinoUuid(dest);
    setTrValorTxt("");
    setTrDataTxt(hojeBr());
    setTrObs("");
    setModalTransf(true);
  }

  async function handleConfirmarTransferencia() {
    try {
      const valor = parseValorBR(trValorTxt);
      const dataIso = normalizarDataIso(trDataTxt);
      if (!dataIso) {
        avisar("Data inválida", "Use DD/MM/AAAA ou AAAA-MM-DD.");
        return;
      }
      await transferirEntreBancos({
        conta_origem_uuid: trOrigemUuid,
        conta_destino_uuid: trDestinoUuid,
        valor,
        data_transferencia: dataIso,
        observacao: trObs,
      });
      setModalTransf(false);
      await carregar();
      avisar("Sucesso", "Transferência registrada entre os dois bancos.");
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível transferir.");
    }
  }

  async function handleSalvarStatus() {
    if (!itemStatus) return;
    try {
      await alterarStatusLancamento({
        sync_uuid: itemStatus.sync_uuid,
        status: stStatus,
        data_agendamento: itemStatus.data_agendamento,
        data_vencimento: itemStatus.data_vencimento,
      });
      setItemStatus(null);
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível atualizar.");
    }
  }

  async function handleConfirmarEstorno() {
    if (!itemEstorno) return;
    try {
      await estornarLancamento(itemEstorno.sync_uuid, "UNICO");
      setItemEstorno(null);
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível estornar.");
    }
  }

  const transfEstornadas = new Set(
    (extrato?.movimentos ?? [])
      .filter(
        (m) => m.eh_transferencia === 1 && m.valor < 0 && m.transferencia_uuid,
      )
      .map((m) => m.transferencia_uuid as string),
  );

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: extrato ? `🏦 ${extrato.conta.nome}` : "Extrato do Banco",
        }}
      />

      {/* Navegação de Mês */}
      <View style={styles.navBar}>
        <Pressable
          style={styles.navBtn}
          onPress={() => setComp(deslocarCompetencia(comp, -1))}
        >
          <Text style={styles.navBtnText}>«</Text>
        </Pressable>
        <View style={styles.navCenter}>
          <Text style={styles.navTitle}>{tituloCompetencia(comp)}</Text>
          {comp !== competenciaHoje() ? (
            <Pressable onPress={() => setComp(competenciaHoje())}>
              <Text style={styles.hojeLink}>Voltar para Hoje</Text>
            </Pressable>
          ) : null}
        </View>
        <Pressable
          style={styles.navBtn}
          onPress={() => setComp(deslocarCompetencia(comp, 1))}
        >
          <Text style={styles.navBtnText}>»</Text>
        </Pressable>
      </View>

      {!extrato ? (
        <View style={{ padding: 20, alignItems: "center" }}>
          <Text style={styles.muted}>Conta bancária não encontrada.</Text>
          <Pressable
            style={[styles.btnSec, { marginTop: 12 }]}
            onPress={() => router.back()}
          >
            <Text style={styles.btnSecText}>← Voltar</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Resumo da Conta */}
          <View style={styles.resumoGrid}>
            <View style={styles.resumoBox}>
              <Text style={styles.mutedSmall}>Saldo Anterior</Text>
              <Text
                style={[
                  styles.resumoVal,
                  extrato.saldoAnterior < 0 ? styles.neg : null,
                ]}
              >
                {brl(extrato.saldoAnterior)}
              </Text>
            </View>
            <View style={[styles.resumoBox, { borderColor: "#0d6efd" }]}>
              <Text style={[styles.mutedSmall, { color: "#0d6efd" }]}>
                Saldo Real (PG)
              </Text>
              <Text
                style={[
                  styles.resumoVal,
                  extrato.saldoReal < 0 ? styles.neg : { color: "#0d6efd" },
                ]}
              >
                {brl(extrato.saldoReal)}
              </Text>
            </View>
            <View style={styles.resumoBox}>
              <Text style={styles.mutedSmall}>Entradas / Saídas</Text>
              <Text style={styles.smallBold}>
                <Text style={styles.pos}>+{brl(extrato.entradasMes)}</Text> /{" "}
                <Text style={styles.neg}>-{brl(extrato.saidasMes)}</Text>
              </Text>
              {Math.abs(extrato.transfLiquido) > 0.001 ? (
                <Text style={{ fontSize: 10, color: "#0d6efd" }}>
                  Transf.: {extrato.transfLiquido >= 0 ? "+" : "-"}
                  {brl(Math.abs(extrato.transfLiquido))}
                </Text>
              ) : null}
            </View>
            <View style={styles.resumoBox}>
              <Text style={styles.mutedSmall}>Projetado</Text>
              <Text
                style={[
                  styles.resumoVal,
                  extrato.saldoProjetado < 0 ? styles.neg : styles.pos,
                ]}
              >
                {brl(extrato.saldoProjetado)}
              </Text>
            </View>
          </View>

          {/* Ações */}
          {!fechado ? (
            <View style={styles.actionRow}>
              <Pressable
                style={[styles.btnAction, { backgroundColor: "#198754" }]}
                onPress={abrirNovo}
              >
                <Text style={styles.btnActionText}>+ Novo Lançamento</Text>
              </Pressable>
              {todasContas.length >= 2 ? (
                <Pressable
                  style={[styles.btnAction, { backgroundColor: "#0d6efd" }]}
                  onPress={abrirTransferencia}
                >
                  <Text style={styles.btnActionText}>⇄ Transferir</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {/* Lista de Movimentações */}
          <View style={styles.card}>
            <View style={[styles.cardHeader, { backgroundColor: "#1f2937" }]}>
              <Text style={styles.cardHeaderWhite}>
                Movimentações ({extrato.movimentos.length})
              </Text>
            </View>
            {extrato.movimentos.length === 0 ? (
              <Text style={styles.emptyText}>
                Nenhuma movimentação neste mês.
              </Text>
            ) : (
              extrato.movimentos.map((m) => {
                const ehTransf = m.eh_transferencia === 1;
                const ehEstorno = m.valor < 0;
                const jaEstornada =
                  ehTransf &&
                  !ehEstorno &&
                  !!m.transferencia_uuid &&
                  transfEstornadas.has(m.transferencia_uuid);
                const valSigned = m.tipo === "RECEITA" ? m.valor : -m.valor;
                const cor = COR_BADGE[m.status] ?? COR_BADGE.PENDENTE;
                const dataRef =
                  m.data_vencimento ?? (m.data_lancamento ?? "").slice(0, 10);

                return (
                  <View
                    key={m.sync_uuid}
                    style={[
                      styles.rowItem,
                      (ehEstorno || jaEstornada) && styles.rowEstorno,
                    ]}
                  >
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text
                        style={[
                          styles.itemDesc,
                          (ehEstorno || jaEstornada) && styles.textoEstorno,
                        ]}
                      >
                        {ehTransf ? "⇄ " : ""}
                        {m.descricao}
                        {jaEstornada ? " (Estornada)" : ""}
                      </Text>
                      <Text style={styles.metaText}>
                        {formatarDataBr(dataRef)}
                        {m.observacao ? ` • Obs.: ${m.observacao}` : ""}
                      </Text>
                    </View>
                    <View style={styles.rowRight}>
                      <Text
                        style={[
                          styles.itemValor,
                          valSigned >= 0 ? styles.pos : styles.neg,
                          (ehEstorno || jaEstornada) && styles.textoEstorno,
                        ]}
                      >
                        {valSigned >= 0 ? "+" : "-"}
                        {brl(Math.abs(valSigned))}
                      </Text>
                      <View style={styles.acoesRow}>
                        <Pressable
                          style={[styles.badge, { backgroundColor: cor.bg }]}
                          disabled={fechado || ehTransf}
                          onPress={() => {
                            setItemStatus(m);
                            setStStatus(m.status);
                          }}
                        >
                          <Text style={[styles.badgeText, { color: cor.fg }]}>
                            {m.status}
                          </Text>
                        </Pressable>
                        {!fechado && m.valor > 0 && !jaEstornada ? (
                          <Pressable
                            style={styles.btnEstorno}
                            onPress={() => setItemEstorno(m)}
                          >
                            <Text style={styles.btnEstornoText}>↩</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        </ScrollView>
      )}

      {/* Modal Novo Lançamento na Conta */}
      <Modal visible={modalNovo} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView>
              <Text style={styles.modalTitle}>
                Novo Lançamento — {extrato?.conta.nome}
              </Text>

              <Text style={styles.label}>Tipo</Text>
              <View style={styles.chipRow}>
                {(
                  [
                    { k: "RECEITA", l: "Entrada" },
                    { k: "DESPESA", l: "Saída" },
                    { k: "APLICACAO", l: "Aplicação" },
                  ] as const
                ).map((op) => (
                  <Pressable
                    key={op.k}
                    style={[styles.chip, tipo === op.k && styles.chipAtivo]}
                    onPress={() => setTipo(op.k)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        tipo === op.k && styles.chipTextAtivo,
                      ]}
                    >
                      {op.l}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Status</Text>
              <View style={styles.chipRow}>
                {(["PAGO", "AGENDADO", "PENDENTE"] as const).map((s) => (
                  <Pressable
                    key={s}
                    style={[styles.chip, status === s && styles.chipAtivo]}
                    onPress={() => setStatus(s)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        status === s && styles.chipTextAtivo,
                      ]}
                    >
                      {s}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Descrição</Text>
              <TextInput
                style={styles.input}
                value={descricao}
                onChangeText={setDescricao}
                placeholder="Ex: Rendimento, PIX..."
              />

              <Text style={styles.label}>Valor (R$)</Text>
              <TextInput
                style={styles.input}
                value={valorTxt}
                onChangeText={setValorTxt}
                keyboardType="decimal-pad"
                placeholder="Ex: 150,00"
              />

              <Text style={styles.label}>Data (DD/MM/AAAA)</Text>
              <TextInput
                style={styles.input}
                value={dataTxt}
                onChangeText={setDataTxt}
              />

              <Text style={styles.label}>Observação (opcional)</Text>
              <TextInput
                style={styles.input}
                value={obsTxt}
                onChangeText={setObsTxt}
              />

              <View style={styles.modalActions}>
                <Pressable
                  style={styles.btnSec}
                  onPress={() => setModalNovo(false)}
                >
                  <Text style={styles.btnSecText}>Cancelar</Text>
                </Pressable>
                <Pressable style={styles.btnPrim} onPress={handleSalvarNovo}>
                  <Text style={styles.btnPrimText}>Salvar</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal Transferência */}
      <Modal visible={modalTransf} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView>
              <Text style={styles.modalTitle}>
                ⇄ Transferência entre Bancos
              </Text>

              <Text style={styles.label}>Origem (Saída)</Text>
              <View style={styles.chipRow}>
                {todasContas.map((c) => (
                  <Pressable
                    key={`o-${c.sync_uuid}`}
                    style={[
                      styles.chip,
                      trOrigemUuid === c.sync_uuid && styles.chipAzulAtivo,
                    ]}
                    onPress={() => setTrOrigemUuid(c.sync_uuid)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        trOrigemUuid === c.sync_uuid && styles.chipTextAtivo,
                      ]}
                    >
                      {c.nome}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Destino (Entrada)</Text>
              <View style={styles.chipRow}>
                {todasContas.map((c) => (
                  <Pressable
                    key={`d-${c.sync_uuid}`}
                    style={[
                      styles.chip,
                      trDestinoUuid === c.sync_uuid && styles.chipAtivo,
                    ]}
                    onPress={() => setTrDestinoUuid(c.sync_uuid)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        trDestinoUuid === c.sync_uuid && styles.chipTextAtivo,
                      ]}
                    >
                      {c.nome}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Valor (R$)</Text>
              <TextInput
                style={styles.input}
                value={trValorTxt}
                onChangeText={setTrValorTxt}
                keyboardType="decimal-pad"
                placeholder="Ex: 200,00"
              />

              <Text style={styles.label}>Data (DD/MM/AAAA)</Text>
              <TextInput
                style={styles.input}
                value={trDataTxt}
                onChangeText={setTrDataTxt}
              />

              <Text style={styles.label}>Observação (opcional)</Text>
              <TextInput
                style={styles.input}
                value={trObs}
                onChangeText={setTrObs}
              />

              <View style={styles.modalActions}>
                <Pressable
                  style={styles.btnSec}
                  onPress={() => setModalTransf(false)}
                >
                  <Text style={styles.btnSecText}>Cancelar</Text>
                </Pressable>
                <Pressable
                  style={[styles.btnPrim, { backgroundColor: "#0d6efd" }]}
                  onPress={handleConfirmarTransferencia}
                >
                  <Text style={styles.btnPrimText}>Confirmar</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal Alterar Status */}
      <Modal visible={!!itemStatus} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Alterar Status</Text>
            <Text style={styles.muted}>{itemStatus?.descricao}</Text>
            <View style={[styles.chipRow, { marginTop: 10 }]}>
              {(["PENDENTE", "AGENDADO", "PAGO"] as const).map((s) => (
                <Pressable
                  key={s}
                  style={[styles.chip, stStatus === s && styles.chipAtivo]}
                  onPress={() => setStStatus(s)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      stStatus === s && styles.chipTextAtivo,
                    ]}
                  >
                    {s}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.modalActions}>
              <Pressable
                style={styles.btnSec}
                onPress={() => setItemStatus(null)}
              >
                <Text style={styles.btnSecText}>Cancelar</Text>
              </Pressable>
              <Pressable style={styles.btnPrim} onPress={handleSalvarStatus}>
                <Text style={styles.btnPrimText}>Salvar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Confirmar Estorno */}
      <Modal visible={!!itemEstorno} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Confirmar Estorno</Text>
            <Text style={styles.bold}>{itemEstorno?.descricao}</Text>
            <Text style={[styles.bold, styles.neg, { marginVertical: 6 }]}>
              {itemEstorno ? brl(itemEstorno.valor) : ""}
            </Text>
            {itemEstorno?.eh_transferencia === 1 ? (
              <View style={styles.avisoTransfBox}>
                <Text style={styles.avisoTransfText}>
                  ⇄ Transferência entre bancos: o estorno será aplicado
                  automaticamente na origem e no destino.
                </Text>
              </View>
            ) : null}
            <View style={styles.modalActions}>
              <Pressable
                style={styles.btnSec}
                onPress={() => setItemEstorno(null)}
              >
                <Text style={styles.btnSecText}>Cancelar</Text>
              </Pressable>
              <Pressable
                style={[styles.btnPrim, { backgroundColor: "#d97706" }]}
                onPress={handleConfirmarEstorno}
              >
                <Text style={styles.btnPrimText}>Estornar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f3f4f6" },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: "#e5e7eb",
  },
  navBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: "#f3f4f6",
    borderRadius: 6,
  },
  navBtnText: { fontSize: 16, fontWeight: "700", color: "#374151" },
  navCenter: { alignItems: "center" },
  navTitle: { fontSize: 15, fontWeight: "700", color: "#111827" },
  hojeLink: { fontSize: 12, color: "#0d6efd", marginTop: 2 },
  scrollContent: { padding: 12, paddingBottom: 28 },
  resumoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 10,
  },
  resumoBox: {
    width: "48.5%",
    backgroundColor: "#fff",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 10,
  },
  mutedSmall: { fontSize: 11, color: "#6b7280", marginBottom: 2 },
  resumoVal: { fontSize: 15, fontWeight: "800", color: "#111827" },
  smallBold: { fontSize: 11, fontWeight: "700", color: "#111827" },
  actionRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  btnAction: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: "center",
  },
  btnActionText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    overflow: "hidden",
  },
  cardHeader: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: "#e5e7eb",
  },
  cardHeaderWhite: { fontWeight: "700", fontSize: 13, color: "#fff" },
  rowItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: "#f3f4f6",
  },
  rowEstorno: { backgroundColor: "#f9fafb" },
  itemDesc: { fontSize: 13, color: "#111827", fontWeight: "500" },
  textoEstorno: { color: "#6b7280", fontStyle: "italic" },
  metaText: { fontSize: 11, color: "#6b7280", marginTop: 2 },
  rowRight: { alignItems: "flex-end" },
  itemValor: { fontSize: 13, fontWeight: "700", marginBottom: 4 },
  acoesRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4 },
  badgeText: { fontSize: 10, fontWeight: "700" },
  btnEstorno: {
    borderWidth: 1,
    borderColor: "#d97706",
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  btnEstornoText: { fontSize: 11, color: "#b45309", fontWeight: "700" },
  emptyText: {
    textAlign: "center",
    color: "#6b7280",
    fontSize: 12,
    padding: 16,
  },
  bold: { fontWeight: "700", fontSize: 13, color: "#111827" },
  muted: { fontSize: 12, color: "#6b7280" },
  pos: { color: "#198754" },
  neg: { color: "#dc3545" },
  avisoTransfBox: {
    backgroundColor: "#cff4fc",
    borderColor: "#9eeaf9",
    borderWidth: 1,
    borderRadius: 6,
    padding: 8,
    marginVertical: 6,
  },
  avisoTransfText: { fontSize: 12, color: "#055160" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 16,
    width: "100%",
    maxWidth: 400,
    maxHeight: "88%",
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 10,
  },
  label: {
    fontSize: 12,
    fontWeight: "600",
    color: "#374151",
    marginTop: 8,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#f8fafc",
  },
  chipAtivo: { backgroundColor: "#198754", borderColor: "#198754" },
  chipAzulAtivo: { backgroundColor: "#0d6efd", borderColor: "#0d6efd" },
  chipText: { fontSize: 12, color: "#374151", fontWeight: "600" },
  chipTextAtivo: { color: "#fff" },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 16,
  },
  btnSec: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: "#e5e7eb",
  },
  btnSecText: { color: "#374151", fontWeight: "600", fontSize: 13 },
  btnPrim: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: "#198754",
  },
  btnPrimText: { color: "#fff", fontWeight: "700", fontSize: 13 },
});
