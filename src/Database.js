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

var ARU_SUPERVISOR_TYPES = [
  'อาจารย์นิเทศก์วิชาชีพครู',
  'อาจารย์นิเทศก์วิชาเอก'
];

var SHEET_NAMES = {
  STUDENTS: 'Students',
  USERS: 'Users',
  USER_ARU: 'UserARU',
  CONFIG: 'Config',
  LEGACY_EVALUATIONS: 'Evaluations'
};

var USER_HEADERS = [
  'email',
  'title',
  'name',
  'role',
  'is_active'
];

var USER_ARU_HEADERS = [
  'username_national_id',
  'national_id_masked',
  'password_hash',
  'email',
  'title',
  'name',
  'role',
  'is_active',
  'updated_at'
];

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

// =========================================================================
// ระบบเข้ารหัสเลขบัตรประจำตัวประชาชน (Authenticated HMAC-SHA256-CTR)
// กุญแจลับถูกเก็บแยกไว้ใน ScriptProperties เท่านั้น (ไม่เก็บใน Google Sheet)
// =========================================================================
var NID_ENC_PREFIX = 'ENC1:';
var NID_KEY_PROP = 'NID_ENCRYPTION_KEY';
var _nidKeyPairCache = {};
var _nidDecryptCache = {};
var _nidIvSeq = 0;
var _masterKeyMemo = null;
var _cachedSpreadsheet = null;
var _sheetsVerifiedInExec = false;
var _execDataCache = {
  students: null,
  users: null,
  usersAru: null,
  evals: null
};

var DATA_VER_KEYS = {
  STUDENTS: 'ARU_SPC_VER_STUDENTS',
  EVALS: 'ARU_SPC_VER_EVALS',
  USERS: 'ARU_SPC_VER_USERS',
  USER_ARU: 'ARU_SPC_VER_USER_ARU',
  CONFIG: 'ARU_SPC_VER_CONFIG'
};

function getDataVersion_(domain) {
  try {
    if (typeof CacheService === 'undefined' || !CacheService.getScriptCache) return '0';
    var key = DATA_VER_KEYS[domain] || ('ARU_SPC_VER_' + domain);
    return CacheService.getScriptCache().get(key) || '0';
  } catch (e) {
    return '0';
  }
}

function bumpDataVersion_(domain) {
  invalidateExecDataCache_(domain);
  try {
    if (typeof CacheService === 'undefined' || !CacheService.getScriptCache) return;
    var key = DATA_VER_KEYS[domain] || ('ARU_SPC_VER_' + domain);
    CacheService.getScriptCache().put(key, String(new Date().getTime()), 21600);
  } catch (e) {
    // ignore
  }
}

function invalidateExecDataCache_(domain) {
  if (!domain || domain === 'ALL') {
    _execDataCache.students = null;
    _execDataCache.users = null;
    _execDataCache.usersAru = null;
    _execDataCache.evals = null;
    return;
  }
  if (domain === 'STUDENTS') _execDataCache.students = null;
  if (domain === 'USERS') _execDataCache.users = null;
  if (domain === 'USER_ARU') _execDataCache.usersAru = null;
  if (domain === 'EVALS') _execDataCache.evals = null;
}

function resetSpreadsheetMemo_() {
  _cachedSpreadsheet = null;
  _sheetsVerifiedInExec = false;
  invalidateExecDataCache_('ALL');
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      CacheService.getScriptCache().remove('SHEETS_READY_USERS_V3');
    }
  } catch (e) {}
}

function bytesToHex_(bytes) {
  var out = [];
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : (bytes[i] & 0xff);
    out.push(('0' + b.toString(16)).slice(-2));
  }
  return out.join('');
}

function hexToBytes_(hex) {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  var out = [];
  for (var i = 0; i < hex.length; i += 2) {
    out.push(parseInt(hex.slice(i, i + 2), 16));
  }
  return out;
}

function hmacSha256Bytes_(messageStr, keyStr) {
  if (typeof Utilities !== 'undefined' && Utilities.computeHmacSha256Signature) {
    return Utilities.computeHmacSha256Signature(String(messageStr), String(keyStr));
  }
  // Fallback สำหรับ Node.js Unit Test
  var nodeCrypto = require('crypto');
  var buf = nodeCrypto.createHmac('sha256', String(keyStr)).update(String(messageStr), 'utf8').digest();
  return Array.prototype.slice.call(buf);
}

function sha256Hex_(messageStr) {
  if (typeof Utilities !== 'undefined' && Utilities.computeDigest) {
    return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(messageStr)));
  }
  var nodeCrypto = require('crypto');
  return nodeCrypto.createHash('sha256').update(String(messageStr), 'utf8').digest('hex');
}

function randomTokenSeed_() {
  _nidIvSeq++;
  var uid = (typeof Utilities !== 'undefined' && Utilities.getUuid)
    ? Utilities.getUuid()
    : (require('crypto').randomBytes(16).toString('hex'));
  return uid + '|' + new Date().getTime() + '|' + Math.random() + '|' + _nidIvSeq;
}

/**
 * เปรียบเทียบสตริงแบบ Constant-time ป้องกัน Timing Attack
 */
function constantTimeEqual_(a, b) {
  var sa = String(a === null || a === undefined ? '' : a);
  var sb = String(b === null || b === undefined ? '' : b);
  var diff = sa.length ^ sb.length;
  var len = Math.max(sa.length, sb.length);
  for (var i = 0; i < len; i++) {
    var ca = i < sa.length ? sa.charCodeAt(i) : 0;
    var cb = i < sb.length ? sb.charCodeAt(i) : 0;
    diff |= (ca ^ cb);
  }
  return diff === 0;
}

/**
 * ดึงหรือสร้าง Master Key 256-bit (เก็บแยกใน ScriptProperties เท่านั้น ไม่อยู่ใน Google Sheet)
 * แคชไว้ในหน่วยความจำระหว่างการทำงานเพื่อลดการเรียก PropertiesService ซ้ำซ้อน
 */
