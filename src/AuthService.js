/**
 * AuthService.js
 * ระบบยืนยันตัวตนผู้ประเมินทั้ง 2 ช่องทาง:
 * 1) ครูพี่เลี้ยง — ยืนยันตัวตนด้วย Email OTP (อ้างอิงสิทธิ์จากชีต Users)
 * 2) อาจารย์นิเทศก์วิชาชีพครูหรือวิชาเอก — Login ด้วยเลขบัตรประจำตัวประชาชน + รหัสผ่าน (ชีต UserARU)
 *    พร้อมระบบลงทะเบียนครั้งแรกด้วย Email OTP และรีเซ็ตรหัสผ่านด้วย Email OTP
 * มหาวิทยาลัยราชภัฏพระนครศรีอยุธยา (ARU-SPC)
 */

var EVAL_OTP_TTL = 300; // อายุรหัส OTP 5 นาที (300 วินาที)
var EVAL_OTP_COOLDOWN = 60; // เว้นระยะขอรหัสใหม่ 60 วินาที
var EVAL_OTP_MAX_ATTEMPTS = 5; // กรอก OTP ผิดได้สูงสุด 5 ครั้งต่อรหัส
var EVAL_OTP_RATE_WINDOW = 1800; // หน้าต่างจำกัดการขอรหัส 30 นาที
var EVAL_OTP_MAX_REQUESTS = 5; // ขอ OTP ได้สูงสุด 5 ครั้งใน 30 นาทีต่ออีเมล
var EVAL_SESSION_TTL = 3600; // อายุเซสชันผู้ประเมิน: 60 นาที (3,600 วินาที)
var EVAL_SESSION_MS = EVAL_SESSION_TTL * 1000;
var ARU_LOGIN_MAX_ATTEMPTS = 5; // กรอกรหัสผ่านผิดสูงสุด 5 ครั้ง
var ARU_LOGIN_LOCKOUT_TTL = 900; // ระงับชั่วคราว 15 นาที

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
 * แฮชรหัสผ่านสำหรับบัญชี UserARU ด้วย Salt สุ่มเฉพาะรายคน + SHA-256
 * รูปแบบ: <saltHex>:<hashHex>
 */
function hashUserAruPassword(plainPassword, saltOverride) {
  var salt = saltOverride || sha256Hex_(randomTokenSeed_() + '|PW_SALT').slice(0, 32);
  var hash = sha256Hex_('ARU_USER_PW_V1::' + salt + '::' + String(plainPassword || ''));
  return salt + ':' + hash;
}

/**
 * ตรวจสอบรหัสผ่านบัญชี UserARU แบบ Constant-Time
 */
function verifyUserAruPassword(plainPassword, storedSaltAndHash) {
  var raw = String(storedSaltAndHash || '').trim();
  var parts = raw.split(':');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  var expected = hashUserAruPassword(plainPassword, parts[0]);
  return constantTimeEqual_(expected, raw);
}

/**
 * ปิดบังบางส่วนของอีเมลสำหรับแสดงผล เช่น so***i@aru.ac.th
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
 * ตรวจสอบความถูกต้องของรูปแบบอีเมล (รองรับทุกผู้ให้บริการอีเมล)
 */
function isValidEmailFormat(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email));
}

/**
 * ฟังก์ชันกลางสำหรับส่งอีเมล OTP พร้อมบันทึกค่าแฮชลง Cache
 */
