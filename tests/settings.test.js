const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const settings = require('../src/lib/settings.js');

const DEFAULTS = {
  enabled: true,
  areaTitle: true,
  areaBody: true,
  areaList: true,
  areaComment: true,
  shortTokens: true,
  color: 'blue',
  koneSameTab: false,
  linkStatus: true,
  blockNoTrace: false,
  productLinks: true,
  productPreview: true,
  productFullSize: false,
  productBlur: false,
  productBlurLevel: 5,
  imageSearch: true,
  autoRefresh: true,
  refreshSeconds: 'auto',
  refreshMaxSkip: 60,
  refreshIndicator: true,
  wideLayout: false,
  hideSubInfo: false,
  updateNotes: 'all',
};

test('빈 값이면 기본값 (1.0.0과 같은 동작)', () => {
  assert.deepEqual(settings.normalize(undefined), DEFAULTS);
  assert.deepEqual(settings.DEFAULTS, DEFAULTS);
});

test('1.0.0이 저장한 값({ enabled })은 그대로 이어받고 나머지는 기본값', () => {
  assert.deepEqual(settings.normalize({ enabled: false }), { ...DEFAULTS, enabled: false });
});

test('저장된 값이 기본값보다 우선', () => {
  const saved = {
    enabled: false,
    areaTitle: false,
    areaBody: false,
    areaList: false,
    areaComment: false,
    shortTokens: false,
    color: 'pink',
    koneSameTab: true,
    linkStatus: false,
    blockNoTrace: true,
    productLinks: false,
    productPreview: false,
    productFullSize: true,
    productBlur: true,
    productBlurLevel: 8,
    imageSearch: false,
    autoRefresh: false,
    refreshSeconds: 60,
    refreshMaxSkip: 0,
    refreshIndicator: false,
    wideLayout: true,
    hideSubInfo: true,
    updateNotes: 'off',
  };
  assert.deepEqual(settings.normalize(saved), saved);
});

test('댓글(areaComment)은 기본 켜짐: 저장된 값이 없는 기존 사용자도 댓글이 풀린다', () => {
  assert.equal(settings.normalize(undefined).areaComment, true);
  assert.equal(settings.normalize({ enabled: true, areaBody: false }).areaComment, true);
  assert.equal(settings.normalize({ areaComment: false }).areaComment, false);
});

test('예전 개발판의 includeComments만 저장돼 있어도 새 키(areaComment)로 이어받지 않는다', () => {
  assert.deepEqual(settings.normalize({ includeComments: true }), DEFAULTS);
  assert.deepEqual(settings.normalize({ includeComments: false }), DEFAULTS);
});

test('잘못된 값은 기본값으로', () => {
  assert.deepEqual(settings.normalize({ enabled: 'yes', areaBody: 0, color: 'red', koneSameTab: 'true' }), DEFAULTS);
});

test('색상은 정해진 이름만', () => {
  for (const c of settings.COLORS) assert.equal(settings.normalize({ color: c }).color, c);
  assert.equal(settings.normalize({ color: '#ff0000' }).color, 'blue');
});

/** 설정 페이지(options.html)의 드롭다운에 있는 [값, 글자] */
function pageOptions(id) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'options', 'options.html'), 'utf8');
  const [, body] = html.match(new RegExp(`<select [^>]*id="${id}"[^>]*>(.*?)</select>`, 's'));
  return [...body.matchAll(/<option value="([^"]+)">([^<]+)</g)].map((m) => [m[1], m[2]]);
}
/** '30초', '5분', '끔'이 뜻하는 초 */
const secondsOf = (label) => (label === '끔' ? 0 : parseInt(label, 10) * (label.endsWith('분') ? 60 : 1));

test('새로고침 주기는 정해진 값만, 설정 페이지의 목록과 같다', () => {
  for (const n of ['auto', ...settings.REFRESH_SECONDS]) assert.equal(settings.normalize({ refreshSeconds: n }).refreshSeconds, n);
  for (const n of [0, 1, -5, 7, '30', 'fast', null, Infinity]) assert.equal(settings.normalize({ refreshSeconds: n }).refreshSeconds, 'auto');
  const [off, auto, ...options] = pageOptions('refresh-seconds');
  assert.deepEqual([off, auto], [['0', '끔'], [settings.REFRESH_AUTO, '자동']]);
  assert.deepEqual(options.map(([value]) => Number(value)), settings.REFRESH_SECONDS);
  for (const [value, label] of options) assert.equal(Number(value), secondsOf(label));
});

test('새 글이 없어도 갱신하는 시간은 정해진 값만, 설정 페이지의 목록과 같다', () => {
  for (const n of settings.REFRESH_MAX_SKIPS) assert.equal(settings.normalize({ refreshMaxSkip: n }).refreshMaxSkip, n);
  for (const n of [1, -60, 90, '60', null, false, Infinity]) assert.equal(settings.normalize({ refreshMaxSkip: n }).refreshMaxSkip, 60);
  const options = pageOptions('refresh-max-skip');
  assert.deepEqual(options.map(([value]) => Number(value)), settings.REFRESH_MAX_SKIPS);
  for (const [value, label] of options) assert.equal(Number(value), secondsOf(label));
});

test('업데이트 알림은 정해진 값만, 설정 페이지의 목록과 같다', () => {
  for (const level of settings.UPDATE_NOTES) assert.equal(settings.normalize({ updateNotes: level }).updateNotes, level);
  for (const level of [true, false, '', 'none', null]) assert.equal(settings.normalize({ updateNotes: level }).updateNotes, 'all');
  assert.deepEqual(pageOptions('update-notes').map(([value]) => value), [...settings.UPDATE_NOTES].reverse());
});