function getOrCreateMasterKey_(masterKeyOverride) {
  if (masterKeyOverride) return String(masterKeyOverride);
  if (_masterKeyMemo) return _masterKeyMemo;
  if (typeof PropertiesService !== 'undefined' && PropertiesService.getScriptProperties) {
    var props = PropertiesService.getScriptProperties();
    var existing = props.getProperty(NID_KEY_PROP);
    if (existing && existing.length >= 32) {
      _masterKeyMemo = existing;
      return existing;
    }
    var newKey = sha256Hex_(randomTokenSeed_() + '|' + randomTokenSeed_());
    props.setProperty(NID_KEY_PROP, newKey);
    _masterKeyMemo = newKey;
    return newKey;
  }
  return 'TEST_LOCAL_FALLBACK_MASTER_KEY_256BIT_ONLY_FOR_UNIT_TEST';
}

function getDerivedNidKeys_(masterKeyOverride) {
  var masterKey = getOrCreateMasterKey_(masterKeyOverride);
  if (_nidKeyPairCache[masterKey]) {
    return _nidKeyPairCache[masterKey];
  }
  var pair = {
    encKey: bytesToHex_(hmacSha256Bytes_('ARU-SPC-NID-ENC-V1', masterKey)),
    macKey: bytesToHex_(hmacSha256Bytes_('ARU-SPC-NID-MAC-V1', masterKey))
  };
  _nidKeyPairCache[masterKey] = pair;
  return pair;
}

/**
 * ตรวจสอบว่าค่าที่เก็บอยู่ในฐานข้อมูลถูกเข้ารหัสแล้วหรือไม่
 */
function isEncryptedNationalId(val) {
  return typeof val === 'string' && val.trim().indexOf(NID_ENC_PREFIX) === 0;
}

/**
 * เข้ารหัสเลขบัตรประจำตัวประชาชนด้วย Authenticated HMAC-SHA256-CTR (สุ่ม IV ทุกครั้ง + MAC 128-bit)
 * รูปแบบผลลัพธ์: ENC1:<ivHex>:<cipherHex>:<tagHex>
 */
function encryptNationalId(plainNationalId, masterKeyOverride) {
  var raw = String(plainNationalId === null || plainNationalId === undefined ? '' : plainNationalId).trim();
  if (!raw) return '';
  if (isEncryptedNationalId(raw)) {
    // หากส่งค่าที่เข้ารหัสอยู่แล้วเข้ามา ให้ถอดรหัสก่อนเพื่อความถูกต้อง
    var decoded = decryptNationalId(raw, masterKeyOverride);
    if (!decoded) return raw;
    raw = decoded;
  }
  var clean = normalizeNationalId(raw);
  if (!clean) return '';

  var keys = getDerivedNidKeys_(masterKeyOverride);
  var ivHex = sha256Hex_(randomTokenSeed_()).slice(0, 24); // 96-bit random IV
  var ptBytes = [];
  for (var i = 0; i < clean.length; i++) {
    ptBytes.push(clean.charCodeAt(i) & 0xff);
  }

  var ctBytes = [];
  var blockIdx = 0;
  var offset = 0;
  while (offset < ptBytes.length) {
    var ks = hmacSha256Bytes_(ivHex + ':' + blockIdx, keys.encKey);
    for (var j = 0; j < ks.length && offset < ptBytes.length; j++, offset++) {
      ctBytes.push((ptBytes[offset] & 0xff) ^ (ks[j] & 0xff));
    }
    blockIdx++;
  }

  var ctHex = bytesToHex_(ctBytes);
  var tagHex = bytesToHex_(hmacSha256Bytes_('ENC1:' + ivHex + ':' + ctHex, keys.macKey)).slice(0, 32);
  return NID_ENC_PREFIX + ivHex + ':' + ctHex + ':' + tagHex;
}

/**
 * ถอดรหัสเลขบัตรประจำตัวประชาชน (ตรวจสอบ MAC ป้องกันการปลอมแปลง และรองรับข้อมูลเดิมที่ยังไม่เข้ารหัส)
 */
function decryptNationalId(storedVal, masterKeyOverride) {
  var raw = String(storedVal === null || storedVal === undefined ? '' : storedVal).trim();
  if (!raw) return '';
  if (!isEncryptedNationalId(raw)) {
    return normalizeNationalId(raw);
  }

  var cacheKey = (masterKeyOverride ? String(masterKeyOverride).slice(0, 8) + '|' : '') + raw;
  if (_nidDecryptCache[cacheKey] !== undefined) {
    return _nidDecryptCache[cacheKey];
  }

  var parts = raw.split(':');
  if (parts.length !== 4 || parts[0] !== 'ENC1') {
    return '';
  }

  var ivHex = parts[1];
  var ctHex = parts[2];
  var tagHex = parts[3];
  var ctBytes = hexToBytes_(ctHex);
  if (!ivHex || ivHex.length !== 24 || !ctBytes || !tagHex || tagHex.length !== 32) {
    return '';
  }

  var keys = getDerivedNidKeys_(masterKeyOverride);
  var expectedTag = bytesToHex_(hmacSha256Bytes_('ENC1:' + ivHex + ':' + ctHex, keys.macKey)).slice(0, 32);
  if (!constantTimeEqual_(expectedTag, tagHex)) {
    if (typeof Logger !== 'undefined' && Logger.log) {
      Logger.log('คำเตือนความปลอดภัย: ตรวจพบข้อมูลเลขบัตรประชาชนที่ไม่ผ่านการตรวจสอบ MAC');
    }
    return '';
  }

  var chars = [];
  var blockIdx = 0;
  var offset = 0;
  while (offset < ctBytes.length) {
    var ks = hmacSha256Bytes_(ivHex + ':' + blockIdx, keys.encKey);
    for (var j = 0; j < ks.length && offset < ctBytes.length; j++, offset++) {
      chars.push(String.fromCharCode((ctBytes[offset] & 0xff) ^ (ks[j] & 0xff)));
    }
    blockIdx++;
  }

  var plain = normalizeNationalId(chars.join(''));
  _nidDecryptCache[cacheKey] = plain;
  return plain;
}

