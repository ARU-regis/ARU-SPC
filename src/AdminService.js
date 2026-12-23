/**
 * AdminService.js
 * จัดการระบบผู้ดูแลระบบ (Admin): ยืนยันตัวตน แดชบอร์ดแยกปีการศึกษา/สาขาวิชา
 * อัพโหลดข้อมูลนักศึกษาทั้งไฟล์ และจัดการผลการประเมิน
 */

var ADMIN_SESSION_TTL = 1800; // 30 นาที (1,800 วินาที)
var ADMIN_SESSION_MS = ADMIN_SESSION_TTL * 1000;
var ADMIN_MAX_LOGIN_ATTEMPTS = 5;
var ADMIN_LOCKOUT_TTL = 900; // ล็อกชั่วคราว 15 นาทีหากเดารหัสผ่านผิดเกินกำหนด

/**
 * อ่านค่า Config จากชีต Config (พร้อมแคชใน CacheService เพื่อเร่งความเร็วหน้า Login)
 */
function getConfigValue_(key, defaultValue) {
  var cfgCacheKey = '';
  try {
    var ver = getDataVersion_('CONFIG');
    cfgCacheKey = 'CFG_' + ver + '_' + key;
    var cachedVal = CacheService.getScriptCache().get(cfgCacheKey);
    if (cachedVal !== null && cachedVal !== undefined) {
      return cachedVal;
    }
  } catch (e) {
    cfgCacheKey = '';
  }

  var ss = getDatabaseSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAMES.CONFIG);
  if (!sheet) {
    ss = ensureSheetsExist();
    sheet = ss.getSheetByName(SHEET_NAMES.CONFIG);
  }
  var lastRow = sheet ? sheet.getLastRow() : 0;
  if (lastRow < 2) return defaultValue;

  var rows = sheet.getRange(2, 1, lastRow - 1, 2).getDisplayValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === key) {
      var val = String(rows[i][1]);
      if (cfgCacheKey) {
        try { CacheService.getScriptCache().put(cfgCacheKey, val, 3600); } catch (e) {}
      }
      return val;
    }
  }
  return defaultValue;
}

/**
 * บันทึกค่า Config ลงชีต Config
 */
function setConfigValue_(key, value) {
  var ss = getDatabaseSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAMES.CONFIG);
  if (!sheet) {
    ss = ensureSheetsExist();
    sheet = ss.getSheetByName(SHEET_NAMES.CONFIG);
  }
  var lastRow = sheet.getLastRow();
  var nowStr = formatDateTimeThai_(new Date());

  if (lastRow >= 2) {
    var rows = sheet.getRange(2, 1, lastRow - 1, 2).getDisplayValues();
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === key) {
        sheet.getRange(i + 2, 2, 1, 2).setValues([[String(value), nowStr]]);
        bumpDataVersion_('CONFIG');
        return;
      }
    }
  }
  sheet.appendRow([key, String(value), nowStr]);
  bumpDataVersion_('CONFIG');
}

/**
 * ตรวจสอบความถูกต้องและเวลาหมดอายุของ Admin Session Token (จำกัดไม่เกิน 30 นาที)
 */
function getAdminSessionInfo_(token) {
  if (!token || typeof token !== 'string') return null;
  var cache = CacheService.getScriptCache();
  var cacheKey = 'ADMIN_TOKEN_' + token;
  var raw = cache.get(cacheKey);
  if (!raw) return null;

  var nowMs = new Date().getTime();
  try {
    var parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.expiresAt !== 'number' || nowMs >= parsed.expiresAt) {
      cache.remove(cacheKey);
      return null;
    }
    return parsed;
  } catch (e) {
    cache.remove(cacheKey);
    return null;
  }
}

function validateAdminToken_(token) {
  return Boolean(getAdminSessionInfo_(token));
}

/**
 * เข้าสู่ระบบ Admin (พร้อมระบบป้องกันการเดารหัสผ่านจากภายนอก และจำกัดเซสชัน 30 นาที)
 */
function verifyAdminLogin(password) {
  try {
    if (!password) {
      return { success: false, message: 'กรุณากรอกรหัสผ่านผู้ดูแลระบบ' };
    }

    var cache = CacheService.getScriptCache();
    var nowMs = new Date().getTime();
    var lockedUntilStr = cache.get('ADMIN_LOGIN_LOCKED_UNTIL');
    if (lockedUntilStr) {
      var lockedUntil = Number(lockedUntilStr) || 0;
      if (nowMs < lockedUntil) {
        var waitMin = Math.ceil((lockedUntil - nowMs) / 60000);
        return {
          success: false,
          locked: true,
          message: 'ตรวจพบการพยายามเข้าสู่ระบบไม่ถูกต้องหลายครั้ง ระบบระงับชั่วคราว กรุณาลองใหม่ในอีก ' + waitMin + ' นาที'
        };
      }
      cache.remove('ADMIN_LOGIN_LOCKED_UNTIL');
    }

    var storedHash = getConfigValue_('admin_password_hash', hashPassword_('admin1234'));
    var inputHash = hashPassword_(password);

    if (!constantTimeEqual_(inputHash, storedHash)) {
      var failCount = (Number(cache.get('ADMIN_LOGIN_FAILS')) || 0) + 1;
      cache.put('ADMIN_LOGIN_FAILS', String(failCount), ADMIN_LOCKOUT_TTL);
      if (failCount >= ADMIN_MAX_LOGIN_ATTEMPTS) {
        var lockUntilMs = nowMs + (ADMIN_LOCKOUT_TTL * 1000);
        cache.put('ADMIN_LOGIN_LOCKED_UNTIL', String(lockUntilMs), ADMIN_LOCKOUT_TTL);
        cache.remove('ADMIN_LOGIN_FAILS');
        return {
          success: false,
          locked: true,
          message: 'กรอกรหัสผ่านผิดเกิน ' + ADMIN_MAX_LOGIN_ATTEMPTS + ' ครั้ง ระบบระงับการเข้าสู่ระบบชั่วคราว 15 นาทีเพื่อความปลอดภัย'
        };
      }
      var remainingAttempts = ADMIN_MAX_LOGIN_ATTEMPTS - failCount;
      return {
        success: false,
        message: 'รหัสผ่านไม่ถูกต้อง (เหลือโอกาสลองอีก ' + remainingAttempts + ' ครั้ง)'
      };
    }

    // ล้างตัวนับความผิดพลาดเมื่อเข้าสู่ระบบสำเร็จ
    cache.remove('ADMIN_LOGIN_FAILS');
    cache.remove('ADMIN_LOGIN_LOCKED_UNTIL');

    var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '') + '_' + nowMs;
    var expiresAt = nowMs + ADMIN_SESSION_MS;
    var sessionPayload = JSON.stringify({
      issuedAt: nowMs,
      expiresAt: expiresAt
    });
    cache.put('ADMIN_TOKEN_' + token, sessionPayload, ADMIN_SESSION_TTL);

    return {
      success: true,
      token: token,
      expiresAt: expiresAt,
      sessionTtlSec: ADMIN_SESSION_TTL,
      message: 'เข้าสู่ระบบผู้ดูแลระบบสำเร็จ (อายุเซสชัน 30 นาที)'
    };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาดในการเข้าสู่ระบบ: ' + err.message };
  }
}

