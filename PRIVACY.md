# 개인정보처리방침 (Privacy Policy)

시행일: 2027-01-02

## 한국어

"Kone Helper"(이하 확장 프로그램)는 사용자의 개인정보를 수집하지 않습니다.

- **수집하는 정보:** 없습니다. 방문 기록, 페이지 내용, 개인 식별 정보 등 어떤 정보도 개발자가 수집하지 않습니다.
- **처리 방식:** Base64 문장의 디코딩과 차단한 사용자의 글 숨기기, 메모 보이기는 모두 사용자의 브라우저 안에서만 이루어집니다. 글 목록의 작성자 ID도 코네 페이지가 이미 받은 응답에서 읽고, 따로 요청하지 않습니다. 아래의 "링크 만료 표시", "글 목록 자동 새로고침", "작품 미리보기 이미지", "이미지 검색" 외에는 외부 서버로 어떤 데이터도 보내지 않습니다.
- **링크 만료 표시:** 자동 디코딩과 링크 만료 표시가 켜져 있으면(기본값), 화면에 보이는 다운로드 링크가 남아 있는지 확인하려고 그 링크의 사이트(kio.ac, MEGA, transfer.it, PikPak, TeraBox, Pixeldrain, MediaFire, Google Drive)에 브라우저가 직접 접속합니다.
  - 이때 링크의 파일 ID가 전달되고, 보통의 웹 접속처럼 IP 주소와 브라우저 정보도 그 사이트에 보입니다. 쿠키와 보고 있던 페이지 주소, MEGA 링크의 복호화 키, 링크에 붙은 비밀번호는 보내지 않습니다.
  - 개발자의 서버는 거치지 않습니다. 확인 결과는 브라우저를 닫으면 지워지는 임시 저장소(`chrome.storage.session`)에만 둡니다.
  - 설정에서 링크 만료 표시나 자동 디코딩을 끄면 접속하지 않습니다. kio.ac, PikPak, TeraBox는 브라우저의 확장 프로그램 설정에서 사이트 접근을 막아도 접속하지 않습니다.
- **글 목록 자동 새로고침:** 켜져 있으면(기본값), 게시판과 검색 결과의 첫 페이지를 보고 있는 동안 새 글이 있는지 설정에서 고른 주기(5초~5분, 기본값은 글이 올라오는 속도에 맞춰 10초~3분)마다 코네(kone.gg)에 확인합니다.
  - 코네 페이지가 목록을 받을 때 보낸 요청을 그대로 다시 보내거나, 페이지가 목록을 다시 받게 합니다. 그래서 페이지를 직접 새로고침할 때처럼 보고 있는 게시판이나 검색어, 코네의 쿠키(로그인 정보 포함), IP 주소와 브라우저 정보가 코네에 전달됩니다.
  - 코네가 아닌 곳에는 보내지 않습니다. 요청과 응답은 그 페이지가 열려 있는 동안만 메모리에 두고 저장하지 않습니다.
  - 다른 탭을 보는 동안에는 확인하지 않습니다. 설정에서 글 목록 자동 새로고침을 끄면 확인하지 않습니다.
- **작품 미리보기 이미지:** 켜져 있으면(기본값), 글에 적힌 DLsite 작품 번호나 DLsite의 작품 페이지로 가는 링크에 커서를 올리거나 키보드로 옮겨 갔을 때 그 작품의 대표 이미지를 DLsite의 이미지 서버(img.dlsite.jp)에서 브라우저가 직접 받습니다.
  - 이때 작품 번호가 전달되고, 보통의 웹 접속처럼 IP 주소와 브라우저 정보도 그 서버에 보입니다. 코네(kone.gg)에서 보낸 요청이라는 것은 전달되지만, 쿠키와 보고 있던 글의 주소는 보내지 않습니다.
  - 개발자의 서버는 거치지 않으며, 확장 프로그램은 받은 이미지를 따로 저장하지 않습니다. 브라우저의 캐시에는 남을 수 있습니다.
  - 설정에서 미리보기 이미지나 작품 링크를 끄면 접속하지 않습니다. 작품 링크를 누르면 보통의 링크처럼 DLsite의 작품 페이지가 열립니다.
