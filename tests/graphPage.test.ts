import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventFromQuery, graphPageUrl } from '../src/lib/graphPage.ts';

const known = new Set(['imjin-war', 'goryeo-founding']);

test('연결 관계 페이지: ?e= 값이 있는 사건이면 그 id를 돌려준다', () => {
  assert.equal(eventFromQuery('?e=imjin-war', known), 'imjin-war');
  assert.equal(eventFromQuery('?x=1&e=goryeo-founding', known), 'goryeo-founding');
});

test('연결 관계 페이지: 없는 사건, 빈 값, 이상한 모양은 무시한다', () => {
  assert.equal(eventFromQuery('', known), null);
  assert.equal(eventFromQuery('?e=', known), null);
  assert.equal(eventFromQuery('?e=no-such-event', known), null);
  assert.equal(eventFromQuery('?e=%3Cscript%3E', known), null);
});

test('연결 관계 페이지: 사건을 고르면 ?e=를 붙이고, 풀면 뗀다', () => {
  assert.equal(graphPageUrl('/korean-history-timeline', 'imjin-war'), '/korean-history-timeline/graph/?e=imjin-war');
  assert.equal(graphPageUrl('/korean-history-timeline/', null), '/korean-history-timeline/graph/');
  assert.equal(graphPageUrl('', null), '/graph/');
});
