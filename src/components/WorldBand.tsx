import { useEffect, useMemo, useRef, useState } from 'react';
import type { HistoryEvent, WorldEvent } from '../data/schema.ts';
import { TimeScale, eventSpan } from '../lib/timeScale.ts';
import {
  REGION_COLORS,
  WORLD_LANES,
  WORLD_LANE_H,
  WORLD_PERIOD_H,
  WORLD_EXPANDED_LANES_TOP,
  layoutWorldRow,
  periodDisplaySpans,
  worldLabelWidth,
  worldPoints,
} from '../lib/world.ts';
import { formatDate } from '../data/format.ts';
import { hiddenMarks } from '../lib/hidden.ts';
import HiddenList from './HiddenList.tsx';

interface Props {
  world: WorldEvent[];
  /** 팝업에서 이어지는 한국사 사건 이름을 보여 주려고 쓴다 */
  koreanById: Map<string, HistoryEvent>;
  scale: TimeScale;
  k: number;
  tx: number;
  width: number;
  top: number;
  height: number;
  /** 상세 사건이 나타나기 시작하는 확대 정도 (1년당 픽셀, 한국사 띠와 같은 값) */
  detailMinPxPerYear: number;
  /** 펼친 상태: 분야 띠를 펼칠 때처럼 사건 이름을 줄 수 제한 없이 모두 보여 준다 */
  expanded: boolean;
  onToggleExpand: () => void;
  /** 펼쳤을 때 쓰는 이름 줄 수를 알려 준다. 띠 높이를 그만큼만 잡아 아래에 빈칸이 남지 않게 한다 */
  onExpandedLanes?: (lanes: number) => void;
  /** 펼쳤을 때 이름 줄 간격. 화면에 다 들어가지 않으면 좁힌 값이 온다 */
  expandedLaneH?: number;
  onSelectKorean: (id: string) => void;
}

const PERIOD_H = WORLD_PERIOD_H;
/** 이름 줄 첫째 줄 위치 */
const LANES_TOP = WORLD_EXPANDED_LANES_TOP;
/** 이름 줄에 자리가 없는 핵심 사건 점을 놓는 맨 아래 점 줄 위치 */
const DOT_ROW_TOP = LANES_TOP + WORLD_LANES * WORLD_LANE_H + 2;
/** 왼쪽 위 '세계사' 이름표 너비. 시기 막대 줄에 놓고, 그 아래로 지나가는 왕조 이름은 이만큼 비켜 쓴다 */
const LABEL_W = 58;
/** 펼쳤을 때 줄 수 (사실상 제한 없음: 모든 사건이 이름과 함께 놓인다) */
const EXPANDED_LANES = 500;

/**
 * 세계사 띠: 시간 눈금 바로 아래 한 줄.
 * 위쪽에는 중국 왕조 막대, 아래쪽에는 세계 사건 점과 이름. 누르면 짧은 설명 팝업이 뜬다.
 */