/**
 * ออกจากระบบ Admin
 */
function logoutAdmin(token) {
  try {
    if (token) {
      CacheService.getScriptCache().remove('ADMIN_TOKEN_' + token);
    }
    return { success: true };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

/**
 * เปลี่ยนรหัสผ่าน Admin
 */
function updateAdminPassword(token, currentPassword, newPassword) {
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    if (!newPassword || String(newPassword).length < 4) {
      return { success: false, message: 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 4 ตัวอักษร' };
    }

    var storedHash = getConfigValue_('admin_password_hash', hashPassword_('admin1234'));
    if (!constantTimeEqual_(hashPassword_(currentPassword), storedHash)) {
      return { success: false, message: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' };
    }

    setConfigValue_('admin_password_hash', hashPassword_(newPassword));
    return { success: true, message: 'เปลี่ยนรหัสผ่านผู้ดูแลระบบเรียบร้อยแล้ว' };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + err.message };
  }
}

/**
 * ดึงข้อมูลแดชบอร์ด Admin ทั้งหมด พร้อมตัวกรองแยกตามปีการศึกษาและสาขาวิชา
 * ออกแบบให้อ่านแต่ละชีตเพียง 1 ครั้งต่อคำขอ และคำนวณสถิติความปลอดภัยจากข้อมูลที่อ่านมาแล้วโดยตรง
 */
function getAdminDashboardData(token, filters) {
  try {
    var session = getAdminSessionInfo_(token);
    if (!session) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }

    filters = filters || {};
    var filterYear = String(filters.academicYear || '').trim();
    var filterMajor = String(filters.major || '').trim();
    var filterEvaluatorType = String(filters.evaluatorType || '').trim();
    var search = String(filters.search || '').trim().toLowerCase();

    var ss = getDatabaseSpreadsheet_();
    var allStudents = readAllStudents_();
    var allEvals = readAllEvaluations_();
    var allUsers = readAllUsers_();
    var allUsersAru = readAllUserAru_();

    // คำนวณสถานะการเข้ารหัสเลขบัตรประชาชนจากข้อมูลที่อ่านมาแล้ว (ไม่ต้องสแกนซ้ำอีก 5 ชีต)
    var calcSecStats = function (stuList, evalList, aruList) {
      var total = 0;
      var encrypted = 0;
      var unencrypted = 0;
      var countCell = function (rawVal, isEnc) {
        if (!rawVal) return;
        total++;
        if (isEnc) encrypted++; else unencrypted++;
      };
      for (var i = 0; i < stuList.length; i++) countCell(stuList[i].raw_national_id, stuList[i].is_encrypted);
      for (var j = 0; j < evalList.length; j++) countCell(evalList[j].raw_national_id, evalList[j].is_encrypted);
      for (var k = 0; k < aruList.length; k++) countCell(aruList[k].raw_national_id, aruList[k].is_encrypted);
      return {
        total: total,
        encrypted: encrypted,
        unencrypted: unencrypted,
        allEncrypted: unencrypted === 0
      };
    };

    var securityStats = calcSecStats(allStudents, allEvals, allUsersAru);
    if (securityStats.unencrypted > 0) {
      try {
        var encRes = encryptAllExistingNationalIds_();
        if (encRes && encRes.newlyEncrypted > 0) {
          invalidateExecDataCache_('ALL');
          allStudents = readAllStudents_();
          allEvals = readAllEvaluations_();
          allUsersAru = readAllUserAru_();
          securityStats = calcSecStats(allStudents, allEvals, allUsersAru);
        }
      } catch (encErr) {
        Logger.log('ไม่สามารถเข้ารหัสข้อมูลเดิมอัตโนมัติได้: ' + encErr.message);
      }
    }

    // รวบรวมรายการปีการศึกษาและสาขาวิชาทั้งหมดที่มีในระบบ
    var yearSet = {};
    var majorSet = {};
    var majorByYear = {};

    allStudents.forEach(function (s) {
      if (s.academic_year) yearSet[s.academic_year] = true;
      if (s.major) majorSet[s.major] = true;
      if (s.academic_year && s.major) {
        if (!majorByYear[s.academic_year]) majorByYear[s.academic_year] = {};
        majorByYear[s.academic_year][s.major] = true;
      }
    });

    allEvals.forEach(function (e) {
      if (e.academic_year) yearSet[e.academic_year] = true;
      if (e.major) majorSet[e.major] = true;
      if (e.academic_year && e.major) {
        if (!majorByYear[e.academic_year]) majorByYear[e.academic_year] = {};
        majorByYear[e.academic_year][e.major] = true;
      }
    });

    var academicYears = Object.keys(yearSet).sort(function (a, b) {
      return String(b).localeCompare(String(a), 'th');
    });

    var majorsSource = (filterYear && majorByYear[filterYear]) ? majorByYear[filterYear] : majorSet;
    var majors = Object.keys(majorsSource).sort(function (a, b) {
      return String(a).localeCompare(String(b), 'th');
    });

    var majorByYearArrays = {};
    Object.keys(majorByYear).forEach(function (yKey) {
      majorByYearArrays[yKey] = Object.keys(majorByYear[yKey]).sort(function (a, b) {
        return String(a).localeCompare(String(b), 'th');
      });
    });

    // กรองนักศึกษา
    var filteredStudents = allStudents.filter(function (s) {
      if (filterYear && s.academic_year !== filterYear) return false;
      if (filterMajor && s.major !== filterMajor) return false;
      if (search) {
        var hay = (s.student_id + ' ' + s.national_id + ' ' + s.prefix + ' ' + s.first_name + ' ' + s.last_name + ' ' + s.major + ' ' + s.section + ' ' + s.faculty).toLowerCase();
        if (hay.indexOf(search) === -1) return false;
      }
      return true;
    });

    // กรองผลการประเมิน (แยกปีการศึกษา, สาขาวิชา และประเภทผู้ประเมิน)
    var filteredEvals = allEvals.filter(function (e) {
      if (filterYear && e.academic_year !== filterYear) return false;
      if (filterMajor && e.major !== filterMajor) return false;
      if (filterEvaluatorType && e.evaluator_type !== filterEvaluatorType) return false;
      if (search) {
        var hay = (
          e.student_id + ' ' + e.national_id + ' ' + e.student_name + ' ' +
          e.major + ' ' + e.evaluator_type + ' ' + e.evaluator_name + ' ' + e.school_name + ' ' + e.school_province
        ).toLowerCase();
        if (hay.indexOf(search) === -1) return false;
      }
      return true;
    });

    // เรียงผลการประเมินล่าสุดขึ้นก่อน
    filteredEvals.sort(function (a, b) {
      return String(b.timestamp).localeCompare(String(a.timestamp));
    });

    // จับคู่ผลการประเมินเข้ากับนักศึกษาแต่ละคน (key = academic_year + '|' + national_id)
    var evalsByStudentKey = {};
    filteredEvals.forEach(function (e) {
      var key = e.academic_year + '|' + e.national_id;
      if (!evalsByStudentKey[key]) evalsByStudentKey[key] = [];
      evalsByStudentKey[key].push(e);
    });

    var evaluatedStudentCount = 0;
    var studentSummaries = filteredStudents.map(function (st) {
      var key = st.academic_year + '|' + st.national_id;
      var stEvals = evalsByStudentKey[key] || [];
      var count = stEvals.length;
      if (count > 0) evaluatedStudentCount++;

      var avg = function (field) {
        if (count === 0) return null;
        var sum = 0;
        for (var i = 0; i < count; i++) sum += Number(stEvals[i][field]) || 0;
        return Math.round((sum / count) * 100) / 100;
      };

      var evaluatedByTypes = [];
      stEvals.forEach(function (ev) {
        if (ev.evaluator_type && evaluatedByTypes.indexOf(ev.evaluator_type) === -1) {
          evaluatedByTypes.push(ev.evaluator_type);
        }
      });

      // นำค่าที่เข้ารหัสไว้แล้วในชีตมาใช้เป็น student_ref โดยตรง (ลดการเรียกเข้ารหัสใหม่ซ้ำเป็นพันครั้ง)
      var studentRef = (st.is_encrypted && st.raw_national_id) ? st.raw_national_id : encryptNationalId(st.national_id);

      return {
        academic_year: st.academic_year,
        student_id: st.student_id,
        national_id: st.national_id,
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
        eval_count: count,
        evaluated_by_types: evaluatedByTypes,
        latest_school: count > 0 ? stEvals[0].school_name : '-',
        latest_timestamp: count > 0 ? stEvals[0].timestamp : '-',
        sum_1_1: avg('sum_1_1'),
        sum_1_2: avg('sum_1_2'),
        sum_1_3: avg('sum_1_3'),
        sum_part_1: avg('sum_part_1'),
        sum_2_1: avg('sum_2_1'),
        sum_2_2: avg('sum_2_2'),
        sum_2_3: avg('sum_2_3'),
        sum_2_4: avg('sum_2_4'),
        sum_2_5: avg('sum_2_5'),
        sum_part_2: avg('sum_part_2'),
        total_score: avg('total_score')
      };
    });

    // สร้างข้อมูล "รายงานผลการประเมิน" รวมคะแนนทั้ง 3 ส่วน (อาจารย์นิเทศก์วิชาครู, อาจารย์นิเทศก์วิชาเอก, ครูพี่เลี้ยง) เรียงต่อกัน
    var evalsAllTypesByStudentKey = {};
    allEvals.forEach(function (e) {
      if (filterYear && e.academic_year !== filterYear) return;
      if (filterMajor && e.major !== filterMajor) return;
      var key = e.academic_year + '|' + e.national_id;
      if (!evalsAllTypesByStudentKey[key]) evalsAllTypesByStudentKey[key] = {};
      var tName = e.evaluator_type || '';
      if (!evalsAllTypesByStudentKey[key][tName]) evalsAllTypesByStudentKey[key][tName] = [];
      evalsAllTypesByStudentKey[key][tName].push(e);
    });

    var aggregateTypeBlock = function (list) {
      if (!list || list.length === 0) return null;
      var count = list.length;
      var avgVal = function (field) {
        var s = 0;
        for (var i = 0; i < count; i++) s += Number(list[i][field]) || 0;
        return Math.round((s / count) * 100) / 100;
      };
      var names = [];
      list.forEach(function (item) {
        var nm = (item.evaluator_prefix + ' ' + item.evaluator_name).trim();
        if (nm && names.indexOf(nm) === -1) names.push(nm);
      });
      return {
        evaluator_name: names.join(', '),
        teaching_subject: list[0].teaching_subject || '',
        major_relation: list[0].major_relation || '',
        sum_1_1: avgVal('sum_1_1'),
        sum_1_2: avgVal('sum_1_2'),
        sum_1_3: avgVal('sum_1_3'),
        sum_2_1: avgVal('sum_2_1'),
        sum_2_2: avgVal('sum_2_2'),
        sum_2_3: avgVal('sum_2_3'),
        sum_2_4: avgVal('sum_2_4'),
        sum_2_5: avgVal('sum_2_5')
      };
    };

    var reportRows = filteredStudents.map(function (st) {
      var key = st.academic_year + '|' + st.national_id;
      var byType = evalsAllTypesByStudentKey[key] || {};
      var prof = aggregateTypeBlock(byType['อาจารย์นิเทศก์วิชาชีพครู']);
      var majorSup = aggregateTypeBlock(byType['อาจารย์นิเทศก์วิชาเอก']);
      var mentor = aggregateTypeBlock(byType['ครูพี่เลี้ยง']);

      // เลือกค่า "ความสัมพันธ์" และ "วิชาที่ปฏิบัติการสอน" (ให้ความสำคัญกับ ครูพี่เลี้ยง -> อ.นิเทศก์วิชาเอก -> อ.นิเทศก์วิชาชีพครู)
      var rawRelation = (mentor && mentor.major_relation) || (majorSup && majorSup.major_relation) || (prof && prof.major_relation) || '';
      var subject = (mentor && mentor.teaching_subject) || (majorSup && majorSup.teaching_subject) || (prof && prof.teaching_subject) || '';

      return {
        academic_year: st.academic_year,
        student_id: st.student_id,
        national_id: st.national_id,
        masked_national_id: maskNationalId(st.national_id),
        display_name: (st.prefix ? st.prefix + ' ' : '') + st.full_name,
        major: st.major,
        section: st.section,
        relation_code: mapMajorRelationToCode(rawRelation),
        relation_text: rawRelation,
        teaching_subject: subject,
        prof_evaluator_name: prof ? prof.evaluator_name : '',
        major_evaluator_name: majorSup ? majorSup.evaluator_name : '',
        mentor_evaluator_name: mentor ? mentor.evaluator_name : '',
        prof: prof,
        major_sup: majorSup,
        mentor: mentor
      };
    });

    // คำนวณค่าเฉลี่ยภาพรวมของผลการประเมินที่กรองได้
    var evalTotal = filteredEvals.length;
    var calcOverallAvg = function (field) {
      if (evalTotal === 0) return 0;
      var s = 0;
      for (var i = 0; i < evalTotal; i++) s += Number(filteredEvals[i][field]) || 0;
      return Math.round((s / evalTotal) * 100) / 100;
    };

    var summary = {
      totalStudents: filteredStudents.length,
      evaluatedStudents: evaluatedStudentCount,
      pendingStudents: Math.max(0, filteredStudents.length - evaluatedStudentCount),
      totalEvaluations: evalTotal,
      avg_1_1: calcOverallAvg('sum_1_1'),
      avg_1_2: calcOverallAvg('sum_1_2'),
      avg_1_3: calcOverallAvg('sum_1_3'),
      avg_part_1: calcOverallAvg('sum_part_1'),
      avg_2_1: calcOverallAvg('sum_2_1'),
      avg_2_2: calcOverallAvg('sum_2_2'),
      avg_2_3: calcOverallAvg('sum_2_3'),
      avg_2_4: calcOverallAvg('sum_2_4'),
      avg_2_5: calcOverallAvg('sum_2_5'),
      avg_part_2: calcOverallAvg('sum_part_2'),
      avg_total: calcOverallAvg('total_score')
    };

    var safeEvaluations = filteredEvals.map(function (ev) {
      return {
        rowNumber: ev.rowNumber,
        sheet_name: ev.sheet_name,
        eval_id: ev.eval_id,
        timestamp: ev.timestamp,
        academic_year: ev.academic_year,
        student_id: ev.student_id,
        national_id: ev.national_id,
        masked_national_id: maskNationalId(ev.national_id),
        student_name: ev.student_name,
        major: ev.major,
        faculty: ev.faculty,
        evaluator_type: ev.evaluator_type,
        evaluator_prefix: ev.evaluator_prefix,
        evaluator_name: ev.evaluator_name,
        school_name: ev.school_name,
        school_district: ev.school_district,
        school_province: ev.school_province,
        school_affiliation: ev.school_affiliation,
        school_size: ev.school_size,
        teaching_subject: ev.teaching_subject,
        major_relation: ev.major_relation,
        scores: ev.scores,
        sum_1_1: ev.sum_1_1,
        sum_1_2: ev.sum_1_2,
        sum_1_3: ev.sum_1_3,
        sum_part_1: ev.sum_part_1,
        sum_2_1: ev.sum_2_1,
        sum_2_2: ev.sum_2_2,
        sum_2_3: ev.sum_2_3,
        sum_2_4: ev.sum_2_4,
        sum_2_5: ev.sum_2_5,
        sum_part_2: ev.sum_part_2,
        total_score: ev.total_score,
        certified: ev.certified
      };
    });

    var safeUsersAru = allUsersAru.map(function (u) {
      return {
        national_id_masked: u.national_id_masked || '',
        email: u.email,
        title: u.title,
        name: u.name,
        role: u.role,
        is_active: u.is_active,
        is_registered: Boolean(u.national_id && u.password_hash),
        updated_at: u.updated_at
      };
    });

    return {
      success: true,
      sessionInfo: {
        expiresAt: session.expiresAt,
        remainingSec: Math.max(0, Math.floor((session.expiresAt - new Date().getTime()) / 1000))
      },
      securityStats: securityStats,
      filters: {
        academicYears: academicYears,
        majors: majors,
        allMajors: Object.keys(majorSet).sort(function (a, b) { return String(a).localeCompare(String(b), 'th'); }),
        majorByYear: majorByYearArrays,
        evaluatorTypes: EVALUATOR_TYPES
      },
      summary: summary,
      evaluations: safeEvaluations,
      reportRows: reportRows,
      studentSummaries: studentSummaries,
      users: allUsers,
      usersAru: safeUsersAru,
      spreadsheetInfo: {
        id: ss.getId(),
        name: ss.getName(),
        url: ss.getUrl()
      }
    };
  } catch (err) {
    return {
      success: false,
      message: 'เกิดข้อผิดพลาดในการโหลดข้อมูลแดชบอร์ด: ' + err.message
    };
  }
}

/**
 * อัพโหลดข้อมูลนักศึกษาแบบยกไฟล์ (Batch Upload)
 * mode: 'upsert' (เพิ่ม/อัปเดตข้อมูล) หรือ 'replace_year' (ล้างข้อมูลปีการศึกษานั้นแล้วแทนที่)
 */
function uploadStudentsBatch(token, records, mode, defaultAcademicYear) {
  var lock = LockService.getScriptLock();
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    if (!Array.isArray(records) || records.length === 0) {
      return { success: false, message: 'ไม่พบข้อมูลนักศึกษาในไฟล์ที่อัพโหลด' };
    }

    lock.waitLock(20000);

    var ss = getDatabaseSpreadsheet_();
    var sheet = ss.getSheetByName(SHEET_NAMES.STUDENTS);
    if (!sheet) {
      ss = ensureSheetsExist();
      sheet = ss.getSheetByName(SHEET_NAMES.STUDENTS);
    }
    var existing = readAllStudents_();
    var nowStr = formatDateTimeThai_(new Date());

    var cleanedIncoming = [];
    var skipped = 0;
    var incomingYears = {};

    for (var i = 0; i < records.length; i++) {
      var rec = records[i] || {};
      var nid = normalizeNationalId(rec.national_id);
      var firstName = String(rec.first_name || '').trim();
      var lastName = String(rec.last_name || '').trim();
      if (!firstName && rec.full_name) {
        var sp = splitFullName(rec.full_name);
        firstName = sp.first_name;
        lastName = lastName || sp.last_name;
      }
      var year = String(rec.academic_year || defaultAcademicYear || '').trim();

      if (nid.length !== 13 || !firstName) {
        skipped++;
        continue;
      }
      if (!year) {
        year = String(new Date().getFullYear() + 543);
      }

      incomingYears[year] = true;
      cleanedIncoming.push({
        academic_year: year,
        student_id: String(rec.student_id || '').trim(),
        national_id: nid,
        prefix: String(rec.prefix || '').trim(),
        first_name: firstName,
        last_name: lastName,
        major: String(rec.major || '').trim() || 'ไม่ระบุสาขาวิชา',
        section: String(rec.section || '').trim(),
        faculty: String(rec.faculty || '').trim() || 'คณะครุศาสตร์',
        updated_at: nowStr
      });
    }

    if (cleanedIncoming.length === 0) {
      return {
        success: false,
        message: 'ไม่พบแถวข้อมูลที่ถูกต้อง (ต้องมีเลขบัตรประจำตัวประชาชน 13 หลัก และชื่อนักศึกษา)'
      };
    }

    // สร้าง Map รวมข้อมูลเดิมกับข้อมูลใหม่
    var mergedMap = {};
    var insertedCount = 0;
    var updatedCount = 0;

    // 1. โหลดข้อมูลเดิม (ถ้า mode === 'replace_year' จะข้ามปีที่กำลังแทนที่)
    existing.forEach(function (st) {
      if (mode === 'replace_year' && incomingYears[st.academic_year]) {
        return;
      }
      var key = st.academic_year + '|' + st.national_id;
      mergedMap[key] = st;
    });

    // 2. ผสานข้อมูลใหม่
    cleanedIncoming.forEach(function (st) {
      var key = st.academic_year + '|' + st.national_id;
      if (mergedMap[key]) {
        updatedCount++;
      } else {
        insertedCount++;
      }
      mergedMap[key] = st;
    });

    // 3. แปลงกลับเป็น 2D Array เรียงตาม ปีการศึกษา -> สาขาวิชา -> หมู่เรียน -> รหัสนักศึกษา
    var finalList = Object.keys(mergedMap).map(function (k) {
      return mergedMap[k];
    });

    finalList.sort(function (a, b) {
      var cmpY = String(b.academic_year).localeCompare(String(a.academic_year), 'th');
      if (cmpY !== 0) return cmpY;
      var cmpM = String(a.major).localeCompare(String(b.major), 'th');
      if (cmpM !== 0) return cmpM;
      var cmpS = String(a.section || '').localeCompare(String(b.section || ''), 'th');
      if (cmpS !== 0) return cmpS;
      return String(a.student_id).localeCompare(String(b.student_id), 'th');
    });

    var rowsToWrite = finalList.map(function (st) {
      var encNid = (st.is_encrypted && st.raw_national_id) ? st.raw_national_id : encryptNationalId(st.national_id);
      return [
        st.academic_year,
        st.student_id,
        encNid,
        st.prefix,
        st.first_name,
        st.last_name,
        st.major,
        st.section || '',
        st.faculty,
        st.updated_at
      ];
    });

    // ล้างข้อมูลเก่าตั้งแต่แถว 2 เป็นต้นไป แล้วเขียนใหม่ทั้งก้อน (เร็วมากและไม่ค้าง)
    var lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      sheet.getRange(2, 1, lastRow - 1, STUDENT_HEADERS.length).clearContent();
    }

    if (rowsToWrite.length > 0) {
      // บังคับคอลัมน์ ปีการศึกษา, รหัสนักศึกษา, เลขบัตรประชาชน และ หมู่เรียน เป็น Plain Text
      sheet.getRange(2, 1, rowsToWrite.length, 3).setNumberFormat('@');
      sheet.getRange(2, 8, rowsToWrite.length, 1).setNumberFormat('@');
      sheet.getRange(2, 1, rowsToWrite.length, STUDENT_HEADERS.length).setValues(rowsToWrite);
    }
    bumpDataVersion_('STUDENTS');

    return {
      success: true,
      message: 'อัพโหลดข้อมูลนักศึกษาสำเร็จ',
      stats: {
        processed: cleanedIncoming.length,
        inserted: insertedCount,
        updated: updatedCount,
        skipped: skipped,
        totalInDatabase: rowsToWrite.length
      }
    };
  } catch (err) {
    return {
      success: false,
      message: 'เกิดข้อผิดพลาดในการอัพโหลดข้อมูล: ' + err.message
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
 * ลบข้อมูลนักศึกษารายคน
 */
function deleteStudentRecord(token, academicYear, nationalId) {
  var lock = LockService.getScriptLock();
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    lock.waitLock(15000);

    var cleanId = decryptNationalId(nationalId);
    var targetYear = String(academicYear || '').trim();
    var ss = getDatabaseSpreadsheet_();
    var sheet = ss.getSheetByName(SHEET_NAMES.STUDENTS);
    if (!sheet) return { success: false, message: 'ไม่พบข้อมูลนักศึกษา' };
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { success: false, message: 'ไม่พบข้อมูลนักศึกษา' };

    var values = sheet.getRange(2, 1, lastRow - 1, 3).getDisplayValues();
    for (var i = values.length - 1; i >= 0; i--) {
      if (String(values[i][0]).trim() === targetYear && decryptNationalId(values[i][2]) === cleanId) {
        sheet.deleteRow(i + 2);
        bumpDataVersion_('STUDENTS');
        return { success: true, message: 'ลบข้อมูลนักศึกษาเรียบร้อยแล้ว' };
      }
    }
    return { success: false, message: 'ไม่พบข้อมูลนักศึกษาที่ต้องการลบ' };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + err.message };
  } finally {
    try {
      lock.releaseLock();
    } catch (e) {
      // ignore
    }
  }
}

