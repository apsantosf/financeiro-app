// src/app/(tabs)/cartoes.tsx

import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { CampoDataBr } from "../../components/CampoDataBr";
import {
  CartaoCredito,
  ContaBancaria,
  getConfig,
  getUsuarioSyncId,
  getUsuarioSyncPerfil,
  usuarioPodeOperar,
} from "../../database/db";
import {
  competenciaHoje,
  dataLimiteFechamentoBr,
  deslocarCompetencia,
  hojeIso,
  mesEstaFechado,
  tituloCompetencia,
} from "../../services/calendarioHelper";
import {
  alternarConciliacaoParcela,
  descreverVinculosCartao,
  estornarCompraCartao,
  excluirCartao,
  listarCartoes,
  obterVinculosCartao,
  registrarCompraCartao,
  salvarCartao,
  TipoValorParcelado,
  UsoLimiteCartao,
} from "../../services/cartaoService";
import {
  CartaoAtivoDetalhado,
  getDadosMes,
  getOcultarEstornados,
  identificarParcelasEstornadas,
  listarContasBancarias,
  ParcelaDetalhada,
  setOcultarEstornados,
} from "../../services/financeiroService";
import {
  brParaIso,
  formatarMoedaEntrada,
  gerarPreviaParcelas,
  isoParaBr,
  numeroParaMoedaInput,
  parseMoedaInput,
} from "../../utils/mascaras";
import { webTooltip } from "../../utils/tooltip";
import { avisar, brl, confirmar } from "../../utils/ui";
import { formatarValidadeCartao } from "../../utils/validacaoCadastro";

