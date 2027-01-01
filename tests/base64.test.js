const test = require('node:test');
const assert = require('node:assert/strict');
const { AREA, MAX_DEPTH, isCandidate, tryDecode, decodeDeep, findMatches, findJoined, isHttpUrl, isOneLink, splitLinks } = require('../src/lib/base64.js');

const enc = (s) => Buffer.from(s, 'utf8').toString('base64');
const encUrl = (s) => Buffer.from(s, 'utf8').toString('base64url');
const only = (text, opts) => {
  const ms = findMatches(text, opts);
  assert.equal(ms.length, 1, `한 개를 기대했지만 ${ms.length}개: ${JSON.stringify(ms)}`);
  return ms[0];
};

test.describe('바꿔야 하는 문자열', () => {
  test('한글 UTF-8', () => {
    const m = only('7JWI64WV7ZWY7IS47JqU');
    assert.equal(m.text, '안녕하세요');
    assert.equal(m.depth, 1);
  });

  test('패딩(=)이 빠진 Base64', () => {
    const padded = enc('코네 디코더 테스트');
    assert.ok(padded.endsWith('='));
    assert.equal(only(padded.replace(/=+$/, '')).text, '코네 디코더 테스트');
  });

  test('URL-safe Base64 (-, _ 포함)', () => {
    const src = '<<???>> 물음표와 꺾쇠 <<???>>';
    const token = encUrl(src);
    assert.match(token, /[-_]/);
    assert.equal(only(token).text, src);
  });

  test('문장 중간에 끼어 있는 Base64는 그 구간만', () => {
    const token = enc('https://example.com/abc');
    const text = `링크: ${token} 입니다`;
    const m = only(text);
    assert.equal(text.slice(m.start, m.end), token);
    assert.equal(m.text, 'https://example.com/abc');
  });

  test('코네 실제 형태: 52자 URL', () => {
    const token = enc('https://example.com/some/long/path?x=1');
    const m = only(`링크: ${token}`);
    assert.ok(isHttpUrl(m.text));
  });

  test('두 번 인코딩된 URL은 끝까지 풀린다', () => {
    const m = only(enc(enc('https://example.com/nested')));
    assert.equal(m.text, 'https://example.com/nested');
    assert.equal(m.depth, 2);
  });

  test('중첩은 최대 10단계에서 멈춘다', () => {
    let s = '안전장치 확인용 문장입니다';
    for (let i = 0; i < 12; i++) s = enc(s);
    const r = decodeDeep(s);
    assert.equal(r.depth, MAX_DEPTH);
  });

  test('한 텍스트에 여러 개', () => {
    const ms = findMatches(`${enc('첫 번째 문장입니다')} 그리고 ${enc('두 번째 문장입니다')}`);
    assert.deepEqual(ms.map((m) => m.text), ['첫 번째 문장입니다', '두 번째 문장입니다']);
  });

  test('끝에 줄바꿈이 붙은 결과(echo | base64)는 걷어 낸다', () => {
    assert.equal(only('[번역] QmFuYW5hCg==', AREA.title).text, 'Banana');
    assert.equal(only(enc('  본문 속 문장입니다\n\n')).text, '본문 속 문장입니다');
  });

  test('제목은 안쪽 줄바꿈도 한 줄로, 본문은 줄바꿈 유지', () => {
    assert.equal(only(enc('첫 줄\r\n  둘째 줄'), AREA.title).text, '첫 줄 둘째 줄');
    assert.equal(only(enc('첫 줄입니다\n둘째 줄입니다')).text, '첫 줄입니다\n둘째 줄입니다');
  });

  test('제목 속 Qw== → C', () => {
    assert.equal(only('[번역] Qw==', AREA.title).text, 'C');
  });

  test('본문에서도 짧은 Base64 (제목과 같은 기준)', () => {
    assert.equal(only('판매처: Qw==').text, 'C');
    assert.equal(only('| Mg== |').text, '2');
    assert.equal(enc('한!'), '7ZWcIQ==');
    assert.equal(only('메모 7ZWcIQ==').text, '한!');
  });

  test('패딩 없는 8·12자: 결과가 자연스러운 글이면 푼다', () => {
    const cases = { '7ZWc6riA': '한글', '67KI7Jet67O4': '번역본', '44OS44Kr44Oq': 'ヒカリ', '5Y+k44GE': '古い', '5p2x5Lqs': '東京',
      SGVsbG8h: 'Hello!', QmFuYW5h: 'Banana', VEVTVEVSTU1E: 'TESTERMMD', RkFLRTIy: 'FAKE22', SGVsbG8gS29u: 'Hello Kon' };
    for (const [token, text] of Object.entries(cases)) {
      assert.equal(enc(text), token);
      assert.equal(only(`글 ${token} 끝`).text, text, token);
      assert.equal(only(token, AREA.title).text, text, token);
    }
    assert.equal(only('SGVsbG8K').text, 'Hello'); // echo Hello | base64 (끝 줄바꿈)
  });

  test('패딩(=)을 뗀 10·11·14·15자도 결과가 자연스러운 글이면 푼다', () => {
    const cases = { WW91VHViZQ: 'YouTube', U2FtcGxlc1g: 'SamplesX', SGVsbG8gS29uZQ: 'Hello Kone', TWFjQm9vayBQcm8: 'MacBook Pro' };
    for (const [token, text] of Object.entries(cases)) {
      assert.equal(enc(text).replace(/=+$/, ''), token);
      assert.equal(only(`글 ${token} 끝`).text, text, token);
      assert.equal(only(token, AREA.title).text, text, token);
    }
  });

  test('제목 속 작가 이름: U2FtcGxlc1g 영상 몇개 → SamplesX', () => {
    const text = 'U2FtcGxlc1g 영상 몇개';
    const m = only(text, AREA.title);
    assert.equal(text.slice(m.start, m.end), 'U2FtcGxlc1g');
    assert.equal(m.text, 'SamplesX');
  });

  test('/로 붙은 Base64는 그 조각만 ([후타/Rm9vTWFrZXJIRA==])', () => {
    const text = '[후타/Rm9vTWFrZXJIRA==] 예시 작품 - 첫째와 둘째';
    const m = only(text, AREA.title);
    assert.equal(text.slice(m.start, m.end), 'Rm9vTWFrZXJIRA==');
    assert.equal(m.text, 'FooMakerHD');
    assert.equal(only('[MMD/Rm9vTWFrZXJIRA==]', AREA.title).text, 'FooMakerHD');
    assert.equal(only(`후타/${enc('안녕하세요')}/번역`).text, '안녕하세요');
  });

  test('앞뒤에 붙은 -, _, +와 한글 뒤의 =는 Base64로 보지 않는다', () => {
    const url = 'https://kio.ac/c/abcdEFGH1234ijklMNOP56';
    for (const original of [url, '안녕하세요', `${url}7`]) {
      const token = enc(original);
      const bare = token.replace(/=+$/, '');
      for (const text of [`-${token}`, `링크-${token}`, `링크_${token}`, `--${token}--`, `+${token}`, `링크=${token}`, `${token}-비번`, `-${bare}-`, `링크=-${token}`]) {
        const m = only(text);
        assert.equal(m.text, original, text);
        assert.equal(text.slice(m.start, m.end), m.original);
        assert.equal(m.original.replace(/=+$/, ''), bare, text);
      }
    }
    // 뒤쪽 끝의 +, -는 Base64의 글자일 수도 있다
    const plusEnd = enc('https://example.com/~');
    assert.ok(plusEnd.endsWith('+'));
    for (const text of [`링크-${plusEnd}`, `링크=${plusEnd}`, `-${plusEnd}-`, `--${plusEnd}----`]) assert.equal(only(text).text, 'https://example.com/~', text);
    // 패딩을 떼면 남는 글자 수(4로 나눈 나머지)마다
    for (const original of ['https://a.example/1', 'https://a.example/12', 'https://a.example/123']) {
      const bare = enc(original).replace(/=+$/, '');
      for (const text of [`-${bare}-`, `링크_${bare}__`, `+${bare}+`]) assert.equal(only(text).text, original, text);
    }
    // URL-safe Base64의 글자인 -, _는 떼지 않는다
    assert.equal(only(encUrl('>>>안녕하세요???')).text, '>>>안녕하세요???');
  });

  test('/로 붙은 태그 뒤의 Base64 안에 /가 있어도 잘리지 않는다', () => {
    const url = 'https://gofile.io/d/Yh0H7sbH1?k=uxRa6';
    const korean = '정말? 누구? 다운로드 번역본';
    for (const original of [url, korean]) {
      for (const token of [enc(original), enc(original).replace(/=+$/, '')]) {
        assert.ok(token.includes('/'));
        for (const text of [`후타/${token}`, `[MMD/${token}]`, `후타/${token}/번역`, `HD/${token}/v2`, `[후타/HD/MMD/${token}]`]) {
          const m = only(text);
          assert.equal(m.text, original, text);
          assert.equal(text.slice(m.start, m.end), token);
        }
      }
    }
    // 짧은 것도, 한 덩어리에 여러 개가 있어도
    assert.equal(only('후타/7KCV66eQPyE/IQ==', AREA.title).text, '정말?!?!');
    const two = `HD/${enc(url).replace(/=+$/, '')}/${enc(korean)}`;
    assert.deepEqual(findMatches(two).map((m) => m.text), [url, korean]);
    const untagged = `${enc(url).replace(/=+$/, '')}/${enc(korean)}`;
    assert.deepEqual(findMatches(untagged).map((m) => m.text), [url, korean]);
  });

  test('세 글자 태그 하나만 붙어 통째로 풀려도 주소 앞에서 뗀다', () => {
    const url = 'https://files.example/c/abcdef';
    for (const tags of ['eng/', 'R18/', 'dlc/', 'eng/dlc/']) {
      const m = only(`${tags}${enc(url)}`);
      assert.equal(m.text, url, tags);
      assert.equal(m.start, tags.length);
    }
    // 원래 물음표가 든 글은 그대로 둔다
    for (const text of ['OK?받으세요', 'OK? https://files.example/a', 'ab?cd?ef']) assert.equal(only(enc(text)).text, text);
  });

  test('흔한 세 글자 태그는 뒤가 주소가 아닌 글이어도 뗀다', () => {
    for (const text of ['안녕하세요 여러분', '비밀번호는 코네입니다', 'password is here']) {
      for (const tags of ['eng/', 'dlc/', 'R18/', 'Img/', 'eng/dlc/', 'R18/eng/dlc/']) {
        const m = only(`${tags}${enc(text)}`);
        assert.equal(m.text, text, tags);
        assert.equal(m.start, tags.length);
        assert.equal(m.original, enc(text));
      }
    }
    // 우연히 풀리는 다른 태그(Png/ → >x?)가 이어져도 주소 앞까지 뗀다
    assert.equal(only(`eng/Png/${enc('https://files.example/c/abcdef')}`).text, 'https://files.example/c/abcdef');
    // 떼고 나면 공백으로 시작하는 것과 태그가 아닌 것은 그대로 둔다
    for (const text of ['zx? 안녕하세요 여러분', 'OK?안녕하세요 여러분', 'PC?안녕하세요 여러분']) assert.equal(only(enc(text)).text, text);
  });

  test('`/` 뒤의 Base64가 `+`·`-`·`_`로 끝나도 마지막 글자를 잃지 않는다', () => {
    for (const text of ['https://example.com/path/to/file~', '감사합니다~~~']) {
      assert.match(enc(text), /\+$/);
      assert.equal(only(`링크/${enc(text)}`).text, text);
      assert.equal(only(`링크/${encUrl(text)}`).text, text);
      assert.equal(only(`링크/${enc(text)}--`).text, text);
    }
    assert.match(encUrl('링크입니다굿'), /_$/);
    assert.equal(only(`링크/${encUrl('링크입니다굿')}`).text, '링크입니다굿');
    // 구분자로 붙은 것은 계속 뗀다
    const token = enc('https://files.example/abc').replace(/=+$/, '');
    for (const end of ['-', '_', '--']) assert.equal(only(`후타/${token}${end}`).original, token, end);
  });

  test('`링크:`나 `1.` 바로 뒤에서도 `/`로 붙은 비밀번호를 나눈다', () => {
    const token = enc('https://files.example/c/abc');
    assert.doesNotMatch(token, /=/);
    for (const lead of ['링크:', '1.', '글\n12.']) {
      assert.equal(only(`${lead}${token}/비번`).text, 'https://files.example/c/abc', lead);
      assert.deepEqual(findMatches(`${lead}${token}/${enc('1234')}`).map((m) => m.text), ['https://files.example/c/abc', '1234'], lead);
    }
    for (const text of [`example.com/${token}/x`, `192.168.0.1/${token}/x`, `v1.2/${token}/x`, `10.com/${token}`, `글 1.kr/${token}`, `https://wiki.example/분류:foo/${token}/x`, `file:abc/${token}/x`]) {
      assert.deepEqual(findMatches(text), [], text);
    }
  });

  test('번호나 이름표가 아주 많은 글도 느려지지 않는다', () => {
    for (const part of ['1.a/b ', '가:a/b ', '가a/b,']) {
      const text = part.repeat(20000);
      const started = performance.now();
      findMatches(text);
      assert.ok(performance.now() - started < 3000, part); // 길이의 제곱에 비례하던 때는 10초쯤 걸렸다
    }
  });

  test('태그가 우연히 Base64로 풀려도(eng/ → zx?) 뒤의 Base64에 붙이지 않는다', () => {
    for (const original of ['https://example.com', '안녕하세요 여러분', 'https://gofile.io/d/Yh0H7sbH1?k=uxRa6']) {
      for (const tags of ['후타/eng/', 'foo/dlc/', '후타/eng/dlc/']) {
        const m = only(`${tags}${enc(original)}`);
        assert.equal(m.text, original, tags);
        assert.equal(m.original, enc(original));
      }
    }
    // 정말 물음표로 시작하는 글이면 앞을 떼지 않는다
    assert.equal(only(`후타/${enc('OK? 받으세요 여러분')}`).text, 'OK? 받으세요 여러분');
    assert.equal(only(`후타/${enc('릿지 다운로드')}`).text, '릿지 다운로드');
  });

  test('패딩(=) 뒤에 /가 붙어도 (UmFk...==/후타, Qw==/Mg==)', () => {
    const text = '[Rm9vTWFrZXJIRA==/후타]';
    const m = only(text, AREA.title);
    assert.equal(text.slice(m.start, m.end), 'Rm9vTWFrZXJIRA==');
    assert.equal(m.text, 'FooMakerHD');
    const two = 'Qw==/Mg==';
    const ms = findMatches(two, AREA.title);
    assert.deepEqual(ms.map((x) => [two.slice(x.start, x.end), x.text]), [['Qw==', 'C'], ['Mg==', '2']]);
  });

  test('대문자로 이어 붙인 영어 이름 (iPhone)', () => {
    assert.equal(only('aVBob25l', AREA.title).text, 'iPhone');
  });

  // 코네에서 본 작가 이름의 모양(길이, 대소문자, 숫자·밑줄 위치)만 본뜬 가짜 이름
  const NAMES = {
    RGVtbw: 'Demo', RkFLRQ: 'FAKE', U01QTA: 'SMPL', // 패딩을 뗀 6자
    ZHVtbXk: 'dummy', bm9OYU0: 'noNaM', // 패딩을 뗀 7자
    MGR1bW15: '0dummy', RmFrZTNE: 'Fake3D', RmFrX0lk: 'Fak_Id', // 8자: 숫자·밑줄이 낀 이름
    M1NhbXBsZXM: '3Samples', U2FtcGxlczNE: 'Samples3D', dGVzdER1bW15: 'testDummy', VE9Z44GL44Gq: 'TOYかな',
  };

  test('작가 이름 모양: 패딩을 뗀 6·7자, 숫자·밑줄, 영어+일본어', () => {
    for (const [token, text] of Object.entries(NAMES)) {
      assert.equal(enc(text).replace(/=+$/, ''), token);
      assert.equal(only(`${token} 후타`).text, text, token);
      assert.equal(only(token, AREA.title).text, text, token);
    }
    assert.equal(only('a29uZQ 입니다').text, 'kone'); // kone에서 패딩을 뗀 6자
  });

  // 1.2.0이 풀지 못한 모양(이슈 #31). 역시 가짜 이름이다
  const ACRONYM_NAMES = {
    RG9udXRzVEVTVA: 'DonutsTEST', QmlnTmFtZVRTVA: 'BigNameTST', // 끝에 대문자 약어
    WFRlc3RlcnM: 'XTesters', // 앞에 대문자 약어
    bm9UQUduYW1l: 'noTAGname', // 가운데 대문자 약어
    SGnvvJpJRA: 'Hi：ID', // 전각 쌍점(U+FF1A)으로 낱말 구분
  };

  test('작가 이름 모양: 대문자 약어·전각 쌍점', () => {
    for (const [token, text] of Object.entries(ACRONYM_NAMES)) {
      assert.equal(enc(text).replace(/=+$/, ''), token);
      assert.equal(only(`글 ${token} 끝`).text, text, token);
      assert.equal(only(token, AREA.title).text, text, token);
    }
  });

  test('글자 뒤에 숫자만 붙은 이름은 숫자가 많아도 (예전처럼)', () => {
    assert.equal(only('YTEwMjAzMDQw', AREA.title).text, 'a10203040');
    assert.equal(only('dXNlcjIwMDA 작품', AREA.title).text, 'user2000'); // 패딩을 뗀 11자
  });

  test('제목 속 16자 이상은 패딩 없이도', () => {
    const token = enc('제목 속 긴 문장').replace(/=+$/, '');
    assert.ok(token.length >= 16);
    assert.equal(only(`공지 ${token}`, AREA.title).text, '제목 속 긴 문장');
  });

  test('XSS 문자열도 텍스트로 디코딩된다 (DOM에는 textContent로만 넣음)', () => {
    const m = only(enc('<img src=x onerror=alert(1)>'));
    assert.equal(m.text, '<img src=x onerror=alert(1)>');
    assert.equal(isHttpUrl(m.text), false);
  });
});

