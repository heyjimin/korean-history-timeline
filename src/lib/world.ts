import type { WorldEvent, WorldRegion } from '../data/schema.ts';
import { eventSpan } from './timeScale.ts';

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

export interface WorldRowItem {
  id: string;
  /** 점이 놓이는 화면 x (픽셀) */
  x: number;
  labelWidth: number;
  /** 핵심 사건이거나 지금 고른 사건 */
  core: boolean;
}

export type WorldPlacement = { id: string; mode: 'full' } | { id: string; mode: 'dot' };

/** 이름표끼리, 그리고 이름표와 다른 점 사이에 두는 최소 간격 */
const ROW_GAP = 8;
/** 점 하나가 차지하는 폭의 절반 */
const DOT_R = 5;

/**
 * 세계사 띠의 사건 한 줄 배치.
 *
 * 한 줄뿐이라 이름표가 다른 사건 점이나 이름을 덮지 않도록 한다.
 * - 핵심 사건은 모두 점으로 남는다. 이름은 바로 오른쪽 핵심 사건 점까지 자리가 있을 때만 붙인다.
 *   (몰려 있는 사건들은 맨 오른쪽 하나만 이름이 붙고 나머지는 점만 남는다)
 * - 상세 사건은 이름까지 통째로 들어갈 빈자리가 있을 때만 보이고, 아니면 숨긴다.
 * 그래서 이름표가 점이나 다른 이름표 위에 겹쳐 그려지는 일이 없다.
 */
export function layoutWorldRow(items: WorldRowItem[]): WorldPlacement[] {
  const cores = items.filter((i) => i.core).sort((a, b) => a.x - b.x);
  const details = items.filter((i) => !i.core).sort((a, b) => a.x - b.x);
  const out: WorldPlacement[] = [];
  const taken: [number, number][] = [];

  cores.forEach((item, i) => {
    const next = cores[i + 1];
    const end = item.x - DOT_R + item.labelWidth;
    if (!next || end + ROW_GAP <= next.x - DOT_R) {
      out.push({ id: item.id, mode: 'full' });
      taken.push([item.x - DOT_R, end]);
    } else {
      out.push({ id: item.id, mode: 'dot' });
      taken.push([item.x - DOT_R, item.x + DOT_R]);
    }
  });

  for (const item of details) {
    const start = item.x - DOT_R;
    const end = start + item.labelWidth;
    if (taken.every(([a, b]) => end + ROW_GAP <= a || start >= b + ROW_GAP)) {
      out.push({ id: item.id, mode: 'full' });
      taken.push([start, end]);
    }
  }
  return out;
}