function sendOtpEmailAndCache_(email, displayName, roleLabel, purposeLabel, cachePrefix) {
  var cache = CacheService.getScriptCache();
  var emailKey = sha256Hex_(email);
  var nowMs = new Date().getTime();

  // 1. ตรวจสอบ Cooldown 60 วินาที
  var cooldownKey = cachePrefix + '_CD_' + emailKey;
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
  var rateKey = cachePrefix + '_RATE_' + emailKey;
  var reqCount = Number(cache.get(rateKey)) || 0;
  if (reqCount >= EVAL_OTP_MAX_REQUESTS) {
    return {
      success: false,
      message: 'คุณขอรหัส OTP เกินจำนวนที่กำหนดใน 30 นาที กรุณารอสักครู่แล้วลองใหม่อีกครั้ง'
    };
  }

  // 3. ตรวจสอบโควตาการส่งอีเมลประจำวัน
  try {
    if (MailApp.getRemainingDailyQuota() <= 0) {
      return {
        success: false,
        message: 'โควตาการส่งอีเมลประจำวันของระบบเต็มแล้ว กรุณาแจ้งผู้ดูแลระบบ'
      };
    }
  } catch (quotaErr) {
    // ปล่อยให้ไปแจ้งเตือนตอน sendEmail
  }

  var otpCode = generateSixDigitOtp();
  var refCode = generateOtpRefCode();
  var expiresAt = nowMs + (EVAL_OTP_TTL * 1000);
  var otpHash = hashOtpCode(email, otpCode, refCode);

  var subject = '[ARU-SPC] รหัส OTP ' + purposeLabel + ' (Ref: ' + refCode + ')';
  var plainBody =
    'เรียน ' + displayName + '\n\n' +
    'รหัส OTP สำหรับ' + purposeLabel + ' ระบบประเมินสมรรถนะทางวิชาชีพครู (ARU-SPC) มหาวิทยาลัยราชภัฏพระนครศรีอยุธยา\n\n' +
    'รหัส OTP: ' + otpCode + '\n' +
    'รหัสอ้างอิง (Ref): ' + refCode + '\n' +
    'บทบาทผู้ประเมิน: ' + roleLabel + '\n\n' +
    'รหัสนี้มีอายุการใช้งาน 5 นาที และใช้ได้เพียงครั้งเดียว กรุณาอย่าเปิดเผยรหัสนี้แก่ผู้อื่น\n' +
    'หากท่านไม่ได้เป็นผู้ร้องขอ กรุณาเพิกเฉยต่ออีเมลฉบับนี้';

  var htmlBody =
    '<div style="font-family:\'Sarabun\',Tahoma,Arial,sans-serif;max-width:520px;margin:0 auto;border:1px solid #e5d5b5;border-radius:14px;overflow:hidden;background:#ffffff;">' +
      '<div style="background:linear-gradient(135deg,#6b0f1a,#991b1b);padding:20px 24px;border-bottom:4px solid #facc15;color:#ffffff;">' +
        '<div style="font-size:12px;color:#fde047;letter-spacing:0.5px;">มหาวิทยาลัยราชภัฏพระนครศรีอยุธยา (ARU-SPC)</div>' +
        '<div style="font-size:18px;font-weight:bold;margin-top:4px;">รหัส OTP ' + purposeLabel + '</div>' +
      '</div>' +
      '<div style="padding:24px;color:#292524;line-height:1.6;">' +
        '<p style="margin:0 0 12px;">เรียน <strong>' + displayName + '</strong></p>' +
        '<p style="margin:0 0 16px;font-size:14px;color:#57534e;">กรุณานำรหัส OTP 6 หลักด้านล่างไปกรอกเพื่อ' + purposeLabel + '</p>' +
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

  cache.put(cachePrefix + '_OTP_' + emailKey, JSON.stringify({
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
}

/**
 * ฟังก์ชันกลางสำหรับตรวจสอบและเผาทิ้งรหัส OTP (ใช้ได้ครั้งเดียว)
 */
function verifyAndConsumeOtp_(email, otpInput, cachePrefix) {
  var cleanOtp = String(otpInput === null || otpInput === undefined ? '' : otpInput).replace(/\D/g, '').trim();
  if (cleanOtp.length !== 6) {
    return { ok: false, message: 'กรุณากรอกรหัส OTP ตัวเลขให้ครบ 6 หลัก' };
  }

  var cache = CacheService.getScriptCache();
  var emailKey = sha256Hex_(email);
  var otpKey = cachePrefix + '_OTP_' + emailKey;
  var raw = cache.get(otpKey);
  if (!raw) {
    return { ok: false, expired: true, message: 'ไม่พบรหัส OTP หรือรหัสหมดอายุแล้ว กรุณากดขอรหัส OTP ใหม่อีกครั้ง' };
  }

  var record;
  try {
    record = JSON.parse(raw);
  } catch (parseErr) {
    cache.remove(otpKey);
    return { ok: false, expired: true, message: 'รหัส OTP ไม่ถูกต้อง กรุณาขอรหัสใหม่' };
  }

  var nowMs = new Date().getTime();
  if (!record || typeof record.expiresAt !== 'number' || nowMs >= record.expiresAt) {
    cache.remove(otpKey);
    return { ok: false, expired: true, message: 'รหัส OTP หมดอายุแล้ว (เกิน 5 นาที) กรุณาขอรหัส OTP ใหม่อีกครั้ง' };
  }

  var expectedHash = hashOtpCode(email, cleanOtp, record.refCode);
  if (!constantTimeEqual_(expectedHash, record.otpHash)) {
    var nextAttempts = (Number(record.attempts) || 0) + 1;
    if (nextAttempts >= EVAL_OTP_MAX_ATTEMPTS) {
      cache.remove(otpKey);
      return { ok: false, expired: true, message: 'กรอกรหัส OTP ผิดเกิน ' + EVAL_OTP_MAX_ATTEMPTS + ' ครั้ง รหัสนี้ถูกยกเลิกแล้ว กรุณาขอรหัส OTP ใหม่' };
    }
    record.attempts = nextAttempts;
    var remSec = Math.max(10, Math.ceil((record.expiresAt - nowMs) / 1000));
    cache.put(otpKey, JSON.stringify(record), remSec);
    return { ok: false, message: 'รหัส OTP ไม่ถูกต้อง (เหลือโอกาสอีก ' + (EVAL_OTP_MAX_ATTEMPTS - nextAttempts) + ' ครั้ง)' };
  }

  // ลบ OTP ทิ้งทันทีหลังยืนยันสำเร็จ (Single-Use)
  cache.remove(otpKey);
  return { ok: true };
}

/**
 * ออกเซสชัน Token ให้ผู้ประเมิน (ใช้ร่วมกันทั้ง ครูพี่เลี้ยง และ อาจารย์นิเทศก์ UserARU)
 */
function issueEvaluatorSession_(userObj, authMode, allowedRoles) {
  var nowMs = new Date().getTime();
  var displayFullName = ((userObj.title ? userObj.title + ' ' : '') + (userObj.name || '')).trim() || userObj.email;
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '') + '_' + nowMs;
  var expiresAt = nowMs + EVAL_SESSION_MS;

  var sessionData = {
    auth_mode: authMode,
    email: userObj.email,
    title: userObj.title || '',
    name: userObj.name || '',
    display_name: displayFullName,
    role: allowedRoles.join(', '),
    allowedRoles: allowedRoles,
    issuedAt: nowMs,
    expiresAt: expiresAt
  };

  CacheService.getScriptCache().put('EVAL_TOKEN_' + token, JSON.stringify(sessionData), EVAL_SESSION_TTL);

  return {
    success: true,
    token: token,
    expiresAt: expiresAt,
    sessionTtlSec: EVAL_SESSION_TTL,
    user: {
      auth_mode: authMode,
      email: userObj.email,
      title: userObj.title || '',
      name: userObj.name || '',
      display_name: displayFullName,
      role: allowedRoles.join(', '),
      allowed_roles: allowedRoles
    },
    message: 'เข้าสู่ระบบสำเร็จ ยินดีต้อนรับ ' + displayFullName
  };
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
 * ตรวจสอบว่าผู้ประเมินมีเซสชันถูกต้องและยังมีสิทธิ์ active (รองรับทั้ง Users และ UserARU)
 * แคชผลตรวจสอบสิทธิ์แบบผูกกับเวอร์ชันชีต (ยกเลิกทันทีหากแอดมินแก้ไข/ระงับสิทธิ์) เพื่อลดการอ่านชีตซ้ำทุกครั้งที่ค้นหานักศึกษา
 */
function requireActiveEvaluatorSession_(token) {
  var session = getEvaluatorSessionInfo_(token);
  if (!session) {
    return {
      ok: false,
      unauthorized: true,
      message: 'กรุณายืนยันตัวตนหรือเข้าสู่ระบบก่อนเข้ากรอกคะแนนประเมิน'
    };
  }

  var isAruMode = session.auth_mode === 'aru_login';
  var verDomain = isAruMode ? 'USER_ARU' : 'USERS';
  var authCacheKey = '';
  try {
    var ver = getDataVersion_(verDomain);
    authCacheKey = 'AUTH_USR_' + ver + '_' + (isAruMode ? 'ARU' : (session.auth_mode || 'OTP')) + '_' + sha256Hex_(session.email).slice(0, 24);
    var cachedUserStr = CacheService.getScriptCache().get(authCacheKey);
    if (cachedUserStr) {
      var cachedUser = JSON.parse(cachedUserStr);
      if (cachedUser && cachedUser.email) {
        return {
          ok: true,
          session: session,
          user: cachedUser
        };
      }
    }
  } catch (cacheErr) {
    authCacheKey = '';
  }

  // กรณีเข้าสู่ระบบผ่านบัญชี UserARU (อาจารย์นิเทศก์วิชาชีพครู/วิชาเอก เท่านั้น)
  if (isAruMode) {
    var aruUser = findUserAruByEmail_(session.email);
    if (!aruUser || !aruUser.is_active) {
      try { CacheService.getScriptCache().remove('EVAL_TOKEN_' + token); } catch (e) {}
      return {
        ok: false,
        unauthorized: true,
        message: 'บัญชีอาจารย์นิเทศก์นี้ถูกปิดใช้งานหรือไม่มีสิทธิ์แล้ว กรุณาติดต่อผู้ดูแลระบบ'
      };
    }
    var aruRoles = filterAruSupervisorRoles(aruUser.role);
    if (aruRoles.length === 0) aruRoles = ARU_SUPERVISOR_TYPES.slice();
    var resolvedAruUser = {
      auth_mode: 'aru_login',
      email: aruUser.email,
      title: aruUser.title || '',
      name: aruUser.name || '',
      display_name: aruUser.display_name,
      role: aruRoles.join(', '),
      allowed_roles: aruRoles
    };
    if (authCacheKey) {
      try { CacheService.getScriptCache().put(authCacheKey, JSON.stringify(resolvedAruUser), 120); } catch (e) {}
    }
    return {
      ok: true,
      session: session,
      user: resolvedAruUser
    };
  }

  // กรณีเข้าสู่ระบบผ่าน Email OTP (ชีต Users — โดยเฉพาะครูพี่เลี้ยง)
  var user = findUserByEmail_(session.email);
  if (!user || !user.is_active) {
    try { CacheService.getScriptCache().remove('EVAL_TOKEN_' + token); } catch (e) {}
    return {
      ok: false,
      unauthorized: true,
      message: 'บัญชีผู้ประเมินนี้ไม่มีสิทธิ์ใช้งานหรือถูกระงับแล้ว กรุณาติดต่อผู้ดูแลระบบ'
    };
  }

  var effectiveRoles = session.auth_mode === 'mentor_otp'
    ? ['ครูพี่เลี้ยง']
    : (user.allowed_roles || EVALUATOR_TYPES.slice());

  var resolvedOtpUser = {
    auth_mode: session.auth_mode || 'mentor_otp',
    email: user.email,
    title: user.title || '',
    name: user.name || '',
    display_name: user.display_name,
    role: effectiveRoles.join(', '),
    allowed_roles: effectiveRoles
  };
  if (authCacheKey) {
    try { CacheService.getScriptCache().put(authCacheKey, JSON.stringify(resolvedOtpUser), 120); } catch (e) {}
  }

  return {
    ok: true,
    session: session,
    user: resolvedOtpUser
  };
}

// =========================================================================
// ช่องทางที่ 1: ครูพี่เลี้ยง (ยืนยันตัวตนด้วย Email OTP จากชีต Users)
// =========================================================================

/**
 * ขอรหัส OTP ทางอีเมลสำหรับครูพี่เลี้ยง (ตรวจสอบจากชีต Users)
 */
function requestEvaluatorOtp(emailInput, portalMode) {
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

    var isMentorPortal = portalMode === 'mentor';
    if (isMentorPortal && user.allowed_roles.indexOf('ครูพี่เลี้ยง') === -1) {
      return {
        success: false,
        message: 'อีเมลนี้ไม่ได้อยู่ในสิทธิ์ "ครูพี่เลี้ยง" หากท่านเป็นอาจารย์นิเทศก์ กรุณาเข้าใช้งานที่เมนู "อาจารย์นิเทศก์วิชาชีพครูหรือวิชาเอก"'
      };
    }

    var displayName = ((user.title ? user.title + ' ' : '') + (user.name || '')).trim() || email;
    var roleLabel = isMentorPortal ? 'ครูพี่เลี้ยง' : (user.role || 'ผู้ประเมินสมรรถนะวิชาชีพครู');
    return sendOtpEmailAndCache_(email, displayName, roleLabel, 'ยืนยันตัวตนผู้ประเมิน (ครูพี่เลี้ยง)', 'EVAL');
  } catch (err) {
    return {
      success: false,
      message: 'ไม่สามารถส่งอีเมล OTP ได้: ' + err.message
    };
  }
}

/**
 * ตรวจสอบรหัส OTP 6 หลักสำหรับครูพี่เลี้ยงและออกเซสชัน
 */
function verifyEvaluatorOtp(emailInput, otpInput, portalMode) {
  try {
    var email = normalizeEmail(emailInput);
    if (!isValidEmailFormat(email)) {
      return { success: false, message: 'รูปแบบอีเมลไม่ถูกต้อง' };
    }

    var check = verifyAndConsumeOtp_(email, otpInput, 'EVAL');
    if (!check.ok) {
      return { success: false, expired: Boolean(check.expired), message: check.message };
    }

    var user = findUserByEmail_(email);
    if (!user || !user.is_active) {
      return {
        success: false,
        message: 'บัญชีผู้ประเมินนี้ไม่มีสิทธิ์ใช้งานหรือถูกระงับแล้ว กรุณาติดต่อผู้ดูแลระบบ'
      };
    }

    var isMentorPortal = portalMode === 'mentor';
    var allowedRoles = isMentorPortal ? ['ครูพี่เลี้ยง'] : user.allowed_roles;
    if (isMentorPortal && user.allowed_roles.indexOf('ครูพี่เลี้ยง') === -1) {
      return {
        success: false,
        message: 'บัญชีนี้ไม่มีสิทธิ์ประเมินในประเภท "ครูพี่เลี้ยง"'
      };
    }

    return issueEvaluatorSession_(user, isMentorPortal ? 'mentor_otp' : 'email_otp', allowedRoles);
  } catch (err) {
    return {
      success: false,
      message: 'เกิดข้อผิดพลาดในการยืนยันรหัส OTP: ' + err.message
    };
  }
}

// =========================================================================
// ช่องทางที่ 2: อาจารย์นิเทศก์วิชาชีพครูหรือวิชาเอก (UserARU Login + ลงทะเบียนครั้งแรกด้วย Email OTP)
// =========================================================================

/**
 * ดึงข้อมูลตั้งต้นของอาจารย์นิเทศก์ที่อนุญาตให้ลงทะเบียนครั้งแรก (ตรวจจาก UserARU ก่อน แล้วรองรับ Users)
 */
function findEligibleAruPreRegUser_(email) {
  var existingAru = findUserAruByEmail_(email);
  if (existingAru) {
    var alreadyDone = Boolean(existingAru.national_id && existingAru.password_hash);
    if (alreadyDone) {
      return {
        eligible: false,
        alreadyRegistered: true,
        message: 'อีเมลนี้ลงทะเบียนสร้างบัญชี UserARU เรียบร้อยแล้ว กรุณาเข้าสู่ระบบด้วยเลขบัตรประจำตัวประชาชนและรหัสผ่าน (หรือกดลืมรหัสผ่าน)'
      };
    }
    if (!existingAru.is_active) {
      return {
        eligible: false,
        message: 'บัญชีนี้ถูกปิดใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ'
      };
    }
    var aruRolesFromSheet = filterAruSupervisorRoles(existingAru.role);
    if (aruRolesFromSheet.length === 0) {
      aruRolesFromSheet = ARU_SUPERVISOR_TYPES.slice();
    }
    return {
      eligible: true,
      source: 'UserARU',
      rowNumber: existingAru.rowNumber,
      email: existingAru.email,
      title: existingAru.title || '',
      name: existingAru.name || '',
      aruRoles: aruRolesFromSheet
    };
  }

  // Fallback: รองรับกรณีผู้ดูแลระบบเพิ่มสิทธิ์อาจารย์นิเทศก์ไว้ในชีต Users
  var baseUser = findUserByEmail_(email);
  if (!baseUser) {
    return {
      eligible: false,
      message: 'ไม่พบอีเมลนี้ในรายชื่ออาจารย์นิเทศก์ตั้งต้น (UserARU) กรุณาติดต่อผู้ดูแลระบบเพื่อเพิ่มข้อมูลพื้นฐานก่อนลงทะเบียน'
    };
  }
  if (!baseUser.is_active) {
    return {
      eligible: false,
      message: 'บัญชีนี้ถูกปิดใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ'
    };
  }
  var aruRoles = filterAruSupervisorRoles(baseUser.role);
  if (aruRoles.length === 0) {
    return {
      eligible: false,
      message: 'อีเมลนี้ได้รับสิทธิ์เฉพาะ "ครูพี่เลี้ยง" กรุณาเข้าใช้งานผ่านเมนู "ครูพี่เลี้ยง (Email OTP)" แทน'
    };
  }
  return {
    eligible: true,
    source: 'Users',
    rowNumber: null,
    email: baseUser.email,
    title: baseUser.title || '',
    name: baseUser.name || '',
    aruRoles: aruRoles
  };
}

/**
 * ขอรหัส Email OTP สำหรับการลงทะเบียนเข้าใช้งานครั้งแรกของอาจารย์นิเทศก์ (UserARU)
 */
function requestAruRegisterOtp(emailInput) {
  try {
    var email = normalizeEmail(emailInput);
    if (!isValidEmailFormat(email)) {
      return { success: false, message: 'กรุณากรอกรูปแบบอีเมลให้ถูกต้อง' };
    }

    var check = findEligibleAruPreRegUser_(email);
    if (!check.eligible) {
      return {
        success: false,
        alreadyRegistered: Boolean(check.alreadyRegistered),
        message: check.message
      };
    }

    var displayName = ((check.title ? check.title + ' ' : '') + (check.name || '')).trim() || email;
    var sendRes = sendOtpEmailAndCache_(
      email,
      displayName,
      check.aruRoles.join(', '),
      'ลงทะเบียนเข้าใช้งานครั้งแรก (อาจารย์นิเทศก์ฯ)',
      'ARU_REG'
    );
    if (!sendRes.success) return sendRes;

    sendRes.prefill = {
      title: check.title || '',
      name: check.name || '',
      role: check.aruRoles.join(', ')
    };
    return sendRes;
  } catch (err) {
    return {
      success: false,
      message: 'ไม่สามารถส่งรหัส OTP ลงทะเบียนได้: ' + err.message
    };
  }
}

/**
 * ขั้นตอนที่ 2 ของการลงทะเบียน UserARU: ยืนยันรหัส Email OTP 6 หลักก่อนกรอกข้อมูลอื่นๆ
 * เมื่อผ่านแล้วจะออกโทเคนลงทะเบียนชั่วคราว (regToken อายุ 15 นาที ใช้ได้ครั้งเดียว)
 */
function verifyAruRegisterOtp(emailInput, otpInput) {
  try {
    var email = normalizeEmail(emailInput);
    if (!isValidEmailFormat(email)) {
      return { success: false, message: 'รูปแบบอีเมลไม่ถูกต้อง' };
    }

    var otpCheck = verifyAndConsumeOtp_(email, otpInput, 'ARU_REG');
    if (!otpCheck.ok) {
      return { success: false, expired: Boolean(otpCheck.expired), message: otpCheck.message };
    }

    var check = findEligibleAruPreRegUser_(email);
    if (!check.eligible) {
      return {
        success: false,
        alreadyRegistered: Boolean(check.alreadyRegistered),
        message: check.message
      };
    }

    var nowMs = new Date().getTime();
    var regTtlSec = 900; // 15 นาทีสำหรับกรอกรหัสบัตรประชาชนและตั้งรหัสผ่านต่อ
    var regToken = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '') + '_' + nowMs;
    CacheService.getScriptCache().put('ARU_REG_TOKEN_' + regToken, JSON.stringify({
      email: email,
      expiresAt: nowMs + (regTtlSec * 1000)
    }), regTtlSec);

    return {
      success: true,
      regToken: regToken,
      email: email,
      maskedEmail: maskEmail(email),
      prefill: {
        title: check.title || '',
        name: check.name || '',
        role: check.aruRoles.join(', ')
      },
      message: 'ยืนยันรหัส Email OTP เรียบร้อยแล้ว กรุณากรอกรหัสบัตรประจำตัวประชาชนและกำหนดรหัสผ่าน'
    };
  } catch (err) {
    return {
      success: false,
      message: 'เกิดข้อผิดพลาดในการตรวจสอบรหัส OTP: ' + err.message
    };
  }
}

/**
 * ขั้นตอนที่ 3 ของการลงทะเบียน UserARU: บันทึกข้อมูล (กำหนดเลขบัตรประชาชน 13 หลักเป็น Username + ตั้ง Password)
 * ใช้งานได้เฉพาะการกรอกของ อาจารย์นิเทศก์วิชาชีพครู และ อาจารย์นิเทศก์วิชาเอก เท่านั้น
 */
function completeAruRegistration(payload) {
  var lock = LockService.getScriptLock();
  try {
    if (!payload || typeof payload !== 'object') {
      return { success: false, message: 'ข้อมูลลงทะเบียนไม่ถูกต้อง' };
    }

    var email = normalizeEmail(payload.email);
    var regToken = String(payload.reg_token || '').trim();
    var otpCode = String(payload.otp || '').replace(/\D/g, '').trim();
    var cleanId = normalizeNationalId(payload.national_id);
    var password = String(payload.password || '');
    var title = String(payload.title || '').trim();
    var name = String(payload.name || '').trim();

    if (cleanId.length !== 13) {
      return { success: false, message: 'กรุณากรอกรหัสบัตรประจำตัวประชาชนให้ครบ 13 หลัก (ใช้เป็นชื่อผู้ใช้งานเท่านั้น)' };
    }
    if (password.length < 6) {
      return { success: false, message: 'กรุณากำหนดรหัสผ่านอย่างน้อย 6 ตัวอักษร' };
    }

    // ตรวจสอบสิทธิ์จาก reg_token ที่ได้หลังยืนยัน OTP (หรือรองรับ otp โดยตรง)
    var cache = CacheService.getScriptCache();
    var verifiedEmail = '';
    if (regToken) {
      var tokenKey = 'ARU_REG_TOKEN_' + regToken;
      var rawTok = cache.get(tokenKey);
      if (!rawTok) {
        return { success: false, expired: true, message: 'เซสชันการยืนยัน OTP หมดอายุแล้ว กรุณาขอและยืนยันรหัส OTP ใหม่อีกครั้ง' };
      }
      var parsedTok;
      try {
        parsedTok = JSON.parse(rawTok);
      } catch (e) {
        cache.remove(tokenKey);
        return { success: false, expired: true, message: 'โทเคนยืนยันตัวตนไม่ถูกต้อง กรุณาขอรหัส OTP ใหม่' };
      }
      if (!parsedTok || !parsedTok.email || new Date().getTime() >= parsedTok.expiresAt) {
        cache.remove(tokenKey);
        return { success: false, expired: true, message: 'เซสชันการยืนยัน OTP หมดอายุแล้ว กรุณาขอรหัส OTP ใหม่' };
      }
      if (email && normalizeEmail(parsedTok.email) !== email) {
        return { success: false, message: 'อีเมลไม่ตรงกับรายการที่ยืนยัน OTP ไว้' };
      }
      verifiedEmail = normalizeEmail(parsedTok.email);
    } else {
      if (!isValidEmailFormat(email)) {
        return { success: false, message: 'รูปแบบอีเมลไม่ถูกต้อง' };
      }
      var otpCheck = verifyAndConsumeOtp_(email, otpCode, 'ARU_REG');
      if (!otpCheck.ok) {
        return { success: false, expired: Boolean(otpCheck.expired), message: otpCheck.message };
      }
      verifiedEmail = email;
    }

    email = verifiedEmail;
    lock.waitLock(15000);

    var check = findEligibleAruPreRegUser_(email);
    if (!check.eligible) {
      return { success: false, message: check.message };
    }

    var existingByNid = findUserAruByNationalId_(cleanId);
    if (existingByNid && existingByNid.email !== email) {
      return { success: false, message: 'รหัสบัตรประจำตัวประชาชนนี้ถูกลงทะเบียนเป็นชื่อผู้ใช้งานแล้ว กรุณาเข้าสู่ระบบแทน' };
    }

    // ลบ reg_token ทิ้งเมื่อบันทึกสำเร็จ (Single-Use)
    if (regToken) {
      cache.remove('ARU_REG_TOKEN_' + regToken);
    }

    var finalTitle = title || check.title || '';
    var finalName = name || check.name || email;
    var aruRoles = check.aruRoles;
    var roleText = aruRoles.join(', ');
    var encryptedNid = encryptNationalId(cleanId);
    var maskedNid = maskNationalId(cleanId);
    var pwHash = hashUserAruPassword(password);
    var nowStr = formatDateTimeThai_(new Date());

    var ss = getDatabaseSpreadsheet_();
    var sheet = ss.getSheetByName(SHEET_NAMES.USER_ARU);
    if (!sheet) {
      ss = ensureSheetsExist();
      sheet = ss.getSheetByName(SHEET_NAMES.USER_ARU);
    }
    var targetRow = check.source === 'UserARU' && check.rowNumber ? check.rowNumber : (sheet.getLastRow() + 1);
    sheet.getRange(targetRow, 1, 1, 7).setNumberFormat('@');
    sheet.getRange(targetRow, 9, 1, 1).setNumberFormat('@');
    sheet.getRange(targetRow, 1, 1, USER_ARU_HEADERS.length).setValues([[
      encryptedNid,
      maskedNid,
      pwHash,
      email,
      finalTitle,
      finalName,
      roleText,
      true,
      nowStr
    ]]);
    bumpDataVersion_('USER_ARU');

    var sessionRes = issueEvaluatorSession_({
      email: email,
      title: finalTitle,
      name: finalName
    }, 'aru_login', aruRoles);

    sessionRes.message = 'ลงทะเบียนบัญชี UserARU และเข้าสู่ระบบเรียบร้อยแล้ว';
    return sessionRes;
  } catch (err) {
    return {
      success: false,
      message: 'เกิดข้อผิดพลาดในการลงทะเบียน: ' + err.message
    };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * เข้าสู่ระบบอาจารย์นิเทศก์วิชาชีพครูหรือวิชาเอก (User = รหัสบัตรประจำตัวประชาชน 13 หลัก + Password)
 */
function loginAruSupervisor(nationalIdInput, passwordInput) {
  try {
    var cleanId = normalizeNationalId(nationalIdInput);
    var password = String(passwordInput || '');

    if (cleanId.length !== 13) {
      return { success: false, message: 'กรุณากรอกชื่อผู้ใช้งานเป็นรหัสบัตรประจำตัวประชาชนให้ครบ 13 หลัก' };
    }
    if (!password) {
      return { success: false, message: 'กรุณากรอกรหัสผ่าน' };
    }

    var cache = CacheService.getScriptCache();
    var idHash = sha256Hex_(cleanId);
    var lockKey = 'ARU_LOGIN_LOCK_' + idHash;
    var failKey = 'ARU_LOGIN_FAIL_' + idHash;
    var nowMs = new Date().getTime();

    var lockedUntil = Number(cache.get(lockKey)) || 0;
    if (lockedUntil > nowMs) {
      var waitMin = Math.ceil((lockedUntil - nowMs) / 60000);
      return {
        success: false,
        locked: true,
        message: 'กรอกรหัสผ่านผิดเกินกำหนด ระบบระงับชั่วคราว กรุณาลองใหม่ในอีก ' + waitMin + ' นาที'
      };
    }

    var account = findUserAruByNationalId_(cleanId);
    if (!account || !verifyUserAruPassword(password, account.password_hash)) {
      var failCount = (Number(cache.get(failKey)) || 0) + 1;
      cache.put(failKey, String(failCount), ARU_LOGIN_LOCKOUT_TTL);
      if (failCount >= ARU_LOGIN_MAX_ATTEMPTS) {
        cache.put(lockKey, String(nowMs + (ARU_LOGIN_LOCKOUT_TTL * 1000)), ARU_LOGIN_LOCKOUT_TTL);
        cache.remove(failKey);
        return {
          success: false,
          locked: true,
          message: 'เข้าสู่ระบบไม่สำเร็จเกิน ' + ARU_LOGIN_MAX_ATTEMPTS + ' ครั้ง ระบบระงับชั่วคราว 15 นาทีเพื่อความปลอดภัย'
        };
      }
      return {
        success: false,
        message: 'รหัสบัตรประจำตัวประชาชนหรือรหัสผ่านไม่ถูกต้อง (หากใช้งานครั้งแรก กรุณาลงทะเบียนก่อน)'
      };
    }

    if (!account.is_active) {
      return {
        success: false,
        message: 'บัญชีอาจารย์นิเทศก์นี้ถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ'
      };
    }

    // ล้างตัวนับความผิดพลาดเมื่อเข้าสู่ระบบสำเร็จ
    cache.remove(failKey);
    cache.remove(lockKey);

    var aruRoles = filterAruSupervisorRoles(account.role);
    if (aruRoles.length === 0) {
      aruRoles = ARU_SUPERVISOR_TYPES.slice();
    }

    return issueEvaluatorSession_(account, 'aru_login', aruRoles);
  } catch (err) {
    return {
      success: false,
      message: 'เกิดข้อผิดพลาดในการเข้าสู่ระบบ: ' + err.message
    };
  }
}

/**
 * ขอรหัส Email OTP สำหรับรีเซ็ตรหัสผ่านบัญชี UserARU
 */
function requestAruPasswordResetOtp(emailInput) {
  try {
    var email = normalizeEmail(emailInput);
    if (!isValidEmailFormat(email)) {
      return { success: false, message: 'กรุณากรอกรูปแบบอีเมลให้ถูกต้อง' };
    }

    var account = findUserAruByEmail_(email);
    if (!account) {
      return {
        success: false,
        message: 'ไม่พบบัญชี UserARU ที่ลงทะเบียนด้วยอีเมลนี้ (หากยังไม่เคยลงทะเบียน กรุณาไปที่แท็บลงทะเบียนครั้งแรก)'
      };
    }
    if (!account.is_active) {
      return { success: false, message: 'บัญชีนี้ถูกปิดใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ' };
    }

    return sendOtpEmailAndCache_(
      email,
      account.display_name,
      account.role,
      'รีเซ็ตรหัสผ่านบัญชีอาจารย์นิเทศก์ (UserARU)',
      'ARU_RST'
    );
  } catch (err) {
    return { success: false, message: 'ไม่สามารถส่งรหัส OTP รีเซ็ตรหัสผ่านได้: ' + err.message };
  }
}

/**
 * ยืนยัน Email OTP และตั้งรหัสผ่านใหม่สำหรับบัญชี UserARU
 */
function resetAruPasswordWithOtp(emailInput, otpInput, newPassword) {
  var lock = LockService.getScriptLock();
  try {
    var email = normalizeEmail(emailInput);
    var pw = String(newPassword || '');
    if (!isValidEmailFormat(email)) {
      return { success: false, message: 'รูปแบบอีเมลไม่ถูกต้อง' };
    }
    if (pw.length < 6) {
      return { success: false, message: 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร' };
    }

    var check = verifyAndConsumeOtp_(email, otpInput, 'ARU_RST');
    if (!check.ok) {
      return { success: false, expired: Boolean(check.expired), message: check.message };
    }

    lock.waitLock(15000);
    var ss = getDatabaseSpreadsheet_();
    var sheet = ss.getSheetByName(SHEET_NAMES.USER_ARU);
    if (!sheet) {
      ss = ensureSheetsExist();
      sheet = ss.getSheetByName(SHEET_NAMES.USER_ARU);
    }
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { success: false, message: 'ไม่พบบัญชีในระบบ' };

    var rows = sheet.getRange(2, 1, lastRow - 1, 4).getDisplayValues();
    for (var i = 0; i < rows.length; i++) {
      if (normalizeEmail(rows[i][3]) === email) {
        var newHash = hashUserAruPassword(pw);
        sheet.getRange(i + 2, 3).setNumberFormat('@').setValue(newHash);
        sheet.getRange(i + 2, 9).setNumberFormat('@').setValue(formatDateTimeThai_(new Date()));
        bumpDataVersion_('USER_ARU');

        // ล้างสถานะล็อกอินผิดหากมี
        var nid = decryptNationalId(rows[i][0]);
        if (nid) {
          var idHash = sha256Hex_(nid);
          CacheService.getScriptCache().remove('ARU_LOGIN_LOCK_' + idHash);
          CacheService.getScriptCache().remove('ARU_LOGIN_FAIL_' + idHash);
        }

        return {
          success: true,
          message: 'ตั้งรหัสผ่านใหม่เรียบร้อยแล้ว สามารถเข้าสู่ระบบด้วยเลขบัตรประจำตัวประชาชนและรหัสผ่านใหม่ได้ทันที'
        };
      }
    }
    return { success: false, message: 'ไม่พบบัญชีที่ต้องการรีเซ็ตรหัสผ่าน' };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาดในการรีเซ็ตรหัสผ่าน: ' + err.message };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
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
    return {
      success: true,
      expiresAt: check.session.expiresAt,
      user: check.user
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
    hashUserAruPassword: hashUserAruPassword,
    verifyUserAruPassword: verifyUserAruPassword,
    maskEmail: maskEmail,
    isValidEmailFormat: isValidEmailFormat
  };
}