test.describe('그대로 둬야 하는 문자열', () => {
  const none = (text, opts) => assert.deepEqual(findMatches(text, opts), []);

  test('긴 영단어', () => none('internationalization'));
  test('SHA-256 Hex 해시', () => none('9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08'));
  test('패딩 없는 짧은 덩어리: 6자 미만이면 그대로', () => {
    none('SEFM 모음'); // HAL (4자)
    none('a29u', AREA.title); // kon (4자)
  });
  test('Base64가 아닌 작가 이름 모양은 그대로', () => {
    for (const s of [
      'PaperCup', 'Blueberry', 'Red Apple', 'Pencil', 'LampCG', 'notebook', 'Strawberry Jam', 'Carrot', 'red shoe',
      'paperplanes', 'snowflake', 'Marshmallow', 'Umbrella9', 'WinterGarden', 'Hedgehog', 'Pancake', 'Button',
      'Cabbage12', 'Thunderstorms', 'Yellow Basket', 'PillowX', 'LemonX', 'Biscuit', 'Pineapple', 'MorningArt',
      'Caterpillar', 'crocodile', 'KitchenDoor', 'Cloudy TEST', 'Garden Raspberry', 'SilverTurtle', 'Butterfly',
      'Mushroom', 'Elephant', 'MidnightTrain',
    ]) {
      none(s);
      none(s, AREA.title);
    }
  });
  test('패딩 없는 6~8자: 결과가 이름 같지 않으면 그대로', () => {
    for (const s of [
      'OU51UDA', // 9NuP0: 숫자 덩어리 둘
      'WmkwQzg', // Zi0C8
      'ODVyWQ', // 85rY: 앞 숫자가 글자만큼
      'cmUwMlhM', // re02XL: 숫자 뒤에 글자 둘
      'U29MRQ', // SoLE: 끝에 대문자 둘
      'eUNEMQ', // yCD1
      'DQl0T2E', // \r\ttOa: 앞에 공백 문자
    ]) {
      none(`글 ${s} 끝`);
      none(s, AREA.title);
    }
  });
  test('패딩 없는 짧은 덩어리: 대문자 약어가 낀 모양이라도 이름 같지 않으면 그대로', () => {
    for (const s of [
      'bm9KVXI', // noJUr: 4자 이상 낱말 없음
      'am9VQWZr', // joUAfk: 4자 이상 낱말 없음
      'WFlPZ3Fr', // XYOgqk: 자음 3개 연속
      'T3lwbVJE', // OypmRD: 자음 3개 연속(y 포함)
      'Vnh1Vk9r', // VxuVOk: 4자 이상 낱말 없음
      'Wk10b2k', // ZMtoi: 7자 미만
      'WE5vYW4', // XNoan: 7자 미만
      'UU5leGk', // QNexi: 7자 미만
      'TFZtYW0', // LVmam: 7자 미만
      'clM6ZlQ', // rS:fT: 반각 쌍점은 나누지 않음
    ]) {
      none(`글 ${s} 끝`);
      none(s, AREA.title);
    }
  });
  test('패딩 없는 10~15자 코드·낱말은 그대로', () => {
    for (const s of [
      'RJ01234567', 'HelloWorld', 'Chapter123', // 10자
      'ABCDEFGHIJK', 'iPhone15Pro', 'KoneDecoder', '2024Season1', // 11자
      'Season2024ab', 'userName1234', 'PlayStation5', 'MinecraftMod', // 12자
      'GalaxyS24Ultra', // 14자
    ]) {
      none(`글 ${s} 끝`);
      none(s, AREA.title);
    }
  });
  test('패딩 없는 8·12자: 결과가 깨진 글자 조합이면 그대로', () => {
    for (const s of [
      'RJ071591', 'ID806421', 'abc12345', 'Season12', 'userName', 'BJ123456', // 흔한 코드·단어 (UTF-8이 아님)
      'TnJXSUJu', // NrWIBn: 대소문자가 뒤섞인 낱말
      'S2F3Z3Ru', // Kawgtn: 자음이 4개 이어짐
      'OSDtloQx', // "9 햄1": 한글에 숫자가 섞임
      '7JKs66ml', // 쒬멥: 잘 안 쓰는 음절
      '5ZeO6Lmo', // 嗎蹨: 잘 안 쓰는 한자
      'dW1pIHl6', // "umi yz"
    ]) {
      none(`글 ${s} 끝`);
      none(s, AREA.title);
    }
  });
  test('짧은 덩어리: 정규형이 아님 (Ia==도 !로 풀리지만 실제 인코더는 IQ==를 만든다)', () => {
    none('Ia==');
    none('Ia==', AREA.title);
    none('CSa= 표');
  });
  test('짧은 덩어리: 기호만 나오는 결과 (IQ== → !)', () => none('IQ== 그리고 Ig=='));
  test('본문에 흔한 = 표현', () => {
    for (const s of ['HP=100', 'x2=y+1', 'page=2&sort=new', 'E=mc2', 'Lv3= 달성', 'Test=', 'OK==', 'ATK+=5']) none(s);
  });
  test('제목 속 RJ071591 (16자 미만, 패딩 없음)', () => none('RJ071591 작품 번역', AREA.title));
  test('제목 속 짧은 일반 단어', () => none('Test 2024 Re0', AREA.title));
  test('이미지 등 바이너리 Base64', () =>
    none('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='));
  test('코네 게시물 ID (22자)', () => none('c2ArRWdThcQlvW0oQ56j0b'));
  test('코네 목록 링크 경로', () => none('/s/somisoft/aiMym-yWvpQkf91CO9Ekeb'));
  test('제어문자가 나오는 디코딩', () => none(enc('\u0001\u0002 제어문자 포함 문장')));
  test('일반 URL', () => none('https://kone.gg/s/somisoft?p=2'));
  test('주소 경로 속 Base64 모양 조각은 /로 나누지 않는다', () => {
    for (const s of [
      'https://example.com/Rm9vTWFrZXJIRA==', 'https://example.com/a/Rm9vTWFrZXJIRA', 'example.com/Rm9vTWFrZXJIRA==',
      'www.example.com/Rm9vTWFrZXJIRA==', 'https://e.com/?q=YWJj==/x',
    ]) none(s);
  });
  test('주소의 ?, &, #, ! 뒤에 있는 Base64 모양은 주소의 일부다', () => {
    const token = enc('https://other.example/');
    for (const s of [
      `https://example.com/view?${token}`, `https://example.com/view?a=1&${token}`, `링크 https://example.com/doc#${enc('Section')} 참고`,
      `https://example.com/view?u=${token}`, `https://example.com/?검색=${token}`, 'https://mega.nz/#!SGVsbG8h!abc', `https://example.com/doc#-${token}`,
    ]) none(s);
  });
  test('-, _, = 뒤의 일반 낱말', () => {
    for (const s of ['-HelloWorld', '코네-Season12', '이름=userName', '공격력=Test', '_KoneDecoder_', '----------', 'ATK=-5', 'Test=-1', '코드=RJ071591']) {
      none(s);
      none(s, AREA.title);
    }
  });
  test('긴 Base64 덩어리를 /로 나눈 패딩 없는 짧은 조각은 보지 않는다', () => {
    for (const s of [
      'TnphWg/i/CzAz3T/h7BR6xX+X/aQ+dxqd9p4xocrZVFbesEJcqQWrlrhF3rp7sl+', // TnphWg: NzaZ로 풀릴 수 있는 6자 조각
      'U2isygHGaWADkkZFxYW7HXyMWtCEWwuU2yz/a1nmu4U', // a1nmu4U (7자)
      'TGNpYg/wmqqQ4qfHLxYuL0Mf+wzbTqfb7G29MOVaP0e', // TGNpYg (6자)
    ]) none(s);
  });
  test('/로 이은 일반 낱말·수식', () => {
    for (const s of ['말딸/MMD', '[후원/말딸/MMD]', 'HP=100/200', 'x==/y', 'a=b/c', 'Season12/RJ01235295']) {
      none(s);
      none(s, AREA.title);
    }
  });
  test('빈 문자열', () => none(''));
});

