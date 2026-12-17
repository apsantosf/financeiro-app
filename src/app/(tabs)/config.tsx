// src/app/(tabs)/config.tsx

import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import { File as ExpoFile, Paths } from "expo-file-system";
import { useFocusEffect, useRouter } from "expo-router";
import * as Sharing from "expo-sharing";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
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
  CartaoCredito,
  ContaBancaria,
  getConfig,
  getUsuarioSyncId,
  getUsuarioSyncPerfil,
  lerBanco,
  salvarBanco,
  setConfig,
  usuarioPodeOperar,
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
import { listarCartoes } from "../../services/cartaoService";
import {
  descreverVinculosConta,
  excluirContaBancaria,
  getCartaoPrincipalLocalUuid,
  getContaPrincipalLocalUuid,
  listarContasBancarias,
  obterVinculosConta,
  resolverCartaoPadraoAtual,
  resolverContaPadraoAtual,
  salvarContaBancaria,
  setCartaoPrincipalLocalUuid,
  setContaPrincipalLocalUuid,
} from "../../services/financeiroService";
import {
  desvincularDispositivo,
  restaurarDoPc,
  sincronizarAgora,
  vincularDispositivo,
} from "../../services/syncService";
import {
  abrirPaginaPlayStore,
  verificarAtualizacaoManual,
  VERSAO_APP_ATUAL,
  VERSION_CODE_ATUAL,
} from "../../services/updateService";
import {
  formatarMensagemConfirmacaoBackup,
  gerarConteudoBackupJson,
  gerarNomeArquivoBackupJson,
  validarEParsearBackupJson,
} from "../../utils/backupJson";
import { gerarScriptBackupSql } from "../../utils/exportarSql";
import {
  formatarMoedaEntrada,
  numeroParaMoedaInput,
  parseMoedaInput,
} from "../../utils/mascaras";
import { webTooltip } from "../../utils/tooltip";
import { avisar, brl, confirmar } from "../../utils/ui";

const URL_MANUAL =
  "https://drive.google.com/file/d/1fGHA0WPsk2FK8vt4TDbA2IsZLudelLJy/view?usp=sharing";

const STATUS_BIO_INICIAL: StatusBiometria = {
  suportada: false,
  cadastrada: false,
  disponivel: false,
  ativa: false,
  rotulo: "Biometria",
};

