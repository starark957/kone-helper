// 메모와 차단 목록의 백업 파일(JSON). 파일을 만들고 읽는 순수 함수이고, 저장소와 화면은 options.js가 다룬다.
(function (root) {
  'use strict';

  const isNode = typeof module === 'object' && module.exports;
  const userEntries = isNode ? require('./user-entries.js') : root.B64D.userEntries;
  const memos = isNode ? require('./memos.js') : root.B64D.memos;

  const APP = 'kone-helper';
  /** 파일 형식의 번호. 예전 버전이 읽을 수 없게 형식을 바꿀 때만 올린다. */
  const FORMAT = 1;
  /** 저장소 한도(100KB)를 다 채워도 넘지 않는 크기. 엉뚱한 큰 파일을 읽지 않게 한다. */
  const MAX_FILE_SIZE = 1024 * 1024;
  /** ID와 닉네임의 최대 길이. 손상된 파일이 저장소를 채우지 않게 한다. */
  const MAX_NAME_LENGTH = 100;

  const memoEntries = userEntries.create('memo');
  const blockEntries = userEntries.create('block');

  /**
   * 저장소 전체 값에서 백업 파일의 내용을 만든다. 설정은 넣지 않는다.
   * @param {Date} date 만든 시각
   * @returns {string} JSON
   */
  function build(raw, date) {
    const user = ({ id, nick, value }) => ({ id, nick, at: Number(value.at) || 0 });
    return JSON.stringify(
      {
        app: APP,
        format: FORMAT,
        exportedAt: date.toISOString(),
        memos: memoEntries
          .parse(raw)
          .filter(({ value }) => typeof value.text === 'string' && value.text)
          .map((e) => ({ ...user(e), text: e.value.text, color: memos.normalizeColor(e.value.color) })),
        blocked: blockEntries.parse(raw).map(user),
      },
      null,
      2,
    );
  }

  /** 파일의 사용자 하나. 읽을 수 없으면 null. ID를 모르는 항목(id: null)은 닉네임이 있어야 한다. */
  function readUser(item, now) {
    if (!item || typeof item !== 'object') return null;
    const { id = null, nick = '', at } = item;
    if (typeof nick !== 'string' || nick.length > MAX_NAME_LENGTH) return null;
    if (id === null ? !nick.trim() : typeof id !== 'string' || !id.trim() || id.length > MAX_NAME_LENGTH) return null;
    return { user: { id, nick }, at: Number.isFinite(at) ? Math.min(Math.max(at, 0), now) : 0 };
  }

  /**
   * 백업 파일을 읽어 저장할 값을 정한다. 지금 있는 항목은 지우지 않고, 같은 사람의 것은 더 최근에 저장한 쪽을 남긴다.
   * 읽을 수 없는 파일이면 사용자에게 보일 문구로 오류를 던진다.
   * @param {object} raw 지금 저장소 전체 값
   * @returns {{ values: object, memos: number, blocked: number, kept: number, skipped: number }}
   *   values: 저장할 값, memos·blocked: 새로 넣거나 바꿀 수, kept: 그대로 둔 수, skipped: 읽을 수 없어 건너뛴 수
   */
  function plan(raw, text, now) {
    let file;
    try {
      file = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      file = null;
    }
    // 새 형식은 구조도 다를 수 있으므로 형식의 번호를 먼저 본다
    if (file?.app === APP && typeof file.format === 'number' && file.format > FORMAT) {
      throw new Error('더 새로운 버전에서 만든 백업 파일입니다. 확장을 업데이트한 뒤 다시 해 보세요.');
    }
    if (file?.app !== APP || file.format !== FORMAT || !Array.isArray(file.memos) || !Array.isArray(file.blocked)) {
      throw new Error('Kone Helper의 백업 파일이 아닙니다.');
    }

    const result = { values: {}, memos: 0, blocked: 0, kept: 0, skipped: 0 };
    /** 파일의 항목: key → { kind, value }. 같은 사람이 여러 번 나오면 최근 것만 남긴다. */
    const items = new Map();
    const add = (kind, entries, item, toData) => {
      const read = readUser(item, now);
      const data = read && toData(item);
      if (!data) {
        result.skipped++;
        return;
      }
      const [key, value] = entries.toItem(read.user, data, read.at);
      if (!(items.get(key)?.value.at >= value.at)) items.set(key, { kind, value });
    };
    for (const item of file.memos) {
      add('memos', memoEntries, item, ({ text: memo, color }) => (typeof memo === 'string' ? memos.toData(memo, color) : null));
    }
    for (const item of file.blocked) add('blocked', blockEntries, item, () => ({}));
    for (const [key, { kind, value }] of items) {
      const current = Object.hasOwn(raw, key) ? raw[key] : null;
      if (current && (Number(current.at) || 0) >= value.at) {
        result.kept++;
      } else {
        result.values[key] = value;
        result[kind]++;
      }
    }
    return result;
  }

  const backup = { MAX_FILE_SIZE, build, plan };

  if (isNode) module.exports = backup;
  else root.B64D = Object.assign(root.B64D || {}, { backup });
})(globalThis);