/**
 * ลบรายการผลการประเมินรายครั้ง (รองรับการลบจากชีตแยกตามประเภทผู้ประเมิน)
 */
function deleteEvaluationRecord(token, evalId, preferredSheetName) {
  var lock = LockService.getScriptLock();
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    lock.waitLock(15000);

    var ss = getDatabaseSpreadsheet_();
    var targetId = String(evalId || '').trim();
    var candidateNames = [];
    if (preferredSheetName) candidateNames.push(String(preferredSheetName).trim());
    EVALUATOR_TYPES.forEach(function (t) {
      if (candidateNames.indexOf(t) === -1) candidateNames.push(t);
    });
    if (candidateNames.indexOf(SHEET_NAMES.LEGACY_EVALUATIONS) === -1) {
      candidateNames.push(SHEET_NAMES.LEGACY_EVALUATIONS);
    }

    for (var s = 0; s < candidateNames.length; s++) {
      var sheet = ss.getSheetByName(candidateNames[s]);
      if (!sheet) continue;
      var lastRow = sheet.getLastRow();
      if (lastRow < 2) continue;

      var ids = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
      for (var i = ids.length - 1; i >= 0; i--) {
        if (String(ids[i][0]).trim() === targetId) {
          sheet.deleteRow(i + 2);
          bumpDataVersion_('EVALS');
          return { success: true, message: 'ลบรายการประเมิน (' + sheet.getName() + ') เรียบร้อยแล้ว' };
        }
      }
    }

    return { success: false, message: 'ไม่พบรหัสการประเมินที่ต้องการลบ' };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + err.message };
  } finally {
    try {
      lock.releaseLock();
    } catch (e) {
      // ignore
    }
  }
}