export default function WorldBand({
  world,
  koreanById,
  scale,
  k,
  tx,
  width,
  top,
  height,
  detailMinPxPerYear,
  expanded,
  onToggleExpand,
  onExpandedLanes,
  expandedLaneH = WORLD_LANE_H,
  onSelectKorean,
}: Props) {
  const [pickedId, setPickedId] = useState<string | null>(null);
  // "+N" 묶음을 눌러 연 목록 (이름이 가려진 사건들)
  const [listIds, setListIds] = useState<string[] | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const toScreen = (t: number) => scale.x(t) * k + tx;

  const byId = useMemo(() => new Map(world.map((w) => [w.id, w])), [world]);
  const periods = useMemo(() => periodDisplaySpans(world.filter((w) => w.kind === 'period')), [world]);
  const points = useMemo(() => worldPoints(world), [world]);
  const spans = useMemo(() => new Map(points.map((w) => [w.id, eventSpan(w.date)])), [points]);

  // 사건: 이름 줄 두 개에 이름과 함께 놓고, 자리가 없는 핵심 사건은 맨 아래 점 줄에 점으로 둔다
  const placements = useMemo(() => {
    const items = points
      .filter((w) => {
        if (w.importance === 'core' || w.id === pickedId) return true;
        const seg = scale.segmentAt(spans.get(w.id)![0]);
        return scale.pxPerYear(seg) * k >= detailMinPxPerYear;
      })
      .map((w) => {
        const [s, e] = spans.get(w.id)!;
        return {
          id: w.id,
          core: w.importance === 'core' || w.id === pickedId,
          x: toScreen(s),
          x1: toScreen(e),
          labelWidth: worldLabelWidth(w.title),
        };
      });
    // 화면 밖 사건도 배치에는 넣어야 화면 가장자리 이름표가 서로 겹치지 않는다
    const xById = new Map(items.map((i) => [i.id, i.x]));
    const onScreen = (id: string) => {
      const x = xById.get(id)!;
      return x > -300 && x < width + 300;
    };
    const placed = layoutWorldRow(items, expanded ? EXPANDED_LANES : undefined);
    const full = new Set(placed.filter((p) => p.mode === 'full').map((p) => p.id));
    // 이름 줄에 못 들어간 사건(점으로 남은 핵심 사건, 빠진 상세 사건)은 점 줄에 모으고 몰린 곳은 "+N"으로 묶는다.
    // 펼친 띠에는 숨은 사건이 없다
    const hidden = items.filter((i) => !full.has(i.id) && onScreen(i.id)).map((i) => ({ id: i.id, x: i.x, core: i.core }));
    const fullOnScreen = placed.filter((p): p is Extract<typeof p, { mode: 'full' }> => p.mode === 'full' && onScreen(p.id));
    return {
      full: fullOnScreen,
      marks: expanded ? [] : hiddenMarks(hidden, new Set(pickedId ? [pickedId] : [])),
      lanes: fullOnScreen.reduce((m, p) => Math.max(m, p.lane + 1), 0),
      // 띠 높이용 줄 수: 화면 밖 사건까지 센다. 그래야 좌우로 끌 때 띠 높이가 들썩이지 않는다
      allLanes: placed.reduce((m, p) => (p.mode === 'full' ? Math.max(m, p.lane + 1) : m), 0),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, spans, scale, k, tx, width, pickedId, detailMinPxPerYear, expanded]);

  const expandedLanes = expanded ? placements.allLanes : 0;
  useEffect(() => {
    onExpandedLanes?.(expandedLanes);
  }, [expandedLanes, onExpandedLanes]);

  // 팝업 밖을 누르거나 Esc를 누르면 닫는다
  const anyOpen = pickedId !== null || listIds !== null;
  useEffect(() => {
    if (!anyOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (popRef.current?.contains(target) || target?.closest?.('.tl-world-item, .tl-hidden-list')) return;
      setPickedId(null);
      setListIds(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPickedId(null);
        setListIds(null);
      }
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [anyOpen]);

  const toggle = (id: string) => {
    setListIds(null);
    setPickedId((cur) => (cur === id ? null : id));
  };
  const picked = pickedId ? byId.get(pickedId) : undefined;

  // 팝업 세로 위치: 보통은 띠 바로 아래, 펼쳤을 때는 띠가 화면 대부분을 차지하므로 시기 막대 줄 바로 아래
  const popTop = expanded ? top + LANES_TOP + 4 : top + height + 4;
  // 팝업 위치: 고른 항목의 시작점 근처, 화면 밖으로 나가지 않게
  let popLeft = 8;
  const popWidth = Math.min(300, width - 16);
  if (picked) {
    const [s, e] = eventSpan(picked.date);
    const anchor = picked.kind === 'period' ? Math.min(Math.max(toScreen(s), 0), width) : toScreen(s);
    const x = picked.kind === 'period' ? Math.max(anchor, Math.min(toScreen(e), width) - popWidth) : anchor - 20;
    popLeft = Math.min(Math.max(x, 8), width - popWidth - 8);
  }

  const renderEvent = (p: { id: string; lane: number }, lanesTop: number, laneH = WORLD_LANE_H) => {
    const ev = byId.get(p.id)!;
    const [s, e] = spans.get(p.id)!;
    const x0 = toScreen(s);
    const barW = Math.max(toScreen(e) - x0, 0);
    const style = { ['--region' as string]: REGION_COLORS[ev.region] };
    const cls = `tl-world-item tl-world-event ${ev.importance} ${p.id === pickedId ? 'picked' : ''}`;
    const laneTop = lanesTop + p.lane * laneH;
    return (
      <div key={p.id}>
        {barW > 8 && <span className="tl-world-bar" style={{ ...style, left: x0, top: laneTop + laneH / 2 - 2, width: barW }} />}
        <button
          className={cls}
          style={{ ...style, left: x0 - 4, top: laneTop, height: laneH }}
          onClick={() => toggle(p.id)}
          aria-pressed={p.id === pickedId}
        >
          <span className="tl-world-dot" />
          <span className="tl-world-name">{ev.title}</span>
        </button>
      </div>
    );
  };

  return (
    <>
      <div className="tl-world" style={{ top, height }}>
        <button
          className={`tl-world-item tl-world-label ${expanded ? 'expanded' : ''}`}
          style={{ top: 2, width: LABEL_W, height: PERIOD_H }}
          onClick={() => {
            setPickedId(null);
            setListIds(null);
            onToggleExpand();
          }}
          aria-pressed={expanded}
          title={expanded ? '접기' : '세계사 사건 이름을 모두 펼쳐 보기'}
        >
          세계사
          <svg viewBox="0 0 12 12" width="9" height="9" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            {expanded ? <path d="M3 7.5 6 4.5l3 3" /> : <path d="M3 4.5 6 7.5l3-3" />}
          </svg>
        </button>
        {periods.map((p) => {
          const x0 = toScreen(p.start);
          const x1 = toScreen(p.end);
          if (x1 < 0 || x0 > width) return null;
          const left = Math.max(x0, 0);
          const w = Math.min(x1, width) - left;
          const ev = byId.get(p.id)!;
          // '세계사' 이름표 밑을 지나는 막대는 이름을 이름표 오른쪽부터 쓴다
          const nameShift = Math.max(LABEL_W - left, 0);
          return (
            <button
              key={p.id}
              className={`tl-world-item tl-world-period ${p.id === pickedId ? 'picked' : ''}`}
              style={{
                left,
                width: Math.max(w, 2),
                top: 2,
                height: PERIOD_H,
                paddingLeft: 6 + nameShift,
                ['--region' as string]: REGION_COLORS[ev.region],
              }}
              onClick={() => toggle(p.id)}
              aria-pressed={p.id === pickedId}
              aria-label={`${ev.title} (${formatDate(ev.date)})`}
            >
              {w - nameShift > 26 && <span>{ev.title}</span>}
            </button>
          );
        })}
        {!expanded && placements.full.map((p) => renderEvent(p, LANES_TOP))}
        {expanded && (
          <div className="tl-band-scroll tl-world-scroll" style={{ top: LANES_TOP, height: Math.max(height - LANES_TOP, 0) }}>
            <div style={{ height: placements.lanes * expandedLaneH + 8 }} />
            {placements.full.map((p) => renderEvent(p, 2, expandedLaneH))}
          </div>
        )}
        {placements.marks.map((m) => {
          if (m.kind === 'dot') {
            const ev = byId.get(m.id)!;
            return (
              <button
                key={m.id}
                className={`tl-world-item tl-world-event ${ev.importance} ${m.id === pickedId ? 'picked' : ''} dot-only`}
                style={{ ['--region' as string]: REGION_COLORS[ev.region], left: m.x - 4, top: DOT_ROW_TOP + 2 }}
                onClick={() => toggle(m.id)}
                aria-label={ev.title}
                title={ev.title}
              />
            );
          }
          const open = listIds?.[0] === m.ids[0] && listIds.length === m.ids.length;
          return (
            <button
              key={`c-${m.ids[0]}`}
              className={`tl-world-item tl-hidden-badge world ${open ? 'open' : ''}`}
              style={{ left: m.x - 6, top: DOT_ROW_TOP - 1 }}
              onClick={() => {
                setPickedId(null);
                setListIds(open ? null : m.ids);
              }}
              aria-expanded={open}
              aria-label={`이름이 가려진 세계사 사건 ${m.ids.length}개 목록 보기`}
              title={m.ids.map((id) => byId.get(id)!.title).join(', ')}
            >
              +{m.ids.length}
            </button>
          );
        })}
      </div>
      {listIds && (() => {
        const entries = listIds
          .filter((id) => byId.has(id))
          .sort((a, b) => spans.get(a)![0] - spans.get(b)![0])
          .map((id) => {
            const ev = byId.get(id)!;
            return { id, title: ev.title, when: formatDate(ev.date), core: ev.importance === 'core', color: REGION_COLORS[ev.region] };
          });
        const listW = Math.min(280, width - 16);
        const x = toScreen(spans.get(listIds[0]!)![0]) - 16;
        return (
          <HiddenList
            entries={entries}
            style={{ left: Math.min(Math.max(x, 8), width - listW - 8), top: popTop, width: listW, maxHeight: '55%' }}
            onPick={(id) => {
              setListIds(null);
              setPickedId(id);
            }}
            onClose={() => setListIds(null)}
          />
        );
      })()}
      {picked && (
        <div
          ref={popRef}
          className="tl-world-pop"
          role="dialog"
          aria-label={picked.title}
          style={{ left: popLeft, top: popTop, width: popWidth, ['--region' as string]: REGION_COLORS[picked.region] }}
        >
          <button className="tl-world-pop-close" onClick={() => setPickedId(null)} aria-label="닫기">
            ×
          </button>
          <div className="tl-world-pop-meta">
            <span className="tl-world-chip">{picked.region}</span>
            <span>{formatDate(picked.date)}</span>
          </div>
          <strong className="tl-world-pop-title">{picked.title}</strong>
          <p>{picked.summary}</p>
          {picked.korea.some((id) => koreanById.has(id)) && (
            <div className="tl-world-pop-links">
              <span>이어지는 한국사</span>
              {picked.korea
                .filter((id) => koreanById.has(id))
                .map((id) => (
                  <button
                    key={id}
                    onClick={() => {
                      setPickedId(null);
                      onSelectKorean(id);
                    }}
                  >
                    {koreanById.get(id)!.title}
                  </button>
                ))}
            </div>
          )}
          <a className="tl-world-pop-source" href={picked.sources[0]!.url} target="_blank" rel="noreferrer">
            {picked.sources[0]!.name}
          </a>
        </div>
      )}
    </>
  );
}
