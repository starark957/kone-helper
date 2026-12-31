// 코네 글 목록 응답(api.kone.gg/v1/article/list)에서 글마다 작성자의 ID와 닉네임, 올린 시각을 읽는다. DOM에 의존하지 않는다.
// 목록 화면에는 닉네임만 나오지만 응답에는 프로필 주소(/u/<ID>)에 쓰는 ID도 들어 있다(2026-12-27 확인).
//
// 응답은 코네가 쓰는 이진 형식(application/sef)이고, 값마다 앞에 종류를 적어 둔다.
// 모르는 종류가 나오거나 길이가 맞지 않으면 아무것도 읽지 않는다. 그러면 전처럼 닉네임으로 찾는다.
(function (root) {
  'use strict';

  /** 값의 종류 → 길이(바이트). 여기에서 읽는 값이 아니면 건너뛴다. */
  const FIXED = new Map([
    [0x01, 1], // bool
    [0x10, 1], [0x11, 2], [0x12, 4], [0x13, 8], // uint8~uint64
    [0x18, 1], [0x19, 2], [0x1a, 4], [0x1b, 8], // int8~int64
    [0x20, 4], [0x21, 8], // float32, float64
    [0xc0, 12], [0xc1, 8], [0xc2, 16], // 시각, 기간, UUID
  ]);
  const ANY = 0x02;
  const OPTION = 0x03;
  const UINT8 = 0x10;
  const BYTES = 0x30;
  const STRING = 0x31;
  const ARRAY = 0x40;
  const STRUCT = 0x41; // map도 같다
  const UNION = 0x42;
  const MAX_DEPTH = 64;
  /** Date가 나타낼 수 있는 가장 늦은 시각(ms) */
  const MAX_TIME = 8.64e15;

  /** 응답의 필드 번호 */
  const ARTICLES = 0;
  const ARTICLE_ID = 0;
  const ARTICLE_AUTHOR = 32;
  /** 올린 시각(2026-12-31 확인). 글 ID에도 시각이 있지만 쓰기 시작한 때라, 임시 저장한 글은 며칠씩 어긋난다. */
  const ARTICLE_POSTED = 80;
  const AUTHOR_ID = 16;
  const AUTHOR_NICK = 17;

  /** 이진 값 하나를 읽는다. 구조체는 Map(번호나 이름 → 값), 배열은 Array, 없는 값은 null, UUID 등은 Uint8Array. */
  function decode(bytes) {
    let at = 0;
    const text = new TextDecoder('utf-8', { fatal: true });

    function take(length) {
      if (length > bytes.length - at) throw new RangeError('응답이 중간에 끝났다');
      at += length;
      return bytes.subarray(at - length, at);
    }
    const byte = () => take(1)[0];

    /** 가변 길이 정수. 앞 바이트가 큰 자리이고, 이어질 때마다 1을 더한다. */
    function size() {
      let b = byte();
      let n = b & 0x7f;
      while (b & 0x80) {
        b = byte();
        n = (n + 1) * 128 + (b & 0x7f);
        if (n > bytes.length) throw new RangeError('길이가 응답보다 크다');
      }
      return n;
    }

    /** 종류. option과 배열은 안에 든 값의 종류가 이어진다. */
    function type() {
      const out = [byte()];
      while (out.at(-1) === OPTION || out.at(-1) === ARRAY) {
        if (out.length > MAX_DEPTH) throw new RangeError('너무 깊다');
        out.push(byte());
      }
      return out;
    }

    function value(types, i, depth) {
      if (depth > MAX_DEPTH) throw new RangeError('너무 깊다');
      const kind = types[i];
      if (FIXED.has(kind)) {
        const raw = take(FIXED.get(kind));
        return kind === UINT8 ? raw[0] : raw;
      }
      switch (kind) {
        case ANY:
          return value(type(), 0, depth + 1);
        case OPTION:
          return byte() === 0 ? null : value(types, i + 1, depth + 1);
        case BYTES:
          return take(size());
        case STRING:
          return text.decode(take(size()));
        case ARRAY:
          return Array.from({ length: size() }, () => value(types, i + 1, depth + 1));
        case STRUCT: {
          const out = new Map();
          for (let n = size(); n > 0; n--) {
            const key = value(type(), 0, depth + 1);
            out.set(key, value(type(), 0, depth + 1));
          }
          return out;
        }
        case UNION:
          take(size()); // 이름
          return value(type(), 0, depth + 1);
        default:
          throw new TypeError(`모르는 종류 0x${kind.toString(16)}`);
      }
    }

    const out = value(type(), 0, 0);
    if (at !== bytes.length) throw new RangeError('읽고 남은 것이 있다');
    return out;
  }

  const DIGITS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-';

  /** 글의 UUID를 주소(/s/<서브>/<글 ID>)에 쓰는 22자로 바꾼다. 바이트를 뒤집은 128비트 수를 64진법으로 적은 것이다. */
  function articleId(uuid) {
    let n = 0n;
    for (const b of [...uuid].reverse()) n = (n << 8n) | BigInt(b);
    let out = '';
    for (let i = 0; i < 22; i++) {
      out = DIGITS[Number(n & 63n)] + out;
      n >>= 6n;
    }
    return out;
  }

  const isArticle = (item) => item instanceof Map;

  /** 응답의 글들. 읽을 수 없는 글이 섞여 있을 수 있다. 모르는 형식이면 null */
  function articlesOf(bytes) {
    try {
      const articles = decode(bytes).get(ARTICLES);
      return Array.isArray(articles) ? articles : null;
    } catch {
      return null;
    }
  }

  /** 글의 주소에 쓰는 ID. 읽을 수 없으면 null */
  function idOf(item) {
    const uuid = item.get(ARTICLE_ID);
    return uuid instanceof Uint8Array && uuid.length === 16 ? articleId(uuid) : null;
  }

  /**
   * 응답에 있는 모든 글의 ID(화면의 순서대로). 모르는 형식이거나, 글이 있는데 ID를 하나도 읽을 수 없으면 null.
   * 화면의 목록과 비교하는 값이므로, 읽을 수 없는 글이 섞여 있을 때도 null이다.
   */
  function articleIds(bytes) {
    const articles = articlesOf(bytes);
    if (!articles?.every(isArticle)) return null;
    const ids = articles.map(idOf).filter(Boolean);
    return ids.length > 0 || articles.length === 0 ? ids : null;
  }

  /**
   * 글마다 올린 시각(ms). 읽을 수 없는 글은 뺀다.
   * @returns {Array<[string, number]>} [글 ID, 시각]
   */
  function postedTimes(bytes) {
    const out = [];
    for (const item of articlesOf(bytes)?.filter(isArticle) ?? []) {
      const id = idOf(item);
      const raw = item.get(ARTICLE_POSTED);
      if (!id || !(raw instanceof Uint8Array) || raw.length !== 12) continue;
      const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
      const ms = Number(view.getBigInt64(0, true)) * 1000 + Math.floor(view.getUint32(8, true) / 1e6);
      if (ms > 0 && ms < MAX_TIME) out.push([id, ms]);
    }
    return out;
  }

  /** 자동 주기를 정할 때 보는 최근 글의 수와, 주기의 범위(초) */
  const RECENT = 10;
  const MIN_CHECK = 10;
  const MAX_CHECK = 180;

  /**
   * 글이 올라온 간격에 맞춘 확인 주기(초). 최근 글의 평균 간격의 절반이다. 시각이 하나도 없으면 null.
   * 마지막 글 뒤로 지난 시간도 세므로 새 글이 끊기면 길어진다. 컴퓨터의 시계가 늦으면 글끼리의 간격만 본다.
   * 시계가 빠르면 그만큼 간격이 길게 나온다(길어도 MAX_CHECK).
   * @param {number[]} times 글을 올린 시각(ms)
   */
  function checkSeconds(times, now) {
    const recent = [...times].sort((a, b) => b - a).slice(0, RECENT);
    if (recent.length === 0) return null;
    const gap = (Math.max(now, recent[0]) - recent.at(-1)) / recent.length / 1000;
    return Math.min(Math.max(gap / 2, MIN_CHECK), MAX_CHECK);
  }

  /** list-data.js가 Base64로 넘긴 응답을 바이트로 바꾼다. 잘못된 글자면 빈 값 */
  function fromBase64(body) {
    try {
      return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    } catch {
      return new Uint8Array();
    }
  }

  /**
   * 글 목록 응답을 읽는다. 모르는 형식이면 빈 배열이고, 작성자를 읽을 수 없는 글은 뺀다.
   * @param {Uint8Array} bytes
   * @returns {Array<{ article: string, id: string, nick: string }>}
   */
  function parse(bytes) {
    const out = [];
    for (const item of articlesOf(bytes)?.filter(isArticle) ?? []) {
      const article = idOf(item);
      const author = item.get(ARTICLE_AUTHOR);
      if (!article || !(author instanceof Map)) continue;
      const id = author.get(AUTHOR_ID);
      const nick = author.get(AUTHOR_NICK);
      if (typeof id === 'string' && id && typeof nick === 'string') out.push({ article, id, nick: nick.trim() });
    }
    return out;
  }

  const articleList = { parse, articleIds, postedTimes, checkSeconds, articleId, fromBase64 };

  if (typeof module === 'object' && module.exports) module.exports = articleList;
  else root.B64D = Object.assign(root.B64D || {}, { articleList });
})(globalThis);