function selecionarArquivoJsonWeb(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = async () => {
      try {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        const texto = await file.text();
        resolve(texto);
      } catch (err) {
        reject(err);
      }
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export default function TelaConfig() {
  const router = useRouter();

  // Sincronização
  const [urlPc, setUrlPc] = useState("");
  const [tokenSync, setTokenSync] = useState("");
  const [usuarioSyncId, setUsuarioSyncId] = useState(0);
  const [usuarioNome, setUsuarioNome] = useState("");
  const [usuarioPerfil, setUsuarioPerfil] = useState("");
  const [ultimoSync, setUltimoSync] = useState("Nunca sincronizado");
  const [pendentes, setPendentes] = useState(0);
  const [contaPadraoAtual, setContaPadraoAtual] =
    useState<ContaBancaria | null>(null);
  const [cartaoPadraoAtual, setCartaoPadraoAtual] =
    useState<CartaoCredito | null>(null);

  // Formulário de vínculo
  const [loginPc, setLoginPc] = useState("");
  const [senhaPc, setSenhaPc] = useState("");
  const [nomeDispositivo, setNomeDispositivo] = useState(
    Platform.OS === "web" ? "Navegador PC" : "Android",
  );
  const [ocupadoSync, setOcupadoSync] = useState(false);
  const [ocupadoBackup, setOcupadoBackup] = useState(false);
  const [verificandoUpdate, setVerificandoUpdate] = useState(false);

  // Bancos, Cartões e Cheque Especial
  const [contas, setContas] = useState<ContaBancaria[]>([]);
  const [cartoesAtivos, setCartoesAtivos] = useState<CartaoCredito[]>([]);
  const [contaLocalUuid, setContaLocalUuid] = useState("");
  const [cartaoLocalUuid, setCartaoLocalUuid] = useState("");
  const [editContaUuid, setEditContaUuid] = useState<string | undefined>(
    undefined,
  );
  const [bancoCodigo, setBancoCodigo] = useState("");
  const [bancoNome, setBancoNome] = useState("");
  const [bancoAgencia, setBancoAgencia] = useState("");
  const [bancoConta, setBancoConta] = useState("");
  const [bancoLimite, setBancoLimite] = useState("");
  const [bancoSaldoInicial, setBancoSaldoInicial] = useState("");
  const [bancoPadrao, setBancoPadrao] = useState(false);
  const [bancoUsuarioId, setBancoUsuarioId] = useState<number | null>(null);
  const [bancoTitularNome, setBancoTitularNome] = useState<string | null>(null);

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

    const [u, t, uId, uNome, uPerf, ult, tMin, bioStatus] = await Promise.all([
      getConfig("pc_url", defaultUrl),
      getConfig("sync_token", ""),
      getUsuarioSyncId(),
      getConfig("sync_usuario_nome", ""),
      getUsuarioSyncPerfil(),
      getConfig("ultimo_sync", "Nunca sincronizado"),
      getTimeoutBloqueioMin(),
      obterStatusBiometria(),
    ]);

    const [
      listaContas,
      listaCartoes,
      banco,
      localContaUuid,
      localCartaoUuid,
      contaEfetiva,
      cartaoEfetivo,
    ] = await Promise.all([
      listarContasBancarias(),
      listarCartoes(),
      lerBanco(),
      getContaPrincipalLocalUuid(),
      getCartaoPrincipalLocalUuid(),
      resolverContaPadraoAtual(),
      resolverCartaoPadraoAtual(),
    ]);

    setUrlPc(u);
    setTokenSync(t === "fin_sync_2026" ? "" : t);
    setUsuarioSyncId(uId);
    setUsuarioNome(uNome);
    setUsuarioPerfil(uPerf);
    setUltimoSync(ult);
    setContas(listaContas);
    setCartoesAtivos(
      listaCartoes.filter((c) => c.ativo === 1 && !c.excluido_em),
    );
    setTimeoutMin(tMin);
    setContaLocalUuid(localContaUuid);
    setCartaoLocalUuid(localCartaoUuid);
    setContaPadraoAtual(contaEfetiva);
    setCartaoPadraoAtual(cartaoEfetivo);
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
  const podeEscrever = usuarioPerfil !== "VISUALIZADOR";
  const ehAdmin = usuarioPerfil === "ADMIN";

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

      let msgExtra = "";
      if (res.pushBloqueado) {
        msgExtra +=
          "\n\nAviso: seu perfil é VISUALIZADOR — os dados do PC foram baixados, mas envios deste aparelho foram bloqueados.";
      }
      if (res.pushIgnoradosPermissao > 0) {
        msgExtra += `\n\nAviso de titularidade: ${res.pushIgnoradosPermissao} registro(s) foram ignorados pelo servidor por pertencerem a banco/cartão particular de outro usuário.`;
      }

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

  async function handleExportarJson() {
    setOcupadoBackup(true);
    try {
      const dadosLocais = await lerBanco();
      const jsonContent = gerarConteudoBackupJson(dadosLocais);
      const nomeArquivo = gerarNomeArquivoBackupJson();

      if (Platform.OS === "web" && typeof document !== "undefined") {
        const blob = new Blob([jsonContent], {
          type: "application/json;charset=utf-8;",
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", nomeArquivo);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        avisar("Backup gerado", `Arquivo ${nomeArquivo} baixado com sucesso.`);
        return;
      }

      const arquivo = new ExpoFile(Paths.cache, nomeArquivo);
      arquivo.write(jsonContent);

      const podeCompartilhar = await Sharing.isAvailableAsync();
      if (!podeCompartilhar) {
        avisar(
          "Backup salvo",
          `Arquivo salvo em: ${arquivo.uri}\n(Compartilhamento não disponível neste aparelho.)`,
        );
        return;
      }

      await Sharing.shareAsync(arquivo.uri, {
        mimeType: "application/json",
        dialogTitle: "Exportar Backup JSON (.json)",
        UTI: "public.json",
      });
    } catch (e: any) {
      avisar(
        "Erro ao exportar backup",
        e?.message || "Falha ao gerar o backup JSON.",
      );
    } finally {
      setOcupadoBackup(false);
    }
  }

  async function handleRestaurarJson() {
    if (!podeEscrever) {
      avisar(
        "Acesso restrito",
        "Perfil Visualizador não pode restaurar backups locais.",
      );
      return;
    }

    try {
      let conteudoTexto: string | null = null;

      if (Platform.OS === "web" && typeof document !== "undefined") {
        conteudoTexto = await selecionarArquivoJsonWeb();
      } else {
        const res = await DocumentPicker.getDocumentAsync({
          type: "*/*",
          copyToCacheDirectory: true,
          multiple: false,
        });
        if (res.canceled || !res.assets?.length) {
          return;
        }
        const arquivo = new ExpoFile(res.assets[0].uri);
        conteudoTexto = await arquivo.text();
      }

      if (conteudoTexto === null) return;

      const leitura = validarEParsearBackupJson(conteudoTexto);
      if (!leitura.valido) {
        avisar("Arquivo inválido", leitura.erro);
        return;
      }

      confirmar(
        "Restaurar Backup (.json)",
        formatarMensagemConfirmacaoBackup(leitura),
        async () => {
          setOcupadoBackup(true);
          try {
            await salvarBanco(leitura.dados);

            // Limpa preferencias locais caso a conta/cartao nao exista no backup restaurado
            const existeContaLocal = leitura.dados.contas_bancarias.some(
              (c) => c.sync_uuid === contaLocalUuid && !c.excluido_em,
            );
            if (contaLocalUuid && !existeContaLocal) {
              await setContaPrincipalLocalUuid("");
            }

            const existeCartaoLocal = leitura.dados.cartoes_credito.some(
              (ct) =>
                ct.sync_uuid === cartaoLocalUuid &&
                ct.ativo === 1 &&
                !ct.excluido_em,
            );
            if (cartaoLocalUuid && !existeCartaoLocal) {
              await setCartaoPrincipalLocalUuid("");
            }

            limparFormBanco();
            await carregar();

            avisar(
              "Backup restaurado!",
              `Dados restaurados com sucesso (${leitura.resumo.contas} contas, ${leitura.resumo.cartoes} cartões, ${leitura.resumo.lancamentos} lançamentos e ${leitura.resumo.comprasCartao} compras no cartão).`,
            );
          } catch (err: any) {
            avisar(
              "Erro ao restaurar",
              err?.message || "Não foi possível gravar o backup no aparelho.",
            );
          } finally {
            setOcupadoBackup(false);
          }
        },
      );
    } catch (e: any) {
      avisar(
        "Erro ao ler arquivo",
        e?.message || "Não foi possível abrir o arquivo de backup.",
      );
    }
  }

  async function handleExportarSql() {
    setOcupadoBackup(true);
    try {
      const dadosLocais = await lerBanco();
      const sqlContent = gerarScriptBackupSql(dadosLocais, usuarioSyncId || 1);

      const agora = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      const carimbo = `${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())}_${pad(agora.getHours())}-${pad(agora.getMinutes())}`;
      const nomeArquivo = `backup_financeiro_${carimbo}.sql`;

      if (Platform.OS === "web" && typeof document !== "undefined") {
        const blob = new Blob([sqlContent], {
          type: "application/sql;charset=utf-8;",
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", nomeArquivo);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        avisar("Backup gerado", `Arquivo ${nomeArquivo} baixado com sucesso.`);
        return;
      }

      const arquivo = new ExpoFile(Paths.cache, nomeArquivo);
      arquivo.write(sqlContent);

      const podeCompartilhar = await Sharing.isAvailableAsync();
      if (!podeCompartilhar) {
        avisar(
          "Backup salvo",
          `Arquivo salvo em: ${arquivo.uri}\n(Compartilhamento não disponível neste aparelho.)`,
        );
        return;
      }

      await Sharing.shareAsync(arquivo.uri, {
        mimeType: "text/plain",
        dialogTitle: "Exportar Backup SQL (.sql)",
        UTI: "public.plain-text",
      });
    } catch (e: any) {
      avisar(
        "Erro ao exportar SQL",
        e?.message || "Falha ao gerar o backup SQL.",
      );
    } finally {
      setOcupadoBackup(false);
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
    const [contaEf, cartaoEf] = await Promise.all([
      resolverContaPadraoAtual(),
      resolverCartaoPadraoAtual(),
    ]);
    setContaPadraoAtual(contaEf);
    setCartaoPadraoAtual(cartaoEf);
  }

  async function handleSelecionarCartaoLocal(uuid: string) {
    await setCartaoPrincipalLocalUuid(uuid);
    setCartaoLocalUuid(uuid);
    const cartaoEf = await resolverCartaoPadraoAtual();
    setCartaoPadraoAtual(cartaoEf);
  }

  function limparFormBanco() {
    setEditContaUuid(undefined);
    setBancoCodigo("");
    setBancoNome("");
    setBancoAgencia("");
    setBancoConta("");
    setBancoLimite("");
    setBancoSaldoInicial("");
    setBancoPadrao(false);
    setBancoUsuarioId(null);
    setBancoTitularNome(null);
  }

  function iniciarEdicaoBanco(c: ContaBancaria) {
    const podeEditarConta =
      ehAdmin || usuarioPodeOperar(c.usuario_id, usuarioSyncId);
    if (!podeEscrever || !podeEditarConta) return;

    setEditContaUuid(c.sync_uuid);
    setBancoCodigo(c.banco_codigo ?? "");
    setBancoNome(c.nome);
    setBancoAgencia(c.agencia ?? "");
    setBancoConta(c.conta_corrente ?? "");
    setBancoLimite(numeroParaMoedaInput(c.limite_cheque_especial, false));
    setBancoSaldoInicial(
      numeroParaMoedaInput(Number(c.saldo_inicial ?? 0), true),
    );
    setBancoPadrao(c.eh_padrao === 1);
    setBancoUsuarioId(c.usuario_id ?? null);
    setBancoTitularNome(c.titular_nome ?? null);
  }

  async function handleSalvarBanco() {
    if (!podeEscrever) return;
    try {
      await salvarContaBancaria({
        sync_uuid: editContaUuid,
        banco_codigo: bancoCodigo,
        nome: bancoNome,
        agencia: bancoAgencia,
        conta_corrente: bancoConta,
        limite_cheque_especial: parseMoedaInput(bancoLimite, false),
        saldo_inicial: parseMoedaInput(bancoSaldoInicial, true),
        eh_padrao: bancoPadrao ? 1 : 0,
        usuario_id: bancoUsuarioId,
        titular_nome: bancoTitularNome,
      });
      limparFormBanco();
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível salvar o banco.");
    }
  }

  async function handleExcluirBanco(c: ContaBancaria) {
    const podeEditarConta =
      ehAdmin || usuarioPodeOperar(c.usuario_id, usuarioSyncId);
    if (!podeEscrever || !podeEditarConta) return;

    const vinculos = await obterVinculosConta(c.sync_uuid);
    if (vinculos.total > 0) {
      avisar(
        "Exclusão não permitida",
        `Não é possível excluir o banco "${c.nome}" porque há registros vinculados (${descreverVinculosConta(vinculos)}).`,
      );
      return;
    }

    const detalhe = [
      c.banco_codigo ? `Cód. ${c.banco_codigo}` : "",
      c.agencia ? `Ag ${c.agencia}` : "",
      c.conta_corrente ? `CC ${c.conta_corrente}` : "",
    ]
      .filter(Boolean)
      .join(" / ");
    const rotulo = detalhe ? `${c.nome} (${detalhe})` : c.nome;

    confirmar(
      "Excluir conta bancária",
      `Tem certeza que deseja excluir "${rotulo}"?`,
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

  async function handleAbrirManual() {
    try {
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.open(URL_MANUAL, "_blank", "noopener,noreferrer");
        return;
      }
      await Linking.openURL(URL_MANUAL);
    } catch {
      avisar(
        "Erro",
        "Não foi possível abrir o Manual do Usuário neste aparelho.",
      );
    }
  }

  async function handleVerificarAtualizacao() {
    if (verificandoUpdate) return;
    setVerificandoUpdate(true);
    try {
      const res = await verificarAtualizacaoManual();
      if (res.status === "disponivel" && !res.podeAbrirLoja) {
        return;
      }
      if (Platform.OS === "web") {
        avisar(res.titulo, res.mensagem);
        return;
      }
      if (res.podeAbrirLoja) {
        Alert.alert(res.titulo, res.mensagem, [
          { text: "Fechar", style: "cancel" },
          {
            text: "Abrir Play Store",
            onPress: () => {
              void abrirPaginaPlayStore();
            },
          },
        ]);
      } else {
        Alert.alert(res.titulo, res.mensagem);
      }
    } finally {
      setVerificandoUpdate(false);
    }
  }

  const totalCheque = contas.reduce(
    (acc, c) => acc + c.limite_cheque_especial,
    0,
  );

  const textoVersaoRodape =
    Platform.OS === "android" && VERSION_CODE_ATUAL > 0
      ? `APP Financeiro v${VERSAO_APP_ATUAL} (build ${VERSION_CODE_ATUAL})`
      : `APP Financeiro v${VERSAO_APP_ATUAL}`;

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
                  Banco padrão ativo:{" "}
                  <Text style={styles.bold}>
                    {contaPadraoAtual?.nome || "Não definido"}
                  </Text>
                </Text>
                <Text style={styles.meta}>
                  Cartão padrão ativo:{" "}
                  <Text style={styles.bold}>
                    {cartaoPadraoAtual?.nome || "Não definido"}
                  </Text>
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

      {/* Preferências de Padrão neste Aparelho + Bancos e Cheque Especial */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardHeaderText}>Bancos e Cheque Especial</Text>
          <Text style={styles.totalBadge}>{brl(totalCheque)}</Text>
        </View>
        <View style={styles.cardBody}>
          {contas.length > 0 ? (
            <>
              <Text style={[styles.label, { marginTop: 0 }]}>
                Banco Padrão neste Aparelho
              </Text>
              <Text style={styles.helperText}>
                Define o banco usado no Resumo do Mês, Cheque Especial e
                pré-seleção de lançamentos. Em "Automático", segue o banco
                padrão do seu usuário no PC.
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
                  const bloqueado = !usuarioPodeOperar(
                    c.usuario_id,
                    usuarioSyncId,
                  );
                  return (
                    <Pressable
                      key={`loc-${c.sync_uuid}`}
                      disabled={bloqueado}
                      style={[
                        styles.timeoutChip,
                        sel && styles.timeoutChipAtivo,
                        bloqueado && styles.chipDesabilitado,
                      ]}
                      onPress={() => handleSelecionarContaLocal(c.sync_uuid)}
                      {...webTooltip(
                        bloqueado
                          ? `Particular de ${c.titular_nome || "outro usuário"}`
                          : undefined,
                      )}
                    >
                      <Text
                        style={[
                          styles.timeoutChipText,
                          sel && styles.timeoutChipTextAtivo,
                          bloqueado && styles.chipTextDesabilitado,
                        ]}
                      >
                        {`${bloqueado ? "🔒 " : ""}${c.nome}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          {cartoesAtivos.length > 0 ? (
            <>
              <Text style={[styles.label, { marginTop: 12 }]}>
                Cartão Padrão neste Aparelho
              </Text>
              <Text style={styles.helperText}>
                Pré-selecionado ao lançar novas compras. Em "Automático", segue
                o cartão padrão do seu usuário no PC.
              </Text>
              <View style={styles.timeoutGrid}>
                <Pressable
                  style={[
                    styles.timeoutChip,
                    cartaoLocalUuid === "" && styles.timeoutChipAtivo,
                  ]}
                  onPress={() => handleSelecionarCartaoLocal("")}
                >
                  <Text
                    style={[
                      styles.timeoutChipText,
                      cartaoLocalUuid === "" && styles.timeoutChipTextAtivo,
                    ]}
                  >
                    Automático
                  </Text>
                </Pressable>
                {cartoesAtivos.map((ct) => {
                  const sel = cartaoLocalUuid === ct.sync_uuid;
                  const bloqueado = !usuarioPodeOperar(
                    ct.usuario_id,
                    usuarioSyncId,
                  );
                  const sufixoFinal = ct.ultimos_4_digitos
                    ? ` (${ct.ultimos_4_digitos})`
                    : "";
                  return (
                    <Pressable
                      key={`loc-card-${ct.sync_uuid}`}
                      disabled={bloqueado}
                      style={[
                        styles.timeoutChip,
                        sel && styles.timeoutChipAtivo,
                        bloqueado && styles.chipDesabilitado,
                      ]}
                      onPress={() => handleSelecionarCartaoLocal(ct.sync_uuid)}
                      {...webTooltip(
                        bloqueado
                          ? `Particular de ${ct.titular_nome || "outro usuário"}`
                          : undefined,
                      )}
                    >
                      <Text
                        style={[
                          styles.timeoutChipText,
                          sel && styles.timeoutChipTextAtivo,
                          bloqueado && styles.chipTextDesabilitado,
                        ]}
                      >
                        {`${bloqueado ? "🔒 " : ""}${ct.nome}${sufixoFinal}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          {contas.length > 0 || cartoesAtivos.length > 0 ? (
            <View style={styles.divider} />
          ) : null}

          {podeEscrever ? (
            <>
              <View style={styles.row2}>
                <View style={{ flex: 0.8 }}>
                  <Text style={styles.label}>Cód. Banco</Text>
                  <TextInput
                    style={styles.input}
                    value={bancoCodigo}
                    onChangeText={(txt) =>
                      setBancoCodigo(
                        txt.replace(/[^0-9a-zA-Z]/g, "").slice(0, 10),
                      )
                    }
                    placeholder="Ex: 001, 341"
                    placeholderTextColor="#9ca3af"
                  />
                </View>
                <View style={{ flex: 1.7 }}>
                  <Text style={styles.label}>Nome do Banco</Text>
                  <TextInput
                    style={styles.input}
                    value={bancoNome}
                    onChangeText={setBancoNome}
                    placeholder="Ex: Banco do Brasil, Itaú..."
                    placeholderTextColor="#9ca3af"
                  />
                </View>
              </View>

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

              {usuarioSyncId > 0 ? (
                <>
                  <Text style={styles.label}>Titularidade da Conta</Text>
                  <View style={styles.timeoutGrid}>
                    <Pressable
                      style={[
                        styles.timeoutChip,
                        bancoUsuarioId === null && styles.chipAzulAtivo,
                      ]}
                      onPress={() => {
                        setBancoUsuarioId(null);
                        setBancoTitularNome(null);
                      }}
                    >
                      <Text
                        style={[
                          styles.timeoutChipText,
                          bancoUsuarioId === null &&
                            styles.timeoutChipTextAtivo,
                        ]}
                      >
                        Compartilhado / Empresa
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[
                        styles.timeoutChip,
                        bancoUsuarioId === usuarioSyncId &&
                          styles.chipAzulAtivo,
                      ]}
                      onPress={() => {
                        setBancoUsuarioId(usuarioSyncId);
                        setBancoTitularNome(usuarioNome || "Meu particular");
                      }}
                    >
                      <Text
                        style={[
                          styles.timeoutChipText,
                          bancoUsuarioId === usuarioSyncId &&
                            styles.timeoutChipTextAtivo,
                        ]}
                      >
                        {`Particular (${usuarioNome || "Meu"})`}
                      </Text>
                    </Pressable>
                    {bancoUsuarioId !== null &&
                    bancoUsuarioId !== usuarioSyncId ? (
                      <View style={[styles.timeoutChip, styles.chipAzulAtivo]}>
                        <Text
                          style={[
                            styles.timeoutChipText,
                            styles.timeoutChipTextAtivo,
                          ]}
                        >
                          {`Particular (${bancoTitularNome || `#${bancoUsuarioId}`})`}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </>
              ) : null}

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
                  {`${bancoPadrao ? "☑" : "☐"} Conta padrão global do sistema`}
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
            </>
          ) : (
            <View style={styles.bannerLeitura}>
              <Text style={styles.bannerLeituraText}>
                Perfil Visualizador — cadastro de contas somente leitura.
              </Text>
            </View>
          )}

          {contas.length === 0 ? (
            <Text style={styles.emptyText}>Nenhuma conta cadastrada.</Text>
          ) : (
            <View style={{ marginTop: 12 }}>
              {contas.map((c) => {
                const infoConta = [
                  c.banco_codigo ? `Cód: ${c.banco_codigo}` : "",
                  c.agencia ? `Ag: ${c.agencia}` : "",
                  c.conta_corrente ? `CC: ${c.conta_corrente}` : "",
                ]
                  .filter(Boolean)
                  .join(" • ");
                const ehPadraoRow = c.eh_padrao === 1;
                const podeEditarConta =
                  podeEscrever &&
                  (ehAdmin || usuarioPodeOperar(c.usuario_id, usuarioSyncId));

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
                          flexWrap: "wrap",
                          gap: 6,
                        }}
                      >
                        <Text style={styles.bold}>{c.nome}</Text>
                        {ehPadraoRow ? (
                          <View style={styles.badgePadrao}>
                            <Text style={styles.badgePadraoText}>
                              Padrão Global
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      {infoConta ? (
                        <Text style={styles.metaConta}>{infoConta}</Text>
                      ) : null}
                      <Text style={styles.meta}>
                        {`Titular: ${
                          c.usuario_id
                            ? c.titular_nome || `Usuário #${c.usuario_id}`
                            : "Compartilhado / Empresa"
                        }`}
                      </Text>
                      <Text style={styles.meta}>
                        {`Saldo ini.: ${brl(Number(c.saldo_inicial ?? 0))} • Limite: ${brl(c.limite_cheque_especial)}`}
                      </Text>
                    </View>
                    {podeEditarConta ? (
                      <View style={styles.bancoActions}>
                        <Pressable onPress={() => iniciarEdicaoBanco(c)}>
                          <Text style={styles.linkEdit}>Editar</Text>
                        </Pressable>
                        {!ehPadraoRow ? (
                          <Pressable onPress={() => void handleExcluirBanco(c)}>
                            <Text style={styles.linkDel}>Excluir</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ) : podeEscrever && c.usuario_id ? (
                      <View style={styles.badgeBloqueado}>
                        <Text style={styles.badgeBloqueadoText}>
                          {`🔒 ${c.titular_nome || "Particular"}`}
                        </Text>
                      </View>
                    ) : null}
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
                  {`Desbloquear com ${statusBio.rotulo}`}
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

      {/* Backup e Restauração */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardHeaderText}>Backup e Restauração</Text>
        </View>
        <View style={styles.cardBody}>
          <Text style={[styles.helperText, { marginTop: 0 }]}>
            O arquivo JSON permite fazer backup e restaurar seus dados entre
            celulares ou trocar cópias com o Sistema Web PHP sem precisar de
            Wi-Fi.
          </Text>

          <View style={styles.btnBackupRow}>
            <Pressable
              style={[
                styles.btnBackupExport,
                ocupadoBackup && styles.btnDisabled,
              ]}
              onPress={handleExportarJson}
              disabled={ocupadoBackup}
            >
              {ocupadoBackup ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <Ionicons
                    name="cloud-download-outline"
                    size={16}
                    color="#fff"
                  />
                  <Text style={styles.btnPrimText}>Exportar (.json)</Text>
                </>
              )}
            </Pressable>

            <Pressable
              style={[
                styles.btnBackupImport,
                (!podeEscrever || ocupadoBackup) && styles.btnDisabled,
              ]}
              onPress={handleRestaurarJson}
              disabled={!podeEscrever || ocupadoBackup}
            >
              <Ionicons name="cloud-upload-outline" size={16} color="#b45309" />
              <Text style={styles.btnOutlineWarnText}>Restaurar (.json)</Text>
            </Pressable>
          </View>

          <View style={styles.divider} />

          <Text style={[styles.helperText, { marginTop: 0 }]}>
            Recuperação direta de banco de dados (MySQL / HeidiSQL):
          </Text>
          <Pressable
            style={[styles.btnBackupSql, ocupadoBackup && styles.btnDisabled]}
            onPress={handleExportarSql}
            disabled={ocupadoBackup}
          >
            <Ionicons name="server-outline" size={16} color="#374151" />
            <Text style={styles.btnSecText}>Exportar Backup SQL (.sql)</Text>
          </Pressable>
        </View>
      </View>

      {/* Ajuda, Manual e Atualizações */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardHeaderText}>
            Ajuda, Manual e Atualizações
          </Text>
        </View>
        <View style={styles.cardBody}>
          <Text style={[styles.helperText, { marginTop: 0 }]}>
            Consulte o passo a passo completo do sistema Web, do Aplicativo e da
            sincronização Wi-Fi.
          </Text>
          <Pressable style={styles.btnManual} onPress={handleAbrirManual}>
            <Ionicons name="book-outline" size={16} color="#fff" />
            <Text style={styles.btnManualText}>
              Abrir Manual do Usuário (PDF)
            </Text>
          </Pressable>

          <View style={styles.divider} />

          <Text style={[styles.helperText, { marginTop: 0 }]}>
            Consulte a Google Play Store para verificar novas versões ou
            diagnosticar a atualização automática.
          </Text>
          <Pressable
            style={[
              styles.btnVerificarUpdate,
              verificandoUpdate && styles.btnDisabled,
            ]}
            onPress={handleVerificarAtualizacao}
            disabled={verificandoUpdate}
          >
            {verificandoUpdate ? (
              <ActivityIndicator color="#1f2937" size="small" />
            ) : (
              <>
                <Ionicons
                  name="refresh-circle-outline"
                  size={17}
                  color="#1f2937"
                />
                <Text style={styles.btnVerificarUpdateText}>
                  Verificar atualizações (Play Store)
                </Text>
              </>
            )}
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

      <Text style={styles.versaoRodape}>{textoVersaoRodape}</Text>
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
  bannerLeitura: {
    backgroundColor: "#cff4fc",
    borderWidth: 1,
    borderColor: "#9eeaf9",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  bannerLeituraText: {
    color: "#055160",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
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
  badgeBloqueado: {
    backgroundColor: "#f3f4f6",
    borderWidth: 1,
    borderColor: "#d1d5db",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeBloqueadoText: { fontSize: 10, fontWeight: "600", color: "#6b7280" },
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
  chipAzulAtivo: {
    backgroundColor: "#0d6efd",
    borderColor: "#0d6efd",
  },
  chipDesabilitado: {
    backgroundColor: "#f3f4f6",
    borderColor: "#e5e7eb",
    opacity: 0.65,
  },
  timeoutChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#374151",
  },
  timeoutChipTextAtivo: {
    color: "#fff",
  },
  chipTextDesabilitado: {
    color: "#9ca3af",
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
  btnBackupRow: { flexDirection: "row", gap: 8 },
  btnBackupExport: {
    flex: 1,
    backgroundColor: "#198754",
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  btnBackupImport: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#d97706",
    backgroundColor: "#fffbeb",
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  btnBackupSql: {
    backgroundColor: "#e5e7eb",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  btnDisabled: { opacity: 0.55 },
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
  btnManual: {
    backgroundColor: "#0d6efd",
    paddingVertical: 10,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  btnManualText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  btnVerificarUpdate: {
    backgroundColor: "#f3f4f6",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    paddingVertical: 10,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  btnVerificarUpdateText: {
    color: "#1f2937",
    fontWeight: "700",
    fontSize: 13,
  },
  btnBloquear: {
    backgroundColor: "#dc3545",
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 4,
  },
  btnBloquearText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  versaoRodape: {
    textAlign: "center",
    fontSize: 11,
    color: "#9ca3af",
    marginTop: 12,
  },
});
