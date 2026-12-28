// 서비스 워커: 콘텐츠 스크립트가 물어본 다운로드 링크를 그 사이트에 확인한다.
// 페이지 쪽 스크립트는 호스트 권한이 있는 사이트(kio.ac 등)의 응답도 읽을 수 없어서 여기서 요청한다.
'use strict';

importScripts('lib/browser-api.js', 'lib/settings.js', 'lib/link-check.js');

(function (root) {
  const { api, settings, linkCheck } = root.B64D;

  /** 결과를 다시 쓰는 시간. 만료된 링크는 되살아나는 일이 드물어 길게 둔다. */
  const KEEP_MS = { alive: 10 * 60_000, dead: 6 * 60 * 60_000, unknown: 60_000 };
  const MAX_PARALLEL = 4;

  /** 확인 중인 링크 → 결과 Promise. 같은 링크를 동시에 두 번 묻지 않는다. */
  const pending = new Map();
  const waiting = [];
  let running = 0;

  async function withSlot(fn) {
    if (running >= MAX_PARALLEL) await new Promise((resolve) => waiting.push(resolve));
    else running++;
    try {
      return await fn();
    } finally {
      const next = waiting.shift();
      if (next) next(); // 자리를 그대로 넘긴다
      else running--;
    }
  }

  /** 자동 디코딩이나 링크 만료 표시를 껐거나, 사용자가 브라우저 설정에서 그 사이트의 접근을 막았으면 묻지 않는다. */
  async function isOn(target) {
    const origin = linkCheck.originOf(target);
    const [s, allowed] = await Promise.all([settings.load(), origin ? api.hasOrigins([origin]) : true]);
    return s.enabled && s.linkStatus && allowed;
  }

  async function lookUp(target, key, remember) {
    const saved = (await api.sessionGet(key))[key];
    if (saved && Date.now() - saved.at < KEEP_MS[saved.state]) return saved.state;
    return withSlot(async () => {
      if (!(await isOn(target))) return 'unknown'; // 차례를 기다리는 동안 껐으면 묻지 않는다
      const state = await linkCheck.check(target);
      // 저장하지 못해도 확인한 결과는 쓴다
      if (remember) await api.sessionSet({ [key]: { state, at: Date.now() } }).catch(() => {});
      return state;
    });
  }

  /** remember: 결과를 기억할지. 시크릿 창에서 본 링크는 창을 닫은 뒤에 남지 않게 기억하지 않는다. */
  async function stateOf(href, remember) {
    const target = linkCheck.parse(href);
    if (!target || !(await isOn(target))) return 'unknown';
    const key = `link:${target.site}:${target.kind}:${target.id}`;
    const job = `${key}:${remember}`;
    if (!pending.has(job)) pending.set(job, lookUp(target, key, remember).finally(() => pending.delete(job)));
    return pending.get(job);
  }

  api.onMessage((message, sender) =>
    message?.type === 'link-state' ? stateOf(String(message.url), !sender.tab?.incognito) : undefined,
  );
})(globalThis);
