// 스토어 이미지용 가짜 chrome.* API. 설정은 메모리에 둔다.
// 링크 상태는 globalThis.__b64dLinks(주소 → 상태)에서 답하고 실제 사이트에는 접속하지 않는다.
// globalThis.__b64dHold가 있으면 그때까지 설정을 답하지 않는다(GIF에서 디코딩하기 전의 모습을 찍는다).
// shots.html이 불러온다.
(function () {
  'use strict';
  const data = {};
  const listeners = new Set();
  globalThis.chrome = {
    storage: {
      sync: {
        async get(defaults) {
          await globalThis.__b64dHold;
          return { ...(defaults || {}), ...data };
        },
        async set(values) {
          const changes = {};
          for (const [k, v] of Object.entries(values)) { changes[k] = { oldValue: data[k], newValue: v }; data[k] = v; }
          for (const l of listeners) l(changes, 'sync');
        },
        async remove(key) {
          if (!(key in data)) return;
          const changes = { [key]: { oldValue: data[key] } };
          delete data[key];
          for (const l of listeners) l(changes, 'sync');
        },
      },
      local: { get: async () => ({}) }, // 알릴 갱신이 없다
      onChanged: { addListener: (l) => listeners.add(l), removeListener: (l) => listeners.delete(l) },
    },
    runtime: {
      getManifest: () => ({ version: '' }),
      onMessage: { addListener() {} },
      sendMessage: async ({ url }) => globalThis.__b64dLinks?.[url],
    },
  };
})();
