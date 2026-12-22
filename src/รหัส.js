/**
 * รหัส.js
 * Entry Point หลักของ Web App ระบบการประเมินสมรรถนะทางวิชาชีพครู
 * มหาวิทยาลัยราชภัฏพระนครศรีอยุธยา (ARU-SPC)
 */

/**
 * แสดงหน้าเว็บแอปเมื่อมีการเปิด URL
 * รองรับพารามิเตอร์ ?page=admin เพื่อเปิดหน้าผู้ดูแลระบบโดยตรง
 */
function doGet(e) {
  try {
    var cache = CacheService.getScriptCache();
    if (cache.get('SHEETS_READY_USERS_V1') !== '1') {
      ensureSheetsExist();
      cache.put('SHEETS_READY_USERS_V1', '1', 21600);
    }
  } catch (initErr) {
    Logger.log('ตรวจสอบชีตเบื้องต้นไม่สำเร็จ: ' + initErr.message);
  }

  var page = (e && e.parameter && e.parameter.page) ? String(e.parameter.page).toLowerCase() : 'eval';
  var template = HtmlService.createTemplateFromFile('Index');
  template.initialPage = (page === 'admin') ? 'admin' : 'eval';

  return template
    .evaluate()
    .setTitle('ระบบการประเมินสมรรถนะทางวิชาชีพครู | มหาวิทยาลัยราชภัฏพระนครศรีอยุธยา')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * โหลดไฟล์ HTML ย่อยเข้ามาแทรกในเทมเพลตหลัก
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * ฟังก์ชันช่วยติดตั้งชีตฐานข้อมูลเริ่มต้น (สามารถกดรันได้จาก Apps Script Editor)
 */
function setupDatabase() {
  var ss = ensureSheetsExist();
  var encResult = encryptAllExistingNationalIds_();
  Logger.log(
    'ติดตั้งฐานข้อมูลเรียบร้อยแล้ว: ' + ss.getName() +
    ' | URL: ' + ss.getUrl() +
    ' | เข้ารหัสเลขบัตรฯ เพิ่มเติม: ' + encResult.newlyEncrypted + ' รายการ'
  );
  return {
    name: ss.getName(),
    id: ss.getId(),
    url: ss.getUrl(),
    encryption: encResult
  };
}

/**
 * สั่งเข้ารหัสเลขบัตรประจำตัวประชาชนเดิมทั้งหมดในฐานข้อมูล (เรียกได้จากเมนูหรือ Apps Script Editor)
 */
function runEncryptAllExistingNationalIds() {
  var res = encryptAllExistingNationalIds_();
  try {
    SpreadsheetApp.getUi().alert(
      'เข้ารหัสข้อมูลเสร็จสิ้น\n' +
      'เข้ารหัสใหม่เพิ่มเติม: ' + res.newlyEncrypted + ' รายการ\n' +
      'เข้ารหัสไว้แล้วก่อนหน้า: ' + res.alreadyEncrypted + ' รายการ'
    );
  } catch (e) {
    Logger.log('เข้ารหัสข้อมูลเสร็จสิ้น: ' + JSON.stringify(res));
  }
  return res;
}

/**
 * เพิ่มเมนูใน Google Sheet อัตโนมัติ (กรณีผูกสคริปต์กับ Google Sheet)
 */
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('ระบบประเมิน ARU-SPC')
      .addItem('สร้าง/ตรวจสอบโครงสร้างฐานข้อมูล', 'setupDatabase')
      .addItem('เข้ารหัสเลขบัตรประชาชนเดิมทั้งหมด', 'runEncryptAllExistingNationalIds')
      .addToUi();
  } catch (e) {
    // ข้ามหากเป็น Standalone Script
  }
}
