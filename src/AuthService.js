/**
 * AuthService.js
 * ระบบยืนยันตัวตนผู้ประเมินด้วย Email OTP (อ้างอิงสิทธิ์จากชีต Users)
 * ป้องกันบุคคลภายนอกที่ไม่มีสิทธิ์เข้ามากรอกคะแนนประเมิน
 * มหาวิทยาลัยราชภัฏพระนครศรีอยุธยา (ARU-SPC)
 */

var EVAL_OTP_TTL = 300; // อายุรหัส OTP 5 นาที (300 วินาที)
var EVAL_OTP_COOLDOWN = 60; // เว้นระยะขอรหัสใหม่ 60 วินาที
var EVAL_OTP_MAX_ATTEMPTS = 5; // กรอก OTP ผิดได้สูงสุด 5 ครั้งต่อรหัส
var EVAL_OTP_RATE_WINDOW = 1800; // หน้าต่างจำกัดการขอรหัส 30 นาที
var EVAL_OTP_MAX_REQUESTS = 5; // ขอ OTP ได้สูงสุด 5 ครั้งใน 30 นาทีต่ออีเมล
var EVAL_SESSION_TTL = 3600; // อายุเซสชันผู้ประเมินหลังยืนยัน OTP: 60 นาที (3,600 วินาที)
var EVAL_SESSION_MS = EVAL_SESSION_TTL * 1000;

/**
 * สร้างรหัส OTP ตัวเลข 6 หลักแบบสุ่มปลอดภัย
 */
function generateSixDigitOtp() {
  var hex = sha256Hex_(randomTokenSeed_() + '|OTP|' + randomTokenSeed_());
  var num = parseInt(hex.slice(0, 8), 16) % 1000000;
  return ('000000' + num).slice(-6);
}

/**
 * สร้างรหัสอ้างอิง OTP 4 ตัวอักษร (ไม่ใช้ตัวอักษรที่สับสน เช่น O/0/I/1)
 */
function generateOtpRefCode() {
  var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var hex = sha256Hex_(randomTokenSeed_() + '|REF');
  var out = '';
  for (var i = 0; i < 4; i++) {
    var idx = parseInt(hex.slice(i * 2, i * 2 + 2), 16) % alphabet.length;
    out += alphabet.charAt(idx);
  }
  return out;
}

/**
 * แฮชรหัส OTP เพื่อเก็บเฉพาะค่าแฮชใน Cache (ไม่เก็บรหัสจริง)
 */
function hashOtpCode(email, otpCode, refCode) {
  return sha256Hex_('ARU_SPC_OTP_V1::' + normalizeEmail(email) + '::' + String(otpCode || '').trim() + '::' + String(refCode || '').trim());
}

/**
 * ปิดบังบางส่วนของอีเมลสำหรับแสดงผล เช่น so***@aru.ac.th
 */
function maskEmail(email) {
  var clean = normalizeEmail(email);
  var parts = clean.split('@');
  if (parts.length !== 2) return clean;
  var local = parts[0];
  var domain = parts[1];
  if (local.length <= 2) {
    return local.charAt(0) + '***@' + domain;
  }
  return local.slice(0, 2) + '***' + local.slice(-1) + '@' + domain;
}

/**
 * ตรวจสอบความถูกต้องของรูปแบบอีเมล
 */
function isValidEmailFormat(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email));
}

/**
 * ตรวจสอบและอ่านข้อมูลเซสชันผู้ประเมินจาก Token
 */
function getEvaluatorSessionInfo_(token) {
  if (!token || typeof token !== 'string') return null;
  var cache = CacheService.getScriptCache();
  var cacheKey = 'EVAL_TOKEN_' + token;
  var raw = cache.get(cacheKey);
  if (!raw) return null;

  var nowMs = new Date().getTime();
  try {
    var parsed = JSON.parse(raw);
    if (!parsed || !parsed.email || typeof parsed.expiresAt !== 'number' || nowMs >= parsed.expiresAt) {
      cache.remove(cacheKey);
      return null;
    }
    return parsed;
  } catch (e) {
    cache.remove(cacheKey);
    return null;
  }
}

