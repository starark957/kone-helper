// 코네의 화면 너비 제한과 우측 칸(서브 정보와 규칙)을 설정에 맞춰 바꾼다. 모양은 content.css에 있다.
// 좁은 화면이 먼저 보였다가 넓어지지 않게, 다른 콘텐츠 스크립트보다 먼저(document_start) 실행한다.
(function (root) {
  'use strict';

  const { settings } = root.B64D;

  function apply(s) {
    const html = document.documentElement;
    html.toggleAttribute('data-b64d-wide', s.wideLayout);
    html.toggleAttribute('data-b64d-no-side', s.hideSubInfo);
  }

  settings.onChange(apply); // 읽는 동안 바뀐 것도 놓치지 않게 먼저 단다
  settings.load().then(apply);
})(globalThis);