/**
 * ปิดบังเลขบัตรประชาชนบางส่วนสำหรับแสดงผลบนหน้าจอ (เช่น 1-XXXX-XXXXX-45-6)
 */
function maskNationalId(nationalId) {
  var d = normalizeNationalId(nationalId);
  if (d.length !== 13) return d ? 'X-XXXX-XXXXX-XX-X' : '-';
  return d.slice(0, 1) + '-XXXX-XXXXX-' + d.slice(10, 12) + '-' + d.slice(12, 13);
}

/**
 * ตรวจสอบสถานะการเข้ารหัสเลขบัตรประชาชนในฐานข้อมูลทั้งหมด
 */
function getNationalIdEncryptionStats_() {
  var ss = ensureSheetsExist();
  var targets = [
    { name: SHEET_NAMES.STUDENTS, col: 3 },
    { name: SHEET_NAMES.USER_ARU, col: 1 }
  ];
  for (var t = 0; t < EVALUATOR_TYPES.length; t++) {
    targets.push({ name: EVALUATOR_TYPES[t], col: 5 });
  }
  var legacySheet = ss.getSheetByName(SHEET_NAMES.LEGACY_EVALUATIONS);
  if (legacySheet && legacySheet.getLastRow() >= 2) {
    targets.push({ name: SHEET_NAMES.LEGACY_EVALUATIONS, col: 5 });
  }

  var total = 0;
  var encrypted = 0;
  var unencrypted = 0;

  for (var i = 0; i < targets.length; i++) {
    var sheet = ss.getSheetByName(targets[i].name);
    if (!sheet) continue;
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) continue;

    var vals = sheet.getRange(2, targets[i].col, lastRow - 1, 1).getDisplayValues();
    for (var r = 0; r < vals.length; r++) {
      var cell = String(vals[r][0] || '').trim();
      if (!cell) continue;
      total++;
      if (isEncryptedNationalId(cell)) {
        encrypted++;
      } else {
        unencrypted++;
      }
    }
  }

  return {
    total: total,
    encrypted: encrypted,
    unencrypted: unencrypted,
    allEncrypted: unencrypted === 0
  };
}

/**
 * เข้ารหัสเลขบัตรประจำตัวประชาชนเดิมทั้งหมดที่ยังไม่ถูกเข้ารหัสในฐานข้อมูลแบบอัตโนมัติ
 */
function encryptAllExistingNationalIds_() {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var ss = ensureSheetsExist();
    var targets = [
      { name: SHEET_NAMES.STUDENTS, col: 3 }
    ];
    for (var t = 0; t < EVALUATOR_TYPES.length; t++) {
      targets.push({ name: EVALUATOR_TYPES[t], col: 5 });
    }
    var legacySheet = ss.getSheetByName(SHEET_NAMES.LEGACY_EVALUATIONS);
    if (legacySheet && legacySheet.getLastRow() >= 2) {
      targets.push({ name: SHEET_NAMES.LEGACY_EVALUATIONS, col: 5 });
    }

    var newlyEncrypted = 0;
    var alreadyEncrypted = 0;

    for (var i = 0; i < targets.length; i++) {
      var sheet = ss.getSheetByName(targets[i].name);
      if (!sheet) continue;
      var lastRow = sheet.getLastRow();
      if (lastRow < 2) continue;

      var range = sheet.getRange(2, targets[i].col, lastRow - 1, 1);
      var vals = range.getDisplayValues();
      var changed = false;
      var updatedCol = [];

      for (var r = 0; r < vals.length; r++) {
        var cell = String(vals[r][0] || '').trim();
        if (!cell) {
          updatedCol.push(['']);
        } else if (isEncryptedNationalId(cell)) {
          alreadyEncrypted++;
          updatedCol.push([cell]);
        } else {
          var clean = normalizeNationalId(cell);
          if (clean) {
            updatedCol.push([encryptNationalId(clean)]);
            newlyEncrypted++;
            changed = true;
          } else {
            updatedCol.push([cell]);
          }
        }
      }

      if (changed) {
        range.setNumberFormat('@');
        range.setValues(updatedCol);
      }
    }

    if (newlyEncrypted > 0) {
      bumpDataVersion_('STUDENTS');
      bumpDataVersion_('EVALS');
      bumpDataVersion_('USER_ARU');
    }

    return {
      success: true,
      newlyEncrypted: newlyEncrypted,
      alreadyEncrypted: alreadyEncrypted,
      total: newlyEncrypted + alreadyEncrypted
    };
  } finally {
    try {
      lock.releaseLock();
    } catch (e) {
      // ignore
    }
  }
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
 * มีการแคชอ้างอิงไว้ในหน่วยความจำระหว่างการประมวลผล เพื่อไม่ต้องเปิดไฟล์ซ้ำหลายครั้ง
 */
function getSpreadsheet() {
  if (_cachedSpreadsheet) {
    return _cachedSpreadsheet;
  }

  // 1. ตรวจสอบว่ามีการตั้งค่า SPREADSHEET_ID ไว้ใน ScriptProperties หรือไม่
  var props = PropertiesService.getScriptProperties();
  var savedId = props.getProperty('SPREADSHEET_ID');
  if (savedId) {
    try {
      _cachedSpreadsheet = SpreadsheetApp.openById(savedId);
      return _cachedSpreadsheet;
    } catch (err) {
      Logger.log('ไม่สามารถเปิด Spreadsheet จาก SPREADSHEET_ID เดิมได้: ' + err.message);
    }
  }

  // 2. ถ้าเป็น Container-bound Script ใช้ getActiveSpreadsheet()
  try {
    var active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) {
      _cachedSpreadsheet = active;
      return active;
    }
  } catch (err2) {
    Logger.log('ไม่พบ ActiveSpreadsheet: ' + err2.message);
  }

  // 3. หากเป็น Standalone Script และยังไม่มี Sheet ให้สร้างไฟล์ฐานข้อมูลให้อัตโนมัติ
  var created = SpreadsheetApp.create('ฐานข้อมูลระบบประเมินสมรรถนะวิชาชีพครู_ARU-SPC');
  props.setProperty('SPREADSHEET_ID', created.getId());
  _cachedSpreadsheet = created;
  return created;
}