test.describe('짧은 Base64 끄기 (allowShort: false)', () => {
  const noShort = { ...AREA.body, allowShort: false };
  test('16자 미만은 패딩이 있어도 없어도 그대로', () => {
    assert.deepEqual(findMatches('판매처 Qw== 메모 7ZWcIQ== 7ZWc6riA', noShort), []);
    assert.deepEqual(findMatches('[번역] Qw==', { ...AREA.title, allowShort: false }), []);
  });
  test('16자 이상은 그대로 푼다', () => {
    assert.equal(only('7JWI64WV7ZWY7IS47JqU', noShort).text, '안녕하세요');
  });
});

test.describe('부분 함수', () => {
  test('isCandidate: 길이 % 4 === 1 은 제외', () => {
    assert.equal(isCandidate('ABCDEabcde12345678901'), false); // 21자
  });

  test('tryDecode: 공백뿐인 결과는 null', () => {
    assert.equal(tryDecode(enc('     ')), null);
  });

  test('isHttpUrl', () => {
    assert.equal(isHttpUrl('https://example.com'), true);
    assert.equal(isHttpUrl('http://example.com/a b'), false);
    assert.equal(isHttpUrl('javascript:alert(1)'), false);
    assert.equal(isHttpUrl('ftp://example.com'), false);
    assert.equal(isHttpUrl('see https://example.com'), false);
  });

  test('디코딩 결과가 javascript: 스킴이면 링크 아님', () => {
    const m = only(enc('javascript:alert(1)'));
    assert.equal(isHttpUrl(m.text), false);
  });
});

