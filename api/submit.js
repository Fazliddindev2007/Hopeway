const Busboy = require('busboy');
const { MAX_FILE_SIZE_BYTES, processDriverSubmission } = require('../lib/submitHandler');

function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    const busboy = Busboy({
      headers: req.headers,
      limits: {
        fileSize: MAX_FILE_SIZE_BYTES,
        files: 3,
        fields: 10,
      },
    });

    const fields = {};
    const cdlFiles = [];
    const medicalCardFiles = [];
    let fileLimitExceeded = false;

    busboy.on('field', (name, value) => {
      fields[name] = value;
    });

    busboy.on('file', (fieldname, fileStream, info) => {
      const { filename, mimeType } = info;
      const chunks = [];

      fileStream.on('data', (chunk) => {
        chunks.push(chunk);
      });

      fileStream.on('limit', () => {
        fileLimitExceeded = true;
        fileStream.resume();
      });

      fileStream.on('end', () => {
        if (!filename) return;
        const fileObj = {
          fieldname,
          originalname: filename,
          mimetype: mimeType,
          buffer: Buffer.concat(chunks),
        };
        if (fieldname === 'cdlFiles') {
          cdlFiles.push(fileObj);
        } else if (fieldname === 'medicalCardFile') {
          medicalCardFiles.push(fileObj);
        }
      });
    });

    busboy.on('error', (err) => reject(err));
    busboy.on('finish', () => {
      if (fileLimitExceeded) {
        reject(new Error('LIMIT_FILE_SIZE'));
        return;
      }
      resolve({ fields, cdlFiles, medicalCardFiles });
    });

    req.pipe(busboy);
  });
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  }

  let parsed;
  try {
    parsed = await parseMultipart(req);
  } catch (err) {
    if (err.message === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        ok: false,
        error: 'Each uploaded file must be 10 MB or smaller.',
      });
    }
    return res.status(400).json({
      ok: false,
      error: 'Could not parse uploaded form data.',
    });
  }

  const result = await processDriverSubmission(parsed);
  return res.status(result.status).json(result.body);
};

module.exports.config = {
  api: {
    bodyParser: false,
  },
};
