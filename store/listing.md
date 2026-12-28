# Chrome 웹 스토어 등록 자료 (1.5.0)

개발자 대시보드(https://chrome.google.com/webstore/devconsole)의 각 칸에 그대로 붙여 넣을 내용입니다.
이미지는 `node scripts/store-shots.js`로 다시 만들 수 있습니다(`store/images/`).

## 1. 패키지

- 스토어 업로드와 심사 제출은 Release를 게시하면 Actions(`.github/workflows/store.yml`)가 자동으로 합니다.
- 직접 올릴 때의 파일: `dist/kone-base64-decoder-1.5.0.zip` (`npm run pack`으로 생성)

## 2. 스토어 등록정보 (Store listing)

**이름** (manifest에서 자동): Kone Helper

**요약** (manifest의 description에서 자동, 132자 이하):

> 코네(kone.gg)를 더 편하게 쓰도록 여러 기능을 더하는 비공식 확장 프로그램입니다. 글 목록 자동 새로고침, 사용자 차단과 메모, Base64 자동 디코딩, 링크 만료 표시를 지원합니다.

**설명**:

- 지원 사이트 이름을 늘어놓지 않습니다. 1.4.0이 사이트 8개를 적었다가 키워드 스팸으로 거부되었습니다([스토어 기준](https://developer.chrome.com/docs/webstore/program-policies/spam-faq)은 5개까지). 전체 목록은 README에 둡니다.

```
코네(kone.gg)를 더 편하게 쓰도록 여러 기능을 더하는 확장 프로그램입니다. 설치하면 코네 페이지에서 바로 동작하고, 자동 새로고침, 디코딩, 링크 확인은 설정에서 따로 끌 수 있습니다.

■ 글 목록 자동 새로고침
· 게시판이나 검색 결과의 첫 페이지를 열어 두면 새 글이 목록 위에 저절로 나타납니다.
· 어디까지가 새 글인지 빨간 선으로 알려 줍니다.
· 확인 주기는 5초부터 5분까지 고를 수 있습니다(기본 30초). 다른 탭을 보는 동안에는 쉽니다.

■ 사용자 차단과 메모
· 닉네임을 우클릭해 차단하거나 한 줄 메모를 적습니다.
· 차단한 사용자의 글과 댓글은 가려집니다. 가렸다는 표시까지 없앨 수도 있습니다.
· 메모는 닉네임 옆에 보이고, 메모마다 색을 고를 수 있습니다.
· 사용자 ID로 기억해서 상대가 닉네임을 바꿔도 유지됩니다. 공지처럼 ID를 읽지 못하는 글에서는 닉네임으로 저장하므로, 상대가 닉네임을 바꾸면 적용되지 않습니다.
· 저장한 목록은 검색할 수 있고, 파일로 내보내 다른 컴퓨터로 옮길 수 있습니다.

■ Base64 자동 디코딩
· 디코더 사이트에 복사해 붙여 넣지 않아도, 게시물 제목과 본문, 댓글, 글 목록의 Base64를 그 자리에서 풀어 줍니다.
· 본문과 댓글의 주소는 바로 열 수 있는 카드나 링크가 됩니다.
· 여러 번 겹쳐 인코딩했거나 여러 줄에 나눠 적은 것도 풀어 줍니다.
· 풀린 문장을 누르면 원문을 확인하고 복사할 수 있습니다.
· 영어 단어, 작품 코드, 해시값 같은 일반 글은 그대로 둡니다.

■ 링크 만료 표시
· 풀린 다운로드 링크의 파일이 남아 있는지 누르기 전에 알려 줍니다. 유효하면 카드에 초록 체크가 붙고, 만료되었거나 삭제되었으면 카드가 빨갛게 바뀝니다.
· 확인할 수 있는 사이트의 목록은 아래 소스 코드 페이지에 있습니다. 결과가 확실하지 않으면 아무 표시도 하지 않습니다.

■ 설정
· 툴바의 확장 아이콘을 누르면 설정이 열립니다. 바꾼 설정은 열려 있는 코네 탭에 바로 적용됩니다.
· 코네 안에 보이는 카드와 메뉴는 코네의 라이트·다크 모드를 따릅니다.

■ 개인정보
· 개발자는 어떤 정보도 수집하지 않습니다. 차단, 메모, 디코딩은 브라우저 안에서만 처리합니다.
· 링크 만료 표시: 화면에 보이는 다운로드 링크의 사이트에 브라우저가 직접 접속합니다. 링크의 파일 ID와 IP 주소, 브라우저 정보가 그 사이트에 전달되고, 쿠키와 보고 있던 페이지 주소, 복호화 키, 링크에 붙은 비밀번호는 보내지 않습니다.
· 글 목록 자동 새로고침: 새 글이 있는지 코네에 확인합니다. 페이지를 직접 새로고침할 때처럼 보고 있는 게시판이나 검색어, 코네의 쿠키(로그인 정보 포함), IP 주소와 브라우저 정보가 코네에만 전달됩니다.
· 두 기능은 기본으로 켜져 있고, 설정에서 끄면 접속하지 않습니다.
· 설정, 차단한 사용자, 메모는 브라우저의 확장 저장소에 저장됩니다. 브라우저 동기화를 켜 두면 사용자의 브라우저 계정에 동기화될 수 있고, 개발자는 볼 수 없습니다.
· 백업 파일은 내보내기를 누를 때만 만들어집니다. 메모 내용과 차단하거나 메모한 사람의 ID·닉네임이 암호화 없이 들어 있으니 다른 사람에게 줄 때 주의하세요.

소스 코드와 자세한 설명: https://github.com/starark957/kone-helper

코네(kone.gg)와 관계없는 비공식 도구입니다. (이전 이름: 코네 Base64 디코더)
```

**카테고리**: 생산성 → 도구 (Productivity → Tools)

**언어**: 한국어

**그래픽 자료**:

| 칸 | 파일 | 크기 |
| --- | --- | --- |
| 스토어 아이콘 | `icons/icon-128.png` | 128×128 |
| 스크린샷 1 | `store/images/screenshot-3-refresh.jpg` | 1280×800 |
| 스크린샷 2 | `store/images/screenshot-5-users.jpg` | 1280×800 |
| 스크린샷 3 | `store/images/screenshot-1-post.jpg` | 1280×800 |
| 스크린샷 4 | `store/images/screenshot-4-links.jpg` | 1280×800 |
| 작은 프로모션 타일 | `store/images/promo-small-440x280.jpg` | 440×280 |

기능이 늘 때마다 이미지를 전부 다시 만들지 않도록, 홍보 타일과 README 배너(`store/images/banner.jpg`)에는 로고와 한 줄만 두고 스크린샷은 한 장에 기능 하나만 보입니다. 새 기능은 그 기능의 스크린샷 한 장만 더합니다(5장까지 올릴 수 있어 한 자리가 남아 있음).
글 목록 디코딩(`store/images/screenshot-2-list.jpg`)과 자동 새로고침 GIF(`store/images/refresh.gif`, 스토어에는 GIF를 올릴 수 없음)는 README에만 씁니다. 파일 이름의 번호와 올리는 순서는 다릅니다.
스크린샷의 게시물·목록은 예시 내용으로 만든 화면이고, 실제 코네 게시물은 쓰지 않았습니다.

**공식 URL**: 비워 둡니다(Search Console로 소유 확인한 사이트만 고를 수 있음).

**홈페이지 URL**: https://github.com/starark957/kone-helper

**지원 URL**: https://github.com/starark957/kone-helper/issues

## 3. 개인정보 보호 관행 (Privacy practices)

**단일 목적 설명**:

```
kone.gg의 게시물·댓글·글 목록을 읽기 편하게 만듭니다. Base64로 적힌 문장을 읽을 수 있는 글로 풀어 그 자리에 보여 주고, 풀린 다운로드 링크가 만료되었는지 표시하고, 글 목록에 새로 올라온 글을 자동으로 보여 주고, 사용자가 차단한 작성자의 댓글과 글을 숨기고, 사용자가 적은 메모를 작성자 닉네임 옆에 보여 줍니다.
```

**권한 사용 이유**:

- `storage`
  ```
  팝업 설정(자동 디코딩 켜기·끄기, 디코딩 범위, 짧은 Base64 풀기, 링크 여는 방식, 링크 만료 표시, 디코딩 강조 색상, 흔적 없이 숨기기, 글 목록 자동 새로고침, 확인 주기, 새로고침 표시), 사용자가 직접 차단한 코네 사용자의 ID·닉네임·차단한 시각, 직접 적은 메모와 메모 색, 그 대상의 ID·닉네임·적은 시각을 저장하고, 바뀌면 열려 있는 코네 탭에 바로 적용하기 위해 사용합니다. 브라우저 동기화를 켜 둔 사용자는 이 값이 자신의 브라우저 계정에 동기화될 수 있고, 개발자는 접근할 수 없습니다. 링크 만료 확인 결과는 같은 링크를 다시 묻지 않도록 브라우저를 닫으면 지워지는 임시 저장소에 둡니다.
  ```
- 호스트 권한 (`https://kone.gg/*`, 콘텐츠 스크립트)
  ```
  kone.gg 페이지의 게시물 제목·본문·댓글과 글 목록에서 Base64 문장을 찾아 디코딩 결과와 풀린 다운로드 링크의 만료 여부를 표시하고, 차단한 사용자의 댓글과 글을 숨기고 메모를 닉네임 옆에 보여 주기 위해 이 사이트에만 콘텐츠 스크립트를 넣습니다. 글 목록에는 닉네임만 나오므로, 페이지가 이미 받은 목록 응답에서 작성자 ID를 읽습니다(새로 요청하지 않음). 글 목록 자동 새로고침이 켜져 있으면 페이지가 보냈던 목록 요청을 코네에 다시 보내 새 글이 있는지 확인하고, 있으면 페이지가 목록을 다시 받게 합니다. 다른 사이트에서는 동작하지 않습니다.
  ```
- 호스트 권한 (`https://kio.ac/*`, `https://mypikpak.com/*`, `https://www.terabox.com/*`)
  ```
  kone.gg 게시물에서 풀린 kio.ac, PikPak, TeraBox 다운로드 링크의 상태를 그 사이트에서 읽어, 남아 있는지 만료되었는지를 링크 옆에 표시하는 데만 씁니다. 쿠키는 보내지 않습니다. 받은 내용은 저장하지 않고, 유효·만료를 판단한 결과만 브라우저를 닫으면 지워지는 임시 저장소에 둡니다.
  ```

**원격 코드 사용**: 아니요. 모든 코드는 패키지 안에 있습니다.

**데이터 사용**: '웹사이트 콘텐츠'에만 체크합니다(1.4.0부터). 아래 세 가지 준수 사항에는 모두 체크합니다.

- 링크 만료 표시가 게시물에 있는 링크의 파일 ID를 그 링크의 사이트로 보내기 때문입니다. 개발자는 받지 않지만, [스토어 정책](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)은 사용자 데이터를 전송하거나 공유하는 것도 '처리'로 보고 공개하게 합니다.
- 링크 사이트로 직접 보내는 경우를 콕 집어 정한 문구는 없어, 알리는 쪽으로 정했습니다.

준수 사항:

- 승인된 사용 사례 외의 목적으로 사용자 데이터를 제3자에게 판매하거나 전송하지 않습니다.
- 항목의 단일 목적과 관련 없는 목적으로 사용자 데이터를 사용하거나 전송하지 않습니다.
- 신용도 판단이나 대출 목적으로 사용자 데이터를 사용하거나 전송하지 않습니다.

**개인정보처리방침 URL**: https://github.com/starark957/kone-helper/blob/main/PRIVACY.md (사용자 데이터를 다루는 확장은 필수이고, 브라우저 안에만 저장해도 해당합니다)

## 4. 배포 (Distribution)

- 공개 범위: 공개(Public) 또는 미등록(Unlisted, 링크를 아는 사람만 설치) 중 선택
- 지역: 모든 지역 (또는 대한민국만)
- 가격: 무료

## 5. 심사 참고 사항 (Test instructions, 선택)

```
No login is required. Open a post on https://kone.gg/s/somisoft that contains Base64 text (e.g. "aHR0cHM6Ly9..."). It is replaced with the decoded text or a link card.
Link cards for file hosts (kio.ac, MEGA, PikPak, TeraBox, etc.) show whether the file still exists. The host permissions for kio.ac, mypikpak.com and www.terabox.com are used only for this check. Access to kone.gg is used for all features on the page.
Keep the first page of a board (e.g. https://kone.gg/s/all) open: new posts appear above a red line without reloading. The extension checks Kone every 30 seconds by default (5 seconds can be chosen in the popup). It waits while the mouse is moving over the list. The spinning icon at the bottom left shows that this is on.
Right-click a nickname to block the user or write a note.
Click the toolbar icon to change settings or turn decoding (and link checks) or auto refresh off.
```

## 6. 제출 전 확인

Release를 게시하면 업로드와 심사 제출은 자동으로 됩니다. 이 문서의 내용이 바뀐 버전은 게시 전에 대시보드를 먼저 고칩니다.

- [ ] 이 문서에서 바뀐 칸(등록정보, 그래픽 자료, 개인정보 보호 관행)을 대시보드에도 고치고 임시 저장
- [ ] 새 권한이 생겼으면 권한 사용 이유와 데이터 사용 항목을 다시 확인
- [ ] 게시 뒤 Actions의 `store` 실행이 성공했고, 대시보드에 올라간 버전이 맞는지
- [ ] 심사 결과 메일(보통 며칠 안)
