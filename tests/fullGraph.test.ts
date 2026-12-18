import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HistoryEvent } from '../src/data/schema.ts';
import { buildFullGraph, isolatedIds, neighborIds, timeAxisLayout, type AxisItem } from '../src/lib/fullGraph.ts';
import { collectEdges } from '../src/lib/graphData.ts';

const ev = (
  id: string,
  relations: { type: string; target: string }[] = [],
  importance = 'detail',
  categories = ['전쟁'],
) =>
  HistoryEvent.parse({
    id, title: id, era: 'joseon', date: { start: { year: 1600 } }, importance, categories,
    summary: 's', sources: [{ name: 'x', url: 'https://example.org' }], relations,
  });

// war(core) ← battle(detail) / war → treaty(core) / lonely(core), alone(detail): 관계 없음
const events = [
  ev('war', [{ type: 'led_to', target: 'treaty' }], 'core'),
  ev('battle', [{ type: 'part_of', target: 'war' }]),
  ev('treaty', [], 'core', ['외교']),
  ev('lonely', [], 'core', ['문화']),
  ev('alone'),
  ev('a', [{ type: 'related', target: 'b' }]),
  ev('b', [{ type: 'related', target: 'a' }]),
];

test('관계 없는 사건은 들어오는 관계도 나가는 관계도 없는 사건이다', () => {
  // treaty는 나가는 관계가 없지만 war에서 들어오므로 관계 없는 사건이 아니다
  assert.deepEqual([...isolatedIds(events)].sort(), ['alone', 'lonely']);
});

test('양쪽에 적힌 related는 선 하나로 친다', () => {
  assert.equal(collectEdges(events).filter((e) => e.type === 'related').length, 1);
});

test('핵심만 보기: 핵심 사건과 그 사이 관계만 그린다', () => {
  const g = buildFullGraph(events, { includeDetail: false });
  assert.deepEqual(g.nodeIds.sort(), ['lonely', 'treaty', 'war']);
  assert.deepEqual(g.edges, [{ source: 'war', target: 'treaty', type: 'led_to' }]);
  // 관계 없음 표시는 보이는 사건이 아니라 전체 데이터 기준이다
  assert.ok(g.isolated.has('alone'));
});

test('핵심만 보기여도 고른 상세 사건과 그 이웃은 보여 준다', () => {
  const g = buildFullGraph(events, { includeDetail: false, keepId: 'a' });
  assert.ok(g.nodeIds.includes('a') && g.nodeIds.includes('b'));
  assert.equal(g.edges.filter((e) => e.type === 'related').length, 1);
  assert.ok(!g.nodeIds.includes('battle'));
});

test('상세 사건도 켜면 모든 사건과 관계를 그린다', () => {
  const g = buildFullGraph(events, { includeDetail: true });
  assert.equal(g.nodeIds.length, events.length);
  assert.equal(g.edges.length, collectEdges(events).length);
});

test('이웃은 방향과 상관없이 바로 이어진 사건이다', () => {
  assert.deepEqual([...neighborIds(collectEdges(events), 'war')].sort(), ['battle', 'treaty']);
});

const item = (id: string, x: number, band: AxisItem['band'], core = false, labelWidth = 100): AxisItem => ({
  id, x, band, core, labelWidth,
});

test('배치: 띠는 정치·전쟁·사회·문화 순으로 위에서 아래로 쌓인다', () => {
  const l = timeAxisLayout([item('p', 0, 'politics'), item('w', 0, 'war'), item('c', 0, 'culture')]);
  assert.ok(l.positions.get('p')!.y < l.positions.get('w')!.y);
  assert.ok(l.positions.get('w')!.y < l.positions.get('c')!.y);
  // 사건이 없는 띠도 자리는 차지한다 (띠 순서가 바뀌지 않도록)
  assert.equal(l.bands.length, 4);
  for (let i = 1; i < l.bands.length; i++) {
    assert.equal(l.bands[i]!.top, l.bands[i - 1]!.top + l.bands[i - 1]!.height);
  }
});

test('배치: 가로 위치는 그대로 두고, 이름이 겹치면 줄을 바꾼다', () => {
  const l = timeAxisLayout([item('a', 0, 'war'), item('b', 50, 'war'), item('c', 400, 'war')]);
  assert.equal(l.positions.get('a')!.x, 0);
  assert.equal(l.positions.get('b')!.x, 50);
  assert.notEqual(l.positions.get('a')!.y, l.positions.get('b')!.y, '이름이 겹치는 두 사건은 다른 줄');
  assert.equal(l.positions.get('a')!.y, l.positions.get('c')!.y, '멀리 떨어진 사건은 같은 줄');
});

test('배치: 상세 사건을 더해도 핵심 사건의 줄은 그대로다', () => {
  const core = [item('k1', 0, 'war', true), item('k2', 60, 'war', true), item('k3', 300, 'war', true)];
  const a = timeAxisLayout(core);
  const b = timeAxisLayout([item('d1', -40, 'war'), item('d2', 20, 'war'), ...core]);
  for (const k of ['k1', 'k2', 'k3']) assert.deepEqual(a.positions.get(k), b.positions.get(k));
});

test('배치: 모든 사건이 자리를 받는다', () => {
  const items = Array.from({ length: 50 }, (_, i) => item(`e${i}`, i * 5, i % 2 ? 'war' : 'politics'));
  const l = timeAxisLayout(items);
  assert.equal(l.positions.size, 50);
  // 같은 띠 안에서 같은 자리를 받은 사건은 없다
  const keys = new Set([...l.positions.values()].map((p) => `${p.x}:${p.y}`));
  assert.equal(keys.size, 50);
});
