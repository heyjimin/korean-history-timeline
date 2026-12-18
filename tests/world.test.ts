import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDataset } from '../src/data/load.ts';
import { periodDisplaySpans, worldPoints, REGION_COLORS } from '../src/lib/world.ts';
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
