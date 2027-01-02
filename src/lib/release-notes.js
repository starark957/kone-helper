// 버전마다 바뀐 점의 짧은 요약. 갱신한 뒤 코네에 뜨는 안내(update-notes.js)와 설정 페이지의 정보 화면에 쓴다.
// 릴리스 PR에서 RELEASE_NOTES.md를 쓸 때 이번 버전을 NOTES의 맨 앞에 더한다. 맨 앞의 버전은 manifest.json과 같아야 한다(tests/release-notes.test.js).
(function (root) {
  'use strict';

  /**
   * 새 버전이 앞에 온다. items는 꾸밈 없는 글자 그대로 보인다.
   * 여러 버전을 건너뛴 사용자는 한꺼번에 보므로, 뒤의 버전에서 되돌린 것은 앞의 버전에서 지운다.
   */
  const NOTES = Object.freeze([
    {
      version: '1.6.1',
      items: [
        '작품 페이지로 가는 링크와 Base64를 풀어 나온 주소에도 미리보기가 뜹니다',
        '넓게 보기를 켜도 본문의 글줄이 넓어지지 않던 문제와, 여러 줄로 나눈 주소의 끝이 잘리던 문제를 고쳤습니다',
      ],
    },
    {
      version: '1.6.0',
      items: [
        '작품 번호(RJ·VJ·BJ)를 누르면 작품 페이지가 열리고, 커서를 올리면 대표 이미지가 뜹니다',
        '글 목록과 게시물을 창에 꽉 채우는 넓게 보기가 생겼습니다',
        '새 글을 확인하는 주기를 글이 올라오는 속도에 맞추고, 댓글 수와 지워진 글도 반영합니다',
      ],
    },
    {
      version: '1.5.1',
      items: [
        '비밀번호나 다른 주소가 붙은 채 인코딩된 주소가 엉뚱한 곳으로 가던 문제를 고쳤습니다',
        '기호가 붙거나 여러 줄에 나뉜 Base64가 풀리지 않던 문제를 고쳤습니다',
      ],
    },
    {
      version: '1.5.0',
      items: [
        '새 글이 올라오면 새로고침하지 않아도 글 목록에 나타납니다',
        '메모와 차단 목록을 검색하고, 파일로 내보내고 가져올 수 있습니다',
        '비밀번호와 함께 인코딩된 주소도 링크가 되고 만료 여부가 표시됩니다',
      ],
    },
  ]);

  const parse = (version) => String(version).split('.').map(Number);

  /** 버전 비교: a가 낮으면 음수, 같으면 0, 높으면 양수 */
  function compare(a, b) {
    const [x, y] = [parse(a), parse(b)];
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
  }

  /** 기능이 늘어난 갱신인지: 버전(주.부.수)의 주나 부가 올랐다. 수만 오른 것은 버그 수정이다. */
  function isBig(from, to) {
    const [x, y] = [parse(from), parse(to)];
    return x[0] !== y[0] ? x[0] < y[0] : x[1] < y[1];
  }

  /**
   * from에서 to로 갱신했을 때 알릴 요약. 여러 버전을 건너뛰었으면 그사이의 것을 모두 담는다.
   * @param {'all' | 'big' | 'off'} level 설정의 updateNotes
   */
  function toShow(level, from, to, notes = NOTES) {
    if (level === 'off' || (level === 'big' && !isBig(from, to))) return [];
    return notes.filter(({ version }) => compare(version, from) > 0 && compare(version, to) <= 0);
  }

  const releaseNotes = { NOTES, compare, isBig, toShow };

  if (typeof module === 'object' && module.exports) module.exports = releaseNotes;
  else root.B64D = Object.assign(root.B64D || {}, { releaseNotes });
})(globalThis);
