/**
 * Database.js
 * จัดการฐานข้อมูล Google Sheets และตรรกะการคำนวณคะแนนสมรรถนะทางวิชาชีพครู
 * มหาวิทยาลัยราชภัฏพระนครศรีอยุธยา (ARU-SPC)
 */

var EVALUATOR_TYPES = [
  'อาจารย์นิเทศก์วิชาชีพครู',
  'อาจารย์นิเทศก์วิชาเอก',
  'ครูพี่เลี้ยง'
];

var SHEET_NAMES = {
  STUDENTS: 'Students',
  CONFIG: 'Config',
  LEGACY_EVALUATIONS: 'Evaluations'
};

var STUDENT_HEADERS = [
  'ปีการศึกษา',
  'รหัสนักศึกษา',
  'เลขบัตรประจำตัวประชาชน',
  'คำนำหน้า',
  'ชื่อ',
  'นามสกุล',
  'สาขาวิชา',
  'หมู่เรียน',
  'คณะ',
  'อัปเดตล่าสุด'
];

var QUESTION_KEYS = [
  // 1.1 การปฏิบัติหน้าที่ครู (5 ข้อ, เต็ม 20)
  'q1_1_1', 'q1_1_2', 'q1_1_3', 'q1_1_4', 'q1_1_5',
  // 1.2 การจัดการเรียนรู้ (6 ข้อ, เต็ม 24)
  'q1_2_1', 'q1_2_2', 'q1_2_3', 'q1_2_4', 'q1_2_5', 'q1_2_6',
  // 1.3 ความสัมพันธ์กับผู้ปกครองและชุมชน (4 ข้อ, เต็ม 16)
  'q1_3_1', 'q1_3_2', 'q1_3_3', 'q1_3_4',
  // 2.1 จรรยาบรรณต่อตนเอง (2 ข้อ, เต็ม 8)
  'q2_1_1', 'q2_1_2',
  // 2.2 จรรยาบรรณต่อวิชาชีพ (2 ข้อ, เต็ม 8)
  'q2_2_1', 'q2_2_2',
  // 2.3 จรรยาบรรณต่อผู้รับบริการ (2 ข้อ, เต็ม 8)
  'q2_3_1', 'q2_3_2',
  // 2.4 จรรยาบรรณต่อผู้ร่วมประกอบวิชาชีพ (2 ข้อ, เต็ม 8)
  'q2_4_1', 'q2_4_2',
  // 2.5 จรรยาบรรณต่อสังคม (2 ข้อ, เต็ม 8)
  'q2_5_1', 'q2_5_2'
];

var SCORE_GROUPS = {
  sum_1_1: { keys: ['q1_1_1', 'q1_1_2', 'q1_1_3', 'q1_1_4', 'q1_1_5'], max: 20, label: '1.1 การปฏิบัติหน้าที่ครู' },
  sum_1_2: { keys: ['q1_2_1', 'q1_2_2', 'q1_2_3', 'q1_2_4', 'q1_2_5', 'q1_2_6'], max: 24, label: '1.2 การจัดการเรียนรู้' },
  sum_1_3: { keys: ['q1_3_1', 'q1_3_2', 'q1_3_3', 'q1_3_4'], max: 16, label: '1.3 ความสัมพันธ์กับผู้ปกครองและชุมชน' },
  sum_2_1: { keys: ['q2_1_1', 'q2_1_2'], max: 8, label: '2.1 จรรยาบรรณต่อตนเอง' },
  sum_2_2: { keys: ['q2_2_1', 'q2_2_2'], max: 8, label: '2.2 จรรยาบรรณต่อวิชาชีพ' },
  sum_2_3: { keys: ['q2_3_1', 'q2_3_2'], max: 8, label: '2.3 จรรยาบรรณต่อผู้รับบริการ' },
  sum_2_4: { keys: ['q2_4_1', 'q2_4_2'], max: 8, label: '2.4 จรรยาบรรณต่อผู้ร่วมประกอบวิชาชีพ' },
  sum_2_5: { keys: ['q2_5_1', 'q2_5_2'], max: 8, label: '2.5 จรรยาบรรณต่อสังคม' }
};

