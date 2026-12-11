import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import {checkpointDb, closeDb, getDb, getUploadsDir, runDataRetentionCleanup} from './src/server/db.ts';
import {createAuthRouter} from './src/server/routes/authRoutes.ts';
import {createPublicRouter} from './src/server/routes/publicRoutes.ts';
import {createAdminRouter} from './src/server/routes/adminRoutes.ts';
import {createCounsellorRouter} from './src/server/routes/counsellorRoutes.ts';
import {
  createAuthMiddleware,
  createCsrfOriginMiddleware,
  getAllowedOrigins,
  getBootstrapAdminToken,
  getEnvironmentDiagnostics,
  getFrameAncestors,
  isAdminRole,
  isBlockedWorkspacePath,
  isValidPaymentSecret,
  logActivity,
  migratePlaintextMfaSecrets,
  normalizeOrigin,
  safeCompareStrings,
} from './src/server/security.ts';
import {seedIfEmpty} from './src/server/seed.ts';
import {syncExpandedDirectory} from './src/server/directoryExpansion.ts';
import {seedExpandedGuidance} from './src/server/guidanceSeed.ts';

async function startServer() {
  const db = getDb();
  seedIfEmpty(db);
  syncExpandedDirectory(db);
  seedExpandedGuidance(db);
  const migratedMfa = migratePlaintextMfaSecrets(db);
  if (migratedMfa > 0) {
    console.log(`[EduTrust Ghana Security] Encrypted ${migratedMfa} legacy MFA secret(s) at rest.`);
  }
  const startupRetention = runDataRetentionCleanup(db, {startupOnly: true});
  if (
    startupRetention.counts.expiredSessions > 0 ||
    startupRetention.counts.expiredResetTokens > 0
  ) {
    console.log(
      `[EduTrust Ghana Privacy] Purged ${startupRetention.counts.expiredSessions} expired session(s) and ${startupRetention.counts.expiredResetTokens} expired reset token(s).`
    );
  }
  checkpointDb(db);

  const envDiag = getEnvironmentDiagnostics();
  const adminRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin')")
    .get() as {cnt: number};
  if (adminRow.cnt === 0 && !getBootstrapAdminToken()) {
    console.warn(
      '[EduTrust Ghana Config] No administrator account exists yet and BOOTSTRAP_ADMIN_TOKEN is not configured. HTTP admin bootstrap is disabled; run "npm run create-admin" on the server or configure BOOTSTRAP_ADMIN_TOKEN.'
    );
  }
  for (const warning of envDiag.warnings) {
    console.warn(`[EduTrust Ghana Config] ${warning}`);
  }

  const app = express();
  const port = envDiag.appPort;
  const isProd = envDiag.isProd;

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const check = isBlockedWorkspacePath(req.originalUrl || req.url);
    if (check.malformed) {
      return res.status(400).json({error: 'Malformed request path.'});
    }
    if (check.blocked) {
      return res.status(403).json({error: 'Access denied.'});
    }
    return next();
  });
  app.use(
    helmet({
      contentSecurityPolicy: isProd
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
              imgSrc: ["'self'", 'data:', 'blob:'],
              connectSrc: ["'self'", 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'],
              frameSrc: ["'self'"],
              objectSrc: ["'self'"],
              baseUri: ["'self'"],
              formAction: ["'self'"],
              frameAncestors: getFrameAncestors(),
            },
          }
        : false,
      xFrameOptions: false,
      crossOriginEmbedderPolicy: false,
      referrerPolicy: {policy: 'strict-origin-when-cross-origin'},
    })
  );

  // Explicit CORS allowlist for API routes (supports configured web & Capacitor native origins)
  app.use('/api', (req, res, next) => {
    const allowedOrigins = getAllowedOrigins();
    const origin = req.get('origin');
    const host = (req.get('x-forwarded-host') || req.get('host') || '').toLowerCase();
    if (origin) {
      let allowed = false;
      const normalized = normalizeOrigin(origin);
      if (normalized) {
        try {
          const parsed = new URL(origin);
          const protocol = parsed.protocol.toLowerCase();
          if ((protocol === 'http:' || protocol === 'https:') && host && parsed.host.toLowerCase() === host) {
            allowed = true;
          } else if (allowedOrigins.has(normalized)) {
            allowed = true;
          } else if (!isProd && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
            allowed = true;
          }
        } catch {
          allowed = false;
        }
      }
      if (allowed && normalized) {
        res.setHeader('Access-Control-Allow-Origin', normalized);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
        res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
      } else {
        return res.status(403).json({error: 'Origin not allowed by CORS policy.'});
      }
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  });

  // Payment Webhook endpoint (Paystack / Flutterwave / Hubtel) - verified raw signature, amount, currency & replay check
  app.post(
    '/api/webhooks/payments/:provider',
    express.raw({type: 'application/json', limit: '256kb'}),
    (req, res) => {
      const provider = String(req.params.provider || '').toLowerCase();
      if (!['paystack', 'flutterwave', 'hubtel'].includes(provider)) {
        return res.status(400).json({error: 'Unsupported payment provider.'});
      }

      const rawSecret =
        provider === 'paystack'
          ? process.env.PAYSTACK_SECRET_KEY
          : provider === 'flutterwave'
            ? process.env.FLUTTERWAVE_SECRET_KEY
            : process.env.PAYMENT_WEBHOOK_SECRET;

      if (!isValidPaymentSecret(rawSecret)) {
        return res.status(503).json({
          error: 'Payment provider webhook secret is not configured on the server.',
        });
      }
      const secret = rawSecret!.trim();

      const signature =
        provider === 'paystack'
          ? req.get('x-paystack-signature') || ''
          : provider === 'flutterwave'
            ? req.get('verif-hash') || ''
            : req.get('x-hubtel-signature') || '';

      const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body || {});
      if (provider === 'paystack') {
        const expected = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
        if (!signature || !safeCompareStrings(signature.toLowerCase(), expected.toLowerCase())) {
          return res.status(401).json({error: 'Invalid Paystack signature.'});
        }
      } else if (!signature || !safeCompareStrings(signature, secret)) {
        return res.status(401).json({error: 'Invalid webhook verification signature.'});
      }

      let payload: {
        event?: string;
        data?: {reference?: string; amount?: number; currency?: string; status?: string; domain?: string};
        Data?: {ClientReference?: string; Amount?: number; Status?: string};
      };
      try {
        payload = JSON.parse(rawBody);
      } catch {
        return res.status(400).json({error: 'Malformed webhook JSON payload.'});
      }

      const reference =
        payload?.data?.reference ||
        payload?.Data?.ClientReference ||
        '';
      if (!reference) {
        return res.status(400).json({error: 'Missing payment reference in webhook payload.'});
      }

      const eventName = String(payload?.event || '').toLowerCase();
      const txStatus = String(payload?.data?.status || payload?.Data?.Status || '').toLowerCase();
      const isTestTransaction =
        String(payload?.data?.domain || '').toLowerCase() === 'test' ||
        (provider === 'paystack' && secret.startsWith('sk_test_')) ||
        (provider === 'flutterwave' && secret.startsWith('FLWSECK_TEST'));

      const isSuccessEvent =
        (provider === 'paystack' && (eventName === 'charge.success' || (!eventName.includes('refund') && txStatus === 'success'))) ||
        (provider === 'flutterwave' && !eventName.includes('refund') && txStatus === 'successful') ||
        (provider === 'hubtel' && !eventName.includes('refund') && (txStatus === 'success' || txStatus === 'paid'));

      const isRefundEvent =
        eventName.includes('refund') ||
        txStatus === 'refunded' ||
        txStatus === 'refund';

      const isCancelledEvent =
        eventName.includes('cancel') ||
        txStatus === 'cancelled' ||
        txStatus === 'canceled' ||
        txStatus === 'abandoned';

      const isFailedEvent =
        eventName.includes('failed') ||
        txStatus === 'failed' ||
        txStatus === 'declined';

      if (!isSuccessEvent && !isRefundEvent && !isCancelledEvent && !isFailedEvent) {
        return res.status(200).json({received: true, ignored: true});
      }

      const payment = db
        .prepare('SELECT id, amount_ghs, currency, status, is_test_data FROM ad_payments WHERE reference = ?')
        .get(reference) as
        | {id: number; amount_ghs: number; currency: string; status: string; is_test_data: number}
        | undefined;

      if (!payment) {
        return res.status(404).json({error: 'Unknown payment reference.'});
      }

      const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');

      if (isRefundEvent) {
        if (payment.status === 'Refunded') {
          return res.json({received: true, alreadyProcessed: true, status: 'Refunded'});
        }
        if (payment.status === 'Failed' || payment.status === 'Cancelled') {
          return res.json({received: true, ignored: true, reason: `cannot_refund_${payment.status.toLowerCase()}`});
        }
        const nextTestFlag = payment.is_test_data === 1 || isTestTransaction ? 1 : 0;
        const tx = db.transaction(() => {
          db.prepare(
            "UPDATE ad_payments SET status = 'Refunded', webhook_payload_hash = ?, is_test_data = ? WHERE id = ? AND status != 'Refunded'"
          ).run(payloadHash, nextTestFlag, payment.id);
          logActivity(db, {
            actorEmail: `${provider}-webhook`,
            actorRole: 'system',
            action: 'PAYMENT_WEBHOOK_REFUNDED',
            targetType: 'ad_payment',
            targetId: reference,
            details: `Refunded GHS ${payment.amount_ghs.toFixed(2)}${nextTestFlag ? ' [TEST MODE]' : ''}`,
          });
        });
        tx();
        return res.json({received: true, status: 'Refunded', is_test_data: nextTestFlag});
      }

      if (isCancelledEvent || isFailedEvent) {
        const nextFailureStatus = isCancelledEvent ? 'Cancelled' : 'Failed';
        if (payment.status === nextFailureStatus) {
          return res.json({received: true, alreadyProcessed: true, status: nextFailureStatus});
        }
        if (payment.status === 'Verified' || payment.status === 'Refunded') {
          return res.json({received: true, ignored: true, reason: `terminal_${payment.status.toLowerCase()}`});
        }
        const nextTestFlag = payment.is_test_data === 1 || isTestTransaction ? 1 : 0;
        const tx = db.transaction(() => {
          db.prepare(
            "UPDATE ad_payments SET status = ?, webhook_payload_hash = ?, is_test_data = ? WHERE id = ? AND status IN ('Pending', 'Recorded')"
          ).run(nextFailureStatus, payloadHash, nextTestFlag, payment.id);
          logActivity(db, {
            actorEmail: `${provider}-webhook`,
            actorRole: 'system',
            action: nextFailureStatus === 'Cancelled' ? 'PAYMENT_WEBHOOK_CANCELLED' : 'PAYMENT_WEBHOOK_FAILED',
            targetType: 'ad_payment',
            targetId: reference,
            details: `${nextFailureStatus} GHS ${payment.amount_ghs.toFixed(2)}${nextTestFlag ? ' [TEST MODE]' : ''}`,
          });
        });
        tx();
        return res.json({received: true, status: nextFailureStatus, is_test_data: nextTestFlag});
      }

      if (payment.status === 'Verified') {
        return res.json({received: true, alreadyVerified: true});
      }
      if (payment.status === 'Refunded') {
        return res.json({received: true, ignored: true, reason: 'already_refunded'});
      }

      const webhookCurrency = String(payload?.data?.currency || 'GHS').toUpperCase();
      if (webhookCurrency !== payment.currency.toUpperCase()) {
        return res.status(400).json({error: 'Webhook payment currency mismatch.'});
      }

      const rawAmount = payload?.data?.amount ?? payload?.Data?.Amount;
      if (typeof rawAmount !== 'number' || !Number.isFinite(rawAmount)) {
        return res.status(400).json({error: 'Missing or invalid numeric payment amount in webhook payload.'});
      }
      // Paystack reports amount in minor units (pesewas = GHS * 100)
      const paidGhs = provider === 'paystack' ? rawAmount / 100 : rawAmount;
      if (paidGhs + 0.01 < payment.amount_ghs) {
        return res.status(400).json({error: 'Webhook payment amount is less than recorded invoice amount.'});
      }

      const nextTestFlag = payment.is_test_data === 1 || isTestTransaction ? 1 : 0;
      const tx = db.transaction(() => {
        db.prepare(
          "UPDATE ad_payments SET status = 'Verified', webhook_payload_hash = ?, verified_at = datetime('now'), is_test_data = ? WHERE id = ? AND status NOT IN ('Verified', 'Refunded')"
        ).run(payloadHash, nextTestFlag, payment.id);

        logActivity(db, {
          actorEmail: `${provider}-webhook`,
          actorRole: 'system',
          action: 'PAYMENT_WEBHOOK_VERIFIED',
          targetType: 'ad_payment',
          targetId: reference,
          details: `Verified GHS ${payment.amount_ghs.toFixed(2)}${nextTestFlag ? ' [TEST MODE]' : ''}`,
        });
      });
      tx();

      return res.json({received: true, verified: true, is_test_data: nextTestFlag});
    }
  );

  app.use(express.json({limit: '2mb'}));
  app.use(cookieParser());
  app.use(createCsrfOriginMiddleware());
  app.use(createAuthMiddleware(db));

  // Serve validated uploaded files safely (never execute HTML/JS/SVG or serve dotfiles from uploads)
  const uploadsDir = getUploadsDir();
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, {recursive: true});
  }
  const inlineImageExt = new Set(['.png', '.jpg', '.jpeg', '.webp']);
  const publicUploadCategories = new Set([
    'Institution Logo',
    'Institution Photo',
    'Prospectus / Asset',
    'Advertisement Banner',
    'Learning Material',
    'Timetable',
    'Exam Timetable',
    'Scholarship Document',
  ]);
  app.use(
    '/uploads',
    (req, res, next) => {
      if (req.path.split('/').some((seg) => seg.startsWith('.'))) {
        return res.status(403).json({error: 'Access denied.'});
      }
      const storedName = path.basename(req.path);
      const docRow = storedName
        ? (db
            .prepare('SELECT category, school_id FROM uploaded_documents WHERE stored_name = ? LIMIT 1')
            .get(storedName) as {category: string; school_id: number | null} | undefined)
        : undefined;
      const isPrivateDoc = Boolean(docRow && !publicUploadCategories.has(docRow.category));
      if (isPrivateDoc) {
        if (!req.user) {
          return res.status(401).json({error: 'Authentication required to access this document.'});
        }
        const allowedAdmin = isAdminRole(req.user.role) || req.user.role === 'content_manager';
        const allowedTeacher =
          req.user.role === 'teacher' &&
          Boolean(req.user.assigned_school_id) &&
          docRow?.school_id === req.user.assigned_school_id;
        if (!allowedAdmin && !allowedTeacher) {
          return res.status(403).json({error: 'You are not authorised to access this uploaded document.'});
        }
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      } else {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      }
      const ext = path.extname(req.path).toLowerCase();
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
      res.setHeader('Content-Disposition', !isPrivateDoc && inlineImageExt.has(ext) ? 'inline' : 'attachment');
      next();
    },
    express.static(uploadsDir, {dotfiles: 'deny', index: false}),
    (_req, res) => {
      res.status(404).json({error: 'Uploaded file not found.'});
    }
  );

  // API Routes
  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/public', createPublicRouter(db));
  app.use('/api/counsellor', createCounsellorRouter(db));
  app.use('/api/admin', createAdminRouter(db));

  app.get('/api/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({ok: true, service: 'EduTrust Ghana', db: 'connected'});
    } catch {
      res.status(503).json({ok: false, service: 'EduTrust Ghana', db: 'unavailable'});
    }
  });

  // Explicit JSON 404 for unknown /api/* endpoints before SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({error: 'API endpoint not found.'});
  });

  // Multer & API error handler (sanitized in production)
  app.use('/api', (err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const safeMsg =
      err.name === 'MulterError' || !isProd
        ? err.message || 'Invalid API request.'
        : 'An unexpected server error occurred. Please try again.';
    console.error('[EduTrust Ghana API Error]', err.message);
    res.status(err.name === 'MulterError' ? 400 : 500).json({error: safeMsg});
  });

  const httpServer = http.createServer(app);

  if (!isProd) {
    process.env.DISABLE_HMR ??= 'true';
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    if (process.env.DISABLE_HMR === 'true') {
      app.use((req, res, next) => {
        if (req.url?.split('?')[0] === '/@vite/client') {
          delete req.headers['if-none-match'];
          delete req.headers['if-modified-since'];
          const chunks: Buffer[] = [];
          const origWrite = res.write.bind(res);
          const origEnd = res.end.bind(res);

          res.write = ((chunk: unknown, _encoding?: unknown, cb?: unknown) => {
            if (chunk && typeof chunk !== 'function') {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
            }
            if (typeof cb === 'function') {
              (cb as () => void)();
            }
            return true;
          }) as typeof res.write;

          res.end = ((chunk?: unknown, encodingOrCb?: unknown, cb?: unknown) => {
            if (chunk && typeof chunk !== 'function') {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
            }
            const callback =
              typeof chunk === 'function'
                ? (chunk as () => void)
                : typeof encodingOrCb === 'function'
                  ? (encodingOrCb as () => void)
                  : typeof cb === 'function'
                    ? (cb as () => void)
                    : undefined;

            const body = Buffer.concat(chunks)
              .toString('utf8')
              .replace('console.debug("[vite] connecting...");', 'console.debug("[vite] HMR disabled");')
              .replace(
                /let wsTransport = createWebSocketModuleRunnerTransport\(\{[\s\S]*?\}\);/,
                'let wsTransport = { async connect() {}, async disconnect() {}, send() {} };'
              );
            const buf = Buffer.from(body, 'utf8');
            if (!res.headersSent) {
              res.removeHeader('Content-Length');
              res.removeHeader('ETag');
              res.setHeader('Content-Length', buf.length);
            }
            res.write = origWrite;
            res.end = origEnd;
            return callback ? origEnd(buf, callback) : origEnd(buf);
          }) as typeof res.end;
        }
        next();
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexHtml)) {
      console.warn('[EduTrust Ghana Config] dist/index.html not found. Run "npm run build" before starting in production mode.');
    }
    app.use(express.static(distDir, {dotfiles: 'ignore'}));
    app.get('*', (_req, res) => {
      if (!fs.existsSync(indexHtml)) {
        return res.status(503).send('Frontend build not found. Run "npm run build" on the server.');
      }
      return res.sendFile(indexHtml);
    });
  }

  const shutdown = () => {
    httpServer.close(() => {
      closeDb();
      process.exit(0);
    });
    setTimeout(() => {
      closeDb();
      process.exit(0);
    }, 3000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`EduTrust Ghana server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start EduTrust Ghana server:', err);
  process.exit(1);
});
