import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';

const WORKSPACE_ROOT = process.cwd();
const LIVE_DB_PATH = path.resolve(WORKSPACE_ROOT, 'data/shs-guide.db');

function generateTotpForSecret(secret: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const key = Buffer.from(bytes);
  const counter = Math.floor(Date.now() / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (addr && typeof addr === 'object') {
        const port = addr.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error('Could not obtain ephemeral port')));
      }
    });
  });
}

function copyLiveDbToTempDir(tempDir: string): string {
  const dbCopyPath = path.join(tempDir, 'phase3-e2e.db');
  fs.copyFileSync(LIVE_DB_PATH, dbCopyPath);
  for (const suffix of ['-wal', '-shm']) {
    if (fs.existsSync(LIVE_DB_PATH + suffix)) {
      fs.copyFileSync(LIVE_DB_PATH + suffix, dbCopyPath + suffix);
    }
  }
  return dbCopyPath;
}

interface MockSmtpServer {
  port: number;
  messages: Array<{from: string; to: string; body: string}>;
  close: () => Promise<void>;
}

async function startMockSmtpServer(): Promise<MockSmtpServer> {
  const messages: Array<{from: string; to: string; body: string}> = [];
  const server = net.createServer((socket) => {
    socket.write('220 localhost MockSMTP Ready\r\n');
    let buffer = '';
    let inData = false;
    let dataLines: string[] = [];
    let currentFrom = '';
    let currentTo = '';

    const handleLine = (line: string) => {
      if (inData) {
        if (line === '.') {
          inData = false;
          messages.push({from: currentFrom, to: currentTo, body: dataLines.join('\n')});
          dataLines = [];
          socket.write('250 2.0.0 Ok: queued\r\n');
        } else {
          dataLines.push(line.startsWith('..') ? line.slice(1) : line);
        }
        return;
      }
      const upper = line.toUpperCase();
      if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
        socket.write('250-localhost\r\n250 AUTH PLAIN LOGIN\r\n');
      } else if (upper.startsWith('AUTH PLAIN')) {
        socket.write('235 2.7.0 Authentication successful\r\n');
      } else if (upper.startsWith('AUTH LOGIN')) {
        socket.write('334 VXNlcm5hbWU6\r\n');
      } else if (upper.startsWith('MAIL FROM:')) {
        currentFrom = line.slice(10).trim();
        socket.write('250 2.1.0 Ok\r\n');
      } else if (upper.startsWith('RCPT TO:')) {
        currentTo = line.slice(8).trim();
        socket.write('250 2.1.5 Ok\r\n');
      } else if (upper === 'DATA') {
        inData = true;
        dataLines = [];
        socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
      } else if (upper === 'NOOP') {
        socket.write('250 Ok\r\n');
      } else if (upper === 'QUIT') {
        socket.write('221 Bye\r\n');
        socket.end();
      } else if (/^[A-Za-z0-9+/=]+$/.test(line)) {
        // AUTH LOGIN base64 response
        socket.write('235 2.7.0 Authentication successful\r\n');
      } else {
        socket.write('250 Ok\r\n');
      }
    };

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      while (true) {
        const idx = buffer.indexOf('\r\n');
        if (idx === -1) break;
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        handleLine(line);
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as net.AddressInfo;
  return {
    port: addr.port,
    messages,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

interface StartedServer {
  baseUrl: string;
  dbPath: string;
  stop: () => Promise<void>;
}

async function startNodeProductionServer(options: {
  tempDir: string;
  dbPath: string;
  extraEnv?: Record<string, string>;
}): Promise<StartedServer> {
  const port = await getFreePort();
  const uploadsDir = path.join(options.tempDir, 'uploads');
  fs.mkdirSync(uploadsDir, {recursive: true});

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'production',
    APP_PORT: String(port),
    PORT: String(port),
    DB_PATH: options.dbPath,
    UPLOADS_DIR: uploadsDir,
    SUPPORT_ATTACHMENTS_DIR: path.join(options.tempDir, 'support-attachments'),
    SESSION_SECRET: 'Phase3ProdTest_SessionSecret_Min48Chars_1234567890abcdef',
    MFA_ENCRYPTION_KEY: 'Phase3ProdTest_MfaKey_Min32Chars_1234567890abcdef',
    DISABLE_HMR: 'true',
    ...(options.extraEnv || {}),
  };

  // Run directly with `node server.ts` matching package.json "start" script
  const child = spawn(process.execPath, ['server.ts'], {
    cwd: WORKSPACE_ROOT,
    env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdoutBuf = '';
  let stderrBuf = '';
  child.stdout?.on('data', (d) => {
    stdoutBuf += d.toString();
  });
  child.stderr?.on('data', (d) => {
    stderrBuf += d.toString();
  });

  const killGroup = (signal: NodeJS.Signals) => {
    if (child.pid) {
      try {
        process.kill(-child.pid, signal);
      } catch {
        try {
          child.kill(signal);
        } catch {
          // ignore
        }
      }
    }
  };

  const baseUrl = `http://127.0.0.1:${port}`;
  const startedAt = Date.now();
  while (Date.now() - startedAt < 25000) {
    if (child.exitCode !== null) {
      throw new Error(`node server.ts exited early (${child.exitCode}).\nSTDOUT:\n${stdoutBuf}\nSTDERR:\n${stderrBuf}`);
    }
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) {
        return {
          baseUrl,
          dbPath: options.dbPath,
          stop: async () => {
            if (child.exitCode === null) {
              killGroup('SIGTERM');
              await new Promise<void>((resolve) => {
                const t = setTimeout(() => {
                  killGroup('SIGKILL');
                  resolve();
                }, 3000);
                child.once('exit', () => {
                  clearTimeout(t);
                  resolve();
                });
              });
            }
          },
        };
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  killGroup('SIGKILL');
  throw new Error(`Timed out waiting for node server.ts.\nSTDOUT:\n${stdoutBuf}\nSTDERR:\n${stderrBuf}`);
}

const tempDirs: string[] = [];
function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

test.after(() => {
  for (const dir of tempDirs) {
    try {
      fs.rmSync(dir, {recursive: true, force: true});
    } catch {
      // ignore
    }
  }
});

test('Phase 3 E2E: CLI Super Admin provisioning, node server.ts production boot, SMTP reset, all public/staff modules, and payment webhook lifecycle', async () => {
  const dir = makeTempDir('edutrust-phase3-e2e-');
  const dbPath = copyLiveDbToTempDir(dir);
  let smtp: MockSmtpServer | null = null;
  let srv: StartedServer | null = null;

  try {
    smtp = await startMockSmtpServer();

    // --- 1. Interactive CLI Super Admin provisioning (`npm run create-admin`) ---
    const cliInput = 'Primary Super Admin\nsuper.p3@edutrust.example\nSuperAdminPass!2026\nSuperAdminPass!2026\n';
    const cliFirst = spawnSync('npx', ['tsx', 'src/server/cli/createAdmin.ts'], {
      cwd: WORKSPACE_ROOT,
      env: {...process.env, DB_PATH: dbPath},
      input: cliInput,
      encoding: 'utf8',
    });
    assert.equal(cliFirst.status, 0, `Expected create-admin exit 0, got ${cliFirst.status}: ${cliFirst.stderr}`);
    assert.match(cliFirst.stdout, /Success: Super Administrator created/);

    // Re-running create-admin MUST fail closed
    const cliSecond = spawnSync('npx', ['tsx', 'src/server/cli/createAdmin.ts'], {
      cwd: WORKSPACE_ROOT,
      env: {...process.env, DB_PATH: dbPath},
      input: cliInput,
      encoding: 'utf8',
    });
    assert.notEqual(cliSecond.status, 0);

    const paystackLiveDummySecret = 'sk_live_dummy_test_secret_9876543210';
    const flutterwaveTestSecret = 'FLWSECK_TEST-dummy-key-1234567890';
    srv = await startNodeProductionServer({
      tempDir: dir,
      dbPath,
      extraEnv: {
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: String(smtp.port),
        SMTP_SECURE: 'false',
        SMTP_USER: 'mailer@edutrust.example',
        SMTP_PASS: 'MockSmtpPassword123',
        SMTP_FROM: 'EduTrust Ghana <mailer@edutrust.example>',
        PAYSTACK_SECRET_KEY: paystackLiveDummySecret,
        FLUTTERWAVE_SECRET_KEY: flutterwaveTestSecret,
      },
    });
    // --- 2. Production Web & PWA build assets served cleanly via `node server.ts` ---
    const homeRes = await fetch(`${srv.baseUrl}/`);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.match(homeHtml, /EduTrust Ghana/);

    const manifestRes = await fetch(`${srv.baseUrl}/manifest.webmanifest`);
    assert.equal(manifestRes.status, 200);
    const manifestJson = (await manifestRes.json()) as {name: string; short_name: string};
    assert.equal(manifestJson.name, 'EduTrust Ghana');

    const swRes = await fetch(`${srv.baseUrl}/sw.js`);
    assert.equal(swRes.status, 200);

    // --- 3. Super Admin Login, MFA, Role Boundaries, SMTP Verification ---
    const adminLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email: 'super.p3@edutrust.example', password: 'SuperAdminPass!2026'}),
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = ((await adminLogin.json()) as {sessionToken: string}).sessionToken;

    // Super Admin enrolls MFA & signs in again with TOTP
    const mfaSetup = await fetch(`${srv.baseUrl}/api/auth/mfa/setup`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({currentPassword: 'SuperAdminPass!2026'}),
    });
    assert.equal(mfaSetup.status, 200);
    const adminSecret = ((await mfaSetup.json()) as {secret: string}).secret;
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/mfa/enable`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
          body: JSON.stringify({code: generateTotpForSecret(adminSecret)}),
        })
      ).status,
      200
    );

    const adminReloginPrompt = (await (
      await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email: 'super.p3@edutrust.example', password: 'SuperAdminPass!2026'}),
      })
    ).json()) as {mfaRequired?: boolean};
    assert.equal(adminReloginPrompt.mfaRequired, true);

    const adminMfaLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'super.p3@edutrust.example',
        password: 'SuperAdminPass!2026',
        mfaCode: generateTotpForSecret(adminSecret),
      }),
    });
    assert.equal(adminMfaLogin.status, 200);

    // Non-super admin cannot create another super_admin
    const createSubAdmin = await fetch(`${srv.baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({
        email: 'subadmin.p3@edutrust.example',
        full_name: 'Sub Admin',
        password: 'SubAdminPass!123',
        role: 'admin',
      }),
    });
    assert.equal(createSubAdmin.status, 201);
    const subAdminToken = ((await (
      await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email: 'subadmin.p3@edutrust.example', password: 'SubAdminPass!123'}),
      })
    ).json()) as {sessionToken: string}).sessionToken;

    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/users`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${subAdminToken}`},
          body: JSON.stringify({
            email: 'escalate@edutrust.example',
            full_name: 'Blocked Escalation',
            password: 'EscalatePass!123',
            role: 'super_admin',
          }),
        })
      ).status,
      403
    );

    // Verify SMTP endpoint via mock SMTP server
    const smtpVerifyRes = await fetch(`${srv.baseUrl}/api/admin/email/verify`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({testEmail: 'ops@edutrust.example'}),
    });
    assert.equal(smtpVerifyRes.status, 200);
    const smtpVerifyJson = (await smtpVerifyRes.json()) as {connected: boolean; testEmailSent: boolean};
    assert.equal(smtpVerifyJson.connected, true);
    assert.equal(smtpVerifyJson.testEmailSent, true);

    // --- 4. Student Registration, Duplicate Rejection, Password Recovery via SMTP, Logout ---
    const regRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'e2e.student@edutrust.example',
        full_name: 'Kwame E2E',
        password: 'StudentInitPass!123',
        privacyConsentAccepted: true,
        ageBracket: '18_plus',
      }),
    });
    assert.equal(regRes.status, 201);
    const regToken = ((await regRes.json()) as {sessionToken: string}).sessionToken;

    // Duplicate email rejected 409
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/register`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            email: 'e2e.student@edutrust.example',
            full_name: 'Duplicate',
            password: 'StudentInitPass!123',
            privacyConsentAccepted: true,
            ageBracket: '18_plus',
          }),
        })
      ).status,
      409
    );

    // Password reset request dispatches email with reset code via SMTP
    const resetReq = await fetch(`${srv.baseUrl}/api/auth/password-reset-request`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email: 'e2e.student@edutrust.example'}),
    });
    assert.equal(resetReq.status, 200);
    const resetMail = smtp.messages.find((m) => m.to.includes('e2e.student@edutrust.example'));
    assert.ok(resetMail, 'Expected password reset email sent to mock SMTP');
    const codeMatch = resetMail.body.match(/Single-use reset code:\s*([A-Za-z0-9]+)/i);
    assert.ok(codeMatch, 'Expected reset code in email body');
    const resetCode = codeMatch[1];

    // Confirm password reset
    const confirmReset = await fetch(`${srv.baseUrl}/api/auth/password-reset-confirm`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'e2e.student@edutrust.example',
        resetCode,
        newPassword: 'StudentNewPass!456',
      }),
    });
    assert.equal(confirmReset.status, 200);

    // Reusing single-use token fails 400
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/password-reset-confirm`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            email: 'e2e.student@edutrust.example',
            resetCode,
            newPassword: 'AnotherPass!789',
          }),
        })
      ).status,
      400
    );

    // Old password rejected 401; new password succeeds 200
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({email: 'e2e.student@edutrust.example', password: 'StudentInitPass!123'}),
        })
      ).status,
      401
    );
    const newLoginRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email: 'e2e.student@edutrust.example', password: 'StudentNewPass!456'}),
    });
    assert.equal(newLoginRes.status, 200);
    const studentToken = ((await newLoginRes.json()) as {sessionToken: string}).sessionToken;

    // Prior session token invalidated by password reset, and logout invalidates current token when called
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/student/myspace`, {
          headers: {Authorization: `Bearer ${regToken}`},
        })
      ).status,
      401
    );

    // --- 5. Student My Space, Profile, Directory, Programmes, STEM, TVET, Careers, Learning, Opportunities, Prospectuses ---
    const schoolsRes = (await (await fetch(`${srv.baseUrl}/api/public/schools?limit=10`)).json()) as {
      total: number;
      schools: Array<{id: number; name: string}>;
    };
    assert.equal(schoolsRes.total, 215);
    assert.ok(schoolsRes.schools.length > 0);
    const firstSchoolId = schoolsRes.schools[0].id;

    assert.equal((await fetch(`${srv.baseUrl}/api/public/schools/not-an-id`)).status, 400);
    assert.equal((await fetch(`${srv.baseUrl}/api/public/schools/9999999`)).status, 404);
    assert.equal((await fetch(`${srv.baseUrl}/api/public/schools/${firstSchoolId}`)).status, 200);
    assert.equal((await fetch(`${srv.baseUrl}/api/public/schools/compare?ids=${firstSchoolId}`)).status, 200);

    const progsRes = (await (await fetch(`${srv.baseUrl}/api/public/programmes`)).json()) as {
      programmes: unknown[];
      subjects: unknown[];
      combinations: unknown[];
    };
    assert.equal(progsRes.programmes.length, 9);
    assert.ok(progsRes.subjects.length > 0);

    for (const ep of [
      '/api/public/overview',
      '/api/public/stem',
      '/api/public/tvet',
      '/api/public/careers',
      '/api/public/prospectuses',
      '/api/public/learning-resources',
      '/api/public/exam-support',
      '/api/public/opportunities',
      '/api/public/announcements',
      '/api/public/policies',
      '/api/public/faqs',
      '/api/public/career-assessment',
    ]) {
      const r: Response = await fetch(`${srv.baseUrl}${ep}`);
      assert.equal(r.status, 200, `Expected 200 for ${ep}, got ${r.status}`);
    }

    // Career assessment evaluation & My Space save
    const assessRes = await fetch(`${srv.baseUrl}/api/public/career-assessment/evaluate`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}`},
      body: JSON.stringify({
        educationLevel: 'JHS / BECE',
        favoriteSubjects: ['Mathematics', 'Integrated Science'],
        interests: ['Technology & Computing'],
        strengthsAbilities: ['Problem Solving'],
      }),
    });
    assert.equal(assessRes.status, 200);

    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/student/schools/${firstSchoolId}/save`, {
          method: 'POST',
          headers: {Authorization: `Bearer ${studentToken}`},
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/student/profile`, {
          method: 'PUT',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}`},
          body: JSON.stringify({region: 'Greater Accra', education_level: 'JHS Student'}),
        })
      ).status,
      200
    );
    const mySpaceRes = (await (
      await fetch(`${srv.baseUrl}/api/public/student/myspace`, {
        headers: {Authorization: `Bearer ${studentToken}`},
      })
    ).json()) as {savedSchools: Array<{id: number}>; profile: {region: string}};
    assert.equal(mySpaceRes.profile.region, 'Greater Accra');
    assert.ok(mySpaceRes.savedSchools.some((s) => s.id === firstSchoolId));

    // --- 6. Admin School, Support, Privacy, Backup & Audit Operations ---
    const createSchoolRes = await fetch(`${srv.baseUrl}/api/admin/schools`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({
        code: 'E2E-TEST-001',
        name: 'E2E Verification Academy',
        region: 'Greater Accra',
        district: 'Accra Metro',
        town: 'Accra',
        verification_status: 'Provisional',
      }),
    });
    assert.equal(createSchoolRes.status, 201);
    // Duplicate school code blocked 409
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/schools`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
          body: JSON.stringify({
            code: 'E2E-TEST-001',
            name: 'E2E Verification Academy',
            region: 'Greater Accra',
            district: 'Accra Metro',
            town: 'Accra',
          }),
        })
      ).status,
      409
    );

    // Admin SQLite backup download + Audit logs
    const sqliteBk = await fetch(`${srv.baseUrl}/api/admin/backup/sqlite`, {
      headers: {Authorization: `Bearer ${adminToken}`},
    });
    assert.equal(sqliteBk.status, 200);
    const bkBytes = Buffer.from(await sqliteBk.arrayBuffer());
    assert.equal(bkBytes.subarray(0, 15).toString('utf8'), 'SQLite format 3');

    const settingsRes = await fetch(`${srv.baseUrl}/api/admin/settings`, {
      headers: {Authorization: `Bearer ${adminToken}`},
    });
    assert.equal(settingsRes.status, 200);
    const settingsJson = (await settingsRes.json()) as {
      activityLogs: Array<{action: string}>;
      migrations: Array<{name: string}>;
    };
    assert.ok(settingsJson.activityLogs.length > 0);
    assert.ok(settingsJson.migrations.some((m) => m.name === 'payment_webhook_lifecycle_v29'));

    // --- 7. Advertising & Full Payment Webhook Lifecycle ---
    const advRes = await fetch(`${srv.baseUrl}/api/admin/advertisers`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({
        organization_name: 'Ghana STEM Books Ltd',
        category: 'Publishers',
        contact_name: 'Kojo Mensah',
        contact_email: 'kojo@stembooks.gh',
      }),
    });
    assert.equal(advRes.status, 201);
    const advId = ((await advRes.json()) as {id: number}).id;

    const adRes = await fetch(`${srv.baseUrl}/api/admin/ads`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({
        advertiser_id: advId,
        advertiser_name: 'Ghana STEM Books Ltd',
        title: 'BECE Science Prep',
        description: 'Official curriculum workbook.',
        destination_url: 'https://example.com/stem',
        start_date: '2025-01-01',
        end_date: '2099-12-31',
        fee_ghs: 400,
        approval_status: 'Approved',
      }),
    });
    assert.equal(adRes.status, 201);
    const adId = ((await adRes.json()) as {id: number}).id;

    // 7a. Test-mode Flutterwave key (`FLWSECK_TEST-...`) forces is_test_data = 1 automatically
    const flwTestPay = await fetch(`${srv.baseUrl}/api/admin/payments`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({
        advertisement_id: adId,
        provider: 'Flutterwave',
        reference: 'FLW-TEST-001',
        amount_ghs: 150,
      }),
    });
    assert.equal(flwTestPay.status, 201);
    const flwTestJson = (await flwTestPay.json()) as {status: string; is_test_data: number};
    assert.equal(flwTestJson.status, 'Pending');
    assert.equal(flwTestJson.is_test_data, 1);

    // 7b. Live Paystack payments: success+duplicate+refund, failed, cancelled, and sandbox domain: 'test'
    const liveSrv = srv;
    assert.ok(liveSrv);
    const makePaystackPay = async (reference: string, amount_ghs: number) => {
      const r = await fetch(`${liveSrv.baseUrl}/api/admin/payments`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
        body: JSON.stringify({advertisement_id: adId, provider: 'Paystack', reference, amount_ghs}),
      });
      assert.equal(r.status, 201);
    };
    await makePaystackPay('PSK-LIVE-001', 200);
    await makePaystackPay('PSK-FAIL-001', 120);
    await makePaystackPay('PSK-CANC-001', 110);
    await makePaystackPay('PSK-SBOX-001', 300);

    const signPaystack = (raw: string) =>
      crypto.createHmac('sha512', paystackLiveDummySecret).update(raw).digest('hex');

    // Invalid signature -> 401
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/webhooks/payments/paystack`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', 'x-paystack-signature': 'deadbeef'},
          body: JSON.stringify({event: 'charge.success', data: {reference: 'PSK-LIVE-001', amount: 20000, currency: 'GHS'}}),
        })
      ).status,
      401
    );

    // Underpayment -> 400
    const underRaw = JSON.stringify({event: 'charge.success', data: {reference: 'PSK-LIVE-001', amount: 1000, currency: 'GHS', status: 'success'}});
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/webhooks/payments/paystack`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', 'x-paystack-signature': signPaystack(underRaw)},
          body: underRaw,
        })
      ).status,
      400
    );

    // Valid payment webhook verifies PSK-LIVE-001
    const okRaw = JSON.stringify({event: 'charge.success', data: {reference: 'PSK-LIVE-001', amount: 20000, currency: 'GHS', status: 'success'}});
    const okHook = await fetch(`${srv.baseUrl}/api/webhooks/payments/paystack`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'x-paystack-signature': signPaystack(okRaw)},
      body: okRaw,
    });
    assert.equal(okHook.status, 200);
    assert.equal(((await okHook.json()) as {verified: boolean}).verified, true);

    // Duplicate replay -> alreadyVerified: true
    const dupHook = await fetch(`${srv.baseUrl}/api/webhooks/payments/paystack`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'x-paystack-signature': signPaystack(okRaw)},
      body: okRaw,
    });
    assert.equal(dupHook.status, 200);
    assert.equal(((await dupHook.json()) as {alreadyVerified: boolean}).alreadyVerified, true);

    // Sandbox domain: 'test' webhook flags PSK-SBOX-001 as is_test_data = 1 (never genuine revenue!)
    const sboxRaw = JSON.stringify({
      event: 'charge.success',
      data: {reference: 'PSK-SBOX-001', amount: 30000, currency: 'GHS', status: 'success', domain: 'test'},
    });
    const sboxHook = await fetch(`${srv.baseUrl}/api/webhooks/payments/paystack`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'x-paystack-signature': signPaystack(sboxRaw)},
      body: sboxRaw,
    });
    assert.equal(sboxHook.status, 200);
    assert.equal(((await sboxHook.json()) as {is_test_data: number}).is_test_data, 1);

    // Failed & Cancelled webhooks transition status cleanly
    const failRaw = JSON.stringify({event: 'charge.failed', data: {reference: 'PSK-FAIL-001', amount: 12000, currency: 'GHS', status: 'failed'}});
    assert.equal(
      (
        (await (
          await fetch(`${srv.baseUrl}/api/webhooks/payments/paystack`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json', 'x-paystack-signature': signPaystack(failRaw)},
            body: failRaw,
          })
        ).json()) as {status: string}
      ).status,
      'Failed'
    );

    const cancRaw = JSON.stringify({event: 'charge.cancelled', data: {reference: 'PSK-CANC-001', amount: 11000, currency: 'GHS', status: 'cancelled'}});
    assert.equal(
      (
        (await (
          await fetch(`${srv.baseUrl}/api/webhooks/payments/paystack`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json', 'x-paystack-signature': signPaystack(cancRaw)},
            body: cancRaw,
          })
        ).json()) as {status: string}
      ).status,
      'Cancelled'
    );

    // Revenue currently counts ONLY PSK-LIVE-001 (GHS 200.00)
    const revBeforeRefund = (await (
      await fetch(`${srv.baseUrl}/api/admin/ads`, {headers: {Authorization: `Bearer ${adminToken}`}})
    ).json()) as {summary: {recordedRevenueGhs: number}};
    assert.equal(revBeforeRefund.summary.recordedRevenueGhs, 200);

    // Refunded webhook transitions PSK-LIVE-001 -> Refunded & removes it from genuine revenue!
    const refRaw = JSON.stringify({event: 'refund.processed', data: {reference: 'PSK-LIVE-001', amount: 20000, currency: 'GHS', status: 'refunded'}});
    const refHook = await fetch(`${srv.baseUrl}/api/webhooks/payments/paystack`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'x-paystack-signature': signPaystack(refRaw)},
      body: refRaw,
    });
    assert.equal(refHook.status, 200);
    assert.equal(((await refHook.json()) as {status: string}).status, 'Refunded');

    const revAfterRefund = (await (
      await fetch(`${srv.baseUrl}/api/admin/ads`, {headers: {Authorization: `Bearer ${adminToken}`}})
    ).json()) as {summary: {recordedRevenueGhs: number}};
    assert.equal(revAfterRefund.summary.recordedRevenueGhs, 0);

    const revCsv = await (
      await fetch(`${srv.baseUrl}/api/admin/export/ad-revenue.csv`, {headers: {Authorization: `Bearer ${adminToken}`}})
    ).text();
    assert.ok(!revCsv.includes('PSK-SBOX-001'));
    assert.ok(!revCsv.includes('FLW-TEST-001'));

    // --- 8. Logout invalidates student session cleanly ---
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/logout`, {
          method: 'POST',
          headers: {Authorization: `Bearer ${studentToken}`},
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/student/myspace`, {
          headers: {Authorization: `Bearer ${studentToken}`},
        })
      ).status,
      401
    );

    // Check DB integrity after full E2E run
    const inspectDb = new Database(dbPath, {readonly: true});
    const fk = inspectDb.pragma('foreign_key_check') as unknown[];
    assert.equal(fk.length, 0);
    inspectDb.close();
  } finally {
    if (srv) await srv.stop();
    if (smtp) await smtp.close();
  }
});
