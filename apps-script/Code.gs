/**
 * ============================================================================
 * [확률 탐구 실험실] 구글 시트 백엔드 연동 Google Apps Script (Code.gs)
 * ============================================================================
 * 
 * [함수 요약]
 * 1. setupSheets(): 스프레드시트에 '학생', '실험기록', '설명' 3개 탭을 생성하고,
 *    각 탭의 첫 행에 볼드체 머리글을 지정하고 첫 행을 고정합니다. (이미 존재 시 건너뜀)
 * 2. doPost(e): Next.js 서버 API로부터 수신한 JSON 데이터를 검증하여 해당 탭에 기록합니다.
 *    - 지원 type: 'student' | 'experiment' | 'explanation'
 *    - LockService를 이용한 동시 접속 안전 잠금 (최대 10초 대기)
 *    - 최근 500행 전송ID(clientId) 검사를 통한 중복 제출 방지
 *    - 닉네임 최대 20자, 설명 내용 최대 1,000자 자르기 보호
 *    - 한국 표준시(Asia/Seoul) 기준 'yyyy-MM-dd HH:mm:ss' 타임스탬프 기록
 * 3. doGet(e):
 *    - 기본: 웹 앱의 가동 상태 확인 ({ ok: true, message: 'running' })
 *    - ?action=summary&class=N: 해당 반 학생들의 동전/주사위 실험 집계 데이터 JSON 반환
 *      * 동일 학생(반+번호) 중복 제출 시 가장 마지막 기록 하나만 반영
 *      * 반 99는 테스트용으로 class=99 요청 시에만 집계
 *      * CacheService를 활용하여 반별 집계 결과 10초간 캐시
 * 4. getSummaryData(params) & buildLabSummary(recordMap, labType):
 *    - 학급 실험 집계 산출 헬퍼 함수 (참여 학생수, 전체 시행/적중수, 상대도수, 학생별 기록, 제출순 누적 추이, 예측 구간별 11개 인원)
 * 5. checkDuplicateClientId(sheet, idColIndex, clientId): 최근 500행 내 동일한 clientId 존재 여부 확인
 * 6. createJsonResponse(obj): JavaScript 객체를 JSON 형식의 TextOutput으로 변환하여 반환
 * 7. deleteTestData(): 모든 탭에서 반이 99인 테스트 데이터 행을 아래에서 위로 삭제
 * ============================================================================
 */

// 시트 설정 정보 정의
var SHEET_CONFIGS = {
  student: {
    name: '학생',
    headers: ['제출시각', '반', '번호', '닉네임', '모둠', '전송ID'],
    idColumn: 6,
  },
  experiment: {
    name: '실험기록',
    headers: ['제출시각', '반', '번호', '닉네임', '모둠', '실험실', '예측값', '시행횟수', '결과', '상대도수', '전송ID'],
    idColumn: 11,
  },
  explanation: {
    name: '설명',
    headers: ['제출시각', '반', '번호', '닉네임', '모둠', '차시', '실험실', '설명내용', '전송ID'],
    idColumn: 9,
  },
};

/**
 * 1. 초기 탭 및 머리글 설정 함수
 * Apps Script 편집기에서 최초 1회 실행합니다.
 */
function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  Object.keys(SHEET_CONFIGS).forEach(function (key) {
    var config = SHEET_CONFIGS[key];
    var sheet = ss.getSheetByName(config.name);

    // 탭이 없는 경우에만 새로 생성
    if (!sheet) {
      sheet = ss.insertSheet(config.name);

      // 머리글 행 작성
      sheet.appendRow(config.headers);

      // 서식 설정: 첫 행 굵게, 배경색 지정, 첫 행 고정
      var headerRange = sheet.getRange(1, 1, 1, config.headers.length);
      headerRange.setFontWeight('bold');
      headerRange.setBackground('#e2e8f0');
      sheet.setFrozenRows(1);

      // 열 너비 자동 맞춤
      for (var col = 1; col <= config.headers.length; col++) {
        sheet.autoResizeColumn(col);
      }
    }
  });

  // 불필요한 기본 '시트1'이 남아 있고 다른 시트가 존재하면 삭제 시도
  var defaultSheet = ss.getSheetByName('시트1');
  if (defaultSheet && ss.getSheets().length > 1) {
    try {
      ss.deleteSheet(defaultSheet);
    } catch (e) {
      // 무시
    }
  }

  Logger.log('시트 초기화(setupSheets)가 완료되었습니다.');
}

