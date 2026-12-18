import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDataset } from '../src/data/load.ts';
import { layoutWorldRow, periodDisplaySpans, worldLabelWidth, worldPoints, REGION_COLORS, type WorldRowItem } from '../src/lib/world.ts';
import { WorldRegion } from '../src/data/schema.ts';
import { eventSpan } from '../src/lib/timeScale.ts';

const { dataset, issues } = loadDataset();

test('세계사 데이터에 오류가 없다', () => {
  const errors = issues.filter((i) => i.level === 'error' && i.where.startsWith('world.json'));
  assert.deepEqual(errors, []);
  assert.ok(dataset.world.length > 0);
});

test('세계사 id는 한국사 사건 id와 겹치지 않는다 (주소·팝업에서 헷갈리지 않도록)', () => {
  const korean = new Set(dataset.events.map((e) => e.id));
  for (const w of dataset.world) assert.ok(!korean.has(w.id), w.id);
});

test('모든 지역에 색이 있다', () => {
  for (const r of WorldRegion.options) assert.match(REGION_COLORS[r], /^#[0-9a-f]{6}$/);
});

test('한국사 시대마다 세계사 사건이 놓인다', () => {
  const points = worldPoints(dataset.world).map((w) => w.date.start.year);
  for (const era of dataset.eras) {
    const end = era.end ?? new Date().getFullYear() + 1;
    // 선사 시대는 문자 기록이 생긴 뒤의 끝부분만 겹친다
    const n = points.filter((y) => y >= era.start && y < end).length;
    assert.ok(n >= 3, `${era.name}: ${n}건`);
  }
});

test('겹치는 시기 막대는 화면에서 다음 막대 시작점에서 끊긴다', () => {
  const spans = periodDisplaySpans([
    { id: 'ming', date: { start: { year: 1368 }, end: { year: 1644 }, approximate: false, calendar: 'solar' } },
    { id: 'qing', date: { start: { year: 1636 }, end: { year: 1912 }, approximate: false, calendar: 'solar' } },
  ]);
  assert.equal(spans[0]!.id, 'ming');
  assert.equal(spans[0]!.end, spans[1]!.start);
  assert.equal(spans[1]!.end, eventSpan({ start: { year: 1636 }, end: { year: 1912 }, approximate: false, calendar: 'solar' })[1]);
});

test('실제 왕조 막대는 한 줄에서 서로 겹치지 않는다', () => {
  const spans = periodDisplaySpans(dataset.world.filter((w) => w.kind === 'period'));
  for (let i = 1; i < spans.length; i++) assert.ok(spans[i]!.start >= spans[i - 1]!.end, spans[i]!.id);
});

/** 이름 글자가 다른 점이나 다른 이름 위에 그려지지 않는지 본다 (점끼리 붙는 것은 괜찮다) */
function assertNoOverlap(items: WorldRowItem[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const placed = layoutWorldRow(items);
  const boxes = placed.map((p) => {
    const i = byId.get(p.id)!;
    // 이름 글자는 자기 점 오른쪽에서 시작한다
    return p.mode === 'full' ? [i.x + 5, i.x - 5 + i.labelWidth] : [i.x - 5, i.x + 5];
  });
  for (let a = 0; a < boxes.length; a++)
    for (let b = a + 1; b < boxes.length; b++) {
      const [a0, a1] = boxes[a]!;
      const [b0, b1] = boxes[b]!;
      const fullA = placed[a]!.mode === 'full';
      const fullB = placed[b]!.mode === 'full';
      if (fullA || fullB) assert.ok(a1 <= b0 || b1 <= a0, `${placed[a]!.id} / ${placed[b]!.id}`);
    }
  return placed;
}

test('세계사 줄: 몰려 있는 핵심 사건은 맨 오른쪽만 이름이 붙고 나머지는 점만 남는다', () => {
  const items: WorldRowItem[] = [
    { id: 'a', x: 100, labelWidth: 80, core: true },
    { id: 'b', x: 120, labelWidth: 80, core: true },
    { id: 'c', x: 140, labelWidth: 80, core: true },
  ];
  const placed = assertNoOverlap(items);
  assert.deepEqual(placed.map((p) => `${p.id}:${p.mode}`), ['a:dot', 'b:dot', 'c:full']);
});

test('세계사 줄: 핵심 사건은 숨지 않고, 상세 사건은 빈자리가 없으면 숨는다', () => {
  const items: WorldRowItem[] = [
    { id: 'core1', x: 100, labelWidth: 60, core: true },
    { id: 'detailInLabel', x: 130, labelWidth: 40, core: false },
    { id: 'detailFree', x: 300, labelWidth: 40, core: false },
    { id: 'core2', x: 500, labelWidth: 60, core: true },
  ];
  const placed = assertNoOverlap(items);
  const ids = placed.map((p) => p.id).sort();
  assert.deepEqual(ids, ['core1', 'core2', 'detailFree']);
});

test('세계사 줄: 실제 자료를 전체 기간으로 줄여도 이름표가 겹치지 않는다', () => {
  // 화면 폭 400px에 기원전 3200년부터 지금까지를 눌러 담은 정도
  const points = worldPoints(dataset.world);
  const toX = (y: number) => ((y + 3300) / 5330) * 400;
  for (const withDetail of [false, true]) {
    const items = points
      .filter((w) => withDetail || w.importance === 'core')
      .map((w) => ({ id: w.id, x: toX(eventSpan(w.date)[0]), labelWidth: worldLabelWidth(w.title), core: w.importance === 'core' }));
    const placed = assertNoOverlap(items);
    // 핵심 사건은 모두 남는다
    const coreCount = items.filter((i) => i.core).length;
    assert.equal(placed.filter((p) => items.find((i) => i.id === p.id)!.core).length, coreCount);
  }
});
