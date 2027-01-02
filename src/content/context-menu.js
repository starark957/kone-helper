// 코네 화면의 어떤 것(닉네임, 이미지)을 우클릭했을 때 나오는 확장의 메뉴. 무엇에 어떤 항목을 보일지는 add로 등록한다.
(function (root) {
  'use strict';

  const { replacer } = root.B64D;

  const CLASS = 'b64d-menu';
  /** 메뉴에서 페이지로 퍼지지 않게 하는 이벤트. 메모를 적을 때 페이지의 단축키가 눌리지 않게 한다. */
  const KEY_EVENTS = ['keydown', 'keypress', 'keyup'];
  /** 이미지를 크게 본 창 안에서는 누르는 것도 막는다. 창이 닫히거나 이미지가 넘어갈 수 있다. */
  const POINTER_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend', 'wheel'];

  /**
   * 메뉴가 나오는 것들. 앞에 등록한 것이 먼저다.
   * { label: 메뉴의 이름, at(요소): 우클릭한 대상이나 null, isSame(대상, 대상): 같은 대상인지, fill(menu, x, y): 항목 넣기 }
   */
  const sources = [];
  /** 열려 있는 메뉴 { box, source, subject(우클릭한 대상), editing(글을 적는 중인지) } */
  let menu = null;
  /** 메뉴가 열린 채 오른쪽 버튼을 눌러 닫은 메뉴 { source, subject, inside(메뉴 위에서 눌렀는지) }. 이어지는 contextmenu에서 쓴다. */
  let rightPressed = null;

  function el(tag, name, text) {
    const node = document.createElement(tag);
    node.className = `${CLASS}-${name}`;
    if (text) node.textContent = text;
    return node;
  }

  function button(name, text) {
    const btn = el('button', name, text);
    btn.type = 'button';
    return btn;
  }

  /** 메뉴 항목: 아이콘(없을 수 있음) + 이름 + 작은 설명 */
  function item(action, iconName, text, note, onClick) {
    const btn = button('item');
    btn.dataset.action = action;
    const label = el('span', 'label', text);
    if (note) label.append(el('span', 'note', note));
    if (iconName) btn.append(replacer.icon(iconName));
    btn.append(label);
    btn.addEventListener('click', onClick);
    return btn;
  }

  function close() {
    menu?.box.remove();
    menu = null;
  }

  function isOpen(target) {
    return menu === target;
  }

  /** 화면 밖으로 나가지 않게 커서 옆에 둔다. */
  function place(box, x, y) {
    box.style.left = `${Math.max(8, Math.min(x, root.innerWidth - box.offsetWidth - 8))}px`;
    box.style.top = `${Math.max(8, Math.min(y, root.innerHeight - box.offsetHeight - 8))}px`;
  }

  function open(source, subject, target, x, y) {
    close();
    const box = document.createElement('div');
    box.className = CLASS;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', source.label);
    box.append(el('div', 'head', 'Kone Helper'));
    // 이미지를 크게 본 창(모달 <dialog>)은 늘 페이지의 맨 위에 있고 바깥을 누를 수 없게 하므로, 메뉴를 그 안에 넣는다
    const dialog = target.closest('dialog');
    for (const type of dialog ? [...KEY_EVENTS, ...POINTER_EVENTS] : KEY_EVENTS) box.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    menu = { box, source, subject, editing: false };
    source.fill(menu, x, y);
    (dialog ?? document.body).append(box);
    place(box, x, y);
    box.querySelector('button').focus({ preventScroll: true });
  }

  /**
   * 메뉴 밖을 누르면 닫는다. 오른쪽 버튼은 메뉴 위에서 눌러도 닫는다. 메뉴가 커서 자리에 열려 대상을 덮으므로,
   * contextmenu 전에 치워야 브라우저 메뉴가 밑에 있는 닉네임 링크나 이미지의 것으로 나온다.
   * 메모를 적는 중에는 입력 칸의 붙여넣기 메뉴를 써야 하므로 그대로 둔다.
   */
  function onPointerDown(e) {
    rightPressed = null;
    if (!menu) return;
    const inside = menu.box.contains(e.target);
    if (e.button === 2 && !menu.editing) rightPressed = { source: menu.source, subject: menu.subject, inside };
    if (!inside || rightPressed) close();
  }

  /**
   * 등록한 대상 위의 우클릭만 가로챈다. 메뉴가 열린 채 같은 대상이나 메뉴를 한 번 더 우클릭하거나,
   * Shift를 누르고 우클릭하면 브라우저 메뉴가 그대로 나온다.
   */
  function onContextMenu(e) {
    const target = e.target instanceof Element ? e.target : null;
    if (menu?.editing && target && menu.box.contains(target)) return;
    // 키보드로 열면 pointerdown이 없어 앞의 메뉴가 아직 열려 있다
    const previous = rightPressed ?? menu;
    rightPressed = null;
    close();
    if (!target || e.shiftKey) return;
    for (const source of sources) {
      const subject = source.at(target);
      if (!subject) continue;
      if (previous && (previous.inside || (previous.source === source && source.isSame(previous.subject, subject)))) return;
      e.preventDefault();
      e.stopPropagation();
      open(source, subject, target, e.clientX, e.clientY);
      return;
    }
  }

  function onKeyDown(e) {
    rightPressed = null; // 누른 채 창 밖에서 놓아 contextmenu가 오지 않은 우클릭은 잊는다
    if (e.key !== 'Escape' || e.isComposing || !menu) return;
    if (menu.box.closest('dialog')) {
      // 메뉴만 닫고, 이미지를 크게 본 창은 남긴다
      e.preventDefault();
      e.stopPropagation();
    }
    close();
  }

  function add(source) {
    sources.push(source);
  }

  function install() {
    document.addEventListener('contextmenu', onContextMenu, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    root.addEventListener('popstate', close); // 뒤로·앞으로 가면 메뉴의 대상이 화면에서 사라진다
    // 스크롤로는 닫지 않는다. 스크롤 직후에 우클릭하면 늦게 온 scroll 이벤트가 방금 연 메뉴를 닫는다.
    root.addEventListener('blur', () => {
      if (menu && !menu.editing) close(); // 메모를 적다가 다른 창을 봐도 쓰던 글이 남게 한다
    });
  }

  root.B64D = Object.assign(root.B64D || {}, { contextMenu: { CLASS, el, button, item, place, close, isOpen, add, install } });
})(globalThis);
