const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, articleIds, postedTimes, checkSeconds, articleId, fromBase64 } = require('../src/lib/article-list.js');
const { uuid, encodeList } = require('./fixtures/article-list.js');

const LIST = [
  { uuid: uuid(1), title: '첫 글', author: { id: 'fake_user_01', nick: '가짜닉네임1' } },
  { uuid: uuid(2), title: 'x'.repeat(20000), author: { id: 'fake_user_02', nick: ' 빈칸 ' } },
  { uuid: uuid(3), author: null },
];

test('글의 UUID를 주소에 쓰는 22자로 바꾼다', () => {
  const bytes = (hex) => Uint8Array.from(Buffer.from(hex, 'hex'));
  assert.equal(articleId(bytes('01a2b85b216375cd90993258a2ef03a7')), 'cNa__IwdkzKm11yYfBUkib');
  assert.equal(articleId(bytes('00000000000000000000000000000000')), 'a'.repeat(22));
  assert.equal(articleId(bytes('ffffffffffffffffffffffffffffffff')), `d${'-'.repeat(21)}`);
});

test('글마다 작성자의 ID와 닉네임을 읽고, 작성자가 없는 글은 뺀다', () => {
  assert.deepEqual(parse(encodeList(LIST)), [
    { article: articleId(uuid(1)), id: 'fake_user_01', nick: '가짜닉네임1' },
    { article: articleId(uuid(2)), id: 'fake_user_02', nick: '빈칸' },
  ]);
  assert.deepEqual(parse(encodeList([])), []);
});

test('읽을 수 없는 글이 섞여 있으면 작성자와 시각은 그 글만 빼고, 글 ID는 모두 믿지 않는다', () => {
  const now = Date.UTC(2026, 11, 31);
  const list = [LIST[0], null, { ...LIST[1], posted: now }];
  const ids = [1, 2].map((n) => articleId(uuid(n)));
  assert.deepEqual(parse(encodeList(list)).map(({ article }) => article), ids);
  assert.deepEqual(postedTimes(encodeList(list)), [[ids[1], now]]);
  assert.deepEqual(parse(encodeList([null, null])), []);
  // 빠진 글이 있는 목록은 화면의 다른 목록과 같아 보일 수 있다
  assert.equal(articleIds(encodeList(list)), null);
});

test('모르는 형식이면 아무것도 읽지 않는다', () => {
  const good = encodeList(LIST.slice(0, 1));
  for (let n = 0; n < good.length; n++) assert.deepEqual(parse(good.subarray(0, n)), [], `${n}바이트에서 끊김`);
  assert.deepEqual(parse(Uint8Array.from([...good, 0])), []); // 뒤에 남은 것
  assert.deepEqual(parse(new TextEncoder().encode('{"articles":[]}')), []); // JSON
  assert.deepEqual(parse(Uint8Array.from([0x31, 1, 0x61])), []); // 글자 하나
  assert.deepEqual(parse(Uint8Array.from([0x41, 1, 0x10, 0, 0x99, 0])), []); // 모르는 종류
  assert.deepEqual(parse(Uint8Array.from([0x41, 1, 0x10, 0, 0x40, 0x41, 0xff, 0xff, 0xff, 0xff, 0x7f])), []); // 지나치게 큰 개수
  assert.deepEqual(parse(Uint8Array.from(Array(500).fill(0x40))), []); // 지나치게 깊음
});

test('글 ID는 작성자가 없는 글까지 화면의 순서대로 읽고, 모르는 형식이면 null이다', () => {
  assert.deepEqual(articleIds(encodeList(LIST)), [1, 2, 3].map((n) => articleId(uuid(n))));
  assert.deepEqual(articleIds(encodeList([])), []);
  assert.equal(articleIds(encodeList(LIST).subarray(0, 50)), null);
  assert.equal(articleIds(new TextEncoder().encode('<html>')), null);
  assert.equal(articleIds(new Uint8Array()), null);
  // 글은 있는데 ID를 하나도 읽을 수 없는 응답: 글의 자리에 글자, ID의 자리에 숫자
  assert.equal(articleIds(Uint8Array.from([0x41, 1, 0x10, 0, 0x40, 0x31, 1, 1, 0x61])), null);
  assert.equal(articleIds(Uint8Array.from([0x41, 1, 0x10, 0, 0x40, 0x41, 1, 1, 0x10, 0, 0x10, 7])), null);
});

test('글마다 올린 시각을 읽고, 시각이 이상하거나 모르는 형식이면 뺀다', () => {
  const now = Date.UTC(2026, 11, 31, 5, 55, 27, 250);
  const list = [{ uuid: uuid(1), author: null, posted: now }, { uuid: uuid(2), author: null, posted: now - 3_600_000 }, { uuid: uuid(3), author: null }];
  assert.deepEqual(postedTimes(encodeList(list)), [[articleId(uuid(1)), now], [articleId(uuid(2)), now - 3_600_000]]);
  assert.deepEqual(postedTimes(encodeList(list).subarray(0, 50)), []);
  assert.deepEqual(postedTimes(new Uint8Array()), []);
  // 시각의 자리에 다른 종류가 있는 글
  assert.deepEqual(postedTimes(Uint8Array.from([0x41, 1, 0x10, 0, 0x40, 0x41, 1, 1, 0x10, 80, 0x10, 7])), []);
});

test('확인 주기는 최근 글이 올라온 간격의 절반이고, 10초보다 짧거나 3분보다 길지 않다', () => {
  const now = Date.UTC(2026, 11, 31);
  const every = (seconds, n = 30) => Array.from({ length: n }, (_, i) => now - (i + 1) * seconds * 1000);
  assert.equal(checkSeconds(every(60), now), 30);
  assert.equal(checkSeconds(every(100), now), 50);
  assert.equal(checkSeconds(every(5), now), 10);
  assert.equal(checkSeconds(every(3600), now), 180);
  assert.equal(checkSeconds(every(60).reverse(), now), 30); // 순서는 상관없다
  assert.equal(checkSeconds([...every(60), now - 1e10], now), 30); // 공지처럼 아주 오래된 글이 섞여도 같다
  assert.equal(checkSeconds(every(60), now + 600_000), 60); // 새 글이 끊기면 길어진다
  assert.equal(checkSeconds(every(60), now - 3_600_000), 27); // 컴퓨터의 시계가 늦어도 글끼리의 간격으로 센다
  assert.equal(checkSeconds(every(60, 3), now), 30);
  assert.equal(checkSeconds([], now), null); // 모르면 부른 쪽이 정한다
});

test('Base64로 받은 응답을 바이트로 바꾸고, 잘못된 글자면 빈 값이다', () => {
  assert.deepEqual(fromBase64(Buffer.from([0, 1, 255]).toString('base64')), Uint8Array.from([0, 1, 255]));
  assert.deepEqual(fromBase64('%%'), new Uint8Array());
});