var EVALUATION_HEADERS = [
  'รหัสการประเมิน',
  'วันเวลาที่ประเมิน',
  'ปีการศึกษา',
  'รหัสนักศึกษา',
  'เลขบัตรประจำตัวประชาชน',
  'ชื่อ-นามสกุลนักศึกษา',
  'สาขาวิชา',
  'คณะ',
  'ประเภทผู้ประเมิน',
  'คำนำหน้าชื่อผู้ประเมิน',
  'ชื่อ-นามสกุลผู้ประเมิน',
  'ชื่อสถานศึกษาที่ไปปฏิบัติการสอน',
  'อำเภอที่ตั้งสถานศึกษา',
  'จังหวัดที่ตั้งสถานศึกษา',
  'สถานศึกษาสังกัด',
  'ขนาดสถานศึกษา',
  'วิชาที่ปฏิบัติการสอน',
  'ความสัมพันธ์สาขาวิชาเอกกับวิชาที่สอน',
  // คะแนนรายข้อ 25 ข้อ
  '1.1.1', '1.1.2', '1.1.3', '1.1.4', '1.1.5',
  '1.2.1', '1.2.2', '1.2.3', '1.2.4', '1.2.5', '1.2.6',
  '1.3.1', '1.3.2', '1.3.3', '1.3.4',
  '2.1.1', '2.1.2',
  '2.2.1', '2.2.2',
  '2.3.1', '2.3.2',
  '2.4.1', '2.4.2',
  '2.5.1', '2.5.2',
  // คะแนนรวมแต่ละหัวข้อย่อย
  'รวม 1.1 (20)',
  'รวม 1.2 (24)',
  'รวม 1.3 (16)',
  'รวมด้านที่ 1 ปฏิบัติงาน (60)',
  'รวม 2.1 (8)',
  'รวม 2.2 (8)',
  'รวม 2.3 (8)',
  'รวม 2.4 (8)',
  'รวม 2.5 (8)',
  'รวมด้านที่ 2 ปฏิบัติตน (40)',
  'คะแนนรวมทั้งหมด (100)',
  'คำรับรองของผู้ประเมิน'
];

/**
 * ตรวจสอบประเภทผู้ประเมินและคืนชื่อชีตที่ถูกต้อง
 */
function resolveEvaluatorSheetName(evaluatorType) {
  var clean = String(evaluatorType || '').trim();
  if (EVALUATOR_TYPES.indexOf(clean) === -1) {
    return null;
  }
  return clean;
}

/**
 * แปลงข้อความ "ความสัมพันธ์ของสาขาวิชาเอกกับวิชาที่ปฏิบัติการสอน" เป็นรหัสตัวเลข 1, 2 หรือ 3
 * 1 = ตรงกับกลุ่มสาระฯ, 2 = สัมพันธ์กับกลุ่มสาระฯ, 3 = ไม่ตรง/ไม่สัมพันธ์กับกลุ่มสาระฯ
 */
function mapMajorRelationToCode(relationText) {
  var text = String(relationText || '').trim();
  if (!text) return '';
  // ตรวจ "ไม่ตรง" / "ไม่สัมพันธ์" ก่อน เพื่อไม่ให้จับซ้ำกับคำว่า "ตรง" หรือ "สัมพันธ์"
  if (text.indexOf('ไม่ตรง') !== -1 || text.indexOf('ไม่สัมพันธ์') !== -1 || /^\(?3\)?/.test(text)) {
    return 3;
  }
  if (text.indexOf('ตรงกับ') !== -1 || /^\(?1\)?/.test(text)) {
    return 1;
  }
  if (text.indexOf('สัมพันธ์กับ') !== -1 || /^\(?2\)?/.test(text)) {
    return 2;
  }
  return '';
}

/**
 * ล้างอักขระที่ไม่ใช่ตัวเลขออกจากเลขบัตรประชาชน
 */
function normalizeNationalId(val) {
  return String(val === null || val === undefined ? '' : val).replace(/\D/g, '').trim();
}

/**
 * คำนวณคะแนนรวมแต่ละหัวข้อย่อย ด้านที่ 1 ด้านที่ 2 และคะแนนรวมทั้งหมด (100 คะแนน)
 * ฟังก์ชันนี้เป็น Pure Function สามารถนำไปทดสอบ Unit Test ได้โดยตรง
 */
function calculateEvaluationScores(scoresObj) {
  if (!scoresObj || typeof scoresObj !== 'object') {
    throw new Error('ไม่พบข้อมูลคะแนนการประเมิน');
  }

  var parsed = {};
  for (var i = 0; i < QUESTION_KEYS.length; i++) {
    var key = QUESTION_KEYS[i];
    var raw = scoresObj[key];
    var num = Number(raw);
    if (!Number.isInteger(num) || num < 1 || num > 4) {
      throw new Error('กรุณาให้คะแนนครบทุกข้อ (1-4) — ขาดหรือไม่ถูกต้องที่ข้อ ' + key);
    }
    parsed[key] = num;
  }

  var result = {
    items: parsed,
    sum_1_1: 0,
    sum_1_2: 0,
    sum_1_3: 0,
    sum_part_1: 0,
    sum_2_1: 0,
    sum_2_2: 0,
    sum_2_3: 0,
    sum_2_4: 0,
    sum_2_5: 0,
    sum_part_2: 0,
    total_score: 0
  };

  var groupNames = Object.keys(SCORE_GROUPS);
  for (var g = 0; g < groupNames.length; g++) {
    var gName = groupNames[g];
    var keys = SCORE_GROUPS[gName].keys;
    var sum = 0;
    for (var k = 0; k < keys.length; k++) {
      sum += parsed[keys[k]];
    }
    result[gName] = sum;
  }

  result.sum_part_1 = result.sum_1_1 + result.sum_1_2 + result.sum_1_3;
  result.sum_part_2 = result.sum_2_1 + result.sum_2_2 + result.sum_2_3 + result.sum_2_4 + result.sum_2_5;
  result.total_score = result.sum_part_1 + result.sum_part_2;

  return result;
}

