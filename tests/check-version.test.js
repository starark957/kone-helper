'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { checkVersion, checkNotes, tagsFromLsRemote } = require('../scripts/check-version.js');

const TAGS = ['1.0.0', '1.0.1', '1.1.0'];
const ok = (v, extra = {}) => ({ manifest: v, pkg: v, lock: v, tags: TAGS, ...extra });

test('ls-remote 출력에서 vX.Y.Z 태그만 뽑는다', () => {
  const text = [
    'aaa\trefs/tags/v1.0.0',
    'bbb\trefs/tags/v1.0.0^{}',
    'ccc\trefs/tags/v1.1.0',
    'ddd\trefs/tags/v1.0.1.5',
    'eee\trefs/tags/latest',
    '',
  ].join('\n');
  assert.deepEqual(tagsFromLsRemote(text).sort(), ['1.0.0', '1.1.0']);
});

test('기존 태그보다 높은 새 버전은 통과', () => {
  assert.deepEqual(checkVersion(ok('1.1.1')), []);
  assert.deepEqual(checkVersion(ok('1.2.0', { headRef: 'release/1.2.0' })), []);
  assert.deepEqual(checkVersion(ok('2.0.0', { headRef: 'hotfix/2.0.0' })), []);
  assert.deepEqual(checkVersion(ok('0.1.0', { tags: [] })), []);
});

test('이미 있는 태그는 거부', () => {
  const errors = checkVersion(ok('1.1.0'));
  assert.ok(errors.some((e) => e.includes('이미 있습니다')));
});

test('다시 쓸 수 없는 버전(1.0.2)과 낮은 버전은 거부', () => {
  assert.ok(checkVersion(ok('1.0.2', { tags: ['1.0.1'] })).some((e) => e.includes('다시 쓸 수 없는')));
  assert.ok(checkVersion(ok('1.0.9')).some((e) => e.includes('높지 않습니다')));
});

test('SemVer가 아니면 거부', () => {
  for (const v of ['1.0.1.5', '1.0', 'v1.2.0', '01.2.0', '1.2.0-beta']) {
    assert.ok(checkVersion(ok(v)).some((e) => e.includes('SemVer')), v);
  }
});

test('세 파일의 버전이 다르면 거부', () => {
  const errors = checkVersion({ manifest: '1.2.0', pkg: '1.1.0', lock: '1.1.9', tags: TAGS });
  assert.equal(errors.length, 2);
});

test('브랜치 이름과 버전이 다르면 거부', () => {
  assert.ok(checkVersion(ok('1.2.0', { headRef: 'release/1.3.0' })).some((e) => e.includes('브랜치')));
  assert.deepEqual(checkVersion(ok('1.2.0', { headRef: 'feature/x' })), []);
});

test('문서 브랜치(docs/*): 최신 태그와 같은 버전이고 확장에 들어가는 파일이 그대로면 통과', () => {
  assert.deepEqual(checkVersion(ok('1.1.0', { headRef: 'docs/readme', changed: [], notes: '# 1.1.0\n- 고침\n' })), []);
});

test('문서 브랜치: 확장에 들어가는 파일이 바뀌었거나 확인하지 못했으면 거부', () => {
  const changed = checkVersion(ok('1.1.0', { headRef: 'docs/readme', changed: ['src/lib/base64.js'] }));
  assert.equal(changed.length, 1);
  assert.ok(changed[0].includes('src/lib/base64.js'));
  assert.ok(checkVersion(ok('1.1.0', { headRef: 'docs/readme' })).some((e) => e.includes('확인하지 못했습니다')));
});

test('문서 브랜치: 버전이 최신 태그와 다르거나 태그가 없으면 거부', () => {
  for (const v of ['1.0.1', '1.1.1', '2.0.0']) {
    assert.ok(checkVersion(ok(v, { headRef: 'docs/readme', changed: [] })).some((e) => e.includes('그대로여야')), v);
  }
  assert.ok(checkVersion(ok('1.1.0', { headRef: 'docs/readme', changed: [], tags: [] })).some((e) => e.includes('그대로여야')));
});

test('문서 브랜치가 아니면 파일이 그대로여도 이미 있는 태그는 거부', () => {
  for (const headRef of ['release/1.1.0', 'hotfix/1.1.0', 'feature/docs/readme', 'docs', 'develop', '']) {
    assert.ok(checkVersion(ok('1.1.0', { headRef, changed: [] })).some((e) => e.includes('이미 있습니다')), headRef);
  }
});

test('릴리스 노트: 첫 줄이 `# <버전>`이고 내용이 있으면 통과', () => {
  assert.deepEqual(checkNotes('# 1.2.1\n\n## 변경 사항\n- 고침\n', '1.2.1'), []);
  assert.deepEqual(checkNotes('\uFEFF# 1.2.1\r\n\r\n- 고침\r\n', '1.2.1'), []); // BOM·CRLF
  assert.deepEqual(checkVersion(ok('1.1.1', { notes: '# 1.1.1\n- 고침\n' })), []);
});

test('릴리스 노트: 없거나, 다른 버전이거나, 내용이 비면 거부', () => {
  assert.ok(checkNotes(null, '1.2.1')[0].includes('없습니다'));
  assert.ok(checkNotes('# 1.2.0\n- 지난 노트\n', '1.2.1')[0].includes('첫 줄'));
  assert.ok(checkNotes('## 변경 사항\n- 고침\n', '1.2.1')[0].includes('첫 줄'));
  assert.ok(checkNotes('# 1.2.1\n\n  \n', '1.2.1')[0].includes('내용이 없습니다'));
  assert.ok(checkVersion(ok('1.1.1', { notes: null })).some((e) => e.includes('RELEASE_NOTES.md')));
});

test('릴리스 노트를 넘기지 않으면 노트는 보지 않는다', () => {
  assert.deepEqual(checkVersion(ok('1.1.1')), []);
});
