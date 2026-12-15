require('dotenv').config();

const express = require('express');
const multer = require('multer');
const path = require('path');
const { MAX_FILE_SIZE_BYTES, processDriverSubmission } = require('./lib/submitHandler');

const app = express();
const PORT = process.env.PORT || 3000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 3, // Up to 2 CDL files + 1 Medical Card file
    fields: 10,
  },
});

// Prevent browser/in-app WebView caching so every link open starts completely fresh
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(
  express.static(path.join(__dirname, 'public'), {
    etag: false,
    lastModified: false,
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    },
  })
);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'hopeway-driver-hub' });
});

const uploadFields = upload.fields([
  { name: 'cdlFiles', maxCount: 2 },
  { name: 'medicalCardFile', maxCount: 1 },
]);

app.post('/api/submit', (req, res) => {
  uploadFields(req, res, async (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            ok: false,
            error: 'Each uploaded file must be 10 MB or smaller.',
          });
        }
        return res.status(400).json({
          ok: false,
          error: `Upload error: ${err.message}`,
        });
      }
      return res.status(400).json({
        ok: false,
        error: 'Invalid file upload request.',
      });
    }

    const result = await processDriverSubmission({
      fields: req.body || {},
      cdlFiles: req.files?.cdlFiles || [],
      medicalCardFiles: req.files?.medicalCardFile || [],
    });

    return res.status(result.status).json(result.body);
  });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Hopeway Driver Hub listening on http://localhost:${PORT}`);
});
