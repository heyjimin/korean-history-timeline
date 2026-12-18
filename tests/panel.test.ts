import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startCollapsed } from '../src/lib/panel.ts';

test('저장된 값이 없으면 패널을 펼친 채로 시작한다', () => {
  assert.equal(startCollapsed(null, '/korean-history-timeline/'), false);
  assert.equal(startCollapsed('open', '/korean-history-timeline/'), false);
});

test('접어 두었으면 첫 화면에서도 접힌다', () => {
  assert.equal(startCollapsed('collapsed', '/korean-history-timeline/'), true);
  assert.equal(startCollapsed('collapsed', '/'), true);
});

test('사건·인물 페이지로 바로 들어오면 접어 두었어도 펼친다', () => {
  assert.equal(startCollapsed('collapsed', '/korean-history-timeline/event/imjin-war/'), false);
  assert.equal(startCollapsed('collapsed', '/event/imjin-war'), false);
  assert.equal(startCollapsed('collapsed', '/korean-history-timeline/person/yi-sun-sin/'), false);
});
