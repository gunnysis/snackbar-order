/**
 * 스낵바 주문 시스템 - 서버 로직
 * Google Apps Script
 *
 * 웹 앱 배포 시 getActiveSpreadsheet()는 null을 반환하므로
 * 스프레드시트 ID를 사용합니다. 프로젝트 설정 → 스크립트 속성에
 * SPREADSHEET_ID = (스프레드시트 URL의 /d/ 다음 ~ /edit 전까지) 를 추가하세요.
 */

/** 웹 앱에서도 동작하도록 스프레드시트 참조 반환 */
function getSpreadsheet() {
  var ss = null;
  try {
    ss = SpreadsheetApp.getActiveSpreadsheet();
  } catch (e) {}
  if (ss) return ss;
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  throw new Error('SPREADSHEET_ID를 설정해주세요. Apps Script 프로젝트 설정 → 스크립트 속성에서 SPREADSHEET_ID에 스프레드시트 URL의 ID를 넣으세요.');
}

function doGet(e) {
  var page = (e && e.parameter && e.parameter.page) || 'index';
  var template;

  if (page === 'admin') {
    template = HtmlService.createHtmlOutputFromFile('Admin');
    template.setTitle('스낵바 주문 관리');
  } else {
    template = HtmlService.createHtmlOutputFromFile('Index');
    template.setTitle('스낵바 주문');
  }

  template.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  return template;
}

/** 설정 시트에서 값 조회 */
function getSettings() {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName('설정');
  if (!sheet) return { is_open: false, open_time: '11:00', close_time: '14:00', notice: '' };

  var data = sheet.getDataRange().getValues();
  var settings = {};
  for (var i = 0; i < data.length; i++) {
    var key = String(data[i][0]).trim();
    var val = data[i][1];
    if (key === 'is_open') {
      settings[key] = (val === true || val === 'TRUE' || val === 'true');
    } else if (key === 'open_time' || key === 'close_time') {
      // Google Sheets는 시간 값을 Date 객체로 저장하므로 변환 필요
      if (val instanceof Date) {
        var h = String(val.getHours()).padStart(2, '0');
        var m = String(val.getMinutes()).padStart(2, '0');
        settings[key] = h + ':' + m;
      } else {
        settings[key] = String(val).trim();
      }
    } else {
      settings[key] = String(val).trim();
    }
  }

  return {
    is_open: settings.is_open || false,
    open_time: settings.open_time || '11:00',
    close_time: settings.close_time || '14:00',
    notice: settings.notice || ''
  };
}

/** 설정 업데이트 (관리자) */
function updateSettings(key, value) {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName('설정');
  if (!sheet) return { error: '설정 시트를 찾을 수 없습니다' };

  var data = sheet.getDataRange().getValues();
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][0]).trim() === key) {
      sheet.getRange(i + 1, 2).setValue(value);
      return { success: true };
    }
  }
  return { error: '항목을 찾을 수 없습니다: ' + key };
}

