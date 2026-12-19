import { useEffect, useRef, useState } from 'react';
import { SPLIT_DEFAULT, applySplit, clampSplit, getSplitPref, setSplitPref } from '../lib/panel.ts';

/**
 * 오른쪽 패널의 지도(위)와 사건 상세(아래) 사이 경계 (넓은 화면 전용, 모바일과 고른 사건이 없을 때는 CSS로 감춘다).
 *  - 위아래로 끌면 지도 칸 높이가 바뀌고, 놓으면 이 브라우저에 기억한다
 *  - 두 번 누르면 반반으로 돌아간다
 *  - 키보드: 초점을 두고 ↑/↓ 로 5%씩 (Shift는 15%), Home은 반반
 */
export default function SplitResizer() {
  const ref = useRef<HTMLDivElement>(null);
  const [frac, setFrac] = useState(SPLIT_DEFAULT);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ startY: number; start: number; h: number; f: number; raf: number } | null>(null);

  /** 패널(.side) 높이: 지도와 사건 상세가 나눠 쓰는 높이 */
  const panelHeight = () => ref.current?.parentElement?.clientHeight ?? window.innerHeight;

  // 그리기 전에 layouts/App.astro의 스크립트가 --split을 정해 두었다. 상태로 읽는다.
  useEffect(() => {
    const saved = getSplitPref();
    if (saved !== null) {
      const f = clampSplit(saved);
      setFrac(f);
      applySplit(f);
    }
  }, []);

  const commit = (f: number) => {
    const c = clampSplit(f, panelHeight());
    setFrac(c);
    setSplitPref(c);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const h = panelHeight();
    const start = clampSplit(frac, h);
    drag.current = { startY: e.clientY, start, h, f: start, raf: 0 };
    setDragging(true);
    document.documentElement.classList.add('split-resizing');
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // 아래로 끌면 지도가 커진다
    d.f = clampSplit(d.start + (e.clientY - d.startY) / d.h, d.h);
    if (!d.raf) {
      d.raf = requestAnimationFrame(() => {
        if (!drag.current) return;
        drag.current.raf = 0;
        applySplit(drag.current.f);
      });
    }
  };

  const endDrag = () => {
    const d = drag.current;
    if (!d) return;
    if (d.raf) cancelAnimationFrame(d.raf);
    drag.current = null;
    setDragging(false);
    document.documentElement.classList.remove('split-resizing');
    commit(d.f);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.15 : 0.05;
    if (e.key === 'ArrowDown') commit(frac + step);
    else if (e.key === 'ArrowUp') commit(frac - step);
    else if (e.key === 'Home') commit(SPLIT_DEFAULT);
    else return;
    e.preventDefault();
  };

  return (
    <div
      ref={ref}
      className={`split-resizer ${dragging ? 'dragging' : ''}`}
      role="separator"
      aria-orientation="horizontal"
      aria-label="지도와 사건 상세 사이 경계 (끌어서 조절, 두 번 누르면 반반)"
      title="끌어서 지도·사건 상세 크기 조절 · 두 번 누르면 반반"
      aria-valuenow={Math.round(frac * 100)}
      aria-valuemin={20}
      aria-valuemax={80}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={() => commit(SPLIT_DEFAULT)}
      onKeyDown={onKeyDown}
    />
  );
}