/**
 * 2. POST 요청 처리 함수 (Next.js API -> 구글 시트)
 */
function doPost(e) {
  // 여러 학생이 동시에 제출해도 데이터가 꼬이지 않도록 스크립트 잠금 사용
  var lock = LockService.getScriptLock();

  try {
    // 최대 10초간 잠금 획득 대기
    var hasLock = lock.tryLock(10000);
    if (!hasLock) {
      return createJsonResponse({
        ok: false,
        error: '동시 접속 요청이 많아 대기 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.',
      });
    }

    // 1) 입력 데이터 파싱
    if (!e || !e.postData || !e.postData.contents) {
      return createJsonResponse({ ok: false, error: '전송된 데이터가 없습니다.' });
    }

    var body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      return createJsonResponse({ ok: false, error: 'JSON 파싱 실패: ' + parseErr.message });
    }

    var type = body.type;
    var student = body.student || {};
    var payload = body.payload || {};
    var clientId = String(body.clientId || '');

    // 2) type 유효성 검증
    if (!['student', 'experiment', 'explanation'].includes(type)) {
      return createJsonResponse({
        ok: false,
        error: "허용되지 않은 type입니다. ('student', 'experiment', 'explanation'만 가능)",
      });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var config = SHEET_CONFIGS[type];
    var sheet = ss.getSheetByName(config.name);

    if (!sheet) {
      return createJsonResponse({
        ok: false,
        error: "시트에 '" + config.name + "' 탭이 존재하지 않습니다. setupSheets()를 먼저 실행해 주세요.",
      });
    }

    // 3) 중복 전송 방지 검사 (최근 500행 내 동일한 clientId 검사)
    if (clientId && checkDuplicateClientId(sheet, config.idColumn, clientId)) {
      return createJsonResponse({
        ok: true,
        note: '이미 저장된 전송 ID(clientId)이므로 중복 저장을 건너뛰었습니다.',
      });
    }

    // 4) 공통 필드 데이터 가공
    // 제출시각: 한국 표준시 'yyyy-MM-dd HH:mm:ss'
    var timestamp = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');

    // 학생 정보 필드 (이름은 수집하지 않음)
    var studentClass = student.class !== undefined ? student.class : (student.classNum !== undefined ? student.classNum : '');
    var studentNumber = student.number !== undefined ? student.number : (student.studentNum !== undefined ? student.studentNum : '');
    var studentGroup = student.group !== undefined ? student.group : '';

    // 닉네임: 20자 초과 시 잘라서 저장
    var nickname = String(student.nickname || '').trim().substring(0, 20);

    var rowData = [];

    // 5) 타입별 행 데이터 생성
    if (type === 'student') {
      // 학생 탭: [제출시각, 반, 번호, 닉네임, 모둠, 전송ID]
      rowData = [
        timestamp,
        studentClass,
        studentNumber,
        nickname,
        studentGroup,
        clientId,
      ];
    } else if (type === 'experiment') {
      // 실험기록 탭: [제출시각, 반, 번호, 닉네임, 모둠, 실험실, 예측값, 시행횟수, 결과, 상대도수, 전송ID]
      var lab = String(payload.lab || payload.experimentId || '');
      var prediction = payload.prediction !== undefined ? payload.prediction : (payload.predictedValue !== undefined ? payload.predictedValue : '');
      var trials = payload.trials !== undefined ? payload.trials : (payload.totalCount !== undefined ? payload.totalCount : '');
      
      // 결과 객체는 JSON 문자열로 한 칸에 저장
      var resultCounts = payload.counts !== undefined ? payload.counts : payload.result;
      var countsJsonString = (resultCounts && typeof resultCounts === 'object')
        ? JSON.stringify(resultCounts)
        : String(resultCounts || '');

      var relativeFrequency = payload.relativeFrequency !== undefined
        ? payload.relativeFrequency
        : (payload.ratio !== undefined ? payload.ratio : '');

      rowData = [
        timestamp,
        studentClass,
        studentNumber,
        nickname,
        studentGroup,
        lab,
        prediction,
        trials,
        countsJsonString,
        relativeFrequency,
        clientId,
      ];
    } else if (type === 'explanation') {
      // 설명 탭: [제출시각, 반, 번호, 닉네임, 모둠, 차시, 실험실, 설명내용, 전송ID]
      var lesson = payload.lesson !== undefined ? payload.lesson : 1;
      var lab = String(payload.lab || '');
      
      // 설명내용: 1,000자 초과 시 잘라서 저장
      var explanationText = String(payload.text || payload.explanation || '').trim().substring(0, 1000);

      rowData = [
        timestamp,
        studentClass,
        studentNumber,
        nickname,
        studentGroup,
        lesson,
        lab,
        explanationText,
        clientId,
      ];
    }

    // 6) 행 추가
    sheet.appendRow(rowData);

    return createJsonResponse({ ok: true });
  } catch (err) {
    return createJsonResponse({
      ok: false,
      error: '서버 오류 발생: ' + (err.message || String(err)),
    });
  } finally {
    // 락 해제
    try {
      lock.releaseLock();
    } catch (lockReleaseErr) {
      // 이미 해제된 경우 등 무시
    }
  }
}

