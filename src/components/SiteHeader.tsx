import { useEffect, useRef, useState } from 'react';
import type { Era, HistoryEvent, Person, Place } from '../data/schema.ts';
import Logo from './Logo.tsx';
import SearchBox from './SearchBox.tsx';
import HeaderMenu from './HeaderMenu.tsx';
import SiteLinks, { type PageId } from './SiteLinks.tsx';
import ThemeToggle from './ThemeToggle.tsx';
import { SITE } from '../site.ts';
import '../styles/header.css';

interface Props {
  base: string;
  current?: PageId;
}

interface SearchData {
  events: HistoryEvent[];
  places: Place[];
  eras: Era[];
  people: Person[];
}
const EMPTY: SearchData = { events: [], places: [], eras: [], people: [] };

/** 다른 페이지에서 고른 사건을 그 페이지가 직접 보여 줄 수 있으면 이 이벤트로 알린다 (연결 관계 페이지) */
export const PICK_EVENT = 'kht:pick-event';

/**
 * 표·인물·연결 관계·소개 페이지의 머리줄. 타임라인 화면과 같은 모양(로고·검색·메뉴·화면 모드)이다.
 * 검색 데이터(data.json)는 검색칸을 처음 누를 때 받는다. 타임라인과 같은 파일이라 브라우저 캐시를 함께 쓴다.
 */
export default function SiteHeader({ base, current }: Props) {
  const [data, setData] = useState<SearchData>(EMPTY);
  const [ready, setReady] = useState(false);
  const loading = useRef(false);
  const load = () => {
    if (loading.current) return;
    loading.current = true;
    fetch(`${base}/data.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`data.json ${r.status}`);
        return r.json();
      })
      .then((d) => {
        setData({ events: d.events, places: d.places, eras: d.eras, people: d.people });
        setReady(true);
      })
      .catch((err) => {
        console.error('검색 데이터를 불러오지 못했습니다', err);
        loading.current = false;
      });
  };
  // "/" 키로 검색칸에 들어갈 때도 받는다
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('.site-header .search')) load();
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = (path: string) => {
    window.location.href = `${base}${path}`;
  };

  return (
    <header className="app-header site-header" onPointerDownCapture={(e) => (e.target as HTMLElement).closest('.search') && load()}>
      <a className="brand" href={`${base}/`} aria-label={`${SITE.name} 타임라인으로`}>
        <Logo />
        <span>{SITE.name}</span>
      </a>
      <SearchBox
        events={data.events}
        places={data.places}
        eras={data.eras}
        people={data.people}
        loading={!ready}
        onPick={(id) => {
          // 지금 페이지가 직접 보여 줄 수 있으면 그대로 두고, 아니면 타임라인의 사건 페이지로 간다
          const ev = new CustomEvent(PICK_EVENT, { detail: { id }, cancelable: true });
          if (window.dispatchEvent(ev)) go(`/event/${id}/`);
        }}
        onPickPerson={(pid) => go(`/person/${pid}/`)}
      />
      <HeaderMenu>
        <SiteLinks base={base} current={current} />
      </HeaderMenu>
      <ThemeToggle />
    </header>
  );
}