/**
 * คืนค่า Spreadsheet ฐานข้อมูล (รองรับทั้ง Container-bound และ Standalone Script)
 */
function getSpreadsheet() {
  // 1. ตรวจสอบว่ามีการตั้งค่า SPREADSHEET_ID ไว้ใน ScriptProperties หรือไม่
  var props = PropertiesService.getScriptProperties();
  var savedId = props.getProperty('SPREADSHEET_ID');
  if (savedId) {
    try {
      return SpreadsheetApp.openById(savedId);
    } catch (err) {
      Logger.log('ไม่สามารถเปิด Spreadsheet จาก SPREADSHEET_ID เดิมได้: ' + err.message);
    }
  }

  // 2. ถ้าเป็น Container-bound Script ใช้ getActiveSpreadsheet()
  try {
    var active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) {
      return active;
    }
  } catch (err2) {
    Logger.log('ไม่พบ ActiveSpreadsheet: ' + err2.message);
  }

  // 3. หากเป็น Standalone Script และยังไม่มี Sheet ให้สร้างไฟล์ฐานข้อมูลให้อัตโนมัติ
  var created = SpreadsheetApp.create('ฐานข้อมูลระบบประเมินสมรรถนะวิชาชีพครู_ARU-SPC');
  props.setProperty('SPREADSHEET_ID', created.getId());
  return created;
}

/**
 * ลบคอลัมน์ "ชื่อหน่วยงาน" ออกจากชีตประเมินเดิมโดยอัตโนมัติ (คงข้อมูลอื่นครบถ้วน)
 */
function migrateEvaluationSheetIfNeeded_(sheet) {
  if (!sheet) return;
  var lastCol = sheet.getLastColumn();
  if (lastCol < 12) return;
  var headers = sheet.getRange(1, 1, 1, Math.min(lastCol, 15)).getDisplayValues()[0];
  for (var c = 0; c < headers.length; c++) {
    if (String(headers[c] || '').trim() === 'ชื่อหน่วยงาน') {
      sheet.deleteColumn(c + 1);
      break;
    }
  }
}

/**
 * สร้างหรือดึงชีตสำหรับเก็บผลการประเมินตามประเภทผู้ประเมิน
 */
function ensureEvaluationSheet_(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.getRange(1, 1, 1, EVALUATION_HEADERS.length).setValues([EVALUATION_HEADERS]);
    styleHeaderRow_(sheet, EVALUATION_HEADERS.length);
    sheet.setFrozenRows(1);
    sheet.getRange('C:E').setNumberFormat('@');
  } else {
    migrateEvaluationSheetIfNeeded_(sheet);
  }
  return sheet;
}

/**
 * แยกชื่อ-นามสกุลออกจากกันด้วยช่องว่าง (สำหรับข้อมูลเดิมหรือไฟล์ที่รวมคอลัมน์มา)
 */
function splitFullName(fullName) {
  var cleaned = String(fullName || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return { first_name: '', last_name: '' };
  }
  var parts = cleaned.split(' ');
  var first = parts.shift() || '';
  var last = parts.join(' ');
  return { first_name: first, last_name: last };
}

/**
 * อัปเกรดโครงสร้างชีต Students เดิม (8 คอลัมน์: ชื่อ-นามสกุล) ให้เป็นรูปแบบใหม่ (10 คอลัมน์: ชื่อ, นามสกุล, หมู่เรียน) อัตโนมัติ
 */
