// 테스트용: 코네 글 목록 응답(application/sef)을 본뜬 이진 값을 만든다. 필드 번호와 종류는 2026-12-27에 확인한 응답과 같다.
'use strict';

/** 가변 길이 정수(앞이 큰 자리, 이어질 때마다 1을 뺀다) */
function size(n) {
  const out = [n % 128];
  for (n = Math.floor(n / 128); n > 0; n = Math.floor(n / 128)) {
    n--;
    out.unshift(128 + (n % 128));
  }
  return out;
}

const string = (s) => {
  const bytes = [...new TextEncoder().encode(s)];
  return [...size(bytes.length), ...bytes];
};
const field = (number, ...value) => [0x10, number, ...value.flat()];
const zeros = (n) => Array(n).fill(0);

/** 시각(ms): 초(int64)와 나노초(uint32). 둘 다 작은 자리가 앞이다(2026-12-31 확인). */
function time(ms) {
  const bytes = Buffer.alloc(12);
  bytes.writeBigInt64LE(BigInt(Math.floor(ms / 1000)));
  bytes.writeUInt32LE((ms % 1000) * 1e6, 8);
  return [...bytes];
}

/** 시험용 글 UUID. 끝의 두 바이트만 다르다. */
const uuid = (n) => Uint8Array.from([0x01, 0xa2, 0xb8, 0x5b, 0x21, 0x63, 0x75, 0xcd, 0x90, 0x99, 0x32, 0x58, 0xa2, 0xef, n >> 8, n & 255]);

function article({ uuid: id, title = '제목', author, posted = 0 }) {
  const fields = [
    field(0, 0xc2, [...id]),
    field(1, 0x31, string(title)),
    field(16, 0x1b, zeros(8)),
    author === null
      ? field(32, 0x03, 0x41, 0)
      : field(32, 0x03, 0x41, 1, 4, field(0, 0xc2, zeros(16)), field(16, 0x31, string(author.id)), field(17, 0x31, string(author.nick)), field(19, 0x03, 0xc0, 1, zeros(12))),
    field(64, 0x18, 0),
    field(80, 0xc0, time(posted)),
    field(128, 0x03, 0x31, 1, string('x'.repeat(153))), // 길이가 두 바이트인 글자
  ];
  return [fields.length, ...fields.flat()];
}

/** 글 목록 응답. articles: [{ uuid, title, author: { id, nick } | null, posted: 올린 시각(ms) }]. null이 섞여 있으면 빈 자리가 있는 배열로 만든다. */
function encodeList(articles) {
  const option = articles.includes(null);
  const items = articles.flatMap((item) => (item === null ? [0] : [...(option ? [1] : []), ...article(item)]));
  return Uint8Array.from([
    0x41, 3,
    ...field(0, 0x40, option ? [0x03, 0x41] : 0x41, size(articles.length), items),
    ...field(1, 0x03, 0x1a, 1, zeros(4)),
    ...field(2, 0x41, 1, 0x31, string('이름'), 0x01, 1), // 이름이 글자인 값(map)
  ]);
}

module.exports = { uuid, encodeList };