/**
 * คืนค่า Spreadsheet อย่างรวดเร็ว (ข้ามการรัน ensureSheetsExist ซ้ำหากตรวจโครงสร้างแล้วใน Cache)
 */
function getDatabaseSpreadsheet_() {
  if (_sheetsVerifiedInExec) {
    return getSpreadsheet();
  }
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      if (CacheService.getScriptCache().get('SHEETS_READY_USERS_V3') === '1') {
        _sheetsVerifiedInExec = true;
        return getSpreadsheet();
      }
    }
  } catch (e) {
    // fallback to ensureSheetsExist
  }
  return ensureSheetsExist();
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

  var headerRow = studentSheet.getRange(1, 1, 1, Math.max(Math.min(lastCol, 10), 8)).getDisplayValues()[0];
  var h5 = String(headerRow[4] || '').trim();
  var h6 = String(headerRow[5] || '').trim();
  var h8 = String(headerRow[7] || '').trim();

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
          encryptNationalId(normalizeNationalId(r[2])),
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
 * อัปเกรดโครงสร้างชีต Users เดิม (4 คอลัมน์: email, name, role, is_active)
 * ให้เป็นรูปแบบ 5 คอลัมน์ (email, title, name, role, is_active) โดยคงข้อมูลเดิมทั้งหมด
 */
function migrateUsersSheetIfNeeded_(usersSheet) {
  if (!usersSheet) return;
  var lastRow = usersSheet.getLastRow();
  if (lastRow === 0) {
    usersSheet.getRange(1, 1, 1, USER_HEADERS.length).setValues([USER_HEADERS]);
    styleHeaderRow_(usersSheet, USER_HEADERS.length);
    usersSheet.setFrozenRows(1);
    usersSheet.getRange('A:D').setNumberFormat('@');
    return;
  }

  var lastCol = usersSheet.getLastColumn();
  var headers = usersSheet.getRange(1, 1, 1, Math.max(lastCol, 5)).getDisplayValues()[0].map(function (h) {
    return String(h || '').trim().toLowerCase();
  });

  // หากยังเป็นโครงสร้างเดิม (คอลัมน์ที่ 2 คือ name และยังไม่มีคอลัมน์ title)
  if (headers[1] === 'name' && headers.indexOf('title') === -1) {
    var migrated = [];
    if (lastRow >= 2) {
      var oldData = usersSheet.getRange(2, 1, lastRow - 1, Math.min(lastCol, 4)).getDisplayValues();
      for (var i = 0; i < oldData.length; i++) {
        var r = oldData[i];
        var email = normalizeEmail(r[0]);
        var name = String(r[1] || '').trim();
        var role = String(r[2] || '').trim();
        var active = parseIsActive(r[3]);
        if (!email && !name) continue;
        migrated.push([email, '', name, role, active]);
      }
    }

    usersSheet.clearContents();
    usersSheet.getRange(1, 1, 1, USER_HEADERS.length).setValues([USER_HEADERS]);
    styleHeaderRow_(usersSheet, USER_HEADERS.length);
    usersSheet.setFrozenRows(1);
    usersSheet.getRange('A:D').setNumberFormat('@');
    usersSheet.setColumnWidth(1, 250);
    usersSheet.setColumnWidth(2, 130);
    usersSheet.setColumnWidth(3, 220);
    usersSheet.setColumnWidth(4, 210);
    usersSheet.setColumnWidth(5, 110);

    if (migrated.length > 0) {
      usersSheet.getRange(2, 1, migrated.length, 4).setNumberFormat('@');
      usersSheet.getRange(2, 1, migrated.length, USER_HEADERS.length).setValues(migrated);
    }
  } else if (headers[1] !== 'title') {
    if (lastRow <= 1) {
      usersSheet.getRange(1, 1, 1, USER_HEADERS.length).setValues([USER_HEADERS]);
      styleHeaderRow_(usersSheet, USER_HEADERS.length);
      usersSheet.setFrozenRows(1);
      usersSheet.getRange('A:D').setNumberFormat('@');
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

  // 3. Users Sheet (รายชื่อผู้มีสิทธิ์ประเมินสำหรับยืนยันตัวตน Email OTP: email, title, name, role, is_active)
  var usersSheet = ss.getSheetByName(SHEET_NAMES.USERS);
  if (!usersSheet) {
    usersSheet = ss.insertSheet(SHEET_NAMES.USERS);
    usersSheet.getRange(1, 1, 1, USER_HEADERS.length).setValues([USER_HEADERS]);
    styleHeaderRow_(usersSheet, USER_HEADERS.length);
    usersSheet.setFrozenRows(1);
    usersSheet.getRange('A:D').setNumberFormat('@');
    usersSheet.setColumnWidth(1, 250);
    usersSheet.setColumnWidth(2, 130);
    usersSheet.setColumnWidth(3, 220);
    usersSheet.setColumnWidth(4, 210);
    usersSheet.setColumnWidth(5, 110);
  } else {
    migrateUsersSheetIfNeeded_(usersSheet);
  }

  // 4. UserARU Sheet (บัญชี Login ของอาจารย์นิเทศก์วิชาชีพครู / อาจารย์นิเทศก์วิชาเอก)
  var userAruSheet = ss.getSheetByName(SHEET_NAMES.USER_ARU);
  if (!userAruSheet) {
    userAruSheet = ss.insertSheet(SHEET_NAMES.USER_ARU);
    userAruSheet.getRange(1, 1, 1, USER_ARU_HEADERS.length).setValues([USER_ARU_HEADERS]);
    styleHeaderRow_(userAruSheet, USER_ARU_HEADERS.length);
    userAruSheet.setFrozenRows(1);
    userAruSheet.getRange('A:G').setNumberFormat('@');
    userAruSheet.getRange('I:I').setNumberFormat('@');
    userAruSheet.setColumnWidth(1, 210);
    userAruSheet.setColumnWidth(2, 160);
    userAruSheet.setColumnWidth(3, 210);
    userAruSheet.setColumnWidth(4, 230);
    userAruSheet.setColumnWidth(5, 130);
    userAruSheet.setColumnWidth(6, 210);
    userAruSheet.setColumnWidth(7, 250);
    userAruSheet.setColumnWidth(8, 100);
    userAruSheet.setColumnWidth(9, 160);
  } else if (userAruSheet.getLastRow() === 0) {
    userAruSheet.getRange(1, 1, 1, USER_ARU_HEADERS.length).setValues([USER_ARU_HEADERS]);
    styleHeaderRow_(userAruSheet, USER_ARU_HEADERS.length);
    userAruSheet.setFrozenRows(1);
    userAruSheet.getRange('A:G').setNumberFormat('@');
  }

  // 5. Config Sheet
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
  if (defaultSheet && ss.getSheets().length > 7 && defaultSheet.getLastRow() === 0) {
    try {
      ss.deleteSheet(defaultSheet);
    } catch (e) {
      // ignore
    }
  }

  _sheetsVerifiedInExec = true;
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      CacheService.getScriptCache().put('SHEETS_READY_USERS_V3', '1', 21600);
    }
  } catch (e) {}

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
 * ปรับรูปแบบอีเมลเป็นตัวพิมพ์เล็กและตัดช่องว่าง
 */
function normalizeEmail(val) {
  return String(val === null || val === undefined ? '' : val).trim().toLowerCase();
}

/**
 * แปลงค่าคอลัมน์ is_active เป็น boolean (รองรับ TRUE, 1, yes, active, ใช้งาน)
 */
function parseIsActive(val) {
  if (val === true || val === 1) return true;
  if (val === false || val === 0 || val === null || val === undefined) return false;
  var s = String(val).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes' || s === 'y' || s === 'active' || s === 'ใช้งาน' || s === 'เปิดใช้งาน';
}

/**
 * แปลงคอลัมน์ role เป็นรายการประเภทผู้ประเมินที่อนุญาต
 * หากเว้นว่างหรือระบุ "ทั้งหมด" / "all" จะอนุญาตทั้ง 3 ประเภท
 */
function parseAllowedRoles(roleVal) {
  var raw = String(roleVal === null || roleVal === undefined ? '' : roleVal).trim();
  if (!raw) return EVALUATOR_TYPES.slice();
  var lower = raw.toLowerCase();
  if (lower === 'all' || lower === 'ทั้งหมด' || lower === 'ทุกประเภท' || lower === 'evaluator' || lower === 'admin' || lower === 'ผู้ประเมิน') {
    return EVALUATOR_TYPES.slice();
  }

  var parts = raw.split(/[,;|/]+/).map(function (p) { return p.trim(); }).filter(Boolean);
  var allowed = [];
  for (var i = 0; i < parts.length; i++) {
    var matched = resolveEvaluatorSheetName(parts[i]);
    if (matched && allowed.indexOf(matched) === -1) {
      allowed.push(matched);
    }
  }
  return allowed.length > 0 ? allowed : EVALUATOR_TYPES.slice();
}

/**
 * อ่านข้อมูลผู้มีสิทธิ์ประเมินทั้งหมดจากชีต Users (email, title, name, role, is_active)
 */
function readAllUsers_() {
  if (_execDataCache.users !== null) return _execDataCache.users;
  var ss = getDatabaseSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAMES.USERS);
  if (!sheet) {
    ss = ensureSheetsExist();
    sheet = ss.getSheetByName(SHEET_NAMES.USERS);
    if (!sheet) return [];
  }
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    _execDataCache.users = [];
    return _execDataCache.users;
  }

  var values = sheet.getRange(2, 1, lastRow - 1, USER_HEADERS.length).getDisplayValues();
  var list = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var email = normalizeEmail(row[0]);
    if (!email) continue;
    var title = String(row[1] || '').trim();
    var name = String(row[2] || '').trim();
    var role = String(row[3] || '').trim();
    var active = parseIsActive(row[4]);
    list.push({
      rowNumber: i + 2,
      email: email,
      title: title,
      name: name,
      display_name: ((title ? title + ' ' : '') + name).trim() || email,
      role: role,
      allowed_roles: parseAllowedRoles(role),
      is_active: active
    });
  }
  _execDataCache.users = list;
  return list;
}