/**
 * 3. GET 요청 처리 함수 (서버 가동 상태 확인 및 학급 통계 집계)
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var action = params.action;

    // 학급 집계 요청 처리: ?action=summary&class=N
    if (action === 'summary') {
      return getSummaryData(params);
    }

    // 기본 가동 상태 확인
    return createJsonResponse({ ok: true, message: 'running' });
  } catch (err) {
    return createJsonResponse({
      ok: false,
      error: 'doGet 처리 중 오류: ' + (err.message || String(err)),
    });
  }
}

/**
 * 학급 통계 집계 헬퍼 함수
 * 
 * - SHEET_URL?action=summary&class=3 (class = 반 번호)
 * - 같은 학생(반+번호)이 같은 실험실(lab1-coin 또는 lab1-dice)을 여러 번 제출한 경우 가장 마지막 기록 하나만 사용
 * - 반 99는 테스트용으로 class=99 요청 시에만 집계
 * - CacheService로 반별 결과를 10초간 캐시
 */
function getSummaryData(params) {
  var targetClass = String(params.class || params.classNum || params.classNo || '').trim();
  if (!targetClass) {
    return createJsonResponse({
      ok: false,
      error: '반(class) 번호가 필요합니다.',
    });
  }

  // 1. CacheService에서 10초 캐시 확인
  var cache = CacheService.getScriptCache();
  var cacheKey = 'summary_class_' + targetClass;
  var cached = cache.get(cacheKey);
  if (cached) {
    return createJsonResponse(JSON.parse(cached));
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var studentSheet = ss.getSheetByName(SHEET_CONFIGS.student.name);
  var experimentSheet = ss.getSheetByName(SHEET_CONFIGS.experiment.name);

  // 2. 입장한 학생 수 집계 (해당 반 고유 학생 수)
  var studentCount = 0;
  if (studentSheet && studentSheet.getLastRow() > 1) {
    var studentValues = studentSheet.getRange(2, 1, studentSheet.getLastRow() - 1, studentSheet.getLastColumn()).getValues();
    var uniqueStudents = {};
    for (var i = 0; i < studentValues.length; i++) {
      var row = studentValues[i];
      var rowClass = String(row[1]).trim();
      var rowNumber = String(row[2]).trim();
      var rowNickname = String(row[3]).trim();
      if (rowClass === targetClass) {
        var sKey = rowNumber || rowNickname || ('idx_' + i);
        uniqueStudents[sKey] = true;
      }
    }
    studentCount = Object.keys(uniqueStudents).length;
  }

  // 3. 실험 기록 집계 (동전 / 주사위 분리)
  // 같은 학생(반+번호)의 중복 제출 시 가장 마지막 기록만 사용
  var coinRecords = {}; // sKey -> record
  var diceRecords = {}; // sKey -> record

  if (experimentSheet && experimentSheet.getLastRow() > 1) {
    var expValues = experimentSheet.getRange(2, 1, experimentSheet.getLastRow() - 1, experimentSheet.getLastColumn()).getValues();
    // Headers: [제출시각(0), 반(1), 번호(2), 닉네임(3), 모둠(4), 실험실(5), 예측값(6), 시행횟수(7), 결과(8), 상대도수(9), 전송ID(10)]
    for (var j = 0; j < expValues.length; j++) {
      var expRow = expValues[j];
      var expClass = String(expRow[1]).trim();
      if (expClass !== targetClass) continue;

      var expNumber = String(expRow[2]).trim();
      var expNickname = String(expRow[3]).trim();
      var sKey = expNumber || expNickname;
      if (!sKey) continue;

      var lab = String(expRow[5]).trim();
      var prediction = Number(expRow[6]) || 0;
      var trials = Number(expRow[7]) || 0;
      var countsRaw = expRow[8];
      var relativeFrequency = Number(expRow[9]) || 0;

      // 결과 JSON 파싱
      var countsObj = {};
      if (typeof countsRaw === 'object' && countsRaw !== null) {
        countsObj = countsRaw;
      } else if (typeof countsRaw === 'string' && countsRaw.trim()) {
        try {
          countsObj = JSON.parse(countsRaw);
        } catch (e) {
          countsObj = {};
        }
      }

      var recordItem = {
        key: sKey,
        number: Number(expNumber) || expNumber,
        nickname: expNickname,
        prediction: prediction,
        trials: trials,
        relativeFrequency: Number(relativeFrequency.toFixed(4)),
        counts: countsObj,
        seq: j, // 제출 순서
      };

      if (lab === 'lab1-coin') {
        coinRecords[sKey] = recordItem; // 덮어써서 가장 마지막 기록 유지
      } else if (lab === 'lab1-dice') {
        diceRecords[sKey] = recordItem; // 덮어써서 가장 마지막 기록 유지
      }
    }
  }

  // 4. 동전 데이터 집계 산출
  var lab1Coin = buildLabSummary(coinRecords, 'coin');

  // 5. 주사위 데이터 집계 산출 (1의 눈 기준)
  var lab1Dice = buildLabSummary(diceRecords, 'dice');

  // 6. 응답 객체 생성
  var result = {
    ok: true,
    updatedAt: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'),
    students: studentCount,
    lab1Coin: lab1Coin,
    lab1Dice: lab1Dice,
  };

  // 7. 10초간 캐시 저장
  try {
    cache.put(cacheKey, JSON.stringify(result), 10);
  } catch (cacheErr) {
    // 캐시 저장 실패 시 무시
  }

  return createJsonResponse(result);
}

/**
 * 개별 실험실(동전/주사위) 통계 빌드 헬퍼 함수
 */
function buildLabSummary(recordMap, labType) {
  var studentList = Object.keys(recordMap).map(function(k) {
    return recordMap[k];
  });

  var participants = studentList.length;

  if (participants === 0) {
    return {
      participants: 0,
      totalTrials: 0,
      totalHits: 0,
      classRate: 0,
      perStudent: [],
      cumulative: [],
      predictions: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    };
  }

  // 1) 제출 순서(seq)대로 정렬하여 cumulative(누적) 계산
  studentList.sort(function(a, b) {
    return a.seq - b.seq;
  });

  var cumTrials = 0;
  var cumHits = 0;
  var cumulative = [];

  for (var i = 0; i < studentList.length; i++) {
    var rec = studentList[i];
    cumTrials += rec.trials;

    var hits = 0;
    if (labType === 'coin') {
      if (rec.counts && rec.counts.heads !== undefined) {
        hits = Number(rec.counts.heads) || 0;
      } else {
        hits = Math.round(rec.trials * rec.relativeFrequency);
      }
    } else {
      // 주사위: 1의 눈 기준
      if (rec.counts && rec.counts['1'] !== undefined) {
        hits = Number(rec.counts['1']) || 0;
      } else if (rec.counts && rec.counts[1] !== undefined) {
        hits = Number(rec.counts[1]) || 0;
      } else {
        hits = Math.round(rec.trials * rec.relativeFrequency);
      }
    }

    cumHits += hits;
    var currentRate = cumTrials > 0 ? Number((cumHits / cumTrials).toFixed(4)) : 0;
    cumulative.push({
      trials: cumTrials,
      rate: currentRate,
    });
  }

  var totalTrials = cumTrials;
  var totalHits = cumHits;
  var classRate = totalTrials > 0 ? Number((totalHits / totalTrials).toFixed(4)) : 0;

  // 2) perStudent: 학생별 통계 (번호순 정렬)
  var perStudent = studentList.slice().sort(function(a, b) {
    var numA = typeof a.number === 'number' ? a.number : parseInt(a.number, 10);
    var numB = typeof b.number === 'number' ? b.number : parseInt(b.number, 10);
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
    return String(a.number).localeCompare(String(b.number));
  }).map(function(rec) {
    return {
      nickname: rec.nickname,
      number: rec.number,
      trials: rec.trials,
      rate: rec.relativeFrequency,
    };
  });

  // 3) predictions: 0~9%, 10~19%, ..., 90~100% 구간별 인원 11개
  var predictions = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (var j = 0; j < studentList.length; j++) {
    var p = studentList[j].prediction;
    var bucket = Math.min(10, Math.max(0, Math.floor(Number(p) / 10)));
    predictions[bucket]++;
  }

  return {
    participants: participants,
    totalTrials: totalTrials,
    totalHits: totalHits,
    classRate: classRate,
    perStudent: perStudent,
    cumulative: cumulative,
    predictions: predictions,
  };
}

/**
 * 4. 최근 500행 내 전송ID(clientId) 중복 여부 확인 헬퍼 함수
 */
function checkDuplicateClientId(sheet, idColumn, clientId) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return false; // 머리글만 있거나 비어있음

  // 최근 500개 행 범위 산출 (머리글 행 1 제외)
  var startRow = Math.max(2, lastRow - 499);
  var numRows = lastRow - startRow + 1;

  var range = sheet.getRange(startRow, idColumn, numRows, 1);
  var values = range.getValues();

  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]) === clientId) {
      return true; // 중복 발견
    }
  }

  return false;
}

