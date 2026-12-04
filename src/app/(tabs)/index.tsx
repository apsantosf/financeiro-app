//   src/app(tabs)/index.tsx

import { useFocusEffect, useRouter } from "expo-router";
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
import { Lancamento } from "../../database/db";
import {
  competenciaHoje,
  dataLimiteFechamentoBr,
  deslocarCompetencia,
  mesEstaFechado,
  tituloCompetencia,
  verificarDataNaoUtil,
} from "../../services/calendarioHelper";
import {
  alterarStatusLancamento,
  DadosMes,
  estornarLancamento,
  getDadosMes,
  salvarLancamento,
} from "../../services/financeiroService";
import { avisar, brl, parseValorBR } from "../../utils/ui";

function normalizarDataIso(texto: string): string | null {
  const limpo = texto.trim();
  if (!limpo) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpo)) return limpo;
  const m = limpo.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

function formatarDataCurta(iso: string | null): string {
  if (!iso || iso.length < 10) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

const COR_BADGE: Record<string, { bg: string; fg: string }> = {
  PAGO: { bg: "#198754", fg: "#fff" },
  AGENDADO: { bg: "#ffc107", fg: "#111827" },
  PENDENTE: { bg: "#6c757d", fg: "#fff" },
};

export default function TelaResumo() {
  const router = useRouter();
  const [comp, setComp] = useState(competenciaHoje());
  const [dados, setDados] = useState<DadosMes | null>(null);

  // Modal Novo Lançamento
  const [modalNovo, setModalNovo] = useState(false);
  const [tipo, setTipo] = useState<"DESPESA" | "RECEITA" | "APLICACAO">(
    "DESPESA",
  );
  const [periodo, setPeriodo] = useState<"ATE_25" | "APOS_25">("ATE_25");
  const [descricao, setDescricao] = useState("");
  const [valorTxt, setValorTxt] = useState("");
  const [status, setStatus] = useState<"PENDENTE" | "AGENDADO" | "PAGO">(
    "PENDENTE",
  );
  const [dataVenc, setDataVenc] = useState("");
  const [dataAgend, setDataAgend] = useState("");
  const [frequencia, setFrequencia] = useState<
    "UNICO" | "PARCELADO" | "INDETERMINADO"
  >("UNICO");
  const [qtdMeses, setQtdMeses] = useState("2");

  // Modal Alterar Status
  const [itemStatus, setItemStatus] = useState<Lancamento | null>(null);
  const [stStatus, setStStatus] = useState<"PENDENTE" | "AGENDADO" | "PAGO">(
    "PENDENTE",
  );
  const [stAgend, setStAgend] = useState("");
  const [stVenc, setStVenc] = useState("");

  // Modal Estorno
  const [itemEstorno, setItemEstorno] = useState<Lancamento | null>(null);
  const [escopoEstorno, setEscopoEstorno] = useState<"UNICO" | "FUTUROS">(
    "UNICO",
  );

  const fechado = mesEstaFechado(comp);

  const carregar = useCallback(async () => {
    const res = await getDadosMes(comp);
    setDados(res);
  }, [comp]);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  function abrirNovoLancamento() {
    setTipo("DESPESA");
    setPeriodo("ATE_25");
    setDescricao("");
    setValorTxt("");
    setStatus("PENDENTE");
    setDataVenc("");
    setDataAgend("");
    setFrequencia("UNICO");
    setQtdMeses("2");
    setModalNovo(true);
  }

  function handleMudarVencNovo(txt: string) {
    setDataVenc(txt);
    const iso = normalizarDataIso(txt);
    if (iso) {
      const dia = Number(iso.split("-")[2]);
      if (!Number.isNaN(dia)) {
        setPeriodo(dia <= 25 ? "ATE_25" : "APOS_25");
      }
    }
  }

  async function handleSalvarNovo() {
    try {
      const valor = parseValorBR(valorTxt);
      const vencIso = dataVenc.trim() ? normalizarDataIso(dataVenc) : null;
      const agendIso = dataAgend.trim() ? normalizarDataIso(dataAgend) : null;

      if (dataVenc.trim() && !vencIso) {
        avisar(
          "Data inválida",
          "Use o formato DD/MM/AAAA ou AAAA-MM-DD no vencimento.",
        );
        return;
      }
      if (dataAgend.trim() && !agendIso) {
        avisar(
          "Data inválida",
          "Use o formato DD/MM/AAAA ou AAAA-MM-DD no agendamento.",
        );
        return;
      }

      await salvarLancamento({
        competencia: comp,
        tipo,
        periodo: tipo === "DESPESA" ? periodo : null,
        descricao,
        valor,
        status,
        frequencia,
        qtd_meses: Number(qtdMeses) || 2,
        data_agendamento: agendIso,
        data_vencimento: vencIso,
      });
      setModalNovo(false);
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível salvar.");
    }
  }

  function abrirModalStatus(item: Lancamento) {
    if (fechado) return;
    setItemStatus(item);
    setStStatus(item.status);
    setStAgend(item.data_agendamento ?? "");
    setStVenc(item.data_vencimento ?? "");
  }

  async function handleSalvarStatus() {
    if (!itemStatus) return;
    try {
      const agendIso = stAgend.trim() ? normalizarDataIso(stAgend) : null;
      const vencIso = stVenc.trim() ? normalizarDataIso(stVenc) : null;
      if (stAgend.trim() && !agendIso) {
        avisar("Data inválida", "Data de agendamento inválida.");
        return;
      }
      if (stVenc.trim() && !vencIso) {
        avisar("Data inválida", "Data de vencimento inválida.");
        return;
      }
      await alterarStatusLancamento({
        sync_uuid: itemStatus.sync_uuid,
        status: stStatus,
        data_agendamento: agendIso,
        data_vencimento: vencIso,
      });
      setItemStatus(null);
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível atualizar.");
    }
  }

  function abrirModalEstorno(item: Lancamento) {
    setItemEstorno(item);
    setEscopoEstorno("UNICO");
  }

  async function handleConfirmarEstorno() {
    if (!itemEstorno) return;
    try {
      await estornarLancamento(itemEstorno.sync_uuid, escopoEstorno);
      setItemEstorno(null);
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível estornar.");
    }
  }

  function renderLinhaLancamento(l: Lancamento) {
    const cor = COR_BADGE[l.status] ?? COR_BADGE.PENDENTE;
    const negativo = l.valor < 0;
    const avisoVenc =
      !negativo && l.status !== "PAGO"
        ? verificarDataNaoUtil(l.data_vencimento)
        : null;

    return (
      <View
        key={l.sync_uuid}
        style={[styles.rowItem, negativo && styles.rowEstorno]}
      >
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={[styles.itemDesc, negativo && styles.textoEstorno]}>
            {l.descricao}
          </Text>
          <View style={styles.metaRow}>
            {l.data_vencimento ? (
              <Text style={styles.metaText}>
                Venc: {formatarDataCurta(l.data_vencimento)}
              </Text>
            ) : null}
            {l.data_agendamento ? (
              <Text style={styles.metaText}>
                • Agend: {formatarDataCurta(l.data_agendamento)}
              </Text>
            ) : null}
          </View>
          {avisoVenc ? (
            <Text style={styles.alertaInline}>
              ⚠ {avisoVenc.motivo} (útil ant.: {avisoVenc.dia_util_curto})
            </Text>
          ) : null}
        </View>

        <View style={styles.rowRight}>
          <Text style={[styles.itemValor, negativo && styles.textoEstorno]}>
            {brl(l.valor)}
          </Text>
          <View style={styles.acoesRow}>
            <Pressable
              style={[styles.badge, { backgroundColor: cor.bg }]}
              onPress={() => abrirModalStatus(l)}
              disabled={fechado}
            >
              <Text style={[styles.badgeText, { color: cor.fg }]}>
                {l.status}
              </Text>
            </Pressable>
            {!fechado && l.valor > 0 ? (
              <Pressable
                style={styles.btnEstorno}
                onPress={() => abrirModalEstorno(l)}
              >
                <Text style={styles.btnEstornoText}>↩</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    );
  }

  const despP1 =
    dados?.lancamentos.filter(
      (l) => l.tipo === "DESPESA" && l.periodo === "ATE_25",
    ) ?? [];
  const despP2 =
    dados?.lancamentos.filter(
      (l) => l.tipo === "DESPESA" && l.periodo === "APOS_25",
    ) ?? [];
  const receitas = dados?.lancamentos.filter((l) => l.tipo === "RECEITA") ?? [];

  return (
    <View style={styles.screen}>
      {/* Barra de navegação de mês */}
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

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Ação principal ou aviso de mês fechado */}
        <View style={styles.topActionRow}>
          {fechado ? (
            <View style={styles.badgeFechado}>
              <Text style={styles.badgeFechadoText}>
                Mês Fechado (após {dataLimiteFechamentoBr(comp)})
              </Text>
            </View>
          ) : (
            <Pressable style={styles.btnNovo} onPress={abrirNovoLancamento}>
              <Text style={styles.btnNovoText}>+ Novo Lançamento</Text>
            </Pressable>
          )}
        </View>

        {/* Alertas de fim de semana / feriado */}
        {dados && dados.alertasDiaNaoUtil.length > 0 ? (
          <View style={styles.alertaBox}>
            <Text style={styles.alertaTitulo}>
              ⚠ Atenção: data em fim de semana ou feriado
            </Text>
            {dados.alertasDiaNaoUtil.map((al, i) => (
              <Text key={i} style={styles.alertaItem}>
                • {al.descricao} ({al.campo} em {al.aviso.data_br} —{" "}
                {al.aviso.motivo}) → útil ant.: {al.aviso.dia_util_anterior}
              </Text>
            ))}
          </View>
        ) : null}

        {dados ? (
          <>
            {/* Resumo do Mês */}
            <View style={styles.card}>
              <View style={[styles.cardHeader, { backgroundColor: "#1f2937" }]}>
                <Text style={styles.cardHeaderWhite}>Resumo do Mês</Text>
              </View>
              <View style={styles.cardBody}>
                <View style={styles.resumoRowDestaque}>
                  <Text style={styles.bold}>Saldo Mês Anterior</Text>
                  <Text
                    style={[
                      styles.bold,
                      dados.saldoMesAnterior < 0 ? styles.neg : styles.pos,
                    ]}
                  >
                    {brl(dados.saldoMesAnterior)}
                  </Text>
                </View>

                <View style={styles.resumoRow}>
                  <Text style={styles.bold}>Receitas (Total)</Text>
                  <Text style={[styles.bold, styles.pos]}>
                    {brl(dados.totais.receita_prevista)}
                  </Text>
                </View>
                <Text style={styles.subResumo}>
                  Pagas: {brl(dados.resumo.rec_pago)} • Agend:{" "}
                  {brl(dados.resumo.rec_agendado)} • Pend:{" "}
                  {brl(dados.resumo.rec_pendente)}
                </Text>

                <View style={[styles.resumoRow, { marginTop: 6 }]}>
                  <Text style={styles.bold}>Despesas (Total)</Text>
                  <Text style={[styles.bold, styles.neg]}>
                    {brl(dados.totais.total_despesas)}
                  </Text>
                </View>
                <Text style={styles.subResumo}>
                  Pagas (c/ Diários): {brl(dados.resumo.desp_pago)} • Agend:{" "}
                  {brl(dados.resumo.desp_agendado)} • Pend:{" "}
                  {brl(dados.resumo.desp_pendente)}
                </Text>

                <View style={styles.divider} />
                <View style={styles.resumoRow}>
                  <Text style={styles.bold}>Total Geral (Projetado)</Text>
                  <Text
                    style={[
                      styles.bold,
                      dados.totais.total_geral_projetado < 0
                        ? styles.neg
                        : styles.pos,
                    ]}
                  >
                    {brl(dados.totais.total_geral_projetado)}
                  </Text>
                </View>
                <View style={[styles.resumoRow, styles.saldoRealBox]}>
                  <Text style={styles.bold}>Saldo Real (PG)</Text>
                  <Text
                    style={[
                      styles.bold,
                      dados.totais.saldo_real_acumulado < 0
                        ? styles.neg
                        : styles.pos,
                    ]}
                  >
                    {brl(dados.totais.saldo_real_acumulado)}
                  </Text>
                </View>
              </View>
            </View>

            {/* Cheque Especial */}
            <View
              style={[
                styles.card,
                {
                  borderColor: dados.chequeEspecial.usando
                    ? "#dc3545"
                    : "#198754",
                },
              ]}
            >
              <View
                style={[
                  styles.cardHeader,
                  {
                    backgroundColor: dados.chequeEspecial.usando
                      ? "#dc3545"
                      : "#198754",
                  },
                ]}
              >
                <Text style={styles.cardHeaderWhite}>Cheque Especial</Text>
              </View>
              <View style={styles.cardBody}>
                <View style={styles.resumoRow}>
                  <Text style={styles.muted}>Limite total</Text>
                  <Text style={styles.bold}>
                    {brl(dados.chequeEspecial.limite)}
                  </Text>
                </View>
                <View style={styles.resumoRow}>
                  <Text
                    style={
                      dados.chequeEspecial.usando ? styles.neg : styles.pos
                    }
                  >
                    Em uso
                  </Text>
                  <Text
                    style={[
                      styles.bold,
                      dados.chequeEspecial.usando ? styles.neg : styles.pos,
                    ]}
                  >
                    {brl(dados.chequeEspecial.valorUsado)}
                  </Text>
                </View>
                <View style={styles.resumoRow}>
                  <Text style={styles.muted}>Ainda disponível</Text>
                  <Text style={styles.bold}>
                    {brl(dados.chequeEspecial.disponivel)}
                  </Text>
                </View>
                {dados.chequeEspecial.excedido > 0 ? (
                  <View style={styles.excedidoBox}>
                    <Text style={styles.excedidoText}>
                      Limite excedido em {brl(dados.chequeEspecial.excedido)}!
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            {/* 1ª Parte */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardHeaderText}>
                  A pagar até o dia 25 (1ª Parte)
                </Text>
              </View>
              {despP1.length === 0 ? (
                <Text style={styles.emptyText}>
                  Nenhum lançamento na 1ª parte.
                </Text>
              ) : (
                despP1.map(renderLinhaLancamento)
              )}
              <View style={styles.subtotalRow}>
                <Text style={styles.bold}>Sub-Total (1ª parte)</Text>
                <Text style={styles.bold}>{brl(dados.totais.despesa_p1)}</Text>
              </View>
            </View>

            {/* 2ª Parte */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardHeaderText}>
                  Dia 25 ao fim do mês (2ª Parte)
                </Text>
              </View>
              {despP2.map(renderLinhaLancamento)}
              <Pressable
                style={styles.rowItem}
                onPress={() => router.push("/(tabs)/diarias")}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemDesc}>Gastos Diversos (Diários)</Text>
                  <Text style={styles.metaText}>Toque para ver ou lançar</Text>
                </View>
                <View style={styles.rowRight}>
                  <Text style={styles.itemValor}>
                    {brl(dados.totais.gastos_diversos)}
                  </Text>
                  <View style={[styles.badge, { backgroundColor: "#198754" }]}>
                    <Text style={[styles.badgeText, { color: "#fff" }]}>
                      PAGO
                    </Text>
                  </View>
                </View>
              </Pressable>
              <View style={styles.subtotalRow}>
                <Text style={styles.bold}>Sub-Total (2ª parte)</Text>
                <Text style={styles.bold}>{brl(dados.totais.despesa_p2)}</Text>
              </View>
            </View>

            {/* Receitas */}
            <View style={styles.card}>
              <View style={[styles.cardHeader, { backgroundColor: "#198754" }]}>
                <Text style={styles.cardHeaderWhite}>Receitas</Text>
              </View>
              {receitas.length === 0 ? (
                <Text style={styles.emptyText}>Nenhuma receita lançada.</Text>
              ) : (
                receitas.map(renderLinhaLancamento)
              )}
              <View style={styles.subtotalRow}>
                <Text style={styles.bold}>Total Receitas</Text>
                <Text style={[styles.bold, styles.pos]}>
                  {brl(dados.totais.receita_prevista)}
                </Text>
              </View>
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* Modal: Novo Lançamento */}
      <Modal visible={modalNovo} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView>
              <Text style={styles.modalTitle}>
                Novo Lançamento ({tituloCompetencia(comp)})
              </Text>

              <Text style={styles.label}>Tipo</Text>
              <View style={styles.chipRow}>
                {(["DESPESA", "RECEITA", "APLICACAO"] as const).map((t) => (
                  <Pressable
                    key={t}
                    style={[styles.chip, tipo === t && styles.chipAtivo]}
                    onPress={() => setTipo(t)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        tipo === t && styles.chipTextAtivo,
                      ]}
                    >
                      {t}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {tipo === "DESPESA" ? (
                <>
                  <Text style={styles.label}>Período</Text>
                  <View style={styles.chipRow}>
                    <Pressable
                      style={[
                        styles.chip,
                        periodo === "ATE_25" && styles.chipAtivo,
                      ]}
                      onPress={() => setPeriodo("ATE_25")}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          periodo === "ATE_25" && styles.chipTextAtivo,
                        ]}
                      >
                        Até dia 25
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[
                        styles.chip,
                        periodo === "APOS_25" && styles.chipAtivo,
                      ]}
                      onPress={() => setPeriodo("APOS_25")}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          periodo === "APOS_25" && styles.chipTextAtivo,
                        ]}
                      >
                        Após dia 25
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : null}

              <Text style={styles.label}>Descrição</Text>
              <TextInput
                style={styles.input}
                value={descricao}
                onChangeText={setDescricao}
                placeholder="Ex: Condomínio, Salário..."
              />

              <Text style={styles.label}>Valor (R$)</Text>
              <TextInput
                style={styles.input}
                value={valorTxt}
                onChangeText={setValorTxt}
                keyboardType="decimal-pad"
                placeholder="Ex: 350,00"
              />

              <Text style={styles.label}>Status</Text>
              <View style={styles.chipRow}>
                {(["PENDENTE", "AGENDADO", "PAGO"] as const).map((s) => (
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

              <Text style={styles.label}>Data Vencimento (DD/MM/AAAA)</Text>
              <TextInput
                style={styles.input}
                value={dataVenc}
                onChangeText={handleMudarVencNovo}
                placeholder="Opcional — Ex: 15/12/2026"
              />

              {status !== "PENDENTE" ? (
                <>
                  <Text style={styles.label}>
                    Data Agendamento (DD/MM/AAAA)
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={dataAgend}
                    onChangeText={setDataAgend}
                    placeholder="Opcional — Ex: 10/12/2026"
                  />
                </>
              ) : null}

              <Text style={styles.label}>Frequência</Text>
              <View style={styles.chipRow}>
                {(["UNICO", "PARCELADO", "INDETERMINADO"] as const).map((f) => (
                  <Pressable
                    key={f}
                    style={[styles.chip, frequencia === f && styles.chipAtivo]}
                    onPress={() => setFrequencia(f)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        frequencia === f && styles.chipTextAtivo,
                      ]}
                    >
                      {f === "INDETERMINADO" ? "FIXO" : f}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {frequencia === "PARCELADO" ? (
                <>
                  <Text style={styles.label}>Qtd. de Meses</Text>
                  <TextInput
                    style={styles.input}
                    value={qtdMeses}
                    onChangeText={setQtdMeses}
                    keyboardType="number-pad"
                  />
                </>
              ) : null}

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

      {/* Modal: Alterar Status / Datas */}
      <Modal visible={!!itemStatus} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Atualizar Status</Text>
            <Text style={styles.muted}>{itemStatus?.descricao}</Text>

            <Text style={[styles.label, { marginTop: 10 }]}>Status</Text>
            <View style={styles.chipRow}>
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

            {stStatus !== "PENDENTE" ? (
              <>
                <Text style={styles.label}>
                  Data Agendamento (AAAA-MM-DD ou DD/MM/AAAA)
                </Text>
                <TextInput
                  style={styles.input}
                  value={stAgend}
                  onChangeText={setStAgend}
                />
              </>
            ) : null}

            <Text style={styles.label}>
              Data Vencimento (AAAA-MM-DD ou DD/MM/AAAA)
            </Text>
            <TextInput
              style={styles.input}
              value={stVenc}
              onChangeText={setStVenc}
            />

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

      {/* Modal: Confirmar Estorno */}
      <Modal visible={!!itemEstorno} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Confirmar Estorno</Text>
            <Text style={styles.muted}>
              Será criado um lançamento negativo para:
            </Text>
            <Text style={[styles.bold, { marginTop: 6 }]}>
              {itemEstorno?.descricao}
            </Text>
            <Text style={[styles.bold, styles.neg, { marginBottom: 10 }]}>
              {itemEstorno ? brl(itemEstorno.valor) : ""}
            </Text>

            {itemEstorno?.grupo_id ? (
              <View style={styles.chipRow}>
                <Pressable
                  style={[
                    styles.chip,
                    escopoEstorno === "UNICO" && styles.chipAtivo,
                  ]}
                  onPress={() => setEscopoEstorno("UNICO")}
                >
                  <Text
                    style={[
                      styles.chipText,
                      escopoEstorno === "UNICO" && styles.chipTextAtivo,
                    ]}
                  >
                    Só este mês
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.chip,
                    escopoEstorno === "FUTUROS" && styles.chipAtivo,
                  ]}
                  onPress={() => setEscopoEstorno("FUTUROS")}
                >
                  <Text
                    style={[
                      styles.chipText,
                      escopoEstorno === "FUTUROS" && styles.chipTextAtivo,
                    ]}
                  >
                    Este e futuros
                  </Text>
                </Pressable>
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
                <Text style={styles.btnPrimText}>Confirmar Estorno</Text>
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
  navTitle: { fontSize: 16, fontWeight: "700", color: "#111827" },
  hojeLink: { fontSize: 12, color: "#0d6efd", marginTop: 2 },
  scrollContent: { padding: 12, paddingBottom: 28 },
  topActionRow: { marginBottom: 10 },
  btnNovo: {
    backgroundColor: "#198754",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  btnNovoText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  badgeFechado: {
    backgroundColor: "#6c757d",
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
  },
  badgeFechadoText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  alertaBox: {
    backgroundColor: "#fff3cd",
    borderColor: "#ffecb5",
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  alertaTitulo: {
    fontWeight: "700",
    fontSize: 12,
    color: "#664d03",
    marginBottom: 4,
  },
  alertaItem: { fontSize: 11, color: "#664d03", marginBottom: 2 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 12,
    overflow: "hidden",
  },
  cardHeader: {
    backgroundColor: "#f8f9fa",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: "#e5e7eb",
  },
  cardHeaderText: { fontWeight: "700", fontSize: 13, color: "#1f2937" },
  cardHeaderWhite: { fontWeight: "700", fontSize: 13, color: "#fff" },
  cardBody: { padding: 12 },
  resumoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginVertical: 2,
  },
  resumoRowDestaque: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#f3f4f6",
    padding: 6,
    borderRadius: 6,
    marginBottom: 8,
  },
  subResumo: { fontSize: 11, color: "#6b7280", marginTop: 2 },
  divider: { height: 1, backgroundColor: "#e5e7eb", marginVertical: 8 },
  saldoRealBox: {
    backgroundColor: "#cff4fc",
    padding: 6,
    borderRadius: 6,
    marginTop: 6,
  },
  excedidoBox: {
    marginTop: 8,
    backgroundColor: "#f8d7da",
    padding: 6,
    borderRadius: 6,
    alignItems: "center",
  },
  excedidoText: { color: "#842029", fontWeight: "700", fontSize: 12 },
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
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
  metaText: { fontSize: 11, color: "#6b7280" },
  alertaInline: {
    fontSize: 11,
    color: "#997404",
    fontWeight: "700",
    marginTop: 2,
  },
  rowRight: { alignItems: "flex-end" },
  itemValor: {
    fontSize: 13,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 4,
  },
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
  subtotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#e5e7eb",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  emptyText: {
    textAlign: "center",
    color: "#6b7280",
    fontSize: 12,
    padding: 12,
  },
  bold: { fontWeight: "700", fontSize: 13, color: "#111827" },
  muted: { fontSize: 12, color: "#6b7280" },
  pos: { color: "#198754" },
  neg: { color: "#dc3545" },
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