function migrateStudentsSheetIfNeeded_(studentSheet) {
  if (!studentSheet) return;
  var lastCol = studentSheet.getLastColumn();
  if (lastCol === 0) {
    studentSheet.getRange(1, 1, 1, STUDENT_HEADERS.length).setValues([STUDENT_HEADERS]);
    styleHeaderRow_(studentSheet, STUDENT_HEADERS.length);
    studentSheet.setFrozenRows(1);
    studentSheet.getRange('A:C').setNumberFormat('@');
    studentSheet.getRange('H:H').setNumberFormat('@');
    return;
  }

  var h5 = String(studentSheet.getRange(1, 5).getDisplayValue() || '').trim();
  var h6 = String(studentSheet.getRange(1, 6).getDisplayValue() || '').trim();
  var h8 = String(studentSheet.getRange(1, 8).getDisplayValue() || '').trim();

  // หากยังเป็นโครงสร้างเดิม (คอลัมน์ 5 เป็น "ชื่อ-นามสกุล" และยังไม่มีคอลัมน์ "หมู่เรียน")
  if (h5 === 'ชื่อ-นามสกุล' && h8 !== 'หมู่เรียน') {
    var lastRow = studentSheet.getLastRow();
    var migratedRows = [];

    if (lastRow >= 2) {
      var oldData = studentSheet.getRange(2, 1, lastRow - 1, Math.min(lastCol, 8)).getDisplayValues();
      for (var i = 0; i < oldData.length; i++) {
        var r = oldData[i];
        var split = splitFullName(r[4]);
        migratedRows.push([
          String(r[0] || '').trim(),
          String(r[1] || '').trim(),
          normalizeNationalId(r[2]),
          String(r[3] || '').trim(),
          split.first_name,
          split.last_name,
          String(r[5] || '').trim(),
          '', // หมู่เรียน (ค่าเริ่มต้นว่างสำหรับข้อมูลเก่า)
          String(r[6] || '').trim(),
          String(r[7] || '').trim()
        ]);
      }
    }

    studentSheet.clearContents();
    studentSheet.getRange(1, 1, 1, STUDENT_HEADERS.length).setValues([STUDENT_HEADERS]);
    styleHeaderRow_(studentSheet, STUDENT_HEADERS.length);
    studentSheet.setFrozenRows(1);
    studentSheet.getRange('A:C').setNumberFormat('@');
    studentSheet.getRange('H:H').setNumberFormat('@');

    if (migratedRows.length > 0) {
      studentSheet.getRange(2, 1, migratedRows.length, 3).setNumberFormat('@');
      studentSheet.getRange(2, 8, migratedRows.length, 1).setNumberFormat('@');
      studentSheet.getRange(2, 1, migratedRows.length, STUDENT_HEADERS.length).setValues(migratedRows);
    }
  } else if (h5 !== 'ชื่อ' || h6 !== 'นามสกุล' || h8 !== 'หมู่เรียน') {
    // อัปเดตหัวตารางให้ครบ 10 คอลัมน์กรณีชีตยังไม่มีข้อมูล
    if (studentSheet.getLastRow() <= 1) {
      studentSheet.getRange(1, 1, 1, STUDENT_HEADERS.length).setValues([STUDENT_HEADERS]);
      styleHeaderRow_(studentSheet, STUDENT_HEADERS.length);
      studentSheet.setFrozenRows(1);
      studentSheet.getRange('A:C').setNumberFormat('@');
      studentSheet.getRange('H:H').setNumberFormat('@');
    }
  }
}

/**
 * ตรวจสอบและสร้างชีตทั้งหมดพร้อมหัวตารางหากยังไม่มี
 * แยกชีตผลการประเมินออกเป็น 3 ชีตตามประเภทผู้ประเมิน
 */
function ensureSheetsExist() {
  var ss = getSpreadsheet();

  // 1. Students Sheet (10 คอลัมน์: ปีการศึกษา, รหัสนักศึกษา, เลขบัตรฯ, คำนำหน้า, ชื่อ, นามสกุล, สาขาวิชา, หมู่เรียน, คณะ, อัปเดตล่าสุด)
  var studentSheet = ss.getSheetByName(SHEET_NAMES.STUDENTS);
  if (!studentSheet) {
    studentSheet = ss.insertSheet(SHEET_NAMES.STUDENTS);
    studentSheet.getRange(1, 1, 1, STUDENT_HEADERS.length).setValues([STUDENT_HEADERS]);
    styleHeaderRow_(studentSheet, STUDENT_HEADERS.length);
    studentSheet.setFrozenRows(1);
    // ตั้งฟอร์แมตคอลัมน์ ปีการศึกษา, รหัสนักศึกษา, เลขบัตรประชาชน และ หมู่เรียน เป็น Plain Text
    studentSheet.getRange('A:C').setNumberFormat('@');
    studentSheet.getRange('H:H').setNumberFormat('@');
  } else {
    migrateStudentsSheetIfNeeded_(studentSheet);
  }

  // 2. ชีตผลการประเมิน แยกตามประเภทผู้ประเมินทั้ง 3 ประเภท
  for (var t = 0; t < EVALUATOR_TYPES.length; t++) {
    ensureEvaluationSheet_(ss, EVALUATOR_TYPES[t]);
  }

  // 3. Config Sheet
  var configSheet = ss.getSheetByName(SHEET_NAMES.CONFIG);
  if (!configSheet) {
    configSheet = ss.insertSheet(SHEET_NAMES.CONFIG);
    configSheet.getRange(1, 1, 1, 3).setValues([['key', 'value', 'updated_at']]);
    styleHeaderRow_(configSheet, 3);
    configSheet.setFrozenRows(1);

    var nowStr = formatDateTimeThai_(new Date());
    var defaultHash = hashPassword_('admin1234');
    configSheet.getRange(2, 1, 2, 3).setValues([
      ['admin_password_hash', defaultHash, nowStr],
      ['system_title', 'ระบบการประเมินสมรรถนะทางวิชาชีพครู ด้านการปฏิบัติงานและการปฏิบัติตน ตามมาตรฐานวิชาชีพครู มหาวิทยาลัยราชภัฏพระนครศรีอยุธยา', nowStr]
    ]);
  }

  // ลบชีตเริ่มต้น "แผ่น1" หรือ "Sheet1" หากว่างเปล่าและมีชีตอื่นแล้ว
  var defaultSheet = ss.getSheetByName('Sheet1') || ss.getSheetByName('แผ่น1');
  if (defaultSheet && ss.getSheets().length > 5 && defaultSheet.getLastRow() === 0) {
    try {
      ss.deleteSheet(defaultSheet);
    } catch (e) {
      // ignore
    }
  }

  return ss;
}

