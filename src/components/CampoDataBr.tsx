// src/components/CampoDataBr.tsx

import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import { NOMES_MESES } from "../services/calendarioHelper";
import { brParaIso, formatarDataEntrada, isoParaBr } from "../utils/mascaras";
import { webTooltip } from "../utils/tooltip";

interface CampoDataBrProps {
  value: string; // formato dd/mm/aaaa (ou vazio)
  onChangeText: (br: string) => void;
  placeholder?: string;
  editable?: boolean;
  style?: StyleProp<ViewStyle>;
}

const DIAS_SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];

export function CampoDataBr({
  value,
  onChangeText,
  placeholder = "dd/mm/aaaa",
  editable = true,
  style,
}: CampoDataBrProps) {
  const [modalAberto, setModalAberto] = useState(false);

  const hoje = new Date();
  const [anoVis, setAnoVis] = useState(hoje.getFullYear());
  const [mesVis, setMesVis] = useState(hoje.getMonth()); // 0..11

  const isoSelecionado = useMemo(() => brParaIso(value), [value]);

  function abrirCalendario() {
    if (!editable) return;
    if (isoSelecionado) {
      const [y, m] = isoSelecionado.split("-").map(Number);
      setAnoVis(y);
      setMesVis(m - 1);
    } else {
      const agora = new Date();
      setAnoVis(agora.getFullYear());
      setMesVis(agora.getMonth());
    }
    setModalAberto(true);
  }

  function mudarMes(delta: number) {
    const dt = new Date(anoVis, mesVis + delta, 1);
    setAnoVis(dt.getFullYear());
    setMesVis(dt.getMonth());
  }

  function selecionarDia(dia: number) {
    const iso = `${anoVis}-${String(mesVis + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
    onChangeText(isoParaBr(iso));
    setModalAberto(false);
  }

  function selecionarHoje() {
    const dt = new Date();
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    onChangeText(isoParaBr(iso));
    setModalAberto(false);
  }

  const celulasMes = useMemo(() => {
    const primeiroDiaSemana = new Date(anoVis, mesVis, 1).getDay();
    const ultimoDia = new Date(anoVis, mesVis + 1, 0).getDate();
    const lista: (number | null)[] = [];
    for (let i = 0; i < primeiroDiaSemana; i++) lista.push(null);
    for (let d = 1; d <= ultimoDia; d++) lista.push(d);
    while (lista.length % 7 !== 0) lista.push(null);
    return lista;
  }, [anoVis, mesVis]);

  const hojeIsoStr = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;

  return (
    <View style={[styles.container, style]}>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={(txt) => onChangeText(formatarDataEntrada(txt))}
        placeholder={placeholder}
        placeholderTextColor="#9ca3af"
        keyboardType="number-pad"
        maxLength={10}
        editable={editable}
      />
      <Pressable
        style={styles.btnCal}
        onPress={abrirCalendario}
        disabled={!editable}
        accessibilityLabel="Escolher data no calendário"
        {...webTooltip("Escolher data no calendário")}
      >
        <Ionicons name="calendar-outline" size={18} color="#374151" />
      </Pressable>

      <Modal
        visible={modalAberto}
        transparent
        animationType="fade"
        onRequestClose={() => setModalAberto(false)}
      >
        <View style={styles.overlay}>
          <View style={styles.card}>
            <View style={styles.headerCal}>
              <Pressable
                style={styles.navBtn}
                onPress={() => mudarMes(-1)}
                {...webTooltip("Mês anterior")}
              >
                <Text style={styles.navTxt}>«</Text>
              </Pressable>
              <Text style={styles.tituloMes}>
                {NOMES_MESES[mesVis]} / {anoVis}
              </Text>
              <Pressable
                style={styles.navBtn}
                onPress={() => mudarMes(1)}
                {...webTooltip("Próximo mês")}
              >
                <Text style={styles.navTxt}>»</Text>
              </Pressable>
            </View>

            <View style={styles.semanaRow}>
              {DIAS_SEMANA.map((d, idx) => (
                <Text key={idx} style={styles.semanaTxt}>
                  {d}
                </Text>
              ))}
            </View>

            <View style={styles.grade}>
              {celulasMes.map((dia, idx) => {
                if (dia === null) {
                  return <View key={idx} style={styles.celula} />;
                }
                const isoCell = `${anoVis}-${String(mesVis + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
                const selecionado = isoSelecionado === isoCell;
                const ehHoje = hojeIsoStr === isoCell;

                return (
                  <TouchableOpacity
                    key={idx}
                    style={[
                      styles.celula,
                      ehHoje && styles.celulaHoje,
                      selecionado && styles.celulaSel,
                    ]}
                    onPress={() => selecionarDia(dia)}
                  >
                    <Text
                      style={[
                        styles.diaTxt,
                        ehHoje && styles.diaHojeTxt,
                        selecionado && styles.diaSelTxt,
                      ]}
                    >
                      {dia}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.rodape}>
              <TouchableOpacity style={styles.btnAcao} onPress={selecionarHoje}>
                <Text style={styles.btnHojeTxt}>Hoje</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.btnAcao}
                onPress={() => {
                  onChangeText("");
                  setModalAberto(false);
                }}
              >
                <Text style={styles.btnLimparTxt}>Limpar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.btnAcao}
                onPress={() => setModalAberto(false)}
              >
                <Text style={styles.btnFecharTxt}>Fechar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    backgroundColor: "#fff",
    overflow: "hidden",
  },
  input: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: "#111827",
  },
  btnCal: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderLeftWidth: 1,
    borderLeftColor: "#e5e7eb",
    backgroundColor: "#f8fafc",
    justifyContent: "center",
    alignItems: "center",
  },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  card: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 14,
  },
  headerCal: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  navBtn: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "#f1f5f9",
  },
  navTxt: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
  },
  tituloMes: {
    fontSize: 15,
    fontWeight: "700",
    color: "#111827",
  },
  semanaRow: {
    flexDirection: "row",
    marginBottom: 4,
  },
  semanaTxt: {
    width: "14.285%",
    textAlign: "center",
    fontSize: 12,
    fontWeight: "700",
    color: "#6b7280",
  },
  grade: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  celula: {
    width: "14.285%",
    aspectRatio: 1,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 8,
  },
  celulaHoje: {
    borderWidth: 1,
    borderColor: "#0d6efd",
  },
  celulaSel: {
    backgroundColor: "#0d6efd",
  },
  diaTxt: {
    fontSize: 13,
    color: "#111827",
  },
  diaHojeTxt: {
    color: "#0d6efd",
    fontWeight: "700",
  },
  diaSelTxt: {
    color: "#fff",
    fontWeight: "700",
  },
  rodape: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#e5e7eb",
  },
  btnAcao: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  btnHojeTxt: {
    color: "#0d6efd",
    fontWeight: "700",
    fontSize: 13,
  },
  btnLimparTxt: {
    color: "#dc2626",
    fontWeight: "600",
    fontSize: 13,
  },
  btnFecharTxt: {
    color: "#374151",
    fontWeight: "600",
    fontSize: 13,
  },
});
