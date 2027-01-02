// 코네 페이지에 주입되는 콘텐츠 스크립트.
// 설정을 읽어 게시물 본문·제목, 글 목록 제목과 댓글을 디코딩하고, 차단한 사용자를 숨기고, 메모를 보여 주고, 새 글을 자동으로 보여 준다. 화면이 다시 그려지면 재처리한다.
(function (root) {
  'use strict';

  const { settings, selectors, base64, replacer, blocklist, memos, listAuthors, users, blocker, memoView, contextMenu, userMenu, imageMenu, linkStatus, productPreview, autoRefresh, updateNotes } = root.B64D;

  /** 처리가 무거울 때(긴 글 등) 다음 처리까지 기다리는 시간 */
  const THROTTLE_MS = 200;
  /** 마지막 처리가 이보다 빨랐으면 기다리지 않고 바로 처리한다(화면에 원문이 한 번도 안 보이게) */
  const CHEAP_SCAN_MS = 8;
  /** 페이지를 다 받은 뒤에도 준비 신호(selectors.hydrated)가 없으면 이만큼 더 기다렸다가 시작한다 */
  const HYDRATION_GRACE_MS = 2000;

  let current = settings.normalize(undefined);
  /** 차단한 사용자 색인 */
  let blocked = blocklist.toIndex([]);
  /** 사용자 메모 목록 */
  let memoList = [];
  let observer = null;
  let timer = 0;
  /** 마지막 처리에 걸린 시간 */
  let lastScanMs = 0;

  /**
   * 처리할 수 있는 영역 목록. 본문·댓글은 풀린 주소를 링크로 만들고,
   * 제목은 텍스트로만 바꾼다(목록 제목은 링크 안이라 클릭 전환 없이 원문 툴팁만 붙는다).
   * key는 영역별 디코딩 켜기·끄기 설정 이름이다.
   * products: 품번(RJ·VJ·BJ)을 DLsite 링크로 만들지. 목록 제목은 행 전체가 링크(<a>)라 만들지 않는다.
   * isolateClicks: 치환한 요소를 누른 클릭이 바깥(댓글 행의 클릭 처리)으로 퍼지지 않게 한다.
   * 목록 제목은 <a> 안이라 막으면 페이지 라우터가 클릭을 못 받으므로 댓글에만 쓴다.
   * join: 여러 노드에 나뉜 Base64를 이어 붙여 푸는 방식(이슈 #26). 본문은 줄마다 <p>('paragraph'),
   * 댓글은 줄마다 텍스트 노드('line')로 그려진다. 제목·목록 제목은 한 줄 영역이라 잇지 않는다.
   */
  const ALL_AREAS = Object.freeze([
    { key: 'areaBody', selector: selectors.postBody, opts: base64.AREA.body, linkify: true, products: true, join: 'paragraph' },
    { key: 'areaTitle', selector: selectors.postTitle, opts: base64.AREA.title, linkify: false, products: true },
    { key: 'areaList', selector: selectors.listTitle, opts: base64.AREA.title, linkify: false, products: false },
    {
      key: 'areaComment',
      selector: selectors.comment,
      opts: base64.AREA.body,
      linkify: true,
      products: true,
      isolateClicks: true,
      join: 'line',
    },
  ]);

  /** 사용자 차단과 메모 때문에 바뀌는지 볼 곳 */
  const USER_WATCH = [
    `${selectors.user.comment} ${selectors.user.userLink}`,
    selectors.user.postAuthor,
    selectors.user.listAuthor,
    // 가린 곳 안에서 닉네임이나 제목이 없어지거나 새로 그려지면 다시 가리거나 풀어야 한다
    '[data-b64d-blocked]',
  ];

  /** 지금 설정으로 처리할 영역들(꺼져 있으면 빈 배열)과, 바뀌면 다시 처리할 곳의 선택자 합집합 */
  let areas = [];
  let watchUnion = '';

  /** 설정에 맞춰 영역별 기준·표시 방식을 만든다. 디코딩이 꺼진 영역은 opts를 null로 넘겨 품번 링크만 처리한다. */
  function buildAreas(s) {
    areas = [];
    for (const a of ALL_AREAS) {
      const decode = s.enabled && s[a.key];
      const products = s.productLinks && a.products;
      if (!decode && !products) continue;
      areas.push({
        selector: a.selector,
        opts: decode ? (s.shortTokens ? a.opts : { ...a.opts, allowShort: false }) : null,
        display: {
          linkify: a.linkify,
          koneSameTab: s.koneSameTab,
          isolateClicks: !!a.isolateClicks,
          join: a.join || null,
          products,
          previews: products && s.productPreview,
        },
      });
    }
    watchUnion = [...areas.map((a) => a.selector), ...USER_WATCH].join(', ');
  }

  /** 확장이 DOM을 바꾸는 동안에는 감시를 멈춰 자기 변경에 다시 반응하지 않게 한다. */
  function withoutObserver(fn) {
    if (observer) observer.disconnect();
    try {
      fn();
    } finally {
      // href: 프레임워크가 댓글을 재사용하면서 닉네임 글자는 그대로 두고 프로필 주소의 ID만 바꿀 수 있다
      if (observer) observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributeFilter: ['href'] });
    }
  }

  function scan() {
    if (timer) clearTimeout(timer);
    timer = 0;
    if (!watchUnion) return;
    const t0 = performance.now();
    withoutObserver(() => {
      const found = users.findAll();
      blocker.apply(found, blocked, current.blockNoTrace);
      memoView.apply(found, memoList);
      if (areas.length === 0) return;
      replacer.reconcile();
      for (const area of areas) {
        for (const el of document.querySelectorAll(area.selector)) {
          replacer.decorateArea(el, area.opts, area.display, selectors.skip);
        }
      }
    });
    productPreview.closeStale();
    if (current.linkStatus) linkStatus.watch();
    lastScanMs = performance.now() - t0;
  }

  /** 바뀐 곳이 처리 대상 영역과 관련 있는지. 시계·조회수 같은 다른 곳의 변경은 무시한다. */
  function isRelevant(records) {
    const union = watchUnion;
    if (!union) return false;
    for (const r of records) {
      const el = r.target.nodeType === Node.ELEMENT_NODE ? r.target : r.target.parentElement;
      if (!el) continue;
      if (el.closest(union)) return true;
      if (r.type === 'childList') {
        for (const n of r.addedNodes) {
          if (n.nodeType === Node.ELEMENT_NODE && (n.matches(union) || n.querySelector(union))) return true;
        }
      }
    }
    return false;
  }

  /**
   * 관련 변경이 생기면 처리한다.
   * - 처리가 가벼우면(지난번 CHEAP_SCAN_MS 미만) 바로 처리한다. 화면 감시 콜백은 브라우저가
   *   화면을 그리기 전에 실행되므로, 글 이동·뒤로·앞으로 가기에서 원문이 깜빡 보이지 않는다.
   * - 무거우면 THROTTLE_MS 뒤에 한 번 처리한다. 이미 예약돼 있으면 미루지 않는다
   *   (변경이 계속 이어져도 처리가 무한히 밀리지 않게).
   */
  function onMutations(records) {
    replacer.closeStalePopover(); // 글이나 댓글이 사라지기만 한 변경은 아래에서 처리하지 않는다
    productPreview.closeStale();
    if (timer || !isRelevant(records)) return;
    if (lastScanMs < CHEAP_SCAN_MS) scan();
    else timer = setTimeout(scan, THROTTLE_MS);
  }

  function updateMenu() {
    userMenu.update(memoList);
  }

  function applySettings(next) {
    current = next;
    buildAreas(next);
    document.documentElement.dataset.b64d = next.enabled ? 'on' : 'off';
    document.documentElement.dataset.b64dColor = next.color;
    linkStatus.clear();
    // 설정이 바뀌면 모두 원문으로 되돌리고 새 설정으로 처음부터 다시 처리한다.
    withoutObserver(() => {
      replacer.restoreAll();
      blocker.clear();
      memoView.clear();
    });
    contextMenu.close();
    imageMenu.setOptions(next);
    productPreview.setOptions(next);
    updateMenu();
    scan();
    autoRefresh.setOptions(next);
  }

  replacer.installClickHandler();
  contextMenu.install();
  productPreview.install();
  observer = new MutationObserver(onMutations);

  function start() {
    updateNotes.start();
    Promise.all([settings.load(), blocklist.load(), memos.load()]).then(([s, list, memoEntries]) => {
      blocked = blocklist.toIndex(list);
      memoList = memoEntries;
      applySettings(s);
      autoRefresh.start(scan);
      listAuthors.start(scan); // 작성자 ID를 알게 되면 차단과 메모를 다시 맞춘다
      settings.onChange(applySettings);
      blocklist.onChange((next) => {
        blocked = blocklist.toIndex(next);
        scan();
      });
      memos.onChange((next) => {
        memoList = next;
        updateMenu();
        scan();
      });
    });
  }

  /**
   * 페이지 프레임워크(SvelteKit)의 하이드레이션이 끝나면 cb를 한 번 부른다. 그 전에 글자를 바꾸면 페이지가 그린 것과 어긋난다.
   * load는 기준이 못 된다: 느린 이미지 하나에도 늦어지고, 빠를 때는 하이드레이션보다 먼저 온다.
   * 코네가 바뀌어 준비 신호가 없어지면 load를 기준으로 시작한다.
   */
  function whenHydrated(cb) {
    const ready = () => document.querySelector(selectors.hydrated) !== null;
    if (ready()) {
      cb();
      return;
    }
    let grace = 0;
    const waitGrace = () => {
      grace = setTimeout(finish, HYDRATION_GRACE_MS);
    };
    const waiter = new MutationObserver(() => {
      if (ready()) finish();
    });
    function finish() {
      waiter.disconnect();
      root.removeEventListener('load', waitGrace);
      clearTimeout(grace);
      cb();
    }
    waiter.observe(document.documentElement, { childList: true, subtree: true });
    if (document.readyState === 'complete') waitGrace();
    else root.addEventListener('load', waitGrace, { once: true });
  }

  whenHydrated(start);
})(globalThis);
