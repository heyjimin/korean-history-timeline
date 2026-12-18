import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hiddenMarks, popoverPlacement } from '../src/lib/hidden.ts';

test('떨어져 있는 숨은 사건은 각각 점으로 둔다', () => {
  const marks = hiddenMarks([
    { id: 'a', x: 0, core: true },
    { id: 'b', x: 100, core: false },
  ]);
  assert.deepEqual(marks, [
    { kind: 'dot', id: 'a', x: 0, core: true },
    { kind: 'dot', id: 'b', x: 100, core: false },
  ]);
});

test('가까이 몰린 숨은 사건은 "+N" 묶음 하나로 합친다', () => {
  const marks = hiddenMarks([
    { id: 'c', x: 20, core: false },
    { id: 'a', x: 0, core: true },
    { id: 'b', x: 10, core: true },
    { id: 'd', x: 80, core: true },
  ]);
  assert.deepEqual(marks, [
    { kind: 'cluster', ids: ['a', 'b', 'c'], x: 0 },
    { kind: 'dot', id: 'd', x: 80, core: true },
  ]);
});

test('묶음은 첫 사건에서 일정 너비까지만 이어진다 (화면 끝까지 한 덩어리가 되지 않게)', () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ id: `e${i}`, x: i * 12, core: true }));
  const marks = hiddenMarks(items);
  assert.ok(marks.length > 1);
  const ids = marks.flatMap((m) => (m.kind === 'dot' ? [m.id] : m.ids));
  assert.deepEqual(ids, items.map((i) => i.id));
  // 묶음 표시끼리는 너비만큼 떨어져 있어 겹치지 않는다
  for (let i = 1; i < marks.length; i++) assert.ok(marks[i]!.x - marks[i - 1]!.x > 30);
});

test('고른 사건은 묶음에 넣지 않고 따로 점으로 둔다', () => {
  const marks = hiddenMarks(
    [
      { id: 'a', x: 0, core: true },
      { id: 'b', x: 5, core: true },
      { id: 'c', x: 10, core: true },
    ],
    new Set(['b']),
  );
  assert.deepEqual(marks, [
    { kind: 'dot', id: 'b', x: 5, core: true },
    { kind: 'cluster', ids: ['a', 'c'], x: 0 },
  ]);
});

test('목록 상자는 점 줄 위아래 중 넓은 쪽으로 띄운다', () => {
  // 화면 아래쪽 점 줄: 위로
  const up = popoverPlacement(500, 12, 0, 600);
  assert.ok('bottom' in up && up.bottom === 600 - 500 + 4);
  // 화면 위쪽 점 줄: 아래로
  const down = popoverPlacement(80, 12, 0, 600);
  assert.ok('top' in down && down.top === 80 + 12 + 4);
});
