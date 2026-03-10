# 스낵바 주문 시스템

서울청년기지개센터 스낵바 주문 시스템. Google Apps Script 프로젝트로 전체 운영.

## 아키텍처 (Google Apps Script 통합)
- Google Apps Script가 백엔드(API) + 프론트엔드(HTML 서빙) 전부 담당
- HtmlService로 웹 페이지 직접 제공, 별도 호스팅 없음
- 프론트에서 fetch() 대신 google.script.run으로 서버 호출

## Apps Script 프로젝트 내 파일 구성
- Code.gs: 서버 로직 (doGet, submitOrder, getSettings, getOrders 등)
- Index.html: 주문자 페이지 (CSS/JS 인라인)
- Admin.html: 관리자 주문 확인 + 알림 페이지 (CSS/JS 인라인)

로컬 개발 시 apps-script/ 폴더에 위 3개 파일 생성. 이후 Apps Script 에디터에 복붙.

## URL 구조
- 주문: https://script.google.com/macros/s/.../exec
- 관리자: https://script.google.com/macros/s/.../exec?page=admin
- URL이 길므로 QR코드 생성하여 카운터에 부착 권장

## Google Sheets 구조

### "주문" 시트
| A:타임스탬프 | B:닉네임 | C:주문메뉴 | D:성함 | E:전화번호뒷자리 | F:상태 |
- A~E: Google Form 응답과 1:1 대응 (모두 텍스트)
- F: 추가 컬럼 ("대기"/"완료")

### "설정" 시트
| A:항목 | B:값 |
| is_open | TRUE/FALSE |
| open_time | 11:00 |
| close_time | 14:00 |
| notice | (공지사항 텍스트) |

## 코딩 규칙
- 순수 HTML/CSS/JS (프레임워크 없음, 단일 파일)
- google.script.run 사용 (fetch 금지)
- 한국어 인터페이스
