import type { HistoryEvent } from '../data/schema.ts';

/**
 * 타임라인 세로축: 분야별 띠.
 * 사건은 첫 번째 분야(categories[0])로 띠를 정한다. 데이터 작성 시 가장 중요한 분야를 맨 앞에 적는다.
 * 띠 높이는 사건 수에 맞춘 고정 비율(weight)로 나눈다.
 */
export const BANDS = [
  { id: 'politics', label: '정치·제도', categories: ['정치', '제도'], weight: 3 },
  { id: 'war', label: '전쟁·외교', categories: ['전쟁', '외교'], weight: 3 },
  { id: 'society', label: '경제·사회', categories: ['경제', '사회'], weight: 2 },
  { id: 'culture', label: '문화', categories: ['문화'], weight: 1.5 },
] as const;

export type BandId = (typeof BANDS)[number]['id'];

export function bandOf(event: Pick<HistoryEvent, 'categories'>): BandId {
  const first = event.categories[0];
  return BANDS.find((b) => (b.categories as readonly string[]).includes(first ?? ''))?.id ?? 'politics';
}

export interface BandBox {
  id: BandId;
  label: string;
  top: number;
  height: number;
}

/**
 * 주어진 높이를 띠별로 나눈다.
 * need(띠별로 사건 이름을 다 놓는 데 필요한 높이, px)를 주면:
 *  - 모두 들어가면 각 띠에 필요한 만큼 주고, 남는 높이는 모든 띠에 고르게 나눈다
 *    (사건이 몇 개뿐인 띠가 화면 대부분을 차지하지 않도록)
 *  - 모자라면 최소 높이를 먼저 주고, 나머지를 부족한 만큼에 비례해 나눈다
 * need가 없으면 고정 비율(weight)로 나눈다.
 */
export function bandBoxes(
  top: number,
  height: number,
  need?: Partial<Record<BandId, number>>,
  minHeight = 24,
  /** 보여 줄 띠 (분야 필터). 비어 있으면 모두 */
  only: readonly BandId[] = [],
): BandBox[] {
  const bands: readonly (typeof BANDS)[number][] = only.length > 0 ? BANDS.filter((b) => only.includes(b.id)) : BANDS;
  const n = bands.length;
  const base = Math.min(minHeight, height / n);
  let heights: number[];
  if (!need) {
    const total = bands.reduce((s, b) => s + b.weight, 0);
    heights = bands.map((b) => (height * b.weight) / total);
  } else {
    const want = bands.map((b) => Math.max(base, need[b.id] ?? 0));
    const sumWant = want.reduce((s, w) => s + w, 0);
    if (sumWant <= height) {
      const extra = (height - sumWant) / n;
      heights = want.map((w) => w + extra);
    } else {
      const deficit = want.map((w) => w - base);
      const sumDef = deficit.reduce((s, d) => s + d, 0);
      const rest = height - base * n;
      heights = deficit.map((d) => base + (sumDef > 0 ? (rest * d) / sumDef : rest / n));
    }
  }
  let y = top;
  return bands.map((b, i) => {
    const box = { id: b.id, label: b.label, top: y, height: heights[i]! };
    y += heights[i]!;
    return box;
  });
}

/**
 * 펼친 띠가 있을 때의 띠 높이. 띠마다 따로 펼치고 접는다.
 * - 펼친 띠는 이름을 모두 놓는 데 필요한 높이(need)까지 받는다. 그보다 크게 잡지 않아 아래에 빈칸이 남지 않는다.
 * - 펼치지 않은 띠는 먼저 몇 줄(keepH)을 지키고, 펼친 띠가 쓰고 남은 높이를 평소처럼 나눠 쓴다.
 * - 자리가 모자라면 펼치지 않은 띠는 점 한 줄(collapsedH)로 줄고, 펼친 띠는 그 안에서 스크롤한다.
 * - 모든 띠를 펼쳤고 자리가 남으면 남는 높이는 어느 띠에도 주지 않는다 (띠들이 끝난 아래에 둔다).
 */
export function bandBoxesWithExpanded(
  top: number,
  height: number,
  need: Partial<Record<BandId, number>>,
  expanded: readonly BandId[],
  only: readonly BandId[] = [],
  opts: { minHeight: number; collapsedH: number; keepH: number; minExpandedH: number },
): BandBox[] {
  const bands: readonly (typeof BANDS)[number][] = only.length > 0 ? BANDS.filter((b) => only.includes(b.id)) : BANDS;
  const exp = bands.filter((b) => expanded.includes(b.id)).map((b) => b.id);
  if (exp.length === 0) return bandBoxes(top, height, need, opts.minHeight, only);
  const rest = bands.filter((b) => !expanded.includes(b.id)).map((b) => b.id);
  const want = (id: BandId) => need[id] ?? 0;
  let reserve = rest.reduce((s, id) => s + Math.min(Math.max(want(id), opts.collapsedH), opts.keepH), 0);
  const expWant = Object.fromEntries(exp.map((id) => [id, Math.max(want(id), opts.minExpandedH)])) as Partial<Record<BandId, number>>;
  const expTotal = exp.reduce((s, id) => s + expWant[id]!, 0);
  // 펼친 띠가 다 들어가지 않으면 펼치지 않은 띠는 점 한 줄로 줄인다 (남는 높이는 아래에서 다시 나눠 준다)
  if (height - reserve < expTotal) reserve = rest.length * opts.collapsedH;
  const heights = new Map<BandId, number>();
  for (const b of bandBoxes(0, Math.max(height - reserve, 0), expWant, Math.min(opts.minExpandedH, opts.minHeight), exp)) {
    // 모든 띠를 펼쳤어도 필요한 높이보다 크게 잡지 않는다 (남는 높이는 띠 아래 끝에 그대로 둔다)
    heights.set(b.id, Math.min(b.height, expWant[b.id]!));
  }
  if (rest.length > 0) {
    const used = [...heights.values()].reduce((s, h) => s + h, 0);
    for (const b of bandBoxes(0, Math.max(height - used, 0), need, opts.minHeight, rest)) heights.set(b.id, b.height);
  }
  let y = top;
  return bands.map((b) => {
    const h = heights.get(b.id)!;
    const box = { id: b.id, label: b.label, top: y, height: h };
    y += h;
    return box;
  });
}

/**
 * 펼친 띠의 줄 간격을 화면에 맞춘다. 다 들어가면 원래 간격 그대로,
 * 모자라면 펼치지 않은 띠에 두 줄 정도(restKeep)를 남긴 채 좁히고,
 * 그래도 너무 좁아지면 펼치지 않은 띠를 점 한 줄(restMin)로 줄여 다시 맞춘다. 가장 좁은 값 아래로는 줄이지 않는다.
 */
export function fitLineSpacing(o: {
  avail: number;
  restKeep: number;
  restMin: number;
  koreanLines: number;
  worldLines: number;
  korean: [min: number, full: number];
  world: [min: number, full: number];
}): { korean: number; world: number } {
  const lines = o.koreanLines * o.korean[1] + o.worldLines * o.world[1];
  if (lines === 0) return { korean: o.korean[1], world: o.world[1] };
  let f = (o.avail - o.restKeep) / lines;
  if (f * o.korean[1] < 22) f = (o.avail - o.restMin) / lines;
  f = Math.min(1, f);
  return {
    korean: Math.max(o.korean[0], Math.floor(o.korean[1] * f)),
    world: Math.max(o.world[0], Math.floor(o.world[1] * f)),
  };
}