/** 주문 접수 */
function submitOrder(data) {
  var settings = getSettings();

  if (settings.is_open !== true) {
    return { error: '현재 운영 시간이 아닙니다' };
  }

  // 시간 확인
  var now = new Date();
  var currentMinutes = now.getHours() * 60 + now.getMinutes();
  var openParts = settings.open_time.split(':');
  var closeParts = settings.close_time.split(':');
  var openMinutes = parseInt(openParts[0]) * 60 + parseInt(openParts[1]);
  var closeMinutes = parseInt(closeParts[0]) * 60 + parseInt(closeParts[1]);

  if (currentMinutes < openMinutes || currentMinutes >= closeMinutes) {
    return { error: '현재 운영 시간이 아닙니다 (' + settings.open_time + '~' + settings.close_time + ')' };
  }

  // 입력값 검증
  var nickname = String(data.nickname || '').trim();
  var menu = String(data.menu || '').trim();
  var realName = String(data.real_name || '').trim();
  var phoneLast4 = String(data.phone_last4 || '').trim();

  if (!nickname || !menu || !realName || !phoneLast4) {
    return { error: '모든 항목을 입력해주세요' };
  }

  if (!/^[가-힣]{1,6}$/.test(nickname)) {
    return { error: '닉네임은 한글 1~6자로 입력해주세요' };
  }

  if (menu.length > 100) {
    return { error: '주문 메뉴는 100자 이내로 입력해주세요' };
  }

  if (realName.length > 20) {
    return { error: '성함은 20자 이내로 입력해주세요' };
  }

  if (!/^\d{4}$/.test(phoneLast4)) {
    return { error: '전화번호 뒷자리 4자리를 입력해주세요' };
  }

  // 동시 주문 방지를 위한 Lock
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return { error: '주문이 많아 처리 중입니다. 잠시 후 다시 시도해주세요.' };
  }

  try {
    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName('주문');
    if (!sheet) {
      return { error: '주문 시트를 찾을 수 없습니다' };
    }

    // 중복 확인 (오늘 날짜 + 성함 + 전화번호뒷자리)
    var today = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    var lastRow = sheet.getLastRow();

    if (lastRow > 1) {
      var existingData = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
      for (var i = 0; i < existingData.length; i++) {
        var rowDate = '';
        if (existingData[i][0] instanceof Date) {
          rowDate = Utilities.formatDate(existingData[i][0], Session.getScriptTimeZone(), 'yyyy-MM-dd');
        } else {
          rowDate = String(existingData[i][0]).substring(0, 10);
        }

        if (rowDate === today &&
            String(existingData[i][3]).trim() === realName &&
            String(existingData[i][4]).trim() === phoneLast4) {
          return { error: '오늘 이미 주문하셨습니다' };
        }
      }
    }

    // 주문 저장
    var timestamp = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
    sheet.appendRow([timestamp, nickname, menu, realName, phoneLast4, '대기']);

    return { success: true, nickname: nickname };
  } finally {
    lock.releaseLock();
  }
}

/** 주문 목록 조회 (관리자) - 오늘 주문만 */
function getOrders() {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName('주문');
  if (!sheet) return { orders: [], total_count: 0, waiting_count: 0 };

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return { orders: [], total_count: 0, waiting_count: 0 };

  var now = new Date();
  var today = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var data = sheet.getRange(2, 1, lastRow - 1, 6).getValues();
  var orders = [];
  var waitingCount = 0;

  for (var i = 0; i < data.length; i++) {
    var rowDate = '';
    if (data[i][0] instanceof Date) {
      rowDate = Utilities.formatDate(data[i][0], Session.getScriptTimeZone(), 'yyyy-MM-dd');
    } else {
      rowDate = String(data[i][0]).substring(0, 10);
    }

    if (rowDate === today) {
      var status = String(data[i][5]) || '대기';
      if (status !== '완료') waitingCount++;
      orders.push({
        row: i + 2,
        timestamp: data[i][0] instanceof Date
          ? Utilities.formatDate(data[i][0], Session.getScriptTimeZone(), 'HH:mm:ss')
          : String(data[i][0]),
        nickname: String(data[i][1]),
        menu: String(data[i][2]),
        real_name: String(data[i][3]),
        phone_last4: String(data[i][4]),
        status: status
      });
    }
  }

  return { orders: orders, total_count: orders.length, waiting_count: waitingCount };
}

/** 주문 상태 변경 (관리자) */
function updateOrderStatus(row, status) {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName('주문');
  if (!sheet) return { error: '주문 시트를 찾을 수 없습니다' };

  var lastRow = sheet.getLastRow();
  if (row < 2 || row > lastRow) {
    return { error: '유효하지 않은 주문입니다' };
  }

  if (status !== '대기' && status !== '완료') {
    return { error: '유효하지 않은 상태값입니다' };
  }

  sheet.getRange(row, 6).setValue(status);
  return { success: true };
}
