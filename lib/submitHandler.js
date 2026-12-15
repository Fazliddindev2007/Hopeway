const path = require('path');

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB per file

const ALLOWED_MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
};

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.pdf']);

/**
 * Sanitize a driver name into a Drive-safe filename prefix (e.g. "John_Doe").
 */
function sanitizeNameForFile(name) {
  const cleaned = String(name || '')
    .trim()
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return cleaned || 'Driver';
}

/**
 * Format local/UTC date as YYYY-MM-DD for standardized document naming.
 */
function getDateStamp(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Validate and normalize a US 10-digit phone number to (XXX) XXX-XXXX.
 */
function normalizeUsPhone(rawPhone) {
  let digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) {
    digits = digits.slice(1);
  }
  if (digits.length !== 10) {
    return null;
  }
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6, 10)}`;
}

/**
 * Validate a single uploaded file buffer + metadata and resolve its safe extension.
 */
function validateUploadedFile(file, label) {
  if (!file || !file.buffer || !Buffer.isBuffer(file.buffer)) {
    return { error: `${label} file data is missing.` };
  }
  if (file.buffer.length === 0) {
    return { error: `${label} file is empty.` };
  }
  if (file.buffer.length > MAX_FILE_SIZE_BYTES) {
    return { error: `${label} exceeds the 10 MB maximum file size.` };
  }

  const originalExt = path.extname(file.originalname || '').toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();
  const extFromMime = ALLOWED_MIME_TO_EXT[mime];

  if (!extFromMime && !ALLOWED_EXTENSIONS.has(originalExt)) {
    return {
      error: `${label} must be a .jpg, .png, or .pdf file.`,
    };
  }

  const resolvedExt =
    originalExt && ALLOWED_EXTENSIONS.has(originalExt)
      ? originalExt === '.jpeg'
        ? '.jpg'
        : originalExt
      : extFromMime;

  const resolvedMime =
    mime && ALLOWED_MIME_TO_EXT[mime]
      ? mime === 'image/jpg'
        ? 'image/jpeg'
        : mime
      : resolvedExt === '.pdf'
        ? 'application/pdf'
        : resolvedExt === '.png'
          ? 'image/png'
          : 'image/jpeg';

  return {
    ext: resolvedExt,
    mimeType: resolvedMime,
  };
}

/**
 * Validate application payload and forward securely to Google Apps Script.
 */
async function processDriverSubmission({ fields, cdlFiles, mvrFiles }) {
  const fullName = String(fields.fullName || '').trim();
  if (fullName.length < 2 || fullName.length > 120) {
    return {
      status: 400,
      body: { ok: false, error: 'Please enter the driver’s full name (2–120 characters).' },
    };
  }

  const formattedPhone = normalizeUsPhone(fields.phone);
  if (!formattedPhone) {
    return {
      status: 400,
      body: { ok: false, error: 'Please enter a valid 10-digit US phone number.' },
    };
  }

  if (!Array.isArray(cdlFiles) || cdlFiles.length === 0) {
    return {
      status: 400,
      body: { ok: false, error: 'Please upload your CDL (front/back image or PDF).' },
    };
  }
  if (cdlFiles.length > 2) {
    return {
      status: 400,
      body: { ok: false, error: 'You can upload up to 2 CDL files (Front and Back).' },
    };
  }

  const mvrMode = fields.mvrMode === 'pull' ? 'pull' : 'upload';
  if (mvrMode === 'upload' && (!Array.isArray(mvrFiles) || mvrFiles.length === 0)) {
    return {
      status: 400,
      body: {
        ok: false,
        error: 'Please upload your MVR file or select "Please pull my MVR for me".',
      },
    };
  }

  const notes = String(fields.notes || '').trim().slice(0, 1000);
  const safeName = sanitizeNameForFile(fullName);
  const dateStamp = getDateStamp();

  const encodedCdlFiles = [];
  for (let i = 0; i < cdlFiles.length; i += 1) {
    const file = cdlFiles[i];
    const sideLabel = cdlFiles.length === 2 ? (i === 0 ? 'CDL_Front' : 'CDL_Back') : 'CDL';
    const check = validateUploadedFile(file, sideLabel.replace('_', ' '));
    if (check.error) {
      return { status: 400, body: { ok: false, error: check.error } };
    }
    encodedCdlFiles.push({
      fileName: `${safeName}_${sideLabel}_${dateStamp}${check.ext}`,
      originalName: file.originalname || `${sideLabel}${check.ext}`,
      mimeType: check.mimeType,
      base64Data: file.buffer.toString('base64'),
    });
  }

  let encodedMvrFile = null;
  if (mvrMode === 'upload') {
    const mvrFile = mvrFiles[0];
    const check = validateUploadedFile(mvrFile, 'MVR');
    if (check.error) {
      return { status: 400, body: { ok: false, error: check.error } };
    }
    encodedMvrFile = {
      fileName: `${safeName}_MVR_${dateStamp}${check.ext}`,
      originalName: mvrFile.originalname || `MVR${check.ext}`,
      mimeType: check.mimeType,
      base64Data: mvrFile.buffer.toString('base64'),
    };
  }

  const webhookUrl = process.env.APPS_SCRIPT_WEBHOOK_URL;
  const webhookSecret = process.env.APPS_SCRIPT_SECRET || '';

  if (!webhookUrl || webhookUrl.includes('YOUR_DEPLOYMENT_ID')) {
    return {
      status: 503,
      body: {
        ok: false,
        error:
          'Portal backend is not yet connected to Google Drive/Sheets. Please configure APPS_SCRIPT_WEBHOOK_URL on the server.',
      },
    };
  }

  const payload = {
    secret: webhookSecret,
    submittedAt: new Date().toISOString(),
    fullName,
    phone: formattedPhone,
    notes,
    mvrMode,
    cdlFiles: encodedCdlFiles,
    mvrFile: encodedMvrFile,
  };

  let gasResponse;
  let gasText = '';
  try {
    gasResponse = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });
    gasText = await gasResponse.text();
  } catch (networkErr) {
    console.error('Failed to reach Apps Script webhook:', networkErr);
    return {
      status: 502,
      body: {
        ok: false,
        error: 'Unable to reach document storage service. Please try again in a moment.',
      },
    };
  }

  let gasData;
  try {
    gasData = JSON.parse(gasText);
  } catch {
    console.error('Unexpected non-JSON response from Apps Script:', gasText.slice(0, 300));
    return {
      status: 502,
      body: {
        ok: false,
        error: 'Document storage service returned an unexpected response.',
      },
    };
  }

  if (!gasResponse.ok || !gasData.ok) {
    console.error('Apps Script rejected submission:', gasData.error || gasResponse.status);
    return {
      status: 502,
      body: {
        ok: false,
        error: gasData.error || 'Could not save documents. Please try again.',
      },
    };
  }

  return {
    status: 200,
    body: {
      ok: true,
      submissionId: gasData.submissionId || null,
      timestamp: gasData.timestamp || payload.submittedAt,
      fullName,
      phone: formattedPhone,
      notes,
      mvrMode,
      cdlUploaded: encodedCdlFiles.map((f) => ({
        fileName: f.fileName,
        originalName: f.originalName,
      })),
      mvrUploaded: encodedMvrFile
        ? {
            fileName: encodedMvrFile.fileName,
            originalName: encodedMvrFile.originalName,
          }
        : null,
    },
  };
}

module.exports = {
  MAX_FILE_SIZE_BYTES,
  processDriverSubmission,
};