test.describe('16~23자 덩어리의 깨진 글자 결과 (isNoisy)', () => {
  const none = (text, opts) => assert.deepEqual(findMatches(text, opts), []);

  test('무작위 영숫자가 우연히 UTF-8이 된 결과는 그대로', () => {
    for (const s of [
      'RV5bQlnEv9Sfe2FV', // E^[BYĿԟ{aU: 라틴 확장·키릴
      'TCBOQ2400pc9DTV1', // 가운데 CR
      'cm3VuCnYgAozW0hP', // 아르메니아·아랍 서식 문자
      'bUZvS1ErzIdtQzYw', // 결합 부호
      'VitrRSRcX1DRpDTthLNd', // 20자: 키릴과 잘 안 쓰는 한글 음절(턳)
      'KlNzOVw0Q3h3Ykl7', // *Ss9\4CxwbI{: 보통 글에 없는 기호
      'YHRSRG9hN2zPpSRJ', // 백틱
      'V05FK+OXulxNKCNJ', // 확장 한자 A(㗺)
    ]) {
      none(`글 ${s} 끝`);
      none(s, AREA.title);
    }
  });

  test('정상 글은 계속 푼다: 한자(GB2312에만 있는 凳), 이모지, 라틴-1, 원문자, 물결표', () => {
    for (const text of ['小木凳子', '😀 이모지', 'café au lait', '①② 링크', '감사해요~']) {
      const token = enc(text);
      assert.ok(token.length >= 16 && token.length < 24, `${text}: ${token.length}자`);
      assert.equal(only(`글 ${token} 끝`).text, text);
    }
  });

  test('24자 이상은 검사하지 않는다 (키릴 문장도 푼다)', () => {
    const token = enc('Привет мир');
    assert.ok(token.length >= 24);
    assert.equal(only(token).text, 'Привет мир');
  });
});

