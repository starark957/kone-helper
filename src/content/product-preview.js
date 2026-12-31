// 품번 링크에 커서를 올리거나 키보드로 옮겨 오면 DLsite의 대표 이미지를 작은 상자로 보여 준다.
(function (root) {
  'use strict';

  const { productCode } = root.B64D;

  const LINK = 'a[data-b64d-product]'; // replacer.js가 단다
  const CLS = 'b64d-preview';
  /** 마우스가 스치기만 했을 때 이미지를 받지 않도록 기다리는 시간 */
  const DELAY_MS = 150;
  const GAP = 6;
  const MARGIN = 8;
  /** 흐림 정도 1마다, 이미지 너비에 대한 흐림의 비율. 크게 보여도 같은 정도로 흐려지게 한다. */
  const BLUR_STEP = 0.003;

  let active = false;
  /** 흐림 정도. 0이면 흐리게 하지 않는다. */
  let blurLevel = 0;
  let fullSize = false;
  /** 지금 미리보기를 띄웠거나 띄우려는 링크 */
  let current = null;
  /** current의 품번. 페이지가 링크를 다른 글로 바꿨는지 알아낸다. */
  let currentCode = '';
  let box = null;
  let timer = 0;
  /** 닫히거나 다른 링크로 옮긴 뒤에 늦게 온 이미지를 걸러 내는 번호 */
  let token = 0;

  function findLink(target) {
    return target instanceof Element ? target.closest(LINK) : null;
  }

  function close() {
    clearTimeout(timer);
    timer = 0;
    token++;
    current = null;
    box?.remove();
    box = null;
  }

  /** 링크 첫 줄의 아래에 둔다. 자리가 없으면 위, 오른쪽, 왼쪽 순서로 찾고, 화면 끝에서 여백만큼 안쪽에 맞춘다. */
  function place(el, anchor) {
    const r = anchor.getClientRects()[0] || anchor.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = root.innerHeight;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = r.left;
    let top = r.bottom + GAP;
    if (top + h > vh - MARGIN) {
      const above = r.top - GAP - h;
      const right = r.right + GAP;
      const before = r.left - GAP - w;
      if (above >= MARGIN) top = above;
      else if (right + w <= vw - MARGIN) left = right;
      else if (before >= MARGIN) left = before;
    }
    el.style.left = `${Math.max(MARGIN, Math.min(left, vw - w - MARGIN))}px`;
    el.style.top = `${Math.max(MARGIN, Math.min(top, vh - h - MARGIN))}px`;
  }

  function show(link, img) {
    const el = document.createElement('div');
    el.className = fullSize ? `${CLS} is-full` : CLS;
    el.setAttribute('aria-hidden', 'true');
    // 100vw에는 세로 스크롤바가 들어가므로, 스크롤바를 뺀 너비를 알려 준다
    el.style.setProperty('--b64d-preview-vw', `${document.documentElement.clientWidth}px`);
    el.append(img);
    document.body.append(el);
    box = el;
    if (blurLevel > 0) img.style.filter = `blur(${Math.max(1, Math.round(img.offsetWidth * BLUR_STEP * blurLevel))}px)`;
    place(el, link);
  }

  function load(link) {
    timer = 0;
    if (!active || current !== link || !link.isConnected) return;
    const code = link.dataset.b64dProduct;
    const url = productCode.imageUrl(code);
    if (!url) return;
    const id = ++token;
    const img = document.createElement('img');
    // 쿠키와 보고 있던 글의 주소를 보내지 않으려면 src보다 먼저 정해야 한다
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.alt = `${code} 대표 이미지`;
    img.addEventListener('load', () => {
      if (id !== token || current !== link || !link.isConnected || !active) return;
      if (link.closest('[data-b64d-blocked]')) {
        close();
        return;
      }
      show(link, img);
    }, { once: true });
    img.src = url;
  }

  function schedule(link, delay) {
    close();
    current = link;
    currentCode = link.dataset.b64dProduct;
    if (delay > 0) timer = setTimeout(() => load(link), delay);
    else load(link);
  }

  function onPointerOver(e) {
    if (!active || e.pointerType !== 'mouse') return;
    const link = findLink(e.target);
    if (!link || link === current) return;
    schedule(link, DELAY_MS);
  }

  function onPointerOut(e) {
    if (e.pointerType !== 'mouse') return;
    const link = findLink(e.target);
    if (!link || link !== current) return;
    if (e.relatedTarget instanceof Node && link.contains(e.relatedTarget)) return;
    close();
  }

  function onFocusIn(e) {
    if (!active) return;
    const link = findLink(e.target);
    if (!link || link === current || !link.matches(':focus-visible')) return;
    schedule(link, 0);
  }

  function onFocusOut(e) {
    const link = findLink(e.target);
    if (link && link === current) close();
  }

  function install() {
    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('pointerout', onPointerOut);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') close();
    }, true);
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('scroll', (e) => {
      if (current && e.target.contains(current)) close(); // 링크와 상관없는 곳의 스크롤은 무시한다
    }, { capture: true, passive: true });
    root.addEventListener('resize', close);
  }

  function setOptions(s) {
    active = Boolean(s.productLinks && s.productPreview);
    blurLevel = s.productBlur ? s.productBlurLevel : 0;
    fullSize = s.productFullSize;
    close();
  }

  function closeStale() {
    if (!current) return;
    if (!current.isConnected || current.dataset.b64dProduct !== currentCode || current.closest('[data-b64d-blocked]')) close();
  }

  root.B64D = Object.assign(root.B64D || {}, { productPreview: { install, setOptions, closeStale } });
})(globalThis);