/**
 * ตรวจสอบว่าผู้ประเมินมีเซสชันถูกต้องและยังมีสิทธิ์ active ในชีต Users
 */
function requireActiveEvaluatorSession_(token) {
  var session = getEvaluatorSessionInfo_(token);
  if (!session) {
    return {
      ok: false,
      unauthorized: true,
      message: 'กรุณายืนยันตัวตนด้วย Email OTP ก่อนเข้าใช้งานระบบประเมิน'
    };
  }

  var user = findUserByEmail_(session.email);
  if (!user || !user.is_active) {
    try {
      CacheService.getScriptCache().remove('EVAL_TOKEN_' + token);
    } catch (e) {
      // ignore
    }
    return {
      ok: false,
      unauthorized: true,
      message: 'บัญชีผู้ประเมินนี้ไม่มีสิทธิ์ใช้งานหรือถูกระงับแล้ว กรุณาติดต่อผู้ดูแลระบบ'
    };
  }

  return {
    ok: true,
    session: session,
    user: user
  };
}

/**
 * ขอรหัส OTP ทางอีเมลสำหรับผู้มีสิทธิ์ประเมิน (ตรวจสอบจากชีต Users)
 */
function requestEvaluatorOtp(emailInput) {
  try {
    var email = normalizeEmail(emailInput);
    if (!isValidEmailFormat(email)) {
      return { success: false, message: 'กรุณากรอกรูปแบบอีเมลให้ถูกต้อง' };
    }

    var user = findUserByEmail_(email);
    if (!user) {
      return {
        success: false,
        message: 'ไม่พบอีเมลนี้ในรายชื่อผู้มีสิทธิ์ประเมิน (Users) กรุณาตรวจสอบอีเมลหรือติดต่อผู้ดูแลระบบ'
      };
    }

    if (!user.is_active) {
      return {
        success: false,
        message: 'บัญชีผู้ประเมินนี้ถูกปิดใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ'
      };
    }

    var cache = CacheService.getScriptCache();
    var emailKey = sha256Hex_(email);
    var nowMs = new Date().getTime();

    // 1. ตรวจสอบ Cooldown 60 วินาที
    var cooldownKey = 'EVAL_OTP_CD_' + emailKey;
    var cooldownUntil = Number(cache.get(cooldownKey)) || 0;
    if (cooldownUntil > nowMs) {
      var waitSec = Math.ceil((cooldownUntil - nowMs) / 1000);
      return {
        success: false,
        cooldownSec: waitSec,
        message: 'กรุณารออีก ' + waitSec + ' วินาที ก่อนขอรหัส OTP ใหม่อีกครั้ง'
      };
    }

    // 2. จำกัดจำนวนครั้งในการขอ OTP ต่อ 30 นาที
    var rateKey = 'EVAL_OTP_RATE_' + emailKey;
    var reqCount = Number(cache.get(rateKey)) || 0;
    if (reqCount >= EVAL_OTP_MAX_REQUESTS) {
      return {
        success: false,
        message: 'คุณขอรหัส OTP เกินจำนวนที่กำหนดใน 30 นาที กรุณารอสักครู่แล้วลองใหม่อีกครั้ง'
      };
    }

    // 3. ตรวจสอบโควตาการส่งอีเมลของระบบ
    try {
      if (MailApp.getRemainingDailyQuota() <= 0) {
        return {
          success: false,
          message: 'โควตาการส่งอีเมลประจำวันของระบบเต็มแล้ว กรุณาแจ้งผู้ดูแลระบบ'
        };
      }
    } catch (quotaErr) {
      // หากยังไม่ผ่านการอนุมัติสิทธิ์ MailApp จะไปแจ้งเตือนตอน sendEmail
    }

    var otpCode = generateSixDigitOtp();
    var refCode = generateOtpRefCode();
    var expiresAt = nowMs + (EVAL_OTP_TTL * 1000);
    var otpHash = hashOtpCode(email, otpCode, refCode);

    var displayName = ((user.title ? user.title + ' ' : '') + (user.name || '')).trim() || email;
    var roleLabel = user.role || 'ผู้ประเมินสมรรถนะวิชาชีพครู';
    var subject = '[ARU-SPC] รหัส OTP ยืนยันตัวตนผู้ประเมิน (Ref: ' + refCode + ')';
    var plainBody =
      'เรียน ' + displayName + '\n\n' +
      'รหัส OTP สำหรับเข้าใช้งานระบบประเมินสมรรถนะทางวิชาชีพครู (ARU-SPC) มหาวิทยาลัยราชภัฏพระนครศรีอยุธยา\n\n' +
      'รหัส OTP: ' + otpCode + '\n' +
      'รหัสอ้างอิง (Ref): ' + refCode + '\n' +
      'บทบาทผู้ประเมิน: ' + roleLabel + '\n\n' +
      'รหัสนี้มีอายุการใช้งาน 5 นาที และใช้ได้เพียงครั้งเดียว กรุณาอย่าเปิดเผยรหัสนี้แก่ผู้อื่น\n' +
      'หากท่านไม่ได้เป็นผู้ร้องขอ กรุณาเพิกเฉยต่ออีเมลฉบับนี้';

    var htmlBody =
      '<div style="font-family:\'Sarabun\',Tahoma,Arial,sans-serif;max-width:520px;margin:0 auto;border:1px solid #e5d5b5;border-radius:14px;overflow:hidden;background:#ffffff;">' +
        '<div style="background:linear-gradient(135deg,#6b0f1a,#991b1b);padding:20px 24px;border-bottom:4px solid #facc15;color:#ffffff;">' +
          '<div style="font-size:12px;color:#fde047;letter-spacing:0.5px;">มหาวิทยาลัยราชภัฏพระนครศรีอยุธยา (ARU-SPC)</div>' +
          '<div style="font-size:18px;font-weight:bold;margin-top:4px;">รหัส OTP ยืนยันตัวตนผู้ประเมิน</div>' +
        '</div>' +
        '<div style="padding:24px;color:#292524;line-height:1.6;">' +
          '<p style="margin:0 0 12px;">เรียน <strong>' + displayName + '</strong></p>' +
          '<p style="margin:0 0 16px;font-size:14px;color:#57534e;">กรุณานำรหัส OTP 6 หลักด้านล่างไปกรอกเพื่อยืนยันตัวตนก่อนเข้าประเมินสมรรถนะทางวิชาชีพครู</p>' +
          '<div style="background:#fefce8;border:2px dashed #ca8a04;border-radius:12px;padding:18px;text-align:center;margin:18px 0;">' +
            '<div style="font-size:12px;color:#78350f;font-weight:bold;">รหัสยืนยันตัวตน (OTP)</div>' +
            '<div style="font-size:34px;font-weight:bold;letter-spacing:8px;color:#7f1d1d;margin:6px 0;font-family:monospace;">' + otpCode + '</div>' +
            '<div style="font-size:12px;color:#78716c;">รหัสอ้างอิง (Ref): <strong>' + refCode + '</strong> | บทบาท: ' + roleLabel + '</div>' +
          '</div>' +
          '<p style="margin:14px 0 0;font-size:13px;color:#b91c1c;font-weight:bold;">* รหัส OTP นี้มีอายุการใช้งาน 5 นาที และใช้ได้เพียง 1 ครั้ง กรุณาห้ามเปิดเผยให้ผู้อื่นทราบ</p>' +
          '<p style="margin:8px 0 0;font-size:12px;color:#78716c;">หากท่านไม่ได้ทำรายการนี้ สามารถเพิกเฉยต่ออีเมลฉบับนี้ได้ทันที</p>' +
        '</div>' +
      '</div>';

    MailApp.sendEmail({
      to: email,
      subject: subject,
      body: plainBody,
      htmlBody: htmlBody,
      name: 'ระบบประเมินสมรรถนะทางวิชาชีพครู ARU-SPC'
    });

    // บันทึกเฉพาะ Hash ของ OTP ลง Cache (ไม่เก็บรหัสจริง)
    cache.put('EVAL_OTP_' + emailKey, JSON.stringify({
      otpHash: otpHash,
      refCode: refCode,
      expiresAt: expiresAt,
      attempts: 0
    }), EVAL_OTP_TTL);

    cache.put(cooldownKey, String(nowMs + (EVAL_OTP_COOLDOWN * 1000)), EVAL_OTP_COOLDOWN);
    cache.put(rateKey, String(reqCount + 1), EVAL_OTP_RATE_WINDOW);

    return {
      success: true,
      email: email,
      maskedEmail: maskEmail(email),
      refCode: refCode,
      expiresAt: expiresAt,
      expiresInSec: EVAL_OTP_TTL,
      cooldownSec: EVAL_OTP_COOLDOWN,
      message: 'ส่งรหัส OTP ไปยังอีเมล ' + maskEmail(email) + ' เรียบร้อยแล้ว (รหัสอ้างอิง: ' + refCode + ')'
    };
  } catch (err) {
    return {
      success: false,
      message: 'ไม่สามารถส่งอีเมล OTP ได้: ' + err.message
    };
  }
}

