import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { select } from 'd3-selection';
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import 'd3-transition';
import type { Era, HistoryEvent, WorldEvent } from '../data/schema.ts';
import { TimeScale, buildSegments, eventSpan, ticks, yearToT } from '../lib/timeScale.ts';
import { bandLabelWidth, estimateLabelWidth, layoutLanes, type Placement } from '../lib/layout.ts';
import { BANDS, bandBoxes, bandBoxesWithExpanded, fitLineSpacing, bandOf, type BandId } from '../lib/bands.ts';
import { passesFilter, type EventFilter } from '../lib/search.ts';
import {
  WORLD_BAND_H,
  WORLD_EXPANDED_LANES_TOP,
  WORLD_LANE_H,
  readWorldSetting,
  saveWorldSetting,
  worldExpandedHeight,
} from '../lib/world.ts';
import WorldBand from './WorldBand.tsx';
import HiddenList from './HiddenList.tsx';
import { hiddenMarks, popoverPlacement, type HiddenMark } from '../lib/hidden.ts';
import { formatDate } from '../data/format.ts';

interface Props {
  events: HistoryEvent[];
  eras: Era[];
  selectedId: string | null;
  /** 핵심만 보기: 척도는 전체 사건 기준으로 유지하고 표시만 거른다 */
  /** 검색 필터 (핵심만·수능 빈출·분야). 척도는 전체 사건 기준으로 유지하고 표시만 거른다 */
  filter: EventFilter;
  relatedIds: Set<string>;
  /** 강조된 사건 밖은 흐리게 (사건이나 인물을 골랐을 때) */
  dimOthers: boolean;
  onSelect: (id: string) => void;
  /** 사건을 더블클릭하면 연결 관계 그래프로 바로 간다 */
  onOpenRelations?: (id: string) => void;
  /** 바뀔 때마다 해당 사건으로 화면을 옮긴다 */
  focus: { id?: string; range?: [number, number]; nonce: number; animate: boolean } | null;
  /** 화면에 보이는 기간(연속 시간 t)이 바뀔 때 */
  onViewChange?: (range: [number, number]) => void;
  /** 세계사 띠 (같은 시기 세계 사건). 비어 있으면 띠도 버튼도 없다 */
  world?: WorldEvent[];
  /** 세계사 팝업에서 이어지는 한국사 사건을 골랐을 때 (그 사건으로 화면을 옮긴다) */
  onSelectFocus?: (id: string) => void;
}

