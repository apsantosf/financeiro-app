// src/app/(tabs)/config.tsx

import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { CampoSenha } from "../../components/CampoSenha";
import {
  ContaBancaria,
  getConfig,
  lerBanco,
  setConfig,
} from "../../database/db";
import {
  alterarSenha,
  autenticarComBiometria,
  getTimeoutBloqueioMin,
  marcarDesbloqueado,
  obterStatusBiometria,
  OPCOES_TIMEOUT_MIN,
  setBiometriaAtiva,
  setTimeoutBloqueioMin,
  sinalizarBloqueioManual,
  StatusBiometria,
} from "../../services/authService";
import {
  excluirContaBancaria,
  getContaPrincipalLocalUuid,
  listarContasBancarias,
  salvarContaBancaria,
  setContaPrincipalLocalUuid,
} from "../../services/financeiroService";
import {
  desvincularDispositivo,
  restaurarDoPc,
  sincronizarAgora,
  vincularDispositivo,
} from "../../services/syncService";
import {
  formatarMoedaEntrada,
  numeroParaMoedaInput,
  parseMoedaInput,
} from "../../utils/mascaras";
import { avisar, brl, confirmar } from "../../utils/ui";

const STATUS_BIO_INICIAL: StatusBiometria = {
  suportada: false,
  cadastrada: false,
  disponivel: false,
  ativa: false,
  rotulo: "Biometria",
};