/**
 * ตรวจสอบรหัส OTP 6 หลักและออกเซสชันสำหรับผู้ประเมิน
 */
function verifyEvaluatorOtp(emailInput, otpInput) {
  try {
    var email = normalizeEmail(emailInput);
    var cleanOtp = String(otpInput === null || otpInput === undefined ? '' : otpInput).replace(/\D/g, '').trim();

    if (!isValidEmailFormat(email)) {
      return { success: false, message: 'รูปแบบอีเมลไม่ถูกต้อง' };
    }
    if (cleanOtp.length !== 6) {
      return { success: false, message: 'กรุณากรอกรหัส OTP ตัวเลขให้ครบ 6 หลัก' };
    }

    var cache = CacheService.getScriptCache();
    var emailKey = sha256Hex_(email);
    var otpKey = 'EVAL_OTP_' + emailKey;
    var raw = cache.get(otpKey);
    if (!raw) {
      return {
        success: false,
        expired: true,
        message: 'ไม่พบรหัส OTP หรือรหัสหมดอายุแล้ว กรุณากดขอรหัส OTP ใหม่อีกครั้ง'
      };
    }

    var record;
    try {
      record = JSON.parse(raw);
    } catch (parseErr) {
      cache.remove(otpKey);
      return { success: false, expired: true, message: 'รหัส OTP ไม่ถูกต้อง กรุณาขอรหัสใหม่' };
    }

    var nowMs = new Date().getTime();
    if (!record || typeof record.expiresAt !== 'number' || nowMs >= record.expiresAt) {
      cache.remove(otpKey);
      return {
        success: false,
        expired: true,
        message: 'รหัส OTP หมดอายุแล้ว (เกิน 5 นาที) กรุณาขอรหัส OTP ใหม่อีกครั้ง'
      };
    }

    var expectedHash = hashOtpCode(email, cleanOtp, record.refCode);
    if (!constantTimeEqual_(expectedHash, record.otpHash)) {
      var nextAttempts = (Number(record.attempts) || 0) + 1;
      if (nextAttempts >= EVAL_OTP_MAX_ATTEMPTS) {
        cache.remove(otpKey);
        return {
          success: false,
          expired: true,
          message: 'กรอกรหัส OTP ผิดเกิน ' + EVAL_OTP_MAX_ATTEMPTS + ' ครั้ง รหัสนี้ถูกยกเลิกแล้ว กรุณาขอรหัส OTP ใหม่'
        };
      }
      record.attempts = nextAttempts;
      var remSec = Math.max(10, Math.ceil((record.expiresAt - nowMs) / 1000));
      cache.put(otpKey, JSON.stringify(record), remSec);
      return {
        success: false,
        message: 'รหัส OTP ไม่ถูกต้อง (เหลือโอกาสอีก ' + (EVAL_OTP_MAX_ATTEMPTS - nextAttempts) + ' ครั้ง)'
      };
    }

    // ยืนยันสำเร็จ: ลบ OTP ทิ้งทันที (ใช้ได้ครั้งเดียว)
    cache.remove(otpKey);

    // ตรวจสอบสิทธิ์ในชีต Users อีกครั้ง
    var user = findUserByEmail_(email);
    if (!user || !user.is_active) {
      return {
        success: false,
        message: 'บัญชีผู้ประเมินนี้ไม่มีสิทธิ์ใช้งานหรือถูกระงับแล้ว กรุณาติดต่อผู้ดูแลระบบ'
      };
    }

    var displayFullName = ((user.title ? user.title + ' ' : '') + (user.name || '')).trim() || user.email;
    var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '') + '_' + nowMs;
    var expiresAt = nowMs + EVAL_SESSION_MS;
    var sessionData = {
      email: user.email,
      title: user.title || '',
      name: user.name || '',
      display_name: displayFullName,
      role: user.role,
      allowedRoles: user.allowed_roles,
      issuedAt: nowMs,
      expiresAt: expiresAt
    };

    cache.put('EVAL_TOKEN_' + token, JSON.stringify(sessionData), EVAL_SESSION_TTL);

    return {
      success: true,
      token: token,
      expiresAt: expiresAt,
      sessionTtlSec: EVAL_SESSION_TTL,
      user: {
        email: user.email,
        title: user.title || '',
        name: user.name || '',
        display_name: displayFullName,
        role: user.role,
        allowed_roles: user.allowed_roles
      },
      message: 'ยืนยันตัวตนสำเร็จ ยินดีต้อนรับ ' + displayFullName
    };
  } catch (err) {
    return {
      success: false,
      message: 'เกิดข้อผิดพลาดในการยืนยันรหัส OTP: ' + err.message
    };
  }
}

