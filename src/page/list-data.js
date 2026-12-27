// 코네 페이지가 받은 글 목록 응답을 콘텐츠 스크립트(list-authors.js)에 넘긴다.
// 응답을 볼 수 있는 곳이 페이지 안뿐이라 이 파일만 페이지의 실행 환경(world: MAIN)에서 돈다.
// 새로 요청하지 않고 페이지가 주고받는 내용을 바꾸지 않는다. 읽는 일도 콘텐츠 스크립트가 한다.
(function () {
  'use strict';

  const LIST_URL = 'https://api.kone.gg/v1/article/list';
  const SCRIPT = `script[data-sveltekit-fetched][data-url="${LIST_URL}"]`;
  /** 콘텐츠 스크립트가 준비되기 전에 모아 둘 응답 수 */
  const MAX_WAITING = 10;

  /** 콘텐츠 스크립트가 준비되기 전에 온 응답(Base64). 준비되면 null */
  let waiting = [];

  function send(body) {
    if (waiting) waiting = [...waiting, body].slice(-MAX_WAITING);
    else document.dispatchEvent(new CustomEvent('b64d-list-data', { detail: body }));
  }

  document.addEventListener('b64d-list-ready', () => {
    const bodies = waiting ?? [];
    waiting = null;
    bodies.forEach(send);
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
        if (typeof body === 'string') send(body);
      } catch {
        // 모르는 형식이면 닉네임으로 찾는다
      }
    }
    scripts.clear();
  }, { once: true });

  function sendBytes(buffer) {
    let binary = '';
    for (const b of new Uint8Array(buffer)) binary += String.fromCharCode(b);
    send(btoa(binary));
  }

  /**
   * 페이지가 응답을 읽을 때 같은 내용을 함께 읽는다. clone()으로 따로 읽으면, 코네가 자기 몫을 읽자마자
   * 요청을 중단(abort)해서 복사본이 끊긴다.
   */
  function watch(response) {
    if (!response.ok || response.url.split('?')[0] !== LIST_URL) return;
    response.arrayBuffer = function arrayBuffer() {
      const result = Response.prototype.arrayBuffer.call(this);
      result.then(sendBytes).catch(() => {});
      return result;
    };
  }

  // 그다음부터: 페이지를 넘기거나 게시판을 옮기면 fetch로 받는다. 페이지에는 원래의 결과를 그대로 돌려준다.
  // then을 페이지보다 먼저 등록하므로 watch와 sendBytes가 페이지의 처리보다 먼저 돈다. 목록이 그려질 때는 이미 ID를 안다.
  const original = window.fetch;
  window.fetch = function fetch(...args) {
    const result = Reflect.apply(original, this, args);
    result.then(watch).catch(() => {});
    return result;
  };
})();
