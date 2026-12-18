// 연결 관계 페이지(/graph/)의 주소 규칙.
// 고른 사건은 ?e=<사건 id>로 주소에 남겨, 새로 고치거나 링크를 보내도 같은 사건이 강조되게 한다.

const ID_RE = /^[a-z0-9-]+$/;

/** 주소의 ?e= 값에서 사건 id를 읽는다. 없는 사건이거나 모양이 틀리면 null */
export function eventFromQuery(search: string, known: { has(id: string): boolean }): string | null {
  const id = new URLSearchParams(search).get('e');
  if (!id || !ID_RE.test(id) || !known.has(id)) return null;
  return id;
}

/** 연결 관계 페이지 주소. 사건을 골랐으면 ?e=<id>를 붙인다 */
export function graphPageUrl(base: string, id: string | null): string {
  const root = `${base.replace(/\/$/, '')}/graph/`;
  return id ? `${root}?e=${encodeURIComponent(id)}` : root;
}