test.describe('줄바꿈으로 나뉜 긴 Base64', () => {
  const SENTENCE = '오늘은 날씨가 좋아서 공원에 산책을 다녀왔습니다. 정말 즐거운 하루였어요!';
  const wrap = (token, width, sep = '\n') => token.match(new RegExp(`.{1,${width}}`, 'g')).join(sep);

  test('76자마다 줄을 바꾼 문장(base64 명령의 기본 모양)을 통째로 푼다', () => {
    const token = enc(SENTENCE);
    const text = wrap(token, 76);
    const m = only(text);
    assert.equal(m.text, SENTENCE);
    assert.equal(m.original, text);
    assert.equal(m.start, 0);
    assert.equal(m.end, text.length);
  });

  test('64자 줄(PEM 모양), 끝 줄바꿈, CRLF, 앞뒤 글도 받는다', () => {
    const token = enc(SENTENCE);
    assert.equal(only(`${wrap(token, 64)}\n`).text, SENTENCE);
    assert.equal(only(wrap(token, 64, '\r\n')).text, SENTENCE);
    const text = `원문:\n${wrap(token, 76)}\n끝`;
    const m = only(text);
    assert.equal(m.text, SENTENCE);
    assert.equal(text.slice(m.start, m.end), wrap(token, 76));
  });

  test('여러 번 인코딩한 것도 끝까지 푼다', () => {
    const m = only(wrap(enc(enc(SENTENCE)), 76));
    assert.equal(m.text, SENTENCE);
    assert.equal(m.depth, 2);
  });

  test('앞뒤의 다른 Base64 문장과 순서대로 나온다', () => {
    const text = `${enc('첫 번째 문장입니다')}\n\n${wrap(enc(SENTENCE), 76)}\n\n${enc('마지막 문장입니다')}`;
    const ms = findMatches(text);
    assert.deepEqual(
      ms.map((m) => m.text),
      ['첫 번째 문장입니다', SENTENCE, '마지막 문장입니다'],
    );
    for (const m of ms) assert.equal(text.slice(m.start, m.end), m.original);
  });

  test('줄 너비가 고르지 않으면 이어 붙이지 않는다', () => {
    const token = enc(SENTENCE);
    const uneven = `${token.slice(0, 60)}\n${token.slice(60, 136)}\n${token.slice(136)}`;
    assert.deepEqual(findMatches(uneven), []);
  });

  test('띄어쓰기로만 나뉜 덩어리는 이어 붙이지 않는다', () => {
    assert.deepEqual(findMatches(wrap(enc(SENTENCE), 76, ' ')), []);
  });

  // PR #23 검토: 16자 이상·4의 배수 줄을 받으면 줄마다 따로 쓴 문장이 한 덩어리로 합쳐졌다.
  test('줄마다 따로 쓴 Base64 문장은 합치지 않는다', () => {
    const cases = [
      ['aHR0cHM6Ly9rb25lLmdnL3MvYWJj\n66eB7YGs', ['https://kone.gg/s/abc', '링크']],
      ['6rCA64KY64uk652866eI67CU\n7IKs7JWE7J6Q', ['가나다라마바', '사아자']],
    ];
    for (const [text, expected] of cases) {
      const ms = findMatches(text);
      assert.deepEqual(ms.map((m) => m.text), expected, text);
      for (const m of ms) assert.equal(text.slice(m.start, m.end), m.original);
    }
  });

  test('64자보다 좁은 줄은 너비가 같아도 이어 붙이지 않는다', () => {
    // 60자 줄: 4의 배수이고 너비도 고르지만 실제 인코더의 너비가 아니다.
    // (패딩이 붙은 마지막 줄처럼 줄 하나가 따로 풀리는 것은 상관없다.)
    const ms = findMatches(wrap(enc(SENTENCE), 60));
    assert.ok(ms.every((m) => !m.original.includes('\n') && m.text !== SENTENCE));
  });

  test('64자 이상이어도 모든 줄이 각자 풀리면 줄마다 따로 푼다', () => {
    // 한글 16자 = 48바이트 = 64자. 줄마다 따로 인코딩해 같은 너비로 맞춘 경우.
    const a = '가나다라마바사아자차카타파하가나';
    const b = '하파타카차자아사바마라다나가하파';
    const text = `${enc(a)}\n${enc(b)}`;
    assert.equal(enc(a).length, 64);
    assert.deepEqual(findMatches(text).map((m) => m.text), [a, b]);
  });
});

