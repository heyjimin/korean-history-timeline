import type { WorldEvent, WorldRegion } from '../data/schema.ts';
import { eventSpan } from './timeScale.ts';
import { layoutLanes } from './layout.ts';

/**
 * 세계사 띠: 타임라인 시간 눈금 바로 아래 한 줄.
 * 위쪽에는 중국 왕조 같은 긴 시기(period)를 막대로, 아래쪽에는 세계 사건(event)을 점으로 놓는다.
 */

/** 켜고 끈 설정을 이 브라우저에 기억하는 키 */
export const WORLD_STORAGE_KEY = 'kht:world';

/** 지역별 점·막대 색 (밝은 화면·어두운 화면 모두에서 읽히는 중간 톤) */
export const REGION_COLORS: Record<WorldRegion, string> = {
  중국: '#c0503f',
  북방: '#a07a2c',
  일본: '#9a5bb5',
  서양: '#3f7cc0',
  '그 밖': '#3f9a6a',
};

export interface PeriodSpan {
  id: string;
  /** 연속 시간 t (timeScale 기준) */
  start: number;
  end: number;
}

/**
 * 시기 막대를 한 줄에 겹치지 않게 놓는다.
 * 왕조 교체기처럼 앞 시기의 끝과 뒤 시기의 시작이 겹치면(명 1644 / 청 1636),
 * 화면에서는 앞 막대를 뒤 막대가 시작하는 곳에서 끊는다. 실제 연도는 팝업에 그대로 보인다.
 */
export function periodDisplaySpans(periods: Pick<WorldEvent, 'id' | 'date'>[]): PeriodSpan[] {
  const spans = periods
    .map((p) => {
      const [start, end] = eventSpan(p.date);
      return { id: p.id, start, end };
    })
    .sort((a, b) => a.start - b.start || a.end - b.end);
  return spans.map((s, i) => {
    const next = spans[i + 1];
    return next && next.start < s.end ? { ...s, end: Math.max(next.start, s.start) } : s;
  });
}

/** 띠의 사건 점: 시기(period)를 뺀 나머지 */
export function worldPoints(world: WorldEvent[]): WorldEvent[] {
  return world.filter((w) => w.kind === 'event');
}

export function readWorldSetting(): boolean {
  try {
    return localStorage.getItem(WORLD_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function saveWorldSetting(on: boolean): void {
  try {
    localStorage.setItem(WORLD_STORAGE_KEY, on ? '1' : '0');
  } catch {}
}

/** 세계사 사건 이름 글자 크기(0.74rem)에 맞춘 이름표 너비 어림값 (점·여백 포함) */
export function worldLabelWidth(title: string): number {
  let w = 0;
  for (const ch of title) w += /[ㄱ-힝]/.test(ch) ? 12 : 7;
  return w + 20;
}

/** 세계사 띠 안의 높이 (픽셀). 위에서부터 왕조 막대 줄, 이름 줄 두 개, 점 줄 */
export const WORLD_PERIOD_H = 14;
export const WORLD_LANE_H = 18;
export const WORLD_LANES = 2;
export const WORLD_DOT_H = 12;
export const WORLD_BAND_H = 2 + WORLD_PERIOD_H + 2 + WORLD_LANES * WORLD_LANE_H + WORLD_DOT_H;
/** 펼친 세계사 띠에서 이름 줄이 시작하는 위치 (시기 막대 줄 바로 아래) */
export const WORLD_EXPANDED_LANES_TOP = WORLD_PERIOD_H + 4;

/**
 * 펼친 세계사 띠에 필요한 높이: 시기 막대 줄 + 이름 줄 수만큼 + 아래 여백.
 * 이보다 크게 잡으면 띠 아래가 비고, 화면에 다 안 들어가면 띠 안에서 스크롤한다.
 */
export function worldExpandedHeight(lanes: number, laneH = WORLD_LANE_H): number {
  return Math.max(WORLD_BAND_H, WORLD_EXPANDED_LANES_TOP + lanes * laneH + 10);
}

export interface WorldRowItem {
  id: string;
  /** 점이 놓이는 화면 x (픽셀) */
  x: number;
  /** 기간이 있는 사건의 끝 화면 x. 없으면 x와 같다 */
  x1?: number;
  labelWidth: number;
  /** 핵심 사건이거나 지금 고른 사건 */
  core: boolean;
}

export type WorldPlacement = { id: string; mode: 'full'; lane: number } | { id: string; mode: 'dot' };

/**
 * 세계사 띠의 사건 배치.
 *
 * 이름 줄 여러 개(lanes)에 핵심 사건부터 이름과 함께 넣고, 상세 사건은 남는 자리에만 넣는다.
 * 이름 줄에 자리가 없는 핵심 사건은 맨 아래 점 줄에 점으로만 남긴다 (한국사 띠와 같은 방식).
 * 점 줄은 이름 줄과 따로 있으므로 이름 글자가 점을 덮는 일이 없다.
 */
export function layoutWorldRow(items: WorldRowItem[], lanes = WORLD_LANES): WorldPlacement[] {
  return layoutLanes(
    items.map((i) => ({ id: i.id, core: i.core, x0: i.x - 5, x1: (i.x1 ?? i.x) - 5, labelWidth: i.labelWidth })),
    lanes,
  ) as WorldPlacement[];
}
