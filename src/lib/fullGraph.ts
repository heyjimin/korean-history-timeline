import type { HistoryEvent } from '../data/schema.ts';
import { BANDS, type BandId } from './bands.ts';
import { collectEdges, type GraphEdge, type Position } from './graphData.ts';

/**
 * 전체 관계 그래프: 모든 사건을 한 화면에 놓고 관계를 선으로 잇는다.
 *
 * 자유 배치(force layout)로 수백 개를 그리면 실뭉치가 되므로 자리를 고정한다.
 *   가로: 연도 (타임라인과 같은 시대별 축척)
 *   세로: 분야 띠 (정치·제도 / 전쟁·외교 / 경제·사회 / 문화)
 * 띠 안에서는 이름이 겹치지 않도록 줄(lane)을 나눠 쌓는다.
 * 핵심 사건을 먼저 놓고 상세 사건은 남는 자리에 넣으므로,
 * 상세 사건을 켜고 꺼도 핵심 사건의 줄은 바뀌지 않는다.
 */

export interface FullGraphData {
  /** 그릴 사건 id (핵심만 보기면 핵심 사건 + 꼭 보여야 하는 사건) */
  nodeIds: string[];
  /** 그릴 사건끼리의 관계 */
  edges: GraphEdge[];
  /** 관계가 하나도 없는 사건 (전체 데이터 기준) */
  isolated: Set<string>;
}

/** 관계가 하나도 없는 사건 (나가는 것도 들어오는 것도 없음) */
export function isolatedIds(events: HistoryEvent[], edges = collectEdges(events)): Set<string> {
  const linked = new Set<string>();
  for (const e of edges) {
    linked.add(e.source);
    linked.add(e.target);
  }
  return new Set(events.filter((e) => !linked.has(e.id)).map((e) => e.id));
}

/** 한 사건과 바로 이어진 사건들 (방향 무시) */
export function neighborIds(edges: GraphEdge[], id: string): Set<string> {
  const out = new Set<string>();
  for (const e of edges) {
    if (e.source === id) out.add(e.target);
    else if (e.target === id) out.add(e.source);
  }
  return out;
}

/**
 * 그릴 사건과 선을 고른다.
 * 핵심만 보기여도 고른 사건과 그 사건에 바로 이어진 사건은 보여 준다
 * (상세 사건을 골랐는데 그래프에 없으면 강조할 것이 없으므로).
 */
export function buildFullGraph(
  events: HistoryEvent[],
  opts: { includeDetail: boolean; keepId?: string | null },
): FullGraphData {
  const edges = collectEdges(events);
  const isolated = isolatedIds(events, edges);
  const keep = new Set<string>();
  if (opts.keepId && events.some((e) => e.id === opts.keepId)) {
    keep.add(opts.keepId);
    for (const n of neighborIds(edges, opts.keepId)) keep.add(n);
  }
  const shown = new Set(
    events.filter((e) => opts.includeDetail || e.importance === 'core' || keep.has(e.id)).map((e) => e.id),
  );
  return {
    nodeIds: events.filter((e) => shown.has(e.id)).map((e) => e.id),
    edges: edges.filter((e) => shown.has(e.source) && shown.has(e.target)),
    isolated,
  };
}

export interface AxisItem {
  id: string;
  /** 가로 위치 (그래프 좌표) */
  x: number;
  band: BandId;
  core: boolean;
  /** 점 오른쪽에 붙는 이름의 너비 */
  labelWidth: number;
}

export interface BandRow {
  id: BandId;
  label: string;
  top: number;
  height: number;
}

export interface AxisLayout {
  positions: Map<string, Position>;
  bands: BandRow[];
  /** 모든 사건을 감싸는 가로 범위 */
  x0: number;
  x1: number;
}

/** 줄 높이, 띠 사이 여백, 같은 줄에서 이름 사이 최소 간격 (그래프 좌표) */
export const ROW_H = 28;
const BAND_PAD = 18;
const GAP = 12;

/**
 * 가로 위치가 정해진 사건들을 분야 띠와 줄에 배치한다.
 * 줄 수에 제한이 없으므로 모든 사건이 이름과 함께 놓인다 (사건이 몰린 시기는 띠가 높아진다).
 */
export function timeAxisLayout(items: AxisItem[]): AxisLayout {
  const positions = new Map<string, Position>();
  const bands: BandRow[] = [];
  let top = 0;
  let x0 = Infinity;
  let x1 = -Infinity;
  for (const band of BANDS) {
    const inBand = items
      .filter((it) => it.band === band.id)
      .sort((a, b) => Number(b.core) - Number(a.core) || a.x - b.x || a.id.localeCompare(b.id));
    // 줄마다 차지한 가로 구간 (핵심을 먼저 넣으므로 x 순서가 섞인다 → 구간 겹침으로 검사)
    const lanes: [number, number][][] = [];
    const laneOf = new Map<string, number>();
    for (const it of inBand) {
      const start = it.x - 8;
      const end = it.x + it.labelWidth;
      let lane = lanes.findIndex((occ) => occ.every(([a, b]) => end + GAP <= a || start >= b + GAP));
      if (lane < 0) lane = lanes.push([]) - 1;
      lanes[lane]!.push([start, end]);
      laneOf.set(it.id, lane);
      x0 = Math.min(x0, start);
      x1 = Math.max(x1, end);
    }
    const rows = Math.max(1, lanes.length);
    for (const it of inBand) positions.set(it.id, { x: it.x, y: top + BAND_PAD + laneOf.get(it.id)! * ROW_H });
    const height = BAND_PAD * 2 + (rows - 1) * ROW_H;
    bands.push({ id: band.id, label: band.label, top, height });
    top += height;
  }
  if (!Number.isFinite(x0)) {
    x0 = 0;
    x1 = 0;
  }
  return { positions, bands, x0, x1 };
}

