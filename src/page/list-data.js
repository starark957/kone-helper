// 코네 페이지가 받은 글 목록 응답을 콘텐츠 스크립트(list-authors.js, auto-refresh.js)에 넘긴다.
// 응답을 볼 수 있는 곳이 페이지 안뿐이라 이 파일만 페이지의 실행 환경(world: MAIN)에서 돈다.
// 페이지가 주고받는 내용을 바꾸지 않는다. 읽는 일도 콘텐츠 스크립트가 한다.
// 스스로 요청하는 것은 자동 새로고침(auto-refresh.js)이 물을 때뿐이고, 페이지가 보냈던 목록 요청을 그대로 다시 보낸다.
(function () {
  'use strict';

  const LIST_URL = 'https://api.kone.gg/v1/article/list';
  const SCRIPT = `script[data-sveltekit-fetched][data-url="${LIST_URL}"]`;
  /** 콘텐츠 스크립트가 준비되기 전에 모아 둘 응답 수 */
  const MAX_WAITING = 10;

  /** 다시 보낼 수 있게 기억할 요청 수와 기다릴 시간 */
  const MAX_REQUESTS = 10;
  const ASK_TIMEOUT_MS = 10_000;

  /** 콘텐츠 스크립트가 준비되기 전에 온 응답. 준비되면 null */
  let waiting = [];
  /** 응답까지 받은 목록 요청: 번호 → fetch의 인자. auto-refresh.js가 기억하는 번호와 같아야 하므로 응답을 넘길 때 함께 넣는다. */
  const requests = new Map();
  let lastKey = 0;

  /** detail은 '요청 번호 응답(Base64)'이다. 다시 보낼 수 없는 응답의 번호는 0이다. */
  function send(detail) {
    if (waiting) waiting = [...waiting, detail].slice(-MAX_WAITING);
    else document.dispatchEvent(new CustomEvent('b64d-list-data', { detail }));
  }

  document.addEventListener('b64d-list-ready', () => {
    const details = waiting ?? [];
    waiting = null;
    details.forEach(send);
  });

  // 처음 연 화면: 응답이 HTML에 들어 있다. 페이지가 시작하면서 지우므로 요소를 잡아 두었다가, HTML을 다 받은 뒤 읽는다.
  const scripts = new Set();
  const collect = () => document.querySelectorAll(SCRIPT).forEach((el) => scripts.add(el));
  const observer = new MutationObserver(collect);
  observer.observe(document, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', () => {
    collect();
    observer.disconnect();
    for (const el of scripts) {
      try {
        const { body } = JSON.parse(el.textContent);
        if (typeof body === 'string') send(`0 ${body}`);
      } catch {
        // 모르는 형식이면 닉네임으로 찾는다
      }
    }
    scripts.clear();
  }, { once: true });

  function toBase64(buffer) {
    let binary = '';
    for (const b of new Uint8Array(buffer)) binary += String.fromCharCode(b);
    return btoa(binary);
  }

  /** 요청을 기억하고 번호를 돌려준다. 코네는 주소 글자와 설정 객체로 부른다(2026-12-28 확인). 다른 모양이면 0 */
  function remember([url, init]) {
    if (typeof url !== 'string' || !init) return 0;
    const { signal, ...rest } = init; // 코네는 응답을 읽은 뒤 이 신호로 중단하므로 다시 쓸 수 없다
    requests.set(++lastKey, [url, rest]);
    if (requests.size > MAX_REQUESTS) requests.delete(requests.keys().next().value);
    return lastKey;
  }

  /**
   * 페이지가 응답을 읽을 때 같은 내용을 함께 읽는다. clone()으로 따로 읽으면, 코네가 자기 몫을 읽자마자
   * 요청을 중단(abort)해서 복사본이 끊긴다.
   */
  function watch(response, args) {
    if (!response.ok || response.url.split('?')[0] !== LIST_URL) return;
    response.arrayBuffer = function arrayBuffer() {
      const result = Response.prototype.arrayBuffer.call(this);
      result.then((buffer) => send(`${remember(args)} ${toBase64(buffer)}`)).catch(() => {});
      return result;
    };
  }

  // 그다음부터: 페이지를 넘기거나 게시판을 옮기면 fetch로 받는다. 페이지에는 원래의 결과를 그대로 돌려준다.
  // then을 페이지보다 먼저 등록하므로 watch와 sendBytes가 페이지의 처리보다 먼저 돈다. 목록이 그려질 때는 이미 ID를 안다.
  const original = window.fetch;
  window.fetch = function fetch(...args) {
    const result = Reflect.apply(original, this, args);
    result.then((response) => watch(response, args)).catch(() => {});
    return result;
  };

  // 자동 새로고침이 '요청 번호.확인 번호'를 주면 그 요청을 다시 보내 '요청 번호.확인 번호 응답'으로 답한다.
  // 받지 못하면 응답 자리가 비어 있다.
  document.addEventListener('b64d-list-ask', async (e) => {
    let body = '';
    try {
      const [url, init] = requests.get(Number.parseInt(e.detail, 10));
      const response = await original.call(window, url, { ...init, signal: AbortSignal.timeout(ASK_TIMEOUT_MS) });
      if (response.ok) body = toBase64(await response.arrayBuffer());
    } catch {
      // 연결이 끊겼거나 너무 늦다
    }
    document.dispatchEvent(new CustomEvent('b64d-list-answer', { detail: `${e.detail} ${body}` }));
  });
})();