/**
 * เชื่อมต่อ Spreadsheet ID อื่น (สำหรับกรณี Standalone Script)
 */
function updateSpreadsheetConnection(token, spreadsheetIdOrUrl) {
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    var raw = String(spreadsheetIdOrUrl || '').trim();
    if (!raw) {
      return { success: false, message: 'กรุณาระบุ Spreadsheet ID หรือ URL ของ Google Sheet' };
    }

    // ดึง ID จาก URL ถ้าผู้ใช้แปะมาทั้ง URL
    var match = raw.match(/\/d\/([a-zA-Z0-9-_]+)/);
    var targetId = match ? match[1] : raw;

    var testSs = SpreadsheetApp.openById(targetId);
    PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', testSs.getId());
    resetSpreadsheetMemo_();
    ensureSheetsExist();
    var encRes = encryptAllExistingNationalIds_();
    bumpDataVersion_('STUDENTS');
    bumpDataVersion_('EVALS');
    bumpDataVersion_('USERS');
    bumpDataVersion_('USER_ARU');
    bumpDataVersion_('CONFIG');

    return {
      success: true,
      message: 'เชื่อมต่อฐานข้อมูล Google Sheet "' + testSs.getName() + '" เรียบร้อยแล้ว' +
        (encRes.newlyEncrypted > 0 ? ' (เข้ารหัสเลขบัตรประชาชนเพิ่ม ' + encRes.newlyEncrypted + ' รายการ)' : ''),
      spreadsheetInfo: {
        id: testSs.getId(),
        name: testSs.getName(),
        url: testSs.getUrl()
      }
    };
  } catch (err) {
    return {
      success: false,
      message: 'ไม่สามารถเปิด Google Sheet ได้ กรุณาตรวจสอบ ID และสิทธิ์การเข้าถึง: ' + err.message
    };
  }
}