/**
 * กรองสิทธิ์ให้เหลือเฉพาะอาจารย์นิเทศก์วิชาชีพครู และ/หรือ อาจารย์นิเทศก์วิชาเอก (ไม่อนุญาตครูพี่เลี้ยง)
 */
function filterAruSupervisorRoles(roleVal) {
  var all = parseAllowedRoles(roleVal);
  return all.filter(function (r) {
    return ARU_SUPERVISOR_TYPES.indexOf(r) !== -1;
  });
}

/**
 * อ่านข้อมูลบัญชีอาจารย์นิเทศก์ทั้งหมดจากชีต UserARU
 */
function readAllUserAru_() {
  if (_execDataCache.usersAru !== null) return _execDataCache.usersAru;
  var ss = getDatabaseSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAMES.USER_ARU);
  if (!sheet) {
    ss = ensureSheetsExist();
    sheet = ss.getSheetByName(SHEET_NAMES.USER_ARU);
    if (!sheet) return [];
  }
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    _execDataCache.usersAru = [];
    return _execDataCache.usersAru;
  }

  var values = sheet.getRange(2, 1, lastRow - 1, USER_ARU_HEADERS.length).getDisplayValues();
  var list = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var rawNid = String(row[0] || '').trim();
    var nid = rawNid ? decryptNationalId(rawNid) : '';
    var email = normalizeEmail(row[3]);
    if (!nid && !email) continue;
    var title = String(row[4] || '').trim();
    var name = String(row[5] || '').trim();
    var role = String(row[6] || '').trim() || ARU_SUPERVISOR_TYPES.join(', ');
    var allowedAru = filterAruSupervisorRoles(role);
    if (allowedAru.length === 0) {
      allowedAru = ARU_SUPERVISOR_TYPES.slice();
    }
    list.push({
      rowNumber: i + 2,
      raw_national_id: rawNid,
      is_encrypted: rawNid ? isEncryptedNationalId(rawNid) : true,
      national_id: nid,
      national_id_masked: String(row[1] || '').trim() || (nid ? maskNationalId(nid) : ''),
      password_hash: String(row[2] || '').trim(),
      email: email,
      title: title,
      name: name,
      display_name: ((title ? title + ' ' : '') + name).trim() || email,
      role: allowedAru.join(', '),
      allowed_roles: allowedAru,
      is_active: parseIsActive(row[7]),
      updated_at: String(row[8] || '').trim()
    });
  }
  _execDataCache.usersAru = list;
  return list;
}

