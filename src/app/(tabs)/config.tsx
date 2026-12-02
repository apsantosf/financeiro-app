import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  ContaBancaria,
  getConfig,
  lerBanco,
  setConfig,
} from "../../database/db";
import { alterarSenha, marcarDesbloqueado } from "../../services/authService";
import {
  excluirContaBancaria,
  listarContasBancarias,
  salvarContaBancaria,
} from "../../services/financeiroService";
import { avisar, brl, confirmar, parseValorBR } from "../../utils/ui";

export default function TelaConfig() {
  const router = useRouter();
  const [urlPc, setUrlPc] = useState("");
  const [tokenSync, setTokenSync] = useState("");
  const [ultimoSync, setUltimoSync] = useState("Nunca sincronizado");
  const [pendentes, setPendentes] = useState(0);

  // Bancos e Cheque Especial
  const [contas, setContas] = useState<ContaBancaria[]>([]);
  const [editContaUuid, setEditContaUuid] = useState<string | undefined>(
    undefined,
  );
  const [bancoNome, setBancoNome] = useState("");
  const [bancoAgencia, setBancoAgencia] = useState("");
  const [bancoConta, setBancoConta] = useState("");
  const [bancoLimite, setBancoLimite] = useState("");

  // Senha única
  const [senhaAtual, setSenhaAtual] = useState("");
  const [novaSenha, setNovaSenha] = useState("");

  const carregar = useCallback(async () => {
    const [u, t, ult, listaContas, banco] = await Promise.all([
      getConfig("pc_url", "http://192.168.0.72:8000"),
      getConfig("sync_token", "fin_sync_2026"),
      getConfig("ultimo_sync", "Nunca sincronizado"),
      listarContasBancarias(),
      lerBanco(),
    ]);
    setUrlPc(u);
    setTokenSync(t);
    setUltimoSync(ult);
    setContas(listaContas);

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

  async function handleSalvarRede() {
    await setConfig("pc_url", urlPc.trim().replace(/\/+$/, ""));
    await setConfig("sync_token", tokenSync.trim());
    avisar("Salvo", "Configurações do servidor PC atualizadas.");
  }

  function handleSincronizar() {
    avisar(
      "Próxima Etapa",
      "O motor de sincronização bidirecional (PHP + App) será ligado agora na Etapa 3.",
    );
  }

  function limparFormBanco() {
    setEditContaUuid(undefined);
    setBancoNome("");
    setBancoAgencia("");
    setBancoConta("");
    setBancoLimite("");
  }

  function iniciarEdicaoBanco(c: ContaBancaria) {
    setEditContaUuid(c.sync_uuid);
    setBancoNome(c.nome);
    setBancoAgencia(c.agencia ?? "");
    setBancoConta(c.conta_corrente ?? "");
    setBancoLimite(c.limite_cheque_especial.toFixed(2).replace(".", ","));
  }

  async function handleSalvarBanco() {
    try {
      await salvarContaBancaria({
        sync_uuid: editContaUuid,
        nome: bancoNome,
        agencia: bancoAgencia,
        conta_corrente: bancoConta,
        limite_cheque_especial: parseValorBR(bancoLimite),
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
        await excluirContaBancaria(c.sync_uuid);
        if (editContaUuid === c.sync_uuid) limparFormBanco();
        await carregar();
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

  const totalCheque = contas.reduce(
    (acc, c) => acc + c.limite_cheque_especial,
    0,
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {/* Sincronização PC <-> Android */}
      <View style={styles.card}>
        <View style={[styles.cardHeader, { backgroundColor: "#1f2937" }]}>
          <Text style={styles.cardHeaderWhite}>
            Sincronização com o PC (Wi-Fi)
          </Text>
        </View>
        <View style={styles.cardBody}>
          <Text style={styles.meta}>
            Última sincronização: <Text style={styles.bold}>{ultimoSync}</Text>
          </Text>
          <Text style={styles.meta}>
            Registros pendentes de envio:{" "}
            <Text style={styles.bold}>{pendentes}</Text>
          </Text>

          <Text style={styles.label}>Endereço do Servidor PHP no PC</Text>
          <TextInput
            style={styles.input}
            value={urlPc}
            onChangeText={setUrlPc}
            autoCapitalize="none"
            placeholder="http://192.168.0.72:8000"
          />

          <Text style={styles.label}>Chave de Sincronização (Token)</Text>
          <TextInput
            style={styles.input}
            value={tokenSync}
            onChangeText={setTokenSync}
            autoCapitalize="none"
          />

          <View style={styles.btnRow}>
            <Pressable style={styles.btnSec} onPress={handleSalvarRede}>
              <Text style={styles.btnSecText}>Salvar Rede</Text>
            </Pressable>
            <Pressable style={styles.btnPrim} onPress={handleSincronizar}>
              <Text style={styles.btnPrimText}>Sincronizar Agora</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Contas Bancárias e Cheque Especial */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardHeaderText}>Bancos e Cheque Especial</Text>
          <Text style={styles.totalBadge}>{brl(totalCheque)}</Text>
        </View>
        <View style={styles.cardBody}>
          <Text style={styles.label}>Nome do Banco</Text>
          <TextInput
            style={styles.input}
            value={bancoNome}
            onChangeText={setBancoNome}
            placeholder="Ex: Banco do Brasil, Itaú..."
          />

          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Agência</Text>
              <TextInput
                style={styles.input}
                value={bancoAgencia}
                onChangeText={setBancoAgencia}
                placeholder="Ex: 1234-5"
              />
            </View>
            <View style={{ flex: 1.3 }}>
              <Text style={styles.label}>Conta Corrente</Text>
              <TextInput
                style={styles.input}
                value={bancoConta}
                onChangeText={setBancoConta}
                placeholder="Ex: 56789-0"
              />
            </View>
          </View>

          <Text style={styles.label}>Limite Cheque Especial (R$)</Text>
          <TextInput
            style={styles.input}
            value={bancoLimite}
            onChangeText={setBancoLimite}
            keyboardType="decimal-pad"
            placeholder="Ex: 2000,00"
          />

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

                return (
                  <View key={c.sync_uuid} style={styles.bancoRow}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.bold}>{c.nome}</Text>
                      {infoConta ? (
                        <Text style={styles.metaConta}>{infoConta}</Text>
                      ) : null}
                      <Text style={styles.meta}>
                        Limite: {brl(c.limite_cheque_especial)}
                      </Text>
                    </View>
                    <View style={styles.bancoActions}>
                      <Pressable onPress={() => iniciarEdicaoBanco(c)}>
                        <Text style={styles.linkEdit}>Editar</Text>
                      </Pressable>
                      <Pressable onPress={() => handleExcluirBanco(c)}>
                        <Text style={styles.linkDel}>Excluir</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </View>

      {/* Senha Única */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardHeaderText}>Segurança (Senha Única)</Text>
        </View>
        <View style={styles.cardBody}>
          <Text style={styles.label}>Senha Atual</Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            value={senhaAtual}
            onChangeText={setSenhaAtual}
          />
          <Text style={styles.label}>Nova Senha (mín. 4 caracteres)</Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            value={novaSenha}
            onChangeText={setNovaSenha}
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
  totalBadge: { fontWeight: "700", fontSize: 13, color: "#198754" },
  cardBody: { padding: 12 },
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
  input: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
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
  bancoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    borderTopWidth: 1,
    borderColor: "#f3f4f6",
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
