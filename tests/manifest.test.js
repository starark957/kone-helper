const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const linkCheck = require('../src/lib/link-check.js');

const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

test('Manifest V3, 권한은 storage, 우클릭 메뉴와 링크를 확인할 사이트뿐', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['storage', 'contextMenus']); // contextMenus는 경고가 없는 권한이다
  // 이 목록이 늘면 갱신할 때 기존 사용자의 확장이 새 권한을 수락할 때까지 꺼진다
  assert.equal(manifest.optional_permissions, undefined);
  assert.equal(manifest.optional_host_permissions, undefined);
  assert.deepEqual(manifest.host_permissions, ['https://kio.ac/*', 'https://mypikpak.com/*', 'https://www.terabox.com/*']);
  assert.deepEqual(manifest.host_permissions, linkCheck.ORIGINS);
  assert.deepEqual(manifest.background, { service_worker: 'src/background.js' });
});

test('서비스 워커가 불러오는 파일이 모두 있다', () => {
  const file = path.join(root, manifest.background.service_worker);
  const imports = [...fs.readFileSync(file, 'utf8').match(/importScripts\(([^)]*)\)/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(imports.length > 0);
  for (const f of imports) assert.ok(fs.existsSync(path.join(path.dirname(file), f)), `없는 파일: ${f}`);
});

test('콘텐츠 스크립트는 kone.gg에만 주입', () => {
  for (const cs of manifest.content_scripts) {
    assert.deepEqual(cs.matches, ['https://kone.gg/*']);
  }
});

test('페이지의 실행 환경에서 도는 스크립트는 글 목록 응답을 넘기는 것 하나뿐이다', () => {
  const main = manifest.content_scripts.filter((cs) => cs.world === 'MAIN');
  assert.deepEqual(main.map((cs) => cs.js), [['src/page/list-data.js']]);
  assert.equal(main[0].run_at, 'document_start'); // 페이지가 fetch를 쓰거나 HTML에 든 응답을 지우기 전에 시작한다
});

test('manifest가 가리키는 파일이 모두 있다', () => {
  const files = [
    ...manifest.content_scripts.flatMap((cs) => [...(cs.js || []), ...(cs.css || [])]),
    manifest.action.default_popup,
    manifest.background.service_worker,
    ...(manifest.options_ui ? [manifest.options_ui.page] : []),
    ...Object.values(manifest.icons || {}),
    ...Object.values(manifest.action.default_icon || {}),
  ];
  for (const f of files) {
    assert.ok(fs.existsSync(path.join(root, f)), `없는 파일: ${f}`);
  }
});

test('테스트 페이지와 스토어 이미지 페이지는 콘텐츠 스크립트를 manifest와 같은 순서로 모두 불러온다', () => {
  const expected = manifest.content_scripts.flatMap((cs) => cs.js);
  for (const name of ['tests/fixtures/kone-post.html', 'tests/fixtures/kone-list.html', 'tests/fixtures/stress.html', 'store/shots.html']) {
    const html = fs.readFileSync(path.join(root, name), 'utf8');
    const loaded = [...html.matchAll(/<script src="(?:\.\.\/)+([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(loaded, expected, name);
  }
});

test('아이콘: 16·32·48·128px PNG가 실제 그 크기다', () => {
  assert.deepEqual(Object.keys(manifest.icons).sort(), ['128', '16', '32', '48']);
  for (const [size, file] of Object.entries(manifest.icons)) {
    const png = fs.readFileSync(path.join(root, file));
    assert.equal(png.subarray(1, 4).toString(), 'PNG', file);
    assert.equal(png.readUInt32BE(16), Number(size), `${file} 너비`);
    assert.equal(png.readUInt32BE(20), Number(size), `${file} 높이`);
  }
});

test('manifest와 package.json의 버전이 같다', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(manifest.version, pkg.version);
});

test('팝업, 설정 페이지, 우클릭 메뉴의 이름이 manifest의 이름과 같다', () => {
  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  const popup = read('src/popup/popup.html');
  assert.equal(manifest.action.default_title, manifest.name);
  assert.equal(popup.match(/<title>(.*?)<\/title>/)[1], manifest.name);
  assert.equal(popup.match(/<h1>(.*?)<\/h1>/)[1], manifest.name);
  const options = read(manifest.options_ui.page);
  assert.equal(options.match(/<title>(.*?)<\/title>/)[1], `${manifest.name} 설정`);
  assert.equal(options.match(/<h1>(.*?)<\/h1>/)[1], manifest.name);
  assert.equal(read('src/content/user-menu.js').match(/el\('div', 'head', '(.*?)'\)/)[1], manifest.name);
});

test('browser-api.js가 콘텐츠 스크립트 중 가장 먼저 로드된다', () => {
  // 같은 실행 환경(ISOLATED)을 함께 쓰므로, 먼저 실행되는 묶음이 불러온 것을 다음 묶음이 이어서 쓴다
  const isolated = manifest.content_scripts.filter((c) => c.world !== 'MAIN');
  assert.deepEqual(isolated.map((cs) => cs.run_at), ['document_start', 'document_idle']);
  const files = isolated.flatMap((cs) => cs.js);
  assert.equal(files[0], 'src/lib/browser-api.js');
  assert.equal(files.at(-1), 'src/content/content.js');
  assert.equal(new Set(files).size, files.length, '두 번 불러오는 파일이 없다');
});

test('화면 너비는 페이지를 그리기 전에 정하도록 document_start에서 설정을 읽는다', () => {
  const early = manifest.content_scripts.find((c) => c.world !== 'MAIN' && c.run_at === 'document_start');
  assert.deepEqual(early.js, ['src/lib/browser-api.js', 'src/lib/settings.js', 'src/content/layout.js']);
});
