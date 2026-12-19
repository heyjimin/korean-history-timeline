import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDataset } from '../src/data/load.ts';
import { WORLD_BAND_H, WORLD_EXPANDED_LANES_TOP, WORLD_LANE_H, worldExpandedHeight, layoutWorldRow, periodDisplaySpans, worldLabelWidth, worldPoints, REGION_COLORS, type WorldRowItem } from '../src/lib/world.ts';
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

/** 같은 이름 줄 안에서 이름표끼리 겹치지 않는지 본다 (점은 따로 점 줄에 놓인다) */
function assertNoOverlap(items: WorldRowItem[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const placed = layoutWorldRow(items);
  const full = placed.filter((p) => p.mode === 'full') as { id: string; lane: number }[];
  for (const a of full)
    for (const b of full) {
      if (a.id >= b.id || a.lane !== b.lane) continue;
      const ia = byId.get(a.id)!;
      const ib = byId.get(b.id)!;
      const ea: [number, number] = [ia.x - 5, Math.max(ia.x1 ?? ia.x, ia.x - 5 + ia.labelWidth)];
      const eb: [number, number] = [ib.x - 5, Math.max(ib.x1 ?? ib.x, ib.x - 5 + ib.labelWidth)];
      assert.ok(ea[1] <= eb[0] || eb[1] <= ea[0], `${a.id} / ${b.id}`);
    }
  return placed;
}

test('세계사 띠: 이름 줄 두 개를 쓰므로 가까이 붙은 핵심 사건도 이름이 붙는다', () => {
  const items: WorldRowItem[] = [
    { id: 'a', x: 100, labelWidth: 80, core: true },
    { id: 'b', x: 140, labelWidth: 80, core: true },
    { id: 'c', x: 160, labelWidth: 80, core: true },
  ];
  const placed = assertNoOverlap(items);
  assert.deepEqual(
    placed.map((p) => `${p.id}:${p.mode}`).sort(),
    ['a:full', 'b:full', 'c:dot'],
  );
});

test('세계사 띠: 핵심 사건은 숨지 않고, 상세 사건은 빈자리가 없으면 숨는다', () => {
  const items: WorldRowItem[] = [
    { id: 'core1', x: 100, labelWidth: 60, core: true },
    { id: 'core2', x: 110, labelWidth: 60, core: true },
    { id: 'detailCrowded', x: 120, labelWidth: 40, core: false },
    { id: 'detailFree', x: 300, labelWidth: 40, core: false },
  ];
  const placed = assertNoOverlap(items);
  assert.deepEqual(placed.map((p) => p.id).sort(), ['core1', 'core2', 'detailFree']);
});

test('세계사 띠: 휴대폰 폭에서 고려 시대(1100~1300년)를 보면 핵심 사건 대부분에 이름이 붙는다', () => {
  // 사용자 화면과 비슷하게 360px 폭에 1060~1340년을 담는다
  const toX = (y: number) => ((y - 1060) / 280) * 360;
  const items = worldPoints(dataset.world)
    .filter((w) => w.importance === 'core')
    .map((w) => ({ id: w.id, x: toX(w.date.start.year), labelWidth: worldLabelWidth(w.title), core: true }))
    .filter((i) => i.x > 0 && i.x < 360);
  const placed = assertNoOverlap(items);
  const named = placed.filter((p) => p.mode === 'full').length;
  assert.ok(items.length > 0);
  assert.ok(named / items.length >= 0.5, `${named}/${items.length}`);
});

test('세계사 띠: 실제 자료를 전체 기간으로 줄여도 이름표가 겹치지 않고 핵심 사건은 모두 남는다', () => {
  const points = worldPoints(dataset.world);
  const toX = (y: number) => ((y + 3300) / 5330) * 400;
  for (const withDetail of [false, true]) {
    const items = points
      .filter((w) => withDetail || w.importance === 'core')
      .map((w) => ({ id: w.id, x: toX(w.date.start.year), labelWidth: worldLabelWidth(w.title), core: w.importance === 'core' }));
    const placed = assertNoOverlap(items);
    const coreCount = items.filter((i) => i.core).length;
    assert.equal(placed.filter((p) => items.find((i) => i.id === p.id)!.core).length, coreCount);
  }
});

test('세계사 띠를 펼치면 같은 고려 시대 화면에서 모든 사건이 이름과 함께 놓이고 겹치지 않는다', () => {
  const toX = (y: number) => ((y - 1060) / 280) * 360;
  const items: WorldRowItem[] = worldPoints(dataset.world)
    .map((w) => ({ id: w.id, x: toX(w.date.start.year), labelWidth: worldLabelWidth(w.title), core: w.importance === 'core' }))
    .filter((i) => i.x > 0 && i.x < 360);
  const placed = layoutWorldRow(items, 500);
  assert.ok(items.length > 0);
  assert.equal(placed.length, items.length);
  assert.ok(placed.every((p) => p.mode === 'full'));
  const byId = new Map(items.map((i) => [i.id, i]));
  const full = placed as { id: string; lane: number }[];
  for (const a of full)
    for (const b of full) {
      if (a.id >= b.id || a.lane !== b.lane) continue;
      const ia = byId.get(a.id)!;
      const ib = byId.get(b.id)!;
      const ea = [ia.x - 5, ia.x - 5 + ia.labelWidth];
      const eb = [ib.x - 5, ib.x - 5 + ib.labelWidth];
      assert.ok(ea[1]! <= eb[0]! || eb[1]! <= ea[0]!, `${a.id} / ${b.id}`);
    }
});

test('펼친 세계사 띠 높이는 이름 줄 수만큼만 잡아 아래에 빈칸을 남기지 않는다', () => {
  assert.equal(worldExpandedHeight(0), WORLD_BAND_H);
  assert.equal(worldExpandedHeight(8), WORLD_EXPANDED_LANES_TOP + 8 * WORLD_LANE_H + 10);
  assert.ok(worldExpandedHeight(9) > worldExpandedHeight(8));
});
