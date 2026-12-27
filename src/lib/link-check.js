// 다운로드 링크가 아직 살아 있는지 판단하는 규칙. DOM에 의존하지 않는다.
// 링크에서 사이트와 ID만 뽑아 정해진 주소로만 묻는다. 확실하지 않은 응답은 모두 'unknown'이다.
(function (root) {
  'use strict';

  const TIMEOUT_MS = 12_000;

  const stripWww = (host) => host.replace(/^www\./, '');

  function parseJson(text) {
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  }

  /** 문자열 안의 Base64를 풀어 한 글자가 1바이트인 문자열로 돌려준다. */
  function decodeBytes(text) {
    try {
      return atob(text);
    } catch {
      return '';
    }
  }

  /** kio.ac 페이지는 서버에서 부른 API의 응답을 이 태그에 담아 둔다. 본문은 CBOR을 Base64로 적은 것이다. */
  const KIO_RESPONSE = /<script\b[^>]*\bdata-url="https:\/\/api\.kio\.ac\/v0\/collection\/get"[^>]*>([\s\S]*?)<\/script>/;

  /** PikPak 페이지는 서버에서 받은 공유 정보를 이 태그에 담아 둔다. */
  const PIKPAK_DATA = /<script\b[^>]*\bid="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/;

  /**
   * 공유 상태('OK', 'EXPIRED' 등)를 꺼낸다. 태그 안은 값들의 배열이고, 객체의 속성은 값이 놓인 자리 번호다.
   * 화면 상태(pinia)의 share_status는 서버가 답을 못 받아도 NOT_FOUND로 시작하므로, 받은 응답(data)에서만 찾는다.
   */
  function pikpakStatus(text) {
    const values = parseJson(text.match(PIKPAK_DATA)?.[1]);
    if (!Array.isArray(values)) return undefined;
    let data = values[values[0]?.data];
    if (Array.isArray(data)) data = values[data[1]]; // ["ShallowReactive", 자리 번호]
    const share = Object.values(data ?? {}).map((i) => values[i]).find((v) => v?.share_status !== undefined);
    return values[share?.share_status];
  }

  /**
   * 사이트별 규칙
   * - hosts: 주소의 호스트(www. 제외)
   * - origin: 응답을 읽는 데 필요한 호스트 권한(manifest의 host_permissions). 없는 사이트는 CORS로 응답을 열어 둔다.
   * - parse(url): { kind, id } 또는 null
   * - request(target): { url, init? }
   * - judge(target, status, text): 'alive' | 'dead' | 'unknown'
   */
  const SITES = {
    kio: {
      hosts: ['kio.ac'],
      origin: 'https://kio.ac/*',
      parse(url) {
        const m = url.pathname.match(/^\/(?:c|collection)\/([A-Za-z0-9_-]{16,64})(?:\/|$)/);
        return m && { kind: 'collection', id: m[1] };
      },
      request: ({ id }) => ({ url: `https://kio.ac/c/${id}` }),
      judge(_target, status, text) {
        if (status !== 200) return 'unknown';
        const res = parseJson(text.match(KIO_RESPONSE)?.[1]);
        if (res?.status === 200) return 'alive';
        const body = decodeBytes(res?.body);
        if (/collection:(not_found|deactivated)/.test(body)) return 'dead';
        // 비밀번호를 물어보는 것은 남아 있다는 뜻이다
        if (body.includes('collection:protector_not_provided')) return 'alive';
        return 'unknown';
      },
    },

    mega: {
      hosts: ['mega.nz', 'mega.co.nz', 'mega.io'],
      // '#' 뒤에는 복호화 키가 있다. ID만 뽑고 키는 버린다.
      parse(url) {
        const now = url.pathname.match(/^\/(file|folder)\/([A-Za-z0-9_-]{8})(?:\/|$)/);
        if (now) return { kind: now[1], id: now[2] };
        const old = url.hash.match(/^#(F?)!([A-Za-z0-9_-]{8})(?:!|$)/);
        return old && { kind: old[1] ? 'folder' : 'file', id: old[2] };
      },
      request({ kind, id }) {
        const folder = kind === 'folder';
        const seq = Math.floor(Math.random() * 1e9);
        return {
          url: `https://g.api.mega.co.nz/cs?id=${seq}${folder ? `&n=${id}` : ''}`,
          init: {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
            body: JSON.stringify([folder ? { a: 'f', c: 1 } : { a: 'g', p: id }]),
          },
        };
      },
      judge({ kind }, status, text) {
        if (status !== 200) return 'unknown';
        const json = parseJson(text);
        const res = Array.isArray(json) ? json[0] : json;
        if (res === -9 || res === -16) return 'dead'; // 없음, 차단됨
        if (kind === 'folder') return Array.isArray(res?.f) ? 'alive' : 'unknown';
        return typeof res?.s === 'number' ? 'alive' : 'unknown';
      },
    },

    // MEGA가 운영하는 전송 서비스. 같은 형식의 API를 쓴다.
    transferit: {
      hosts: ['transfer.it'],
      parse(url) {
        const m = url.pathname.match(/^\/t\/([A-Za-z0-9_-]{12})(?:\/|$)/);
        return m && { kind: 'transfer', id: m[1] };
      },
      request: ({ id }) => ({
        url: `https://bt7.api.mega.co.nz/cs?id=${Math.floor(Math.random() * 1e9)}`,
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: JSON.stringify([{ a: 'xi', xh: id }]),
        },
      }),
      judge(_target, status, text) {
        if (status !== 200) return 'unknown';
        const json = parseJson(text);
        const res = Array.isArray(json) ? json[0] : json;
        if (res === -8 || res === -9 || res === -16) return 'dead'; // 만료, 없음, 차단됨
        return Array.isArray(res?.size) ? 'alive' : 'unknown';
      },
    },

    pikpak: {
      hosts: ['mypikpak.com', 'mypikpak.net'],
      origin: 'https://mypikpak.com/*',
      parse(url) {
        const m = url.pathname.match(/^\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?s\/([A-Za-z0-9_-]{16,64})(?:\/|$)/);
        return m && { kind: 'share', id: m[1] };
      },
      request: ({ id }) => ({ url: `https://mypikpak.com/s/${id}` }),
      judge(_target, status, text) {
        if (status !== 200) return 'unknown';
        const share = pikpakStatus(text);
        // 비밀번호를 물어보는 것은 남아 있다는 뜻이다
        if (share === 'OK' || share === 'PASS_CODE_EMPTY') return 'alive';
        return ['NOT_FOUND', 'DELETED', 'EXPIRED', 'PROHIBITED'].includes(share) ? 'dead' : 'unknown';
      },
    },

    // 같은 링크를 여러 도메인으로 나눠 준다. 어느 도메인이든 ID가 같아 대표 주소에만 묻는다.
    terabox: {
      hosts: [
        'terabox.com', 'dm.terabox.com', 'terabox.app', 'terabox.fun', 'terabox.club',
        '1024terabox.com', '1024tera.com', 'teraboxapp.com', 'teraboxlink.com', 'teraboxshare.com', 'teraboxurl.com',
        'terafileshare.com', 'terasharefile.com', 'terasharelink.com', 'freeterabox.com',
        '4funbox.com', 'mirrobox.com', 'momerybox.com', 'nephobox.com', 'tibibox.com', 'gibibox.com', 'goaibox.com', 'dubox.com',
      ],
      origin: 'https://www.terabox.com/*',
      parse(url) {
        // /s/1<ID>와 ?surl=<ID>는 같은 링크다
        const path = url.pathname.match(/^\/s\/1([A-Za-z0-9_-]{5,64})\/?$/);
        const id = path ? path[1]
          : /\/(?:sharing\/(?:link|init)|share\/filelist)$/.test(url.pathname) ? url.searchParams.get('surl') : null;
        return id && /^[A-Za-z0-9_-]{5,64}$/.test(id) ? { kind: 'share', id } : null;
      },
      request: ({ id }) => ({ url: `https://www.terabox.com/share/list?app_id=250528&shorturl=${id}&root=1&page=1&num=1` }),
      judge(_target, status, text) {
        if (status !== 200) return 'unknown';
        const errno = parseJson(text)?.errno;
        if (errno === 0 || errno === -9) return 'alive'; // -9는 비밀번호를 물어보는 것
        return errno === 140 || errno === 2130 || errno === -21 ? 'dead' : 'unknown'; // 없는 주소, 파일 삭제됨, 공유 취소됨
      },
    },

    pixeldrain: {
      hosts: ['pixeldrain.com'],
      parse(url) {
        const m = url.pathname.match(/^\/(u|l)\/([A-Za-z0-9_-]{4,32})\/?$/);
        return m && { kind: m[1] === 'u' ? 'file' : 'list', id: m[2] };
      },
      request: ({ kind, id }) => ({ url: `https://pixeldrain.com/api/${kind === 'file' ? `file/${id}/info` : `list/${id}`}` }),
      judge({ id }, status, text) {
        const json = parseJson(text);
        if (status === 200 && json?.id === id) return 'alive';
        return status === 404 && json?.value === 'not_found' ? 'dead' : 'unknown';
      },
    },

    mediafire: {
      hosts: ['mediafire.com'],
      parse(url) {
        const m = url.pathname.match(/^\/(file|file_premium|folder)\/([a-z0-9]{10,20})(?:\/|$)/);
        return m && { kind: m[1] === 'folder' ? 'folder' : 'file', id: m[2] };
      },
      request: ({ kind, id }) => ({
        url: `https://www.mediafire.com/api/1.5/${kind}/get_info.php?${kind === 'file' ? 'quick_key' : 'folder_key'}=${id}&response_format=json`,
      }),
      judge(_target, _status, text) {
        const res = parseJson(text)?.response;
        if (res?.result === 'Success') return 'alive';
        return res?.error === 110 || res?.error === 112 ? 'dead' : 'unknown'; // 모르는 파일 키, 모르는 폴더 키
      },
    },

    // 파일만. 폴더 페이지는 다른 사이트가 응답을 읽지 못하게 막혀 있다.
    // open?id=는 폴더일 수도 있고, resourcekey가 붙은 파일은 키 없이 물으면 있어도 없다고 나올 수 있어 확인하지 않는다.
    drive: {
      hosts: ['drive.google.com'],
      parse(url) {
        if (url.searchParams.has('resourcekey')) return null;
        const path = url.pathname.match(/^\/file\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{20,80})(?:\/|$)/);
        if (path) return { kind: 'file', id: path[1] };
        const id = url.pathname === '/uc' ? url.searchParams.get('id') : null;
        return id && /^[A-Za-z0-9_-]{20,80}$/.test(id) ? { kind: 'file', id } : null;
      },
      request: ({ id }) => ({ url: `https://drive.google.com/file/d/${id}/view` }),
      judge: (_target, status) => (status === 200 ? 'alive' : status === 404 ? 'dead' : 'unknown'),
    },
  };

  const ORIGINS = Object.freeze(Object.values(SITES).flatMap((s) => s.origin ?? []));

  /** 이 링크를 확인하는 데 필요한 호스트 권한. 필요 없으면 undefined */
  const originOf = (target) => SITES[target.site].origin;

  /** @returns {{ site: string, kind: string, id: string } | null} 확인할 수 있는 주소가 아니면 null */
  function parse(href) {
    let url;
    try {
      url = new URL(href);
    } catch {
      return null;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const host = stripWww(url.hostname);
    for (const [site, rule] of Object.entries(SITES)) {
      if (!rule.hosts.includes(host)) continue;
      const found = rule.parse(url);
      return found ? { site, ...found } : null;
    }
    return null;
  }

  function request(target) {
    const { url, init } = SITES[target.site].request(target);
    return { url, init: { ...init, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' } };
  }

  function judge(target, status, text) {
    return SITES[target.site].judge(target, status, text);
  }

  /** 사이트에 물어보고 'alive' | 'dead' | 'unknown'을 돌려준다. 오류는 던지지 않는다. */
  async function check(target, fetchFn = root.fetch, timeout = TIMEOUT_MS) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(new Error('timeout')), timeout);
    try {
      const { url, init } = request(target);
      const res = await fetchFn(url, { ...init, signal: abort.signal });
      // 로그인 화면처럼 다른 사이트로 넘어갔으면 이 링크의 응답이 아니다
      if (new URL(res.url).hostname !== new URL(url).hostname) return 'unknown';
      return judge(target, res.status, await res.text());
    } catch {
      return 'unknown';
    } finally {
      clearTimeout(timer);
    }
  }

  const linkCheck = { ORIGINS, originOf, parse, request, judge, check };

  if (typeof module === 'object' && module.exports) module.exports = linkCheck;
  else root.B64D = Object.assign(root.B64D || {}, { linkCheck });
})(globalThis);
