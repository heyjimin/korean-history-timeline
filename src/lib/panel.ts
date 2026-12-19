/**
 * 넓은 화면의 오른쪽 사건 패널 접기·펴기.
 * 접은 상태는 이 브라우저에 기억하고, <html data-panel="collapsed">로 적용한다.
 * (그리기 전에 적용하는 짧은 스크립트가 layouts/App.astro에 따로 있다. 규칙을 바꾸면 거기도 같이 바꾼다.)
 * 좁은 화면(모바일)에서는 이 설정과 상관없이 하단 시트를 쓴다.
 */
export const PANEL_KEY = 'kht:panel';

/**
 * 첫 화면에서 패널을 접어 둘지.
 * 사건·인물 페이지로 바로 들어왔을 때는 그 내용을 보러 온 것이므로 접혀 있었더라도 펼쳐서 보여 준다.
 */
export function startCollapsed(stored: string | null, pathname: string): boolean {
  if (stored !== 'collapsed') return false;
  return !/\/(event|person)\/[^/]+\/?$/.test(pathname);
}

export function applyPanel(open: boolean) {
  const root = document.documentElement;
  if (open) delete root.dataset.panel;
  else root.dataset.panel = 'collapsed';
}

export function setPanelPref(open: boolean) {
  try {
    if (open) localStorage.removeItem(PANEL_KEY);
    else localStorage.setItem(PANEL_KEY, 'collapsed');
  } catch {}
  applyPanel(open);
}

/** 패널 너비: 끌어서 바꾸고, 이 브라우저에 기억한다 (CSS 변수 --panel-w) */
export const PANEL_WIDTH_KEY = 'kht:panelWidth';
export const PANEL_DEFAULT_WIDTH = 400;
export const PANEL_MIN_WIDTH = 300;
/** 너무 넓으면 타임라인이 좁아지므로 화면 너비의 60%, 그리고 800px까지 (CSS의 clamp와 같은 규칙) */
export const PANEL_MAX_RATIO = 0.6;
export const PANEL_MAX_WIDTH = 800;

export function clampPanelWidth(w: number, viewportWidth: number): number {
  const max = Math.max(PANEL_MIN_WIDTH, Math.min(PANEL_MAX_WIDTH, Math.floor(viewportWidth * PANEL_MAX_RATIO)));
  if (!Number.isFinite(w)) return PANEL_DEFAULT_WIDTH;
  return Math.round(Math.min(max, Math.max(PANEL_MIN_WIDTH, w)));
}

export function applyPanelWidth(w: number) {
  document.documentElement.style.setProperty('--panel-w', `${w}px`);
}

/** 저장된 너비 (없거나 이상하면 null) */
export function getPanelWidthPref(): number | null {
  try {
    const v = Number(localStorage.getItem(PANEL_WIDTH_KEY));
    return v > 0 ? v : null;
  } catch {
    return null;
  }
}

export function setPanelWidthPref(w: number) {
  try {
    if (w === PANEL_DEFAULT_WIDTH) localStorage.removeItem(PANEL_WIDTH_KEY);
    else localStorage.setItem(PANEL_WIDTH_KEY, String(w));
  } catch {}
  applyPanelWidth(w);
}

/**
 * 오른쪽 패널 위아래 나누기: 위는 지도(또는 연결 관계), 아래는 사건 상세.
 * 경계를 끌어 위 칸이 차지하는 비율을 바꾸고, 이 브라우저에 기억한다 (CSS 변수 --split).
 * 고른 사건이 없으면 나누지 않고 위 칸이 패널을 다 쓴다.
 */
export const SPLIT_KEY = 'kht:split';
export const SPLIT_DEFAULT = 0.5;
export const SPLIT_MIN = 0.2;
export const SPLIT_MAX = 0.8;
/** 비율과 상관없이 지도는 160px, 사건 상세는 140px보다 작아지지 않게 한다 */
export const SPLIT_MIN_TOP_PX = 160;
export const SPLIT_MIN_BOTTOM_PX = 140;

/** 위 칸 비율을 허용 범위로 맞춘다. 패널 높이(px)를 주면 위·아래 칸 최소 높이도 지킨다 */
export function clampSplit(frac: number, panelHeight?: number): number {
  if (!Number.isFinite(frac)) return SPLIT_DEFAULT;
  let lo = SPLIT_MIN;
  let hi = SPLIT_MAX;
  if (panelHeight && panelHeight > 0) {
    lo = Math.max(lo, SPLIT_MIN_TOP_PX / panelHeight);
    hi = Math.min(hi, 1 - SPLIT_MIN_BOTTOM_PX / panelHeight);
    // 패널이 너무 낮아 둘 다 지킬 수 없으면 반으로 나눈다
    if (lo > hi) return 0.5;
  }
  return Math.round(Math.min(hi, Math.max(lo, frac)) * 1000) / 1000;
}

export function applySplit(frac: number) {
  document.documentElement.style.setProperty('--split', String(frac));
}

/** 저장된 비율 (없거나 이상하면 null) */
export function getSplitPref(): number | null {
  try {
    const raw = localStorage.getItem(SPLIT_KEY);
    if (raw === null) return null;
    const v = Number(raw);
    return v > 0 && v < 1 ? v : null;
  } catch {
    return null;
  }
}

export function setSplitPref(frac: number) {
  try {
    if (frac === SPLIT_DEFAULT) localStorage.removeItem(SPLIT_KEY);
    else localStorage.setItem(SPLIT_KEY, String(frac));
  } catch {}
  applySplit(frac);
}
