const test = require('node:test');
const assert = require('node:assert/strict');
const productCode = require('../src/lib/product-code.js');

const codes = (text) => productCode.find(text).map((m) => m.code);

test('RJ·VJ·BJ 뒤에 숫자 6자리나 8자리면 품번이다', () => {
  assert.deepEqual(codes('RJ071591 RJ01235295 VJ015443 VJ01001234 BJ123456 BJ02928040'), [
    'RJ071591', 'RJ01235295', 'VJ015443', 'VJ01001234', 'BJ123456', 'BJ02928040',
  ]);
});

test('위치와 적힌 글자를 그대로 알려 주고, 소문자로 적어도 품번은 대문자다', () => {
  const text = '추천 rj01235295 입니다';
  const [m] = productCode.find(text);
  assert.deepEqual(m, { start: 3, end: 13, text: 'rj01235295', code: 'RJ01235295' });
  assert.equal(text.slice(m.start, m.end), m.text);
});

test('한글, 괄호, 밑줄, 점이 붙어 있어도 찾는다', () => {
  for (const text of ['[RJ071591]작품', '품번RJ071591입니다', '(RJ071591)', '후타/RJ071591/한글', 'RJ071591.zip', '번역_RJ071591_v1.2', 'RJ071591,']) {
    assert.deepEqual(codes(text), ['RJ071591'], text);
  }
});

test('자릿수가 다르거나 영문·숫자가 이어지면 품번이 아니다', () => {
  for (const text of [
    'RJ12345', 'RJ1234567', 'RJ123456789', 'RJ', '071591', '01235295', 'XRJ071591', '1RJ071591', 'RJ071591a',
    'RJ 071591', 'RJ-071591', 'RE071591', 'AJ071591', 'Rj45 RJ45',
  ]) {
    assert.deepEqual(codes(text), [], text);
  }
});

test('주소 안의 품번은 그 주소의 일부라 찾지 않고, 띄어 쓴 다음 품번은 찾는다', () => {
  assert.deepEqual(codes('https://example.com/RJ071591.html'), []);
  assert.deepEqual(codes('http://example.com/a/RJ071591?x=RJ071592 RJ071593'), ['RJ071593']);
  assert.deepEqual(codes('https://example.com/a\nRJ071591'), ['RJ071591']);
});

test('여러 번 불러도 결과가 같다', () => {
  assert.deepEqual(codes('RJ071591 VJ015443'), codes('RJ071591 VJ015443'));
  assert.deepEqual(codes(''), []);
});

test('작품 페이지 주소', () => {
  assert.equal(productCode.pageUrl('RJ071591'), 'https://www.dlsite.com/home/work/=/product_id/RJ071591.html');
});
