// chrome.* 와 browser.* (Firefox) 차이를 감추는 얇은 래퍼.
// 확장 전체에서 브라우저 API는 이 파일을 통해서만 부른다.
(function (root) {
  'use strict';

  const ext = root.browser ?? root.chrome;

  const api = {
    /** 저장된 설정을 읽는다. 없는 키는 defaults 값으로 채워진다. */
    storageGet(defaults) {
      return ext.storage.sync.get(defaults);
    },

    storageSet(values) {
      return ext.storage.sync.set(values);
    },

    storageRemove(key) {
      return ext.storage.sync.remove(key);
    },

    /** sync 영역이 바뀌면 cb(changes)를 부른다. 해제 함수를 돌려준다. */
    onStorageChanged(cb) {
      const listener = (changes, area) => {
        if (area === 'sync') cb(changes);
      };
      ext.storage.onChanged.addListener(listener);
      return () => ext.storage.onChanged.removeListener(listener);
    },

    /** 브라우저를 닫으면 지워지는 저장소. 서비스 워커에서만 쓸 수 있다. */
    sessionGet(key) {
      return ext.storage.session.get(key);
    },

    sessionSet(values) {
      return ext.storage.session.set(values);
    },

    /** 이 브라우저에만 두는 저장소. 동기화하지 않는다. */
    localGet(key) {
      return ext.storage.local.get(key);
    },

    localSet(values) {
      return ext.storage.local.set(values);
    },

    localRemove(key) {
      return ext.storage.local.remove(key);
    },

    /** 이 브라우저에만 두는 저장소에 key가 저장되면 cb를 부른다. */
    onLocalSet(key, cb) {
      ext.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes[key]?.newValue !== undefined) cb();
      });
    },

    /** 확장이 갱신되면 cb(이전 버전)를 부른다. 처음 설치했을 때나 브라우저만 갱신됐을 때는 부르지 않는다. */
    onUpdated(cb) {
      ext.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
        if (reason === 'update' && previousVersion) cb(previousVersion);
      });
    },

    /** 확장이 설치·갱신되거나 브라우저가 켜지면 cb를 부른다. */
    onReady(cb) {
      ext.runtime.onInstalled.addListener(() => cb());
      ext.runtime.onStartup.addListener(() => cb());
    },

    /** 우클릭 메뉴를 items로 바꾼다. 우클릭 메뉴가 없는 브라우저(휴대폰)에서는 아무 일도 하지 않는다. */
    async setMenu(items) {
      if (!ext.contextMenus) return;
      await ext.contextMenus.removeAll();
      for (const item of items) ext.contextMenus.create(item);
    },

    /** 이 확장의 우클릭 메뉴를 누르면 cb(항목 id, 이미지 주소, 탭)를 부른다. */
    onMenuClick(cb) {
      ext.contextMenus?.onClicked.addListener((info, tab) => cb(info.menuItemId, info.srcUrl, tab));
    },

    /** url을 tab의 바로 오른쪽 새 탭에서 연다. 그사이 tab이 닫혔거나 다른 창으로 갔으면 원래 창의 끝에 연다. */
    openBeside(url, tab) {
      const { windowId } = tab;
      return ext.tabs.create({ url, windowId, index: tab.index + 1, openerTabId: tab.id }).catch(() => ext.tabs.create({ url, windowId }));
    },

    /** 서비스 워커에 묻고 답을 기다린다. */
    sendMessage(message) {
      return ext.runtime.sendMessage(message);
    },

    /** 탭의 콘텐츠 스크립트에 묻고 답을 기다린다. 답할 스크립트가 없으면 오류가 난다. */
    askTab(tab, message) {
      return ext.tabs.sendMessage(tab.id, message);
    },

    /** 이 확장의 다른 스크립트가 보낸 메시지를 받는다. cb가 돌려준 Promise의 값으로 답한다(undefined면 답하지 않음). */
    onMessage(cb) {
      ext.runtime.onMessage.addListener((message, sender, reply) => {
        const answer = cb(message, sender);
        if (answer === undefined) return false;
        answer.then(reply, () => reply(undefined));
        return true; // 나중에 답한다
      });
    },

    /** 이 사이트들에 접근할 수 있는지. 필수 권한도 사용자가 브라우저 설정에서 막을 수 있다. */
    async hasOrigins(origins) {
      return Boolean(await ext.permissions?.contains({ origins: [...origins] }));
    },

    /**
     * 이 스크립트가 아직 확장과 연결돼 있는지. 확장이 갱신되거나 꺼지면 이미 열려 있던 페이지의 스크립트는
     * 화면에 남아 동작하지만 저장소를 쓸 수 없고, runtime.id가 사라진다.
     */
    isConnected() {
      try {
        return Boolean(ext.runtime?.id);
      } catch {
        return false;
      }
    },

    /** storageSet의 오류가 저장 공간(항목 수·용량)이 차서 난 것인지. 짧은 시간에 너무 자주 저장한 경우는 아니다. */
    isStorageFull(error) {
      return /MaxItems|MAX_ITEMS|QuotaBytes|QUOTA_BYTES/.test(String(error?.message ?? error));
    },

    /** 설정 페이지(manifest.json의 options_ui)를 탭으로 연다. 이미 열려 있으면 그 탭으로 간다. */
    openOptions() {
      return ext.runtime.openOptionsPage();
    },

    /** 확장 버전 (manifest.json의 version) */
    version() {
      return ext.runtime.getManifest().version;
    },
  };

  root.B64D = Object.assign(root.B64D || {}, { api });
})(globalThis);