/**
 * ตรวจสอบสถานะเซสชันผู้ประเมินปัจจุบัน (เมื่อรีเฟรชหน้าเว็บ)
 */
function validateEvaluatorSession(token) {
  try {
    var check = requireActiveEvaluatorSession_(token);
    if (!check.ok) {
      return { success: false, unauthorized: true, message: check.message };
    }
    var displayFullName = ((check.user.title ? check.user.title + ' ' : '') + (check.user.name || '')).trim() || check.user.email;
    return {
      success: true,
      expiresAt: check.session.expiresAt,
      user: {
        email: check.user.email,
        title: check.user.title || '',
        name: check.user.name || '',
        display_name: displayFullName,
        role: check.user.role,
        allowed_roles: check.user.allowed_roles
      }
    };
  } catch (err) {
    return { success: false, unauthorized: true, message: err.message };
  }
}

/**
 * ออกจากระบบผู้ประเมิน
 */
function logoutEvaluator(token) {
  try {
    if (token) {
      CacheService.getScriptCache().remove('EVAL_TOKEN_' + token);
    }
    return { success: true };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

// สำหรับรองรับการรัน Unit Test ใน Node.js (ไม่กระทบ Google Apps Script)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    EVAL_OTP_TTL: EVAL_OTP_TTL,
    EVAL_OTP_COOLDOWN: EVAL_OTP_COOLDOWN,
    EVAL_OTP_MAX_ATTEMPTS: EVAL_OTP_MAX_ATTEMPTS,
    EVAL_SESSION_TTL: EVAL_SESSION_TTL,
    generateSixDigitOtp: generateSixDigitOtp,
    generateOtpRefCode: generateOtpRefCode,
    hashOtpCode: hashOtpCode,
    maskEmail: maskEmail,
    isValidEmailFormat: isValidEmailFormat
  };
}