/** 맨 위 미니맵(전체 시대 개요) 높이 */
const MINI_H = 16;
const ERA_H = 28;
const AXIS_H = 24;
/** 띠마다 맨 아래에 남겨 두는 점 줄 높이 (이름을 넣을 줄이 모자란 핵심 사건) */
const BAND_DOT_H = 12;
const LANE_H = 30;
/** 다른 띠를 펼쳤을 때 접힌 띠의 높이 (이름과 점 한 줄) */
const COLLAPSED_BAND_H = 24;
/** 펼친 띠의 줄 간격을 좁힐 때 가장 좁은 값 (이보다 좁으면 글자가 겹친다) */
const MIN_LANE_H = 16;
const MIN_WORLD_LANE_H = 13;
/** 좁은 화면에서 확대·축소 버튼 줄을 띠 아래에 따로 둔다 (사건 이름을 가리지 않도록) */
const CONTROLS_ROW_H = 46;
const CONTROLS_ROW_MAX_W = 700;
const TOP = MINI_H + ERA_H + AXIS_H + 8;
/** 세계사 띠 높이 (켰을 때 분야 띠가 이만큼 내려간다) */
const WORLD_H = WORLD_BAND_H;
/** 상세 사건이 나타나기 시작하는 확대 정도 (1년당 픽셀) */
const DETAIL_MIN_PX_PER_YEAR = 12;

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export default function Timeline({ events, eras, selectedId, filter, relatedIds, dimOthers, onSelect, onOpenRelations, focus, onViewChange, world = [], onSelectFocus }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<ZoomBehavior<HTMLDivElement, unknown> | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [transform, setTransform] = useState<ZoomTransform>(zoomIdentity);
  const transformRef = useRef(transform);
  transformRef.current = transform;
  const [ready, setReady] = useState(false);
  // 세계사 띠 켜기·끄기 (이 브라우저에 기억한다). 서버 렌더와 맞추려고 처음엔 켠 상태로 두고 읽어 온다
  const [worldOn, setWorldOn] = useState(true);
  useEffect(() => setWorldOn(readWorldSetting()), []);
  // 화면이 낮아(폰에서 아래 시트를 반쯤 올렸을 때 등) 세계사 띠까지 두면 분야 띠가 너무 얇아지면 잠시 숨긴다
  const roomForBands = size.h - (size.w > 0 && size.w < CONTROLS_ROW_MAX_W ? CONTROLS_ROW_H : 0) - TOP - WORLD_H;
  const tooShortForWorld = size.h > 0 && roomForBands < BANDS.length * (LANE_H + BAND_DOT_H);
  const showWorld = worldOn && world.length > 0 && !tooShortForWorld;
  // 세계사 띠 펼쳐보기: 분야 띠를 펼칠 때처럼 세계사 사건 이름을 모두 보여 준다. 분야 띠와 따로 펼치고 접는다
  const [worldExpandedState, setWorldExpanded] = useState(false);
  const worldExpanded = showWorld && worldExpandedState;
  const shownBandCount = filter.bands.length > 0 ? BANDS.filter((b) => filter.bands.includes(b.id)).length : BANDS.length;
  const controlsRow = size.w > 0 && size.w < CONTROLS_ROW_MAX_W ? CONTROLS_ROW_H : 0;
  // 펼친 세계사 띠는 이름 줄 수에 맞춘 높이만 쓰고(아래에 빈칸을 남기지 않는다), 나머지는 분야 띠에 돌려준다.
  // 이름 줄이 너무 많으면 분야 띠를 점 한 줄씩만 남기고 세계사 띠 안에서 스크롤한다
  const [worldLanes, setWorldLanes] = useState(0);
  const prevViewRef = useRef<{ scale: TimeScale; w: number } | null>(null);

  /**
   * d3-zoom의 transform()은 이동 범위(translateExtent)를 지키지 않으므로 직접 맞춘다.
   * 타임라인 양 끝 밖이 비어 보이지 않게 한다.
   */
  const clampTransform = (k: number, x: number, scaleWidth: number, w: number): ZoomTransform => {
    const minX = Math.min(w - scaleWidth * k, 0);
    return zoomIdentity.translate(Math.min(Math.max(x, minX), 0), 0).scale(k);
  };

  useIsoLayoutEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const spans = useMemo(() => new Map(events.map((e) => [e.id, eventSpan(e.date)])), [events]);
  const segments = useMemo(
    () => buildSegments(eras, events.map((e) => spans.get(e.id)![0])),
    [eras, events, spans],
  );
  const scale = useMemo(() => {
    const total = segments.reduce((s, x) => s + x.units, 0);
    return new TimeScale(segments, size.w > 0 ? size.w / total : 1);
  }, [segments, size.w]);

  // 사건이 있는 구간에서 1년이 약 3000px이 될 때까지 확대할 수 있게 한다 (월 단위 구분)
  const maxK = useMemo(() => {
    let k = 1;
    for (const s of segments) {
      const has = events.some((e) => {
        const t = spans.get(e.id)![0];
        return t >= s.start && t < s.end;
      });
      if (has) k = Math.max(k, 3000 / scale.pxPerYear(s));
    }
    return k;
  }, [segments, events, spans, scale]);

  // 확대·이동 (마우스 휠·드래그, 터치 핀치)
  useEffect(() => {
    const el = ref.current;
    if (!el || size.w === 0) return;
    const z = d3zoom<HTMLDivElement, unknown>()
      .scaleExtent([1, maxK])
      .extent([[0, 0], [size.w, size.h]])
      .translateExtent([[0, 0], [scale.width, size.h]])
      // 가로 스크롤(트랙패드 좌우 밀기)은 확대가 아니라 이동으로 처리한다
      .filter((e: Event) => {
        const target = e.target as Element | null;
        if (target?.closest?.('.tl-mini, .tl-band-labels, .tl-world-pop, .tl-peek, .tl-hidden-list')) return false;
        if (e.type === 'wheel' && !(e as WheelEvent).ctrlKey) {
          const box = target?.closest?.('.tl-band-scroll');
          if (box && box.scrollHeight > box.clientHeight && Math.abs((e as WheelEvent).deltaY) > Math.abs((e as WheelEvent).deltaX)) return false;
        }
        if (e.type === 'wheel') {
          const w = e as WheelEvent;
          return w.ctrlKey || Math.abs(w.deltaY) >= Math.abs(w.deltaX);
        }
        return !(e as MouseEvent).button;
      })
      .on('zoom', (e) => setTransform(e.transform));
    const sel = select(el);
    sel.call(z).on('dblclick.zoom', null);
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        z.translateBy(sel, -e.deltaX / transformRef.current.k, 0);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    zoomRef.current = z;
    setReady(true);
    // 크기나 척도가 바뀌어도 화면 가운데에 있던 시점을 그대로 가운데에 둔다
    const prev = prevViewRef.current;
    const cur = transformRef.current;
    let next = cur;
    if (prev && (prev.scale !== scale || prev.w !== size.w)) {
      const centerT = prev.scale.invert((prev.w / 2 - cur.x) / cur.k);
      next = zoomIdentity.translate(size.w / 2 - scale.x(centerT) * cur.k, 0).scale(cur.k);
    }
    next = clampTransform(Math.min(Math.max(next.k, 1), maxK), next.x, scale.width, size.w);
    prevViewRef.current = { scale, w: size.w };
    z.transform(sel, next);
    return () => {
      el.removeEventListener('wheel', onWheel);
      sel.on('.zoom', null);
    };
  }, [size.w, size.h, scale, maxK]);

  // 사건으로 화면 옮기기
  // 타임라인이 숨겨져 있으면(좁은 화면에서 지도·관계 보기, 너비 0) 계산이 틀어지므로
  // 다시 보일 때까지 미뤘다가 그때 한 번 적용한다
  const appliedNonceRef = useRef<number | null>(null);
  // 직전 렌더의 너비 (숨겨졌다가 다시 보일 때는 애니메이션 없이 바로 옮긴다)
  const prevFocusWidthRef = useRef(size.w);
  useEffect(() => {
    const el = ref.current;
    const z = zoomRef.current;
    if (!focus || !el || !z || !ready || size.w === 0) return;
    if (appliedNonceRef.current === focus.nonce) return;
    const deferred = prevFocusWidthRef.current === 0;
    appliedNonceRef.current = focus.nonce;
    const animate = focus.animate && !deferred;
    // 기간으로 맞추기 (인물의 사건이 걸친 기간 등)
    if (focus.range) {
      const x0 = scale.x(focus.range[0]);
      const x1 = scale.x(focus.range[1]);
      const k = Math.min(Math.max((size.w * 0.96) / Math.max(x1 - x0, 1), 1), maxK);
      const t = clampTransform(k, size.w * 0.02 - x0 * k, scale.width, size.w);
      const sel = select(el);
      if (animate) sel.transition().duration(650).call(z.transform, t);
      else sel.call(z.transform, t);
      return;
    }
    const span = focus.id ? spans.get(focus.id) : undefined;
    if (!span) return;
    const [s, e] = span;
    const seg = scale.segmentAt(s);
    const duration = Math.max(e - s, 0.5);
    const wantPxPerYear = Math.min(Math.max((size.w * 0.35) / duration, 40), 1500);
    const k = Math.min(Math.max(wantPxPerYear / scale.pxPerYear(seg), 1), maxK);
    const center = scale.x((s + e) / 2) * k;
    const t = clampTransform(k, size.w / 2 - center, scale.width, size.w);
    const sel = select(el);
    if (animate) sel.transition().duration(650).call(z.transform, t);
    else sel.call(z.transform, t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.nonce, ready, size.w]);
  useEffect(() => {
    prevFocusWidthRef.current = size.w;
  });

  useEffect(() => {
    if (!onViewChange || size.w === 0) return;
    const { k, x } = transform;
    onViewChange([scale.invert(-x / k), scale.invert((size.w - x) / k)]);
  }, [transform, scale, size.w, onViewChange]);

  // 미니맵을 누르거나 끌면 그 위치가 화면 가운데에 오도록 옮긴다 (확대 배율은 그대로)
  const miniJump = (x: number, animate: boolean) => {
    if (!ref.current || !zoomRef.current) return;
    const sel = select(ref.current);
    const worldX = Math.min(Math.max(x, 0), scale.width);
    if (animate) sel.transition().duration(300).call(zoomRef.current.translateTo, worldX, size.h / 2);
    else sel.call(zoomRef.current.translateTo, worldX, size.h / 2);
  };

  const zoomBy = (factor: number) => {
    if (ref.current && zoomRef.current) select(ref.current).transition().duration(250).call(zoomRef.current.scaleBy, factor);
  };
  const fitRange = (t0: number, t1: number) => {
    if (!ref.current || !zoomRef.current) return;
    const x0 = scale.x(t0);
    const x1 = scale.x(t1);
    const k = Math.min(Math.max((size.w * 0.96) / (x1 - x0), 1), maxK);
    const t = clampTransform(k, size.w * 0.02 - x0 * k, scale.width, size.w);
    select(ref.current).transition().duration(500).call(zoomRef.current.transform, t);
  };

  const { k, x: tx } = transform;
  const toScreen = (t: number) => scale.x(t) * k + tx;

  const items = useMemo(() => {
    if (size.w === 0) return [];
    const margin = 400;
    return events
      // 1년이 DETAIL_MIN_PX_PER_YEAR 픽셀보다 좁게 보일 만큼 축소했으면 상세 사건은 숨긴다
      .filter((e) => {
        if (!passesFilter(e, filter, selectedId)) return false;
        if (e.importance === 'core' || e.id === selectedId || relatedIds.has(e.id)) return true;
        const seg = scale.segmentAt(spans.get(e.id)![0]);
        return scale.pxPerYear(seg) * k >= DETAIL_MIN_PX_PER_YEAR;
      })
      .map((e) => {
        const [s, en] = spans.get(e.id)!;
        const x0 = toScreen(s);
        const x1 = toScreen(en);
        return {
          id: e.id,
          // 선택한 사건은 상세 사건이어도 핵심처럼 먼저 자리를 잡는다
          core: e.importance === 'core' || e.id === selectedId,
          // 고른 사건·인물과 연결된 사건(주황)은 이름을 먼저 달아 "+N" 묶음에 묻히지 않게 한다
          pin: e.id === selectedId || relatedIds.has(e.id),
          band: bandOf(e),
          // 왼쪽 밖에서 시작하는 기간 사건은 이름이 왼쪽 끝에 붙으므로 그 자리로 계산한다 (renderEvent와 같은 규칙)
          x0: x0 < 4 && x1 > 80 ? 4 : x0,
          x1,
          labelWidth: estimateLabelWidth(e.title),
        };
      })
      .filter((i) => i.x1 > -margin && i.x0 < size.w + margin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, spans, scale, k, tx, size.w, selectedId, filter, relatedIds]);

  // 세로축: 분야별 띠 (정치·제도 / 전쟁·외교 / 경제·사회 / 문화).
  // 띠마다 필요한 높이(이름을 다 놓는 줄 수)만큼 나누되, 확대·이동하는 동안에는 높이를 고정하고
  // 멈춘 뒤에만 바꾼다 (움직일 때마다 사건이 위아래로 튀지 않도록).
  // 띠 이름표 자리: 각 띠의 첫 줄 왼쪽은 이름표가 차지하므로 사건 이름을 거기 놓지 않는다
  const coarse = useMemo(() => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches, []);
  const labelReserve = useMemo(
    () => Object.fromEntries(BANDS.map((b) => [b.id, bandLabelWidth(b.label, coarse)])) as Record<BandId, number>,
    [coarse],
  );
  const liveDemand = useMemo(() => {
    // 띠마다 화면에 보이는 사건의 이름을 모두 놓는 데 필요한 높이
    const need: Partial<Record<BandId, number>> = {};
    const visible = items.filter((i) => i.x1 > 0 && i.x0 < size.w);
    for (const band of new Set(visible.map((i) => i.band))) {
      const placed = layoutLanes(visible.filter((i) => i.band === band), 500, labelReserve[band]);
      const lanes = placed.reduce((m, p) => (p.mode === 'full' ? Math.max(m, p.lane + 1) : m), 0);
      need[band] = lanes * LANE_H + BAND_DOT_H + 8;
    }
    return JSON.stringify(need);
  }, [items, size.w, labelReserve]);
  const [settledDemand, setSettledDemand] = useState('{}');
  useEffect(() => {
    const t = setTimeout(() => setSettledDemand(liveDemand), 350);
    return () => clearTimeout(t);
  }, [liveDemand]);
  const demandKey = settledDemand === '{}' ? liveDemand : settledDemand;
  // 띠 펼쳐보기: 띠를 펼치면 그 띠에 보이는 사건 이름을 모두(줄 수 제한 없이) 보여 준다.
  // 띠마다 따로 펼치고 접으며, 하나를 펼쳐도 다른 띠는 그대로 둔다. 펼친 띠가 넘치면 그 안에서 위아래로 스크롤한다.
  const [expandedBands, setExpandedBands] = useState<BandId[]>([]);
  const shownBands = filter.bands;
  const expandedList = useMemo(
    () => expandedBands.filter((id) => shownBands.length === 0 || shownBands.includes(id)),
    [expandedBands, shownBands],
  );
  // 세계사 띠 높이. 분야 띠도 펼쳐 두었으면 둘 다 들어가지 않을 때 필요한 높이 비율대로 나눈다
  // 펼친 띠의 줄 간격. 펼친 띠가 모두 들어가지 않으면 줄 간격을 좁혀 한 화면에 맞춘다 (띠 안 스크롤을 피한다).
  // 가장 좁혀도 모자랄 때만 펼친 띠 안에서 스크롤한다
  const spacing = useMemo(() => {
    const full = { korean: LANE_H, world: WORLD_LANE_H };
    if (!worldExpanded && expandedList.length === 0) return full;
    const need = JSON.parse(demandKey) as Partial<Record<BandId, number>>;
    const lanesOf = (id: BandId) => Math.max(2, Math.round(((need[id] ?? 0) - BAND_DOT_H - 8) / LANE_H));
    const shown = BANDS.filter((b) => shownBands.length === 0 || shownBands.includes(b.id));
    const rest = shown.filter((b) => !expandedList.includes(b.id));
    const koreanLines = expandedList.reduce((sum, id) => sum + lanesOf(id), 0) * LANE_H;
    const worldLines = (worldExpanded ? worldLanes : 0) * WORLD_LANE_H;
    const lines = koreanLines + worldLines;
    if (lines === 0) return full;
    const fixed =
      (showWorld ? (worldExpanded ? WORLD_EXPANDED_LANES_TOP + 10 : WORLD_H) : 0) + expandedList.length * (BAND_DOT_H + 8);
    const avail = size.h - controlsRow - TOP;
    const restKeep = rest.reduce((sum, b) => sum + Math.min(Math.max(need[b.id] ?? 0, COLLAPSED_BAND_H), LANE_H * 2 + BAND_DOT_H + 8), 0);
    return fitLineSpacing({
      avail: avail - fixed,
      restKeep,
      restMin: rest.length * COLLAPSED_BAND_H,
      koreanLines: koreanLines / LANE_H,
      worldLines: worldLines / WORLD_LANE_H,
      korean: [MIN_LANE_H, LANE_H],
      world: [MIN_WORLD_LANE_H, WORLD_LANE_H],
    });
  }, [worldExpanded, expandedList, demandKey, shownBands, worldLanes, showWorld, size.h, controlsRow]);
  // 띠마다 필요한 높이: 펼친 띠는 좁힌 줄 간격으로 다시 잰다
  const needKey = useMemo(() => {
    const need = JSON.parse(demandKey) as Partial<Record<BandId, number>>;
    if (spacing.korean === LANE_H) return demandKey;
    for (const id of expandedList) {
      const lanes = Math.round(((need[id] ?? 0) - BAND_DOT_H - 8) / LANE_H);
      need[id] = lanes * spacing.korean + BAND_DOT_H + 8;
    }
    return JSON.stringify(need);
  }, [demandKey, expandedList, spacing.korean]);
  const worldH = useMemo(() => {
    if (!worldExpanded) return WORLD_H;
    const want = worldExpandedHeight(worldLanes, spacing.world);
    const need = JSON.parse(needKey) as Partial<Record<BandId, number>>;
    const minExpanded = spacing.korean * 2;
    const koreanWant = expandedList.reduce((s, id) => s + Math.max(need[id] ?? 0, minExpanded), 0);
    const avail = size.h - controlsRow - TOP - COLLAPSED_BAND_H * (shownBandCount - expandedList.length);
    if (want + koreanWant <= avail) return want;
    const share = koreanWant > 0 ? (avail * want) / (want + koreanWant) : avail;
    return Math.max(WORLD_H, Math.min(want, share, avail - minExpanded * expandedList.length));
  }, [worldExpanded, worldLanes, needKey, expandedList, size.h, controlsRow, shownBandCount, spacing]);
  const bandsTop = TOP + (showWorld ? worldH : 0);
  const isExpanded = (id: BandId) => expandedList.includes(id);
  const toggleBand = (id: BandId) =>
    setExpandedBands((cur) => (cur.includes(id) ? cur.filter((b) => b !== id) : [...cur, id]));

  // 고른 사건과 연결된 사건(인물 모드면 그 인물의 사건)이 있는 띠
  const pinnedBands = useMemo(() => {
    const ids = new Set([...relatedIds, ...(selectedId ? [selectedId] : [])]);
    return new Set(events.filter((e) => ids.has(e.id) && passesFilter(e, filter, selectedId)).map((e) => bandOf(e)));
  }, [events, relatedIds, selectedId, filter]);
  const boxes = useMemo(() => {
    if (size.w === 0) return [];
    const top = bandsTop - 6;
    const height = Math.max(size.h - controlsRow - bandsTop, 0);
    const normal = bandBoxes(top, height, JSON.parse(demandKey), LANE_H + 6, shownBands);
    if (expandedList.length === 0) {
      // 화면이 낮아 띠마다 두 줄도 못 놓을 때(폰에서 시트를 올렸을 때 등) 사건을 고르거나 인물을 보고 있으면,
      // 고른 사건·연결된 사건이 없는 띠는 점 한 줄로 접고 그 높이를 연결된 사건이 있는 띠에 준다
      const thin = normal.length > 0 && height / normal.length < LANE_H * 2 + BAND_DOT_H + 8;
      if (!thin || pinnedBands.size === 0) return normal;
      const loud = normal.filter((b) => pinnedBands.has(b.id)).map((b) => b.id);
      const quiet = normal.length - loud.length;
      if (quiet === 0 || loud.length === 0) return normal;
      const sub = new Map(
        bandBoxes(top, height - COLLAPSED_BAND_H * quiet, JSON.parse(demandKey), LANE_H + 6, loud).map((b) => [b.id, b.height]),
      );
      let y = top;
      return normal.map((b) => {
        const h = sub.get(b.id) ?? COLLAPSED_BAND_H;
        const box = { ...b, top: y, height: h, quiet: !sub.has(b.id) };
        y += h;
        return box;
      });
    }
    return bandBoxesWithExpanded(top, height, JSON.parse(needKey), expandedList, shownBands, {
      minHeight: LANE_H + 6,
      collapsedH: COLLAPSED_BAND_H,
      keepH: LANE_H * 2 + BAND_DOT_H + 8,
      minExpandedH: spacing.korean * 2,
    });
  }, [demandKey, needKey, size.w, size.h, shownBands, expandedList, bandsTop, controlsRow, pinnedBands, spacing.korean]);

  const placements = useMemo(() => {
    const out: (Placement & { band: BandId })[] = [];
    for (const box of boxes) {
      const lanes = 'quiet' in box && box.quiet
        ? 0
        : expandedList.includes(box.id)
          ? 500 // 사실상 제한 없음: 모든 사건이 이름과 함께 놓인다
          : // 높이에 맞는 줄 수. 다른 띠를 펼쳐 이 띠가 점 한 줄로 줄었으면 이름 없이 점만 둔다
            Math.max(expandedList.length > 0 || worldExpanded ? 0 : 1, Math.floor((box.height - BAND_DOT_H - 4) / LANE_H));
      // 펼친 띠는 화면에 보이는 사건만 줄에 놓는다. 띠 높이(필요한 줄 수)도 보이는 사건으로 재므로,
      // 화면 밖 사건이 줄을 차지해 띠 안이 넘치거나 빈 줄이 생기지 않는다
      const inBand = items.filter(
        (i) => i.band === box.id && (!expandedList.includes(box.id) || (i.x1 > 0 && i.x0 < size.w)),
      );
      for (const p of layoutLanes(inBand, lanes, labelReserve[box.id])) out.push({ ...p, band: box.id });
    }
    return out;
  }, [items, boxes, expandedList, worldExpanded, labelReserve, size.w]);
  const expandedLanes = useMemo(() => {
    const out = new Map<BandId, number>();
    for (const p of placements) if (p.mode === 'full' && expandedList.includes(p.band)) out.set(p.band, Math.max(out.get(p.band) ?? 0, p.lane + 1));
    return out;
  }, [placements, expandedList],
  );
  const boxById = new Map(boxes.map((b) => [b.id, b]));

  // 이름을 못 단 사건(점으로 남은 핵심 사건, 자리가 없어 빠진 상세 사건)은 띠 맨 아래 점 줄에 모은다.
  // 가까이 몰려 있으면 "+N" 묶음 하나로 보여 주고, 누르면 목록을 연다. 펼친 띠에는 숨은 사건이 없다.
  const marks = useMemo(() => {
    const full = new Set(placements.filter((p) => p.mode === 'full').map((p) => p.id));
    // 고른 사건과 연결된 사건은 이름을 못 달았더라도 묶음에 넣지 않고 따로 점으로 둔다
    const keep = new Set([...(selectedId ? [selectedId] : []), ...relatedIds]);
    const out: { band: BandId; mark: HiddenMark }[] = [];
    for (const box of boxes) {
      if (expandedList.includes(box.id)) continue;
      const hidden = items
        .filter((i) => i.band === box.id && !full.has(i.id))
        .map((i) => ({ id: i.id, x: scale.x(spans.get(i.id)![0]) * k + tx, core: i.core }));
      for (const mark of hiddenMarks(hidden, keep)) out.push({ band: box.id, mark });
    }
    return out;
  }, [placements, items, boxes, expandedList, selectedId, relatedIds, scale, spans, k, tx]);

  // 점만 있는 사건의 이름 말풍선 (손가락: 한 번 누르면 이름, 한 번 더 누르면 상세 / 마우스: 올리면 이름)
  const [peek, setPeek] = useState<{ id: string; pinned: boolean } | null>(null);
  // "+N" 묶음 목록
  const [list, setList] = useState<{ band: BandId; ids: string[] } | null>(null);
  const pointerTypeRef = useRef('mouse');
  const pinnedOpen = (peek?.pinned ?? false) || list !== null;
  useEffect(() => {
    if (!pinnedOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (target?.closest?.('.tl-peek, .tl-hidden-list, .tl-event.dot-only, .tl-hidden-badge')) return;
      setPeek(null);
      setList(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPeek(null);
        setList(null);
      }
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [pinnedOpen]);
  const openDetail = (id: string) => {
    setPeek(null);
    setList(null);
    onSelect(id);
  };

  const byId = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const tickList = size.w > 0 ? ticks(scale, k, -tx / k, (size.w - tx) / k) : [];
  const hasSelection = dimOthers;
  const now = new Date().getFullYear();

  const eventClass = (id: string) =>
    [
      'tl-event',
      byId.get(id)!.importance === 'core' ? 'core' : 'detail',
      id === selectedId ? 'selected' : '',
      relatedIds.has(id) ? 'related' : '',
      hasSelection && id !== selectedId && !relatedIds.has(id) ? 'dim' : '',
    ].join(' ');

  /** 이름 없이 점 줄에 놓인 사건 (숨은 사건 하나) */
  function renderDot(band: BandId, m: Extract<HiddenMark, { kind: 'dot' }>) {
    const box = boxById.get(band)!;
    const e = byId.get(m.id)!;
    return (
      <button
        key={m.id}
        className={`${eventClass(m.id)} dot-only ${peek?.id === m.id ? 'peeked' : ''}`}
        style={{ left: m.x - 5, top: box.top + box.height - BAND_DOT_H }}
        onPointerDown={(ev) => (pointerTypeRef.current = ev.pointerType)}
        onPointerEnter={(ev) => {
          if (ev.pointerType === 'mouse') setPeek((cur) => (cur?.pinned ? cur : { id: m.id, pinned: false }));
        }}
        onPointerLeave={(ev) => {
          if (ev.pointerType === 'mouse') setPeek((cur) => (cur && !cur.pinned && cur.id === m.id ? null : cur));
        }}
        onClick={(ev) => {
          // 마우스·키보드는 바로 상세를 연다 (이름은 마우스를 올리면 이미 보인다)
          const touch = ev.detail > 0 && pointerTypeRef.current !== 'mouse';
          if (!touch || (peek?.id === m.id && peek.pinned)) openDetail(m.id);
          else {
            setList(null);
            setPeek({ id: m.id, pinned: true });
          }
        }}
        onDoubleClick={() => onOpenRelations?.(m.id)}
        aria-label={e.title}
      />
    );
  }

  /** "+N" 묶음 */
  function renderCluster(band: BandId, m: Extract<HiddenMark, { kind: 'cluster' }>) {
    const box = boxById.get(band)!;
    const open = list?.ids[0] === m.ids[0] && list.ids.length === m.ids.length;
    const lit = m.ids.some((id) => id === selectedId || relatedIds.has(id));
    const cls = ['tl-hidden-badge', open ? 'open' : '', lit ? 'related' : '', hasSelection && !lit ? 'dim' : ''].join(' ');
    return (
      <button
        key={`c-${m.ids[0]}`}
        className={cls}
        style={{ left: m.x - 6, top: box.top + box.height - BAND_DOT_H - 3 }}
        onClick={() => {
          setPeek(null);
          setList(open ? null : { band, ids: m.ids });
        }}
        aria-expanded={open}
        aria-label={`이름이 가려진 사건 ${m.ids.length}개 목록 보기`}
        title={m.ids.map((id) => byId.get(id)!.title).join(', ')}
      >
        +{m.ids.length}
      </button>
    );
  }

  /** 말풍선과 목록을 띄울 위치 (점 줄 위아래 중 넓은 쪽) */
  const popoverStyle = (band: BandId, x: number, width: number) => {
    const box = boxById.get(band)!;
    const left = Math.min(Math.max(x - 16, 8), Math.max(size.w - width - 8, 8));
    return { left, width: Math.min(width, size.w - 16), ...popoverPlacement(box.top + box.height - BAND_DOT_H, 10, MINI_H, size.h) };
  };

  // 말풍선은 그 사건이 아직 점으로만 있을 때만 띄운다 (확대해서 이름이 생기면 저절로 사라진다)
  const peekMark = peek ? marks.find((m) => m.mark.kind === 'dot' && m.mark.id === peek.id) : undefined;
  const listBox = list ? boxById.get(list.band) : undefined;

  /** 사건 하나를 그린다. top: 줄 0의 위치 (펼친 띠는 스크롤 상자 기준) */
  function renderEvent(p: Extract<Placement, { mode: 'full' }> & { band: BandId }, laneTop: number, laneH = LANE_H) {
    const e = byId.get(p.id)!;
    const [s, en] = spans.get(p.id)!;
    const x0 = toScreen(s);
    const barW = Math.max(toScreen(en) - x0, 0);
    const cls = eventClass(p.id);
    // 기간 사건이 왼쪽 화면 밖에서 시작하면 이름을 왼쪽 끝에 붙여 둔다
    const clipped = x0 < 4 && x0 + barW > 80;
    const top = laneTop + p.lane * laneH;
    // 줄 간격을 좁힌 펼친 띠에서는 사건 단추도 그 간격만큼만 높게 한다
    const btnH = Math.min(24, laneH);
    return (
      <div key={p.id}>
        {barW > 8 && <span className={`tl-bar ${cls}`} style={{ left: x0, top: top + btnH / 2 - 3, width: barW }} />}
        <button
          className={`${cls} ${clipped ? 'clipped' : ''}`}
          style={{ left: clipped ? 4 : x0 - 5, top, ...(btnH < 24 ? { height: btnH } : {}) }}
          onClick={() => onSelect(p.id)}
          onDoubleClick={() => onOpenRelations?.(p.id)}
          aria-pressed={p.id === selectedId}
          title="더블클릭하면 연결 관계 그래프로 이동합니다"
        >
          <span className="tl-dot" />
          <span className="tl-label">{e.title}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="timeline"
      ref={ref}
      aria-label="한국사 타임라인. 휠이나 두 손가락으로 확대하고 끌어서 이동합니다.">
      {size.w > 0 && (
        <>
          <div
            className="tl-mini"
            role="slider"
            aria-label="전체 시대에서 지금 보는 위치. 누르거나 끌어서 이동합니다."
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((((-tx / k) + size.w / k / 2) / scale.width) * 100)}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              miniJump(e.clientX - e.currentTarget.getBoundingClientRect().left, true);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                miniJump(e.clientX - e.currentTarget.getBoundingClientRect().left, false);
              }
            }}
          >
            {eras.map((era) => {
              const x0 = scale.x(yearToT(era.start));
              const x1 = scale.x(yearToT(era.end ?? now + 1));
              return <span key={era.id} className="tl-mini-era" style={{ left: x0, width: Math.max(x1 - x0, 1), background: era.color }} />;
            })}
            <span
              className="tl-mini-view"
              style={{ left: Math.max(-tx / k, 0), width: Math.max(Math.min(size.w / k, size.w), 6) }}
            />
          </div>
          <div className="tl-eras">
            {eras.map((era) => {
              const t0 = yearToT(era.start);
              const t1 = yearToT(era.end ?? now + 1);
              const x0 = toScreen(t0);
              const x1 = toScreen(t1);
              if (x1 < 0 || x0 > size.w) return null;
              const left = Math.max(x0, 0);
              const width = Math.min(x1, size.w) - left;
              return (
                <button
                  key={era.id}
                  className="tl-era"
                  style={{ left, width, background: era.color }}
                  onClick={() => fitRange(t0, t1)}
                  title={`${era.name}로 확대`}
                >
                  {width > 40 && <span>{era.name}</span>}
                </button>
              );
            })}
          </div>
          <div className="tl-axis">
            {tickList.map((tk) => (
              <div key={tk.t} className="tl-tick" style={{ left: toScreen(tk.t) }}>
                {tk.label}
              </div>
            ))}
          </div>
          {showWorld && (
            <WorldBand
              world={world}
              koreanById={byId}
              scale={scale}
              k={k}
              tx={tx}
              width={size.w}
              top={TOP - 6}
              height={worldH}
              expanded={worldExpanded}
              expandedLaneH={spacing.world}
              onExpandedLanes={setWorldLanes}
              onToggleExpand={() => setWorldExpanded(!worldExpanded)}
              detailMinPxPerYear={DETAIL_MIN_PX_PER_YEAR}
              onSelectKorean={(id) => (onSelectFocus ?? onSelect)(id)}
            />
          )}
          <div className="tl-bands" aria-hidden="true">
            {boxes.map((b, i) => (
              <div key={b.id} className={`tl-band ${i % 2 ? 'alt' : ''}`} style={{ top: b.top, height: b.height }} />
            ))}
          </div>
          {placements
            .filter((p): p is Extract<Placement, { mode: 'full' }> & { band: BandId } => !expandedList.includes(p.band) && p.mode === 'full')
            .map((p) => renderEvent(p, boxById.get(p.band)!.top + 4))}
          {marks.map(({ band, mark }) => (mark.kind === 'dot' ? renderDot(band, mark) : renderCluster(band, mark)))}
          {expandedList.map((id) => {
            const box = boxById.get(id);
            if (!box) return null;
            return (
              <div key={`scroll-${id}`} className="tl-band-scroll" style={{ top: box.top, height: box.height }}>
                <div style={{ height: (expandedLanes.get(id) ?? 0) * spacing.korean + 12 }} />
                {placements
                  .filter((p): p is Extract<Placement, { mode: 'full' }> & { band: BandId } => p.band === id && p.mode === 'full')
                  .map((p) => renderEvent(p, 4, spacing.korean))}
              </div>
            );
          })}
          {peekMark && peekMark.mark.kind === 'dot' && (() => {
            const e = byId.get(peekMark.mark.id)!;
            return (
              <div
                className={`tl-peek ${peek!.pinned ? 'pinned' : ''}`}
                style={popoverStyle(peekMark.band, peekMark.mark.x, 240)}
                role="tooltip"
              >
                <button onClick={() => openDetail(e.id)} tabIndex={peek!.pinned ? 0 : -1}>
                  <strong>{e.title}</strong>
                  <span className="tl-peek-when">{formatDate(e.date)}</span>
                  {peek!.pinned && <span className="tl-peek-more">눌러서 자세히 보기 ›</span>}
                </button>
              </div>
            );
          })()}
          {list && listBox && (() => {
            const entries = list.ids
              .filter((id) => byId.has(id))
              .sort((a, b) => spans.get(a)![0] - spans.get(b)![0])
              .map((id) => {
                const e = byId.get(id)!;
                return { id, title: e.title, when: formatDate(e.date), core: e.importance === 'core' };
              });
            const x = scale.x(spans.get(list.ids[0]!)![0]) * k + tx;
            return <HiddenList entries={entries} style={popoverStyle(list.band, x, 280)} onPick={openDetail} onClose={() => setList(null)} />;
          })()}
          {/* 띠 이름은 사건 위에 보이도록 마지막에 그린다 */}
          <div className="tl-band-labels">
            {boxes.map((b) => (
              <button
                key={b.id}
                className={`tl-band-label ${isExpanded(b.id) ? 'expanded' : ''}`}
                style={{ top: b.top }}
                onClick={() => toggleBand(b.id)}
                aria-pressed={isExpanded(b.id)}
                title={isExpanded(b.id) ? '접기' : `${b.label} 사건 이름을 모두 펼쳐 보기`}
              >
                {b.label}
                <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  {isExpanded(b.id) ? <path d="M3 7.5 6 4.5l3 3" /> : <path d="M3 4.5 6 7.5l3-3" />}
                </svg>
              </button>
            ))}
          </div>
          <div className={`tl-controls ${controlsRow ? 'row' : ''}`} style={controlsRow ? { height: controlsRow } : undefined}>
            <button onClick={() => zoomBy(2)} aria-label="확대">＋</button>
            <button onClick={() => zoomBy(0.5)} aria-label="축소">－</button>
            <button onClick={() => fitRange(scale.domain[0], scale.domain[1])}>전체</button>
            {world.length > 0 && !tooShortForWorld && (
              <button
                className="tl-world-toggle"
                aria-pressed={worldOn}
                onClick={() => {
                  setWorldOn(!worldOn);
                  saveWorldSetting(!worldOn);
                }}
                title={worldOn ? '세계사 띠 숨기기' : '같은 시기 세계사 보기'}
              >
                세계사
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