- **이미지 검색:** 코네의 이미지를 우클릭하면 나오는 메뉴에서 사이트(Google 렌즈, Bing, Yandex, SauceNAO, ascii2d)를 골랐을 때만, 그 이미지의 주소를 넣은 검색 페이지를 새 탭에서 엽니다. 고르기 전에는 아무것도 보내지 않습니다.
  - 고른 사이트에 이미지의 주소가 전달되고, 그 사이트는 이 주소로 이미지를 받아 갑니다. 직접 그 사이트를 열 때처럼 IP 주소와 브라우저 정보, 그 사이트의 쿠키(로그인 정보 포함)도 전달됩니다. 보고 있던 글의 주소는 보내지 않습니다.
  - 코네의 이미지 주소는 10분이 지나면 열리지 않습니다. 페이지를 연 지 오래되었으면 새 주소를 얻으려고 보고 있는 페이지를 코네에 한 번 다시 요청합니다. 직접 새로고침할 때와 같은 정보가 코네에만 전달됩니다.
  - 개발자의 서버는 거치지 않으며, 확장 프로그램은 검색한 이미지를 기록하지 않습니다. 고른 사이트가 받은 이미지를 어떻게 다루는지는 그 사이트의 방침을 따릅니다.
  - 설정에서 이미지 검색을 끄면 메뉴가 나오지 않습니다.
- **동작 범위:** kone.gg 페이지에서만 동작합니다. 다른 사이트의 내용은 링크 만료 표시를 위해 위 사이트들의 응답만 읽고, 작품 미리보기를 위해 DLsite의 이미지만 받습니다.
- **저장하는 정보:** 사용자가 고른 설정(자동 디코딩 켜기·끄기, 디코딩 범위, 짧은 Base64 풀기, 링크 여는 방식, 링크 만료 표시, 디코딩 강조 색상, 흔적 없이 숨기기, 작품 링크, 미리보기 이미지와 그 크기, 흐리게 보기와 흐림 정도, 이미지 검색, 글 목록 자동 새로고침, 확인 주기, 새 글이 없어도 갱신하는 시간, 새로고침 표시, 넓게 보기, 서브 정보 숨기기, 업데이트 알림), 직접 차단한 코네 사용자의 ID·닉네임·차단한 시각, 직접 적은 메모와 메모 색, 그 대상의 ID·닉네임·적은 시각만 브라우저의 확장 저장소(`chrome.storage.sync`)에 저장합니다. 이 값은 브라우저 동기화 설정에 따라 사용자의 브라우저 계정(Microsoft, Google 등)에 동기화될 수 있으며, 개발자는 이 값에 접근할 수 없습니다. 차단을 해제하거나 메모를 지우면 그 항목은 저장소에서 지워집니다. 확장 프로그램이 업데이트되면 바뀐 점을 알리기 위해 업데이트 전의 버전 번호를 그 브라우저에만 저장하고, 그 뒤 코네를 처음 볼 때 지웁니다. 이 번호는 동기화하지 않습니다.
- **백업 파일:** 설정 페이지에서 "내보내기"를 누를 때만 위의 차단 목록과 메모를 JSON 파일로 만들어 사용자의 컴퓨터에 저장합니다. 파일은 암호화되지 않으며, 확장 프로그램은 이 파일을 어디에도 보내지 않습니다. "가져오기"로 고른 파일은 브라우저 안에서만 읽습니다. 저장한 파일은 메모를 지우거나 확장 프로그램을 삭제해도 남으므로, 필요 없으면 직접 지워야 합니다.
- **제3자 제공:** 개발자가 수집하는 정보가 없으므로 제공하거나 판매하는 정보도 없습니다. 외부 통신은 링크 만료 표시를 위해 위 사이트들에 직접 접속하는 것과, 글 목록 자동 새로고침을 위해 코네에 새 글을 확인하는 것, 작품 미리보기를 위해 DLsite에서 이미지를 받는 것, 사용자가 고른 검색 사이트를 이미지 주소와 함께 여는 것뿐입니다.
- **제한적 사용:** 사용자 데이터를 Microsoft Edge 추가 기능 개발자 정책과, 제한적 사용(Limited Use) 요건을 포함한 Chrome 웹 스토어 사용자 데이터 정책에 맞게 다룹니다. 링크의 파일 ID는 링크 만료 표시에만, 작품 번호는 작품 페이지 링크와 미리보기 이미지에만, 이미지 주소는 사용자가 고른 이미지 검색에만 쓰고, 광고나 신용도 판단에 쓰지 않습니다.

