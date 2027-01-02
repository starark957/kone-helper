# Edge 추가 기능 등록 자료

[Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/)의 각 칸에 넣을 내용입니다. Chrome 웹 스토어와 같은 zip을 올리고, 같은 문구는 [listing.md](listing.md)에서 복사합니다. 여기에는 Edge에서 다른 것만 적습니다.
칸 이름은 [게시 안내](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)를 따랐습니다(2027-01-02 확인). 실제 화면은 아직 보지 못했으니 다르면 이 문서를 고칩니다.

## 1. 첫 제출 순서

첫 제출은 손으로 합니다. 업데이트 API는 이미 있는 확장만 갱신할 수 있습니다.

문구가 이미지 검색과 설정 페이지까지 설명하므로 1.6.1은 올리지 않고, 그다음에 게시한 버전부터 올립니다.

1. Partner Center에서 Microsoft Edge 확장 개발자로 등록합니다.
2. Chrome 웹 스토어에 올라간 zip을 받습니다. 그 버전의 Release를 게시했을 때 돈 Actions `store` 실행의 artifact `store-zip`입니다(90일 보관). 내려받은 파일을 한 번 풀어 안에 든 `kone-base64-decoder-<버전>.zip`을 올립니다.
3. 새 확장을 만들어 zip을 올리고, 아래 2~5를 차례로 채웁니다.
4. 스토어 등록정보에서 모든 언어의 상태가 완료(Complete)인지 보고 게시(Publish)를 누릅니다. 심사 참고 사항을 적는 화면이 열립니다.
5. 아래 6을 붙여 넣고 게시를 한 번 더 누르면 심사가 시작됩니다. 영업일 기준 최대 7일이 걸립니다.

## 2. 공개 범위 (Availability)

- 공개 범위: 공개(Public)
- 지역: 모든 지역 (또는 대한민국만)

## 3. 속성 (Properties)

- **카테고리:** 생산성 (Productivity)
- **웹사이트:** https://github.com/starark957/kone-helper
- **지원 연락처:** https://github.com/starark957/kone-helper/issues
- **성인용 콘텐츠(Mature content):** 켭니다. 작품 링크가 성인 작품도 파는 DLsite로 이어지고, 미리보기에 성인 작품의 표지가 나올 수 있습니다.

## 4. 개인정보 보호 (Privacy)

- **단일 목적 설명, 권한 사용 이유:** listing.md의 "3. 개인정보 보호 관행"에서 복사합니다.
- **원격 코드:** 아니요(No, I am not using remote code)
- **데이터 사용:** listing.md와 같은 기준으로 '웹사이트 콘텐츠'에 해당하는 항목을 고르고, 아래의 준수 사항에는 모두 체크합니다.
- **개인정보처리방침 URL:** https://github.com/starark957/kone-helper/blob/main/PRIVACY.md

## 5. 스토어 등록정보 (Store listings)

manifest에 `default_locale`이 없어 언어가 자동으로 잡히지 않을 수 있습니다. 목록에 한국어가 없으면 언어 추가에서 고르고, 다른 언어가 들어 있으면 지웁니다. 지울 수 없으면 그 언어의 설명과 로고도 채워야 게시할 수 있습니다.

- **이름, 짧은 설명:** manifest에서 자동으로 들어갑니다.
- **설명(250~10,000자):** listing.md의 설명을 복사합니다. Edge는 등록 문구에 다른 브라우저 이름을 적지 못하게 하므로([정책](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies) 1.1.2), 문구를 고칠 때 Chrome 같은 이름을 넣지 않습니다.
- **로고(1:1, 128px 이상):** `icons/icon-128.png`
- **작은 홍보 타일(440×280):** `store/images/promo-small-440x280.jpg`
- **큰 홍보 타일(1400×560):** 비워 둡니다(선택).
- **스크린샷(1280×800, 6장까지):** listing.md의 스크린샷 1~5를 같은 순서로 올립니다.
- **검색어(7개, 모두 합쳐 21단어까지):** `코네`, `kone`, `kone.gg`, `Base64`, `글 목록 새로고침`, `사용자 차단`, `이미지 검색`

## 6. 심사 참고 사항 (Notes for certification)

```
No login or test account is needed. The extension runs only on kone.gg, a Korean community site. The interface is in Korean.

How to test
1. Open https://kone.gg/s/test-lab/cfps2sHqm2NjH09IckYQib. Base64 text is decoded in place, and the decoded pixeldrain.com link is shown as expired (만료됨). A link whose state cannot be confirmed gets no label. The host permissions for kio.ac, mypikpak.com and www.terabox.com are used only for this check.
2. Open https://kone.gg/s/all and keep the tab in front without moving the mouse over the list. When new posts are written, they appear above a red line, usually within a few minutes.
3. Right-click a nickname to block the user or add a note. Right-click a picture in the body of a post (not an icon, a profile picture or a thumbnail) to search for it on a site you choose. Right-click the same place again for the browser's own menu.
4. Click the toolbar icon to turn features on or off. The gear opens all settings.

Mature content
The extension is marked Mature. Product codes that users write in posts (such as RJ01234567) become links to dlsite.com, a store that sells both general and adult works. Hovering over a code loads the cover image from img.dlsite.jp, and the cover of an adult work can be explicit. The extension contains no adult images itself and has no ads or affiliate links. Both the links and the previews can be turned off in the settings, and the previews can be blurred.
```

## 7. 거부되었을 때

- **정책 2.7(성인 콘텐츠):** 성인 사이트로 사람을 보내는 확장을 금지하고, 성인용 표시를 켜도 예외가 없습니다. 작품 링크와 미리보기가 걸릴 수 있는 것을 알고 Chrome과 같은 기능으로 내기로 했습니다(2027-01-02). 이 때문에 거부되면 Edge용 zip에서만 두 기능을 빼는 방법을 검토합니다.
- 다른 이유면 메일에 적힌 정책 번호를 확인하고, 고친 내용을 심사 참고 사항에 적어 다시 냅니다.

## 8. 통과한 뒤

- [ ] README에 Edge 설치 주소를 넣고, Chrome 웹 스토어에서 받아 Edge에서 쓰던 사람을 위한 안내를 적습니다. 스토어마다 확장 ID가 달라 저장한 것이 이어지지 않습니다. 메모와 차단은 **백업**으로 옮기고, 설정은 다시 고릅니다. 둘 다 켜 두면 같은 기능이 두 번 동작하므로 예전 것은 지웁니다.
- [ ] 다음 버전부터 `store.yml`에서 [업데이트 API](https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/api/using-addons-api)로 자동 제출할지 정합니다. 제품 ID, 클라이언트 ID, API 키가 필요하고, 키는 만료되므로 그때마다 바꿔야 합니다.
- [ ] 자동 제출을 붙이기 전에는 새 버전을 낼 때마다 Partner Center에도 zip을 직접 올립니다.
