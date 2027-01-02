// 팝업: 기능을 켜고 끄고, 설정 페이지를 연다.
(function (root) {
  'use strict';

  const { api, ui } = root.B64D;

  for (const id of ['open-settings', 'open-all']) {
    document.getElementById(id).addEventListener('click', () => api.openOptions());
  }
  ui.showVersion();
  ui.installSettings();
})(globalThis);
