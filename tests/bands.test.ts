import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANDS, bandBoxes, bandBoxesWithExpanded, bandOf, fitLineSpacing } from '../src/lib/bands.ts';
import { Category } from '../src/data/schema.ts';

test('첫 번째 분야로 띠를 정한다', () => {
  assert.equal(bandOf({ categories: ['외교', '정치'] }), 'war');
  assert.equal(bandOf({ categories: ['제도'] }), 'politics');
  assert.equal(bandOf({ categories: ['문화', '전쟁'] }), 'culture');
});

test('스키마의 모든 분야가 어느 띠에든 속한다', () => {
  const covered = new Set(BANDS.flatMap((b) => [...b.categories]));
  for (const c of Category.options) assert.ok(covered.has(c), c);
});

test('띠는 겹치지 않고 주어진 높이를 꽉 채운다', () => {
  const boxes = bandBoxes(60, 300);
  assert.equal(boxes[0]!.top, 60);
  for (let i = 1; i < boxes.length; i++) {
    assert.ok(Math.abs(boxes[i]!.top - (boxes[i - 1]!.top + boxes[i - 1]!.height)) < 1e-9);
  }
  const last = boxes[boxes.length - 1]!;
  assert.ok(Math.abs(last.top + last.height - 360) < 1e-9);
});

test('모두 들어가면 필요한 만큼 주고 남는 높이는 고르게 나눈다 (한 띠가 독차지하지 않는다)', () => {
  // 정치 띠에 사건 하나(필요 50px)뿐이고 나머지는 비어 있을 때
  const boxes = bandBoxes(0, 400, { politics: 50 }, 30);
  const h = Object.fromEntries(boxes.map((b) => [b.id, b.height]));
  assert.ok(Math.abs(h.politics! - h.war! - 20) < 1e-9, '필요한 만큼(50-30)만 더 받는다');
  assert.ok(h.war! === h.society! && h.society! === h.culture!);
  assert.ok(Math.abs(boxes.reduce((s, b) => s + b.height, 0) - 400) < 1e-9);
});

test('모자라면 최소 높이를 지키고 부족한 만큼에 비례해 나눈다', () => {
  const boxes = bandBoxes(0, 300, { war: 600, politics: 200 }, 30);
  const h = Object.fromEntries(boxes.map((b) => [b.id, b.height]));
  assert.ok(h.war! > h.politics! && h.politics! > h.culture!);
  assert.ok(Math.abs(h.culture! - 30) < 1e-9);
  assert.ok(Math.abs(boxes.reduce((s, b) => s + b.height, 0) - 300) < 1e-9);
});

const EXP_OPTS = { minHeight: 36, collapsedH: 24, keepH: 80, minExpandedH: 60 };
const sumH = (boxes: { height: number }[]) => boxes.reduce((s, b) => s + b.height, 0);

test('띠 펼치기: 둘을 함께 펼칠 수 있고 다른 띠는 접히지 않는다', () => {
  const need = { politics: 200, war: 200, society: 110, culture: 80 };
  const boxes = bandBoxesWithExpanded(0, 700, need, ['politics', 'war'], [], EXP_OPTS);
  const h = Object.fromEntries(boxes.map((b) => [b.id, b.height]));
  assert.equal(h.politics, 200);
  assert.equal(h.war, 200);
  // 펼치지 않은 띠는 남은 높이를 나눠 써서 점 한 줄(24px)보다 크다
  assert.ok(h.society! > 24 && h.culture! > 24);
  assert.ok(Math.abs(sumH(boxes) - 700) < 1e-6);
  // 위에서부터 빈틈 없이 이어진다
  for (let i = 1; i < boxes.length; i++) assert.equal(boxes[i]!.top, boxes[i - 1]!.top + boxes[i - 1]!.height);
});

