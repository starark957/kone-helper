// 확장이 갱신된 뒤 처음 보는 코네 화면에 바뀐 점을 한 번 띄운다. 무엇을 알릴지는 서비스 워커(background.js)가 정한다.
(function (root) {
  'use strict';

  const { api } = root.B64D;

  const CLASS = 'b64d-notes';
  const RELEASE_URL = 'https://github.com/starark957/kone-helper/releases/tag/v';

  function el(tag, name, text) {
    const node = document.createElement(tag);
    node.className = `${CLASS}-${name}`;
    if (text) node.textContent = text;
    return node;
  }

  /** @param {Array<{ version: string, items: string[] }>} notes 새 버전이 앞에 온다 */
  function show(notes) {
    const box = document.createElement('section');
    box.className = CLASS;
    // 읽던 글을 막지 않게 초점을 가져오지 않는다
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Kone Helper 갱신 안내');

    const body = el('div', 'body');
    for (const { version, items } of notes) {
      if (notes.length > 1) body.append(el('div', 'version', version));
      const list = el('ul', 'list');
      list.append(...items.map((text) => el('li', 'item', text)));
      body.append(list);
    }

    const more = el('a', 'btn', '자세히');
    more.href = RELEASE_URL + notes[0].version;
    more.target = '_blank';
    more.rel = 'noreferrer';
    const close = el('button', 'btn', '닫기');
    close.type = 'button';
    close.addEventListener('click', () => box.remove());
    const foot = el('div', 'foot');
    foot.append(el('span', 'hint', '확장 설정에서 끌 수 있습니다'), more, close);

    box.append(el('div', 'head', `Kone Helper가 ${notes[0].version} 버전으로 갱신되었습니다`), body, foot);
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') box.remove();
    });
    document.body.append(box);
  }

  async function check() {
    // 알릴 것이 없으면(거의 언제나) 서비스 워커를 깨우지 않는다
    if (!(await api.localGet('notesFrom')).notesFrom) return;
    const notes = await api.sendMessage({ type: 'take-notes' });
    if (notes?.length > 0) show(notes);
  }

  /** 뒤에서 열린 탭이 안내를 가져가면 못 볼 수 있으므로, 이 탭을 볼 때 확인한다. */
  function checkWhenVisible() {
    if (document.visibilityState === 'visible') check().catch(() => {}); // 못 읽으면 다음에 여는 화면에서 다시 본다
    else document.addEventListener('visibilitychange', checkWhenVisible, { once: true });
  }

  function start() {
    // 브라우저를 켤 때 확장이 갱신되면 서비스 워커가 갱신을 적기 전에 페이지가 먼저 열릴 수 있다
    api.onLocalSet('notesFrom', checkWhenVisible);
    checkWhenVisible();
  }

  root.B64D = Object.assign(root.B64D || {}, { updateNotes: { start } });
})(globalThis);
