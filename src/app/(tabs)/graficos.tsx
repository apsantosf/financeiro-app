// src/app/(tabs)/graficos.tsx

import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import {
    BarraComprometimento,
    GraficoBarrasAgrupadas,
    GraficoBarrasHorizontais,
    GraficoRosca,
} from "../../components/GraficosSvg";
import {
    competenciaHoje,
    deslocarCompetencia,
    tituloCompetencia,
} from "../../services/calendarioHelper";
import {
    DadosGraficos,
    FILTRO_CONSOLIDADO,
    getDadosGraficos,
} from "../../services/graficosService";
import { webTooltip } from "../../utils/tooltip";
import { brl } from "../../utils/ui";

function formatarPct(valor: number): string {
  return `${valor.toFixed(1).replace(".", ",")}%`;
}

function corBarraUso(percentual: number): string {
  if (percentual >= 90) return "#dc3545";
  if (percentual >= 70) return "#d97706";
  return "#198754";
}

export default function TelaGraficos() {
  const router = useRouter();
  const [comp, setComp] = useState(competenciaHoje());
  const [filtroConta, setFiltroConta] = useState<string | null>(null);
  const [dados, setDados] = useState<DadosGraficos | null>(null);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await getDadosGraficos(comp, filtroConta);
      setDados(res);
    } finally {
      setCarregando(false);
    }
  }, [comp, filtroConta]);

  useFocusEffect(
    useCallback(() => {
      void carregar();
    }, [carregar]),
  );

  const chaveGrafico = dados
    ? `${dados.competencia}-${dados.filtroAtual}`
    : comp;
  const maxSaldoAbs = Math.max(
    1,
    ...(dados?.saldosBancos.map((b) => Math.abs(b.saldo_atual)) ?? [1]),
  );

  return (
    <View style={styles.screen}>
      {/* Barra de navegação de competência (mesmo padrão da aba Resumo) */}
      <View style={styles.navBar}>
        <Pressable
          style={styles.navBtn}
          onPress={() => setComp(deslocarCompetencia(comp, -1))}
          {...webTooltip("Mês anterior")}
        >
          <Text style={styles.navBtnText}>«</Text>
        </Pressable>

        <View style={styles.navCenter}>
          <Text style={styles.navTitle}>{tituloCompetencia(comp)}</Text>
          <View style={styles.navSubRow}>
            <View style={styles.badgeEscopoTopo}>
              <Text style={styles.badgeEscopoTopoText} numberOfLines={1}>
                {`📊 ${dados?.escopoLabel ?? "Carregando..."}`}
              </Text>
            </View>
            {comp !== competenciaHoje() ? (
              <Pressable
                onPress={() => setComp(competenciaHoje())}
                {...webTooltip("Voltar para o mês atual")}
              >
                <Text style={styles.hojeLink}>Hoje</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <Pressable
          style={styles.navBtn}
          onPress={() => setComp(deslocarCompetencia(comp, 1))}
          {...webTooltip("Próximo mês")}
        >
          <Text style={styles.navBtnText}>»</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Seletor de Escopo (Banco Padrão, Bancos específicos ou Consolidado) */}
        {dados && dados.contasDisponiveis.length > 0 ? (
          <View style={styles.filtroCard}>
            <Text style={styles.filtroTitulo}>Escopo dos gráficos</Text>
            <View style={styles.chipRow}>
              <Pressable
                style={[
                  styles.chip,
                  dados.filtroAtual === FILTRO_CONSOLIDADO &&
                    styles.chipAzulAtivo,
                ]}
                onPress={() => setFiltroConta(FILTRO_CONSOLIDADO)}
                {...webTooltip("Somar todos os bancos ativos nos gráficos")}
              >
                <Text
                  style={[
                    styles.chipText,
                    dados.filtroAtual === FILTRO_CONSOLIDADO &&
                      styles.chipTextAtivo,
                  ]}
                >
                  Todos os Bancos
                </Text>
              </Pressable>

              {dados.contasDisponiveis.map((c) => {
                const ativo = dados.filtroAtual === c.sync_uuid;
                return (
                  <Pressable
                    key={c.sync_uuid}
                    style={[styles.chip, ativo && styles.chipAtivo]}
                    onPress={() => setFiltroConta(c.sync_uuid)}
                    {...webTooltip(
                      `Filtrar gráficos apenas pela conta ${c.nome}`,
                    )}
                  >
                    <Text
                      style={[styles.chipText, ativo && styles.chipTextAtivo]}
                    >
                      {`${c.nome}${c.eh_padrao_usuario ? " ★" : ""}`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {carregando && !dados ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color="#198754" />
            <Text style={styles.loadingText}>Calculando gráficos...</Text>
          </View>
        ) : dados ? (
          <>
            {/* 1. Saúde Financeira & Comprometimento da Renda */}
            <View style={styles.card}>
              <View style={[styles.cardHeader, { backgroundColor: "#1f2937" }]}>
                <Text style={styles.cardHeaderWhite}>
                  Saúde Financeira do Mês
                </Text>
              </View>
              <View style={styles.cardBody}>
                <BarraComprometimento saude={dados.saudeMes} />
              </View>
            </View>

            {/* 2. Composição das Despesas (Rosca interativa) */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardHeaderText}>
                  Composição das Despesas
                </Text>
              </View>
              <View style={styles.cardBody}>
                <GraficoRosca
                  key={`rosca-${chaveGrafico}`}
                  fatias={dados.composicaoDespesas}
                  tituloTotal="Despesas Mês"
                />
              </View>
            </View>

            {/* 3. Evolução dos Últimos 6 Meses (Barras agrupadas) */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardHeaderText}>
                  Evolução — Últimos 6 Meses (Receitas × Despesas)
                </Text>
              </View>
              <View style={styles.cardBody}>
                <GraficoBarrasAgrupadas
                  key={`barras-${chaveGrafico}`}
                  pontos={dados.evolucao6Meses}
                />
              </View>
            </View>

            {/* 4. Maiores Despesas do Mês (Ranking com %) */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardHeaderText}>
                  Maiores Despesas do Mês
                </Text>
              </View>
              <View style={styles.cardBody}>
                <GraficoBarrasHorizontais itens={dados.topDespesas} />
              </View>
            </View>

            {/* 5. Cartões de Crédito (Fatura do Mês + Uso de Limite) */}
            {dados.cartoes.length > 0 ? (
              <View style={styles.card}>
                <View style={[styles.cardHeader, styles.headerComAcao]}>
                  <Text style={styles.cardHeaderText}>
                    Cartões — Uso de Limite e Fatura
                  </Text>
                  <Pressable
                    style={styles.btnLinkHeader}
                    onPress={() => router.push("/(tabs)/cartoes")}
                    {...webTooltip("Abrir aba de Cartões")}
                  >
                    <Text style={styles.btnLinkHeaderText}>
                      Abrir Cartões ›
                    </Text>
                  </Pressable>
                </View>
                <View style={[styles.cardBody, { gap: 12 }]}>
                  {dados.cartoes.map((ct) => {
                    const cor = corBarraUso(ct.percentualUso);
                    const pctLargura = Math.max(
                      0,
                      Math.min(100, ct.percentualUso),
                    );
                    return (
                      <View key={ct.sync_uuid} style={styles.cartaoBox}>
                        <View style={styles.cartaoTopRow}>
                          <View style={styles.cartaoNomeWrap}>
                            <Text style={styles.bold}>{ct.nome}</Text>
                            {ct.titular_nome ? (
                              <View style={styles.badgeTitular}>
                                <Text style={styles.badgeTitularText}>
                                  {ct.titular_nome}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          <Text style={[styles.pctCartao, { color: cor }]}>
                            {`${formatarPct(ct.percentualUso)} usado`}
                          </Text>
                        </View>

                        <View style={styles.barraTrilha}>
                          <View
                            style={[
                              styles.barraPreenchimento,
                              {
                                width: `${pctLargura}%`,
                                backgroundColor: cor,
                              },
                            ]}
                          />
                        </View>

                        <View style={styles.cartaoMetaRow}>
                          <View style={styles.metaPar}>
                            <Text style={styles.cartaoMetaTxt}>
                              Fatura mês:
                            </Text>
                            <Text style={styles.bold}>{brl(ct.faturaMes)}</Text>
                          </View>
                          <View style={styles.metaPar}>
                            <Text style={styles.cartaoMetaTxt}>
                              Comprometido:
                            </Text>
                            <Text style={styles.bold}>{brl(ct.usado)}</Text>
                          </View>
                        </View>
                        <View style={styles.cartaoMetaRow}>
                          <View style={styles.metaPar}>
                            <Text style={styles.cartaoMetaTxt}>
                              Disponível:
                            </Text>
                            <Text style={[styles.bold, styles.pos]}>
                              {brl(ct.disponivel)}
                            </Text>
                          </View>
                          <Text style={styles.cartaoMetaTxt}>
                            {`Limite: ${brl(ct.limite)}`}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {/* 6. Distribuição de Saldos por Banco (Sempre Consolidado) */}
            {dados.saldosBancos.length > 0 ? (
              <View style={[styles.card, { borderColor: "#0d6efd" }]}>
                <View
                  style={[styles.cardHeader, { backgroundColor: "#0d6efd" }]}
                >
                  <Text style={styles.cardHeaderWhite}>
                    Distribuição de Saldos por Banco (PG)
                  </Text>
                </View>
                <View style={styles.cardBody}>
                  <View style={styles.consolidadoRow}>
                    <Text style={styles.mutedBold}>Consolidado Total:</Text>
                    <Text
                      style={[
                        styles.consolidadoValor,
                        dados.somaTotalBancos < 0
                          ? styles.neg
                          : { color: "#0d6efd" },
                      ]}
                    >
                      {brl(dados.somaTotalBancos)}
                    </Text>
                  </View>

                  <View style={{ gap: 10 }}>
                    {dados.saldosBancos.map((b) => {
                      const negativo = b.saldo_atual < 0;
                      const larguraPct =
                        Math.abs(b.saldo_atual) > 0.005
                          ? Math.max(
                              5,
                              Math.min(
                                100,
                                (Math.abs(b.saldo_atual) / maxSaldoAbs) * 100,
                              ),
                            )
                          : 0;
                      return (
                        <Pressable
                          key={b.sync_uuid}
                          style={styles.bancoRowBtn}
                          onPress={() =>
                            router.push({
                              pathname: "/conta-extrato" as any,
                              params: { conta_uuid: b.sync_uuid, comp },
                            })
                          }
                          {...webTooltip(`Abrir extrato de ${b.nome}`)}
                        >
                          <View style={styles.bancoTopRow}>
                            <View style={styles.bancoNomeWrap}>
                              <Text style={styles.bold}>{b.nome}</Text>
                              {b.eh_padrao_usuario ? (
                                <View style={styles.badgePadrao}>
                                  <Text style={styles.badgePadraoText}>
                                    Seu padrão
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                            <View style={styles.bancoValorRow}>
                              <Text
                                style={[
                                  styles.bold,
                                  negativo
                                    ? styles.neg
                                    : b.saldo_atual > 0
                                      ? styles.pos
                                      : styles.muted,
                                ]}
                              >
                                {brl(b.saldo_atual)}
                              </Text>
                              {!negativo && b.percentualPositivo > 0 ? (
                                <Text style={styles.bancoPctTxt}>
                                  {`(${formatarPct(b.percentualPositivo)})`}
                                </Text>
                              ) : null}
                            </View>
                          </View>

                          <View style={styles.barraTrilha}>
                            {larguraPct > 0 ? (
                              <View
                                style={[
                                  styles.barraPreenchimento,
                                  {
                                    width: `${larguraPct}%`,
                                    backgroundColor: negativo
                                      ? "#dc3545"
                                      : b.eh_padrao_usuario
                                        ? "#0d6efd"
                                        : "#198754",
                                  },
                                ]}
                              />
                            ) : null}
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.dicaExtrato}>
                    Toque em qualquer banco acima para abrir o extrato do mês.
                  </Text>
                </View>
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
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
  navCenter: { alignItems: "center", flex: 1, paddingHorizontal: 6 },
  navTitle: { fontSize: 15, fontWeight: "700", color: "#111827" },
  navSubRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 3,
    flexWrap: "wrap",
  },
  badgeEscopoTopo: {
    backgroundColor: "#e0f2fe",
    borderWidth: 1,
    borderColor: "#bae6fd",
    paddingHorizontal: 8,
    paddingVertical: 1,
    borderRadius: 99,
    maxWidth: 230,
  },
  badgeEscopoTopoText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#0369a1",
  },
  hojeLink: { fontSize: 12, color: "#0d6efd", fontWeight: "600" },
  scrollContent: { padding: 12, paddingBottom: 28 },
  filtroCard: {
    backgroundColor: "#fff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 10,
    marginBottom: 12,
  },
  filtroTitulo: {
    fontSize: 11,
    fontWeight: "700",
    color: "#6b7280",
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: "#f8fafc",
  },
  chipAtivo: { backgroundColor: "#198754", borderColor: "#198754" },
  chipAzulAtivo: { backgroundColor: "#0d6efd", borderColor: "#0d6efd" },
  chipText: { fontSize: 12, color: "#374151", fontWeight: "600" },
  chipTextAtivo: { color: "#fff" },
  loadingBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 36,
    gap: 8,
  },
  loadingText: { fontSize: 12, color: "#6b7280", fontWeight: "600" },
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
  headerComAcao: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  btnLinkHeader: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  btnLinkHeaderText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#0d6efd",
  },
  cardHeaderText: { fontWeight: "700", fontSize: 13, color: "#1f2937" },
  cardHeaderWhite: { fontWeight: "700", fontSize: 13, color: "#fff" },
  cardBody: { padding: 12 },
  cartaoBox: {
    backgroundColor: "#f9fafb",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 8,
    padding: 10,
  },
  cartaoTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
    gap: 8,
  },
  cartaoNomeWrap: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    flex: 1,
  },
  pctCartao: { fontSize: 12, fontWeight: "800" },
  cartaoMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 5,
    gap: 6,
  },
  metaPar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  cartaoMetaTxt: { fontSize: 11, color: "#4b5563" },
  barraTrilha: {
    height: 9,
    borderRadius: 99,
    backgroundColor: "#e5e7eb",
    overflow: "hidden",
  },
  barraPreenchimento: {
    height: "100%",
    borderRadius: 99,
  },
  consolidadoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 8,
    marginBottom: 10,
    borderBottomWidth: 1,
    borderColor: "#e5e7eb",
  },
  mutedBold: { fontSize: 13, fontWeight: "700", color: "#4b5563" },
  consolidadoValor: { fontSize: 17, fontWeight: "800" },
  bancoRowBtn: {
    paddingVertical: 4,
  },
  bancoTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 5,
    gap: 8,
  },
  bancoNomeWrap: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 5,
    flex: 1,
  },
  bancoValorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  bancoPctTxt: { fontSize: 11, fontWeight: "600", color: "#6b7280" },
  badgePadrao: {
    backgroundColor: "#ffc107",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 99,
  },
  badgePadraoText: { color: "#111827", fontSize: 9, fontWeight: "700" },
  badgeTitular: {
    backgroundColor: "#e0f2fe",
    borderWidth: 1,
    borderColor: "#bae6fd",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  badgeTitularText: { fontSize: 10, fontWeight: "600", color: "#0369a1" },
  dicaExtrato: {
    fontSize: 11,
    color: "#6b7280",
    marginTop: 10,
    textAlign: "center",
  },
  bold: { fontWeight: "700", fontSize: 13, color: "#111827" },
  muted: { fontSize: 12, color: "#6b7280" },
  pos: { color: "#198754" },
  neg: { color: "#dc3545" },
});