/**
 * ตกแต่งแถวหัวตารางใน Google Sheets
 */
function styleHeaderRow_(sheet, colCount) {
  var headerRange = sheet.getRange(1, 1, 1, colCount);
  headerRange
    .setBackground('#8b1523')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setVerticalAlignment('middle')
    .setWrap(true);
  sheet.setRowHeight(1, 36);
}

/**
 * แปลงวันที่เป็นข้อความรูปแบบไทย (YYYY-MM-DD HH:mm:ss ตามโซนเวลา Asia/Bangkok)
 */
function formatDateTimeThai_(dateObj) {
  return Utilities.formatDate(dateObj || new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
}

/**
 * แฮชรหัสผ่านด้วย SHA-256
 */
function hashPassword_(plainText) {
  var rawHash = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    'ARU_SPC_SALT_2026::' + String(plainText),
    Utilities.Charset.UTF_8
  );
  return rawHash.map(function (byte) {
    var v = (byte < 0) ? byte + 256 : byte;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

/**
 * อ่านข้อมูลนักศึกษาทั้งหมดจากชีต Students (10 คอลัมน์)
 */
function readAllStudents_() {
  var ss = ensureSheetsExist();
  var sheet = ss.getSheetByName(SHEET_NAMES.STUDENTS);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return [];
  }

  var values = sheet.getRange(2, 1, lastRow - 1, STUDENT_HEADERS.length).getDisplayValues();
  var list = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var nid = normalizeNationalId(row[2]);
    var firstName = String(row[4] || '').trim();
    var lastName = String(row[5] || '').trim();
    var fullName = (firstName + (lastName ? ' ' + lastName : '')).trim();
    if (!nid && !fullName) continue;
    list.push({
      rowNumber: i + 2,
      academic_year: String(row[0] || '').trim(),
      student_id: String(row[1] || '').trim(),
      national_id: nid,
      prefix: String(row[3] || '').trim(),
      first_name: firstName,
      last_name: lastName,
      full_name: fullName,
      major: String(row[6] || '').trim(),
      section: String(row[7] || '').trim(),
      faculty: String(row[8] || '').trim(),
      updated_at: String(row[9] || '').trim()
    });
  }
  return list;
}

/**
 * อ่านข้อมูลผลการประเมินจากชีตที่ระบุ (รองรับทั้งรูปแบบปัจจุบัน 55 คอลัมน์ ไม่มีคอลัมน์ชื่อหน่วยงาน และชีตเก่า)
 */
function readEvaluationsFromSheet_(sheet, fallbackType) {
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 54) return [];

  var headerRow = sheet.getRange(1, 1, 1, Math.min(lastCol, 15)).getDisplayValues()[0].map(function (h) {
    return String(h || '').trim();
  });
  var hasTypeCol = headerRow[8] === 'ประเภทผู้ประเมิน';
  var hasOrgCol = headerRow.indexOf('ชื่อหน่วยงาน') !== -1;

  var typeOffset = hasTypeCol ? 1 : 0;
  var orgOffset = hasOrgCol ? 1 : 0;
  var metaCols = 17 + typeOffset + orgOffset; // ปัจจุบัน: 17 + 1 + 0 = 18 คอลัมน์
  var readCols = Math.min(lastCol, metaCols + QUESTION_KEYS.length + 12);

  var values = sheet.getRange(2, 1, lastRow - 1, readCols).getDisplayValues();
  var sheetName = sheet.getName();
  var list = [];

  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    if (!r[0]) continue;

    var evalType = hasTypeCol ? (String(r[8] || '').trim() || fallbackType) : fallbackType;
    var schoolStartIdx = 10 + typeOffset + orgOffset; // ปัจจุบัน: 11

    var itemScores = {};
    var scoreStartIdx = metaCols; // ปัจจุบัน: 18
    for (var q = 0; q < QUESTION_KEYS.length; q++) {
      itemScores[QUESTION_KEYS[q]] = Number(r[scoreStartIdx + q]) || 0;
    }

    var idxBase = scoreStartIdx + QUESTION_KEYS.length; // ปัจจุบัน: 43
    list.push({
      rowNumber: i + 2,
      sheet_name: sheetName,
      eval_id: String(r[0] || ''),
      timestamp: String(r[1] || ''),
      academic_year: String(r[2] || '').trim(),
      student_id: String(r[3] || '').trim(),
      national_id: normalizeNationalId(r[4]),
      student_name: String(r[5] || '').trim(),
      major: String(r[6] || '').trim(),
      faculty: String(r[7] || '').trim(),
      evaluator_type: evalType,
      evaluator_prefix: String(r[8 + typeOffset] || '').trim(),
      evaluator_name: String(r[9 + typeOffset] || '').trim(),
      school_name: String(r[schoolStartIdx] || '').trim(),
      school_district: String(r[schoolStartIdx + 1] || '').trim(),
      school_province: String(r[schoolStartIdx + 2] || '').trim(),
      school_affiliation: String(r[schoolStartIdx + 3] || '').trim(),
      school_size: String(r[schoolStartIdx + 4] || '').trim(),
      teaching_subject: String(r[schoolStartIdx + 5] || '').trim(),
      major_relation: String(r[schoolStartIdx + 6] || '').trim(),
      scores: itemScores,
      sum_1_1: Number(r[idxBase]) || 0,
      sum_1_2: Number(r[idxBase + 1]) || 0,
      sum_1_3: Number(r[idxBase + 2]) || 0,
      sum_part_1: Number(r[idxBase + 3]) || 0,
      sum_2_1: Number(r[idxBase + 4]) || 0,
      sum_2_2: Number(r[idxBase + 5]) || 0,
      sum_2_3: Number(r[idxBase + 6]) || 0,
      sum_2_4: Number(r[idxBase + 7]) || 0,
      sum_2_5: Number(r[idxBase + 8]) || 0,
      sum_part_2: Number(r[idxBase + 9]) || 0,
      total_score: Number(r[idxBase + 10]) || 0,
      certified: String(r[idxBase + 11] || '')
    });
  }

  return list;
}