/**
 * สั่งเข้ารหัสเลขบัตรประจำตัวประชาชนเดิมทั้งหมดในฐานข้อมูลผ่านหน้า Admin
 */
function migrateEncryptAllNationalIds(token) {
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    var result = encryptAllExistingNationalIds_();
    var stats = getNationalIdEncryptionStats_();
    return {
      success: true,
      newlyEncrypted: result.newlyEncrypted,
      alreadyEncrypted: result.alreadyEncrypted,
      securityStats: stats,
      message: result.newlyEncrypted > 0
        ? 'เข้ารหัสเลขบัตรประจำตัวประชาชนเดิมเพิ่มอีก ' + result.newlyEncrypted + ' รายการเรียบร้อยแล้ว (เข้ารหัสครบ 100%)'
        : 'ข้อมูลเลขบัตรประจำตัวประชาชนทั้งหมดในฐานข้อมูล (' + stats.encrypted + ' รายการ) ถูกเข้ารหัสครบ 100% อยู่แล้ว'
    };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาดในการเข้ารหัสข้อมูล: ' + err.message };
  }
}

/**
 * เพิ่มหรือแก้ไขรายชื่อผู้มีสิทธิ์ประเมินในชีต Users (email, title, name, role, is_active)
 */
function saveUserRecord(token, userObj) {
  var lock = LockService.getScriptLock();
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    lock.waitLock(15000);

    if (!userObj || typeof userObj !== 'object') {
      return { success: false, message: 'ข้อมูลผู้ใช้งานไม่ถูกต้อง' };
    }

    var email = normalizeEmail(userObj.email);
    if (!isValidEmailFormat(email)) {
      return { success: false, message: 'กรุณากรอกรูปแบบอีเมลให้ถูกต้อง' };
    }
    var title = String(userObj.title || '').trim();
    var name = String(userObj.name || '').trim();
    if (!name) {
      return { success: false, message: 'กรุณากรอกชื่อ-นามสกุลผู้มีสิทธิ์ประเมิน' };
    }
    // ล็อกบทบาทในตาราง Users เป็น "ครูพี่เลี้ยง" โดยอัตโนมัติ
    var role = 'ครูพี่เลี้ยง';
    var isActive = parseIsActive(userObj.is_active === undefined ? true : userObj.is_active);

    var ss = getDatabaseSpreadsheet_();
    var sheet = ss.getSheetByName(SHEET_NAMES.USERS);
    if (!sheet) {
      ss = ensureSheetsExist();
      sheet = ss.getSheetByName(SHEET_NAMES.USERS);
    }
    var lastRow = sheet.getLastRow();
    var updated = false;

    if (lastRow >= 2) {
      var emails = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
      for (var i = 0; i < emails.length; i++) {
        if (normalizeEmail(emails[i][0]) === email) {
          sheet.getRange(i + 2, 1, 1, 4).setNumberFormat('@');
          sheet.getRange(i + 2, 1, 1, USER_HEADERS.length).setValues([[email, title, name, role, isActive]]);
          updated = true;
          break;
        }
      }
    }

    if (!updated) {
      var nextRow = sheet.getLastRow() + 1;
      sheet.getRange(nextRow, 1, 1, 4).setNumberFormat('@');
      sheet.getRange(nextRow, 1, 1, USER_HEADERS.length).setValues([[email, title, name, role, isActive]]);
    }

    bumpDataVersion_('USERS');

    return {
      success: true,
      message: updated ? 'อัปเดตข้อมูลผู้มีสิทธิ์ประเมินเรียบร้อยแล้ว' : 'เพิ่มผู้มีสิทธิ์ประเมินเรียบร้อยแล้ว',
      users: readAllUsers_()
    };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาดในการบันทึกข้อมูลผู้ใช้: ' + err.message };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * อัพโหลดรายชื่อผู้มีสิทธิ์ประเมินแบบยกไฟล์ (Excel / CSV) ลงชีต Users
 */
function uploadUsersBatch(token, records, mode) {
  var lock = LockService.getScriptLock();
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    lock.waitLock(20000);

    if (!Array.isArray(records) || records.length === 0) {
      return { success: false, message: 'ไม่พบข้อมูลผู้ใช้งานในไฟล์ที่อัพโหลด' };
    }

    var ss = getDatabaseSpreadsheet_();
    var sheet = ss.getSheetByName(SHEET_NAMES.USERS);
    if (!sheet) {
      ss = ensureSheetsExist();
      sheet = ss.getSheetByName(SHEET_NAMES.USERS);
    }
    var existing = mode === 'replace_all' ? [] : readAllUsers_();

    var mapByEmail = {};
    existing.forEach(function (u) {
      mapByEmail[u.email] = {
        email: u.email,
        title: u.title || '',
        name: u.name,
        role: u.role || 'ทั้งหมด',
        is_active: Boolean(u.is_active)
      };
    });

    var inserted = 0;
    var updated = 0;
    var skipped = 0;

    for (var i = 0; i < records.length; i++) {
      var r = records[i] || {};
      var email = normalizeEmail(r.email);
      if (!isValidEmailFormat(email)) {
        skipped++;
        continue;
      }
      var title = String(r.title || '').trim();
      var name = String(r.name || '').trim() || email;
      var role = 'ครูพี่เลี้ยง';
      var active = r.is_active === '' || r.is_active === undefined || r.is_active === null
        ? true
        : parseIsActive(r.is_active);

      if (mapByEmail[email]) {
        updated++;
      } else {
        inserted++;
      }
      mapByEmail[email] = {
        email: email,
        title: title,
        name: name,
        role: role,
        is_active: active
      };
    }

    if (inserted + updated === 0) {
      return { success: false, message: 'ไม่พบอีเมลที่ถูกต้องในไฟล์ที่อัพโหลด กรุณาตรวจสอบคอลัมน์ email' };
    }

    var finalList = Object.keys(mapByEmail).sort().map(function (k) {
      var u = mapByEmail[k];
      return [u.email, u.title, u.name, u.role, u.is_active];
    });

    var lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      sheet.getRange(2, 1, lastRow - 1, USER_HEADERS.length).clearContent();
    }
    if (finalList.length > 0) {
      sheet.getRange(2, 1, finalList.length, 4).setNumberFormat('@');
      sheet.getRange(2, 1, finalList.length, USER_HEADERS.length).setValues(finalList);
    }

    bumpDataVersion_('USERS');

    return {
      success: true,
      message: 'อัพโหลดรายชื่อผู้มีสิทธิ์ประเมินสำเร็จ',
      stats: {
        processed: inserted + updated,
        inserted: inserted,
        updated: updated,
        skipped: skipped,
        totalInDatabase: finalList.length
      },
      users: readAllUsers_()
    };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาดในการอัพโหลดผู้ใช้งาน: ' + err.message };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * เปิด/ปิดสถานะการใช้งาน (is_active) ของผู้ประเมิน
 */
function toggleUserActiveStatus(token, emailInput, nextActive) {
  var lock = LockService.getScriptLock();
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    lock.waitLock(15000);

    var email = normalizeEmail(emailInput);
    var ss = getDatabaseSpreadsheet_();
    var sheet = ss.getSheetByName(SHEET_NAMES.USERS);
    if (!sheet) return { success: false, message: 'ไม่พบข้อมูลผู้ใช้งาน' };
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { success: false, message: 'ไม่พบข้อมูลผู้ใช้งาน' };

    var emails = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (var i = 0; i < emails.length; i++) {
      if (normalizeEmail(emails[i][0]) === email) {
        var flag = parseIsActive(nextActive);
        sheet.getRange(i + 2, 5).setValue(flag);
        bumpDataVersion_('USERS');
        return {
          success: true,
          message: flag ? 'เปิดใช้งานสิทธิ์ผู้ประเมินเรียบร้อยแล้ว' : 'ปิดใช้งานสิทธิ์ผู้ประเมินเรียบร้อยแล้ว',
          users: readAllUsers_()
        };
      }
    }
    return { success: false, message: 'ไม่พบอีเมลที่ต้องการแก้ไข' };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + err.message };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * ลบผู้มีสิทธิ์ประเมินออกจากชีต Users
 */
function deleteUserRecord(token, emailInput) {
  var lock = LockService.getScriptLock();
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    lock.waitLock(15000);

    var email = normalizeEmail(emailInput);
    var ss = getDatabaseSpreadsheet_();
    var sheet = ss.getSheetByName(SHEET_NAMES.USERS);
    if (!sheet) return { success: false, message: 'ไม่พบข้อมูลผู้ใช้งาน' };
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { success: false, message: 'ไม่พบข้อมูลผู้ใช้งาน' };

    var emails = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (var i = emails.length - 1; i >= 0; i--) {
      if (normalizeEmail(emails[i][0]) === email) {
        sheet.deleteRow(i + 2);
        bumpDataVersion_('USERS');
        return {
          success: true,
          message: 'ลบผู้มีสิทธิ์ประเมินเรียบร้อยแล้ว',
          users: readAllUsers_()
        };
      }
    }
    return { success: false, message: 'ไม่พบอีเมลที่ต้องการลบ' };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + err.message };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * คืนรายการ UserARU แบบปลอดภัย (ไม่ส่งรหัสผ่านหรือเลขบัตรเต็ม)
 */
function getSafeUserAruList_() {
  return readAllUserAru_().map(function (u) {
    return {
      national_id_masked: u.national_id_masked || '',
      email: u.email,
      title: u.title,
      name: u.name,
      role: u.role,
      is_active: u.is_active,
      is_registered: Boolean(u.national_id && u.password_hash),
      updated_at: u.updated_at
    };
  });
}

/**
 * เพิ่มหรือแก้ไขข้อมูลพื้นฐานตั้งต้นอาจารย์นิเทศก์ในชีต UserARU
 * (เก็บเฉพาะ อีเมล, คำนำหน้าชื่อ, ชื่อ-นามสกุล, สิทธิ์ประเภทผู้ประเมิน, สิทธิ์เปิดใช้งาน — ส่วนเลขบัตรฯ และรหัสผ่านให้อาจารย์กรอกเองหลังยืนยัน OTP ครั้งแรก)
 */
function saveUserAruRecord(token, userObj) {
  var lock = LockService.getScriptLock();
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    lock.waitLock(15000);

    if (!userObj || typeof userObj !== 'object') {
      return { success: false, message: 'ข้อมูลบัญชีอาจารย์นิเทศก์ไม่ถูกต้อง' };
    }

    var editingEmail = normalizeEmail(userObj.editing_email);
    var email = normalizeEmail(userObj.email);
    var title = String(userObj.title || '').trim();
    var name = String(userObj.name || '').trim();
    var isActive = parseIsActive(userObj.is_active === undefined ? true : userObj.is_active);
    var aruRoles = filterAruSupervisorRoles(userObj.role);
    if (aruRoles.length === 0) {
      aruRoles = ARU_SUPERVISOR_TYPES.slice();
    }
    var roleText = aruRoles.join(', ');

    if (!isValidEmailFormat(email)) {
      return { success: false, message: 'กรุณากรอกรูปแบบอีเมลให้ถูกต้อง' };
    }
    if (!name) {
      return { success: false, message: 'กรุณากรอกชื่อ-นามสกุลอาจารย์นิเทศก์' };
    }

    var ss = getDatabaseSpreadsheet_();
    var sheet = ss.getSheetByName(SHEET_NAMES.USER_ARU);
    if (!sheet) {
      ss = ensureSheetsExist();
      sheet = ss.getSheetByName(SHEET_NAMES.USER_ARU);
    }
    var existingList = readAllUserAru_();

    // ค้นหาแถวเดิม (จาก editing_email หรือ email)
    var matchedRow = null;
    for (var i = 0; i < existingList.length; i++) {
      var u = existingList[i];
      if ((editingEmail && u.email === editingEmail) || u.email === email) {
        matchedRow = u;
        break;
      }
    }

    // ตรวจสอบไม่ให้อีเมลซ้ำกับแถวอื่น
    for (var j = 0; j < existingList.length; j++) {
      var other = existingList[j];
      if (matchedRow && other.rowNumber === matchedRow.rowNumber) continue;
      if (other.email === email) {
        return { success: false, message: 'อีเมลนี้มีอยู่ในระบบ UserARU แล้ว' };
      }
    }

    var nowStr = formatDateTimeThai_(new Date());
    // คงเลขบัตรฯ และรหัสผ่านเดิมไว้หากอาจารย์คนนี้ลงทะเบียนครั้งแรกไปแล้ว
    var encNid = (matchedRow && matchedRow.national_id)
      ? ((matchedRow.is_encrypted && matchedRow.raw_national_id) ? matchedRow.raw_national_id : encryptNationalId(matchedRow.national_id))
      : '';
    var maskedNid = (matchedRow && matchedRow.national_id) ? (matchedRow.national_id_masked || maskNationalId(matchedRow.national_id)) : '';
    var pwHash = (matchedRow && matchedRow.password_hash) ? matchedRow.password_hash : '';

    var rowValues = [
      encNid,
      maskedNid,
      pwHash,
      email,
      title,
      name,
      roleText,
      isActive,
      nowStr
    ];

    if (matchedRow) {
      sheet.getRange(matchedRow.rowNumber, 1, 1, 7).setNumberFormat('@');
      sheet.getRange(matchedRow.rowNumber, 9, 1, 1).setNumberFormat('@');
      sheet.getRange(matchedRow.rowNumber, 1, 1, USER_ARU_HEADERS.length).setValues([rowValues]);
    } else {
      var nextRow = sheet.getLastRow() + 1;
      sheet.getRange(nextRow, 1, 1, 7).setNumberFormat('@');
      sheet.getRange(nextRow, 9, 1, 1).setNumberFormat('@');
      sheet.getRange(nextRow, 1, 1, USER_ARU_HEADERS.length).setValues([rowValues]);
    }

    bumpDataVersion_('USER_ARU');

    return {
      success: true,
      message: matchedRow
        ? 'อัปเดตข้อมูลพื้นฐานอาจารย์นิเทศก์ (UserARU) เรียบร้อยแล้ว'
        : 'เพิ่มข้อมูลพื้นฐานตั้งต้นอาจารย์นิเทศก์ (UserARU) เรียบร้อยแล้ว (พร้อมให้ยืนยัน OTP ลงทะเบียนครั้งแรก)',
      usersAru: getSafeUserAruList_()
    };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาดในการบันทึกบัญชี UserARU: ' + err.message };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * นำเข้าไฟล์รายชื่อข้อมูลพื้นฐานตั้งต้นอาจารย์นิเทศก์ (UserARU) แบบยกไฟล์ Excel / CSV
 * ข้อมูลที่นำเข้า: อีเมล (email), คำนำหน้าชื่อ (title), ชื่อ-นามสกุล (name), สิทธิ์ประเภทผู้ประเมิน (role), สิทธิ์เปิดใช้งาน (is_active)
 * mode: 'upsert' (คงเลขบัตรฯ/รหัสผ่านเดิมของคนที่ลงทะเบียนแล้ว) หรือ 'replace_all'
 */
function uploadUserAruBatch(token, records, mode) {
  var lock = LockService.getScriptLock();
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    lock.waitLock(20000);

    if (!Array.isArray(records) || records.length === 0) {
      return { success: false, message: 'ไม่พบข้อมูลรายชื่อในไฟล์ที่อัพโหลด' };
    }

    var ss = getDatabaseSpreadsheet_();
    var sheet = ss.getSheetByName(SHEET_NAMES.USER_ARU);
    if (!sheet) {
      ss = ensureSheetsExist();
      sheet = ss.getSheetByName(SHEET_NAMES.USER_ARU);
    }
    var existing = mode === 'replace_all' ? [] : readAllUserAru_();

    var mapByEmail = {};
    existing.forEach(function (u) {
      if (!u.email) return;
      mapByEmail[u.email] = {
        raw_national_id: u.raw_national_id || '',
        is_encrypted: Boolean(u.is_encrypted),
        national_id: u.national_id || '',
        national_id_masked: u.national_id_masked || '',
        password_hash: u.password_hash || '',
        email: u.email,
        title: u.title || '',
        name: u.name || '',
        role: u.role || ARU_SUPERVISOR_TYPES.join(', '),
        is_active: Boolean(u.is_active),
        updated_at: u.updated_at || formatDateTimeThai_(new Date())
      };
    });

    var nowStr = formatDateTimeThai_(new Date());
    var inserted = 0;
    var updated = 0;
    var skipped = 0;

    for (var i = 0; i < records.length; i++) {
      var r = records[i] || {};
      var email = normalizeEmail(r.email);
      if (!isValidEmailFormat(email)) {
        skipped++;
        continue;
      }

      var title = String(r.title || '').trim();
      var name = String(r.name || '').trim() || email;
      var aruRoles = filterAruSupervisorRoles(r.role);
      if (aruRoles.length === 0) {
        aruRoles = ARU_SUPERVISOR_TYPES.slice();
      }
      var roleText = aruRoles.join(', ');
      var active = (r.is_active === '' || r.is_active === undefined || r.is_active === null)
        ? true
        : parseIsActive(r.is_active);

      var prev = mapByEmail[email];
      if (prev) {
        updated++;
      } else {
        inserted++;
      }

      mapByEmail[email] = {
        raw_national_id: prev ? prev.raw_national_id : '',
        is_encrypted: prev ? prev.is_encrypted : false,
        national_id: prev ? prev.national_id : '',
        national_id_masked: prev ? prev.national_id_masked : '',
        password_hash: prev ? prev.password_hash : '',
        email: email,
        title: title,
        name: name,
        role: roleText,
        is_active: active,
        updated_at: nowStr
      };
    }

    if (inserted + updated === 0) {
      return {
        success: false,
        message: 'ไม่พบอีเมลที่ถูกต้องในไฟล์ที่อัพโหลด กรุณาตรวจสอบคอลัมน์ email'
      };
    }

    var finalRows = Object.keys(mapByEmail).map(function (k) {
      return mapByEmail[k];
    }).sort(function (a, b) {
      return String(a.name).localeCompare(String(b.name), 'th');
    }).map(function (u) {
      var encNid = u.national_id
        ? ((u.is_encrypted && u.raw_national_id) ? u.raw_national_id : encryptNationalId(u.national_id))
        : '';
      return [
        encNid,
        u.national_id ? (u.national_id_masked || maskNationalId(u.national_id)) : '',
        u.password_hash || '',
        u.email,
        u.title,
        u.name,
        u.role,
        u.is_active,
        u.updated_at
      ];
    });

    var lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      sheet.getRange(2, 1, lastRow - 1, USER_ARU_HEADERS.length).clearContent();
    }
    if (finalRows.length > 0) {
      sheet.getRange(2, 1, finalRows.length, 7).setNumberFormat('@');
      sheet.getRange(2, 9, finalRows.length, 1).setNumberFormat('@');
      sheet.getRange(2, 1, finalRows.length, USER_ARU_HEADERS.length).setValues(finalRows);
    }

    bumpDataVersion_('USER_ARU');

    return {
      success: true,
      message: 'นำเข้าข้อมูลพื้นฐานอาจารย์นิเทศก์ (UserARU) สำเร็จ',
      stats: {
        processed: inserted + updated,
        inserted: inserted,
        updated: updated,
        skipped: skipped,
        totalInDatabase: finalRows.length
      },
      usersAru: getSafeUserAruList_()
    };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาดในการนำเข้าไฟล์ UserARU: ' + err.message };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * เปิด/ปิดสถานะบัญชีอาจารย์นิเทศก์ (UserARU)
 */
function toggleUserAruActiveStatus(token, emailInput, nextActive) {
  var lock = LockService.getScriptLock();
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    lock.waitLock(15000);

    var email = normalizeEmail(emailInput);
    var ss = getDatabaseSpreadsheet_();
    var sheet = ss.getSheetByName(SHEET_NAMES.USER_ARU);
    if (!sheet) return { success: false, message: 'ไม่พบข้อมูลบัญชี UserARU' };
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { success: false, message: 'ไม่พบข้อมูลบัญชี UserARU' };

    var emails = sheet.getRange(2, 4, lastRow - 1, 1).getDisplayValues();
    for (var i = 0; i < emails.length; i++) {
      if (normalizeEmail(emails[i][0]) === email) {
        var flag = parseIsActive(nextActive);
        sheet.getRange(i + 2, 8).setValue(flag);
        sheet.getRange(i + 2, 9).setNumberFormat('@').setValue(formatDateTimeThai_(new Date()));
        bumpDataVersion_('USER_ARU');
        return {
          success: true,
          message: flag ? 'เปิดใช้งานบัญชี UserARU เรียบร้อยแล้ว' : 'ระงับบัญชี UserARU เรียบร้อยแล้ว',
          usersAru: getSafeUserAruList_()
        };
      }
    }
    return { success: false, message: 'ไม่พบบัญชี UserARU ที่ต้องการแก้ไข' };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + err.message };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * ลบบัญชีอาจารย์นิเทศก์ออกจากชีต UserARU
 */
function deleteUserAruRecord(token, emailInput) {
  var lock = LockService.getScriptLock();
  try {
    if (!validateAdminToken_(token)) {
      return { success: false, unauthorized: true, message: 'เซสชันหมดอายุ (เกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่' };
    }
    lock.waitLock(15000);

    var email = normalizeEmail(emailInput);
    var ss = getDatabaseSpreadsheet_();
    var sheet = ss.getSheetByName(SHEET_NAMES.USER_ARU);
    if (!sheet) return { success: false, message: 'ไม่พบข้อมูลบัญชี UserARU' };
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { success: false, message: 'ไม่พบข้อมูลบัญชี UserARU' };

    var emails = sheet.getRange(2, 4, lastRow - 1, 1).getDisplayValues();
    for (var i = emails.length - 1; i >= 0; i--) {
      if (normalizeEmail(emails[i][0]) === email) {
        sheet.deleteRow(i + 2);
        bumpDataVersion_('USER_ARU');
        return {
          success: true,
          message: 'ลบบัญชี UserARU เรียบร้อยแล้ว',
          usersAru: getSafeUserAruList_()
        };
      }
    }
    return { success: false, message: 'ไม่พบบัญชี UserARU ที่ต้องการลบ' };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + err.message };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