test('흐림 정도는 정해진 범위의 정수만, 설정 페이지의 막대와 같다', () => {
  const { min, max } = settings.BLUR_LEVELS;
  for (let n = min; n <= max; n++) assert.equal(settings.normalize({ productBlurLevel: n }).productBlurLevel, n);
  for (const n of [min - 1, max + 1, 2.5, '3', null, NaN, Infinity]) assert.equal(settings.normalize({ productBlurLevel: n }).productBlurLevel, 5);
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'options', 'options.html'), 'utf8');
  assert.equal(min, 1);
  assert.match(html, new RegExp(`id="blur-level" min="0" max="${max}" step="1"`)); // 0은 끔
});

test('팝업과 설정 페이지의 스위치는 모두 있는 설정이고, 설정 페이지에서는 모든 설정을 바꿀 수 있다', () => {
  const read = (...file) => fs.readFileSync(path.join(__dirname, '..', 'src', ...file), 'utf8');
  const names = (html, attribute) => [...html.matchAll(new RegExp(`${attribute}="([^"]+)"`, 'g'))].flatMap((m) => m[1].split(' '));
  const [popup, page] = [read('popup', 'popup.html'), read('options', 'options.html')];
  for (const html of [popup, page]) {
    for (const key of [...names(html, 'data-key'), ...names(html, 'data-needs')]) {
      assert.equal(typeof settings.DEFAULTS[key], 'boolean', key);
    }
  }
  // 스위치가 아닌 설정은 options.js가 저장한다
  const script = read('options', 'options.js');
  for (const key of Object.keys(settings.DEFAULTS)) {
    assert.ok(names(page, 'data-key').includes(key) || new RegExp(`save\\(.*\\b${key}\\b|onPick\\(.*\\b${key}\\b`).test(script), key);
  }
});

test('예전 개발판이 저장한 키(decodeTitles, linkify, minLength 등)는 버린다', () => {
  const s = settings.normalize({
    enabled: false,
    decodeTitles: false,
    linkify: false,
    display: 'both',
    minLength: { body: 20 },
    includeComments: true,
  });
  assert.deepEqual(s, { ...DEFAULTS, enabled: false });
});

test('1.3.0까지 있던 메모 보이기(userMemo)와 차단한 사용자 가리기(blockUsers)는 꺼 두었어도 버린다', () => {
  assert.deepEqual(settings.normalize({ userMemo: false, blockUsers: false }), DEFAULTS);
});

test('링크 만료 표시는 기본 켜짐: 1.4.0 전 개발판에서 꺼 두었던 값(linkCheck)은 이어받지 않는다', () => {
  assert.equal(settings.normalize(undefined).linkStatus, true);
  assert.deepEqual(settings.normalize({ linkCheck: false }), DEFAULTS);
  assert.equal(settings.normalize({ linkStatus: false }).linkStatus, false);
});

test('설정과 관계없는 키(차단 목록)만 바뀌면 설정 변경으로 알리지 않는다', async () => {
  let listener;
  globalThis.B64D = { api: { storageGet: async () => ({}), onStorageChanged: (cb) => (listener = cb) } };
  let calls = 0;
  settings.onChange(() => calls++);
  listener({ 'block:a': { newValue: { nick: '가', at: 1 } } });
  listener({ color: { newValue: 'pink' } });
  await new Promise((r) => setTimeout(r, 5));
  delete globalThis.B64D;
  assert.equal(calls, 1);
});

test.describe('save', () => {
  /** 읽기·쓰기가 조금 늦게 끝나는 가짜 저장소 */
  function fakeStorage() {
    const store = {};
    const writes = [];
    const later = () => new Promise((r) => setTimeout(r, 5));
    globalThis.B64D = {
      api: {
        async storageGet() {
          await later();
          return { ...store };
        },
        async storageSet(values) {
          writes.push(values);
          await later();
          Object.assign(store, values);
        },
        onStorageChanged() {},
      },
    };
    return { store, writes };
  }

  test.afterEach(() => {
    delete globalThis.B64D;
  });

  test('바꾼 키만 저장하고 저장 뒤의 설정 전체를 돌려준다', async () => {
    const { writes } = fakeStorage();
    const next = await settings.save({ color: 'pink' });
    assert.deepEqual(writes, [{ color: 'pink' }]);
    assert.deepEqual(next, { ...DEFAULTS, color: 'pink' });
  });

  test('저장이 겹쳐도 먼저 바꾼 값이 덮이지 않는다', async () => {
    fakeStorage();
    await Promise.all([settings.save({ areaTitle: false }), settings.save({ areaList: false })]);
    const s = await settings.load();
    assert.equal(s.areaTitle, false);
    assert.equal(s.areaList, false);
  });

  test('areaComment: false를 저장하면 읽을 때 false', async () => {
    fakeStorage();
    const next = await settings.save({ areaComment: false });
    assert.equal(next.areaComment, false);
    assert.equal((await settings.load()).areaComment, false);
  });

  test('areaComment 저장이 다른 키를 덮지 않는다', async () => {
    const { store, writes } = fakeStorage();
    Object.assign(store, { areaTitle: false, color: 'pink', koneSameTab: true });
    const next = await settings.save({ areaComment: false });
    assert.deepEqual(writes, [{ areaComment: false }]);
    assert.deepEqual(next, { ...DEFAULTS, areaTitle: false, color: 'pink', koneSameTab: true, areaComment: false });
  });

  test('잘못된 값은 기본값으로, 모르는 키는 저장하지 않는다', async () => {
    const { writes } = fakeStorage();
    await settings.save({ color: 'red', minLength: 20 });
    assert.deepEqual(writes, [{ color: 'blue' }]);
  });
});