export default function TelaCartoes() {
  const [comp, setComp] = useState(competenciaHoje());
  const [cartoesAtivos, setCartoesAtivos] = useState<CartaoAtivoDetalhado[]>(
    [],
  );
  const [cartaoPadrao, setCartaoPadrao] = useState<CartaoAtivoDetalhado | null>(
    null,
  );
  const [usoLimites, setUsoLimites] = useState<Record<string, UsoLimiteCartao>>(
    {},
  );
  const [todosCartoes, setTodosCartoes] = useState<CartaoCredito[]>([]);
  const [contas, setContas] = useState<ContaBancaria[]>([]);
  const [parcelas, setParcelas] = useState<ParcelaDetalhada[]>([]);
  const [usuarioSyncId, setUsuarioSyncId] = useState(0);
  const [usuarioSyncNome, setUsuarioSyncNome] = useState("");
  const [perfilSync, setPerfilSync] = useState("");
  const [ocultarEstornados, setOcultarEstornadosState] = useState(false);

  // Modal Nova Compra
  const [modalCompra, setModalCompra] = useState(false);
  const [compraCartaoUuid, setCompraCartaoUuid] = useState("");
  const [compraDesc, setCompraDesc] = useState("");
  const [compraData, setCompraData] = useState(isoParaBr(hojeIso()));
  const [compraValor, setCompraValor] = useState("");
  const [compraParcelas, setCompraParcelas] = useState("1");
  const [compraTipoValor, setCompraTipoValor] =
    useState<TipoValorParcelado>("VALOR_TOTAL");

  // Modal Gerenciar Cartões
  const [modalGerenciar, setModalGerenciar] = useState(false);
  const [editCartaoUuid, setEditCartaoUuid] = useState<string | undefined>(
    undefined,
  );
  const [cardNome, setCardNome] = useState("");
  const [cardUlt4, setCardUlt4] = useState("");
  const [cardMesVal, setCardMesVal] = useState("");
  const [cardAnoVal, setCardAnoVal] = useState("");
  const [cardLimite, setCardLimite] = useState("R$ 0,00");
  const [cardFech, setCardFech] = useState("10");
  const [cardVenc, setCardVenc] = useState("20");
  const [cardAtivo, setCardAtivo] = useState(1);
  const [cardContaUuid, setCardContaUuid] = useState("");
  const [cardUsuarioId, setCardUsuarioId] = useState<number | null>(null);
  const [cardTitularNome, setCardTitularNome] = useState<string | null>(null);

  const fechado = mesEstaFechado(comp);
  const podeEscrever = perfilSync !== "VISUALIZADOR";
  const ehAdmin = perfilSync === "ADMIN";
  const podeEditar = !fechado && podeEscrever;

  const carregar = useCallback(async () => {
    const [
      dadosMes,
      listaCompleta,
      listaContas,
      prefOcultar,
      uid,
      uNome,
      perfil,
    ] = await Promise.all([
      getDadosMes(comp),
      listarCartoes(),
      listarContasBancarias(),
      getOcultarEstornados(),
      getUsuarioSyncId(),
      getConfig("sync_usuario_nome", ""),
      getUsuarioSyncPerfil(),
    ]);
    setCartoesAtivos(dadosMes.cartoesAtivos);
    setCartaoPadrao(dadosMes.cartaoPadrao);
    setUsoLimites(dadosMes.usoLimiteCartoes);
    setParcelas(dadosMes.parcelasCartao);
    setTodosCartoes(listaCompleta);
    setContas(listaContas);
    setOcultarEstornadosState(prefOcultar);
    setUsuarioSyncId(uid);
    setUsuarioSyncNome(uNome);
    setPerfilSync(perfil);
  }, [comp]);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  const cartoesOperaveis = useMemo(
    () => cartoesAtivos.filter((c) => c.pode_operar),
    [cartoesAtivos],
  );

  async function handleAlternarOcultarEstornados(valor: boolean) {
    setOcultarEstornadosState(valor);
    await setOcultarEstornados(valor);
  }

  const nomeBancoPorUuid = (uuid: string | null | undefined): string => {
    if (!uuid) return "Padrão";
    return contas.find((c) => c.sync_uuid === uuid)?.nome ?? "Padrão";
  };

  function abrirNovaCompra() {
    if (!podeEditar) return;
    if (cartoesOperaveis.length === 0) {
      avisar(
        "Sem cartões liberados",
        cartoesAtivos.length === 0
          ? 'Cadastre um cartão em "Gerenciar Cartões" primeiro.'
          : "Nenhum cartão disponível para lançamento com o seu usuário.",
      );
      return;
    }
    const cartaoInicial = cartaoPadrao?.pode_operar
      ? cartaoPadrao.sync_uuid
      : cartoesOperaveis[0].sync_uuid;
    setCompraCartaoUuid(cartaoInicial);
    setCompraDesc("");
    setCompraData(isoParaBr(hojeIso()));
    setCompraValor("");
    setCompraParcelas("1");
    setCompraTipoValor("VALOR_TOTAL");
    setModalCompra(true);
  }

  const qtdParcelasCompra = Math.max(
    1,
    parseInt(compraParcelas || "1", 10) || 1,
  );

  const previaCompra = useMemo(() => {
    if (qtdParcelasCompra <= 1) return "";
    const val = parseMoedaInput(compraValor);
    return gerarPreviaParcelas(val, qtdParcelasCompra, compraTipoValor);
  }, [compraValor, qtdParcelasCompra, compraTipoValor]);

  async function handleSalvarCompra() {
    const dataIso = brParaIso(compraData);
    if (!dataIso) {
      avisar("Data inválida", "Informe uma data válida no formato dd/mm/aaaa.");
      return;
    }
    try {
      const compInicial = await registrarCompraCartao({
        cartao_sync_uuid: compraCartaoUuid,
        data_compra: dataIso,
        descricao: compraDesc,
        valor_total: parseMoedaInput(compraValor),
        total_parcelas: qtdParcelasCompra,
        tipo_valor: compraTipoValor,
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
    setCardUlt4("");
    setCardMesVal("");
    setCardAnoVal("");
    setCardLimite("R$ 0,00");
    setCardFech("10");
    setCardVenc("20");
    setCardAtivo(1);
    setCardContaUuid("");
    setCardUsuarioId(null);
    setCardTitularNome(null);
  }

  function editarCartaoExistente(c: CartaoCredito) {
    const podeEditarCard =
      ehAdmin || usuarioPodeOperar(c.usuario_id, usuarioSyncId);
    if (!podeEscrever || !podeEditarCard) return;

    setEditCartaoUuid(c.sync_uuid);
    setCardNome(c.nome);
    setCardUlt4(c.ultimos_4_digitos ?? "");
    setCardMesVal(
      c.mes_validade ? String(c.mes_validade).padStart(2, "0") : "",
    );
    setCardAnoVal(c.ano_validade ? String(c.ano_validade) : "");
    setCardLimite(numeroParaMoedaInput(c.limite));
    setCardFech(String(c.dia_fechamento));
    setCardVenc(String(c.dia_vencimento));
    setCardAtivo(c.ativo);
    setCardContaUuid(c.conta_sync_uuid ?? "");
    setCardUsuarioId(c.usuario_id ?? null);
    setCardTitularNome(c.titular_nome ?? null);
  }

  async function executarSalvarCartao(permitirValidadeDiferente: boolean) {
    const mesNum = cardMesVal.trim() ? Number(cardMesVal.trim()) : null;
    const anoNum = cardAnoVal.trim() ? Number(cardAnoVal.trim()) : null;

    const res = await salvarCartao({
      sync_uuid: editCartaoUuid,
      nome: cardNome,
      ultimos_4_digitos: cardUlt4.trim() || null,
      mes_validade: mesNum,
      ano_validade: anoNum,
      limite: parseMoedaInput(cardLimite),
      dia_fechamento: Number(cardFech) || 10,
      dia_vencimento: Number(cardVenc) || 20,
      ativo: cardAtivo,
      conta_sync_uuid: cardContaUuid || null,
      usuario_id: cardUsuarioId,
      titular_nome: cardTitularNome,
      permitirValidadeDiferente,
    });

    if (res.status === "AVISO_VALIDADE_DIFERENTE") {
      confirmar("Cartão com mesmo final", res.mensagem, async () => {
        try {
          await executarSalvarCartao(true);
        } catch (e: any) {
          avisar("Erro", e?.message || "Não foi possível salvar o cartão.");
        }
      });
      return;
    }

    limparFormCartao();
    await carregar();
  }

  async function handleSalvarCartao() {
    try {
      await executarSalvarCartao(false);
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível salvar o cartão.");
    }
  }

  async function handleExcluirCartao(c: CartaoCredito) {
    const podeEditarCard =
      ehAdmin || usuarioPodeOperar(c.usuario_id, usuarioSyncId);
    if (!podeEscrever || !podeEditarCard) return;

    const vinculos = await obterVinculosCartao(c.sync_uuid);
    if (vinculos.total > 0) {
      avisar(
        "Exclusão não permitida",
        `Não é possível excluir o cartão "${c.nome}" porque há lançamentos vinculados (${descreverVinculosCartao(vinculos)}). Se não usa mais este cartão, edite-o e marque como Inativo.`,
      );
      return;
    }

    const validade = formatarValidadeCartao(c.mes_validade, c.ano_validade);
    const detalhe = [
      c.ultimos_4_digitos ? `final ${c.ultimos_4_digitos}` : "",
      validade ? `val. ${validade}` : "",
    ]
      .filter(Boolean)
      .join(" • ");
    const rotulo = detalhe ? `${c.nome} (${detalhe})` : c.nome;

    confirmar(
      "Excluir cartão",
      `Tem certeza que deseja excluir "${rotulo}"?`,
      async () => {
        try {
          await excluirCartao(c.sync_uuid);
          if (editCartaoUuid === c.sync_uuid) limparFormCartao();
          await carregar();
        } catch (e: any) {
          avisar("Atenção", e?.message || "Não foi possível excluir o cartão.");
        }
      },
    );
  }

  async function handleConciliar(parcela: ParcelaDetalhada) {
    if (!podeEditar || !parcela.pode_operar) return;
    try {
      await alternarConciliacaoParcela(parcela.sync_uuid);
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível conciliar a parcela.");
    }
  }

  function handleEstornar(p: ParcelaDetalhada) {
    if (!podeEditar || !p.pode_operar) return;
    confirmar(
      "Estornar compra",
      `Estornar "${p.descricao}" (parcela atual e futuras a partir de ${tituloCompetencia(comp)})?`,
      async () => {
        try {
          await estornarCompraCartao(p.compra_sync_uuid, comp);
          await carregar();
        } catch (e: any) {
          avisar("Erro", e?.message || "Não foi possível estornar a compra.");
        }
      },
    );
  }

  return (
    <View style={styles.screen}>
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
            {cartaoPadrao ? (
              <View style={styles.badgePadraoTopo}>
                <Text style={styles.badgePadraoTopoText}>
                  💳 Seu padrão: {cartaoPadrao.nome}
                  {cartaoPadrao.ultimos_4_digitos
                    ? ` (${cartaoPadrao.ultimos_4_digitos})`
                    : ""}
                </Text>
              </View>
            ) : null}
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
        {fechado ? (
          <View style={styles.badgeFechado}>
            <Text style={styles.badgeFechadoText}>
              Mês Fechado (após {dataLimiteFechamentoBr(comp)})
            </Text>
          </View>
        ) : !podeEscrever ? (
          <View style={styles.badgeSomenteLeitura}>
            <Text style={styles.badgeSomenteLeituraText}>
              Somente Leitura (Visualizador)
            </Text>
          </View>
        ) : null}

        {podeEscrever ? (
          <View style={styles.topActions}>
            {podeEditar && cartoesOperaveis.length > 0 ? (
              <Pressable
                style={styles.btnVerde}
                onPress={abrirNovaCompra}
                {...webTooltip(
                  "Lançar nova compra à vista ou parcelada no cartão",
                )}
              >
                <Text style={styles.btnVerdeText}>+ Nova Compra</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={styles.btnOutline}
              onPress={() => {
                limparFormCartao();
                setModalGerenciar(true);
              }}
              {...webTooltip("Cadastrar ou editar cartões, limites e bancos")}
            >
              <Text style={styles.btnOutlineText}>Gerenciar Cartões</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Legenda compacta + Switch Ocultar Estornados */}
        <View style={styles.barraLegenda}>
          <Text style={styles.legendaTxt}>
            L = Lançado • NL = Não Lançado • ↩ = Estornar
          </Text>
          <View
            style={styles.filtroEstornoRow}
            {...webTooltip(
              "Esconde visualmente as compras estornadas e seus estornos negativos sem alterar os totais",
            )}
          >
            <Text style={styles.filtroEstornoLabel}>Ocultar estornados</Text>
            <Switch
              value={ocultarEstornados}
              onValueChange={handleAlternarOcultarEstornados}
              trackColor={{ false: "#cbd5e1", true: "#86efac" }}
              thumbColor={ocultarEstornados ? "#198754" : "#f8fafc"}
            />
          </View>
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
            const estornadasSet = identificarParcelasEstornadas(itens);
            const totalCard = itens.reduce(
              (acc, p) => acc + p.valor_parcela,
              0,
            );
            const cardPodeOperar = podeEditar && card.pode_operar;

            const itensVisiveis = ocultarEstornados
              ? itens.filter(
                  (p) =>
                    p.valor_parcela >= 0 && !estornadasSet.has(p.sync_uuid),
                )
              : itens;

            const uso = usoLimites[card.sync_uuid];
            const limTotal = uso ? uso.limite : Number(card.limite || 0);
            const limUsado = uso ? uso.usado : 0;
            const limDisp = uso ? uso.disponivel : limTotal;
            const limPerc = uso ? uso.percentual : 0;
            const barWidth = Math.min(100, Math.max(0, limPerc));
            const barCor =
              limPerc >= 90 ? "#dc3545" : limPerc >= 70 ? "#ffc107" : "#198754";

            const valStr = formatarValidadeCartao(
              card.mes_validade,
              card.ano_validade,
            );
            const idCardPartes = [
              card.ultimos_4_digitos ? `Final ${card.ultimos_4_digitos}` : "",
              valStr ? `Val. ${valStr}` : "",
            ].filter(Boolean);

            let secaoAtual: string | null = null;

            return (
              <View key={card.sync_uuid} style={styles.card}>
                <View style={styles.cardHeaderDark}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <View style={styles.cardTitleRow}>
                      <Text style={styles.cardTitleWhite}>{card.nome}</Text>
                      {card.eh_padrao_usuario ? (
                        <View style={styles.badgePadraoCard}>
                          <Text style={styles.badgePadraoCardText}>
                            Seu padrão
                          </Text>
                        </View>
                      ) : null}
                      {!card.pode_operar ? (
                        <View
                          style={styles.badgeBloqDark}
                          {...webTooltip(
                            `Cartão particular de ${card.titular_nome || "outro usuário"} — somente visualização`,
                          )}
                        >
                          <Text style={styles.badgeBloqDarkText}>
                            🔒 {card.titular_nome || "Particular"}
                          </Text>
                        </View>
                      ) : card.titular_nome ? (
                        <View style={styles.badgeTitularDark}>
                          <Text style={styles.badgeTitularDarkText}>
                            {card.titular_nome}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.cardSubWhite}>
                      {idCardPartes.length > 0
                        ? `${idCardPartes.join(" • ")} • `
                        : ""}
                      Fech. dia {card.dia_fechamento} • Venc. dia{" "}
                      {card.dia_vencimento} • Banco:{" "}
                      {card.conta_nome ||
                        nomeBancoPorUuid(card.conta_sync_uuid)}
                    </Text>
                  </View>
                  <View
                    style={styles.totalBadge}
                    {...webTooltip(
                      `Total desta fatura em ${tituloCompetencia(comp)}`,
                    )}
                  >
                    <Text style={styles.totalBadgeText}>{brl(totalCard)}</Text>
                  </View>
                </View>

                {limTotal > 0 ? (
                  <View
                    style={styles.limiteBarBox}
                    {...webTooltip(
                      `Limite total: ${brl(limTotal)} | Comprometido (faturas abertas): ${brl(limUsado)} | Disponível: ${brl(limDisp)}`,
                    )}
                  >
                    <View style={styles.limiteInfoRow}>
                      <Text style={styles.limiteTxt}>
                        Em uso:{" "}
                        <Text style={styles.limiteBold}>{brl(limUsado)}</Text> (
                        {Math.round(limPerc)}%)
                      </Text>
                      <Text
                        style={[
                          styles.limiteTxt,
                          limDisp <= 0 ? styles.negBold : styles.posBold,
                        ]}
                      >
                        Disp.: {brl(limDisp)}
                      </Text>
                    </View>
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${barWidth}%` as any,
                            backgroundColor: barCor,
                          },
                        ]}
                      />
                    </View>
                  </View>
                ) : null}

                {itensVisiveis.length === 0 ? (
                  <Text style={styles.emptyText}>Sem gastos nesta fatura.</Text>
                ) : (
                  itensVisiveis.map((p) => {
                    const ehParcelado = p.total_parcelas > 1;
                    const tipoSecao = ehParcelado ? "PARC" : "AVISTA";
                    const mostrarCabecalho = secaoAtual !== tipoSecao;
                    secaoAtual = tipoSecao;

                    const ehEstorno = p.valor_parcela < 0;
                    const jaEstornada =
                      !ehEstorno && estornadasSet.has(p.sync_uuid);
                    const envolvidoEstorno = ehEstorno || jaEstornada;

                    const tipConc = cardPodeOperar
                      ? p.conciliado
                        ? "Lançado na fatura — clique para marcar como Não Lançado (NL)"
                        : "Não Lançado na fatura — clique para marcar como Lançado (L)"
                      : p.conciliado
                        ? "Lançado na fatura"
                        : "Não Lançado na fatura";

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
                            envolvidoEstorno && styles.rowEstorno,
                          ]}
                        >
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <View style={styles.descLinha}>
                              <Text
                                style={[
                                  styles.itemDesc,
                                  envolvidoEstorno && styles.textoEstorno,
                                ]}
                              >
                                {p.descricao}
                                {ehParcelado
                                  ? ` (${p.numero_parcela}/${p.total_parcelas})`
                                  : ""}
                              </Text>
                              {jaEstornada ? (
                                <View
                                  style={styles.badgeEstornada}
                                  {...webTooltip(
                                    "Parcela já estornada nesta fatura",
                                  )}
                                >
                                  <Text style={styles.badgeEstornadaText}>
                                    Estornada
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                            <Text
                              style={[
                                styles.itemMeta,
                                envolvidoEstorno && styles.metaEstorno,
                              ]}
                            >
                              {isoParaBr(p.data_compra)}
                            </Text>
                          </View>

                          <View style={styles.rightCol}>
                            <Text
                              style={[
                                styles.itemValor,
                                envolvidoEstorno && styles.textoEstorno,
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
                                disabled={!cardPodeOperar}
                                onPress={() => handleConciliar(p)}
                                accessibilityLabel={tipConc}
                                {...webTooltip(tipConc)}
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

                              {cardPodeOperar && !envolvidoEstorno ? (
                                <Pressable
                                  style={styles.btnEstorno}
                                  onPress={() => handleEstornar(p)}
                                  accessibilityLabel="Estornar compra"
                                  {...webTooltip(
                                    "Estornar compra (parcela atual e futuras)",
                                  )}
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
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>Nova Compra no Cartão</Text>

              <Text style={styles.label}>Cartão</Text>
              <View style={styles.chipRow}>
                {cartoesAtivos.map((c) => {
                  const ativo = compraCartaoUuid === c.sync_uuid;
                  const bloqueado = !c.pode_operar;
                  const sufixoFinal = c.ultimos_4_digitos
                    ? ` ••${c.ultimos_4_digitos}`
                    : "";
                  return (
                    <Pressable
                      key={c.sync_uuid}
                      disabled={bloqueado}
                      style={[
                        styles.chip,
                        ativo && styles.chipAtivo,
                        bloqueado && styles.chipDesabilitado,
                      ]}
                      onPress={() => setCompraCartaoUuid(c.sync_uuid)}
                      {...webTooltip(
                        bloqueado
                          ? `Particular de ${c.titular_nome || "outro usuário"} — bloqueado para lançamento`
                          : undefined,
                      )}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          ativo && styles.chipTextAtivo,
                          bloqueado && styles.chipTextDesabilitado,
                        ]}
                      >
                        {bloqueado ? "🔒 " : ""}
                        {c.nome}
                        {sufixoFinal} (
                        {c.conta_nome || nomeBancoPorUuid(c.conta_sync_uuid)})
                        {!bloqueado && c.eh_padrao_usuario
                          ? " [Seu padrão]"
                          : ""}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>Descrição</Text>
              <TextInput
                style={styles.input}
                value={compraDesc}
                onChangeText={setCompraDesc}
                placeholder="Ex: Mercado Livre, Farmácia..."
                placeholderTextColor="#9ca3af"
              />

              <Text style={styles.label}>Data Compra</Text>
              <CampoDataBr value={compraData} onChangeText={setCompraData} />

              <View style={styles.row2}>
                <View style={{ flex: 1.5 }}>
                  <Text style={styles.label}>
                    {qtdParcelasCompra > 1 &&
                    compraTipoValor === "VALOR_PARCELA"
                      ? "Valor da Parcela"
                      : "Valor Total"}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={compraValor}
                    onChangeText={(txt) =>
                      setCompraValor(formatarMoedaEntrada(txt, false))
                    }
                    keyboardType="number-pad"
                    placeholder="R$ 0,00"
                    placeholderTextColor="#9ca3af"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Parcelas (1-48)</Text>
                  <TextInput
                    style={styles.input}
                    value={compraParcelas}
                    onChangeText={(t) =>
                      setCompraParcelas(t.replace(/\D/g, ""))
                    }
                    keyboardType="number-pad"
                  />
                </View>
              </View>

              {qtdParcelasCompra > 1 ? (
                <>
                  <Text style={styles.label}>O valor informado acima é:</Text>
                  <View style={styles.chipRow}>
                    <Pressable
                      style={[
                        styles.chip,
                        { flex: 1, alignItems: "center" },
                        compraTipoValor === "VALOR_TOTAL" &&
                          styles.chipAzulAtivo,
                      ]}
                      onPress={() => setCompraTipoValor("VALOR_TOTAL")}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          compraTipoValor === "VALOR_TOTAL" &&
                            styles.chipTextAtivo,
                        ]}
                      >
                        Valor Total (dividir)
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[
                        styles.chip,
                        { flex: 1, alignItems: "center" },
                        compraTipoValor === "VALOR_PARCELA" &&
                          styles.chipAzulAtivo,
                      ]}
                      onPress={() => setCompraTipoValor("VALOR_PARCELA")}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          compraTipoValor === "VALOR_PARCELA" &&
                            styles.chipTextAtivo,
                        ]}
                      >
                        Valor da Parcela (repetir)
                      </Text>
                    </Pressable>
                  </View>

                  {previaCompra ? (
                    <View style={styles.previaBox}>
                      <Text style={styles.previaText}>{previaCompra}</Text>
                    </View>
                  ) : null}
                </>
              ) : null}

              <Text style={styles.hint}>
                O mês da 1ª fatura é calculado pelo dia de fechamento e o total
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
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>
                {editCartaoUuid ? "Editar Cartão" : "Gerenciar Cartões"}
              </Text>

              <Text style={styles.label}>Nome do Cartão</Text>
              <TextInput
                style={styles.input}
                value={cardNome}
                onChangeText={setCardNome}
                placeholder="Ex: Banco do Brasil, XP..."
                placeholderTextColor="#9ca3af"
              />

              <View style={styles.row3}>
                <View style={{ flex: 1.2 }}>
                  <Text style={styles.label}>4 Últ. Dígitos</Text>
                  <TextInput
                    style={styles.input}
                    value={cardUlt4}
                    onChangeText={(t) =>
                      setCardUlt4(t.replace(/\D/g, "").slice(0, 4))
                    }
                    keyboardType="number-pad"
                    maxLength={4}
                    placeholder="Ex: 1234"
                    placeholderTextColor="#9ca3af"
                  />
                </View>
                <View style={{ flex: 0.9 }}>
                  <Text style={styles.label}>Mês Val.</Text>
                  <TextInput
                    style={styles.input}
                    value={cardMesVal}
                    onChangeText={(t) =>
                      setCardMesVal(t.replace(/\D/g, "").slice(0, 2))
                    }
                    keyboardType="number-pad"
                    maxLength={2}
                    placeholder="MM"
                    placeholderTextColor="#9ca3af"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Ano Val.</Text>
                  <TextInput
                    style={styles.input}
                    value={cardAnoVal}
                    onChangeText={(t) =>
                      setCardAnoVal(t.replace(/\D/g, "").slice(0, 4))
                    }
                    keyboardType="number-pad"
                    maxLength={4}
                    placeholder="AAAA"
                    placeholderTextColor="#9ca3af"
                  />
                </View>
              </View>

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
                {contas.map((ct) => {
                  const bloqueado =
                    !ehAdmin &&
                    !usuarioPodeOperar(ct.usuario_id, usuarioSyncId);
                  return (
                    <Pressable
                      key={ct.sync_uuid}
                      disabled={bloqueado}
                      style={[
                        styles.chip,
                        cardContaUuid === ct.sync_uuid && styles.chipAtivo,
                        bloqueado && styles.chipDesabilitado,
                      ]}
                      onPress={() => setCardContaUuid(ct.sync_uuid)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          cardContaUuid === ct.sync_uuid &&
                            styles.chipTextAtivo,
                          bloqueado && styles.chipTextDesabilitado,
                        ]}
                      >
                        {bloqueado ? "🔒 " : ""}
                        {ct.nome}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {usuarioSyncId > 0 ? (
                <>
                  <Text style={styles.label}>Titularidade do Cartão</Text>
                  <View style={styles.chipRow}>
                    <Pressable
                      style={[
                        styles.chip,
                        cardUsuarioId === null && styles.chipAzulAtivo,
                      ]}
                      onPress={() => {
                        setCardUsuarioId(null);
                        setCardTitularNome(null);
                      }}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          cardUsuarioId === null && styles.chipTextAtivo,
                        ]}
                      >
                        Compartilhado / Empresa
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[
                        styles.chip,
                        cardUsuarioId === usuarioSyncId && styles.chipAzulAtivo,
                      ]}
                      onPress={() => {
                        setCardUsuarioId(usuarioSyncId);
                        setCardTitularNome(usuarioSyncNome || "Meu particular");
                      }}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          cardUsuarioId === usuarioSyncId &&
                            styles.chipTextAtivo,
                        ]}
                      >
                        Particular ({usuarioSyncNome || "Meu"})
                      </Text>
                    </Pressable>
                    {cardUsuarioId !== null &&
                    cardUsuarioId !== usuarioSyncId ? (
                      <View style={[styles.chip, styles.chipAzulAtivo]}>
                        <Text style={[styles.chipText, styles.chipTextAtivo]}>
                          Particular ({cardTitularNome || `#${cardUsuarioId}`})
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </>
              ) : null}

              <View style={styles.row3}>
                <View style={{ flex: 1.6 }}>
                  <Text style={styles.label}>Limite</Text>
                  <TextInput
                    style={styles.input}
                    value={cardLimite}
                    onChangeText={(txt) =>
                      setCardLimite(formatarMoedaEntrada(txt, false))
                    }
                    keyboardType="number-pad"
                    placeholder="R$ 0,00"
                    placeholderTextColor="#9ca3af"
                  />
                </View>
                <View style={{ flex: 0.9 }}>
                  <Text style={styles.label}>Fech.</Text>
                  <TextInput
                    style={styles.input}
                    value={cardFech}
                    onChangeText={(t) => setCardFech(t.replace(/\D/g, ""))}
                    keyboardType="number-pad"
                  />
                </View>
                <View style={{ flex: 0.9 }}>
                  <Text style={styles.label}>Venc.</Text>
                  <TextInput
                    style={styles.input}
                    value={cardVenc}
                    onChangeText={(t) => setCardVenc(t.replace(/\D/g, ""))}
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
              {todosCartoes.map((c) => {
                const podeEditarCard =
                  ehAdmin || usuarioPodeOperar(c.usuario_id, usuarioSyncId);
                const valStr = formatarValidadeCartao(
                  c.mes_validade,
                  c.ano_validade,
                );
                const infoCard = [
                  c.ultimos_4_digitos ? `Final: ${c.ultimos_4_digitos}` : "",
                  valStr ? `Val.: ${valStr}` : "",
                ]
                  .filter(Boolean)
                  .join(" • ");

                return (
                  <View key={c.sync_uuid} style={styles.cardListItem}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.itemDesc}>
                        {c.nome} {!c.ativo ? "(Inativo)" : ""}
                      </Text>
                      {infoCard ? (
                        <Text style={styles.itemMeta}>{infoCard}</Text>
                      ) : null}
                      <Text style={styles.itemMeta}>
                        Banco: {nomeBancoPorUuid(c.conta_sync_uuid)} • Limite{" "}
                        {brl(c.limite)} • Fech. {c.dia_fechamento} • Venc.{" "}
                        {c.dia_vencimento}
                      </Text>
                      <Text style={styles.itemMeta}>
                        Titular:{" "}
                        {c.usuario_id
                          ? c.titular_nome || `Usuário #${c.usuario_id}`
                          : "Compartilhado / Empresa"}
                      </Text>
                    </View>
                    {podeEditarCard ? (
                      <View style={styles.cardActions}>
                        <Pressable onPress={() => editarCartaoExistente(c)}>
                          <Text style={styles.linkEdit}>Editar</Text>
                        </Pressable>
                        <Pressable onPress={() => void handleExcluirCartao(c)}>
                          <Text style={styles.linkDel}>Excluir</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <View style={styles.badgeBloqueado}>
                        <Text style={styles.badgeBloqueadoText}>
                          🔒 {c.titular_nome || "Particular"}
                        </Text>
                      </View>
                    )}
                  </View>
                );
              })}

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
  badgePadraoTopo: {
    backgroundColor: "#fff8db",
    borderWidth: 1,
    borderColor: "#f0d57a",
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 99,
  },
  badgePadraoTopoText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#664d03",
  },
  hojeLink: { fontSize: 12, color: "#0d6efd", fontWeight: "600" },
  scrollContent: { padding: 12, paddingBottom: 28 },
  badgeFechado: {
    backgroundColor: "#6c757d",
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
    marginBottom: 8,
  },
  badgeFechadoText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  badgeSomenteLeitura: {
    backgroundColor: "#cff4fc",
    borderWidth: 1,
    borderColor: "#9eeaf9",
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
    marginBottom: 8,
  },
  badgeSomenteLeituraText: {
    color: "#055160",
    fontSize: 13,
    fontWeight: "700",
  },
  topActions: { flexDirection: "row", gap: 8, marginBottom: 8 },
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
  barraLegenda: {
    backgroundColor: "#fff",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 10,
  },
  legendaTxt: {
    fontSize: 11,
    color: "#6b7280",
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 4,
  },
  filtroEstornoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#f3f4f6",
    paddingTop: 4,
  },
  filtroEstornoLabel: { fontSize: 12, fontWeight: "600", color: "#4b5563" },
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
  cardTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 5,
  },
  cardTitleWhite: { color: "#fff", fontWeight: "700", fontSize: 14 },
  badgePadraoCard: {
    backgroundColor: "#ffc107",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 99,
  },
  badgePadraoCardText: { color: "#111827", fontSize: 10, fontWeight: "700" },
  badgeBloqDark: {
    backgroundColor: "#4b5563",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  badgeBloqDarkText: { color: "#f9fafb", fontSize: 10, fontWeight: "600" },
  badgeTitularDark: {
    backgroundColor: "#0dcaf0",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  badgeTitularDarkText: { color: "#111827", fontSize: 10, fontWeight: "700" },
  cardSubWhite: { color: "#9ca3af", fontSize: 11, marginTop: 2 },
  totalBadge: {
    backgroundColor: "#fff",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  totalBadgeText: { fontWeight: "700", fontSize: 14, color: "#111827" },
  limiteBarBox: {
    backgroundColor: "#f8f9fa",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  limiteInfoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  limiteTxt: { fontSize: 11, color: "#6b7280" },
  limiteBold: { fontWeight: "700", color: "#111827" },
  posBold: { fontWeight: "700", color: "#198754" },
  negBold: { fontWeight: "700", color: "#dc3545" },
  progressTrack: {
    height: 6,
    borderRadius: 99,
    backgroundColor: "#e5e7eb",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 99,
  },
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
    backgroundColor: "#fff",
  },
  rowEstorno: { backgroundColor: "#fdecec" },
  descLinha: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 5,
  },
  itemDesc: { fontSize: 13, color: "#111827", fontWeight: "500" },
  textoEstorno: { color: "#842029", fontStyle: "italic" },
  badgeEstornada: {
    backgroundColor: "#f8d7da",
    borderWidth: 1,
    borderColor: "#f1aeb5",
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  badgeEstornadaText: {
    fontSize: 9,
    fontWeight: "700",
    color: "#842029",
  },
  badgeBloqueado: {
    backgroundColor: "#f3f4f6",
    borderWidth: 1,
    borderColor: "#d1d5db",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  badgeBloqueadoText: { fontSize: 10, fontWeight: "600", color: "#6b7280" },
  itemMeta: { fontSize: 11, color: "#6b7280", marginTop: 2 },
  metaEstorno: { color: "#9b4b52" },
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
    backgroundColor: "#fff",
  },
  btnEstornoText: { fontSize: 11, color: "#b45309", fontWeight: "700" },
  emptyText: {
    textAlign: "center",
    color: "#6b7280",
    fontSize: 12,
    padding: 14,
  },
  previaBox: {
    marginTop: 8,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    borderRadius: 6,
    padding: 8,
  },
  previaText: { fontSize: 12, fontWeight: "600", color: "#0c4a6e" },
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
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: "#111827",
    backgroundColor: "#fff",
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
  chipAzulAtivo: { backgroundColor: "#0d6efd", borderColor: "#0d6efd" },
  chipDesabilitado: {
    backgroundColor: "#f3f4f6",
    borderColor: "#e5e7eb",
    opacity: 0.65,
  },
  chipText: { fontSize: 12, color: "#374151", fontWeight: "600" },
  chipTextAtivo: { color: "#fff" },
  chipTextDesabilitado: { color: "#9ca3af" },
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
  cardActions: { flexDirection: "row", gap: 12, alignItems: "center" },
  linkEdit: { fontSize: 12, color: "#0d6efd", fontWeight: "700" },
  linkDel: { fontSize: 12, color: "#dc3545", fontWeight: "700" },
});
