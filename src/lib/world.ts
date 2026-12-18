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
