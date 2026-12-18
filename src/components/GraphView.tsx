import { useEffect, useMemo, useRef, useState } from 'react';
import type { Core, ElementDefinition, EventObject, StylesheetJson } from 'cytoscape';
import type { Era, HistoryEvent, RelationType } from '../data/schema.ts';
import { formatDate } from '../data/format.ts';
import { buildEgoGraph, roleLayout } from '../lib/graphData.ts';
import { buildFullGraph, neighborIds, timeAxisLayout, type AxisLayout } from '../lib/fullGraph.ts';
import { bandOf } from '../lib/bands.ts';
import { estimateLabelWidth } from '../lib/layout.ts';
import { TimeScale, buildSegments, eventSpan, ticks, yearToT } from '../lib/timeScale.ts';
import { onThemeChange } from '../lib/theme.ts';

interface Props {
  events: HistoryEvent[];
  eras: Era[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** 그래프 칸이 화면에 보이는지 (숨겨져 있을 때 크기 계산을 미룬다) */
  visible: boolean;
  /** 처음 보일 모양. 연결 관계 페이지는 '전체'로 연다 */
  initialMode?: Mode;
  /** 사건을 아직 고르지 않았을 때 어디서 고르는지 알려 주는 글 (페이지마다 다르다) */
  pickHint?: string;
}

const EDGE_LABEL: Record<RelationType, string> = {
  part_of: '하위 → 상위',
  followed_by: '이어짐',
  led_to: '원인 → 결과',
  related: '관련',
};

function cssVar(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** 좁은 화면(휴대폰)인지. 이때는 글씨를 키우고 처음에는 직접 연결만 보여 준다 */
const NARROW_QUERY = '(max-width: 767px)';
function isNarrow(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(NARROW_QUERY).matches;
}

function stylesheet(): StylesheetJson {
  // 휴대폰에서는 그래프가 작게 그려지므로 글씨를 조금 키운다
  const narrow = isNarrow();
  const fg = cssVar('--fg', '#1f1d1a');
  const bg = cssVar('--bg', '#fbfaf7');
  const muted = cssVar('--muted', '#6b665e');
  const accent = cssVar('--accent', '#3457c9');
  const related = cssVar('--related', '#d9822b');
  const line = cssVar('--line', '#e3dfd6');
  const bandAlt = cssVar('--band-alt', 'rgba(31, 29, 26, 0.04)');
  return [
    {
      selector: 'node',
      style: {
        label: 'data(label)',
        // 동그라미뿐 아니라 이름 글자를 눌러도 그 사건이 골라지게 한다
        'text-events': 'yes',
        'font-family': '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif',
        'font-size': narrow ? 13 : 11,
        color: fg,
        'text-valign': 'bottom',
        'text-margin-y': 4,
        'text-wrap': 'wrap',
        'text-max-width': narrow ? '120px' : '96px',
        'text-background-color': bg,
        'text-background-opacity': 0.85,
        'text-background-padding': '1px',
        width: 14,
        height: 14,
        'background-color': bg,
        'border-width': 2,
        'border-color': 'data(color)',
      },
    },
    { selector: 'node[?core]', style: { width: 18, height: 18, 'background-color': 'data(color)', 'font-weight': 'bold' } },
    { selector: 'node[depth = 2]', style: { opacity: 0.75 } },
    {
      selector: 'node[depth = 0]',
      style: {
        width: 26, height: 26, 'background-color': accent, 'border-color': accent, 'font-size': narrow ? 15 : 13, 'font-weight': 'bold', color: accent,
      },
    },
    { selector: 'node:active', style: { 'overlay-opacity': 0.1 } },
    {
      selector: 'edge',
      style: {
        width: 1.5,
        'line-color': line,
        'curve-style': 'bezier',
        'target-arrow-shape': 'triangle',
        'target-arrow-color': line,
        'arrow-scale': 0.9,
      },
    },
    { selector: 'edge[type = "part_of"]', style: { 'line-color': muted, 'target-arrow-color': muted, 'target-arrow-shape': 'triangle-backcurve', opacity: 0.6 } },
    { selector: 'edge[type = "followed_by"]', style: { 'line-color': accent, 'target-arrow-color': accent, width: 2 } },
    { selector: 'edge[type = "led_to"]', style: { 'line-color': related, 'target-arrow-color': related, width: 3 } },
    { selector: 'edge[type = "related"]', style: { 'line-style': 'dashed', 'line-color': muted, 'target-arrow-shape': 'none', opacity: 0.7 } },

    // ── 전체 그래프 ── (가로 연도, 세로 분야 띠. 겹침 순서를 직접 정한다)
    {
      selector: '.full',
      style: { 'z-index-compare': 'manual', 'transition-property': 'opacity', 'transition-duration': 200 },
    },
    {
      selector: 'node.band',
      style: {
        shape: 'rectangle', width: 'data(w)', height: 'data(h)', label: '', 'border-width': 0,
        'background-color': bandAlt, 'background-opacity': 1, events: 'no', 'text-events': 'no', 'z-index': 0,
      },
    },
    { selector: 'node.band.plain', style: { 'background-opacity': 0 } },
    {
      selector: 'node.eraline',
      style: {
        shape: 'rectangle', width: 1.5, height: 'data(h)', label: '', 'border-width': 0,
        'background-color': 'data(color)', 'background-opacity': 0.35, events: 'no', 'text-events': 'no', 'z-index': 1,
      },
    },
    {
      selector: 'node.era',
      style: {
        width: 1, height: 1, 'border-width': 0, 'background-opacity': 0, events: 'no', 'text-events': 'no', 'z-index': 12,
        'text-halign': 'right', 'text-valign': 'center', 'text-margin-x': 4, 'text-wrap': 'none',
        'font-size': narrow ? 14 : 13, 'font-weight': 'bold', color: 'data(color)', 'text-background-opacity': 0,
        'min-zoomed-font-size': 6,
      },
    },
    {
      selector: 'node.bandlabel',
      style: {
        width: 1, height: 1, 'border-width': 0, 'background-opacity': 0, events: 'no', 'text-events': 'no', 'z-index': 12,
        'text-halign': 'left', 'text-valign': 'center', 'text-wrap': 'none',
        'font-size': narrow ? 13 : 12, 'font-weight': 'bold', color: muted, 'text-background-opacity': 0,
        'min-zoomed-font-size': 6,
      },
    },
    {
      selector: 'node.ev',
      style: {
        width: 12, height: 12, 'border-width': 2, 'background-color': bg, 'z-index': 10,
        'text-halign': 'right', 'text-valign': 'center', 'text-margin-x': 5, 'text-margin-y': 0, 'text-wrap': 'none',
        'font-size': narrow ? 12 : 11, 'font-weight': 'normal', color: fg, 'text-background-opacity': 0,
        // 많이 축소하면 이름은 감추고 점만 남긴다
        'min-zoomed-font-size': 7,
      },
    },
    { selector: 'node.ev[?core]', style: { width: 15, height: 15, 'background-color': 'data(color)', 'font-size': narrow ? 13 : 12, 'font-weight': 'bold' } },
    // 관계가 하나도 없는 사건: 속이 빈 점선 동그라미, 흐린 이름
    { selector: 'node.ev[?iso]', style: { 'background-color': bg, 'border-style': 'dashed', color: muted } },
    {
      selector: 'edge.fe',
      style: {
        // 세로로 거의 겹치는 선(한 사건의 하위 사건 줄)은 왼쪽으로 휘게 해서 서로 구분되게 한다
        'curve-style': 'unbundled-bezier', 'control-point-distances': 'data(bend)', 'control-point-weights': 0.5,
        'arrow-scale': 0.7, opacity: 0.4, 'z-index': 5,
      },
    },
    { selector: 'edge.fe[type = "related"]', style: { opacity: 0.3 } },
    // 고른 사건과 상관없는 사건도 전체 흐름이 읽히도록 반쯤만 흐리게 한다 (너무 흐리면 흐름이 안 보인다)
    { selector: 'node.ev.faded', style: { opacity: 0.5 } },
    { selector: 'edge.fe.faded', style: { opacity: 0.18 } },
    { selector: 'edge.fe.hl', style: { opacity: 1, width: 2.5, 'arrow-scale': 1, 'z-index': 8 } },
    // 바로 이어진 사건은 이름을 굵게 해서 흐려진 사건과 구분한다
    { selector: 'node.ev.near', style: { 'z-index': 11, 'font-weight': 'bold', 'border-width': 3 } },
    {
      selector: 'node.ev.focus',
      style: {
        width: 22, height: 22, 'border-width': 3, 'border-color': accent, 'background-color': accent,
        color: accent, 'font-weight': 'bold', 'font-size': narrow ? 14 : 13, 'z-index': 13,
        'text-background-color': bg, 'text-background-opacity': 0.9, 'text-background-padding': '2px',
      },
    },
    { selector: 'node.ev.isohl', style: { 'border-color': related, 'border-width': 3, color: fg, 'z-index': 11 } },
  ];
}

/** 전체 그래프 가로 축척: 시대별 축척 단위 하나의 길이 (그래프 좌표) */
const FULL_PX_PER_UNIT = 2;
/** 시대 이름 줄의 높이 (첫 띠 위) */
const ERA_ROW = 34;
/** 전체 그래프 위쪽에 고정한 시대·연도 띠의 높이 (px) */
const AXIS_STRIP = 44;
/** 왼쪽에 고정한 분야 이름이 차지하는 폭 (px) */
const BAND_LABEL_W = 64;

export type Mode = 'ego' | 'full';

/**
 * 거의 세로로 놓인 선(같은 시기 사건끼리, 예: 전쟁과 그 하위 전투들)은 곧게 그리면 서로 겹친다.
 * 길이에 비례해 왼쪽(이름이 없는 쪽)으로 휘게 한다. 휘는 방향은 선의 방향 기준이므로 부호를 맞춘다.
 */
function edgeBend(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) >= 40 || Math.abs(dy) < 1) return 0;
  const size = Math.min(90, 10 + Math.abs(dy) * 0.15);
  return dy > 0 ? size : -size;
}

