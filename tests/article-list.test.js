const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, articleIds, articleId, fromBase64 } = require('../src/lib/article-list.js');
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

test('Base64로 받은 응답을 바이트로 바꾸고, 잘못된 글자면 빈 값이다', () => {
  assert.deepEqual(fromBase64(Buffer.from([0, 1, 255]).toString('base64')), Uint8Array.from([0, 1, 255]));
  assert.deepEqual(fromBase64('%%'), new Uint8Array());
});
