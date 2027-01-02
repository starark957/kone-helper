// 설정 페이지: 모든 설정과 그 검색, 차단·메모 목록, 백업, 바뀐 점.
(function (root) {
  'use strict';

  const { api, blocklist, memos, backup, releaseNotes, ui } = root.B64D;

  /** 대소문자와 한글의 저장 방식(자모 분리)이 달라도 찾게 한다. */
  const fold = (text) => text.normalize('NFC').toLowerCase();

  const NO_RESULT = '검색 결과가 없습니다';

  // 메뉴

  const links = [...document.querySelectorAll('nav a')];
  const panelOf = (link) => document.getElementById(link.hash.slice(1));

  /** 주소의 #이름에 맞는 화면을 보인다. 모르는 이름이면 첫 화면이다. */
  function showPanel() {
    const current = links.find((link) => link.hash === root.location.hash) ?? links[0];
    for (const link of links) {
      if (link === current) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
      panelOf(link).hidden = link !== current;
    }
    root.scrollTo(0, 0);
  }

  // 설정

  const preview = document.getElementById('preview');
  const blurLevel = document.getElementById('blur-level');
  const blurLevelValue = document.getElementById('blur-level-value');
  const refreshSeconds = document.getElementById('refresh-seconds');
  const refreshDesc = document.getElementById('refresh-desc');
  const maxSkip = document.getElementById('refresh-max-skip');
  const updateNotes = document.getElementById('update-notes');
  const colors = [...document.querySelectorAll('input[name="color"]')];

  /** 흐림 막대의 맨 왼쪽(0)은 끔이다. 화면 낭독기도 숫자 대신 그렇게 읽게 한다. */
  function renderBlurLevel() {
    const text = blurLevel.value === '0' ? '끔' : blurLevel.value;
    blurLevelValue.textContent = text;
    blurLevel.setAttribute('aria-valuetext', text);
  }

  function renderSettings(s) {
    blurLevel.value = String(s.productBlur ? s.productBlurLevel : 0);
    renderBlurLevel();
    for (const input of colors) input.checked = input.value === s.color;
    preview.value = !s.productPreview ? 'off' : s.productFullSize ? 'full' : 'small';
    refreshSeconds.value = String(s.autoRefresh ? s.refreshSeconds : 0);
    refreshDesc.hidden = refreshSeconds.value !== 'auto';
    if (refreshDesc.hidden) refreshSeconds.removeAttribute('aria-describedby'); // 숨긴 설명도 화면 낭독기는 읽는다
    else refreshSeconds.setAttribute('aria-describedby', refreshDesc.id);
    maxSkip.value = String(s.refreshMaxSkip);
    updateNotes.value = s.updateNotes;
  }

  function installSettings() {
    const save = ui.installSettings(renderSettings);
    blurLevel.addEventListener('input', renderBlurLevel);
    // 저장은 막대를 놓을 때 한 번만 한다(동기화 저장소는 쓰는 횟수에 제한이 있다)
    blurLevel.addEventListener('change', () => {
      const level = Number(blurLevel.value);
      save(level === 0 ? { productBlur: false } : { productBlur: true, productBlurLevel: level });
    });
    /** 고른 값을 설정으로 바꿔 저장한다. */
    const onPick = (control, toPatch) => control.addEventListener('change', () => save(toPatch(control.value)));
    for (const input of colors) onPick(input, (color) => ({ color })); // 라디오의 change는 고른 것에만 온다
    onPick(preview, (size) => (size === 'off' ? { productPreview: false } : { productPreview: true, productFullSize: size === 'full' }));
    onPick(refreshSeconds, (value) => (value === '0' ? { autoRefresh: false } : { autoRefresh: true, refreshSeconds: value === 'auto' ? value : Number(value) }));
    onPick(maxSkip, (seconds) => ({ refreshMaxSkip: Number(seconds) }));
    onPick(updateNotes, (level) => ({ updateNotes: level }));
  }

  // 설정 검색

  const settingsSearch = document.getElementById('settings-search');
  const settingsEmpty = document.getElementById('settings-empty');
  const groups = [...document.querySelectorAll('#settings .group')];

  /** 설정과 그 위의 기능들. 들여 쓴 묶음(.sub)과 그 안의 <fieldset>은 바로 앞의 .item에 딸린 것이다. */
  function withParents(item) {
    const box = item.closest('fieldset');
    return box?.closest('.sub') ? [item, ...withParents(box.previousElementSibling)] : [item];
  }

  /**
   * 검색어가 든 설정만 남긴다. 기능이 맞으면 딸린 설정까지, 딸린 설정이 맞으면 그 기능까지, 묶음의 제목이 맞으면 묶음을 다 보인다.
   * 숨긴 설명(지금 값에는 맞지 않는 것)에서는 찾지 않는다.
   */
  function filterSettings() {
    const query = fold(settingsSearch.value.trim());
    const has = (nodes) => [...nodes].some((node) => !node.hidden && fold(node.textContent).includes(query));
    for (const group of groups) {
      const whole = has(group.querySelectorAll('h3'));
      const items = [...group.querySelectorAll('.item')];
      const shown = new Set();
      for (const item of items) {
        const line = withParents(item);
        if (whole || line.some((node) => has(node.querySelectorAll('.title, .desc')))) for (const node of line) shown.add(node);
      }
      for (const item of items) item.hidden = !shown.has(item);
      group.hidden = shown.size === 0;
    }
    settingsEmpty.textContent = groups.every((group) => group.hidden) ? NO_RESULT : '';
  }

  // 차단과 메모

  /** 사용자 목록 한 화면. describe: 항목 → 내용 칸의 글, action: 버튼 글자, remove: 버튼을 눌렀을 때 지우는 함수 */
  const LISTS = [
    { name: 'blocked', store: blocklist, describe: (u) => u.id ?? '닉네임으로 차단', action: '해제' },
    { name: 'memos', store: memos, describe: (u) => u.text, action: '삭제' },
  ];

  /** 화면마다 저장된 사용자 수 */
  const counts = { blocked: 0, memos: 0 };

  function installList({ name, store, describe, action }) {
    const panel = document.getElementById(name);
    const search = panel.querySelector('.search');
    const ul = panel.querySelector('ul');
    const empty = panel.querySelector('.empty');
    /** 목록이 비었을 때의 안내(options.html에 적힌 글) */
    const emptyText = empty.textContent;
    /** 저장된 목록. 검색어가 바뀌면 다시 읽지 않고 이것으로 그린다. */
    let users = [];

    /** 닉네임, 사용자 ID, 메모 중 하나에 검색어가 들어 있는지 */
    function matches({ nick, id, text }) {
      const query = fold(search.value.trim());
      return [nick, id, text].some((value) => fold(value ?? '').includes(query));
    }

    /** '사용자 | 내용 | 버튼' 한 줄. 닉네임은 페이지에서 온 글자이므로 textContent로만 넣는다. */
    function rowOf(user) {
      const label = user.nick || user.id;
      const title = document.createElement('span');
      title.className = 'title';
      title.textContent = label;
      const desc = document.createElement('span');
      desc.className = 'desc';
      desc.textContent = describe(user);
      if (user.color) { // 색을 고른 메모는 글 앞에 그 색을 보인다
        const dot = document.createElement('span');
        dot.className = 'dot';
        dot.style.background = user.color;
        desc.prepend(dot);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button';
      button.textContent = action;
      button.dataset.user = user.key;
      button.setAttribute('aria-label', `${label} ${action}`);
      button.addEventListener('click', () => ui.trySave(() => store.remove(user.key)));
      const li = document.createElement('li');
      li.append(title, desc, button);
      return li;
    }

    /** 마지막 항목을 지워도 적던 검색어는 지울 수 있게 남긴다. 지우고 나서도 쓰고 있는 칸은 없애지 않는다(초점이 사라진다). */
    function showSearch() {
      search.hidden = users.length === 0 && !search.value && document.activeElement !== search;
    }

    function render() {
      const list = users.filter(matches);
      const focused = [...ul.querySelectorAll('button')].indexOf(document.activeElement);
      const focusedKey = document.activeElement?.dataset.user;
      panel.querySelector('.count').textContent = users.length || '';
      empty.hidden = list.length > 0;
      empty.textContent = users.length > 0 ? NO_RESULT : emptyText;
      ul.hidden = list.length === 0;
      ul.replaceChildren(...list.map(rowOf));
      showSearch();
      if (focused < 0) return;
      // 다시 그리면 초점이 사라지므로 돌려준다. 지운 줄이면 그 자리에 온 줄, 남은 줄이 없으면 메뉴로 옮긴다.
      const buttons = [...ul.querySelectorAll('button')];
      const next = buttons.find((b) => b.dataset.user === focusedKey) ?? buttons[Math.min(focused, buttons.length - 1)];
      (next ?? links.find((link) => link.hash === `#${name}`)).focus();
    }

    function setUsers(list) {
      users = list;
      counts[name] = list.length;
      document.getElementById('export').disabled = counts.blocked + counts.memos === 0;
      render();
    }

    search.addEventListener('input', render);
    search.addEventListener('blur', showSearch);
    store.onChange(setUsers); // 읽는 동안 바뀐 것을 놓치지 않게 먼저 듣기 시작한다
    store.load().then(setUsers);
  }

  // 백업

  function setBackupStatus(text) {
    document.getElementById('backup-status').textContent = text;
  }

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

  function installBackup() {
    const file = document.getElementById('import-file');
    const button = document.getElementById('import');
    document.getElementById('export').addEventListener('click', () => {
      exportBackup().catch((error) => setBackupStatus(`내보내지 못했습니다. ${error?.message ?? error}`));
    });
    button.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      button.disabled = true;
      if (file.files.length > 0) await importBackup(file.files[0]);
      button.disabled = false;
      file.value = ''; // 같은 파일을 다시 골라도 change가 오게 한다
    });
  }

  // 정보

  function renderNotes() {
    const box = document.getElementById('notes');
    for (const { version, items } of releaseNotes.NOTES) {
      const title = document.createElement('h4');
      title.textContent = version;
      const list = document.createElement('ul');
      for (const text of items) {
        const li = document.createElement('li');
        li.textContent = text;
        list.append(li);
      }
      box.append(title, list);
    }
  }

  root.addEventListener('hashchange', showPanel);
  showPanel();
  ui.showVersion();
  renderNotes();
  installSettings();
  settingsSearch.addEventListener('input', filterSettings);
  for (const list of LISTS) installList(list);
  installBackup();
})(globalThis);
