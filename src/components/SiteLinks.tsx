/**
 * 머리줄의 페이지 링크. 타임라인 화면과 다른 페이지가 같은 목록을 쓴다.
 * 넓은 화면에서는 글자와 아이콘을 늘어놓고, 좁은 화면에서는 "더보기" 메뉴 안에 글자와 함께 보인다.
 */
export type PageId = 'timeline' | 'table' | 'people' | 'graph' | 'about';

const PAGES: { id: PageId; label: string; path: string; title: string }[] = [
  { id: 'timeline', label: '타임라인', path: '/', title: '타임라인으로 보기' },
  { id: 'table', label: '표', path: '/table/', title: '연표를 표로 보기 (인쇄용)' },
  { id: 'people', label: '인물', path: '/people/', title: '인물 목록' },
  { id: 'graph', label: '연결 관계', path: '/graph/', title: '모든 사건의 연결 관계 그래프' },
  { id: 'about', label: '소개', path: '/about/', title: '사이트 소개와 출처' },
];

export default function SiteLinks({ base, current, skip = [] }: { base: string; current?: PageId; skip?: PageId[] }) {
  return (
    <>
      {PAGES.filter((p) => !skip.includes(p.id)).map((p) => (
        <a
          key={p.id}
          className="header-link"
          href={`${base}${p.path}`}
          title={p.title}
          aria-current={p.id === current ? 'page' : undefined}
        >
          <PageIcon id={p.id} />
          <span>{p.label}</span>
        </a>
      ))}
    </>
  );
}

function PageIcon({ id }: { id: PageId }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      {id === 'timeline' && (
        <>
          <path d="M1.5 8h13" />
          <circle cx="4" cy="8" r="1.6" fill="currentColor" />
          <circle cx="9" cy="8" r="1.6" fill="currentColor" />
          <path d="M9 4.5v2M4 9.5v2M13 4.5v2" />
        </>
      )}
      {id === 'table' && (
        <>
          <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
          <path d="M2 6h12M2 9.5h12M6 6v7.5" />
        </>
      )}
      {id === 'people' && (
        <>
          <circle cx="8" cy="5.5" r="2.6" />
          <path d="M3 14c.6-2.8 2.6-4.3 5-4.3s4.4 1.5 5 4.3" />
        </>
      )}
      {id === 'graph' && (
        <>
          <circle cx="4" cy="4" r="2" />
          <circle cx="12.2" cy="6" r="2" />
          <circle cx="6" cy="12.4" r="2" />
          <path d="M5.9 4.5l4.4 1M4.5 6l1 4.4M10.8 7.5l-3.4 3.4" />
        </>
      )}
      {id === 'about' && (
        <>
          <circle cx="8" cy="8" r="6" />
          <path d="M8 7.2v4M8 4.9v.1" />
        </>
      )}
    </svg>
  );
}