/**
 * อ่านข้อมูลผลการประเมินทั้งหมดรวมจากทุกชีตประเภทผู้ประเมิน
 */
function readAllEvaluations_() {
  var ss = ensureSheetsExist();
  var all = [];

  for (var t = 0; t < EVALUATOR_TYPES.length; t++) {
    var typeName = EVALUATOR_TYPES[t];
    var sheet = ss.getSheetByName(typeName);
    if (sheet) {
      all = all.concat(readEvaluationsFromSheet_(sheet, typeName));
    }
  }

  // รองรับข้อมูลเก่าจากชีต Evaluations (ถ้ามีอยู่เดิม)
  var legacySheet = ss.getSheetByName(SHEET_NAMES.LEGACY_EVALUATIONS);
  if (legacySheet && legacySheet.getLastRow() >= 2) {
    all = all.concat(readEvaluationsFromSheet_(legacySheet, 'ไม่ระบุประเภท'));
  }

  return all;
}

/**
 * ตรวจสอบว่ามีข้อมูลการประเมินของนักศึกษา (เลขบัตรฯ + ปีการศึกษา) ในประเภทผู้ประเมินที่เลือกแล้วหรือไม่
 */
function findExistingEvaluationsForType(evaluations, nationalId, academicYear, evaluatorType) {
  var cleanId = normalizeNationalId(nationalId);
  var targetYear = String(academicYear || '').trim();
  var targetType = String(evaluatorType || '').trim();
  if (!Array.isArray(evaluations) || !cleanId || !targetType) return [];

  return evaluations.filter(function (e) {
    if (normalizeNationalId(e.national_id) !== cleanId) return false;
    if (String(e.evaluator_type || '').trim() !== targetType) return false;
    if (targetYear && String(e.academic_year || '').trim() !== targetYear) return false;
    return true;
  });
}

/**
 * ค้นหานักศึกษาด้วยเลขบัตรประจำตัวประชาชน พร้อมตรวจสอบข้อมูลในชีตของประเภทผู้ประเมินที่เลือก
 */
function findStudentByNationalId(nationalId, evaluatorType) {
  try {
    var cleanId = normalizeNationalId(nationalId);
    if (cleanId.length !== 13) {
      return {
        success: false,
        message: 'กรุณากรอกรหัสบัตรประจำตัวประชาชนให้ครบ 13 หลัก'
      };
    }

    var selectedType = resolveEvaluatorSheetName(evaluatorType) || '';
    var students = readAllStudents_();
    var matched = students.filter(function (s) {
      return s.national_id === cleanId;
    });

    if (matched.length === 0) {
      return {
        success: false,
        message: 'ไม่พบข้อมูลนักศึกษาที่มีเลขบัตรประจำตัวประชาชน ' + cleanId + ' ในระบบ กรุณาตรวจสอบอีกครั้งหรือติดต่อผู้ดูแลระบบ'
      };
    }

    // เรียงปีการศึกษาล่าสุดไว้ลำดับแรก
    matched.sort(function (a, b) {
      return String(b.academic_year).localeCompare(String(a.academic_year), 'th');
    });

    // อ่านผลการประเมินจากทุกชีตประเภทผู้ประเมิน (และตรวจสอบชีตของประเภทที่ผู้ใช้งานเลือก)
    var evals = readAllEvaluations_();
    var evalMap = {};
    var evalByYearAndType = {};
    for (var i = 0; i < evals.length; i++) {
      var e = evals[i];
      if (e.national_id === cleanId) {
        var key = e.academic_year || 'ALL';
        if (!evalMap[key]) evalMap[key] = [];
        var summaryItem = {
          eval_id: e.eval_id,
          timestamp: e.timestamp,
          evaluator_type: e.evaluator_type,
          evaluator_name: (e.evaluator_prefix + ' ' + e.evaluator_name).trim(),
          school_name: e.school_name,
          total_score: e.total_score
        };
        evalMap[key].push(summaryItem);

        if (!evalByYearAndType[key]) evalByYearAndType[key] = {};
        var tName = e.evaluator_type || 'ไม่ระบุประเภท';
        if (!evalByYearAndType[key][tName]) evalByYearAndType[key][tName] = [];
        evalByYearAndType[key][tName].push(summaryItem);
      }
    }

    var enriched = matched.map(function (st) {
      var history = evalMap[st.academic_year] || [];
      var byType = evalByYearAndType[st.academic_year] || {};
      var selectedTypeEvals = selectedType ? (byType[selectedType] || []) : [];

      return {
        academic_year: st.academic_year,
        student_id: st.student_id,
        national_id: st.national_id,
        prefix: st.prefix,
        first_name: st.first_name,
        last_name: st.last_name,
        full_name: st.full_name,
        display_name: (st.prefix ? st.prefix + ' ' : '') + st.full_name,
        major: st.major,
        section: st.section,
        faculty: st.faculty,
        previous_eval_count: history.length,
        previous_evals: history,
        evals_by_type: byType,
        selected_evaluator_type: selectedType,
        already_evaluated_in_selected_type: selectedTypeEvals.length > 0,
        selected_type_evals: selectedTypeEvals
      };
    });

    return {
      success: true,
      selected_evaluator_type: selectedType,
      already_evaluated: enriched[0].already_evaluated_in_selected_type,
      already_evaluated_message: enriched[0].already_evaluated_in_selected_type ? 'มีการกรอกข้อมูลเรียบร้อยแล้ว' : '',
      student: enriched[0],
      records: enriched
    };
  } catch (err) {
    return {
      success: false,
      message: 'เกิดข้อผิดพลาดในการค้นหาข้อมูล: ' + err.message
    };
  }
}

