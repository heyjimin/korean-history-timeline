import { useEffect, useMemo, useState } from 'react';
import type { Era, HistoryEvent } from '../data/schema.ts';
import { formatDate } from '../data/format.ts';
import { collectEdges } from '../lib/graphData.ts';
import { neighborIds } from '../lib/fullGraph.ts';
import { eventFromQuery, graphPageUrl } from '../lib/graphPage.ts';
import ErrorBoundary from './ErrorBoundary.tsx';
import GraphView from './GraphView.tsx';
import { PICK_EVENT } from './SiteHeader.tsx';

interface Props {
  base: string;
}

interface Data {
  events: HistoryEvent[];
  eras: Era[];
}

/** 연결 카드에 늘어놓을 이웃 사건 수 (나머지는 그래프에서 본다) */
const NEAR_MAX = 8;

/**
 * 연결 관계 페이지: 모든 사건의 연결을 한 화면에 보는 그래프.
 * 사건을 누르면 그 사건과 이웃이 강조되고, 아래 카드에서 사건 요약과 연결된 사건을 보여 준다.
 */
export default function RelationsPage({ base }: Props) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // 타임라인과 같은 data.json을 받아 브라우저 캐시를 함께 쓴다
    fetch(`${base}/data.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`data.json ${r.status}`);
        return r.json() as Promise<Data>;
      })
      .then((d) => {
        if (cancelled) return;
        setData({ events: d.events, eras: d.eras });
        setSelectedId(eventFromQuery(window.location.search, new Set(d.events.map((e) => e.id))));
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [base]);

  const select = (id: string | null) => {
    setSelectedId(id);
    window.history.replaceState(null, '', graphPageUrl(base, id));
  };

  // 위쪽 검색칸에서 사건을 고르면 타임라인으로 가지 않고 이 그래프에서 바로 보여 준다
  useEffect(() => {
    if (!data) return;
    const onPick = (e: Event) => {
      const id = (e as CustomEvent<{ id: string }>).detail?.id;
      if (!id || !data.events.some((ev) => ev.id === id)) return;
      e.preventDefault();
      select(id);
    };
    window.addEventListener(PICK_EVENT, onPick);
    return () => window.removeEventListener(PICK_EVENT, onPick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const byId = useMemo(() => new Map((data?.events ?? []).map((e) => [e.id, e])), [data]);
  const eraName = useMemo(() => new Map((data?.eras ?? []).map((e) => [e.id, e.name])), [data]);
  const edges = useMemo(() => collectEdges(data?.events ?? []), [data]);
  const selected = selectedId ? byId.get(selectedId) : undefined;
  const near = useMemo(() => {
    if (!selectedId) return [];
    return [...neighborIds(edges, selectedId)]
      .map((id) => byId.get(id))
      .filter((e): e is HistoryEvent => e !== undefined)
      // 핵심 사건을 앞에 두고, 그 안에서는 이름 순
      .sort((a, b) => (a.importance === b.importance ? a.title.localeCompare(b.title, 'ko') : a.importance === 'core' ? -1 : 1));
  }, [edges, byId, selectedId]);

  return (
    <div className={`rel-stage ${selected ? 'has-pick' : ''}`}>
      {data ? (
        <ErrorBoundary name="관계 그래프" className="graph-wrap">
          <GraphView
            events={data.events}
            eras={data.eras}
            selectedId={selectedId}
            onSelect={(id) => select(id)}
            visible
            initialMode="full"
            pickHint="위 검색칸에서 사건을 찾거나 전체 그래프에서 사건을 누르면, 그 사건과 연결된 사건들이 나타납니다."
          />
        </ErrorBoundary>
      ) : (
        <div className="rel-loading muted">{failed ? '사건 자료를 불러오지 못했습니다. 새로 고쳐 주세요.' : '사건 자료를 불러오는 중…'}</div>
      )}
      {selected && (
        <aside className="rel-card" aria-label="고른 사건">
          <button type="button" className="rel-close" onClick={() => select(null)} aria-label="사건 고르기 풀기" title="고르기 풀기">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
          <p className="rel-meta muted">
            {eraName.get(selected.era)} · {formatDate(selected.date)}
          </p>
          <h2>{selected.title}</h2>
          <p className="rel-summary">{selected.summary}</p>
          {near.length > 0 ? (
            <div className="rel-near">
              <span className="muted">연결된 사건 {near.length}건</span>
              <ul>
                {near.slice(0, NEAR_MAX).map((e) => (
                  <li key={e.id}>
                    <button type="button" onClick={() => select(e.id)}>
                      {e.title}
                    </button>
                  </li>
                ))}
                {near.length > NEAR_MAX && <li className="muted">외 {near.length - NEAR_MAX}건</li>}
              </ul>
            </div>
          ) : (
            <p className="muted small">아직 연결된 사건이 없습니다.</p>
          )}
          <a className="rel-more" href={`${base}/event/${selected.id}/`}>
            타임라인에서 자세히 보기 →
          </a>
        </aside>
      )}
    </div>
  );
}
