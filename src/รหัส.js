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
  Logger.log('ติดตั้งฐานข้อมูลเรียบร้อยแล้ว: ' + ss.getName() + ' | URL: ' + ss.getUrl());
  return {
    name: ss.getName(),
    id: ss.getId(),
    url: ss.getUrl()
  };
}

/**
 * เพิ่มเมนูใน Google Sheet อัตโนมัติ (กรณีผูกสคริปต์กับ Google Sheet)
 */
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('ระบบประเมิน ARU-SPC')
      .addItem('สร้าง/ตรวจสอบโครงสร้างชีตฐานข้อมูล', 'setupDatabase')
      .addToUi();
  } catch (e) {
    // ข้ามหากเป็น Standalone Script
  }
}
