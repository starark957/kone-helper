// 글 목록에 나온 글의 작성자 ID를 모아 둔다. 응답은 list-data.js가 넘겨주고 article-list.js가 읽는다.
(function (root) {
  'use strict';

  const { articleList } = root.B64D;

  /** 기억할 글 수. 오래된 것부터 잊는다. */
  const MAX_ARTICLES = 2000;

  /** 글 ID → { id, nick } */
  const authors = new Map();

  function add(body) {
    let bytes;
    try {
      bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    } catch {
      return false;
    }
    const list = articleList.parse(bytes);
    for (const { article, id, nick } of list) {
      authors.delete(article); // 다시 넣어 최근 것으로 만든다
      authors.set(article, { id, nick });
    }
    for (const key of authors.keys()) {
      if (authors.size <= MAX_ARTICLES) break;
      authors.delete(key);
    }
    return list.length > 0;
  }

  /**
   * 글 목록의 행(a)에 보이는 작성자의 ID. 모르면 null.
   * 응답의 닉네임이 화면의 닉네임과 다르면 쓰지 않는다(행이 다른 글로 바뀌는 중이거나 응답을 잘못 읽었을 때 엉뚱한 사람을 가리지 않게).
   */
  function idOf(row, nick) {
    const article = /^\/s\/[^/]+\/([^/]+)/.exec(row?.pathname ?? '')?.[1];
    const author = authors.get(article);
    return author && author.nick === nick ? author.id : null;
  }

  /** 응답을 받기 시작한다. 새로 알게 된 작성자가 있을 때마다 cb를 부른다. */
  function start(cb) {
    document.addEventListener('b64d-list-data', (e) => {
      if (typeof e.detail === 'string' && add(e.detail)) cb();
    });
    document.dispatchEvent(new CustomEvent('b64d-list-ready'));
  }

  root.B64D = Object.assign(root.B64D || {}, { listAuthors: { idOf, start } });
})(globalThis);
