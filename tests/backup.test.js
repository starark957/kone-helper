const test = require('node:test');
const assert = require('node:assert/strict');
const backup = require('../src/lib/backup.js');

const NOW = 1000;
const raw = {
  enabled: false,
  'memo:a': { nick: '가', text: '메모', color: '#ff6900', at: 5 },
  'memonick:나': { text: '닉네임 메모', at: 6 },
  'block:b': { nick: '다', at: 7 },
  'blocknick:라': { at: 8 },
};
const file = (over = {}) => JSON.stringify({ app: 'kone-helper', format: 1, memos: [], blocked: [], ...over });

test('백업한 파일을 빈 저장소에 가져오면 메모와 차단이 그대로 돌아오고, 설정은 들어 있지 않다', () => {
  const text = backup.build(raw, new Date(0));
  const { enabled, ...users } = raw;
  assert.deepEqual(backup.plan({}, text, NOW), { values: users, memos: 2, blocked: 2, kept: 0, skipped: 0 });
  assert.doesNotMatch(text, /enabled/);
  assert.equal(JSON.parse(text).exportedAt, '1970-01-01T00:00:00.000Z');
});

test('지금 있는 항목은 지우지 않고, 같은 사람의 것은 더 최근에 저장한 쪽을 남긴다', () => {
  const now = {
    'memo:a': { nick: '가', text: '더 새것', at: 9 },
    'memonick:나': { text: '더 옛것', at: 1 },
    'memo:z': { nick: '하', text: '파일에 없는 것', at: 1 },
    'block:b': raw['block:b'],
  };
  const plan = backup.plan(now, backup.build(raw, new Date(0)), NOW);
  assert.deepEqual(plan, {
    values: { 'memonick:나': raw['memonick:나'], 'blocknick:라': raw['blocknick:라'] },
    memos: 1,
    blocked: 1,
    kept: 2,
    skipped: 0,
  });
});

test('파일 안에 같은 사람이 여러 번 나오면 최근 것만 보고 한 번만 센다', () => {
  const memo = (text, at) => ({ id: 'a', nick: '가', text, at });
  const plan = backup.plan({}, file({ memos: [memo('1', 1), memo('3', 3), memo('2', 2)] }), NOW);
  assert.equal(plan.values['memo:a'].text, '3');
  assert.deepEqual([plan.memos, plan.kept], [1, 0]);
  const kept = backup.plan({ 'memo:a': { nick: '가', text: '지금', at: 5 } }, file({ memos: [memo('1', 1), memo('3', 3)] }), NOW);
  assert.deepEqual([kept.values, kept.memos, kept.kept], [{}, 0, 1]);
});

test('손으로 고친 파일: 글은 저장할 때처럼 다듬고, 읽을 수 없는 항목은 건너뛴다', () => {
  const plan = backup.plan({}, `\uFEFF${file({
    memos: [
      { id: 'a', nick: ' 가 ', text: ` 두\n줄 ${'x'.repeat(200)}`, color: 'red; background: url(x)', at: 1e15 },
      { id: 'b', nick: '나', text: '  ', at: 1 },
      { id: 'c', nick: '다', text: 5 },
      { id: 7, nick: '라', text: '숫자 ID' },
      { nick: '', text: '닉네임도 ID도 없음' },
      null,
    ],
    blocked: [{ id: 'd'.repeat(101), nick: '마' }, { id: '', nick: '바' }, { id: '  ', nick: '사' }, { id: 'e', at: 'x' }],
  })}`, NOW);
  assert.deepEqual(Object.keys(plan.values), ['memo:a', 'block:e']);
  const { text, ...rest } = plan.values['memo:a'];
  assert.deepEqual(rest, { nick: '가', at: NOW }); // 색상 코드가 아닌 색은 버리고, 앞날의 시각은 지금으로 맞춘다
  assert.match(text, /^두 줄 x+$/);
  assert.equal(text.length, 100);
  assert.deepEqual(plan.values['block:e'], { nick: '', at: 0 });
  assert.deepEqual([plan.memos, plan.blocked, plan.skipped], [1, 1, 8]);
});

test('백업 파일이 아니거나 더 새로운 형식이면 까닭을 알린다', () => {
  for (const text of ['', '{', 'null', '[]', '{}', file({ app: 'other' }), file({ memos: {} }), file({ blocked: undefined }), file({ format: undefined }), file({ format: 0 }), file({ format: '2' }), file({ format: { toString: null } })]) {
    assert.throws(() => backup.plan({}, text, NOW), /백업 파일이 아닙니다/, text);
  }
  assert.throws(() => backup.plan({}, file({ format: 2 }), NOW), /더 새로운 버전/);
  // 새 형식은 구조도 다를 수 있다
  assert.throws(() => backup.plan({}, file({ format: 2, memos: undefined, blocked: {} }), NOW), /더 새로운 버전/);
});