/**
 * ค้นหาบัญชีอาจารย์นิเทศก์จากเลขบัตรประจำตัวประชาชนในชีต UserARU
 */
function findUserAruByNationalId_(nationalId) {
  var cleanId = normalizeNationalId(nationalId);
  if (cleanId.length !== 13) return null;
  var list = readAllUserAru_();
  for (var i = 0; i < list.length; i++) {
    if (list[i].national_id === cleanId) {
      return list[i];
    }
  }
  return null;
}

/**
 * ค้นหาบัญชีอาจารย์นิเทศก์จากอีเมลในชีต UserARU
 */
function findUserAruByEmail_(email) {
  var target = normalizeEmail(email);
  if (!target) return null;
  var list = readAllUserAru_();
  for (var i = 0; i < list.length; i++) {
    if (list[i].email === target) {
      return list[i];
    }
  }
  return null;
}

/**
 * ค้นหาผู้มีสิทธิ์ประเมินจากอีเมลในชีต Users
 */
function findUserByEmail_(email) {
  var target = normalizeEmail(email);
  if (!target) return null;
  var users = readAllUsers_();
  for (var i = 0; i < users.length; i++) {
    if (users[i].email === target) {
      return users[i];
    }
  }
  return null;
}

/**
 * อ่านข้อมูลนักศึกษาทั้งหมดจากชีต Students (10 คอลัมน์)
 */