이 방침이 바뀌면 이 문서를 고치고 시행일을 갱신합니다. 문의는 [GitHub 이슈](https://github.com/starark957/kone-helper/issues)로 남겨 주세요.

## English

"Kone Helper" (the extension) does not collect any personal data.

- **Data collected:** None. The developer does not collect browsing history, page content, or personally identifiable information.
- **Processing:** Decoding Base64, hiding posts from blocked users and showing your notes all happen locally in your browser. Author IDs in post lists are read from the response the Kone page has already received; no extra request is made. Apart from "link status", "post list auto refresh", "product preview image" and "image search" below, no data is sent to any external server.
- **Link status:** While automatic decoding and link status are on (the default), your browser connects directly to the site of each download link visible on the page (kio.ac, MEGA, transfer.it, PikPak, TeraBox, Pixeldrain, MediaFire, Google Drive) to check whether it still exists.
  - The site receives the file ID in the link and, as with any web request, your IP address and browser information. Cookies, the address of the page you are viewing, MEGA decryption keys, and passwords attached to links are not sent.
  - Nothing passes through the developer's servers. Results are kept only in temporary storage (`chrome.storage.session`) that is cleared when the browser closes.
  - No connection is made while link status or automatic decoding is turned off in the settings. For kio.ac, PikPak, and TeraBox, you can also stop the connections by removing site access in the browser's extension settings.
- **Post list auto refresh:** While it is on (the default) and you are viewing the first page of a board or of search results, the extension checks Kone (kone.gg) for new posts at the interval chosen in the settings (5 seconds to 5 minutes; by default 10 seconds to 3 minutes, depending on how often posts appear).
  - It repeats the request the Kone page sent to load the list, or has the page load the list again. As when you refresh the page yourself, Kone receives the board or search you are viewing, its own cookies (including your login), your IP address and browser information.
  - Nothing is sent anywhere other than Kone. The request and the response are kept only in memory while the page is open and are not stored.
  - No check is made while you are viewing another tab, or while post list auto refresh is turned off in the settings.
- **Product preview image:** While it is on (the default), when you move the cursor or the keyboard focus to a DLsite product code in a post or to a link to a DLsite product page, your browser loads the main image of that product directly from DLsite's image server (img.dlsite.jp).
  - The server receives the product code and, as with any web request, your IP address and browser information. It can tell that the request came from Kone (kone.gg), but cookies and the address of the post you are viewing are not sent.
  - Nothing passes through the developer's servers, and the extension does not store the image. It may remain in the browser's cache.
  - No connection is made while the preview image or product code links are turned off in the settings. Clicking a product code opens the DLsite product page like any ordinary link.
- **Image search:** Only when you right-click an image on Kone and choose a site (Google Lens, Bing, Yandex, SauceNAO or ascii2d) from the menu that appears, the extension opens that site's search page with the address of the image in a new tab. Nothing is sent before you choose.
  - The site you choose receives the address of the image and uses it to fetch the image. As when you open the site yourself, it also receives your IP address, browser information and its own cookies (including your login there). The address of the post you are viewing is not sent.
  - Image addresses on Kone stop working after 10 minutes. If the page has been open for a while, the extension requests the page you are viewing from Kone once more to get a new address. Only Kone receives this request, with the same information as when you refresh the page yourself.
  - Nothing passes through the developer's servers, and the extension keeps no record of the images you search for. How the chosen site handles the image is governed by its own policy.
  - The menu does not appear while image search is turned off in the settings.
- **Scope:** The extension runs only on kone.gg pages. From other sites, it reads only the responses of the sites above, for link status, and loads only images from DLsite, for the product preview.
- **Stored data:** Only the options you choose (automatic decoding on/off, which areas to decode, short Base64, how links open, link status, decoding highlight color, hiding blocked users without a trace, product code links, preview image and its size, blurring and its strength, image search, post list auto refresh, check interval, time until a refresh without new posts, refresh indicator, wide layout, hiding community info, update notes), the ID, nickname and block time of the Kone users you chose to block, and the notes you write and their colors, with the ID, nickname and time of each are stored in the browser's extension storage (`chrome.storage.sync`). Depending on your browser sync settings it may be synced to your browser account (such as Microsoft or Google); the developer has no access to it. Unblocking a user or deleting a note removes that entry from storage. When the extension is updated, the previous version number is stored only in that browser so that the changes can be shown, and it is removed the next time you view Kone. This number is not synced.
- **Backup file:** Only when you press "내보내기" (Export) on the settings page, the blocked users and notes above are saved to your computer as a JSON file. The file is not encrypted, and the extension does not send it anywhere. A file you choose with "가져오기" (Import) is read only inside your browser. A saved file stays on your computer even after you delete notes or remove the extension, so delete it yourself when you no longer need it.
- **Sharing:** Since the developer collects no data, none is shared or sold. The only external communication is the direct connections to the sites above for link status, the checks for new posts on Kone for post list auto refresh, the images loaded from DLsite for the product preview, and the search site you choose, opened with the address of the image.
- **Limited use:** The use of user data complies with the developer policies for Microsoft Edge Add-ons and with the Chrome Web Store User Data Policy, including the Limited Use requirements. File IDs in links are used only for link status, product codes only for product page links and preview images, and image addresses only for the image search you choose, never for advertising or creditworthiness.

If this policy changes, this document and its effective date will be updated. For questions, please open a [GitHub issue](https://github.com/starark957/kone-helper/issues).
