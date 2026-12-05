// src/app/(tabs)/cartoes.tsx

import { useFocusEffect } from "expo-router";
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
import { CartaoCredito, ContaBancaria } from "../../database/db";
import {
  competenciaHoje,
  deslocarCompetencia,
  hojeIso,
  mesEstaFechado,
  tituloCompetencia,
} from "../../services/calendarioHelper";
import {
  alternarConciliacaoParcela,
  estornarCompraCartao,
  listarCartoes,
  registrarCompraCartao,
  salvarCartao,
} from "../../services/cartaoService";
import {
  getDadosMes,
  listarContasBancarias,
  ParcelaDetalhada,
} from "../../services/financeiroService";
import { avisar, brl, confirmar, parseValorBR } from "../../utils/ui";

function normalizarDataIso(texto: string): string | null {
  const limpo = texto.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpo)) return limpo;
  const m = limpo.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

function isoParaBr(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export default function TelaCartoes() {
  const [comp, setComp] = useState(competenciaHoje());
  const [cartoesAtivos, setCartoesAtivos] = useState<CartaoCredito[]>([]);
  const [todosCartoes, setTodosCartoes] = useState<CartaoCredito[]>([]);
  const [contas, setContas] = useState<ContaBancaria[]>([]);
  const [parcelas, setParcelas] = useState<ParcelaDetalhada[]>([]);

  // Modal Nova Compra
  const [modalCompra, setModalCompra] = useState(false);
  const [compraCartaoUuid, setCompraCartaoUuid] = useState("");
  const [compraDesc, setCompraDesc] = useState("");
  const [compraData, setCompraData] = useState(isoParaBr(hojeIso()));
  const [compraValor, setCompraValor] = useState("");
  const [compraParcelas, setCompraParcelas] = useState("1");

  // Modal Gerenciar Cartões
  const [modalGerenciar, setModalGerenciar] = useState(false);
  const [editCartaoUuid, setEditCartaoUuid] = useState<string | undefined>(
    undefined,
  );
  const [cardNome, setCardNome] = useState("");
  const [cardLimite, setCardLimite] = useState("0,00");
  const [cardFech, setCardFech] = useState("10");
  const [cardVenc, setCardVenc] = useState("20");
  const [cardAtivo, setCardAtivo] = useState(1);
  const [cardContaUuid, setCardContaUuid] = useState("");

  const fechado = mesEstaFechado(comp);

  const carregar = useCallback(async () => {
    const [dadosMes, listaCompleta, listaContas] = await Promise.all([
      getDadosMes(comp),
      listarCartoes(),
      listarContasBancarias(),
    ]);
    setCartoesAtivos(dadosMes.cartoesAtivos);
    setParcelas(dadosMes.parcelasCartao);
    setTodosCartoes(listaCompleta);
    setContas(listaContas);
  }, [comp]);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  const nomeBancoPorUuid = (uuid: string | null | undefined): string => {
    if (!uuid) return "Padrão";
    return contas.find((c) => c.sync_uuid === uuid)?.nome ?? "Padrão";
  };

  function abrirNovaCompra() {
    if (cartoesAtivos.length === 0) {
      avisar(
        "Sem cartões",
        'Cadastre um cartão em "Gerenciar Cartões" primeiro.',
      );
      return;
    }
    setCompraCartaoUuid(cartoesAtivos[0].sync_uuid);
    setCompraDesc("");
    setCompraData(isoParaBr(hojeIso()));
    setCompraValor("");
    setCompraParcelas("1");
    setModalCompra(true);
  }

  async function handleSalvarCompra() {
    const dataIso = normalizarDataIso(compraData);
    if (!dataIso) {
      avisar("Data inválida", "Use o formato DD/MM/AAAA.");
      return;
    }
    try {
      const compInicial = await registrarCompraCartao({
        cartao_sync_uuid: compraCartaoUuid,
        data_compra: dataIso,
        descricao: compraDesc,
        valor_total: parseValorBR(compraValor),
        total_parcelas: Number(compraParcelas) || 1,
      });
      setModalCompra(false);
      if (compInicial !== comp) setComp(compInicial);
      else await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível salvar a compra.");
    }
  }

  function limparFormCartao() {
    setEditCartaoUuid(undefined);
    setCardNome("");
    setCardLimite("0,00");
    setCardFech("10");
    setCardVenc("20");
    setCardAtivo(1);
    setCardContaUuid("");
  }

  function editarCartaoExistente(c: CartaoCredito) {
    setEditCartaoUuid(c.sync_uuid);
    setCardNome(c.nome);
    setCardLimite(c.limite.toFixed(2).replace(".", ","));
    setCardFech(String(c.dia_fechamento));
    setCardVenc(String(c.dia_vencimento));
    setCardAtivo(c.ativo);
    setCardContaUuid(c.conta_sync_uuid ?? "");
  }

  async function handleSalvarCartao() {
    try {
      await salvarCartao({
        sync_uuid: editCartaoUuid,
        nome: cardNome,
        limite: parseValorBR(cardLimite),
        dia_fechamento: Number(cardFech) || 10,
        dia_vencimento: Number(cardVenc) || 20,
        ativo: cardAtivo,
        conta_sync_uuid: cardContaUuid || null,
      });
      limparFormCartao();
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível salvar o cartão.");
    }
  }

  async function handleConciliar(parcelaUuid: string) {
    if (fechado) return;
    await alternarConciliacaoParcela(parcelaUuid);
    await carregar();
  }

  function handleEstornar(p: ParcelaDetalhada) {
    confirmar(
      "Estornar compra",
      `Estornar "${p.descricao}" (parcela atual e futuras a partir de ${tituloCompetencia(comp)})?`,
      async () => {
        await estornarCompraCartao(p.compra_sync_uuid, comp);
        await carregar();
      },
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.navBar}>
        <Pressable
          style={styles.navBtn}
          onPress={() => setComp(deslocarCompetencia(comp, -1))}
        >
          <Text style={styles.navBtnText}>«</Text>
        </Pressable>
        <Text style={styles.navTitle}>{tituloCompetencia(comp)}</Text>
        <Pressable
          style={styles.navBtn}
          onPress={() => setComp(deslocarCompetencia(comp, 1))}
        >
          <Text style={styles.navBtnText}>»</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.topActions}>
          {!fechado ? (
            <Pressable style={styles.btnVerde} onPress={abrirNovaCompra}>
              <Text style={styles.btnVerdeText}>+ Nova Compra</Text>
            </Pressable>
          ) : null}
          <Pressable
            style={styles.btnOutline}
            onPress={() => {
              limparFormCartao();
              setModalGerenciar(true);
            }}
          >
            <Text style={styles.btnOutlineText}>Gerenciar Cartões</Text>
          </Pressable>
        </View>

        {cartoesAtivos.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.emptyText}>
              Nenhum cartão cadastrado. Toque em "Gerenciar Cartões" para
              começar.
            </Text>
          </View>
        ) : (
          cartoesAtivos.map((card) => {
            const itens = parcelas.filter(
              (p) => p.cartao_sync_uuid === card.sync_uuid,
            );
            const totalCard = itens.reduce(
              (acc, p) => acc + p.valor_parcela,
              0,
            );
            let secaoAtual: string | null = null;

            return (
              <View key={card.sync_uuid} style={styles.card}>
                <View style={styles.cardHeaderDark}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.cardTitleWhite}>{card.nome}</Text>
                    <Text style={styles.cardSubWhite}>
                      Fech. dia {card.dia_fechamento} • Venc. dia{" "}
                      {card.dia_vencimento} • Banco:{" "}
                      {nomeBancoPorUuid(card.conta_sync_uuid)}
                    </Text>
                  </View>
                  <View style={styles.totalBadge}>
                    <Text style={styles.totalBadgeText}>{brl(totalCard)}</Text>
                  </View>
                </View>

                {itens.length === 0 ? (
                  <Text style={styles.emptyText}>Sem gastos nesta fatura.</Text>
                ) : (
                  itens.map((p) => {
                    const ehParcelado = p.total_parcelas > 1;
                    const tipoSecao = ehParcelado ? "PARC" : "AVISTA";
                    const mostrarCabecalho = secaoAtual !== tipoSecao;
                    secaoAtual = tipoSecao;
                    const negativo = p.valor_parcela < 0;

                    return (
                      <View key={p.sync_uuid}>
                        {mostrarCabecalho ? (
                          <View style={styles.secaoBar}>
                            <Text style={styles.secaoText}>
                              {ehParcelado
                                ? "Lançamentos Parcelados"
                                : "Lançamentos Aleatórios / À Vista"}
                            </Text>
                          </View>
                        ) : null}

                        <View
                          style={[
                            styles.itemRow,
                            negativo && styles.rowEstorno,
                          ]}
                        >
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text
                              style={[
                                styles.itemDesc,
                                negativo && styles.textoEstorno,
                              ]}
                            >
                              {p.descricao}
                              {ehParcelado
                                ? ` (${p.numero_parcela}/${p.total_parcelas})`
                                : ""}
                            </Text>
                            <Text style={styles.itemMeta}>
                              {isoParaBr(p.data_compra)}
                            </Text>
                          </View>

                          <View style={styles.rightCol}>
                            <Text
                              style={[
                                styles.itemValor,
                                negativo && styles.textoEstorno,
                              ]}
                            >
                              {brl(p.valor_parcela)}
                            </Text>
                            <View style={styles.badgeActions}>
                              <Pressable
                                style={[
                                  styles.badgeL,
                                  p.conciliado
                                    ? styles.badgeVerde
                                    : styles.badgeAmarelo,
                                ]}
                                onPress={() => handleConciliar(p.sync_uuid)}
                              >
                                <Text
                                  style={[
                                    styles.badgeLText,
                                    {
                                      color: p.conciliado ? "#fff" : "#111827",
                                    },
                                  ]}
                                >
                                  {p.conciliado ? "L" : "NL"}
                                </Text>
                              </Pressable>

                              {!fechado && p.valor_parcela > 0 ? (
                                <Pressable
                                  style={styles.btnEstorno}
                                  onPress={() => handleEstornar(p)}
                                >
                                  <Text style={styles.btnEstornoText}>↩</Text>
                                </Pressable>
                              ) : null}
                            </View>
                          </View>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Modal: Nova Compra no Cartão */}
      <Modal visible={modalCompra} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView>
              <Text style={styles.modalTitle}>Nova Compra no Cartão</Text>

              <Text style={styles.label}>Cartão</Text>
              <View style={styles.chipRow}>
                {cartoesAtivos.map((c) => (
                  <Pressable
                    key={c.sync_uuid}
                    style={[
                      styles.chip,
                      compraCartaoUuid === c.sync_uuid && styles.chipAtivo,
                    ]}
                    onPress={() => setCompraCartaoUuid(c.sync_uuid)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        compraCartaoUuid === c.sync_uuid &&
                          styles.chipTextAtivo,
                      ]}
                    >
                      {c.nome} ({nomeBancoPorUuid(c.conta_sync_uuid)})
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Descrição</Text>
              <TextInput
                style={styles.input}
                value={compraDesc}
                onChangeText={setCompraDesc}
                placeholder="Ex: Mercado Livre, Farmácia..."
              />

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Data Compra</Text>
                  <TextInput
                    style={styles.input}
                    value={compraData}
                    onChangeText={setCompraData}
                    placeholder="DD/MM/AAAA"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Valor Total (R$)</Text>
                  <TextInput
                    style={styles.input}
                    value={compraValor}
                    onChangeText={setCompraValor}
                    keyboardType="decimal-pad"
                    placeholder="Ex: 300,00"
                  />
                </View>
              </View>

              <Text style={styles.label}>Parcelas (1 a 48)</Text>
              <TextInput
                style={styles.input}
                value={compraParcelas}
                onChangeText={setCompraParcelas}
                keyboardType="number-pad"
              />

              <Text style={styles.hint}>
                O mês da 1.ª fatura é calculado pelo dia de fechamento e o total
                é lançado automaticamente no banco vinculado ao cartão.
              </Text>

              <View style={styles.modalActions}>
                <Pressable
                  style={styles.btnSec}
                  onPress={() => setModalCompra(false)}
                >
                  <Text style={styles.btnSecText}>Cancelar</Text>
                </Pressable>
                <Pressable style={styles.btnPrim} onPress={handleSalvarCompra}>
                  <Text style={styles.btnPrimText}>Salvar Compra</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal: Gerenciar Cartões */}
      <Modal visible={modalGerenciar} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView>
              <Text style={styles.modalTitle}>
                {editCartaoUuid ? "Editar Cartão" : "Gerenciar Cartões"}
              </Text>

              <Text style={styles.label}>Nome do Cartão</Text>
              <TextInput
                style={styles.input}
                value={cardNome}
                onChangeText={setCardNome}
                placeholder="Ex: Banco do Brasil, XP..."
              />

              <Text style={styles.label}>Banco da Fatura</Text>
              <View style={styles.chipRow}>
                <Pressable
                  style={[
                    styles.chip,
                    cardContaUuid === "" && styles.chipAtivo,
                  ]}
                  onPress={() => setCardContaUuid("")}
                >
                  <Text
                    style={[
                      styles.chipText,
                      cardContaUuid === "" && styles.chipTextAtivo,
                    ]}
                  >
                    Padrão
                  </Text>
                </Pressable>
                {contas.map((ct) => (
                  <Pressable
                    key={ct.sync_uuid}
                    style={[
                      styles.chip,
                      cardContaUuid === ct.sync_uuid && styles.chipAtivo,
                    ]}
                    onPress={() => setCardContaUuid(ct.sync_uuid)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        cardContaUuid === ct.sync_uuid && styles.chipTextAtivo,
                      ]}
                    >
                      {ct.nome}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.row3}>
                <View style={{ flex: 1.4 }}>
                  <Text style={styles.label}>Limite (R$)</Text>
                  <TextInput
                    style={styles.input}
                    value={cardLimite}
                    onChangeText={setCardLimite}
                    keyboardType="decimal-pad"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Fech.</Text>
                  <TextInput
                    style={styles.input}
                    value={cardFech}
                    onChangeText={setCardFech}
                    keyboardType="number-pad"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Venc.</Text>
                  <TextInput
                    style={styles.input}
                    value={cardVenc}
                    onChangeText={setCardVenc}
                    keyboardType="number-pad"
                  />
                </View>
              </View>

              {editCartaoUuid ? (
                <View style={[styles.chipRow, { marginTop: 8 }]}>
                  <Pressable
                    style={[styles.chip, cardAtivo === 1 && styles.chipAtivo]}
                    onPress={() => setCardAtivo(1)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        cardAtivo === 1 && styles.chipTextAtivo,
                      ]}
                    >
                      Ativo
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.chip, cardAtivo === 0 && styles.chipAtivo]}
                    onPress={() => setCardAtivo(0)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        cardAtivo === 0 && styles.chipTextAtivo,
                      ]}
                    >
                      Inativo
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              <View style={[styles.modalActions, { marginBottom: 12 }]}>
                {editCartaoUuid ? (
                  <Pressable style={styles.btnSec} onPress={limparFormCartao}>
                    <Text style={styles.btnSecText}>Limpar</Text>
                  </Pressable>
                ) : null}
                <Pressable style={styles.btnPrim} onPress={handleSalvarCartao}>
                  <Text style={styles.btnPrimText}>
                    {editCartaoUuid ? "Atualizar Cartão" : "+ Cadastrar Cartão"}
                  </Text>
                </Pressable>
              </View>

              <Text style={styles.label}>
                Cartões Cadastrados ({todosCartoes.length})
              </Text>
              {todosCartoes.map((c) => (
                <View key={c.sync_uuid} style={styles.cardListItem}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemDesc}>
                      {c.nome} {!c.ativo ? "(Inativo)" : ""}
                    </Text>
                    <Text style={styles.itemMeta}>
                      Banco: {nomeBancoPorUuid(c.conta_sync_uuid)} • Limite{" "}
                      {brl(c.limite)} • Fech. {c.dia_fechamento} • Venc.{" "}
                      {c.dia_vencimento}
                    </Text>
                  </View>
                  <Pressable onPress={() => editarCartaoExistente(c)}>
                    <Text style={styles.linkEdit}>Editar</Text>
                  </Pressable>
                </View>
              ))}

              <View style={styles.modalActions}>
                <Pressable
                  style={styles.btnSec}
                  onPress={() => setModalGerenciar(false)}
                >
                  <Text style={styles.btnSecText}>Fechar</Text>
                </Pressable>
              </View>
            </ScrollView>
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
  navTitle: { fontSize: 16, fontWeight: "700", color: "#111827" },
  scrollContent: { padding: 12, paddingBottom: 28 },
  topActions: { flexDirection: "row", gap: 8, marginBottom: 12 },
  btnVerde: {
    flex: 1,
    backgroundColor: "#198754",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  btnVerdeText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  btnOutline: {
    flex: 1,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#6c757d",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  btnOutlineText: { color: "#374151", fontWeight: "600", fontSize: 13 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 12,
    overflow: "hidden",
  },
  cardHeaderDark: {
    backgroundColor: "#1f2937",
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  cardTitleWhite: { color: "#fff", fontWeight: "700", fontSize: 14 },
  cardSubWhite: { color: "#9ca3af", fontSize: 11, marginTop: 2 },
  totalBadge: {
    backgroundColor: "#fff",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  totalBadgeText: { fontWeight: "700", fontSize: 14, color: "#111827" },
  secaoBar: {
    backgroundColor: "#f3f4f6",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderColor: "#e5e7eb",
  },
  secaoText: { fontSize: 11, fontWeight: "700", color: "#4b5563" },
  itemRow: {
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
  itemMeta: { fontSize: 11, color: "#6b7280", marginTop: 2 },
  rightCol: { alignItems: "flex-end" },
  itemValor: {
    fontSize: 13,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 4,
  },
  badgeActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  badgeL: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  badgeVerde: { backgroundColor: "#198754" },
  badgeAmarelo: { backgroundColor: "#ffc107" },
  badgeLText: { fontSize: 11, fontWeight: "700" },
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
    padding: 14,
  },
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
    marginBottom: 8,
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
  row2: { flexDirection: "row", gap: 8 },
  row3: { flexDirection: "row", gap: 6 },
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
  hint: { fontSize: 11, color: "#6b7280", marginTop: 8 },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 14,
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
  cardListItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: "#f3f4f6",
  },
  linkEdit: { fontSize: 12, color: "#0d6efd", fontWeight: "700" },
});