test('띠 펼치기: 펼친 띠는 이름을 다 놓을 높이까지만 받아 빈칸을 남기지 않는다', () => {
  const need = { politics: 90, war: 300, society: 300, culture: 300 };
  const boxes = bandBoxesWithExpanded(0, 800, need, ['politics'], [], EXP_OPTS);
  assert.equal(boxes.find((b) => b.id === 'politics')!.height, 90);
  assert.ok(Math.abs(sumH(boxes) - 800) < 1e-6);
});

test('띠 펼치기: 자리가 모자라면 펼치지 않은 띠는 점 한 줄로 줄고 펼친 띠가 나머지를 쓴다', () => {
  const need = { politics: 900, war: 300, society: 300, culture: 300 };
  const boxes = bandBoxesWithExpanded(0, 200, need, ['politics'], [], EXP_OPTS);
  const h = Object.fromEntries(boxes.map((b) => [b.id, b.height]));
  assert.equal(h.politics, 200 - 3 * 24);
  assert.ok(Math.abs(sumH(boxes) - 200) < 1e-6);
});

test('띠 펼치기: 펼친 띠가 없으면 평소 배치와 같다', () => {
  const need = { politics: 100, war: 80 };
  assert.deepEqual(bandBoxesWithExpanded(10, 400, need, [], [], EXP_OPTS), bandBoxes(10, 400, need, 36));
});

const SPACING = { korean: [18, 30] as [number, number], world: [14, 18] as [number, number] };

test('줄 간격 맞추기: 다 들어가면 원래 간격 그대로', () => {
  assert.deepEqual(fitLineSpacing({ avail: 1000, restKeep: 240, restMin: 72, koreanLines: 10, worldLines: 5, ...SPACING }), { korean: 30, world: 18 });
});

test('줄 간격 맞추기: 모자라면 좁혀서 한 화면에 들어간다', () => {
  const o = { avail: 700, restKeep: 240, restMin: 72, koreanLines: 22, worldLines: 0, ...SPACING };
  const s = fitLineSpacing(o);
  assert.ok(s.korean < 30 && s.korean >= 18);
  // 좁힌 간격이면 펼친 띠와 (점 한 줄로 줄인) 나머지 띠가 avail 안에 들어간다
  assert.ok(22 * s.korean + o.restMin <= o.avail);
});

test('줄 간격 맞추기: 가장 좁은 값보다는 좁히지 않는다', () => {
  assert.deepEqual(fitLineSpacing({ avail: 300, restKeep: 240, restMin: 72, koreanLines: 40, worldLines: 20, ...SPACING }), { korean: 18, world: 14 });
});

test('띠 펼치기: 펼친 띠가 다 들어가지 않으면 나머지 띠를 점 한 줄로 줄여 펼친 띠에 자리를 준다', () => {
  const need = { politics: 500, war: 300, society: 300, culture: 300 };
  const boxes = bandBoxesWithExpanded(0, 600, need, ['politics'], [], EXP_OPTS);
  const h = Object.fromEntries(boxes.map((b) => [b.id, b.height]));
  assert.equal(h.politics, 500);
  assert.ok(Math.abs(sumH(boxes) - 600) < 1e-6);
});

test('띠 펼치기: 모든 띠를 펼쳐도 필요한 높이까지만 받고 남는 높이는 띠 아래 끝에 둔다', () => {
  const need = { politics: 150, war: 120, society: 90, culture: 60 };
  const boxes = bandBoxesWithExpanded(0, 800, need, ['politics', 'war', 'society', 'culture'], [], EXP_OPTS);
  assert.deepEqual(
    boxes.map((b) => b.height),
    [150, 120, 90, 60],
  );
  for (let i = 1; i < boxes.length; i++) assert.equal(boxes[i]!.top, boxes[i - 1]!.top + boxes[i - 1]!.height);
});

test('띠 펼치기: 분야 필터로 한 띠만 보일 때 펼쳐도 필요한 높이까지만 받는다', () => {
  const boxes = bandBoxesWithExpanded(0, 800, { culture: 100 }, ['culture'], ['culture'], EXP_OPTS);
  assert.equal(boxes.length, 1);
  assert.equal(boxes[0]!.height, 100);
});