export default function GraphView({ events, eras, selectedId, onSelect, visible, initialMode = 'ego', pickHint = '타임라인이나 지도에서 사건을 고르면 그 사건과 연결된 사건들이 여기 나타납니다.' }: Props) {
  const elRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [depth, setDepth] = useState<1 | 2>(2);
  // 전체 그래프: 상세 사건도 보일지, 관계 없는 사건을 강조할지
  const [withDetail, setWithDetail] = useState(false);
  const [showIsolated, setShowIsolated] = useState(false);
  // 휴대폰에서는 2단계까지 보이면 사건이 너무 빽빽하므로 직접 연결부터 보여 준다
  useEffect(() => {
    if (isNarrow()) setDepth(1);
  }, []);
  // 칸 크기가 바뀔 때마다 늘어나 배치를 다시 한다
  const [sizeKey, setSizeKey] = useState(0);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  // 전체 그래프의 화면 위치를 처음 정했는지 (사건을 고를 때마다 화면이 튀지 않도록)
  const viewKeyRef = useRef('');
  // 전체 그래프에서 마지막으로 가운데에 맞춘 사건
  const centeredRef = useRef<string | null>(null);

  const byId = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const eraColor = useMemo(() => new Map(eras.map((e) => [e.id, e.color])), [eras]);
  const graph = useMemo(
    () => (mode === 'ego' && selectedId ? buildEgoGraph(events, selectedId, depth) : null),
    [events, selectedId, depth, mode],
  );

  // 전체 그래프: 그릴 사건과 선, 그리고 자리
  const full = useMemo(
    () => (mode === 'full' ? buildFullGraph(events, { includeDetail: withDetail, keepId: selectedId }) : null),
    [events, withDetail, selectedId, mode],
  );
  const scale = useMemo(() => {
    if (mode !== 'full' || events.length === 0 || eras.length === 0) return null;
    return new TimeScale(buildSegments(eras, events.map((e) => eventSpan(e.date)[0])), FULL_PX_PER_UNIT);
  }, [events, eras, mode]);
  const axis = useMemo<AxisLayout | null>(() => {
    if (!full || !scale) return null;
    return timeAxisLayout(
      full.nodeIds.map((id) => {
        const e = byId.get(id)!;
        const core = e.importance === 'core';
        return {
          id,
          x: scale.x(eventSpan(e.date)[0]),
          band: bandOf(e),
          core,
          labelWidth: estimateLabelWidth(e.title) * (core ? 1 : 0.92),
        };
      }),
    );
  }, [full, scale, byId]);

  // 그래프 칸을 처음 열 때 Cytoscape를 불러온다 (다른 화면만 보는 사람은 내려받지 않는다)
  useEffect(() => {
    if (!visible || (cyRef.current && !cyRef.current.destroyed())) return;
    let disposed = false;
    import('cytoscape').then(({ default: cytoscape }) => {
      if (disposed || !elRef.current) return;
      const cy = cytoscape({
        container: elRef.current,
        style: stylesheet(),
        minZoom: 0.3,
        maxZoom: 2.5,
        boxSelectionEnabled: false,
        autoungrabify: false,
      });
      cy.on('tap', 'node', (e) => onSelectRef.current(e.target.id()));
      // 다크 모드가 바뀌면 색을 다시 읽는다
      const off = onThemeChange(() => cy.style(stylesheet()));
      cy.one('destroy', off);
      // 칸 크기가 바뀌면(탭 전환, 창 크기) 다시 맞춘다
      let timer: ReturnType<typeof setTimeout> | undefined;
      const ro = new ResizeObserver(() => {
        if (!elRef.current || elRef.current.clientWidth === 0) return;
        clearTimeout(timer);
        timer = setTimeout(() => setSizeKey((k) => k + 1), 120);
      });
      ro.observe(elRef.current);
      cy.one('destroy', () => ro.disconnect());
      cyRef.current = cy;
      setReady(true);
    });
    return () => {
      disposed = true;
    };
  }, [visible]);

  useEffect(
    () => () => {
      cyRef.current?.destroy();
      cyRef.current = null;
      setReady(false);
    },
    [],
  );

  // 한 사건 그래프: 가운데 사건, 1단계, 2단계를 동심원(또는 역할별)으로 배치한다
  useEffect(() => {
    const cy = cyRef.current;
    if (mode !== 'ego' || !ready || !cy || cy.destroyed() || !visible || cy.width() === 0) return;
    viewKeyRef.current = '';
    cy.minZoom(0.3);
    cy.autoungrabify(false);
    cy.resize();
    cy.elements().remove();
    if (!graph || graph.nodes.length === 0) return;
    const elements: ElementDefinition[] = [
      ...graph.nodes.map((n) => {
        const e = byId.get(n.id)!;
        return {
          data: {
            id: n.id,
            label: e.title,
            depth: n.depth,
            core: e.importance === 'core',
            color: eraColor.get(e.era) ?? '#888888',
          },
        };
      }),
      ...graph.edges.map((ed) => ({
        data: { id: `${ed.type}:${ed.source}>${ed.target}`, source: ed.source, target: ed.target, type: ed.type },
      })),
    ];
    cy.add(elements);
    if (depth === 1 && selectedId) {
      const aspect = cy.width() / Math.max(cy.height(), 1);
      const pos = roleLayout(graph, selectedId, (id) => eventSpan(byId.get(id)!.date)[0], aspect);
      cy.layout({
        name: 'preset',
        positions: Object.fromEntries(pos),
        animate: true,
        animationDuration: 450,
        fit: true,
        padding: 40,
      }).run();
      // 노드가 적을 때 지나치게 크게 확대되지 않도록
      if (cy.zoom() > 1.1) cy.zoom({ level: 1.1, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
      cy.center();
      return;
    }
    cy.layout({
      name: 'concentric',
      concentric: (node) => 10 - Number(node.data('depth')),
      levelWidth: () => 1,
      minNodeSpacing: 70,
      spacingFactor: 1.15,
      // 1단계 고리가 가운데 사건에 너무 붙지 않도록 사건 수와 상관없이 최소 반지름을 둔다
      avoidOverlap: true,
      startAngle: (3 / 2) * Math.PI,
      animate: true,
      animationDuration: 450,
      fit: true,
      padding: 36,
    }).run();
  }, [mode, ready, visible, graph, byId, eraColor, depth, selectedId, sizeKey]);

  // 전체 그래프 그리기: 자리는 미리 계산해 두었으므로 그대로 놓는다
  useEffect(() => {
    const cy = cyRef.current;
    if (mode !== 'full' || !ready || !cy || cy.destroyed() || !visible || cy.width() === 0) return;
    if (!full || !axis || !scale) return;
    cy.resize();
    cy.minZoom(0.06);
    cy.autoungrabify(true);
    const last = axis.bands[axis.bands.length - 1];
    const totalH = last ? last.top + last.height : 0;
    const left = axis.x0 - 24;
    const right = axis.x1 + 24;
    const elements: ElementDefinition[] = [];
    axis.bands.forEach((b, i) => {
      elements.push({
        data: { id: `band:${b.id}`, w: right - left, h: b.height },
        position: { x: (left + right) / 2, y: b.top + b.height / 2 },
        classes: `full band${i % 2 === 0 ? ' plain' : ''}`,
      });
    });
    for (const era of eras) {
      const x = scale.x(yearToT(era.start));
      elements.push({
        data: { id: `eraline:${era.id}`, h: totalH + ERA_ROW, color: era.color },
        position: { x, y: (totalH - ERA_ROW) / 2 },
        classes: 'full eraline',
      });
    }
    for (const id of full.nodeIds) {
      const e = byId.get(id)!;
      elements.push({
        data: {
          id,
          label: e.title,
          core: e.importance === 'core',
          iso: full.isolated.has(id),
          color: eraColor.get(e.era) ?? '#888888',
        },
        position: axis.positions.get(id)!,
        classes: 'full ev',
      });
    }
    for (const ed of full.edges) {
      elements.push({
        data: {
          id: `${ed.type}:${ed.source}>${ed.target}`,
          source: ed.source,
          target: ed.target,
          type: ed.type,
          bend: edgeBend(axis.positions.get(ed.source)!, axis.positions.get(ed.target)!),
        },
        classes: 'full fe',
      });
    }
    cy.batch(() => {
      cy.elements().remove();
      cy.add(elements);
    });

    const key = `full:${withDetail}`;
    const sel = selectedId ? cy.getElementById(selectedId) : null;
    if (viewKeyRef.current !== key) {
      // 처음 열 때: 띠 전체 높이가 들어오도록 맞추되 이름이 읽힐 만큼은 확대한다
      viewKeyRef.current = key;
      const top = -ERA_ROW - 12;
      const modelH = totalH - top + 12;
      const narrow = isNarrow();
      const z = Math.min(1, Math.max(narrow ? 0.62 : 0.7, (cy.height() - AXIS_STRIP) / modelH));
      cy.zoom(z);
      if (sel && sel.nonempty()) {
        cy.center(sel);
        centeredRef.current = selectedId;
      } else {
        // 왼쪽(가장 이른 시기)부터 오른쪽으로 읽어 나가도록 띠 이름이 보이는 왼쪽 끝에 맞춘다
        const pad = 10;
        const fitsV = modelH * z <= cy.height() - AXIS_STRIP;
        // 폰처럼 좁은 화면에서는 사건이 거의 없는 선사 시대 대신 두 번째 시대(고조선)부터 보여 준다.
        // 위쪽 시대 줄에서 언제든 선사 시대로 돌아갈 수 있다
        const firstEra = [...eras].sort((a, b) => a.start - b.start)[1];
        const startX = narrow && firstEra ? Math.max(left, scale.x(yearToT(firstEra.start)) - 30) : left;
        cy.pan({
          x: pad + BAND_LABEL_W - startX * z,
          y: AXIS_STRIP + (fitsV ? (cy.height() - AXIS_STRIP - modelH * z) / 2 - top * z : pad - top * z),
        });
      }
    } else if (sel && sel.nonempty()) {
      // 다른 사건을 고르면 그 사건을 가운데로 옮긴다 (이웃 사건이 더해져 띠 높이가 바뀌어도 놓치지 않도록).
      // 같은 사건인데 칸 크기만 바뀌었으면 화면 밖으로 나갔을 때만 옮긴다
      const p = sel.position();
      const ext = cy.extent();
      const outside = p.x < ext.x1 || p.x > ext.x2 || p.y < ext.y1 || p.y > ext.y2;
      if (centeredRef.current !== selectedId || outside) {
        cy.stop();
        cy.animate({ center: { eles: sel } }, { duration: 400 });
      }
    }
    centeredRef.current = selectedId;
  }, [mode, ready, visible, full, axis, scale, byId, eraColor, eras, withDetail, selectedId, sizeKey]);

  // 전체 그래프 강조: 고른 사건과 바로 이어진 것만 진하게, 또는 관계 없는 사건만 진하게
  useEffect(() => {
    const cy = cyRef.current;
    if (mode !== 'full' || !ready || !cy || cy.destroyed() || !full) return;
    cy.batch(() => {
      const evs = cy.nodes('.ev');
      const fes = cy.edges('.fe');
      evs.removeClass('faded focus near isohl');
      fes.removeClass('faded hl');
      if (showIsolated) {
        evs.forEach((n) => {
          n.addClass(full.isolated.has(n.id()) ? 'isohl' : 'faded');
        });
        fes.addClass('faded');
        return;
      }
      if (!selectedId) return;
      const sel = cy.getElementById(selectedId);
      if (sel.empty()) return;
      const near = neighborIds(full.edges, selectedId);
      evs.forEach((n) => {
        if (n.id() === selectedId) n.addClass('focus');
        else if (near.has(n.id())) n.addClass('near');
        else n.addClass('faded');
      });
      fes.forEach((ed) => {
        ed.addClass(ed.data('source') === selectedId || ed.data('target') === selectedId ? 'hl' : 'faded');
      });
    });
  }, [mode, ready, full, selectedId, showIsolated, axis, sizeKey, visible]);

  // 전체 그래프의 화면 위치: 위쪽 시대·연도 띠와 왼쪽 분야 이름을 그래프와 함께 움직인다
  const [vp, setVp] = useState<{ zoom: number; x: number; y: number; w: number } | null>(null);
  useEffect(() => {
    const cy = cyRef.current;
    if (!ready || !cy) return;
    let raf = 0;
    const read = () => {
      raf = 0;
      if (cy.destroyed()) return;
      const p = cy.pan();
      setVp({ zoom: cy.zoom(), x: p.x, y: p.y, w: cy.width() });
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    cy.on('viewport resize', on);
    read();
    return () => {
      cancelAnimationFrame(raf);
      cy.off('viewport resize', on);
    };
  }, [ready]);
  const axisTicks = useMemo(() => {
    if (mode !== 'full' || !scale || !vp || vp.w === 0) return [];
    return ticks(scale, vp.zoom, -vp.x / vp.zoom, (vp.w - vp.x) / vp.zoom, 80);
  }, [mode, scale, vp]);
  const eraMarks = useMemo(() => {
    if (mode !== 'full' || !scale || !vp) return [];
    const xs = eras.map((era) => scale.x(yearToT(era.start)) * vp.zoom + vp.x);
    return eras
      .map((era, i) => {
        const x = xs[i]!;
        const next = xs[i + 1] ?? Infinity;
        // 시대가 화면 왼쪽으로 지나가도 끝날 때까지 이름을 왼쪽에 붙여 둔다
        return { era, left: Math.min(Math.max(x, BAND_LABEL_W), next - 70), visible: next > BAND_LABEL_W + 20 && x < vp.w };
      })
      .filter((m) => m.visible);
  }, [mode, scale, vp, eras]);
  const jumpToEra = (era: Era) => {
    const cy = cyRef.current;
    if (!cy || !scale || cy.destroyed()) return;
    const z = cy.zoom();
    cy.stop();
    cy.animate({ pan: { x: BAND_LABEL_W + 8 - scale.x(yearToT(era.start)) * z, y: cy.pan().y } }, { duration: 350 });
  };

  // 마우스를 올리면 사건 이름과 날짜를 보여준다
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  useEffect(() => {
    const cy = cyRef.current;
    if (!ready || !cy) return;
    const over = (e: EventObject) => {
      const p = e.target.renderedPosition();
      setHover({ id: e.target.id(), x: p.x, y: p.y });
    };
    const out = () => setHover(null);
    cy.on('mouseover', 'node', over);
    cy.on('mouseout', 'node', out);
    cy.on('pan zoom', out);
    return () => {
      cy.off('mouseover', 'node', over);
      cy.off('mouseout', 'node', out);
      cy.off('pan zoom', out);
    };
  }, [ready]);

  const hovered = hover ? byId.get(hover.id) : undefined;
  const shownEdges = mode === 'full' ? full?.edges : graph?.edges;
  const presentTypes = new Set(shownEdges?.map((e) => e.type));
  const isolatedCount = full?.isolated.size ?? 0;
  const isolatedCore = full ? [...full.isolated].filter((id) => byId.get(id)?.importance === 'core').length : 0;
  const selectedIsolated = mode === 'full' && selectedId !== null && full?.isolated.has(selectedId);

  return (
    <div className={`graph-wrap graph-mode-${mode}`}>
      <div
        ref={elRef}
        className="graph"
        role="img"
        aria-label={mode === 'full' ? '모든 사건의 연결 관계 그래프 (가로는 연도, 세로는 분야)' : '선택한 사건의 연결 관계 그래프'}
      />
      {mode === 'ego' && !selectedId && (
        <div className="graph-empty muted">
          <p>{pickHint}</p>
          <button type="button" className="graph-empty-action" onClick={() => setMode('full')}>
            전체 그래프에서 고르기
          </button>
        </div>
      )}
      {mode === 'full' && axis && vp && (
        <>
          <div className="graph-axis">
            <div className="graph-axis-eras">
              {eraMarks.map(({ era, left }) => (
                <button
                  key={era.id}
                  type="button"
                  style={{ left, color: era.color }}
                  onClick={() => jumpToEra(era)}
                  title={`${era.name} 시작으로 가기`}
                >
                  {era.name}
                </button>
              ))}
            </div>
            <div className="graph-axis-years" aria-hidden="true">
              {axisTicks.map((t) => {
                const x = scale!.x(t.t) * vp.zoom + vp.x;
                return x < BAND_LABEL_W ? null : (
                  <span key={t.t} style={{ left: x }}>
                    {t.label}
                  </span>
                );
              })}
            </div>
          </div>
          <div className="graph-bands" aria-hidden="true">
            {axis.bands.map((b) => {
              const top = (b.top + Math.min(b.height / 2, 18)) * vp.zoom + vp.y;
              return top < AXIS_STRIP + 4 ? null : (
                <span key={b.id} style={{ top }}>
                  {b.label}
                </span>
              );
            })}
          </div>
        </>
      )}
      {mode === 'ego' && selectedId && graph && graph.nodes.length <= 1 && (
        <div className="graph-empty muted">이 사건에는 아직 연결된 사건이 없습니다.</div>
      )}
      <div className="graph-toolbar">
        <div className="graph-controls" role="group" aria-label="그래프 범위">
          <button aria-pressed={mode === 'ego'} onClick={() => setMode('ego')} title="고른 사건과 그 주변만">
            한 사건
          </button>
          <button aria-pressed={mode === 'full'} onClick={() => setMode('full')} title="모든 사건을 연도·분야별로">
            전체
          </button>
        </div>
        {mode === 'ego' ? (
          <div className="graph-controls" role="group" aria-label="연결 단계">
            <button aria-pressed={depth === 1} onClick={() => setDepth(1)}>직접 연결</button>
            <button aria-pressed={depth === 2} onClick={() => setDepth(2)}>2단계까지</button>
          </div>
        ) : (
          <div className="graph-controls" role="group" aria-label="전체 그래프 보기 설정">
            <button
              aria-pressed={withDetail}
              onClick={() => setWithDetail((x) => !x)}
              title="핵심 사건만 보이다가, 켜면 상세 사건까지 모두 보입니다"
            >
              상세 사건도
            </button>
            <button
              aria-pressed={showIsolated}
              onClick={() => setShowIsolated((x) => !x)}
              title="관계가 하나도 적히지 않은 사건만 진하게 보기"
            >
              연결 없음 {isolatedCount}
            </button>
          </div>
        )}
      </div>
      {mode === 'ego' && graph && graph.truncated > 0 && (
        <div className="graph-note muted">사건이 많아 {graph.truncated}건은 생략했습니다.</div>
      )}
      {mode === 'full' && showIsolated && (
        <div className="graph-note muted">
          관계가 하나도 없는 사건 {isolatedCount}건 (핵심 {isolatedCore}건)
          {!withDetail && isolatedCount > isolatedCore && ' · 나머지는 ‘상세 사건도’를 켜면 보입니다'}
        </div>
      )}
      {mode === 'full' && !showIsolated && selectedIsolated && (
        <div className="graph-note muted">고른 사건에는 아직 연결된 사건이 없습니다.</div>
      )}
      {presentTypes.size > 0 && (
        <div className="graph-legend">
          {(['part_of', 'followed_by', 'led_to', 'related'] as const)
            .filter((t) => presentTypes.has(t))
            .map((t) => (
              <span key={t}>
                <i className={`gl-${t}`} />
                {EDGE_LABEL[t]}
              </span>
            ))}
          {mode === 'full' && isolatedCount > 0 && (
            <span>
              <i className="gl-isolated" />
              연결 없음
            </span>
          )}
        </div>
      )}
      {hovered && hover && (
        <div className="graph-tip" style={{ left: hover.x, top: hover.y - 16 }}>
          <strong>{hovered.title}</strong>
          <span>{formatDate(hovered.date)}</span>
        </div>
      )}
    </div>
  );
}

