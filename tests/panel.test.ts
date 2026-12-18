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

test('패널 너비는 300px 이상, 화면의 60%와 800px 이하로 맞춘다', async () => {
  const { clampPanelWidth } = await import('../src/lib/panel.ts');
  assert.equal(clampPanelWidth(450, 1440), 450);
  assert.equal(clampPanelWidth(100, 1440), 300);
  assert.equal(clampPanelWidth(2000, 1440), 800);
  assert.equal(clampPanelWidth(700, 1000), 600);
  assert.equal(clampPanelWidth(700, 400), 300);
  assert.equal(clampPanelWidth(Number.NaN, 1440), 400);
});