/**
 * บันทึกแบบประเมินสมรรถนะทางวิชาชีพครู โดยแยกบันทึกลงชีตตามประเภทผู้ประเมิน
 */
function submitEvaluation(payload) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    if (!payload || typeof payload !== 'object') {
      return { success: false, message: 'ข้อมูลที่ส่งมาไม่ถูกต้อง' };
    }

    var cleanId = normalizeNationalId(payload.national_id);
    if (cleanId.length !== 13) {
      return { success: false, message: 'เลขบัตรประจำตัวประชาชนนักศึกษาไม่ถูกต้อง' };
    }

    // ตรวจสอบประเภทผู้ประเมินและชื่อชีตปลายทาง
    var targetSheetName = resolveEvaluatorSheetName(payload.evaluator_type);
    if (!targetSheetName) {
      return {
        success: false,
        message: 'กรุณาเลือกประเภทของผู้ประเมิน (อาจารย์นิเทศก์วิชาชีพครู / อาจารย์นิเทศก์วิชาเอก / ครูพี่เลี้ยง)'
      };
    }

    // ตรวจสอบฟิลด์บังคับของผู้ประเมินและสถานศึกษา
    var requiredFields = [
      { key: 'evaluator_prefix', label: 'คำนำหน้าชื่อ ผู้ประเมิน' },
      { key: 'evaluator_name', label: 'ชื่อ-นามสกุล ผู้ประเมิน' },
      { key: 'school_name', label: 'ชื่อสถานศึกษาที่ผู้รับการประเมินไปปฏิบัติการสอน' },
      { key: 'school_district', label: 'อำเภอที่ตั้งของสถานศึกษา' },
      { key: 'school_province', label: 'จังหวัดที่ตั้งของสถานศึกษา' },
      { key: 'school_affiliation', label: 'สถานศึกษาสังกัด' },
      { key: 'school_size', label: 'ขนาดสถานศึกษา' },
      { key: 'teaching_subject', label: 'วิชาที่ปฏิบัติการสอนในสถานศึกษา' },
      { key: 'major_relation', label: 'ความสัมพันธ์ของสาขาวิชาเอก กับวิชาที่ปฏิบัติการสอน' }
    ];

    for (var f = 0; f < requiredFields.length; f++) {
      var val = String(payload[requiredFields[f].key] || '').trim();
      if (!val) {
        return { success: false, message: 'กรุณากรอกข้อมูล: ' + requiredFields[f].label };
      }
    }

    if (!payload.certified) {
      return { success: false, message: 'กรุณาติ๊กยืนยันคำรับรองของผู้ประเมินก่อนส่งข้อมูล' };
    }

    // ตรวจสอบว่านักศึกษามีอยู่จริงในชีต Students
    var students = readAllStudents_();
    var targetYear = String(payload.academic_year || '').trim();
    var student = null;
    for (var s = 0; s < students.length; s++) {
      if (students[s].national_id === cleanId) {
        if (!targetYear || students[s].academic_year === targetYear) {
          student = students[s];
          break;
        }
      }
    }
    if (!student) {
      return { success: false, message: 'ไม่พบข้อมูลนักศึกษาในระบบ ไม่สามารถบันทึกผลการประเมินได้' };
    }

    // คำนวณคะแนนรายหัวข้อย่อยและคะแนนรวม
    var calc = calculateEvaluationScores(payload.scores);

    var ss = ensureSheetsExist();
    var evalSheet = ensureEvaluationSheet_(ss, targetSheetName);

    // ตรวจสอบในชีตของประเภทผู้ประเมินที่เลือกว่ามีการกรอกข้อมูลของนักศึกษาคนนี้ในปีการศึกษานี้แล้วหรือยัง
    var existingInTargetSheet = readEvaluationsFromSheet_(evalSheet, targetSheetName);
    var duplicates = findExistingEvaluationsForType(
      existingInTargetSheet,
      student.national_id,
      student.academic_year,
      targetSheetName
    );
    if (duplicates.length > 0) {
      return {
        success: false,
        alreadyEvaluated: true,
        message: 'มีการกรอกข้อมูลเรียบร้อยแล้ว (ประเภทผู้ประเมิน: ' + targetSheetName + ')'
      };
    }

    var now = new Date();
    var timestampStr = formatDateTimeThai_(now);
    var evalId = 'EV-' + Utilities.formatDate(now, 'Asia/Bangkok', 'yyyyMMddHHmmss') + '-' + Math.floor(100 + Math.random() * 900);
    var studentDisplayName = (student.prefix ? student.prefix + ' ' : '') + student.full_name;

    var rowData = [
      evalId,
      timestampStr,
      student.academic_year,
      student.student_id,
      student.national_id,
      studentDisplayName,
      student.major,
      student.faculty,
      targetSheetName,
      String(payload.evaluator_prefix).trim(),
      String(payload.evaluator_name).trim(),
      String(payload.school_name).trim(),
      String(payload.school_district).trim(),
      String(payload.school_province).trim(),
      String(payload.school_affiliation).trim(),
      String(payload.school_size).trim(),
      String(payload.teaching_subject).trim(),
      String(payload.major_relation).trim()
    ];

    // เพิ่มคะแนนรายข้อ 25 ข้อ
    for (var q = 0; q < QUESTION_KEYS.length; q++) {
      rowData.push(calc.items[QUESTION_KEYS[q]]);
    }

    // เพิ่มคะแนนรวมแต่ละหัวข้อย่อย + ด้าน 1 + ด้าน 2 + รวมทั้งหมด + คำรับรอง
    rowData.push(
      calc.sum_1_1,
      calc.sum_1_2,
      calc.sum_1_3,
      calc.sum_part_1,
      calc.sum_2_1,
      calc.sum_2_2,
      calc.sum_2_3,
      calc.sum_2_4,
      calc.sum_2_5,
      calc.sum_part_2,
      calc.total_score,
      'รับรองแล้ว'
    );

    var nextRow = evalSheet.getLastRow() + 1;
    // บังคับคอลัมน์ ปีการศึกษา, รหัสนักศึกษา, เลขบัตรประชาชน เป็น Plain Text
    evalSheet.getRange(nextRow, 3, 1, 3).setNumberFormat('@');
    evalSheet.getRange(nextRow, 1, 1, rowData.length).setValues([rowData]);

    return {
      success: true,
      message: 'บันทึกผลการประเมินลงชีต "' + targetSheetName + '" เรียบร้อยแล้ว',
      receipt: {
        eval_id: evalId,
        timestamp: timestampStr,
        evaluator_type: targetSheetName,
        sheet_name: targetSheetName,
        student_name: studentDisplayName,
        student_id: student.student_id,
        major: student.major,
        academic_year: student.academic_year,
        evaluator_name: (String(payload.evaluator_prefix).trim() + ' ' + String(payload.evaluator_name).trim()).trim(),
        school_name: String(payload.school_name).trim(),
        scores_summary: {
          sum_1_1: calc.sum_1_1,
          sum_1_2: calc.sum_1_2,
          sum_1_3: calc.sum_1_3,
          sum_part_1: calc.sum_part_1,
          sum_2_1: calc.sum_2_1,
          sum_2_2: calc.sum_2_2,
          sum_2_3: calc.sum_2_3,
          sum_2_4: calc.sum_2_4,
          sum_2_5: calc.sum_2_5,
          sum_part_2: calc.sum_part_2,
          total_score: calc.total_score
        }
      }
    };
  } catch (err) {
    return {
      success: false,
      message: err.message || 'เกิดข้อผิดพลาดในการบันทึกผลการประเมิน'
    };
  } finally {
    try {
      lock.releaseLock();
    } catch (e) {
      // ignore
    }
  }
}

// สำหรับรองรับการรัน Unit Test ใน Node.js (ไม่กระทบ Google Apps Script)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    EVALUATOR_TYPES: EVALUATOR_TYPES,
    QUESTION_KEYS: QUESTION_KEYS,
    SCORE_GROUPS: SCORE_GROUPS,
    STUDENT_HEADERS: STUDENT_HEADERS,
    EVALUATION_HEADERS: EVALUATION_HEADERS,
    resolveEvaluatorSheetName: resolveEvaluatorSheetName,
    findExistingEvaluationsForType: findExistingEvaluationsForType,
    mapMajorRelationToCode: mapMajorRelationToCode,
    splitFullName: splitFullName,
    normalizeNationalId: normalizeNationalId,
    calculateEvaluationScores: calculateEvaluationScores
  };
}
