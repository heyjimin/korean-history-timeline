import { useEffect, useRef, useState } from 'react';
import {
  PANEL_DEFAULT_WIDTH,
  PANEL_MIN_WIDTH,
  applyPanelWidth,
  clampPanelWidth,
  getPanelWidthPref,
  setPanelWidthPref,
} from '../lib/panel.ts';

/**
 * 오른쪽 패널 왼쪽 가장자리의 손잡이 (넓은 화면 전용, 접혔을 때와 모바일에서는 CSS로 감춘다).
 *  - 끌면 패널 너비가 바뀌고, 놓으면 이 브라우저에 기억한다
 *  - 두 번 누르면 처음 너비(400px)로 돌아간다
 *  - 키보드: 초점을 두고 ←/→ 로 20px씩 (Shift는 60px), Home은 처음 너비
 */
export default function PanelResizer() {
  const [width, setWidth] = useState(PANEL_DEFAULT_WIDTH);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ startX: number; startW: number; w: number; raf: number } | null>(null);

  // 그리기 전에 layouts/App.astro의 스크립트가 --panel-w를 정해 두었다. 화면 너비에 맞춰 다시 맞추고 상태로 읽는다.
  useEffect(() => {
    const saved = getPanelWidthPref();
    if (saved !== null) {
      const w = clampPanelWidth(saved, window.innerWidth);
      setWidth(w);
      applyPanelWidth(w);
    }
  }, []);

  const commit = (w: number) => {
    const c = clampPanelWidth(w, window.innerWidth);
    setWidth(c);
    setPanelWidthPref(c);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const startW = clampPanelWidth(width, window.innerWidth);
    drag.current = { startX: e.clientX, startW, w: startW, raf: 0 };
    setDragging(true);
    document.documentElement.classList.add('panel-resizing');
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // 손잡이를 왼쪽으로 끌면 패널이 넓어진다
    d.w = clampPanelWidth(d.startW + (d.startX - e.clientX), window.innerWidth);
    if (!d.raf) {
      d.raf = requestAnimationFrame(() => {
        if (!drag.current) return;
        drag.current.raf = 0;
        applyPanelWidth(drag.current.w);
      });
    }
  };

  const endDrag = () => {
    const d = drag.current;
    if (!d) return;
    if (d.raf) cancelAnimationFrame(d.raf);
    drag.current = null;
    setDragging(false);
    document.documentElement.classList.remove('panel-resizing');
    commit(d.w);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 60 : 20;
    if (e.key === 'ArrowLeft') commit(width + step);
    else if (e.key === 'ArrowRight') commit(width - step);
    else if (e.key === 'Home') commit(PANEL_DEFAULT_WIDTH);
    else return;
    e.preventDefault();
  };

  return (
    <div
      className={`panel-resizer ${dragging ? 'dragging' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="오른쪽 패널 너비 (끌어서 조절, 두 번 누르면 처음 너비)"
      title="끌어서 패널 너비 조절 · 두 번 누르면 처음 너비"
      aria-valuenow={width}
      aria-valuemin={PANEL_MIN_WIDTH}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={() => commit(PANEL_DEFAULT_WIDTH)}
      onKeyDown={onKeyDown}
    />
  );
}