// 이슈 #26: 코네는 여러 줄 Base64를 줄마다 다른 노드(본문 <p>, 댓글 텍스트 노드)로 그린다.
// DOM 없이 "줄 목록 → 이어 붙인 결과 구간" 단계를 본다. 규칙은 findWrapped(PR #23)와 같다.
test.describe('여러 노드에 나뉜 줄 잇기 (findJoined)', () => {
  /** 76자 줄 4개. 첫 줄과 마지막 줄만 혼자 풀리고 가운데 두 줄은 혼자 풀리지 않는다. */
  const EXAMPLE = [
    '7J20IOuMk+q4gOydgCDspITrsJTqv4jrkJwg6ri0IEJhc2U2NCDtmZXsnbjsmqnsnoXri4jri6Qu',
    'IOyXrOufrCDspITroZwg64KY64mcIOuNqeyWtOumrOulvCDtlZjrgpjroZwg7J207Ja0IOu2meyX',
    'rCDtkoAg7IiYIOyeiOuKlOyngCDrtIXri4jri6QuIOqwgOyatOuNsCDspITsnYAg7Zi87J6Q7ISc',
    'IO2SgOumrOyngCDslYrsirXri4jri6QuIOyEseqzteyeheuLiOuLpC4=',
  ];
  const EXAMPLE_TEXT =
    '이 댓글은 줄바꿈된 긴 Base64 확인용입니다. 여러 줄로 나뉜 덩어리를 하나로 이어 붙여 풀 수 있는지 봅니다. 가운데 줄은 혼자서 풀리지 않습니다. 성공입니다.';
  /** 기존 fixture #c-multi의 원문. 76자 줄이 한글 글자 중간에서 끊겨 어느 줄도 혼자 풀리지 않는다. */
  const MULTI = [
    '7J20IOuMk+q4gOydgCDspITrsJTqv4jrkJwg6ri0IEJhc2U2NCDsmIjsi5zsnoXri4jri6QuIOuM',
    'k+q4gCDsubjsl5Ag67aZ7JesIOuEo+ycvOuptCDsnbztnZTsl6zshK8g6riA7J6Q66eI64ukIOyk',
    'hOydtCDrsJTrgIzslrQg7Jes65+sIOykhOuhnCDrs7TsnoXri4jri6Qu',
  ];
  const MULTI_TEXT =
    '이 댓글은 줄바꿈된 긴 Base64 예시입니다. 댓글 칸에 붙여 넣으면 일흔여섯 글자마다 줄이 바뀌어 여러 줄로 보입니다.';
  const SENTENCE = '오늘은 날씨가 좋아서 공원에 산책을 다녀왔습니다. 정말 즐거운 하루였어요!';
  const lines = (token, width) => token.match(new RegExp(`.{1,${width}}`, 'g'));
  const one = (input) => {
    const ms = findJoined(input);
    assert.equal(ms.length, 1, `한 구간을 기대했지만 ${ms.length}개: ${JSON.stringify(ms)}`);
    return ms[0];
  };

  test('예시 원문(76자 줄 4개, 첫 줄·마지막 줄만 혼자 풀림)을 한 구간으로 푼다', () => {
    // 전제: 첫 줄과 마지막 줄만 혼자 풀린다
    assert.deepEqual(
      EXAMPLE.map((l) => decodeDeep(l) !== null),
      [true, false, false, true],
    );
    const m = one(EXAMPLE);
    const joined = EXAMPLE.join('\n');
    assert.equal(m.text, EXAMPLE_TEXT);
    assert.equal(m.depth, 1);
    assert.equal(m.original, joined);
    assert.equal(m.start, 0);
    assert.equal(m.end, joined.length);
  });

  test('아무 줄도 혼자 풀리지 않는 76자 줄(#c-multi 원문)도 한 구간으로 푼다', () => {
    assert.ok(MULTI.every((l) => decodeDeep(l) === null));
    assert.equal(one(MULTI).text, MULTI_TEXT);
  });

  test('2줄짜리(76자 + 40자, 두 줄 모두 혼자서는 안 풀림)도 한 구간으로 푼다', () => {
    // 넓은 줄이 하나뿐인 경우. 예시 문장을 Base64로 만들어 76자마다 나눈 것이다.
    const TWO_TEXT = '두 줄로 나뉘는 조금 짧은 문장입니다. 이 정도 길이는 흔합니다.';
    const TWO = [
      '65GQIOykhOuhnCDrgpjriZjripQg7KGw6riIIOynp+ydgCDrrLjsnqXsnoXri4jri6QuIOydtCDs',
      'oJXrj4Qg6ri47J2064qUIO2dlO2VqeuLiOuLpC4=',
    ];
    assert.deepEqual(TWO, lines(enc(TWO_TEXT), 76));
    assert.deepEqual(TWO.map((l) => l.length), [76, 40]);
    assert.ok(TWO.every((l) => decodeDeep(l) === null));
    const m = one(TWO);
    const joined = TWO.join('\n');
    assert.equal(m.text, TWO_TEXT);
    assert.equal(m.depth, 1);
    assert.equal(m.original, joined);
    assert.equal(m.start, 0);
    assert.equal(m.end, joined.length);
  });

  test('64자 줄도 한 구간으로 푼다', () => {
    const ls = lines(enc(SENTENCE), 64);
    assert.equal(ls[0].length, 64);
    const m = one(ls);
    assert.equal(m.text, SENTENCE);
    assert.equal(m.original, ls.join('\n'));
  });

  test('첫 줄 앞의 글, 마지막 줄 뒤의 글은 구간 밖으로 둔다', () => {
    const before = ['원문: ' + EXAMPLE[0], ...EXAMPLE.slice(1)];
    const m1 = one(before);
    assert.equal(m1.text, EXAMPLE_TEXT);
    assert.equal(m1.start, '원문: '.length);
    assert.equal(before.join('\n').slice(m1.start, m1.end), EXAMPLE.join('\n'));

    const after = [...EXAMPLE.slice(0, -1), EXAMPLE[3] + ' 끝'];
    const m2 = one(after);
    assert.equal(m2.text, EXAMPLE_TEXT);
    assert.equal(after.join('\n').slice(m2.start, m2.end), EXAMPLE.join('\n'));

    // 댓글처럼 앞뒤 글이 다른 줄(노드)이어도 같다
    const around = ['긴 글 올립니다', ...EXAMPLE, '끝'];
    const m3 = one(around);
    assert.equal(m3.text, EXAMPLE_TEXT);
    assert.equal(around.join('\n').slice(m3.start, m3.end), EXAMPLE.join('\n'));
  });

  test('여러 번 인코딩한 것을 이으면 끝까지 푼다', () => {
    const m = one(lines(enc(enc(SENTENCE)), 76));
    assert.equal(m.text, SENTENCE);
    assert.equal(m.depth, 2);
  });

  test('줄마다 따로 쓴 Base64 문장(각자 풀림)은 잇지 않는다', () => {
    const a = '가나다라마바사아자차카타파하가나';
    const b = '하파타카차자아사바마라다나가하파';
    assert.deepEqual(findJoined([enc(a), enc(b)]), []);
    assert.deepEqual(findJoined([enc(a), enc(b), enc(a)]), []);
  });

  test('64자보다 좁은 줄은 잇지 않는다', () => {
    assert.deepEqual(findJoined(lines(enc(SENTENCE), 60)), []);
    assert.deepEqual(findJoined(lines(enc(SENTENCE), 48)), []);
  });

  test('너비가 고르지 않은 줄은 잇지 않는다', () => {
    const token = EXAMPLE.join('');
    assert.deepEqual(findJoined([token.slice(0, 76), token.slice(76, 148), token.slice(148)]), []);
    assert.deepEqual(findJoined([token.slice(0, 64), token.slice(64, 140), token.slice(140)]), []);
  });

  test('빈 줄이 끼면 끊긴다', () => {
    const ms = findJoined([EXAMPLE[0], EXAMPLE[1], '', EXAMPLE[2], EXAMPLE[3]]);
    assert.ok(ms.every((m) => m.text !== EXAMPLE_TEXT && !m.original.includes('\n\n')), JSON.stringify(ms));
    assert.deepEqual(findJoined([MULTI[0], '', MULTI[1], MULTI[2]]), []);
  });

  test('줄바꿈이 없거나 빈 입력은 빈 목록', () => {
    assert.deepEqual(findJoined([]), []);
    assert.deepEqual(findJoined(''), []);
    assert.deepEqual(findJoined([EXAMPLE.join('')]), []);
  });
});

