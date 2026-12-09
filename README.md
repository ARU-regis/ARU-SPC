# ระบบการประเมินสมรรถนะทางวิชาชีพครู (ARU-SPC)

ระบบการประเมินสมรรถนะทางวิชาชีพครู ด้านการปฏิบัติงานและการปฏิบัติตน ตามมาตรฐานวิชาชีพครู มหาวิทยาลัยราชภัฏพระนครศรีอยุธยา (พัฒนาบน Google Apps Script + Google Sheets)

## ลิงก์เข้าใช้งาน
- **หน้าเว็บหลัก (GitHub Pages):** https://watercomsci-source.github.io/ARU-SPC/
- **หน้า Admin (GitHub Pages):** https://watercomsci-source.github.io/ARU-SPC/?page=admin
- **หน้าสำหรับผู้ประเมิน (Apps Script Direct):** https://script.google.com/macros/s/AKfycbyYE-c5J4O_5pinqjmAgRVe19AfXWdPSx8cWyYO5L8bs94X8mmrw2-uxcFZFLXHmb1v/exec
- **หน้าสำหรับผู้ดูแลระบบ (Apps Script Direct):** https://script.google.com/macros/s/AKfycbyYE-c5J4O_5pinqjmAgRVe19AfXWdPSx8cWyYO5L8bs94X8mmrw2-uxcFZFLXHmb1v/exec?page=admin

## โครงสร้างโปรเจกต์
- `src/` — โค้ด Google Apps Script ทั้งหมด (`rootDir: "src"` ใน `.clasp.json`)
- `index.html` / `docs/index.html` — หน้าเว็บครอบ iframe สำหรับ GitHub Pages
- `deploy.bat` / `deploy.ps1` — สคริปต์อัปเดตพร้อมกันทั้ง GitHub และ Google Apps Script
- `.github/workflows/deploy-gas.yml` — GitHub Actions Auto-Deploy ขึ้น Apps Script

## วิธีอัปเดตโค้ดขึ้นทั้ง GitHub และ Google Apps Script พร้อมกัน

รันคำสั่งเดียวจากโฟลเดอร์โปรเจกต์:

```cmd
deploy.bat "คำอธิบายการอัปเดต"
```

สคริปต์จะทำงานให้อัตโนมัติครบ 3 ขั้นตอน:
1. `git add` + `git commit` + `git push` ขึ้น **GitHub**
2. `clasp push --force` อัปโหลดเฉพาะ 9 ไฟล์ของระบบขึ้น **Google Apps Script** (ควบคุมด้วย `.claspignore`)
3. `clasp deploy` อัปเดต **Web App URL เดิม** ขึ้นเป็นเวอร์ชันใหม่ทันที

## การตั้งค่า Auto-Deploy จาก GitHub Actions (ทางเลือกเพิ่มเติม)
หากต้องการให้เวลาแก้ไขหรือ Push โค้ดบน GitHub แล้วอัปเดตขึ้น Google Apps Script อัตโนมัติ:
1. เปิดไฟล์ `C:\Users\<ชื่อผู้ใช้>\.clasprc.json` แล้วคัดลอกเนื้อหาทั้งหมด
2. เข้าหน้า GitHub Repository > **Settings** > **Secrets and variables** > **Actions** > **New repository secret**
3. ตั้งชื่อว่า `CLASPRC_JSON` แล้ววางเนื้อหาที่คัดลอกไว้
