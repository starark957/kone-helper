# Chrome 웹 스토어 등록 자료 (1.6.0)

개발자 대시보드(https://chrome.google.com/webstore/devconsole)의 각 칸에 그대로 붙여 넣을 내용입니다.
이미지는 `node scripts/store-shots.js`로 다시 만들 수 있습니다(`store/images/`).

## 1. 패키지

- 스토어 업로드와 심사 제출은 Release를 게시하면 Actions(`.github/workflows/store.yml`)가 자동으로 합니다.
- 직접 올릴 때의 파일: `dist/kone-base64-decoder-1.6.0.zip` (`npm run pack`으로 생성)

## 2. 스토어 등록정보 (Store listing)

**이름** (manifest에서 자동): Kone Helper

**요약** (manifest의 description에서 자동, 132자 이하):

> 코네(kone.gg)에 글 목록 자동 새로고침, 사용자 차단과 메모, Base64 자동 디코딩, 링크 만료 표시, DLsite 작품 링크, 넓게 보기를 더하는 비공식 확장 프로그램입니다.

**설명**:

- 스토어는 요약을 설명 바로 위에 보여 줍니다. 요약에 있는 소개를 설명에서 되풀이하지 않습니다.
- 지원 사이트 이름을 늘어놓지 않습니다. 1.4.0이 사이트 8개를 적었다가 키워드 스팸으로 거부되었습니다([스토어 기준](https://developer.chrome.com/docs/webstore/program-policies/spam-faq)은 5개까지). 전체 목록은 README에 둡니다.

```
설치하고 코네를 열면 바로 동작합니다. 차단과 메모를 뺀 나머지 기능은 툴바의 확장 아이콘을 눌러 하나씩 켜고 끌 수 있습니다.

[글 목록 자동 새로고침]
게시판이나 검색 결과의 첫 페이지를 열어 두면 새 글이 목록 위로 올라옵니다. 새 글과 보던 글 사이에는 빨간 선이 생깁니다.
- 글이 올라오는 속도에 맞춰 10초에서 3분 사이마다 확인합니다. 5초에서 5분까지 직접 고를 수도 있습니다.
- 새 글이 없어도 1분이 지나면 다음 확인 때 댓글 수와 지워진 글을 반영합니다.
- 다른 탭을 보는 동안에는 확인하지 않고, 목록 위에서 마우스를 움직이는 동안에는 펼치지 않습니다.

[사용자 차단과 메모]
닉네임을 우클릭하면 차단하거나 메모를 적을 수 있습니다. 차단한 사람의 글과 댓글은 목록과 댓글창에서 가려지고, 메모는 닉네임 옆에 붙습니다.
- 상대가 닉네임을 바꿔도 유지됩니다. 다만 공지처럼 사용자 ID를 알 수 없는 글에서 저장했다면 닉네임으로 찾기 때문에, 닉네임이 바뀌면 적용되지 않습니다.
- 저장한 목록은 확장 아이콘을 눌러 확인하고, 파일로 내보내 다른 컴퓨터에서 가져올 수 있습니다.

[Base64 자동 디코딩]
글 목록과 게시물, 댓글에 있는 Base64를 그 자리에서 풀어 보여 줍니다.
- 본문과 댓글에서 풀린 주소는 바로 누를 수 있는 링크가 됩니다.
- 여러 번 인코딩했거나 여러 줄에 나눠 적은 것도 풀어 줍니다.
- 게시물과 댓글에서 풀린 글을 누르면 원문을 볼 수 있습니다.

[링크 만료 표시]
풀린 다운로드 링크에 파일이 아직 있으면 초록색, 만료되었거나 삭제되었으면 빨간색으로 표시합니다. 확인할 수 없으면 아무 표시도 하지 않습니다. 지원하는 사이트는 아래 GitHub 페이지에 있습니다.

[DLsite 작품 링크]
게시물과 댓글에 적힌 작품 번호(RJ·VJ·BJ)를 누르면 작품 페이지가 열리고, 커서를 올리면 대표 이미지가 뜹니다.
- 성인 작품의 이미지도 그대로 나옵니다. 원하지 않으면 흐리게 하거나 끌 수 있습니다.

[넓게 보기]
코네의 너비 제한을 풀어 글 목록과 게시물을 창에 꽉 채우고, 오른쪽의 서브 소개와 규칙을 숨길 수 있습니다. 처음에는 꺼져 있습니다.

[개인정보]
개발자에게 전송되는 정보는 없습니다. 다만 다음 세 기능은 브라우저가 서버에 직접 접속합니다. 모두 처음부터 켜져 있고, 끄면 접속하지 않습니다.
- 링크 만료 표시: 화면에 보이는 다운로드 링크의 사이트에 접속합니다. 파일 ID, IP 주소, 브라우저 정보가 전달됩니다. 쿠키, 보고 있던 페이지 주소, 복호화 키, 링크에 붙은 비밀번호는 보내지 않습니다.
- 글 목록 자동 새로고침: 코네에 접속합니다. 직접 새로고침할 때처럼 게시판이나 검색어, 코네 쿠키(로그인 정보 포함), IP 주소, 브라우저 정보가 전달됩니다.
- 작품 미리보기 이미지: 작품 번호에 커서를 올리거나 키보드로 옮겨 갔을 때 DLsite의 이미지 서버에 접속합니다. 작품 번호, IP 주소, 브라우저 정보, 코네에서 보냈다는 것이 전달됩니다. 쿠키와 보고 있던 글의 주소는 보내지 않습니다.
설정, 차단, 메모는 브라우저에 저장됩니다. 브라우저 동기화를 켰다면 본인 계정에도 동기화될 수 있습니다.
백업 파일에는 메모 내용과 상대의 ID, 닉네임이 암호화 없이 들어 있습니다. 다른 사람에게 줄 때 주의하세요.

소스 코드: https://github.com/starark957/kone-helper

코네와 관계없는 비공식 확장 프로그램입니다.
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
| 스크린샷 5 | `store/images/screenshot-6-products.jpg` | 1280×800 |
| 작은 프로모션 타일 | `store/images/promo-small-440x280.jpg` | 440×280 |

기능이 늘 때마다 이미지를 전부 다시 만들지 않도록, 홍보 타일과 README 배너(`store/images/banner.jpg`)에는 로고와 한 줄만 두고 스크린샷은 한 장에 기능 하나만 보입니다. 스토어에 올릴 수 있는 5장을 모두 쓰고 있어서, 새 기능의 스크린샷은 지금 있는 것 가운데 한 장과 바꿉니다. 넓게 보기는 README의 GIF로만 보입니다.
움직이는 GIF(`store/images/*.gif`)는 README에만 씁니다(스토어에는 GIF를 올릴 수 없음). 파일 이름의 번호와 올리는 순서는 다릅니다.
스크린샷의 게시물·목록·작품 표지는 예시 내용으로 만든 것이고, 실제 코네 게시물과 DLsite의 이미지는 쓰지 않았습니다.

**공식 URL**: 비워 둡니다(Search Console로 소유 확인한 사이트만 고를 수 있음).

**홈페이지 URL**: https://github.com/starark957/kone-helper

**지원 URL**: https://github.com/starark957/kone-helper/issues

## 3. 개인정보 보호 관행 (Privacy practices)

**단일 목적 설명**:

```
kone.gg의 게시물·댓글·글 목록을 읽기 편하게 만듭니다. Base64로 적힌 문장을 읽을 수 있는 글로 풀어 그 자리에 보여 주고, 풀린 다운로드 링크가 만료되었는지 표시하고, 글 목록에 새로 올라온 글을 자동으로 보여 주고, 글에 적힌 DLsite 작품 번호를 작품 페이지 링크와 대표 이미지로 이어 주고, 글 목록과 게시물을 넓게 보여 주고, 사용자가 차단한 작성자의 댓글과 글을 숨기고, 사용자가 적은 메모를 작성자 닉네임 옆에 보여 줍니다.
```

**권한 사용 이유**:

- `storage`
  ```
  팝업 설정(자동 디코딩 켜기·끄기, 디코딩 범위, 짧은 Base64 풀기, 링크 여는 방식, 링크 만료 표시, 디코딩 강조 색상, 차단 표시도 숨기기, 작품 링크, 미리보기 이미지와 그 크기, 흐리게 보기와 흐림 정도, 글 목록 자동 새로고침, 확인 주기, 새 글이 없어도 갱신하는 시간, 새로고침 표시, 넓게 보기, 서브 정보 숨기기), 사용자가 직접 차단한 코네 사용자의 ID·닉네임·차단한 시각, 직접 적은 메모와 메모 색, 그 대상의 ID·닉네임·적은 시각을 저장하고, 바뀌면 열려 있는 코네 탭에 바로 적용하기 위해 사용합니다. 브라우저 동기화를 켜 둔 사용자는 이 값이 자신의 브라우저 계정에 동기화될 수 있고, 개발자는 접근할 수 없습니다. 링크 만료 확인 결과는 같은 링크를 다시 묻지 않도록 브라우저를 닫으면 지워지는 임시 저장소에 둡니다.
  ```
- 호스트 권한 (`https://kone.gg/*`, 콘텐츠 스크립트)
  ```
  kone.gg 페이지의 게시물 제목·본문·댓글과 글 목록에서 Base64 문장을 찾아 디코딩 결과와 풀린 다운로드 링크의 만료 여부를 표시하고, 차단한 사용자의 댓글과 글을 숨기고 메모를 닉네임 옆에 보여 주기 위해 이 사이트에만 콘텐츠 스크립트를 넣습니다. 글 목록에는 닉네임만 나오므로, 페이지가 이미 받은 목록 응답에서 작성자 ID를 읽습니다(새로 요청하지 않음). 글 목록 자동 새로고침이 켜져 있으면 페이지가 보냈던 목록 요청을 코네에 다시 보내 새 글이 있는지 확인하고, 있거나 사용자가 고른 시간이 지나면 페이지가 목록을 다시 받게 합니다. 글에 적힌 DLsite 작품 번호를 작품 페이지 링크로 만들고, 커서를 올리면 대표 이미지를 보여 줍니다. 사용자가 켜면 페이지의 너비 제한을 풀고 서브 정보를 숨깁니다. 다른 사이트에서는 동작하지 않습니다.
  ```
- 호스트 권한 (`https://kio.ac/*`, `https://mypikpak.com/*`, `https://www.terabox.com/*`)
  ```
  kone.gg 게시물에서 풀린 kio.ac, PikPak, TeraBox 다운로드 링크의 상태를 그 사이트에서 읽어, 남아 있는지 만료되었는지를 링크 옆에 표시하는 데만 씁니다. 쿠키는 보내지 않습니다. 받은 내용은 저장하지 않고, 유효·만료를 판단한 결과만 브라우저를 닫으면 지워지는 임시 저장소에 둡니다.
  ```

**원격 코드 사용**: 아니요. 모든 코드는 패키지 안에 있습니다.

**데이터 사용**: '웹사이트 콘텐츠'에만 체크합니다(1.4.0부터). 아래 세 가지 준수 사항에는 모두 체크합니다.

- 링크 만료 표시가 게시물에 있는 링크의 파일 ID를 그 링크의 사이트로 보내기 때문입니다. 개발자는 받지 않지만, [스토어 정책](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)은 사용자 데이터를 전송하거나 공유하는 것도 '처리'로 보고 공개하게 합니다.
- 작품 미리보기 이미지도 글에 적힌 작품 번호를 DLsite의 이미지 서버로 보내므로 같은 항목에 해당합니다(1.6.0부터).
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
Keep the first page of a board (e.g. https://kone.gg/s/all) open: new posts appear above a red line without reloading. By default the extension checks Kone every 10 seconds to 3 minutes, depending on how often posts appear (5 seconds can be chosen in the popup). It waits while the mouse is moving over the list. The spinning icon at the bottom left shows that this is on.
Right-click a nickname to block the user or write a note.
A DLsite product code in a post (e.g. "RJ01234567") becomes a link to the product page. Hovering over it loads the product image from img.dlsite.jp.
The popup can also remove the page width limit and hide the community info column (both off by default).
Click the toolbar icon to change settings or turn features off.
```

## 6. 제출 전 확인

Release를 게시하면 업로드와 심사 제출은 자동으로 됩니다. 이 문서의 내용이 바뀐 버전은 게시 전에 대시보드를 먼저 고칩니다.

- [ ] 이 문서에서 바뀐 칸(등록정보, 그래픽 자료, 개인정보 보호 관행)을 대시보드에도 고치고 임시 저장
- [ ] 새 권한이 생겼으면 권한 사용 이유와 데이터 사용 항목을 다시 확인
- [ ] 게시 뒤 Actions의 `store` 실행이 성공했고, 대시보드에 올라간 버전이 맞는지
- [ ] 심사 결과 메일(보통 며칠 안)