function readAllStudents_() {
  if (_execDataCache.students !== null) return _execDataCache.students;
  var ss = getDatabaseSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAMES.STUDENTS);
  if (!sheet) {
    ss = ensureSheetsExist();
    sheet = ss.getSheetByName(SHEET_NAMES.STUDENTS);
    if (!sheet) return [];
  }
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    _execDataCache.students = [];
    return _execDataCache.students;
  }

  var values = sheet.getRange(2, 1, lastRow - 1, STUDENT_HEADERS.length).getDisplayValues();
  var list = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var rawNid = String(row[2] || '').trim();
    var nid = rawNid ? decryptNationalId(rawNid) : '';
    var firstName = String(row[4] || '').trim();
    var lastName = String(row[5] || '').trim();
    var fullName = (firstName + (lastName ? ' ' + lastName : '')).trim();
    if (!nid && !fullName) continue;
    list.push({
      rowNumber: i + 2,
      academic_year: String(row[0] || '').trim(),
      student_id: String(row[1] || '').trim(),
      raw_national_id: rawNid,
      is_encrypted: rawNid ? isEncryptedNationalId(rawNid) : true,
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
  _execDataCache.students = list;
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

  var readCols = Math.min(lastCol, EVALUATION_HEADERS.length + 1);
  // อ่านหัวตารางพร้อมข้อมูลทั้งหมดใน 1 ครั้งเพื่อลดการเรียก Google Sheets RPC
  var allValues = sheet.getRange(1, 1, lastRow, readCols).getDisplayValues();
  var headerRow = allValues[0].slice(0, Math.min(readCols, 15)).map(function (h) {
    return String(h || '').trim();
  });
  var hasTypeCol = headerRow[8] === 'ประเภทผู้ประเมิน';
  var hasOrgCol = headerRow.indexOf('ชื่อหน่วยงาน') !== -1;

  var typeOffset = hasTypeCol ? 1 : 0;
  var orgOffset = hasOrgCol ? 1 : 0;
  var metaCols = 17 + typeOffset + orgOffset; // ปัจจุบัน: 17 + 1 + 0 = 18 คอลัมน์
  var sheetName = sheet.getName();
  var list = [];

  for (var i = 1; i < allValues.length; i++) {
    var r = allValues[i];
    if (!r[0]) continue;

    var evalType = hasTypeCol ? (String(r[8] || '').trim() || fallbackType) : fallbackType;
    var schoolStartIdx = 10 + typeOffset + orgOffset; // ปัจจุบัน: 11

    var itemScores = {};
    var scoreStartIdx = metaCols; // ปัจจุบัน: 18
    for (var q = 0; q < QUESTION_KEYS.length; q++) {
      itemScores[QUESTION_KEYS[q]] = Number(r[scoreStartIdx + q]) || 0;
    }

    var idxBase = scoreStartIdx + QUESTION_KEYS.length; // ปัจจุบัน: 43
    var rawNid = String(r[4] || '').trim();
    list.push({
      rowNumber: i + 1,
      sheet_name: sheetName,
      eval_id: String(r[0] || ''),
      timestamp: String(r[1] || ''),
      academic_year: String(r[2] || '').trim(),
      student_id: String(r[3] || '').trim(),
      raw_national_id: rawNid,
      is_encrypted: rawNid ? isEncryptedNationalId(rawNid) : true,
      national_id: rawNid ? decryptNationalId(rawNid) : '',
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
  if (_execDataCache.evals !== null) return _execDataCache.evals;
  var ss = getDatabaseSpreadsheet_();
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

  _execDataCache.evals = all;
  return all;
}

/**
 * อ่านเฉพาะประวัติสรุปการประเมินของเลขบัตรประชาชนเป้าหมาย (เร็วกว่า readAllEvaluations_ เพราะข้ามการแตกคะแนน 25 ข้อของคนอื่น)
 */
function readEvalSummariesForNationalId_(cleanId) {
  var ss = getDatabaseSpreadsheet_();
  var sheetsToScan = [];
  for (var t = 0; t < EVALUATOR_TYPES.length; t++) {
    var s = ss.getSheetByName(EVALUATOR_TYPES[t]);
    if (s) sheetsToScan.push({ sheet: s, fallbackType: EVALUATOR_TYPES[t] });
  }
  var legacySheet = ss.getSheetByName(SHEET_NAMES.LEGACY_EVALUATIONS);
  if (legacySheet && legacySheet.getLastRow() >= 2) {
    sheetsToScan.push({ sheet: legacySheet, fallbackType: 'ไม่ระบุประเภท' });
  }

  var evalMap = {};
  var evalByYearAndType = {};

  for (var idx = 0; idx < sheetsToScan.length; idx++) {
    var sheet = sheetsToScan[idx].sheet;
    var fallbackType = sheetsToScan[idx].fallbackType;
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow < 2 || lastCol < 54) continue;

    var readCols = Math.min(lastCol, EVALUATION_HEADERS.length + 1);
    var allValues = sheet.getRange(1, 1, lastRow, readCols).getDisplayValues();
    var headerRow = allValues[0].slice(0, Math.min(readCols, 15)).map(function (h) {
      return String(h || '').trim();
    });
    var hasTypeCol = headerRow[8] === 'ประเภทผู้ประเมิน';
    var hasOrgCol = headerRow.indexOf('ชื่อหน่วยงาน') !== -1;
    var typeOffset = hasTypeCol ? 1 : 0;
    var orgOffset = hasOrgCol ? 1 : 0;
    var metaCols = 17 + typeOffset + orgOffset;
    var schoolStartIdx = 10 + typeOffset + orgOffset;
    var totalScoreIdx = metaCols + QUESTION_KEYS.length + 10;

    for (var i = 1; i < allValues.length; i++) {
      var r = allValues[i];
      if (!r[0]) continue;
      var rawNid = String(r[4] || '').trim();
      if (!rawNid) continue;
      if (decryptNationalId(rawNid) !== cleanId) continue;

      var acadYear = String(r[2] || '').trim() || 'ALL';
      var evalType = hasTypeCol ? (String(r[8] || '').trim() || fallbackType) : fallbackType;
      var evPrefix = String(r[8 + typeOffset] || '').trim();
      var evName = String(r[9 + typeOffset] || '').trim();
      var summaryItem = {
        eval_id: String(r[0] || ''),
        timestamp: String(r[1] || ''),
        evaluator_type: evalType,
        evaluator_name: (evPrefix + ' ' + evName).trim(),
        school_name: String(r[schoolStartIdx] || '').trim(),
        total_score: Number(r[totalScoreIdx]) || 0
      };

      if (!evalMap[acadYear]) evalMap[acadYear] = [];
      evalMap[acadYear].push(summaryItem);

      if (!evalByYearAndType[acadYear]) evalByYearAndType[acadYear] = {};
      var tKey = evalType || 'ไม่ระบุประเภท';
      if (!evalByYearAndType[acadYear][tKey]) evalByYearAndType[acadYear][tKey] = [];
      evalByYearAndType[acadYear][tKey].push(summaryItem);
    }
  }

  return { evalMap: evalMap, evalByYearAndType: evalByYearAndType };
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
 * ค้นหานักศึกษาด้วยเลขบัตรประจำตัวประชาชน พร้อมตรวจสอบสิทธิ์ผู้ประเมินจาก Email OTP และตรวจสอบข้อมูลในชีตของประเภทผู้ประเมินที่เลือก
 * มีแคชแบบ Keyed-Hash (ไม่เก็บเลขบัตรจริง) เพื่อเร่งความเร็วในการค้นหาซ้ำและสลับประเภทผู้ประเมิน
 */
function findStudentByNationalId(nationalId, evaluatorType, evalToken) {
  try {
    var auth = requireActiveEvaluatorSession_(evalToken);
    if (!auth.ok) {
      return {
        success: false,
        unauthorized: true,
        message: auth.message
      };
    }

    var cleanId = normalizeNationalId(nationalId);
    if (cleanId.length !== 13) {
      return {
        success: false,
        message: 'กรุณากรอกรหัสบัตรประจำตัวประชาชนให้ครบ 13 หลัก'
      };
    }

    var selectedType = resolveEvaluatorSheetName(evaluatorType) || '';
    if (selectedType && auth.user.allowed_roles.indexOf(selectedType) === -1) {
      return {
        success: false,
        message: 'บัญชีของท่านได้รับสิทธิ์ประเมินเฉพาะประเภท: ' + auth.user.allowed_roles.join(', ')
      };
    }

    // ตรวจสอบแคชระดับนักศึกษา (คีย์ใช้ HMAC ของเลขบัตร + เวอร์ชันข้อมูล และเก็บเฉพาะข้อมูลปิดบัง/เข้ารหัสแล้ว)
    var lookupCacheKey = '';
    var baseRecords = null;
    try {
      if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
        var verS = getDataVersion_('STUDENTS');
        var verE = getDataVersion_('EVALS');
        var idMac = bytesToHex_(hmacSha256Bytes_('STU_LKP:' + cleanId, getDerivedNidKeys_().macKey)).slice(0, 32);
        lookupCacheKey = 'STU_LKP_' + verS + '_' + verE + '_' + idMac;
        var cachedStr = CacheService.getScriptCache().get(lookupCacheKey);
        if (cachedStr) {
          baseRecords = JSON.parse(cachedStr);
        }
      }
    } catch (cacheReadErr) {
      baseRecords = null;
    }

    if (!baseRecords) {
      var students = readAllStudents_();
      var matched = students.filter(function (s) {
        return s.national_id === cleanId;
      });

      if (matched.length === 0) {
        return {
          success: false,
          message: 'ไม่พบข้อมูลนักศึกษาที่มีเลขบัตรประจำตัวประชาชน ' + maskNationalId(cleanId) + ' ในระบบ กรุณาตรวจสอบอีกครั้งหรือติดต่อผู้ดูแลระบบ'
        };
      }

      // เรียงปีการศึกษาล่าสุดไว้ลำดับแรก
      matched.sort(function (a, b) {
        return String(b.academic_year).localeCompare(String(a.academic_year), 'th');
      });

      // อ่านเฉพาะสรุปประวัติการประเมินของนักศึกษาคนนี้ (ไม่ต้องแตกคะแนน 25 ข้อของคนอื่น)
      var evalSummaryData = readEvalSummariesForNationalId_(cleanId);
      var evalMap = evalSummaryData.evalMap;
      var evalByYearAndType = evalSummaryData.evalByYearAndType;

      baseRecords = matched.map(function (st) {
        var history = evalMap[st.academic_year] || [];
        var byType = evalByYearAndType[st.academic_year] || {};
        var studentRef = (st.is_encrypted && st.raw_national_id) ? st.raw_national_id : encryptNationalId(st.national_id);

        return {
          academic_year: st.academic_year,
          student_id: st.student_id,
          masked_national_id: maskNationalId(st.national_id),
          student_ref: studentRef,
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
          evals_by_type: byType
        };
      });

      if (lookupCacheKey) {
        try {
          CacheService.getScriptCache().put(lookupCacheKey, JSON.stringify(baseRecords), 180);
        } catch (cacheWriteErr) {
          // ignore cache size limit
        }
      }
    }

    var enriched = baseRecords.map(function (rec) {
      var byType = rec.evals_by_type || {};
      var selectedTypeEvals = selectedType ? (byType[selectedType] || []) : [];
      return {
        academic_year: rec.academic_year,
        student_id: rec.student_id,
        masked_national_id: rec.masked_national_id,
        student_ref: rec.student_ref,
        prefix: rec.prefix,
        first_name: rec.first_name,
        last_name: rec.last_name,
        full_name: rec.full_name,
        display_name: rec.display_name,
        major: rec.major,
        section: rec.section,
        faculty: rec.faculty,
        previous_eval_count: rec.previous_eval_count,
        previous_evals: rec.previous_evals,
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
 * บันทึกแบบประเมินสมรรถนะทางวิชาชีพครู โดยตรวจสอบสิทธิ์ Email OTP และแยกบันทึกลงชีตตามประเภทผู้ประเมิน
 */
function submitEvaluation(payload, evalToken) {
  var lock = LockService.getScriptLock();
  try {
    var token = evalToken || (payload && payload.eval_token) || '';
    var auth = requireActiveEvaluatorSession_(token);
    if (!auth.ok) {
      return {
        success: false,
        unauthorized: true,
        message: auth.message
      };
    }

    lock.waitLock(15000);

    if (!payload || typeof payload !== 'object') {
      return { success: false, message: 'ข้อมูลที่ส่งมาไม่ถูกต้อง' };
    }

    var cleanId = decryptNationalId(payload.student_ref || payload.national_id);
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

    if (auth.user.allowed_roles.indexOf(targetSheetName) === -1) {
      return {
        success: false,
        message: 'บัญชีของท่านไม่มีสิทธิ์ประเมินในประเภท "' + targetSheetName + '" (สิทธิ์ที่ได้รับ: ' + auth.user.allowed_roles.join(', ') + ')'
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

    var ss = getDatabaseSpreadsheet_();
    var evalSheet = ss.getSheetByName(targetSheetName);
    if (!evalSheet) {
      evalSheet = ensureEvaluationSheet_(ss, targetSheetName);
    }

    // ตรวจสอบในชีตของประเภทผู้ประเมินที่เลือกแบบรวดเร็ว (อ่านเฉพาะคอลัมน์ 1-9 แทนการอ่านทั้ง 55 คอลัมน์)
    var evalLastRow = evalSheet.getLastRow();
    if (evalLastRow >= 2) {
      var checkCols = Math.min(evalSheet.getLastColumn(), 9);
      var dupRows = evalSheet.getRange(2, 1, evalLastRow - 1, checkCols).getDisplayValues();
      for (var d = 0; d < dupRows.length; d++) {
        var dr = dupRows[d];
        if (!dr[0]) continue;
        if (String(dr[2] || '').trim() !== student.academic_year) continue;
        var rowType = checkCols >= 9 ? (String(dr[8] || '').trim() || targetSheetName) : targetSheetName;
        if (rowType !== targetSheetName) continue;
        if (decryptNationalId(dr[4]) === student.national_id) {
          return {
            success: false,
            alreadyEvaluated: true,
            message: 'มีการกรอกข้อมูลเรียบร้อยแล้ว (ประเภทผู้ประเมิน: ' + targetSheetName + ')'
          };
        }
      }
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
      encryptNationalId(student.national_id),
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
    bumpDataVersion_('EVALS');

    return {
      success: true,
      message: 'บันทึกข้อมูลเข้าระบบ (' + targetSheetName + ') เรียบร้อยแล้ว',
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
    ARU_SUPERVISOR_TYPES: ARU_SUPERVISOR_TYPES,
    QUESTION_KEYS: QUESTION_KEYS,
    SCORE_GROUPS: SCORE_GROUPS,
    STUDENT_HEADERS: STUDENT_HEADERS,
    USER_HEADERS: USER_HEADERS,
    USER_ARU_HEADERS: USER_ARU_HEADERS,
    EVALUATION_HEADERS: EVALUATION_HEADERS,
    resolveEvaluatorSheetName: resolveEvaluatorSheetName,
    findExistingEvaluationsForType: findExistingEvaluationsForType,
    mapMajorRelationToCode: mapMajorRelationToCode,
    splitFullName: splitFullName,
    normalizeNationalId: normalizeNationalId,
    normalizeEmail: normalizeEmail,
    parseIsActive: parseIsActive,
    parseAllowedRoles: parseAllowedRoles,
    filterAruSupervisorRoles: filterAruSupervisorRoles,
    isEncryptedNationalId: isEncryptedNationalId,
    encryptNationalId: encryptNationalId,
    decryptNationalId: decryptNationalId,
    maskNationalId: maskNationalId,
    constantTimeEqual_: constantTimeEqual_,
    calculateEvaluationScores: calculateEvaluationScores
  };
}
