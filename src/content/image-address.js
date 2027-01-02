// 오래 열어 둔 페이지의 이미지를 검색할 때, 만료된 이미지 주소를 새 주소로 바꿔 준다.
(function (root) {
  'use strict';

  const { api, imageSearch } = root.B64D;

  const TIMEOUT_MS = 5000;

  /** 보고 있는 페이지를 코네에서 다시 받아 같은 이미지의 새 주소를 찾는다. 찾지 못하면 null이다. */
  async function refresh(src) {
    // 코네가 다른 곳으로 넘기면 따라가지 않는다
    const res = await fetch(root.location.href, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
    return res.ok ? imageSearch.findFresh(await res.text(), src) : null;
  }

  function start() {
    api.onMessage((message) => (message?.type === 'fresh-image' ? refresh(String(message.src)) : undefined));
  }

  root.B64D = Object.assign(root.B64D || {}, { imageAddress: { start } });
})(globalThis);