// v1.2.1까지: 패딩 없이 끝난 긴 Base64 바로 다음 줄의 낱말(PW, by, OK)이 마지막 줄로 붙어 링크가 망가졌고,
// 76자마다 줄을 바꾼 영문 주소는 줄마다 따로 풀려 앞부분만 링크가 됐다.
test.describe('줄바꿈된 Base64의 마지막 줄 판정과 긴 주소', () => {
  const wrap = (token, width) => token.match(new RegExp(`.{1,${width}}`, 'g')).join('\n');
  const texts = (text, opts) => findMatches(text, opts).map((m) => m.text);
  /** 48바이트 = 64자, 57바이트 = 76자(패딩 없음) */
  const URL48 = 'https://files.example/d/AbCdEfGhIjKlMnOpQrStUvWx';
  const URL57 = 'https://files.example/d/AbCdEfGhIjKlMnOpQrStUvWxYz0123456';
  const URL60 = 'https://files.example/d/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
  const LONG_URL = 'https://files.example/archive/2026/some-very-long-resource-name/download?token=abcdef123456';
  /** 114바이트 = 76자 두 줄(패딩 없음). 첫 줄만으로는 한글이 중간에서 끊긴다. */
  const FULL = '오늘은 날씨가 좋아서 공원에 산책을 다녀왔습니다! 정말 즐거운 하루였어요! 산책길!';

  test('전제: 시험 문장의 길이', () => {
    assert.deepEqual([URL48, URL57, URL60].map((u) => enc(u).length), [64, 76, 80]);
    assert.deepEqual(wrap(enc(FULL), 76).split('\n').map((l) => l.length), [76, 76]);
    assert.ok(LONG_URL.length > 57);
  });

  test('다음 줄의 낱말을 링크에 붙이지 않고 본문에 남긴다', () => {
    for (const url of [URL48, URL57, URL60]) {
      for (const tail of ['PW: 1234', 'by 작가명', 'by me', 'ID: abc', 'KEY: x', 'file: a.zip', 'OK', 'Thanks']) {
        const text = `${enc(url)}\n${tail}`;
        const m = only(text);
        assert.equal(m.text, url, tail);
        assert.equal(text.slice(m.end), `\n${tail}`);
        assert.deepEqual(findJoined([enc(url), tail]), [], `findJoined ${tail}`);
      }
    }
  });

  test('줄바꿈된 Base64 뒤의 낱말은 떼고 앞의 줄만 잇는다', () => {
    const wrapped = wrap(enc(FULL), 76);
    for (const tail of ['PW: 1234', 'by me', 'file: a.zip', 'OK', 'Done']) {
      const text = `${wrapped}\n${tail}`;
      const m = only(text);
      assert.equal(m.text, FULL, tail);
      assert.equal(m.original, wrapped);
      assert.deepEqual(findJoined(text).map((j) => j.original), [wrapped], `findJoined ${tail}`);
    }
  });

  test('짧은 토큰을 꺼도 다음 줄에 따로 쓴 짧은 Base64를 링크에 붙이지 않는다', () => {
    const text = `${enc(URL48)}\n${enc('번역본')}`;
    assert.deepEqual(texts(text), [URL48, '번역본']);
    assert.deepEqual(texts(text, { ...AREA.body, allowShort: false }), [URL48]);
  });

  test('76자·64자마다 줄을 바꾼 긴 영문 주소를 한 주소로 푼다', () => {
    for (const width of [76, 64]) {
      const text = wrap(enc(LONG_URL), width);
      const m = only(text);
      assert.equal(m.text, LONG_URL);
      assert.equal(m.original, text);
      assert.ok(isHttpUrl(m.text));
      assert.equal(findJoined(text.split('\n')).length, 1);
      assert.equal(only(`${text}\nPW: 1234`).text, LONG_URL);
    }
  });

  test('주소 다음 줄에 따로 쓴 Base64는 주소에 붙이지 않는다', () => {
    const other = 'https://mirror.example/f/1234567890';
    for (const url of [URL48, URL57]) {
      for (const next of [other, '비밀번호는 코네입니다', '1234', 'password1', 'pass word is here ok']) {
        assert.deepEqual(texts(`${enc(url)}\n${enc(next)}`), [url, next], next);
      }
    }
  });

  test('줄바꿈된 주소의 짧은 마지막 줄이 주소의 나머지로 보이면 잇는다', () => {
    for (const [url, width] of [[URL57, 76], [`${URL57}${'a'.repeat(57)}`, 76], [URL48, 64]]) {
      for (const tail of ['/file', '?dl=1', '#abCD12', '&b=2', 'F', 'u', 'xy', '/abc\n']) {
        const token = wrap(enc(`${url}${tail}`), width);
        assert.ok(token.split('\n').at(-1).length < 16);
        const m = only(token);
        assert.equal(m.text, `${url}${tail.trim()}`, tail);
        assert.equal(m.original, token);
      }
      // 비밀번호와 구별할 수 없는 것은 따로 푼다
      for (const next of ['abcd', 'file', 'eAqAy1', '국룰', 'pw=ab']) {
        assert.deepEqual(texts(`${wrap(enc(url), width)}\n${enc(next)}`), [url, next], next);
      }
      assert.deepEqual(texts(`${wrap(enc(url), width)}\n${enc(enc('OK'))}`), [url, 'OK']); // 두 번 인코딩한 것
    }
  });

  test('글에 섞인 주소가 줄 경계에 걸치면 이어서 푼다', () => {
    const drive = 'https://drive.example/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/view?usp=sharing\n비번: 1234';
    const mega = 'https://mega.example/file/abcdefgh#1234567890abcdefghijklmnopq 비번은 국룰입니다';
    const intro = `Download here: ${LONG_URL} and the archive password is 1234`;
    for (const [text, width] of [[drive, 76], [mega, 76], [intro, 76], [intro, 64]]) {
      const token = wrap(enc(text), width);
      assert.ok(token.split('\n').every((l) => decodeDeep(l)), text); // 줄마다 따로도 풀리는 글이어야 시험이 된다
      const m = only(token);
      assert.equal(m.text, text);
      assert.equal(m.original, token);
    }
  });

  test('여러 주소를 적은 글에서 둘째 줄이 우연히 새 주소로 시작해도 이어서 푼다', () => {
    const lead = `1편 ${'가'.repeat(9)} https://a.example/01xxx\n`; // 57바이트라 다음 주소가 둘째 줄의 맨 앞에 온다
    assert.equal(Buffer.byteLength(lead), 57);
    const text = `${lead}${URL60}Yz0123456789abc\n${URL60} 비번 1234`;
    for (const t of [text, text.replace('xxx', 'xxxx')]) { // 뒤의 것은 줄바꿈까지 둘째 줄에 온다
      const token = wrap(enc(t), 76);
      assert.ok(token.split('\n').every((l) => decodeDeep(l)));
      assert.equal(only(token).text, t);
    }
    // 줄마다 따로 쓴 주소는 끝에 줄바꿈이 들어 있어도 나눈다
    const lines = [`${URL57.slice(0, 56)}\n`, `${URL57.slice(0, 55)}x\n`, `${URL57.slice(0, 55)}y\n`];
    assert.deepEqual(texts(lines.map(enc).join('\n')), lines.map((l) => l.trim()));
  });

  test('딱 한 줄 길이로 끝난 주소 다음 줄에 따로 쓴 글은 붙이지 않는다', () => {
    const slash = (url) => `${url.slice(0, -1)}/`;
    const long = `${URL57}${'a'.repeat(57)}`; // 두 줄로 나뉜다
    for (const url of [URL48, URL57, slash(URL48), slash(URL57), long, slash(long)]) {
      const token = url.length === 48 ? enc(url) : wrap(enc(url), 76);
      for (const next of ['password: 123456', 'PW:123456789012', 'pw=123456789012', '비밀번호: 1234', '비밀번호는 abcdefgh12345678', '두 번째 https://mirror.example/f/1']) {
        assert.deepEqual(texts(`${token}\n${enc(next)}`), [url, next], `${url} ${next}`);
      }
    }
  });

  test('주소가 줄 경계에 걸친 글은 마지막 줄이 짧아도 끝까지 푼다', () => {
    const text = `Download here: ${LONG_URL} pass 1234`;
    const token = wrap(enc(text), 76);
    assert.equal(token.split('\n').at(-1), 'MzQ=');
    assert.equal(only(token).text, text);
  });

  test('줄바꿈된 Base64 바로 앞줄에 너비가 다른 Base64가 있으면 따로 푼다', () => {
    const URL51 = `${URL48}Yz0`;
    const wrapped = wrap(enc('두 줄로 나뉘는 조금 짧은 문장입니다. 이 정도 길이는 흔합니다.'), 76);
    const lead = enc(URL51);
    assert.equal(lead.length, 68);
    for (const text of [`${lead}\n${wrapped}`, `${lead}\r\n  ${wrapped}\nPW: 1234`, `${lead}\n${lead}\n${wrapped}`]) {
      const ms = findMatches(text);
      assert.deepEqual(ms.map((m) => m.text).filter((x) => x !== URL51), ['두 줄로 나뉘는 조금 짧은 문장입니다. 이 정도 길이는 흔합니다.'], text);
      assert.equal(ms[0].text, URL51);
      for (const m of ms) assert.equal(text.slice(m.start, m.end), m.original);
    }
    assert.deepEqual(findJoined([lead, ...wrapped.split('\n')]).map((m) => m.original), [wrapped]);
  });

  test('줄바꿈된 긴 주소 다음 줄에 따로 쓴 Base64가 있어도 주소가 잘리지 않는다', () => {
    const long = `https://files.example/${'abcdefghi/'.repeat(9)}wx`;
    assert.equal(enc(long).length, 152);
    for (const next of ['1234', 'https://mirror.example', 'password1']) {
      assert.deepEqual(texts(`${wrap(enc(long), 76)}\n${enc(next)}`), [long, next], next);
    }
  });

  test('줄바꿈된 중첩 Base64 다음 줄에 따로 쓴 Base64가 있어도 끝까지 풀린다', () => {
    const inner = 'ab가나다라마바사아자차카타파하가나다라마바사아자c'; // 줄이 나뉘는 36바이트에서 한글이 끊긴다
    assert.equal(enc(enc(inner)).length, 128);
    assert.deepEqual(texts(`${wrap(enc(enc(inner)), 64)}\n${enc('password')}`), [inner, 'password']);
  });

  test('줄바꿈된 영문의 짧은 마지막 줄은 계속 잇는다', () => {
    // 마지막 줄 4자(3바이트)는 혼자서는 풀리지 않지만 실제 인코더가 만든 모양이다
    const text = `${'Plain English text that is wrapped by the base64 tool ok '.slice(0, 57)}end`;
    const token = wrap(enc(text), 76);
    assert.equal(token.split('\n')[1].length, 4);
    assert.equal(only(token).text, text);
  });
});

