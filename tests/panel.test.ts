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

test('패널 위아래 나누기: 위 칸 비율은 0.2~0.8로 맞춘다', async () => {
  const { clampSplit } = await import('../src/lib/panel.ts');
  assert.equal(clampSplit(0.5), 0.5);
  assert.equal(clampSplit(0.05), 0.2);
  assert.equal(clampSplit(0.95), 0.8);
  assert.equal(clampSplit(Number.NaN), 0.5);
});

test('패널 위아래 나누기: 지도 160px, 사건 상세 140px보다 작아지지 않는다', async () => {
  const { clampSplit } = await import('../src/lib/panel.ts');
  // 높이 500px: 위 칸은 160/500=0.32 이상, 아래 칸 140px을 남기려면 0.72 이하
  assert.equal(clampSplit(0.25, 500), 0.32);
  assert.equal(clampSplit(0.8, 500), 0.72);
  assert.equal(clampSplit(0.6, 500), 0.6);
  // 너무 낮은 패널은 반으로 나눈다
  assert.equal(clampSplit(0.7, 250), 0.5);
});
