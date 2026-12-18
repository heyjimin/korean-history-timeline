/**
 * 이름이 숨은 사건 표시.
 *
 * 줄이 모자라 이름을 못 단 사건(점으로만 남은 핵심 사건, 자리가 없어 빠진 상세 사건)을
 * 점 줄에 모아 보여 준다. 가까이 몰려 있으면 점을 여러 개 찍는 대신 "+N" 묶음 하나로 바꾸고,
 * 누르면 그 묶음의 사건 목록을 연다.
 */

export interface HiddenItem {
  id: string;
  /** 점이 놓이는 화면 x (픽셀) */
  x: number;
  core: boolean;
}

export type HiddenMark =
  | { kind: 'dot'; id: string; x: number; core: boolean }
  | { kind: 'cluster'; ids: string[]; x: number };

/** 묶음의 첫 사건에서 이 픽셀 안에 있는 사건을 한 묶음으로 친다 ("+N" 표시 너비 정도) */
export const CLUSTER_SPAN = 30;

/**
 * 숨은 사건을 점과 묶음으로 나눈다.
 * keepAlone에 든 사건(지금 고른 사건 등)은 묶음에 넣지 않고 언제나 점으로 따로 둔다.
 */
export function hiddenMarks(items: HiddenItem[], keepAlone: ReadonlySet<string> = new Set(), span = CLUSTER_SPAN): HiddenMark[] {
  const out: HiddenMark[] = [];
  const rest: HiddenItem[] = [];
  for (const i of items) {
    if (keepAlone.has(i.id)) out.push({ kind: 'dot', id: i.id, x: i.x, core: i.core });
    else rest.push(i);
  }
  rest.sort((a, b) => a.x - b.x || a.id.localeCompare(b.id));
  let group: HiddenItem[] = [];
  const flush = () => {
    if (group.length === 1) {
      const g = group[0]!;
      out.push({ kind: 'dot', id: g.id, x: g.x, core: g.core });
    } else if (group.length > 1) {
      out.push({ kind: 'cluster', ids: group.map((g) => g.id), x: group[0]!.x });
    }
    group = [];
  };
  for (const i of rest) {
    if (group.length > 0 && i.x - group[0]!.x > span) flush();
    group.push(i);
  }
  flush();
  return out;
}

/**
 * 말풍선·목록 상자를 점 줄 위아래 중 넓은 쪽에 띄운다.
 * 위로 띄우면 bottom(아래쪽 기준), 아래로 띄우면 top을 돌려준다.
 */
export function popoverPlacement(rowTop: number, rowH: number, areaTop: number, areaH: number, gap = 4) {
  const above = rowTop - areaTop - gap;
  const below = areaH - (rowTop + rowH) - gap;
  if (above >= below) return { bottom: areaH - rowTop + gap, maxHeight: Math.max(above - gap, 60) };
  return { top: rowTop + rowH + gap, maxHeight: Math.max(below - gap, 60) };
}
