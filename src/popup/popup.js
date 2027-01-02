// 팝업: 기능을 켜고 끄고, 설정 페이지를 연다.
(function (root) {
  'use strict';

  const { api, ui } = root.B64D;
  const previewDesc = document.getElementById('preview-desc');

  for (const id of ['open-settings', 'open-all']) {
    document.getElementById(id).addEventListener('click', () => api.openOptions());
  }
  ui.showVersion();
  ui.installSettings((s) => {
    previewDesc.hidden = !s.productPreview; // 작품 링크를 켜면 외부 사이트에 접속하게 되는 때에만 알린다
  });
})(globalThis);
