// src/components/GraficosSvg.tsx

import { useState } from "react";
import {
    GestureResponderEvent,
    LayoutChangeEvent,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";
import Svg, {
    Circle,
    G,
    Line,
    Path,
    Rect,
    Text as SvgText,
} from "react-native-svg";
import {
    FatiaGrafico,
    ItemRankingDespesa,
    PontoEvolucaoMensal,
    SaudeMesGrafico,
} from "../services/graficosService";
import { webTooltip } from "../utils/tooltip";
import { brl } from "../utils/ui";

function formatarPct(valor: number): string {
  return `${valor.toFixed(1).replace(".", ",")}%`;
}

function brlComSinal(valor: number): string {
  if (Math.abs(valor) < 0.005) return brl(0);
  return valor > 0 ? `+${brl(valor)}` : `-${brl(Math.abs(valor))}`;
}

function abreviarMoedaEixo(valor: number): string {
  if (valor >= 1_000_000) {
    return `${(valor / 1_000_000).toFixed(1).replace(".", ",")}M`;
  }
  if (valor >= 1_000) {
    const k = valor / 1_000;
    const str =
      k >= 10 ? Math.round(k).toString() : k.toFixed(1).replace(".", ",");
    return `${str}k`;
  }
  return String(Math.round(valor));
}

function polarParaCartesiano(
  cx: number,
  cy: number,
  raio: number,
  anguloGraus: number,
): { x: number; y: number } {
  const rad = ((anguloGraus - 90) * Math.PI) / 180;
  return {
    x: cx + raio * Math.cos(rad),
    y: cy + raio * Math.sin(rad),
  };
}

function construirArcoSvg(
  cx: number,
  cy: number,
  raio: number,
  anguloInicio: number,
  anguloFim: number,
): string {
  const inicio = polarParaCartesiano(cx, cy, raio, anguloInicio);
  const fim = polarParaCartesiano(cx, cy, raio, anguloFim);
  const arcoGrande = anguloFim - anguloInicio > 180 ? 1 : 0;
  return `M ${inicio.x.toFixed(2)} ${inicio.y.toFixed(2)} A ${raio} ${raio} 0 ${arcoGrande} 1 ${fim.x.toFixed(2)} ${fim.y.toFixed(2)}`;
}

function obterCoordenadasToque(
  e: GestureResponderEvent,
): { x: number; y: number } | null {
  if (Platform.OS === "web") {
    const target = e.currentTarget as unknown as {
      getBoundingClientRect?: () => { left: number; top: number };
    };
    const ne = e.nativeEvent as unknown as {
      clientX?: number;
      clientY?: number;
      offsetX?: number;
      offsetY?: number;
    };
    if (
      target &&
      typeof target.getBoundingClientRect === "function" &&
      typeof ne.clientX === "number" &&
      typeof ne.clientY === "number"
    ) {
      const rect = target.getBoundingClientRect();
      return {
        x: ne.clientX - rect.left,
        y: ne.clientY - rect.top,
      };
    }
    if (typeof ne.offsetX === "number" && typeof ne.offsetY === "number") {
      return { x: ne.offsetX, y: ne.offsetY };
    }
    return null;
  }

  const { locationX, locationY } = e.nativeEvent;
  if (typeof locationX === "number" && typeof locationY === "number") {
    return { x: locationX, y: locationY };
  }
  return null;
}

// ---------------------------------------------------------------------------
// 1. Barra de Comprometimento da Renda & Execução do Mês
// ---------------------------------------------------------------------------

export function BarraComprometimento({ saude }: { saude: SaudeMesGrafico }) {
  const pctBarra = Math.max(0, Math.min(100, saude.percentualComprometido));
  const corComprometimento =
    saude.percentualComprometido > 95
      ? "#dc3545"
      : saude.percentualComprometido > 75
        ? "#d97706"
        : "#198754";

  const statusTexto =
    saude.receitasTotal <= 0 && saude.despesasTotal <= 0
      ? "Sem movimentação no mês"
      : saude.receitasTotal <= 0
        ? "Sem receitas lançadas no mês"
        : saude.percentualComprometido > 100
          ? `Atenção: despesas superam receitas (${formatarPct(saude.percentualComprometido)})`
          : saude.percentualComprometido > 80
            ? `Atenção: ${formatarPct(saude.percentualComprometido)} da receita comprometida`
            : `Saudável: ${formatarPct(saude.percentualComprometido)} da receita comprometida`;

  const totalDesp = Math.max(0, saude.despesasTotal);
  const pctPago =
    totalDesp > 0
      ? Math.max(0, Math.min(100, (saude.despesasPagas / totalDesp) * 100))
      : 0;
  const pctAgend =
    totalDesp > 0
      ? Math.max(
          0,
          Math.min(100 - pctPago, (saude.despesasAgendadas / totalDesp) * 100),
        )
      : 0;
  const pctPend = Math.max(0, 100 - pctPago - pctAgend);

  return (
    <View>
      <View style={styles.linhaHeader}>
        <Text style={styles.subTitulo}>Comprometimento da Renda</Text>
        <Text style={[styles.pctDestaque, { color: corComprometimento }]}>
          {formatarPct(saude.percentualComprometido)}
        </Text>
      </View>

      <View style={styles.trilhaBarra}>
        <View
          style={[
            styles.preenchimentoBarra,
            {
              width: `${pctBarra}%`,
              backgroundColor: corComprometimento,
            },
          ]}
        />
      </View>
      <Text style={[styles.legendaStatus, { color: corComprometimento }]}>
        {statusTexto}
      </Text>

      {/* KPIs principais (mesmos nomes e valores da aba Resumo) */}
      <View style={styles.kpiGrid}>
        <View style={[styles.kpiBox, { borderLeftColor: "#198754" }]}>
          <Text style={styles.kpiLabel}>Receitas (Total)</Text>
          <Text style={[styles.kpiValor, styles.pos]}>
            {brl(saude.receitasTotal)}
          </Text>
        </View>
        <View style={[styles.kpiBox, { borderLeftColor: "#dc3545" }]}>
          <Text style={styles.kpiLabel}>Despesas (Total)</Text>
          <Text style={[styles.kpiValor, styles.neg]}>
            {brl(saude.despesasTotal)}
          </Text>
        </View>
      </View>

      <View style={[styles.kpiGrid, { marginTop: 8 }]}>
        <View style={[styles.kpiBox, { borderLeftColor: "#0d6efd" }]}>
          <Text style={styles.kpiLabel}>Total Geral (Projetado)</Text>
          <Text
            style={[
              styles.kpiValor,
              saude.totalGeralProjetado < 0 ? styles.neg : styles.pos,
            ]}
          >
            {brl(saude.totalGeralProjetado)}
          </Text>
        </View>
        <View
          style={[
            styles.kpiBox,
            styles.kpiBoxReal,
            { borderLeftColor: "#0dcaf0" },
          ]}
        >
          <Text style={styles.kpiLabel}>Saldo Real (PG)</Text>
          <Text
            style={[
              styles.kpiValor,
              saude.saldoReal < 0 ? styles.neg : styles.pos,
            ]}
          >
            {brl(saude.saldoReal)}
          </Text>
        </View>
      </View>

      {/* Composição do projetado: Saldo Mês Anterior + Resultado do Mês */}
      <View style={styles.resumoPonteBox}>
        <View style={styles.resumoPonteLinha}>
          <Text style={styles.resumoPonteLabel}>Saldo Mês Anterior</Text>
          <Text
            style={[
              styles.resumoPonteValor,
              saude.saldoAnterior < 0 ? styles.neg : styles.pos,
            ]}
          >
            {brl(saude.saldoAnterior)}
          </Text>
        </View>
        <View style={styles.resumoPonteLinha}>
          <Text style={styles.resumoPonteLabel}>
            Resultado do Mês (Rec − Desp)
          </Text>
          <Text
            style={[
              styles.resumoPonteValor,
              saude.resultadoMes < 0 ? styles.neg : styles.pos,
            ]}
          >
            {brlComSinal(saude.resultadoMes)}
          </Text>
        </View>
        {Math.abs(saude.transfLiquido) > 0.001 ? (
          <View style={styles.resumoPonteLinha}>
            <Text style={[styles.resumoPonteLabel, { color: "#0d6efd" }]}>
              Transferências (Líq.)
            </Text>
            <Text
              style={[
                styles.resumoPonteValor,
                saude.transfLiquido < 0 ? styles.neg : styles.pos,
              ]}
            >
              {brlComSinal(saude.transfLiquido)}
            </Text>
          </View>
        ) : null}
      </View>

      {totalDesp > 0 ? (
        <View style={styles.execucaoWrap}>
          <View style={styles.linhaHeader}>
            <Text style={styles.subTitulo}>Execução das Despesas</Text>
            <Text style={styles.pctSecundario}>
              {`${formatarPct(saude.percentualPagoDespesas)} pago`}
            </Text>
          </View>

          <View style={styles.barraEmpilhada}>
            {pctPago > 0 ? (
              <View
                style={[
                  styles.segmentoEmpilhado,
                  { width: `${pctPago}%`, backgroundColor: "#198754" },
                ]}
              />
            ) : null}
            {pctAgend > 0 ? (
              <View
                style={[
                  styles.segmentoEmpilhado,
                  { width: `${pctAgend}%`, backgroundColor: "#ffc107" },
                ]}
              />
            ) : null}
            {pctPend > 0 ? (
              <View
                style={[
                  styles.segmentoEmpilhado,
                  { width: `${pctPend}%`, backgroundColor: "#9ca3af" },
                ]}
              />
            ) : null}
          </View>

          <View style={styles.legendaEmpilhadaRow}>
            <View style={styles.legendaMini}>
              <View
                style={[styles.pontoMini, { backgroundColor: "#198754" }]}
              />
              <Text style={styles.legendaMiniTxt}>
                {`Pago: ${brl(saude.despesasPagas)}`}
              </Text>
            </View>
            <View style={styles.legendaMini}>
              <View
                style={[styles.pontoMini, { backgroundColor: "#ffc107" }]}
              />
              <Text style={styles.legendaMiniTxt}>
                {`Agend.: ${brl(saude.despesasAgendadas)}`}
              </Text>
            </View>
            <View style={styles.legendaMini}>
              <View
                style={[styles.pontoMini, { backgroundColor: "#9ca3af" }]}
              />
              <Text style={styles.legendaMiniTxt}>
                {`Pend.: ${brl(saude.despesasPendentes)}`}
              </Text>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// 2. Gráfico de Rosca Interativo (Composição das Despesas)
// ---------------------------------------------------------------------------

export function GraficoRosca({
  fatias,
  tituloTotal = "Total Despesas",
}: {
  fatias: FatiaGrafico[];
  tituloTotal?: string;
}) {
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);

  const total = fatias.reduce((acc, f) => acc + f.valor, 0);
  if (fatias.length === 0 || total <= 0) {
    return (
      <Text style={styles.emptyText}>
        Nenhuma despesa registrada neste período para o filtro selecionado.
      </Text>
    );
  }

  const selecionada = fatias.find((f) => f.id === selecionadaId) ?? null;

  const tamanho = 196;
  const cx = tamanho / 2;
  const cy = tamanho / 2;
  const raio = 72;
  const espessura = 26;

  let anguloAtual = 0;
  const segmentos = fatias.map((fatia) => {
    const fracao = fatia.valor / total;
    const varredura = fracao * 360;
    const inicio = anguloAtual;
    const fim = anguloAtual + varredura;
    anguloAtual = fim;
    return { fatia, inicio, fim, varredura };
  });

  function alternarSelecao(id: string) {
    setSelecionadaId((atual) => (atual === id ? null : id));
  }

  function handleToqueRosca(e: GestureResponderEvent) {
    const pt = obterCoordenadasToque(e);
    if (!pt) return;

    const dx = pt.x - cx;
    const dy = pt.y - cy;
    const dist = Math.hypot(dx, dy);
    const raioInterno = raio - espessura / 2 - 4;
    const raioExterno = raio + espessura / 2 + 8;

    if (dist < raioInterno) {
      setSelecionadaId(null);
      return;
    }
    if (dist > raioExterno) return;

    const angulo = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;
    const alvo = segmentos.find(
      (seg) => angulo >= seg.inicio && angulo <= seg.fim,
    );
    if (alvo) {
      alternarSelecao(alvo.fatia.id);
    }
  }

  return (
    <View style={styles.roscaContainer}>
      <Pressable
        style={[styles.roscaSvgWrap, { width: tamanho, height: tamanho }]}
        onPress={handleToqueRosca}
        {...webTooltip(
          "Toque em uma fatia para detalhar ou no centro para ver o total",
        )}
      >
        <View pointerEvents="none">
          <Svg
            width={tamanho}
            height={tamanho}
            viewBox={`0 0 ${tamanho} ${tamanho}`}
          >
            <Circle
              cx={cx}
              cy={cy}
              r={raio}
              fill="none"
              stroke="#e5e7eb"
              strokeWidth={espessura}
            />

            {segmentos.map(({ fatia, inicio, fim, varredura }) => {
              const estaSelecionada = selecionada?.id === fatia.id;
              const opacidade = selecionada && !estaSelecionada ? 0.35 : 1;
              const larguraTraco = estaSelecionada ? espessura + 5 : espessura;

              if (varredura >= 359.5) {
                return (
                  <Circle
                    key={fatia.id}
                    cx={cx}
                    cy={cy}
                    r={raio}
                    fill="none"
                    stroke={fatia.cor}
                    strokeWidth={larguraTraco}
                    opacity={opacidade}
                  />
                );
              }

              const gap = fatias.length > 1 && varredura > 4 ? 1.2 : 0;
              const d = construirArcoSvg(
                cx,
                cy,
                raio,
                inicio + gap / 2,
                fim - gap / 2,
              );

              return (
                <Path
                  key={fatia.id}
                  d={d}
                  fill="none"
                  stroke={fatia.cor}
                  strokeWidth={larguraTraco}
                  opacity={opacidade}
                />
              );
            })}
          </Svg>
        </View>

        <View style={styles.roscaCentro} pointerEvents="none">
          <Text style={styles.roscaCentroLabel} numberOfLines={2}>
            {selecionada ? selecionada.label : tituloTotal}
          </Text>
          <Text style={styles.roscaCentroValor} numberOfLines={1}>
            {brl(selecionada ? selecionada.valor : total)}
          </Text>
          {selecionada ? (
            <Text style={[styles.roscaCentroPct, { color: selecionada.cor }]}>
              {formatarPct(selecionada.percentual)}
            </Text>
          ) : (
            <Text style={styles.roscaCentroDica}>Toque p/ detalhar</Text>
          )}
        </View>
      </Pressable>

      <View style={styles.legendaLista}>
        {fatias.map((f) => {
          const ativa = selecionada?.id === f.id;
          return (
            <Pressable
              key={f.id}
              style={[styles.legendaRow, ativa && styles.legendaRowAtiva]}
              onPress={() => alternarSelecao(f.id)}
              {...webTooltip(
                `Destacar ${f.label} (${formatarPct(f.percentual)})`,
              )}
            >
              <View style={styles.legendaEsquerda}>
                <View style={[styles.legendaCor, { backgroundColor: f.cor }]} />
                <Text style={styles.legendaLabel} numberOfLines={1}>
                  {f.label}
                </Text>
              </View>
              <View style={styles.legendaDireita}>
                <Text style={styles.legendaValor}>{brl(f.valor)}</Text>
                <View style={styles.legendaPctBadge}>
                  <Text style={styles.legendaPctTxt}>
                    {formatarPct(f.percentual)}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// 3. Gráfico de Barras Agrupadas — Evolução dos Últimos 6 Meses
// ---------------------------------------------------------------------------

export function GraficoBarrasAgrupadas({
  pontos,
}: {
  pontos: PontoEvolucaoMensal[];
}) {
  const [largura, setLargura] = useState(340);
  const [indiceSelecionado, setIndiceSelecionado] = useState<number>(
    Math.max(0, pontos.length - 1),
  );

  function aoMedir(e: LayoutChangeEvent) {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 120 && Math.abs(w - largura) > 2) {
      setLargura(w);
    }
  }

  if (pontos.length === 0) {
    return <Text style={styles.emptyText}>Sem histórico para exibir.</Text>;
  }

  const idxSeguro = Math.min(indiceSelecionado, pontos.length - 1);
  const pontoAtivo = pontos[idxSeguro];

  const maiorValor = Math.max(
    100,
    ...pontos.map((p) => Math.max(p.receitas, p.despesas)),
  );
  const magnitude = Math.pow(10, Math.floor(Math.log10(maiorValor)));
  const teto =
    Math.ceil((maiorValor * 1.1) / (magnitude / 2)) * (magnitude / 2);

  const altura = 180;
  const padEsq = 44;
  const padDir = 8;
  const padTopo = 14;
  const padBase = 28;
  const areaLarg = Math.max(120, largura - padEsq - padDir);
  const areaAlt = altura - padTopo - padBase;
  const passoX = areaLarg / pontos.length;
  const larguraBarra = Math.max(8, Math.min(18, passoX * 0.3));
  const gapEntreBarras = 3;

  const niveisGrade = [0, 0.25, 0.5, 0.75, 1];

  function handleToqueBarras(e: GestureResponderEvent) {
    const pt = obterCoordenadasToque(e);
    if (!pt) return;
    if (pt.x < padEsq || pt.x > largura - padDir) return;
    const idx = Math.floor((pt.x - padEsq) / passoX);
    if (idx >= 0 && idx < pontos.length) {
      setIndiceSelecionado(idx);
    }
  }

  return (
    <View onLayout={aoMedir}>
      <View style={styles.barrasLegendaTopo}>
        <View style={styles.legendaMini}>
          <View style={[styles.pontoMini, { backgroundColor: "#198754" }]} />
          <Text style={styles.legendaMiniTxt}>Receitas</Text>
        </View>
        <View style={styles.legendaMini}>
          <View style={[styles.pontoMini, { backgroundColor: "#dc3545" }]} />
          <Text style={styles.legendaMiniTxt}>Despesas</Text>
        </View>
        <Text style={styles.dicaToque}>Toque no mês p/ detalhes</Text>
      </View>

      <Pressable
        onPress={handleToqueBarras}
        {...webTooltip("Toque em qualquer coluna de mês para inspecionar")}
      >
        <View pointerEvents="none">
          <Svg width={largura} height={altura}>
            {niveisGrade.map((n, i) => {
              const y = padTopo + areaAlt * (1 - n);
              const valNivel = teto * n;
              return (
                <G key={`grade-${i}`}>
                  <Line
                    x1={padEsq}
                    y1={y}
                    x2={largura - padDir}
                    y2={y}
                    stroke={n === 0 ? "#cbd5e1" : "#e5e7eb"}
                    strokeWidth={n === 0 ? 1.2 : 1}
                  />
                  <SvgText
                    x={padEsq - 6}
                    y={y + 3}
                    fontSize={10}
                    fill="#4b5563"
                    textAnchor="end"
                  >
                    {abreviarMoedaEixo(valNivel)}
                  </SvgText>
                </G>
              );
            })}

            {pontos.map((p, idx) => {
              const centroX = padEsq + passoX * idx + passoX / 2;
              const ativo = idx === idxSeguro;

              const altRec = Math.max(0, (p.receitas / teto) * areaAlt);
              const altDesp = Math.max(0, (p.despesas / teto) * areaAlt);
              const yRec = padTopo + areaAlt - altRec;
              const yDesp = padTopo + areaAlt - altDesp;

              const xRec = centroX - larguraBarra - gapEntreBarras / 2;
              const xDesp = centroX + gapEntreBarras / 2;

              return (
                <G key={p.competencia}>
                  {ativo ? (
                    <Rect
                      x={padEsq + passoX * idx + 2}
                      y={padTopo - 4}
                      width={Math.max(4, passoX - 4)}
                      height={areaAlt + 6}
                      rx={6}
                      fill="#eef2ff"
                    />
                  ) : null}

                  <Rect
                    x={xRec}
                    y={yRec}
                    width={larguraBarra}
                    height={Math.max(altRec, p.receitas > 0 ? 2 : 0)}
                    rx={3}
                    fill="#198754"
                    opacity={ativo ? 1 : 0.78}
                  />
                  <Rect
                    x={xDesp}
                    y={yDesp}
                    width={larguraBarra}
                    height={Math.max(altDesp, p.despesas > 0 ? 2 : 0)}
                    rx={3}
                    fill="#dc3545"
                    opacity={ativo ? 1 : 0.78}
                  />

                  <SvgText
                    x={centroX}
                    y={altura - 8}
                    fontSize={10}
                    fontWeight={ativo ? "700" : "500"}
                    fill={ativo ? "#111827" : "#4b5563"}
                    textAnchor="middle"
                  >
                    {p.labelCurto}
                  </SvgText>
                </G>
              );
            })}
          </Svg>
        </View>
      </Pressable>

      <View style={styles.mesesSelectorRow}>
        {pontos.map((p, idx) => {
          const ativo = idx === idxSeguro;
          return (
            <Pressable
              key={p.competencia}
              style={[styles.mesChip, ativo && styles.mesChipAtivo]}
              onPress={() => setIndiceSelecionado(idx)}
              {...webTooltip(`Ver números detalhados de ${p.labelCompleto}`)}
            >
              <Text
                style={[styles.mesChipText, ativo && styles.mesChipTextAtivo]}
              >
                {p.labelCurto}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.detalheMesBox}>
        <Text style={styles.detalheMesTitulo}>
          {`Detalhe de ${pontoAtivo.labelCompleto}`}
        </Text>
        <View style={styles.detalheMesLinha}>
          <Text style={styles.detalheMesLabel}>Saldo Mês Anterior</Text>
          <Text
            style={[
              styles.detalheMesValor,
              pontoAtivo.saldoAnterior < 0 ? styles.neg : styles.pos,
            ]}
          >
            {brl(pontoAtivo.saldoAnterior)}
          </Text>
        </View>
        <View style={styles.detalheMesLinha}>
          <Text style={styles.detalheMesLabel}>Receitas (Total)</Text>
          <Text style={[styles.detalheMesValor, styles.pos]}>
            {brl(pontoAtivo.receitas)}
          </Text>
        </View>
        <View style={styles.detalheMesLinha}>
          <Text style={styles.detalheMesLabel}>Despesas (c/ Diários)</Text>
          <Text style={[styles.detalheMesValor, styles.neg]}>
            {brl(pontoAtivo.despesas)}
          </Text>
        </View>
        <View style={styles.detalheMesLinha}>
          <Text style={styles.detalheMesLabel}>
            Resultado do Mês (Rec − Desp)
          </Text>
          <Text
            style={[
              styles.detalheMesValor,
              pontoAtivo.resultadoMes < 0 ? styles.neg : styles.pos,
            ]}
          >
            {brlComSinal(pontoAtivo.resultadoMes)}
          </Text>
        </View>
        <View style={[styles.detalheMesLinha, styles.detalheMesDestaque]}>
          <Text style={styles.detalheMesLabelBold}>
            Total Geral (Projetado)
          </Text>
          <Text
            style={[
              styles.detalheMesValor,
              pontoAtivo.totalGeralProjetado < 0 ? styles.neg : styles.pos,
            ]}
          >
            {brl(pontoAtivo.totalGeralProjetado)}
          </Text>
        </View>
        <View style={[styles.detalheMesLinha, styles.detalheMesSaldoReal]}>
          <Text style={styles.detalheMesLabelBold}>Saldo Real (PG)</Text>
          <Text
            style={[
              styles.detalheMesValor,
              pontoAtivo.saldoReal < 0 ? styles.neg : styles.pos,
            ]}
          >
            {brl(pontoAtivo.saldoReal)}
          </Text>
        </View>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// 4. Gráfico de Barras Horizontais — Ranking de Maiores Despesas
// ---------------------------------------------------------------------------

export function GraficoBarrasHorizontais({
  itens,
}: {
  itens: ItemRankingDespesa[];
}) {
  if (itens.length === 0) {
    return (
      <Text style={styles.emptyText}>
        Nenhuma despesa líquida encontrada neste mês.
      </Text>
    );
  }

  const maiorValor = Math.max(0.01, ...itens.map((i) => i.valor));

  return (
    <View style={{ gap: 10 }}>
      {itens.map((item) => {
        const larguraBarraPct = Math.max(
          4,
          Math.min(100, (item.valor / maiorValor) * 100),
        );
        return (
          <View key={item.id}>
            <View style={styles.rankTopRow}>
              <Text style={styles.rankLabel} numberOfLines={1}>
                {item.label}
              </Text>
              <View style={styles.rankValorRow}>
                <Text style={styles.rankValor}>{brl(item.valor)}</Text>
                <Text style={styles.rankPct}>
                  {`(${formatarPct(item.percentual)})`}
                </Text>
              </View>
            </View>
            <View style={styles.rankTrilha}>
              <View
                style={[
                  styles.rankBarra,
                  {
                    width: `${larguraBarraPct}%`,
                    backgroundColor: item.cor,
                  },
                ]}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  linhaHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  subTitulo: { fontSize: 12, fontWeight: "700", color: "#374151" },
  pctDestaque: { fontSize: 15, fontWeight: "800" },
  pctSecundario: { fontSize: 12, fontWeight: "700", color: "#198754" },
  trilhaBarra: {
    height: 12,
    borderRadius: 99,
    backgroundColor: "#e5e7eb",
    overflow: "hidden",
  },
  preenchimentoBarra: {
    height: "100%",
    borderRadius: 99,
  },
  legendaStatus: {
    fontSize: 11,
    fontWeight: "600",
    marginTop: 5,
    marginBottom: 10,
  },
  kpiGrid: {
    flexDirection: "row",
    gap: 8,
  },
  kpiBox: {
    flex: 1,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderLeftWidth: 4,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  kpiBoxReal: {
    backgroundColor: "#e7f9fd",
    borderColor: "#b6effb",
  },
  kpiLabel: { fontSize: 11, color: "#4b5563", fontWeight: "600" },
  kpiValor: { fontSize: 14, fontWeight: "800", marginTop: 2, color: "#111827" },
  pos: { color: "#198754" },
  neg: { color: "#dc3545" },
  resumoPonteBox: {
    marginTop: 8,
    backgroundColor: "#f3f4f6",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 3,
  },
  resumoPonteLinha: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  resumoPonteLabel: { fontSize: 11, color: "#4b5563", fontWeight: "600" },
  resumoPonteValor: { fontSize: 12, fontWeight: "700", color: "#111827" },
  execucaoWrap: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderColor: "#e5e7eb",
  },
  barraEmpilhada: {
    flexDirection: "row",
    height: 10,
    borderRadius: 99,
    overflow: "hidden",
    backgroundColor: "#e5e7eb",
  },
  segmentoEmpilhado: { height: "100%" },
  legendaEmpilhadaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 7,
  },
  legendaMini: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  pontoMini: {
    width: 8,
    height: 8,
    borderRadius: 99,
  },
  legendaMiniTxt: { fontSize: 11, color: "#4b5563", fontWeight: "600" },
  roscaContainer: { alignItems: "center" },
  roscaSvgWrap: {
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 10,
  },
  roscaCentro: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 34,
  },
  roscaCentroLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: "#6b7280",
    textAlign: "center",
  },
  roscaCentroValor: {
    fontSize: 14,
    fontWeight: "800",
    color: "#111827",
    marginTop: 2,
    textAlign: "center",
  },
  roscaCentroPct: {
    fontSize: 12,
    fontWeight: "800",
    marginTop: 2,
  },
  roscaCentroDica: {
    fontSize: 10,
    color: "#9ca3af",
    marginTop: 2,
  },
  legendaLista: { width: "100%", gap: 6 },
  legendaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#f3f4f6",
    backgroundColor: "#f9fafb",
  },
  legendaRowAtiva: {
    borderColor: "#0d6efd",
    backgroundColor: "#eef6ff",
  },
  legendaEsquerda: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
    paddingRight: 8,
  },
  legendaCor: { width: 11, height: 11, borderRadius: 3 },
  legendaLabel: { fontSize: 12, fontWeight: "600", color: "#1f2937", flex: 1 },
  legendaDireita: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  legendaValor: { fontSize: 12, fontWeight: "700", color: "#111827" },
  legendaPctBadge: {
    backgroundColor: "#e5e7eb",
    borderRadius: 99,
    paddingHorizontal: 6,
    paddingVertical: 1,
    minWidth: 46,
    alignItems: "center",
  },
  legendaPctTxt: { fontSize: 10, fontWeight: "700", color: "#374151" },
  barrasLegendaTopo: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 4,
  },
  dicaToque: {
    fontSize: 10,
    color: "#9ca3af",
    marginLeft: "auto",
  },
  mesesSelectorRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 4,
    marginTop: 6,
    marginBottom: 10,
  },
  mesChip: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#d1d5db",
    backgroundColor: "#f9fafb",
  },
  mesChipAtivo: {
    backgroundColor: "#1f2937",
    borderColor: "#1f2937",
  },
  mesChipText: { fontSize: 11, fontWeight: "600", color: "#4b5563" },
  mesChipTextAtivo: { color: "#fff" },
  detalheMesBox: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 8,
    padding: 10,
  },
  detalheMesTitulo: {
    fontSize: 12,
    fontWeight: "700",
    color: "#1f2937",
    marginBottom: 6,
  },
  detalheMesLinha: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 2,
  },
  detalheMesDestaque: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderColor: "#e5e7eb",
  },
  detalheMesSaldoReal: {
    marginTop: 4,
    backgroundColor: "#cff4fc",
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
  },
  detalheMesLabel: { fontSize: 12, color: "#4b5563" },
  detalheMesLabelBold: { fontSize: 12, fontWeight: "700", color: "#111827" },
  detalheMesValor: { fontSize: 12, fontWeight: "700", color: "#111827" },
  rankTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
    gap: 8,
  },
  rankLabel: { fontSize: 12, fontWeight: "600", color: "#1f2937", flex: 1 },
  rankValorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  rankValor: { fontSize: 12, fontWeight: "700", color: "#111827" },
  rankPct: { fontSize: 11, fontWeight: "600", color: "#6b7280" },
  rankTrilha: {
    height: 9,
    borderRadius: 99,
    backgroundColor: "#e5e7eb",
    overflow: "hidden",
  },
  rankBarra: {
    height: "100%",
    borderRadius: 99,
  },
  emptyText: {
    textAlign: "center",
    color: "#6b7280",
    fontSize: 12,
    paddingVertical: 14,
  },
});
