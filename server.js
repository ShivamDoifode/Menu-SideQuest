require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');

const { parseMenuWorkbook } = require('./lib/menuParser');
const { buildSampleWorkbookBuffer } = require('./lib/sampleWorkbook');

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, 'data');
const MENU_FILE = process.env.MENU_FILE
  ? path.resolve(process.env.MENU_FILE)
  : path.join(DATA_DIR, 'menu.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

function verifyUploadCode(providedCode, expectedCode) {
  if (typeof providedCode !== 'string' || typeof expectedCode !== 'string') {
    return false;
  }
  const trimmedExpected = expectedCode.trim();
  const trimmedProvided = providedCode.trim();
  if (!trimmedExpected || !trimmedProvided) return false;

  const a = crypto.createHash('sha256').update(trimmedProvided).digest();
  const b = crypto.createHash('sha256').update(trimmedExpected).digest();
  return crypto.timingSafeEqual(a, b);
}

function readStoredMenu(menuFile = MENU_FILE) {
  try {
    if (!fs.existsSync(menuFile)) return null;
    const raw = fs.readFileSync(menuFile, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeStoredMenu(payload, menuFile = MENU_FILE) {
  const dir = path.dirname(menuFile);
  fs.mkdirSync(dir, { recursive: true });
  const tempFile = `${menuFile}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tempFile, menuFile);
}

function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const menuFile = options.menuFile || MENU_FILE;
  const getExpectedCode = options.getExpectedCode || (() => process.env.UPLOAD_CODE || '');

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (['.xlsx', '.xls', '.csv'].includes(ext)) {
        cb(null, true);
      } else {
        cb(new Error('Please upload an Excel (.xlsx, .xls) or CSV (.csv) file.'));
      }
    },
  });

  app.use(express.json());
  app.use(express.static(PUBLIC_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasMenu: Boolean(readStoredMenu(menuFile)) });
  });

  app.get('/api/menu', (_req, res) => {
    const stored = readStoredMenu(menuFile);
    if (!stored) {
      return res.json({ empty: true, menu: null });
    }
    return res.json({ empty: false, menu: stored });
  });

  app.get('/api/template', (_req, res) => {
    const buffer = buildSampleWorkbookBuffer(new Date());
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="mess-menu-template.xlsx"'
    );
    res.send(buffer);
  });

  app.post('/api/upload', (req, res) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        const message =
          err.code === 'LIMIT_FILE_SIZE'
            ? 'File is too large. Maximum size is 10 MB.'
            : err.message || 'File upload failed.';
        return res.status(400).json({ error: message });
      }

      const expectedCode = getExpectedCode();
      if (!expectedCode || !expectedCode.trim()) {
        return res.status(503).json({
          error: 'Upload access code is not configured on the server (.env UPLOAD_CODE).',
        });
      }

      const providedCode =
        (req.body && req.body.code) || req.get('x-upload-code') || '';

      if (!verifyUploadCode(String(providedCode), expectedCode)) {
        return res.status(401).json({
          error: 'Invalid access code. Please check your code and try again.',
        });
      }

      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: 'Please select an Excel or CSV file to upload.' });
      }

      try {
        const parsed = parseMenuWorkbook(req.file.buffer);
        const menuPayload = {
          updatedAt: new Date().toISOString(),
          sourceFilename: req.file.originalname || 'menu.xlsx',
          mealWindows: parsed.mealWindows,
          sections: parsed.sections,
          entries: parsed.entries,
          instructions: parsed.instructions || [],
        };

        writeStoredMenu(menuPayload, menuFile);

        return res.json({
          ok: true,
          message: `Menu updated with ${parsed.entries.length} day(s)${
            parsed.sections.length > 1 ? ` across ${parsed.sections.length} menus` : ''
          } from "${menuPayload.sourceFilename}".`,
          menu: menuPayload,
        });
      } catch (parseErr) {
        return res.status(400).json({
          error: parseErr.message || 'Could not parse the uploaded spreadsheet.',
        });
      }
    });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  const app = createApp();
  const server = app.listen(port, host, () => {
    console.log(`Sidequest server running at http://${host}:${port}`);
  });

  const shutdown = (signal) => {
    console.log(`Received ${signal}, shutting down...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

module.exports = { createApp, verifyUploadCode };
