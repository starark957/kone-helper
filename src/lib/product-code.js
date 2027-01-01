// DLsite 품번(RJ·VJ·BJ + 숫자 6자리·8자리) 찾기와 작품 페이지·대표 이미지 주소. DOM에 의존하지 않는다.
(function (root) {
  'use strict';

  /** 영문·숫자와 이어지지 않은 RJ·VJ·BJ + 8자리 또는 6자리 숫자 */
  const CODE = /(?<![A-Za-z0-9])(?:RJ|VJ|BJ)(?:[0-9]{8}|[0-9]{6})(?![A-Za-z0-9])/gi;
  /** 작품 페이지(발매 예정은 announce) 주소의 경로. 결제 주소에도 product_id가 들어가므로 앞부분까지 본다. */
  const PAGE_PATH = /\/(?:work|announce)\/(?:=|%3D)\/product_id\/((?:RJ|VJ|BJ)(?:[0-9]{8}|[0-9]{6}))(?:\.html)?(?:\/|$)/i;
  const WS = /\s/;
  const PAGE_BASE = 'https://www.dlsite.com/home/work/=/product_id/';
  const IMAGE_BASE = 'https://img.dlsite.jp/modpub/images2/work/';
  const IMAGE_FOLDERS = { RJ: 'doujin', VJ: 'professional', BJ: 'books' };

  /**
   * 글 안에서 품번을 순서대로 찾는다.
   * 공백 없이 이어진 앞쪽 글자에 "://"가 있으면 주소의 일부로 보고 건너뛴다.
   * @returns {Array<{ start: number, end: number, text: string, code: string }>}
   */
  function find(text) {
    if (!text) return [];
    const out = [];
    const hasScheme = text.includes('://');
    let scanned = 0;
    let inUrl = false;
    CODE.lastIndex = 0;
    let m;
    while ((m = CODE.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (hasScheme) {
        let ws = -1;
        for (let i = start - 1; i >= scanned; i--) {
          if (WS.test(text[i])) {
            ws = i;
            break;
          }
        }
        if (ws >= 0) inUrl = text.slice(ws + 1, start).includes('://');
        else if (!inUrl) inUrl = text.slice(scanned, start).includes('://');
        scanned = end;
        if (inUrl) continue;
      }
      out.push({ start, end, text: m[0], code: m[0].toUpperCase() });
    }
    return out;
  }

  function pageUrl(code) {
    return `${PAGE_BASE}${code.toUpperCase()}.html`;
  }

  /** DLsite의 호스트인지 */
  function isSiteHost(host) {
    return host === 'dlsite.com' || host.endsWith('.dlsite.com');
  }

  /** 작품 페이지로 가는 주소면 그 품번(대문자), 아니면 '' */
  function fromUrl(url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return '';
    }
    if (!/^https?:$/.test(parsed.protocol) || !isSiteHost(parsed.hostname)) return '';
    const m = PAGE_PATH.exec(parsed.pathname);
    return m ? m[1].toUpperCase() : '';
  }

  /** 대표 이미지 주소. 매장별 폴더 아래에 1000 단위로 올린 번호의 폴더가 온다. */
  function imageUrl(code) {
    const upper = code.toUpperCase();
    const prefix = upper.slice(0, 2);
    const folder = IMAGE_FOLDERS[prefix];
    if (!folder) return '';
    const digits = upper.slice(2);
    const group = `${prefix}${String(Math.ceil(Number(digits) / 1000) * 1000).padStart(digits.length, '0')}`;
    return `${IMAGE_BASE}${folder}/${group}/${upper}_img_main.jpg`;
  }

  const productCode = { find, fromUrl, pageUrl, imageUrl, isSiteHost };

  if (typeof module === 'object' && module.exports) module.exports = productCode;
  else root.B64D = Object.assign(root.B64D || {}, { productCode });
})(globalThis);