/**
 * 5. JSON 응답 생성 헬퍼 함수
 */
function createJsonResponse(data) {
  var output = ContentService.createTextOutput(JSON.stringify(data));
  output.setMimeType(ContentService.MimeType.JSON);
  return output;
}

/**
 * 6. 테스트 데이터(반 = 99) 일괄 삭제 함수
 * Apps Script 편집기에서 수동 실행하여 모든 탭의 반 99 행을 아래에서 위로 지웁니다.
 */
function deleteTestData() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets();
  var totalDeleted = 0;

  for (var s = 0; s < sheets.length; s++) {
    var sheet = sheets[s];
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow <= 1 || lastCol < 1) continue;

    // 첫 행 머리글에서 '반' 열 위치 찾기
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var classColIndex = -1;
    for (var c = 0; c < headers.length; c++) {
      if (String(headers[c]).trim() === '반') {
        classColIndex = c;
        break;
      }
    }
    if (classColIndex === -1) continue;

    // 데이터 행 읽기 (2행 ~ 마지막 행)
    var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

    // 행 삭제 시 인덱스가 밀리지 않도록 아래에서 위로 순회하며 삭제
    for (var r = values.length - 1; r >= 0; r--) {
      if (String(values[r][classColIndex]).trim() === '99') {
        sheet.deleteRow(r + 2);
        totalDeleted++;
      }
    }
  }

  // 반 99 캐시 비우기
  try {
    CacheService.getScriptCache().remove('summary_class_99');
  } catch (cacheErr) {
    // 무시
  }

  Logger.log('반 99 테스트 데이터 총 ' + totalDeleted + '행이 삭제되었습니다.');
  return totalDeleted;
}
