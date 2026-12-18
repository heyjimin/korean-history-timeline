import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * 머리줄의 다른 페이지 링크(표·인물·소개).
 * 넓은 화면에서는 그대로 늘어놓고, 좁은 화면에서는 검색칸이 넓어지도록 "더보기" 버튼 하나로 접는다.
 * (펼치고 접는 모양은 app.css의 .header-more, .header-links)
 */
export default function HeaderMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // 바깥을 누르거나 Esc를 누르면 닫는다
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="header-menu" ref={boxRef}>
      <button
        type="button"
        className="header-more"
        aria-expanded={open}
        aria-controls="header-links"
        aria-label="다른 페이지 메뉴"
        onClick={() => setOpen((o) => !o)}
      >
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="currentColor">
          <circle cx="3" cy="8" r="1.5" />
          <circle cx="8" cy="8" r="1.5" />
          <circle cx="13" cy="8" r="1.5" />
        </svg>
      </button>
      <nav id="header-links" className={`header-links ${open ? 'open' : ''}`} aria-label="다른 페이지">
        {children}
      </nav>
    </div>
  );
}