test('splitLinks: 글에 섞인 주소만 나누고, 이어 붙이면 원래 글이다', () => {
  const cases = [
    ['주소 https://kio.ac/c/abc\nPW: 1234', ['https://kio.ac/c/abc']],
    ['https://a.example/1\r\nhttps://b.example/2', ['https://a.example/1', 'https://b.example/2']],
    ['https://a.example/1,https://b.example/2|HTTP://c.example/3', ['https://a.example/1', 'https://b.example/2', 'HTTP://c.example/3']],
    // 뒤에 붙은 문장 부호와 짝이 없는 괄호는 뺀다
    ['여기(https://a.example/1). 끝', ['https://a.example/1']],
    ['위키 https://a.example/w/A_(b), 참고', ['https://a.example/w/A_(b)']],
    ['「https://a.example/1」 "https://a.example/2"', ['https://a.example/1', 'https://a.example/2']],
    // 주소의 일부인 기호는 남긴다
    ['키 https://mega.nz/file/AbCdEfGh#a-b_c- 암호 1', ['https://mega.nz/file/AbCdEfGh#a-b_c-']],
    ['https://a.example/s?a=1,2&b=3 비번', ['https://a.example/s?a=1,2&b=3']],
    // 영문·숫자 바로 뒤에 붙은 한글은 글이고, 구분 기호 뒤의 한글은 주소다
    ['https://a.example/abc비번1234', ['https://a.example/abc']],
    ['문서 https://a.example/w/한글문서 참고', ['https://a.example/w/한글문서']],
    ['(https://a.example/1)에서 받고 (https://b.example)은 예비', ['https://a.example/1', 'https://b.example']],
    // 붙여 적은 주소들. 주소 안에 든 주소는 나누지 않는다
    ['https://a.example/x비번https://b.example/y', ['https://a.example/x', 'https://b.example/y']],
    ["(https://a.example/p),(https://b.example) 'https://c.example','https://d.example'", ['https://a.example/p', 'https://b.example', 'https://c.example', 'https://d.example']],
    ['보관 https://web.example/2024/https://a.example/1', ['https://web.example/2024/https://a.example/1']],
    // 주소가 아닌 것
    ['그냥 글입니다', []],
    ['https:// 다음에 xhttps://a.example/1 javascript:alert(1)', []],
  ];
  for (const [text, urls] of cases) {
    const parts = splitLinks(text);
    assert.equal(parts.map((p) => p.text).join(''), text);
    assert.deepEqual(parts.filter((p) => p.link).map((p) => p.text), urls, text);
  }
});

test('isOneLink: 글 전체가 주소 하나일 때만 참이다', () => {
  for (const text of ['https://a.example/1', ' https://a.example/1\n', 'HTTP://a.example', 'https://a.example/w/한글문서', 'https://a.example/w/A_(b)', 'https://mega.nz/file/AbCdEfGh#a-b_c-']) {
    assert.equal(isOneLink(text), true, text);
  }
  for (const text of [
    'https://a.example/1비번1234', 'https://a.example/1,https://b.example/2', 'https://a.example/1|pw1234', 'https://a.example/1.', 'https://a.example/1)',
    'https://a.example/1 PW', '주소 https://a.example/1', 'javascript:alert(1)', '',
  ]) {
    assert.equal(isOneLink(text), false, text);
  }
});
