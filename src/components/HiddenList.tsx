import type { CSSProperties } from 'react';

export interface HiddenEntry {
  id: string;
  title: string;
  /** 날짜 (화면에 보이는 글자) */
  when: string;
  core: boolean;
  /** 세계사처럼 지역 색이 있으면 점 색으로 쓴다 */
  color?: string;
}

interface Props {
  entries: HiddenEntry[];
  style: CSSProperties;
  onPick: (id: string) => void;
  onClose: () => void;
}

/** "+N" 묶음을 눌렀을 때 뜨는, 이름이 가려진 사건 목록 */
export default function HiddenList({ entries, style, onPick, onClose }: Props) {
  return (
    <div className="tl-hidden-list" role="dialog" aria-label={`이름이 가려진 사건 ${entries.length}개`} style={style}>
      <div className="tl-hidden-list-head">
        <span>이 자리 사건 {entries.length}개</span>
        <button className="tl-hidden-list-close" onClick={onClose} aria-label="닫기">
          ×
        </button>
      </div>
      <ul>
        {entries.map((e) => (
          <li key={e.id}>
            <button
              className={e.core ? 'core' : 'detail'}
              style={e.color ? { ['--mark' as string]: e.color } : undefined}
              onClick={() => onPick(e.id)}
            >
              <span className={`tl-hidden-list-mark ${e.color ? 'world' : ''}`} aria-hidden="true" />
              <span className="tl-hidden-list-title">{e.title}</span>
              <span className="tl-hidden-list-when">{e.when}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
