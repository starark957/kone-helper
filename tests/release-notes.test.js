'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { NOTES, compare, isBig, toShow } = require('../src/lib/release-notes.js');

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));

test('맨 앞의 요약은 지금 버전의 것이다: 버전을 올리면 요약도 함께 쓴다', () => {
  assert.equal(NOTES[0].version, manifest.version);
});

test('요약은 새 버전부터 차례로 있고, 짧은 글자뿐이다', () => {
  for (const [i, { version, items }] of NOTES.entries()) {
    assert.match(version, /^\d+\.\d+\.\d+$/);
    if (i > 0) assert.ok(compare(NOTES[i - 1].version, version) > 0, version);
    assert.ok(items.length >= 1 && items.length <= 5, version);
    for (const text of items) {
      assert.ok(text.length <= 90, text);
      assert.doesNotMatch(text, /\*\*|`|[<>]/, '글자 그대로 보이므로 꾸미는 기호를 쓰지 않는다');
    }
  }
});

test('버전은 숫자로 비교한다', () => {
  assert.ok(compare('1.10.0', '1.9.9') > 0);
  assert.ok(compare('1.6.1', '2.0.0') < 0);
  assert.equal(compare('1.6.1', '1.6.1'), 0);
});

test('주나 부가 오르면 큰 갱신이다', () => {
  for (const [from, to] of [['1.6.1', '1.7.0'], ['1.6.1', '1.7.2'], ['1.9.0', '2.0.0'], ['1.9.9', '1.10.0']]) assert.ok(isBig(from, to), `${from} → ${to}`);
  for (const [from, to] of [['1.6.0', '1.6.1'], ['1.6.1', '1.6.1'], ['2.0.0', '1.9.0'], ['1.7.0', '1.6.5']]) assert.ok(!isBig(from, to), `${from} → ${to}`);
});

test('이전 버전보다 높고 지금 버전까지의 요약만 알린다', () => {
  const notes = ['1.8.0', '1.7.1', '1.7.0', '1.6.1'].map((version) => ({ version, items: [version] }));
  const shown = (...args) => toShow(...args, notes).map((n) => n.version);
  assert.deepEqual(shown('all', '1.7.0', '1.7.1'), ['1.7.1']);
  assert.deepEqual(shown('all', '1.6.1', '1.7.1'), ['1.7.1', '1.7.0']); // 건너뛴 버전도 담는다
  assert.deepEqual(shown('all', '1.0.0', '1.8.0'), ['1.8.0', '1.7.1', '1.7.0', '1.6.1']);
  assert.deepEqual(shown('big', '1.7.0', '1.7.1'), []);
  assert.deepEqual(shown('big', '1.6.1', '1.7.1'), ['1.7.1', '1.7.0']);
  assert.deepEqual(shown('off', '1.6.1', '1.8.0'), []);
  assert.deepEqual(shown('all', '1.8.0', '1.8.0'), []);
});
