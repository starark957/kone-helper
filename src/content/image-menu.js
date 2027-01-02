// 이미지를 우클릭하면 나오는 메뉴: 이미지 검색. 고른 사이트의 검색 페이지를 새 탭에서 연다.
(function (root) {
  'use strict';

  const { contextMenu, imageSearch } = root.B64D;
  const { el, item } = contextMenu;

  /** 이보다 작게 보이는 이미지(px)는 아이콘으로 본다 */
  const MIN_SIZE = 48;
  /** 새 주소를 기다리는 시간. 브라우저는 누른 지 5초가 지나면 새 탭을 열지 못하게 한다. */
  const TIMEOUT_MS = 3000;

  let active = false;

  /** target이 검색할 이미지 위이면 { img, src }, 아니면 null */
  function at(target) {
    if (!active || !(target instanceof HTMLImageElement)) return null;
    // 코네의 다른 화면으로 가는 링크(프로필 사진, 갤러리 보기의 글)에서는 브라우저의 링크 메뉴를 바로 쓰게 둔다
    if (target.closest('a[href]')?.origin === root.location.origin) return null;
    if (target.offsetWidth < MIN_SIZE || target.offsetHeight < MIN_SIZE) return null;
    if (!target.naturalWidth) return null; // 불러오지 못한 이미지는 주소가 이미지의 것이 아닐 수 있다
    const src = target.currentSrc || target.src;
    return imageSearch.canSearch(src) ? { img: target, src } : null;
  }

  /** 보고 있는 페이지를 코네에서 다시 받아 같은 이미지의 새 주소를 찾는다. 찾지 못하면 null이다. */
  async function refresh(src) {
    try {
      // 코네가 다른 곳으로 넘기면 따라가지 않는다
      const res = await fetch(root.location.href, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
      return res.ok ? imageSearch.findFresh(await res.text(), src) : null;
    } catch {
      return null;
    }
  }

  async function search(site, src) {
    contextMenu.close();
    // 새 주소를 받지 못하면 원래 주소로라도 연다
    const fresh = imageSearch.isExpired(src) ? await refresh(src) : null;
    root.open(imageSearch.searchUrl(site, fresh ?? src), '_blank', 'noopener,noreferrer'); // 보고 있던 글의 주소는 보내지 않는다
  }

  function fill({ box, subject }) {
    box.append(el('div', 'name', '이미지 검색'));
    for (const site of imageSearch.SITES) {
      box.append(item(site.id, null, site.name, '', (e) => {
        if (e.isTrusted) search(site, subject.src); // 페이지의 스크립트가 대신 누른 것은 사용자가 고른 것이 아니다
      }));
    }
  }

  function setOptions(s) {
    active = s.imageSearch;
  }

  contextMenu.add({
    label: '이미지 메뉴',
    at,
    // 메뉴가 열린 동안 페이지가 요소를 새로 만들거나 다른 이미지로 다시 쓸 수 있어 주소도 비교한다
    isSame: (a, b) => a.src === b.src && (a.img === b.img || !a.img.isConnected),
    fill,
  });

  root.B64D = Object.assign(root.B64D || {}, { imageMenu: { setOptions } });
})(globalThis);
