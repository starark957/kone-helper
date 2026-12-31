(function (root) {
  'use strict';

  const { api, settings, blocklist, memos, backup } = root.B64D;
  const enabled = document.getElementById('enabled');
  const options = document.getElementById('options');
  const colorOptions = document.getElementById('color-options');
  const productOptions = document.getElementById('product-options');
  const previewOptions = document.getElementById('preview-options');
  const blurLevel = document.getElementById('blur-level');
  const blurLevelValue = document.getElementById('blur-level-value');
  const refreshOptions = document.getElementById('refresh-options');
  /** 켜기·끄기 옵션: data-key가 설정 이름 */
  const switches = [...document.querySelectorAll('input[data-key]')];
  /** 하나만 고르는 옵션 */
  const radios = (name) => [...document.querySelectorAll(`input[name="${name}"]`)];
  const colors = radios('color');
  const previews = radios('preview');
  const refreshes = radios('refresh');
  const maxSkips = radios('max-skip');

  const tabs = [...document.querySelectorAll('[role="tab"]')];

  function showTab(tab) {
    for (const t of tabs) {
      const selected = t === tab;
      t.setAttribute('aria-selected', String(selected));
      t.tabIndex = selected ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !selected;
    }
  }

  /** 탭은 누르거나 좌우 화살표로 바꾼다. 주소에 #users를 붙이면 메모·차단 탭부터 연다. */
  function installTabs() {
    for (const [i, tab] of tabs.entries()) {
      tab.addEventListener('click', () => showTab(tab));
      tab.addEventListener('keydown', (e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!step || e.altKey || e.ctrlKey || e.metaKey) return; // Alt+화살표는 브라우저의 뒤로·앞으로 가기다
        e.preventDefault();
        const next = tabs[(i + step + tabs.length) % tabs.length];
        showTab(next);
        next.focus();
      });
    }
    showTab(tabs.find((t) => `#${t.getAttribute('aria-controls')}` === root.location.hash) ?? tabs[0]);
  }

  function check(inputs, value) {
    for (const input of inputs) input.checked = input.value === value;
  }

  /** 흐림 막대의 맨 왼쪽(0)은 끔이다. 화면 낭독기도 숫자 대신 그렇게 읽게 한다. */
  function renderBlurLevel() {
    const text = blurLevel.value === '0' ? '끔' : blurLevel.value;
    blurLevelValue.textContent = text;
    blurLevel.setAttribute('aria-valuetext', text);
  }

  function render(s) {
    enabled.checked = s.enabled;
    options.disabled = !s.enabled; // 꺼져 있으면 나머지 옵션은 흐리게 막는다
    colorOptions.disabled = !s.enabled && !s.productLinks; // 품번 링크도 이 색을 쓴다
    productOptions.disabled = !s.productLinks;
    previewOptions.disabled = !s.productPreview;
    blurLevel.value = String(s.productBlur ? s.productBlurLevel : 0);
    renderBlurLevel();
    refreshOptions.disabled = !s.autoRefresh;
    for (const input of switches) input.checked = s[input.dataset.key];
    check(colors, s.color);
    check(previews, !s.productPreview ? 'off' : s.productFullSize ? 'full' : 'small');
    check(refreshes, String(s.autoRefresh ? s.refreshSeconds : 0));
    check(maxSkips, String(s.refreshMaxSkip));
  }

  /** 저장된 목록. 검색어가 바뀌면 다시 읽지 않고 이것으로 그린다. */
  const users = { memos: [], blocked: [] };
  const search = document.getElementById('search');
  /** 목록이 비었을 때의 안내(popup.html에 적힌 글) */
  const EMPTY_TEXT = Object.fromEntries(Object.keys(users).map((name) => [name, document.getElementById(`${name}-empty`).textContent]));

  /** 대소문자와 한글의 저장 방식(자모 분리)이 달라도 찾게 한다. */
  const fold = (text) => text.normalize('NFC').toLowerCase();

  /** 닉네임, 사용자 ID, 메모 중 하나에 검색어가 들어 있는지 */
  function matchesSearch({ nick, id, text }) {
    const query = fold(search.value.trim());
    return [nick, id, text].some((value) => fold(value ?? '').includes(query));
  }

  /**
   * 사용자 목록(메모, 차단)을 '사용자 | 내용 | 버튼' 줄로 그린다. 닉네임은 페이지에서 온 글자이므로 textContent로만 넣는다.
   * describe: 항목 → 내용 칸의 글, action: 버튼 글자, remove: 버튼을 눌렀을 때 지우는 함수
   */
  function renderUsers(name, all, { describe, action, remove }) {
    const list = all.filter(matchesSearch);
    const ul = document.getElementById(name);
    const empty = document.getElementById(`${name}-empty`);
    empty.hidden = list.length > 0;
    empty.textContent = all.length > 0 ? '검색 결과가 없습니다' : EMPTY_TEXT[name];
    ul.hidden = list.length === 0;
    const focused = [...ul.querySelectorAll('button')].indexOf(document.activeElement);
    const focusedKey = document.activeElement?.dataset.user;
    ul.classList.toggle('is-short', list.length <= 3);
    ul.replaceChildren(
      ...list.map((user) => {
        const span = (className, content) => {
          const node = document.createElement('span');
          node.className = className;
          node.append(...content);
          return node;
        };
        const label = user.nick || user.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = action;
        btn.dataset.user = user.key;
        btn.setAttribute('aria-label', `${label} ${action}`);
        btn.addEventListener('click', () => trySave(() => remove(user.key)));
        const li = document.createElement('li');
        const desc = span('desc', [describe(user)]);
        if (user.color) { // 색을 고른 메모는 글 앞에 그 색을 보인다
          const dot = span('dot', []);
          dot.style.background = user.color;
          desc.prepend(dot);
        }
        li.append(span('title', [label]), desc, btn);
        return li;
      }),
    );
    if (focused < 0) return;
    // 다시 그리면 초점이 사라지므로 돌려준다. 지운 줄이면 그 자리에 온 줄, 남은 줄이 없으면 탭으로 옮긴다.
    const buttons = [...ul.querySelectorAll('button')];
    const next = buttons.find((b) => b.dataset.user === focusedKey) ?? buttons[Math.min(focused, buttons.length - 1)];
    (next ?? tabs.find((t) => t.tabIndex === 0)).focus();
  }

  function renderLists() {
    renderUsers('memos', users.memos, { describe: (u) => u.text, action: '삭제', remove: memos.remove });
    renderUsers('blocked', users.blocked, { describe: (u) => u.id ?? '닉네임으로 차단', action: '해제', remove: blocklist.remove });
    const none = users.memos.length + users.blocked.length === 0;
    document.getElementById('export').disabled = none;
    search.hidden = none && !search.value; // 마지막 항목을 지워도 적던 검색어는 지울 수 있게 남긴다
  }

  const setList = (name) => (list) => {
    users[name] = list;
    renderLists();
  };

  /** 저장하지 못하면 까닭을 알린다. */
  async function trySave(save) {
    try {
      await save();
    } catch (error) {
      root.alert(
        api.isStorageFull(error)
          ? '저장 공간이 가득 차서 저장하지 못했습니다. 쓰지 않는 차단이나 메모를 지우고 다시 해 보세요.'
          : `저장하지 못했습니다. 잠시 뒤에 다시 해 보세요.\n(${error?.message ?? error})`,
      );
    }
  }

  function setBackupStatus(text) {
    document.getElementById('backup-status').textContent = text;
  }

  /** 백업 파일을 내려받는다. 저장 창이 떠서 팝업이 닫혀도 끊기지 않게 blob 대신 data 주소로 넘긴다. */
  async function exportBackup() {
    const now = new Date();
    const link = document.createElement('a');
    const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    link.download = `kone-helper-backup-${day}.json`;
    link.href = `data:application/json;charset=utf-8,${encodeURIComponent(backup.build(await api.storageGet(null), now))}`;
    link.click();
  }

  async function importBackup(file) {
    try {
      if (file.size > backup.MAX_FILE_SIZE) throw new Error('파일이 너무 큽니다. Kone Helper의 백업 파일이 아닙니다.');
      const text = await file.text(); // 저장소는 파일을 다 읽은 뒤에 읽는다. 그사이에 바뀐 항목을 덮지 않게 한다
      const plan = backup.plan(await api.storageGet(null), text, Date.now());
      if (plan.memos + plan.blocked > 0) await api.storageSet(plan.values);
      const notes = [`메모 ${plan.memos}개, 차단 ${plan.blocked}개를 가져왔습니다`];
      if (plan.kept > 0) notes.push(`이미 있는 ${plan.kept}개는 그대로 두었습니다`);
      if (plan.skipped > 0) notes.push(`읽을 수 없는 ${plan.skipped}개는 건너뛰었습니다`);
      setBackupStatus(notes.join('. '));
    } catch (error) {
      setBackupStatus(
        api.isStorageFull(error)
          ? '저장 공간이 모자라 하나도 가져오지 못했습니다. 쓰지 않는 차단이나 메모를 지우고 다시 해 보세요'
          : `가져오지 못했습니다. ${error?.message ?? error}`,
      );
    }
  }

  /**
   * 백업. 파일을 고르는 창이 뜨면 팝업이 닫히는 브라우저가 있어서, 가져오기는 같은 화면을 탭으로 열어(?page) 거기서 한다.
   */
  function installBackup() {
    const isPage = new URLSearchParams(root.location.search).has('page');
    const file = document.getElementById('import-file');
    const button = document.getElementById('import');
    document.getElementById('export').addEventListener('click', () => {
      exportBackup().catch((error) => setBackupStatus(`내보내지 못했습니다. ${error?.message ?? error}`));
    });
    button.addEventListener('click', () => {
      if (isPage) file.click();
      else api.openPage('src/popup/popup.html?page#users');
    });
    file.addEventListener('change', async () => {
      button.disabled = true;
      if (file.files.length > 0) await importBackup(file.files[0]);
      button.disabled = false;
      file.value = ''; // 같은 파일을 다시 골라도 change가 오게 한다
    });
    if (!isPage) return;
    document.documentElement.classList.add('is-page');
    button.textContent = '파일 고르기';
    setBackupStatus('내보낸 파일을 고르세요. 지금 있는 메모와 차단은 지워지지 않습니다');
    button.focus();
  }

  /** 저장하고 있는 설정의 수. 그동안 읽은 값에는 방금 누른 것이 빠져 있을 수 있어 그리지 않는다. */
  let saving = 0;

  function renderSaved(s) {
    if (saving === 0) render(s);
  }

  async function saveSettings(patch) {
    saving++;
    await trySave(() => settings.save(patch));
    saving--;
    renderSaved(await settings.load()); // 저장하지 못했으면 화면이 원래대로 돌아간다
  }

  function installSettings() {
    enabled.addEventListener('change', () => saveSettings({ enabled: enabled.checked }));
    for (const input of switches) {
      input.addEventListener('change', () => saveSettings({ [input.dataset.key]: input.checked }));
    }
    blurLevel.addEventListener('input', renderBlurLevel);
    // 저장은 막대를 놓을 때 한 번만 한다(동기화 저장소는 쓰는 횟수에 제한이 있다)
    blurLevel.addEventListener('change', () => {
      const level = Number(blurLevel.value);
      saveSettings(level === 0 ? { productBlur: false } : { productBlur: true, productBlurLevel: level });
    });
    /** 고른 값을 설정으로 바꿔 저장한다. */
    const onPick = (inputs, toPatch) => {
      for (const input of inputs) {
        input.addEventListener('change', () => {
          if (input.checked) saveSettings(toPatch(input.value));
        });
      }
    };
    onPick(colors, (color) => ({ color }));
    onPick(previews, (size) => (size === 'off' ? { productPreview: false } : { productPreview: true, productFullSize: size === 'full' }));
    onPick(refreshes, (value) => (value === '0' ? { autoRefresh: false } : { autoRefresh: true, refreshSeconds: value === 'auto' ? value : Number(value) }));
    onPick(maxSkips, (seconds) => ({ refreshMaxSkip: Number(seconds) }));
    settings.onChange(renderSaved); // 다른 창이나 다른 기기에서 바꿨을 때
  }

  async function init() {
    installTabs();
    installBackup();
    search.addEventListener('input', renderLists);
    try {
      document.getElementById('version').textContent = `v${api.version()}`;
    } catch {
      // 버전을 못 읽어도 팝업은 동작해야 한다
    }
    // 읽는 동안 누르거나 바뀐 것을 놓치지 않게 먼저 듣기 시작한다
    installSettings();
    blocklist.onChange(setList('blocked'));
    memos.onChange(setList('memos'));
    renderSaved(await settings.load());
    setList('blocked')(await blocklist.load());
    setList('memos')(await memos.load());
  }

  init();
})(globalThis);
