/**
 * Hopeway Driver Hub — Google Apps Script Webhook (Code.gs)
 *
 * Receives driver onboarding submissions from your backend (/api/submit),
 * saves CDL & Medical Card files into Google Drive with shareable link access,
 * and logs each driver row into Google Sheets.
 *
 * SETUP:
 * Option 1 (Recommended): Add Script Properties in Apps Script -> Project Settings:
 *   - DRIVE_FOLDER_ID : ID of your target Google Drive folder
 *   - SPREADSHEET_ID  : ID of your target Google Sheet
 *   - WEBHOOK_SECRET  : Long random string matching APPS_SCRIPT_SECRET in your backend .env
 *   - SHEET_NAME      : (Optional) Tab name in your Google Sheet (defaults to "Drivers")
 *
 * Option 2: Paste values directly into FALLBACK_CONFIG below if you prefer.
 */

const FALLBACK_CONFIG = {
  DRIVE_FOLDER_ID: 'PASTE_YOUR_GOOGLE_DRIVE_FOLDER_ID_HERE',
  SPREADSHEET_ID: 'PASTE_YOUR_GOOGLE_SHEET_ID_HERE',
  SHEET_NAME: 'Drivers',
  WEBHOOK_SECRET: 'PASTE_YOUR_SHARED_SECRET_HERE',
};

const REQUIRED_HEADERS = [
  'Timestamp',
  'Driver Full Name',
  'Phone Number',
  'CDL File Link',
  'Medical Card Link',
  'Notes',
  'Status',
];

function extractGoogleId_(rawValue) {
  const val = String(rawValue || '').trim();
  const folderMatch = val.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  const sheetMatch = val.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (sheetMatch) return sheetMatch[1];
  return val.split(/[?#/&]/)[0].trim();
}

function getConfig_() {
  const props = PropertiesService.getScriptProperties();
  return {
    driveFolderId: extractGoogleId_(
      props.getProperty('DRIVE_FOLDER_ID') || FALLBACK_CONFIG.DRIVE_FOLDER_ID
    ),
    spreadsheetId: extractGoogleId_(
      props.getProperty('SPREADSHEET_ID') || FALLBACK_CONFIG.SPREADSHEET_ID
    ),
    sheetName: props.getProperty('SHEET_NAME') || FALLBACK_CONFIG.SHEET_NAME || 'Drivers',
    webhookSecret: props.getProperty('WEBHOOK_SECRET') || FALLBACK_CONFIG.WEBHOOK_SECRET,
  };
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function saveBase64FileToDrive_(folder, fileObj) {
  const bytes = Utilities.base64Decode(fileObj.base64Data);
  const blob = Utilities.newBlob(bytes, fileObj.mimeType, fileObj.fileName);
  const driveFile = folder.createFile(blob);
  driveFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return driveFile.getUrl();
}

function getOrCreateSheet_(spreadsheet, sheetName) {
  let sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(sheetName);
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(REQUIRED_HEADERS);
    const headerRange = sheet.getRange(1, 1, 1, REQUIRED_HEADERS.length);
    headerRange.setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function doGet() {
  return jsonResponse_({
    ok: true,
    service: 'Hopeway Driver Hub Apps Script Webhook',
  });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);

    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, error: 'Empty request body.' });
    }

    const config = getConfig_();
    const payload = JSON.parse(e.postData.contents);

    if (!config.webhookSecret || payload.secret !== config.webhookSecret) {
      return jsonResponse_({ ok: false, error: 'Unauthorized webhook request.' });
    }

    const folder = DriveApp.getFolderById(config.driveFolderId);
    const spreadsheet = SpreadsheetApp.openById(config.spreadsheetId);
    const sheet = getOrCreateSheet_(spreadsheet, config.sheetName);

    // 1. Save CDL file(s) to Google Drive
    const cdlFiles = Array.isArray(payload.cdlFiles) ? payload.cdlFiles : [];
    if (cdlFiles.length === 0) {
      return jsonResponse_({ ok: false, error: 'No CDL files provided.' });
    }

    const cdlUrls = cdlFiles.map(function (fileObj) {
      return saveBase64FileToDrive_(folder, fileObj);
    });
    const cdlCellText = cdlUrls.join('\n');

    // 2. Save Medical Card file to Google Drive
    if (!payload.medicalCardFile || !payload.medicalCardFile.base64Data) {
      return jsonResponse_({ ok: false, error: 'No Medical Card file provided.' });
    }
    const medicalCardCellText = saveBase64FileToDrive_(folder, payload.medicalCardFile);

    // 3. Append row to Google Sheet
    const tz = spreadsheet.getSpreadsheetTimeZone() || Session.getScriptTimeZone();
    const formattedTimestamp = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm:ss');
    const submissionId = 'HW-' + Utilities.getUuid().slice(0, 8).toUpperCase();

    sheet.appendRow([
      formattedTimestamp,
      payload.fullName || '',
      payload.phone || '',
      cdlCellText,
      medicalCardCellText,
      payload.notes || '',
      'New Lead',
    ]);

    return jsonResponse_({
      ok: true,
      submissionId: submissionId,
      timestamp: formattedTimestamp,
      cdlLinks: cdlUrls,
      medicalCardLink: medicalCardCellText,
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: 'Apps Script error: ' + (err && err.message ? err.message : String(err)),
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (_ignore) {
      // Lock was not acquired
    }
  }
}
