// 설정 기본값과 읽기·쓰기. 저장소는 chrome.storage.sync.
// 사용자가 팝업이나 설정 페이지에서 바꾸는 값만 여기에 둔다. 디코딩 기준(최소 길이, 오탐 규칙 등)은 코드(base64.js)에 둔다.
(function (root) {
  'use strict';

  /** 강조 색상 이름. 실제 색은 content.css의 [data-b64d-color]에 있다. */
  const COLORS = Object.freeze(['blue', 'green', 'purple', 'orange', 'pink', 'gray']);

  /** 새 글을 확인하는 주기로 고를 수 있는 값(초). 설정 페이지의 목록(options.html)과 같다. */
  const REFRESH_SECONDS = Object.freeze([5, 10, 30, 60, 180, 300]);
  /** 주기를 글이 올라오는 속도에 맞춘다(article-list.js의 checkSeconds). */
  const REFRESH_AUTO = 'auto';

  /** 새 글이 없어도 목록을 다시 받을 때까지의 시간으로 고를 수 있는 값(초). 0은 끔이다. 설정 페이지의 목록(options.html)과 같다. */
  const REFRESH_MAX_SKIPS = Object.freeze([0, 60, 120, 300, 600]);

  /** 미리보기 흐림 정도의 범위. 설정 페이지의 막대(options.html)는 여기에 끔(0)을 더한 것이다. */
  const BLUR_LEVELS = Object.freeze({ min: 1, max: 10 });

  /** 갱신한 뒤 바뀐 점을 알리는 정도: 모든 업데이트, 기능이 늘어난 것만, 끔. 설정 페이지의 목록(options.html)과 같다. */
  const UPDATE_NOTES = Object.freeze(['all', 'big', 'off']);

  const DEFAULTS = Object.freeze({
    /** 자동 디코딩 전체 켜기·끄기 */
    enabled: true,
    /** 게시물 제목 */
    areaTitle: true,
    /** 게시물 본문 */
    areaBody: true,
    /** 글 목록 제목 (게시판·검색·홈·프로필) */
    areaList: true,
    /** 게시물 아래 댓글 내용 */
    areaComment: true,
    /** 16자 미만의 짧은 Base64 (Qw==, 7ZWc6riA 등) */
    shortTokens: true,
    /** 칩·카드의 강조 색상 */
    color: 'blue',
    /** 풀린 주소가 kone.gg면 새 탭 대신 지금 탭에서 열기 */
    koneSameTab: false,
    /** 풀린 다운로드 링크의 만료 여부 표시. 끄면 링크의 사이트에 접속하지 않는다. (1.4.0 전 개발판의 linkCheck는 이어받지 않는다) */
    linkStatus: true,
    /** 차단한 사용자의 글·댓글 자리에 안내 문구도 남기지 않고 없애기 (꺼져 있으면 문구로 가린다) */
    blockNoTrace: false,
    /** 본문·제목·댓글의 DLsite 품번(RJ·VJ·BJ)을 작품 페이지 링크로 바꾸기 */
    productLinks: true,
    /** 품번 링크에 커서를 올리면 DLsite 이미지 서버에서 대표 이미지를 받아 미리 보이기. 성인 작품의 이미지도 나온다 */
    productPreview: true,
    /** 미리보기 이미지를 줄이지 않고 원본 크기로 보이기 */
    productFullSize: false,
    /** 미리보기 이미지를 흐리게 보이기 */
    productBlur: false,
    /** 흐림 정도(BLUR_LEVELS) */
    productBlurLevel: 5,
    /** 코네의 이미지를 우클릭하면 이미지 검색 메뉴를 보이기. 사이트를 골라야 이미지 주소가 나간다 */
    imageSearch: true,
    /** 글 목록을 주기마다 확인해 새 글을 자동으로 보여 주기 */
    autoRefresh: true,
    /** 새 글을 확인하는 주기(초) 또는 REFRESH_AUTO */
    refreshSeconds: REFRESH_AUTO,
    /** 새 글이 없어도 이 시간(초)이 지나면 목록을 다시 받아 댓글 수와 지워진 글을 반영하기. 0이면 하지 않는다 */
    refreshMaxSkip: 60,
    /** 자동 새로고침이 도는 동안 화면 왼쪽 아래에 도는 아이콘 보이기 */
    refreshIndicator: true,
    /** 코네의 너비 제한을 풀어 창에 꽉 채우기 */
    wideLayout: false,
    /** 오른쪽의 서브 소개와 규칙 숨기기 */
    hideSubInfo: false,
    /** 갱신한 뒤 바뀐 점을 코네에 한 번 띄우기(UPDATE_NOTES) */
    updateNotes: 'all',
  });

  const BOOLEAN_KEYS = Object.keys(DEFAULTS).filter((k) => typeof DEFAULTS[k] === 'boolean');

  /** 저장된 값(일부만 있을 수 있음)을 기본값과 합쳐 완전한 설정으로 만든다. 모르는 키와 잘못된 값은 버린다. */
  function normalize(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = {};
    for (const k of BOOLEAN_KEYS) out[k] = typeof src[k] === 'boolean' ? src[k] : DEFAULTS[k];
    out.color = COLORS.includes(src.color) ? src.color : DEFAULTS.color;
    out.refreshSeconds = src.refreshSeconds === REFRESH_AUTO || REFRESH_SECONDS.includes(src.refreshSeconds) ? src.refreshSeconds : DEFAULTS.refreshSeconds;
    out.refreshMaxSkip = REFRESH_MAX_SKIPS.includes(src.refreshMaxSkip) ? src.refreshMaxSkip : DEFAULTS.refreshMaxSkip;
    out.updateNotes = UPDATE_NOTES.includes(src.updateNotes) ? src.updateNotes : DEFAULTS.updateNotes;
    const level = src.productBlurLevel;
    const validLevel = Number.isInteger(level) && level >= BLUR_LEVELS.min && level <= BLUR_LEVELS.max;
    out.productBlurLevel = validLevel ? level : DEFAULTS.productBlurLevel;
    return out;
  }

  async function load() {
    const raw = await root.B64D.api.storageGet(null);
    return normalize(raw);
  }

  /**
   * patch에 든 설정만 저장하고, 저장한 뒤의 설정 전체를 돌려준다.
   * 전체를 다시 쓰면 저장 두 번이 겹칠 때(스위치를 빠르게 연달아 누를 때)
   * 먼저 바꾼 값이 예전 값으로 덮이므로, 바뀐 키만 쓴다.
   */
  async function save(patch) {
    const src = patch && typeof patch === 'object' ? patch : {};
    const valid = normalize(src);
    const changed = {};
    for (const k of Object.keys(DEFAULTS)) if (Object.hasOwn(src, k)) changed[k] = valid[k];
    if (Object.keys(changed).length > 0) await root.B64D.api.storageSet(changed);
    return load();
  }

  /** 설정이 바뀔 때마다 새 설정 전체로 cb를 부른다. */
  function onChange(cb) {
    return root.B64D.api.onStorageChanged((changes) => {
      // 차단 목록과 메모도 같은 저장소에 있다. 그것만 바뀌었을 때 디코딩을 처음부터 다시 하지 않게 한다.
      if (Object.keys(changes).some((k) => Object.hasOwn(DEFAULTS, k))) load().then(cb);
    });
  }

  const settings = { COLORS, REFRESH_SECONDS, REFRESH_AUTO, REFRESH_MAX_SKIPS, BLUR_LEVELS, UPDATE_NOTES, DEFAULTS, normalize, load, save, onChange };

  if (typeof module === 'object' && module.exports) module.exports = settings;
  else root.B64D = Object.assign(root.B64D || {}, { settings });
})(globalThis);