export default function TelaConfig() {
  const router = useRouter();

  // Sincronização
  const [urlPc, setUrlPc] = useState("");
  const [tokenSync, setTokenSync] = useState("");
  const [usuarioNome, setUsuarioNome] = useState("");
  const [usuarioPerfil, setUsuarioPerfil] = useState("");
  const [ultimoSync, setUltimoSync] = useState("Nunca sincronizado");
  const [pendentes, setPendentes] = useState(0);

  // Formulário de vínculo
  const [loginPc, setLoginPc] = useState("");
  const [senhaPc, setSenhaPc] = useState("");
  const [nomeDispositivo, setNomeDispositivo] = useState(
    Platform.OS === "web" ? "Navegador PC" : "Android",
  );
  const [ocupadoSync, setOcupadoSync] = useState(false);

  // Bancos e Cheque Especial
  const [contas, setContas] = useState<ContaBancaria[]>([]);
  const [contaLocalUuid, setContaLocalUuid] = useState("");
  const [editContaUuid, setEditContaUuid] = useState<string | undefined>(
    undefined,
  );
  const [bancoNome, setBancoNome] = useState("");
  const [bancoAgencia, setBancoAgencia] = useState("");
  const [bancoConta, setBancoConta] = useState("");
  const [bancoLimite, setBancoLimite] = useState("");
  const [bancoSaldoInicial, setBancoSaldoInicial] = useState("");
  const [bancoPadrao, setBancoPadrao] = useState(false);

  // Segurança (Senha única + tempo de bloqueio + biometria)
  const [senhaAtual, setSenhaAtual] = useState("");
  const [novaSenha, setNovaSenha] = useState("");
  const [timeoutMin, setTimeoutMin] = useState<number>(15);
  const [statusBio, setStatusBio] =
    useState<StatusBiometria>(STATUS_BIO_INICIAL);
  const [ocupadoBio, setOcupadoBio] = useState(false);

  const carregar = useCallback(async () => {
    const defaultUrl =
      Platform.OS === "web"
        ? "http://localhost:8000"
        : "http://192.168.0.72:8000";

    const [
      u,
      t,
      uNome,
      uPerf,
      ult,
      listaContas,
      banco,
      tMin,
      localUuid,
      bioStatus,
    ] = await Promise.all([
      getConfig("pc_url", defaultUrl),
      getConfig("sync_token", ""),
      getConfig("sync_usuario_nome", ""),
      getConfig("sync_usuario_perfil", ""),
      getConfig("ultimo_sync", "Nunca sincronizado"),
      listarContasBancarias(),
      lerBanco(),
      getTimeoutBloqueioMin(),
      getContaPrincipalLocalUuid(),
      obterStatusBiometria(),
    ]);

    setUrlPc(u);
    setTokenSync(t === "fin_sync_2026" ? "" : t);
    setUsuarioNome(uNome);
    setUsuarioPerfil(uPerf);
    setUltimoSync(ult);
    setContas(listaContas);
    setTimeoutMin(tMin);
    setContaLocalUuid(localUuid);
    setStatusBio(bioStatus);

    const qtdPend =
      banco.contas_bancarias.filter((x) => x.pendente_sync === 1).length +
      banco.cartoes_credito.filter((x) => x.pendente_sync === 1).length +
      banco.lancamentos.filter((x) => x.pendente_sync === 1).length +
      banco.despesas_diarias.filter((x) => x.pendente_sync === 1).length +
      banco.compras_cartao.filter((x) => x.pendente_sync === 1).length +
      banco.parcelas_cartao.filter((x) => x.pendente_sync === 1).length;
    setPendentes(qtdPend);
  }, []);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  const estaVinculado = tokenSync.length > 20;

  async function handleVincular() {
    if (!loginPc.trim() || !senhaPc) {
      avisar("Atenção", "Informe o usuário e a senha do sistema financeiro.");
      return;
    }
    setOcupadoSync(true);
    try {
      const user = await vincularDispositivo({
        urlPc,
        usuario: loginPc,
        senha: senhaPc,
        nomeDispositivo,
      });
      setSenhaPc("");
      await carregar();
      avisar(
        "Vinculado!",
        `Conectado como ${user.nome} (${user.perfil}). Toque em "Sincronizar Agora" para trocar os dados.`,
      );
    } catch (e: any) {
      avisar(
        "Erro ao vincular",
        e?.message || "Não foi possível conectar ao PC.",
      );
    } finally {
      setOcupadoSync(false);
    }
  }

  async function handleSincronizar() {
    setOcupadoSync(true);
    try {
      await setConfig("pc_url", urlPc.trim().replace(/\/+$/, ""));
      const res = await sincronizarAgora();
      await carregar();

      const msgExtra = res.pushBloqueado
        ? "\n\nAviso: seu perfil é VISUALIZADOR — os dados do PC foram baixados, mas envios deste aparelho foram bloqueados."
        : "";

      avisar(
        "Sincronização concluída",
        `Enviados ao PC: ${res.enviados}\nRecebidos do PC: ${res.recebidos}${msgExtra}`,
      );
    } catch (e: any) {
      avisar(
        "Erro na sincronização",
        e?.message || "Falha ao sincronizar com o PC.",
      );
    } finally {
      setOcupadoSync(false);
    }
  }

  function handleRestaurarDoPc() {
    confirmar(
      "Substituir dados deste aparelho",
      "Isso vai apagar todos os dados locais do app (inclusive lançamentos ainda não enviados) e baixar uma cópia exata do PC. Deseja continuar?",
      async () => {
        setOcupadoSync(true);
        try {
          await setConfig("pc_url", urlPc.trim().replace(/\/+$/, ""));
          const res = await restaurarDoPc();
          await carregar();
          avisar(
            "Base local substituída",
            `Dados locais zerados e recarregados do PC.\nRegistros recebidos: ${res.recebidos}`,
          );
        } catch (e: any) {
          avisar(
            "Erro ao recarregar",
            e?.message || "Falha ao baixar dados do PC.",
          );
        } finally {
          setOcupadoSync(false);
        }
      },
    );
  }

  function handleDesvincular() {
    confirmar(
      "Desvincular aparelho",
      "Deseja desconectar este aparelho do PC? Seus dados locais serão mantidos.",
      async () => {
        await desvincularDispositivo();
        await carregar();
      },
    );
  }

  async function handleSelecionarContaLocal(uuid: string) {
    await setContaPrincipalLocalUuid(uuid);
    setContaLocalUuid(uuid);
  }

  function limparFormBanco() {
    setEditContaUuid(undefined);
    setBancoNome("");
    setBancoAgencia("");
    setBancoConta("");
    setBancoLimite("");
    setBancoSaldoInicial("");
    setBancoPadrao(false);
  }

  function iniciarEdicaoBanco(c: ContaBancaria) {
    setEditContaUuid(c.sync_uuid);
    setBancoNome(c.nome);
    setBancoAgencia(c.agencia ?? "");
    setBancoConta(c.conta_corrente ?? "");
    setBancoLimite(numeroParaMoedaInput(c.limite_cheque_especial, false));
    setBancoSaldoInicial(
      numeroParaMoedaInput(Number(c.saldo_inicial ?? 0), true),
    );
    setBancoPadrao(c.eh_padrao === 1);
  }

  async function handleSalvarBanco() {
    try {
      await salvarContaBancaria({
        sync_uuid: editContaUuid,
        nome: bancoNome,
        agencia: bancoAgencia,
        conta_corrente: bancoConta,
        limite_cheque_especial: parseMoedaInput(bancoLimite, false),
        saldo_inicial: parseMoedaInput(bancoSaldoInicial, true),
        eh_padrao: bancoPadrao ? 1 : 0,
      });
      limparFormBanco();
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível salvar o banco.");
    }
  }

  function handleExcluirBanco(c: ContaBancaria) {
    const detalhe = [
      c.agencia ? `Ag ${c.agencia}` : "",
      c.conta_corrente ? `CC ${c.conta_corrente}` : "",
    ]
      .filter(Boolean)
      .join(" / ");
    const rotulo = detalhe ? `${c.nome} (${detalhe})` : c.nome;

    confirmar(
      "Remover conta bancária",
      `Deseja remover "${rotulo}" (limite ${brl(c.limite_cheque_especial)})?`,
      async () => {
        try {
          await excluirContaBancaria(c.sync_uuid);
          if (editContaUuid === c.sync_uuid) limparFormBanco();
          if (contaLocalUuid === c.sync_uuid) {
            await setContaPrincipalLocalUuid("");
          }
          await carregar();
        } catch (e: any) {
          avisar("Atenção", e?.message || "Não foi possível remover a conta.");
        }
      },
    );
  }

  async function handleAlterarSenha() {
    try {
      await alterarSenha(senhaAtual, novaSenha);
      setSenhaAtual("");
      setNovaSenha("");
      avisar("Sucesso", "Senha única alterada com sucesso.");
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível alterar a senha.");
    }
  }

  async function handleAlterarTimeout(min: number) {
    await setTimeoutBloqueioMin(min);
    setTimeoutMin(min);
  }

  async function handleToggleBiometria(novoValor: boolean) {
    if (!statusBio.disponivel || ocupadoBio) return;

    if (!novoValor) {
      await setBiometriaAtiva(false);
      setStatusBio((prev) => ({ ...prev, ativa: false }));
      return;
    }

    setOcupadoBio(true);
    try {
      const res = await autenticarComBiometria(
        `Confirmar ${statusBio.rotulo.toLowerCase()} para ativar o desbloqueio`,
      );
      if (res.sucesso) {
        await setBiometriaAtiva(true);
        setStatusBio((prev) => ({ ...prev, ativa: true }));
        avisar(
          "Biometria ativada",
          `Você poderá entrar usando ${statusBio.rotulo.toLowerCase()} ou a senha única.`,
        );
      } else if (!res.cancelado && res.erro) {
        avisar("Biometria não ativada", res.erro);
      }
    } finally {
      setOcupadoBio(false);
    }
  }

  const totalCheque = contas.reduce(
    (acc, c) => acc + c.limite_cheque_especial,
    0,
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {/* Sincronização PC <-> Android */}
      <View style={styles.card}>
        <View style={[styles.cardHeaderRow, { backgroundColor: "#1f2937" }]}>
          <Text style={styles.cardHeaderWhite}>
            Sincronização com o PC (Wi-Fi)
          </Text>
          {estaVinculado ? (
            <Text style={styles.badgePerfil}>{usuarioPerfil || "ATIVO"}</Text>
          ) : null}
        </View>

        <View style={styles.cardBody}>
          <Text style={styles.label}>Endereço do Servidor PHP no PC</Text>
          <TextInput
            style={styles.input}
            value={urlPc}
            onChangeText={setUrlPc}
            autoCapitalize="none"
            placeholder="http://192.168.0.72:8000"
            placeholderTextColor="#9ca3af"
          />

          {!estaVinculado ? (
            <>
              <Text style={styles.label}>Usuário do Sistema</Text>
              <TextInput
                style={styles.input}
                value={loginPc}
                onChangeText={setLoginPc}
                autoCapitalize="none"
                placeholder="Usuário de login do sistema financeiro"
                placeholderTextColor="#9ca3af"
              />

              <Text style={styles.label}>Senha do Sistema</Text>
              <CampoSenha
                value={senhaPc}
                onChangeText={setSenhaPc}
                placeholder="Senha de login do sistema financeiro"
              />

              <Text style={styles.label}>Nome deste Aparelho</Text>
              <TextInput
                style={styles.input}
                value={nomeDispositivo}
                onChangeText={setNomeDispositivo}
                placeholder="Ex: Celular Antonio"
                placeholderTextColor="#9ca3af"
              />

              <Pressable
                style={[styles.btnPrim, { marginTop: 12 }]}
                onPress={handleVincular}
                disabled={ocupadoSync}
              >
                {ocupadoSync ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.btnPrimText}>
                    Vincular Aparelho ao PC
                  </Text>
                )}
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.infoBox}>
                <Text style={styles.meta}>
                  Usuário vinculado:{" "}
                  <Text style={styles.bold}>{usuarioNome || "Conectado"}</Text>
                </Text>
                <Text style={styles.meta}>
                  Última sincronização:{" "}
                  <Text style={styles.bold}>{ultimoSync}</Text>
                </Text>
                <Text style={styles.meta}>
                  Registros pendentes de envio:{" "}
                  <Text style={styles.bold}>{pendentes}</Text>
                </Text>
              </View>

              <View style={styles.btnRow}>
                <Pressable
                  style={styles.btnSec}
                  onPress={handleDesvincular}
                  disabled={ocupadoSync}
                >
                  <Text style={styles.btnSecText}>Desvincular</Text>
                </Pressable>
                <Pressable
                  style={styles.btnPrim}
                  onPress={handleSincronizar}
                  disabled={ocupadoSync}
                >
                  {ocupadoSync ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.btnPrimText}>Sincronizar Agora</Text>
                  )}
                </Pressable>
              </View>

              <Pressable
                style={styles.btnOutlineWarn}
                onPress={handleRestaurarDoPc}
                disabled={ocupadoSync}
              >
                <Text style={styles.btnOutlineWarnText}>
                  Baixar Tudo do PC (Substituir Local)
                </Text>
              </Pressable>
            </>
          )}
        </View>
      </View>

      {/* Contas Bancárias e Cheque Especial */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardHeaderText}>Bancos e Cheque Especial</Text>
          <Text style={styles.totalBadge}>{brl(totalCheque)}</Text>
        </View>
        <View style={styles.cardBody}>
          {contas.length > 0 ? (
            <>
              <Text style={[styles.label, { marginTop: 0 }]}>
                Banco Principal neste Aparelho
              </Text>
              <Text style={styles.helperText}>
                Salvo apenas neste celular (não altera outros aparelhos). Em
                "Automático", segue o banco do usuário no PC ou o padrão global.
              </Text>
              <View style={styles.timeoutGrid}>
                <Pressable
                  style={[
                    styles.timeoutChip,
                    contaLocalUuid === "" && styles.timeoutChipAtivo,
                  ]}
                  onPress={() => handleSelecionarContaLocal("")}
                >
                  <Text
                    style={[
                      styles.timeoutChipText,
                      contaLocalUuid === "" && styles.timeoutChipTextAtivo,
                    ]}
                  >
                    Automático
                  </Text>
                </Pressable>
                {contas.map((c) => {
                  const sel = contaLocalUuid === c.sync_uuid;
                  return (
                    <Pressable
                      key={`loc-${c.sync_uuid}`}
                      style={[
                        styles.timeoutChip,
                        sel && styles.timeoutChipAtivo,
                      ]}
                      onPress={() => handleSelecionarContaLocal(c.sync_uuid)}
                    >
                      <Text
                        style={[
                          styles.timeoutChipText,
                          sel && styles.timeoutChipTextAtivo,
                        ]}
                      >
                        {c.nome}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.divider} />
            </>
          ) : null}

          <Text style={styles.label}>Nome do Banco</Text>
          <TextInput
            style={styles.input}
            value={bancoNome}
            onChangeText={setBancoNome}
            placeholder="Ex: Banco do Brasil, Itaú..."
            placeholderTextColor="#9ca3af"
          />

          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Agência</Text>
              <TextInput
                style={styles.input}
                value={bancoAgencia}
                onChangeText={setBancoAgencia}
                placeholder="Ex: 1234-5"
                placeholderTextColor="#9ca3af"
              />
            </View>
            <View style={{ flex: 1.3 }}>
              <Text style={styles.label}>Conta Corrente</Text>
              <TextInput
                style={styles.input}
                value={bancoConta}
                onChangeText={setBancoConta}
                placeholder="Ex: 56789-0"
                placeholderTextColor="#9ca3af"
              />
            </View>
          </View>

          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Limite Cheque</Text>
              <TextInput
                style={styles.input}
                value={bancoLimite}
                onChangeText={(txt) =>
                  setBancoLimite(formatarMoedaEntrada(txt, false))
                }
                keyboardType="number-pad"
                placeholder="R$ 0,00"
                placeholderTextColor="#9ca3af"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Saldo Inicial (aceita "-")</Text>
              <TextInput
                style={styles.input}
                value={bancoSaldoInicial}
                onChangeText={(txt) =>
                  setBancoSaldoInicial(formatarMoedaEntrada(txt, true))
                }
                keyboardType="numbers-and-punctuation"
                placeholder="R$ 0,00"
                placeholderTextColor="#9ca3af"
              />
            </View>
          </View>

          <Pressable
            style={[
              styles.padraoToggle,
              bancoPadrao && styles.padraoToggleAtivo,
            ]}
            onPress={() => setBancoPadrao((v) => !v)}
          >
            <Text
              style={[
                styles.padraoToggleText,
                bancoPadrao && styles.padraoToggleTextAtivo,
              ]}
            >
              {bancoPadrao ? "☑" : "☐"} Conta padrão global do sistema
            </Text>
          </Pressable>

          <View style={styles.btnRow}>
            {editContaUuid ? (
              <Pressable style={styles.btnSec} onPress={limparFormBanco}>
                <Text style={styles.btnSecText}>Cancelar</Text>
              </Pressable>
            ) : null}
            <Pressable style={styles.btnPrim} onPress={handleSalvarBanco}>
              <Text style={styles.btnPrimText}>
                {editContaUuid ? "Atualizar Conta" : "+ Adicionar Conta"}
              </Text>
            </Pressable>
          </View>

          {contas.length === 0 ? (
            <Text style={styles.emptyText}>Nenhuma conta cadastrada.</Text>
          ) : (
            <View style={{ marginTop: 12 }}>
              {contas.map((c) => {
                const infoConta = [
                  c.agencia ? `Ag: ${c.agencia}` : "",
                  c.conta_corrente ? `CC: ${c.conta_corrente}` : "",
                ]
                  .filter(Boolean)
                  .join(" • ");
                const ehPadraoRow = c.eh_padrao === 1;

                return (
                  <View
                    key={c.sync_uuid}
                    style={[
                      styles.bancoRow,
                      ehPadraoRow && styles.bancoRowPadrao,
                    ]}
                  >
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <Text style={styles.bold}>{c.nome}</Text>
                        {ehPadraoRow ? (
                          <View style={styles.badgePadrao}>
                            <Text style={styles.badgePadraoText}>Padrão</Text>
                          </View>
                        ) : null}
                      </View>
                      {infoConta ? (
                        <Text style={styles.metaConta}>{infoConta}</Text>
                      ) : null}
                      <Text style={styles.meta}>
                        Saldo ini.: {brl(Number(c.saldo_inicial ?? 0))} •
                        Limite: {brl(c.limite_cheque_especial)}
                      </Text>
                    </View>
                    <View style={styles.bancoActions}>
                      <Pressable onPress={() => iniciarEdicaoBanco(c)}>
                        <Text style={styles.linkEdit}>Editar</Text>
                      </Pressable>
                      {!ehPadraoRow ? (
                        <Pressable onPress={() => handleExcluirBanco(c)}>
                          <Text style={styles.linkDel}>Excluir</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </View>

      {/* Segurança (Bloqueio Automático + Biometria + Senha Única) */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardHeaderText}>
            Segurança (Senha Única e Biometria)
          </Text>
        </View>
        <View style={styles.cardBody}>
          <Text style={[styles.label, { marginTop: 0 }]}>
            Bloqueio Automático por Inatividade
          </Text>
          <Text style={styles.helperText}>
            Bloqueia o app se ficar parado ou em segundo plano. Salvo apenas
            neste aparelho.
          </Text>
          <View style={styles.timeoutGrid}>
            {OPCOES_TIMEOUT_MIN.map((min) => {
              const selecionado = timeoutMin === min;
              const rotulo = min === 0 ? "Desativado" : `${min} min`;
              return (
                <Pressable
                  key={min}
                  style={[
                    styles.timeoutChip,
                    selecionado && styles.timeoutChipAtivo,
                  ]}
                  onPress={() => handleAlterarTimeout(min)}
                >
                  <Text
                    style={[
                      styles.timeoutChipText,
                      selecionado && styles.timeoutChipTextAtivo,
                    ]}
                  >
                    {rotulo}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.divider} />

          <View style={styles.bioRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <View style={styles.bioTitleRow}>
                <Ionicons
                  name="finger-print"
                  size={16}
                  color={statusBio.disponivel ? "#198754" : "#9ca3af"}
                />
                <Text style={[styles.label, { marginTop: 0, marginBottom: 0 }]}>
                  Desbloquear com {statusBio.rotulo}
                </Text>
              </View>
              <Text
                style={[styles.helperText, { marginTop: 4, marginBottom: 0 }]}
              >
                {statusBio.disponivel
                  ? "Permite entrar com a biometria do aparelho mantendo a senha única como alternativa."
                  : statusBio.motivoIndisponivel}
              </Text>
            </View>
            <Switch
              value={statusBio.disponivel && statusBio.ativa}
              onValueChange={handleToggleBiometria}
              disabled={!statusBio.disponivel || ocupadoBio}
              trackColor={{ false: "#cbd5e1", true: "#86efac" }}
              thumbColor={
                statusBio.disponivel && statusBio.ativa ? "#198754" : "#f8fafc"
              }
            />
          </View>

          <View style={styles.divider} />

          <Text style={styles.label}>Senha Atual</Text>
          <CampoSenha
            value={senhaAtual}
            onChangeText={setSenhaAtual}
            placeholder="Digite a senha atual"
          />

          <Text style={styles.label}>Nova Senha (mín. 4 caracteres)</Text>
          <CampoSenha
            value={novaSenha}
            onChangeText={setNovaSenha}
            placeholder="Digite a nova senha"
          />

          <Pressable
            style={[styles.btnPrim, { marginTop: 10 }]}
            onPress={handleAlterarSenha}
          >
            <Text style={styles.btnPrimText}>Alterar Senha</Text>
          </Pressable>
        </View>
      </View>

      <Pressable
        style={styles.btnBloquear}
        onPress={() => {
          sinalizarBloqueioManual();
          marcarDesbloqueado(false);
          router.replace("/login");
        }}
      >
        <Text style={styles.btnBloquearText}>Bloquear Aplicação</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f3f4f6" },
  content: { padding: 12, paddingBottom: 28 },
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
  cardHeaderRow: {
    backgroundColor: "#f8f9fa",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: "#e5e7eb",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  cardHeaderText: { fontWeight: "700", fontSize: 13, color: "#1f2937" },
  cardHeaderWhite: { fontWeight: "700", fontSize: 13, color: "#fff" },
  badgePerfil: {
    backgroundColor: "#198754",
    color: "#fff",
    fontSize: 10,
    fontWeight: "700",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  totalBadge: { fontWeight: "700", fontSize: 13, color: "#198754" },
  cardBody: { padding: 12 },
  infoBox: {
    backgroundColor: "#f8f9fa",
    borderRadius: 6,
    padding: 10,
    marginTop: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  row2: { flexDirection: "row", gap: 8 },
  meta: { fontSize: 12, color: "#4b5563", marginBottom: 4 },
  metaConta: { fontSize: 11, color: "#6b7280", marginTop: 1, marginBottom: 2 },
  bold: { fontWeight: "700", color: "#111827", fontSize: 13 },
  label: {
    fontSize: 12,
    fontWeight: "600",
    color: "#374151",
    marginTop: 8,
    marginBottom: 4,
  },
  helperText: {
    fontSize: 11,
    color: "#6b7280",
    marginBottom: 8,
  },
  bioRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  bioTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  padraoToggle: {
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#f8f9fa",
  },
  padraoToggleAtivo: {
    borderColor: "#f0d57a",
    backgroundColor: "#fff8db",
  },
  padraoToggleText: { fontSize: 12, color: "#374151", fontWeight: "600" },
  padraoToggleTextAtivo: { color: "#664d03" },
  badgePadrao: {
    backgroundColor: "#ffc107",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 99,
  },
  badgePadraoText: { color: "#111827", fontSize: 10, fontWeight: "700" },
  timeoutGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  timeoutChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#f8f9fa",
  },
  timeoutChipAtivo: {
    backgroundColor: "#198754",
    borderColor: "#198754",
  },
  timeoutChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#374151",
  },
  timeoutChipTextAtivo: {
    color: "#fff",
  },
  divider: {
    height: 1,
    backgroundColor: "#e5e7eb",
    marginVertical: 12,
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
  btnRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  btnPrim: {
    flex: 1,
    backgroundColor: "#198754",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  btnPrimText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  btnSec: {
    backgroundColor: "#e5e7eb",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  btnSecText: { color: "#374151", fontWeight: "600", fontSize: 13 },
  btnOutlineWarn: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: "#d97706",
    backgroundColor: "#fffbeb",
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: "center",
  },
  btnOutlineWarnText: {
    color: "#b45309",
    fontWeight: "700",
    fontSize: 12,
  },
  bancoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderTopWidth: 1,
    borderColor: "#f3f4f6",
    borderRadius: 6,
  },
  bancoRowPadrao: {
    backgroundColor: "#fff8db",
    borderColor: "#f0d57a",
    borderWidth: 1,
    marginBottom: 4,
  },
  bancoActions: { flexDirection: "row", gap: 12 },
  linkEdit: { fontSize: 12, color: "#0d6efd", fontWeight: "600" },
  linkDel: { fontSize: 12, color: "#dc3545", fontWeight: "600" },
  emptyText: {
    textAlign: "center",
    color: "#6b7280",
    fontSize: 12,
    marginTop: 12,
  },
  btnBloquear: {
    backgroundColor: "#dc3545",
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 4,
  },
  btnBloquearText: { color: "#fff", fontWeight: "700", fontSize: 14 },
});
