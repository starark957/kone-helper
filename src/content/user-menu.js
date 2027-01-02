// 닉네임(게시물 작성자, 댓글, 글 목록)을 우클릭하면 나오는 메뉴: 메모, 차단
(function (root) {
  'use strict';

  const { api, users, blocklist, memos, memoView, contextMenu } = root.B64D;
  const { CLASS, el, button, item, place, close } = contextMenu;

  /**
   * 메모 색 견본. 첫 칸은 기본 색(null, 색은 content.css)이고, 이 밖의 색은 색상 코드로 적는다.
   * 닉네임 옆의 작은 글자라 밝은 화면과 어두운 화면 모두에서 읽히도록 밝기를 비슷하게 맞췄다. 빨강만 눈에 띄게 짙다.
   */
  const MEMO_COLORS = Object.freeze([
    ['기본 색', null],
    ['빨강', '#cc272e'],
    ['살구', '#f6a47f'],
    ['연두', '#a8d578'],
    ['초록', '#60bb83'],
    ['청록', '#6bcac9'],
    ['하늘', '#79c0f1'],
    ['보라', '#aa95e8'],
    ['분홍', '#ee94bf'],
    ['회색', '#acb2b9'],
  ]);

  /** 지금 메모 목록. 아직 읽지 못했으면(null) 우클릭을 가로채지 않는다. */
  let memoList = null;

  /** 저장하지 못한 까닭과 사용자가 할 일 */
  function saveErrorText(error) {
    if (!api.isConnected()) return '확장 프로그램이 업데이트되어 저장하지 못했습니다. 페이지를 새로고침하고 다시 해 보세요.';
    if (api.isStorageFull(error)) {
      return '저장 공간이 가득 차서 저장하지 못했습니다. 확장 설정에서 쓰지 않는 차단이나 메모를 지우고 다시 해 보세요.';
    }
    return `저장하지 못했습니다. 잠시 뒤에 다시 해 보세요.\n(${error?.message ?? error})`;
  }

  /** 저장하고 성공했는지 돌려준다. 실패하면 까닭을 알린다. */
  async function trySave(save) {
    try {
      await save();
      return true;
    } catch (error) {
      root.alert(saveErrorText(error));
      return false;
    }
  }

  /**
   * 메모 색을 고르는 칸: 견본, 색상 코드.
   * onChange는 색이 바뀔 때마다 '#rrggbb'나 null(기본 색)을 받는다.
   */
  function colorPicker(initial, onChange) {
    let color = initial;
    const palette = el('div', 'palette');
    palette.setAttribute('role', 'group');
    palette.setAttribute('aria-label', '메모 색');
    const swatches = MEMO_COLORS.map(([name, value]) => {
      const btn = button('swatch');
      if (value) btn.style.setProperty('--c', value);
      btn.dataset.color = value ?? '';
      btn.title = name;
      btn.setAttribute('aria-label', name);
      btn.addEventListener('click', () => pick(value));
      return btn;
    });
    const code = el('label', 'code', '#');
    const hex = el('input', 'hex');
    hex.type = 'text';
    hex.maxLength = 7;
    hex.spellcheck = false;
    hex.autocomplete = 'off';
    hex.setAttribute('aria-label', '색상 코드');
    code.append(hex);
    palette.append(...swatches, code);

    function update(next) {
      color = next;
      for (const btn of swatches) btn.setAttribute('aria-pressed', String(btn.dataset.color === (color ?? '')));
      onChange(color);
    }
    function pick(next) {
      hex.value = next ? next.slice(1) : '';
      hex.setCustomValidity('');
      update(next);
    }
    hex.addEventListener('input', () => {
      const next = memos.normalizeColor(hex.value);
      // 잘못 적은 코드는 저장할 때 브라우저가 이 문구로 알리고 저장을 막는다
      hex.setCustomValidity(next || !hex.value.trim() ? '' : 'ff6900처럼 0~9, a~f로 된 여섯 자리나 세 자리 코드를 적어 주세요.');
      update(next);
    });
    pick(initial);
    return { palette, value: () => color };
  }

  /** 메뉴 자리에 메모 입력 칸을 연다. */
  function openEditor(menu, x, y) {
    const { box, subject: user } = menu;
    const current = memos.find(memoList, user);
    const form = el('form', 'form');
    const input = el('input', 'input');
    input.type = 'text';
    input.maxLength = memos.MAX_LENGTH;
    input.value = current?.text ?? '';
    input.setAttribute('aria-label', '메모');
    // 고른 색으로 보일 모습을 닉네임 옆에 미리 보여 준다
    const preview = el('span', 'preview');
    const showText = () => {
      preview.textContent = input.value.trim();
      preview.hidden = !preview.textContent;
    };
    input.addEventListener('input', showText);
    showText();
    const picker = colorPicker(current?.color ?? null, (color) => memoView.setColor(preview, color));
    const cancel = button('btn', '취소');
    cancel.addEventListener('click', close);
    const submit = button('btn', '저장');
    submit.type = 'submit';
    const buttons = el('div', 'buttons');
    buttons.append(cancel, submit);
    // ID 없이 새로 적거나 닉네임으로 저장된 메모를 고칠 때
    const byNick = current ? current.id === null : user.id === null;
    const note = byNick ? '닉네임이 같은 사람에게도 보입니다. ' : '';
    form.append(input, picker.palette, el('div', 'note', `${note}비우고 저장하면 지워집니다.`), buttons);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = input.value;
      // 적는 동안 다른 탭에서 이 사람의 메모가 생겼으면 새로 만들지 않고 그 메모를 고친다
      const target = current ?? (text.trim() ? memos.find(memoList, user) : null);
      submit.disabled = true; // 저장하는 동안 다시 누르지 못하게 한다(Enter로도 제출되지 않는다)
      const saved = await trySave(() => memos.save(target, user, text, picker.value()));
      submit.disabled = false;
      // 저장하지 못하면 적은 글을 복사하거나 다시 저장할 수 있게 열어 둔다
      if (saved && contextMenu.isOpen(menu)) close();
    });
    menu.editing = true;
    box.querySelectorAll(`.${CLASS}-item`).forEach((node) => node.remove());
    box.querySelector(`.${CLASS}-name`).append(preview);
    box.append(form);
    place(box, x, y);
    input.focus({ preventScroll: true });
    input.select();
  }

  function fill(menu, x, y) {
    const { box, subject: user } = menu;
    box.append(el('div', 'name', user.nick));
    box.append(item('memo', 'memo', '메모', memos.find(memoList, user)?.text, () => openEditor(menu, x, y)));
    // 목록에서 차단하면 닉네임이 같은 다른 사람도 숨겨지므로 이름과 설명으로 구별한다
    const [text, note] = user.id === null ? ['닉네임 차단', '닉네임이 같은 사람도 함께 가립니다'] : ['사용자 차단', ''];
    const btn = item('block', 'ban', text, note, () => {
      close();
      trySave(() => blocklist.add(user.id, user.nick));
    });
    btn.title = '해제는 확장 설정에서 합니다';
    box.append(btn);
  }

  /** 메모 목록을 넘겨받는다. */
  function update(next) {
    memoList = next;
  }

  contextMenu.add({
    label: '사용자 메뉴',
    at: (target) => (memoList ? users.at(target) : null),
    // 메뉴가 열린 동안 페이지가 요소를 새로 만들거나 다른 사람에게 다시 쓸 수 있어 사용자도 비교한다
    isSame: (a, b) => a.id === b.id && a.nick === b.nick && (a.el === b.el || !a.el.isConnected),
    fill,
  });

  root.B64D = Object.assign(root.B64D || {}, { userMenu: { update } });
})(globalThis);
