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
  const dbCopyPath = path.join(tempDir, 'test-edutrust.db');
  fs.copyFileSync(LIVE_DB_PATH, dbCopyPath);
  for (const suffix of ['-wal', '-shm']) {
    if (fs.existsSync(LIVE_DB_PATH + suffix)) {
      fs.copyFileSync(LIVE_DB_PATH + suffix, dbCopyPath + suffix);
    }
  }
  return dbCopyPath;
}

interface StartedServer {
  baseUrl: string;
  dbPath: string;
  stop: () => Promise<void>;
}

async function startIsolatedServer(options: {
  tempDir: string;
  dbPath: string;
  nodeEnv: 'development' | 'production';
  bootstrapToken?: string;
  mfaEncryptionKey?: string;
}): Promise<StartedServer> {
  const port = await getFreePort();
  const uploadsDir = path.join(options.tempDir, 'uploads');
  fs.mkdirSync(uploadsDir, {recursive: true});

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: options.nodeEnv,
    APP_PORT: String(port),
    PORT: String(port),
    DB_PATH: options.dbPath,
    UPLOADS_DIR: uploadsDir,
    SUPPORT_ATTACHMENTS_DIR: path.join(options.tempDir, 'support-attachments'),
    SESSION_SECRET: 'TestOnlySessionSecret_EduTrustGhana_AtLeast48CharsLong_01',
    DISABLE_HMR: 'true',
    BOOTSTRAP_ADMIN_TOKEN: options.bootstrapToken ?? '',
    MFA_ENCRYPTION_KEY: options.mfaEncryptionKey ?? '',
  };

  const tsxBin = path.resolve(WORKSPACE_ROOT, 'node_modules/.bin/tsx');
  const child = spawn(tsxBin, ['server.ts'], {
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
      throw new Error(
        `Server exited early (${child.exitCode}).\nSTDOUT:\n${stdoutBuf}\nSTDERR:\n${stderrBuf}`
      );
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
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  killGroup('SIGKILL');
  throw new Error(`Timed out waiting for server.\nSTDOUT:\n${stdoutBuf}\nSTDERR:\n${stderrBuf}`);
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
      // ignore cleanup failures
    }
  }
});

test('1. Fail-closed admin bootstrap & MFA without server secrets, plus dev static exposure blocking', async () => {
  const dir = makeTempDir('edutrust-sec-dev-');
  const dbPath = copyLiveDbToTempDir(dir);
  const srv = await startIsolatedServer({
    tempDir: dir,
    dbPath,
    nodeEnv: 'development',
    bootstrapToken: '',
    mfaEncryptionKey: '',
  });

  try {
    // 1a. Bootstrap fails closed without BOOTSTRAP_ADMIN_TOKEN
    const meRes = await fetch(`${srv.baseUrl}/api/auth/me`);
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as {bootstrapRequired: boolean; mfaEncryptionAvailable: boolean};
    assert.equal(meJson.bootstrapRequired, false);
    assert.equal(meJson.mfaEncryptionAvailable, false);

    const bootAttempt = await fetch(`${srv.baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'admin@edutrust.example',
        full_name: 'Unauthorised Caller',
        password: 'StrongPassword1234',
      }),
    });
    assert.equal(bootAttempt.status, 503);

    // 1b. MFA setup fails closed when MFA_ENCRYPTION_KEY is missing
    const regRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'student.nomfa@edutrust.example',
        full_name: 'Student Test',
        password: 'StudentPassword123',
        privacyConsentAccepted: true,
        ageBracket: '18_plus',
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = (await regRes.json()) as {sessionToken: string};

    const mfaFailRes = await fetch(`${srv.baseUrl}/api/auth/mfa/setup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regJson.sessionToken}`,
      },
      body: JSON.stringify({currentPassword: 'StudentPassword123'}),
    });
    assert.equal(mfaFailRes.status, 503);

    // 1c. Dev server (Vite middlewares) blocks sensitive workspace & DB paths including traversal/encoding
    const blockedPaths = [
      '/data/.session-secret',
      '/data/shs-guide.db',
      '/.env',
      '/.env.example',
      '/.git/HEAD',
      '/backups/secret.tar.gz',
      '/src/server/db.ts',
      '/src/server/security.ts',
      '/server.ts',
      '/package.json',
      '/data%2f.session-secret',
      '/data\\.session-secret',
      '/foo/../data/.session-secret',
      '/api/../data/.session-secret',
    ];
    for (const p of blockedPaths) {
      const r = await fetch(`${srv.baseUrl}${p}`);
      assert.equal(r.status, 403, `Expected 403 for blocked dev path ${p}, got ${r.status}`);
    }

    const malformedRes = await fetch(`${srv.baseUrl}/data%zz`);
    assert.equal(malformedRes.status, 400);

    // Normal app routes continue working in dev mode
    const homeRes = await fetch(`${srv.baseUrl}/`);
    assert.equal(homeRes.status, 200);
    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
  } finally {
    await srv.stop();
  }
});

test('2. Full security suite: Bootstrap race/lock, IDOR, Ads isolation, MFA encryption, Self-Delete, RBAC, and Prod static blocking', async () => {
  const dir = makeTempDir('edutrust-sec-full-');
  const dbPath = copyLiveDbToTempDir(dir);
  const bootstrapToken = 'BootstrapInstallToken_TestOnly_Min32Chars_987654';
  const mfaKey = 'MfaMasterKey_TestOnly_Min32Chars_1234567890abcdef';

  const srv = await startIsolatedServer({
    tempDir: dir,
    dbPath,
    nodeEnv: 'production',
    bootstrapToken,
    mfaEncryptionKey: mfaKey,
  });

  try {
    // --- A. Super Admin Bootstrap Security ---
    const meBefore = (await (await fetch(`${srv.baseUrl}/api/auth/me`)).json()) as {
      bootstrapRequired: boolean;
      mfaEncryptionAvailable: boolean;
    };
    assert.equal(meBefore.bootstrapRequired, true);
    assert.equal(meBefore.mfaEncryptionAvailable, true);
    assert.ok(!JSON.stringify(meBefore).includes(bootstrapToken));

    // Reject missing or invalid token
    const bootNoTok = await fetch(`${srv.baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'admin.test@edutrust.example',
        full_name: 'Primary Super Admin',
        password: 'AdminStrongPassword!99',
      }),
    });
    assert.equal(bootNoTok.status, 403);

    const bootBadTok = await fetch(`${srv.baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        bootstrapToken: 'wrong-token-value',
        email: 'admin.test@edutrust.example',
        full_name: 'Primary Super Admin',
        password: 'AdminStrongPassword!99',
      }),
    });
    assert.equal(bootBadTok.status, 403);

    // Concurrent bootstrap race: only ONE succeeds, second fails with 403
    const [race1, race2] = await Promise.all([
      fetch(`${srv.baseUrl}/api/auth/bootstrap-admin`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          bootstrapToken,
          email: 'super1@edutrust.example',
          full_name: 'Super Admin One',
          password: 'AdminStrongPassword!99',
        }),
      }),
      fetch(`${srv.baseUrl}/api/auth/bootstrap-admin`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          bootstrapToken,
          email: 'super2@edutrust.example',
          full_name: 'Super Admin Two',
          password: 'AdminStrongPassword!99',
        }),
      }),
    ]);

    const statuses = [race1.status, race2.status].sort();
    assert.deepEqual(statuses, [201, 403]);
    const winnerRes = race1.status === 201 ? race1 : race2;
    const winnerData = (await winnerRes.json()) as {sessionToken: string; user: {id: number; role: string; email: string}};
    assert.equal(winnerData.user.role, 'super_admin');
    const adminToken = winnerData.sessionToken;

    // Repeat bootstrap with valid token is now permanently disabled
    const bootAfter = await fetch(`${srv.baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        bootstrapToken,
        email: 'super3@edutrust.example',
        full_name: 'Third Attempt',
        password: 'AdminStrongPassword!99',
      }),
    });
    assert.equal(bootAfter.status, 403);

    const meAfter = (await (await fetch(`${srv.baseUrl}/api/auth/me`)).json()) as {bootstrapRequired: boolean};
    assert.equal(meAfter.bootstrapRequired, false);

    // CLI create-admin also refuses once bootstrapped
    const cliRun = spawnSync('npx', ['tsx', 'src/server/cli/createAdmin.ts'], {
      cwd: WORKSPACE_ROOT,
      env: {...process.env, DB_PATH: dbPath},
      encoding: 'utf8',
    });
    assert.notEqual(cliRun.status, 0);

    // Public registration forces role = 'public_user' even if client attempts privilege escalation
    const regStudentA = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'studenta@edutrust.example',
        full_name: 'Student Alpha',
        password: 'StudentAPassword!123',
        role: 'super_admin',
        privacyConsentAccepted: true,
        ageBracket: '18_plus',
      }),
    });
    assert.equal(regStudentA.status, 201);
    const dataA = (await regStudentA.json()) as {sessionToken: string; user: {id: number; role: string}};
    assert.equal(dataA.user.role, 'public_user');

    const regStudentB = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'studentb@edutrust.example',
        full_name: 'Student Beta',
        password: 'StudentBPassword!123',
        privacyConsentAccepted: true,
        ageBracket: '18_plus',
      }),
    });
    assert.equal(regStudentB.status, 201);
    const dataB = (await regStudentB.json()) as {sessionToken: string; user: {id: number; role: string}};

    // --- B. RBAC Verification ---
    assert.equal((await fetch(`${srv.baseUrl}/api/admin/dashboard`)).status, 401);
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/dashboard`, {
          headers: {Authorization: `Bearer ${dataA.sessionToken}`},
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/counsellor/bookings`, {
          headers: {Authorization: `Bearer ${dataA.sessionToken}`},
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/dashboard`, {
          headers: {Authorization: `Bearer ${adminToken}`},
        })
      ).status,
      200
    );

    // --- C. Checklist IDOR & Guest Isolation ---
    // Student A saves personal checklist
    const putStudentA = await fetch(`${srv.baseUrl}/api/public/student/checklist`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dataA.sessionToken}`,
      },
      body: JSON.stringify({boarding_mode: 'Boarding', checked_items: ['doc:Placement Form', 'personal:Trunk']}),
    });
    assert.equal(putStudentA.status, 200);

    // Unauthenticated access to user-N fails with 401
    assert.equal((await fetch(`${srv.baseUrl}/api/public/checklist/user-${dataA.user.id}`)).status, 401);
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/checklist/user-${dataA.user.id}`, {
          method: 'PUT',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({boarding_mode: 'Day', checked_items: []}),
        })
      ).status,
      401
    );

    // Cross-user access by Student B fails with 403
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/checklist/user-${dataA.user.id}`, {
          headers: {Authorization: `Bearer ${dataB.sessionToken}`},
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/checklist/user-${dataA.user.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${dataB.sessionToken}`,
          },
          body: JSON.stringify({boarding_mode: 'Day', checked_items: ['tampered']}),
        })
      ).status,
      403
    );

    // Invalid short/predictable guest key rejected with 400
    assert.equal((await fetch(`${srv.baseUrl}/api/public/checklist/123`)).status, 400);

    // Student A's own checklist returns sanitized data
    const getOwnCheck = await fetch(`${srv.baseUrl}/api/public/checklist/user-${dataA.user.id}`, {
      headers: {Authorization: `Bearer ${dataA.sessionToken}`},
    });
    assert.equal(getOwnCheck.status, 200);
    const ownJson = (await getOwnCheck.json()) as {progress: Record<string, unknown>};
    assert.deepEqual(ownJson.progress.checked_items, ['doc:Placement Form', 'personal:Trunk']);
    assert.equal(ownJson.progress.user_id, undefined);
    assert.equal(ownJson.progress.session_key, undefined);

    // Cryptographic guest key works anonymously without user_id attachment
    const guestKey = `guest-${crypto.randomBytes(16).toString('hex')}`;
    const putGuest = await fetch(`${srv.baseUrl}/api/public/checklist/${guestKey}`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({boarding_mode: 'Day', checked_items: ['doc:Birth Certificate']}),
    });
    assert.equal(putGuest.status, 200);
    const getGuest = (await (await fetch(`${srv.baseUrl}/api/public/checklist/${guestKey}`)).json()) as {
      progress: Record<string, unknown>;
    };
    assert.deepEqual(getGuest.progress.checked_items, ['doc:Birth Certificate']);
    assert.equal(getGuest.progress.user_id, undefined);

    // --- D. Demonstration Ads Segregation ---
    const adsPublic = (await (await fetch(`${srv.baseUrl}/api/public/ads`)).json()) as {ads: Array<{id: number}>};
    assert.equal(adsPublic.ads.length, 0, 'Zero demonstration/test ads should appear on public endpoints');

    // Inspect DB directly for test ad ID, real ad insertion, and MFA verification checks
    const inspectDb = new Database(dbPath);
    const testAdRow = inspectDb
      .prepare('SELECT id, impressions_count, is_archived, is_test_data FROM advertisements WHERE is_test_data = 1 LIMIT 1')
      .get() as {id: number; impressions_count: number; is_archived: number; is_test_data: number};
    assert.ok(testAdRow);
    assert.equal(testAdRow.is_archived, 1);

    // Event tracking against test ad is safely ignored
    const testAdEv = await fetch(`${srv.baseUrl}/api/public/ads/${testAdRow.id}/event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
      },
      body: JSON.stringify({event_type: 'impression', placement: 'Admission Prospectus'}),
    });
    assert.equal(testAdEv.status, 200);
    const testAdEvJson = (await testAdEv.json()) as {ignored?: boolean; reason?: string};
    assert.equal(testAdEvJson.ignored, true);
    assert.equal(testAdEvJson.reason, 'test_campaign');

    // Genuine non-test ad IS returned publicly & tracked
    const realAdvId = Number(
      inspectDb
        .prepare(
          `INSERT INTO advertisers (organization_name, category, contact_name, contact_email, is_verified, is_test_data)
           VALUES ('Verified Ghana Textbooks', 'Publishers', 'Kwame Mensah', 'kwame@verifiedbooks.gh', 1, 0)`
        )
        .run().lastInsertRowid
    );
    const realAdId = Number(
      inspectDb
        .prepare(
          `INSERT INTO advertisements (advertiser_id, advertiser_name, title, description, format, category, placement, destination_url, start_date, end_date, fee_ghs, approval_status, is_archived, is_test_data)
           VALUES (?, 'Verified Ghana Textbooks', 'WASSCE Science Revision Manual', 'Official approved revision textbook.', 'Product Promotion', 'Publishers', 'Dashboard', 'https://example.com/books', '2024-01-01', '2099-12-31', 500, 'Approved', 0, 0)`
        )
        .run(realAdvId).lastInsertRowid
    );
    const realAdsList = (await (await fetch(`${srv.baseUrl}/api/public/ads?placement=Dashboard`)).json()) as {
      ads: Array<{id: number; title: string}>;
    };
    assert.equal(realAdsList.ads.length, 1);
    assert.equal(realAdsList.ads[0].id, realAdId);

    const realAdEv = (await (
      await fetch(`${srv.baseUrl}/api/public/ads/${realAdId}/event`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36',
        },
        body: JSON.stringify({event_type: 'impression', placement: 'Dashboard'}),
      })
    ).json()) as {impressions_count: number};
    assert.equal(realAdEv.impressions_count, 1);

    // --- E. MFA Lifecycle & Encrypted Storage ---
    // Setup rejected without current password
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/mfa/setup`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${dataB.sessionToken}`},
          body: JSON.stringify({}),
        })
      ).status,
      401
    );

    // Setup succeeds with current password & encrypts pending secret
    const mfaSetupRes = await fetch(`${srv.baseUrl}/api/auth/mfa/setup`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${dataB.sessionToken}`},
      body: JSON.stringify({currentPassword: 'StudentBPassword!123'}),
    });
    assert.equal(mfaSetupRes.status, 200);
    const mfaSetupJson = (await mfaSetupRes.json()) as {secret: string; otpauthUrl: string};
    assert.ok(mfaSetupJson.secret.length >= 16);

    const rowPending = inspectDb
      .prepare('SELECT mfa_enabled, mfa_secret, mfa_pending_secret FROM users WHERE id = ?')
      .get(dataB.user.id) as {mfa_enabled: number; mfa_secret: string | null; mfa_pending_secret: string | null};
    assert.equal(rowPending.mfa_enabled, 0);
    assert.equal(rowPending.mfa_secret, null);
    assert.ok(rowPending.mfa_pending_secret?.startsWith('enc:v1:'));
    assert.ok(!rowPending.mfa_pending_secret?.includes(mfaSetupJson.secret));

    // Wrong code fails enable
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/mfa/enable`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${dataB.sessionToken}`},
          body: JSON.stringify({code: '000000'}),
        })
      ).status,
      400
    );

    // Valid TOTP enables MFA & moves ciphertext to mfa_secret
    const validTotpB = generateTotpForSecret(mfaSetupJson.secret);
    const mfaEnableRes = await fetch(`${srv.baseUrl}/api/auth/mfa/enable`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${dataB.sessionToken}`},
      body: JSON.stringify({code: validTotpB}),
    });
    assert.equal(mfaEnableRes.status, 200);

    const rowEnabled = inspectDb
      .prepare('SELECT mfa_enabled, mfa_secret, mfa_pending_secret FROM users WHERE id = ?')
      .get(dataB.user.id) as {mfa_enabled: number; mfa_secret: string | null; mfa_pending_secret: string | null};
    assert.equal(rowEnabled.mfa_enabled, 1);
    assert.equal(rowEnabled.mfa_pending_secret, null);
    assert.ok(rowEnabled.mfa_secret?.startsWith('enc:v1:'));
    assert.ok(!rowEnabled.mfa_secret?.includes(mfaSetupJson.secret));

    // Re-running setup when MFA active requires valid TOTP too, and leaves active MFA untouched
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/mfa/setup`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${dataB.sessionToken}`},
          body: JSON.stringify({currentPassword: 'StudentBPassword!123'}),
        })
      ).status,
      401
    );

    // Login prompts for MFA and succeeds with valid TOTP (creates a 2nd active session)
    const loginStep1 = (await (
      await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email: 'studentb@edutrust.example', password: 'StudentBPassword!123'}),
      })
    ).json()) as {mfaRequired?: boolean};
    assert.equal(loginStep1.mfaRequired, true);

    const loginStep2 = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'studentb@edutrust.example',
        password: 'StudentBPassword!123',
        mfaCode: generateTotpForSecret(mfaSetupJson.secret),
      }),
    });
    assert.equal(loginStep2.status, 200);
    const secondSessionToken = ((await loginStep2.json()) as {sessionToken: string}).sessionToken;

    // Disable MFA fails without valid password/code
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/mfa/disable`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${dataB.sessionToken}`},
          body: JSON.stringify({currentPassword: 'StudentBPassword!123', mfaCode: '000000'}),
        })
      ).status,
      401
    );

    // --- F. Self-Service Account Deletion & Retention Policy ---
    // Seed Student B checklist + support ticket so we verify CASCADE vs SET NULL
    await fetch(`${srv.baseUrl}/api/public/student/checklist`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${dataB.sessionToken}`},
      body: JSON.stringify({boarding_mode: 'Boarding', checked_items: ['doc:ItemB']}),
    });
    const suppRes = await fetch(`${srv.baseUrl}/api/public/support`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${dataB.sessionToken}`},
      body: JSON.stringify({
        category: 'Complaint / Safeguarding',
        sender_name: 'Student Beta',
        sender_email: 'studentb@edutrust.example',
        subject: 'Safeguarding Inquiry Retained',
        message: 'Testing support ticket retention after account deletion.',
      }),
    });
    assert.equal(suppRes.status, 201);
    const suppTicketCode = ((await suppRes.json()) as {ticket_code: string}).ticket_code;

    // Account deletion rejects missing password, wrong password, missing TOTP
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/account`, {
          method: 'DELETE',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${dataB.sessionToken}`},
          body: JSON.stringify({}),
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/account`, {
          method: 'DELETE',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${dataB.sessionToken}`},
          body: JSON.stringify({currentPassword: 'WrongPassword123', mfaCode: generateTotpForSecret(mfaSetupJson.secret)}),
        })
      ).status,
      401
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/account`, {
          method: 'DELETE',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${dataB.sessionToken}`},
          body: JSON.stringify({currentPassword: 'StudentBPassword!123'}),
        })
      ).status,
      401
    );

    // Valid password + MFA deletes Student B account & invalidates ALL active sessions
    const delBRes = await fetch(`${srv.baseUrl}/api/auth/account`, {
      method: 'DELETE',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${dataB.sessionToken}`},
      body: JSON.stringify({
        currentPassword: 'StudentBPassword!123',
        mfaCode: generateTotpForSecret(mfaSetupJson.secret),
      }),
    });
    assert.equal(delBRes.status, 200);

    // Both session tokens for Student B must be immediately invalid
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/student/checklist`, {
          headers: {Authorization: `Bearer ${dataB.sessionToken}`},
        })
      ).status,
      401
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/student/checklist`, {
          headers: {Authorization: `Bearer ${secondSessionToken}`},
        })
      ).status,
      401
    );

    // Personal rows removed; audit/support history retained with user_id = NULL
    assert.equal(inspectDb.prepare('SELECT id FROM users WHERE id = ?').get(dataB.user.id), undefined);
    assert.equal(inspectDb.prepare('SELECT id FROM sessions WHERE user_id = ?').get(dataB.user.id), undefined);
    assert.equal(inspectDb.prepare('SELECT id FROM checklist_progress WHERE user_id = ?').get(dataB.user.id), undefined);
    const retainedTicket = inspectDb
      .prepare('SELECT user_id, subject FROM support_requests WHERE ticket_code = ?')
      .get(suppTicketCode) as {user_id: number | null; subject: string};
    assert.equal(retainedTicket.user_id, null);
    assert.equal(retainedTicket.subject, 'Safeguarding Inquiry Retained');
    const delAudit = inspectDb
      .prepare("SELECT actor_email, action FROM activity_logs WHERE action = 'SELF_DELETE_ACCOUNT' AND target_id = ?")
      .get(String(dataB.user.id)) as {actor_email: string; action: string} | undefined;
    assert.equal(delAudit?.actor_email, 'studentb@edutrust.example');

    // Sole Super Admin self-deletion guard still enforced
    const soleAdminDel = await fetch(`${srv.baseUrl}/api/auth/account`, {
      method: 'DELETE',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({currentPassword: 'AdminStrongPassword!99'}),
    });
    assert.equal(soleAdminDel.status, 400);

    // Tampered MFA ciphertext fails closed with 503 on login; valid MFA disable succeeds
    const actorAFwdHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dataA.sessionToken}`,
      'X-Forwarded-For': '198.51.100.44',
    };
    const setupARes = await fetch(`${srv.baseUrl}/api/auth/mfa/setup`, {
      method: 'POST',
      headers: actorAFwdHeaders,
      body: JSON.stringify({currentPassword: 'StudentAPassword!123'}),
    });
    assert.equal(setupARes.status, 200);
    const secretA = ((await setupARes.json()) as {secret: string}).secret;
    assert.ok(secretA);
    const enableARes = await fetch(`${srv.baseUrl}/api/auth/mfa/enable`, {
      method: 'POST',
      headers: actorAFwdHeaders,
      body: JSON.stringify({code: generateTotpForSecret(secretA)}),
    });
    assert.equal(enableARes.status, 200);
    const mfaDisableOk = await fetch(`${srv.baseUrl}/api/auth/mfa/disable`, {
      method: 'POST',
      headers: actorAFwdHeaders,
      body: JSON.stringify({currentPassword: 'StudentAPassword!123', mfaCode: generateTotpForSecret(secretA)}),
    });
    assert.equal(mfaDisableOk.status, 200);

    inspectDb.prepare("UPDATE users SET mfa_enabled = 1, mfa_secret = 'enc:v1:AAAA:BBBB:CCCC' WHERE id = ?").run(dataA.user.id);
    const tamperedLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.44'},
      body: JSON.stringify({email: 'studenta@edutrust.example', password: 'StudentAPassword!123', mfaCode: '123456'}),
    });
    assert.equal(tamperedLogin.status, 503);

    // --- G. Production Mode Static Path Blocking ---
    for (const p of ['/data/.session-secret', '/data/shs-guide.db', '/.env', '/.git/HEAD', '/src/server/db.ts']) {
      const r = await fetch(`${srv.baseUrl}${p}`);
      assert.equal(r.status, 403, `Expected 403 in production for ${p}`);
    }
    const prodHome = await fetch(`${srv.baseUrl}/`);
    assert.equal(prodHome.status, 200);

    inspectDb.close();
  } finally {
    await srv.stop();
  }
});

test('3. Phase 2 Act 843 Privacy, Consent Ledger, Data Export, Minor Counselling Safeguards, Teacher School Isolation, and Data Retention', async () => {
  const dir = makeTempDir('edutrust-sec-phase2-');
  const dbPath = copyLiveDbToTempDir(dir);
  const bootstrapToken = 'BootstrapInstallToken_Phase2Only_Min32Chars_98765';
  const mfaKey = 'MfaMasterKey_Phase2Only_Min32Chars_1234567890abcd';

  const srv = await startIsolatedServer({
    tempDir: dir,
    dbPath,
    nodeEnv: 'production',
    bootstrapToken,
    mfaEncryptionKey: mfaKey,
  });

  try {
    // Bootstrap Super Admin for privileged setup & oversight verification
    const bootRes = await fetch(`${srv.baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        bootstrapToken,
        email: 'phase2.admin@edutrust.example',
        full_name: 'Phase2 Super Admin',
        password: 'Phase2AdminPassword!99',
      }),
    });
    assert.equal(bootRes.status, 201);
    const adminToken = ((await bootRes.json()) as {sessionToken: string}).sessionToken;

    // --- A. Registration Privacy Consent, Age Verification & Guardian Consent ---
    // Reject registration without privacyConsentAccepted
    const noConsentRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'noconsent@edutrust.example',
        full_name: 'No Consent User',
        password: 'ValidPassword123!',
        ageBracket: '18_plus',
      }),
    });
    assert.equal(noConsentRes.status, 400);

    // Reject under-18 registration without valid guardian name & contact
    const minorMissingGuardianRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'minor.noguardian@edutrust.example',
        full_name: 'Minor Missing Guardian',
        password: 'MinorPassword!123',
        privacyConsentAccepted: true,
        ageBracket: 'under_18',
        guardianConsentGiven: true,
        guardianName: '',
        guardianContact: '',
      }),
    });
    assert.equal(minorMissingGuardianRes.status, 400);

    // Accept valid under-18 minor registration with guardian details
    const minorRegRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'minor.student@edutrust.example',
        full_name: 'Ama Serwaa Minor',
        password: 'MinorPassword!123',
        privacyConsentAccepted: true,
        ageBracket: 'under_18',
        guardianConsentGiven: true,
        guardianName: 'Kofi Serwaa',
        guardianContact: '0244001122',
        guardianRelationship: 'Father',
      }),
    });
    assert.equal(minorRegRes.status, 201);
    const minorData = (await minorRegRes.json()) as {sessionToken: string; user: {id: number; role: string}};
    assert.equal(minorData.user.role, 'public_user');
    const minorToken = minorData.sessionToken;

    // Verify consent ledger + student_profiles age & guardian records
    const consentsRes = await fetch(`${srv.baseUrl}/api/auth/consents`, {
      headers: {Authorization: `Bearer ${minorToken}`},
    });
    assert.equal(consentsRes.status, 200);
    const consentsJson = (await consentsRes.json()) as {
      policyVersion: string;
      profile: {is_minor: number; age_bracket: string; guardian_name: string; guardian_contact: string};
      consents: Array<{consent_type: string; granted: number; policy_version: string}>;
    };
    assert.equal(consentsJson.profile.is_minor, 1);
    assert.equal(consentsJson.profile.age_bracket, 'under_18');
    assert.equal(consentsJson.profile.guardian_name, 'Kofi Serwaa');
    assert.ok(consentsJson.consents.some((c) => c.consent_type === 'account_privacy_policy' && c.granted === 1));
    assert.ok(consentsJson.consents.some((c) => c.consent_type === 'minor_guardian_consent' && c.granted === 1));

    // Verify consent withdrawal updates profile & logs immutable ledger entry
    const withdrawRes = await fetch(`${srv.baseUrl}/api/auth/consents`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${minorToken}`},
      body: JSON.stringify({consent_type: 'all_optional_notifications', granted: false}),
    });
    assert.equal(withdrawRes.status, 200);
    const consentsAfterWithdraw = (await (
      await fetch(`${srv.baseUrl}/api/auth/consents`, {
        headers: {Authorization: `Bearer ${minorToken}`},
      })
    ).json()) as {
      profile: {notify_admissions: number; notify_counselling: number};
      consents: Array<{consent_type: string; granted: number}>;
    };
    assert.equal(consentsAfterWithdraw.profile.notify_admissions, 0);
    assert.equal(consentsAfterWithdraw.profile.notify_counselling, 0);
    assert.ok(
      consentsAfterWithdraw.consents.some((c) => c.consent_type === 'all_optional_notifications' && c.granted === 0)
    );

    // --- B. Minor Counselling Safeguards & Private/Safeguarding Note Isolation ---
    // Create & approve a counsellor account + publish future availability slot
    const createCounsellorUser = await fetch(`${srv.baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({
        email: 'counsellor.p2@edutrust.example',
        full_name: 'Dr. Abena Mensah',
        password: 'CounsellorPass!123',
        role: 'counsellor',
        title_credentials: 'Licensed Guidance Counsellor',
      }),
    });
    assert.equal(createCounsellorUser.status, 201);
    const counsellorUserId = ((await createCounsellorUser.json()) as {id: number}).id;

    const inspectDb = new Database(dbPath);
    const counsellorRow = inspectDb
      .prepare('SELECT id FROM counsellors WHERE user_id = ?')
      .get(counsellorUserId) as {id: number};
    assert.ok(counsellorRow);

    const approveCounsellor = await fetch(`${srv.baseUrl}/api/admin/counsellors/${counsellorRow.id}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({status: 'Approved'}),
    });
    assert.equal(approveCounsellor.status, 200);

    const counsellorLoginRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email: 'counsellor.p2@edutrust.example', password: 'CounsellorPass!123'}),
    });
    assert.equal(counsellorLoginRes.status, 200);
    const counsellorToken = ((await counsellorLoginRes.json()) as {sessionToken: string}).sessionToken;

    const futureDate = '2099-05-15';
    const slotRes = await fetch(`${srv.baseUrl}/api/counsellor/availability`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${counsellorToken}`},
      body: JSON.stringify({
        available_date: futureDate,
        start_time: '10:00',
        end_time: '10:45',
        mode: 'Both',
      }),
    });
    assert.equal(slotRes.status, 201);
    const slotId = ((await slotRes.json()) as {id: number}).id;

    // Reject booking missing privacy_consent_accepted
    const bookNoPrivacy = await fetch(`${srv.baseUrl}/api/public/bookings`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${minorToken}`},
      body: JSON.stringify({
        category: 'Career Guidance',
        counsellor_id: counsellorRow.id,
        availability_id: slotId,
        appointment_date: futureDate,
        appointment_time: '10:00',
        mode: 'Online',
        client_name: 'Ama Serwaa Minor',
        client_role: 'Student',
        is_minor: true,
        guardian_consent_given: true,
        guardian_name: 'Kofi Serwaa',
        guardian_phone: '0244001122',
        contact_phone: '0244998877',
        contact_email: 'minor.student@edutrust.example',
      }),
    });
    assert.equal(bookNoPrivacy.status, 400);

    // Signed-in under-18 user cannot spoof adult Parent/Guardian role to bypass guardian consent
    const spoofAdultRes = await fetch(`${srv.baseUrl}/api/public/bookings`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${minorToken}`},
      body: JSON.stringify({
        category: 'Career Guidance',
        counsellor_id: counsellorRow.id,
        availability_id: slotId,
        appointment_date: futureDate,
        appointment_time: '10:00',
        mode: 'Online',
        client_name: 'Ama Serwaa Minor',
        client_role: 'Parent/Guardian',
        is_minor: false,
        privacy_consent_accepted: true,
        contact_phone: '0244998877',
        contact_email: 'minor.student@edutrust.example',
      }),
    });
    assert.equal(spoofAdultRes.status, 400);

    // Valid minor booking with guardian details & privacy consent succeeds
    const validMinorBookRes = await fetch(`${srv.baseUrl}/api/public/bookings`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${minorToken}`},
      body: JSON.stringify({
        category: 'Career Guidance',
        counsellor_id: counsellorRow.id,
        availability_id: slotId,
        appointment_date: futureDate,
        appointment_time: '10:00',
        mode: 'Online',
        client_name: 'Ama Serwaa Minor',
        client_role: 'Student',
        is_minor: true,
        guardian_consent_given: true,
        guardian_name: 'Kofi Serwaa',
        guardian_phone: '0244001122',
        privacy_consent_accepted: true,
        contact_phone: '0244998877',
        contact_email: 'minor.student@edutrust.example',
        topic_summary: 'SHS Science & TVET track choice.',
      }),
    });
    assert.equal(validMinorBookRes.status, 201);
    const bookingRef = ((await validMinorBookRes.json()) as {booking_ref: string}).booking_ref;

    const counsellorBookingsBefore = (await (
      await fetch(`${srv.baseUrl}/api/counsellor/bookings`, {
        headers: {Authorization: `Bearer ${counsellorToken}`},
      })
    ).json()) as {bookings: Array<{id: number; booking_ref: string; guardian_verified: number}>};
    const minorBookingRow = counsellorBookingsBefore.bookings.find((b) => b.booking_ref === bookingRef)!;
    assert.ok(minorBookingRow);
    assert.equal(minorBookingRow.guardian_verified, 0);

    // Both counsellor & admin are blocked from confirming/completing minor booking before guardian_verified = true
    const counsellorPrematureConfirm = await fetch(`${srv.baseUrl}/api/counsellor/bookings/${minorBookingRow.id}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${counsellorToken}`},
      body: JSON.stringify({status: 'Confirmed'}),
    });
    assert.equal(counsellorPrematureConfirm.status, 400);

    const adminPrematureConfirm = await fetch(`${srv.baseUrl}/api/admin/bookings/${minorBookingRow.id}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({status: 'Confirmed'}),
    });
    assert.equal(adminPrematureConfirm.status, 400);

    // Counsellor verifies guardian consent, sets safeguarding flag + confidential notes, and confirms
    const counsellorConfirm = await fetch(`${srv.baseUrl}/api/counsellor/bookings/${minorBookingRow.id}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${counsellorToken}`},
      body: JSON.stringify({
        status: 'Confirmed',
        guardian_verified: true,
        guardian_verification_method: 'Guardian Telephone Callback',
        guardian_verification_notes: 'Confirmed by telephone callback with father Kofi Serwaa.',
        safeguarding_flag: true,
        safeguarding_notes: 'Confidential safeguarding escalation note — DSL notified.',
        private_notes: 'Confidential clinical session preparation note.',
        counsellor_response: 'Session confirmed after guardian verification.',
      }),
    });
    assert.equal(counsellorConfirm.status, 200);

    // Admin oversight, public lookup, student state, and personal data export MUST NOT leak private_notes or safeguarding_notes
    const adminBookingsRes = (await (
      await fetch(`${srv.baseUrl}/api/admin/bookings`, {headers: {Authorization: `Bearer ${adminToken}`}})
    ).json()) as {bookings: Array<Record<string, unknown>>};
    const adminRow = adminBookingsRes.bookings.find((b) => b.booking_ref === bookingRef)!;
    assert.ok(adminRow);
    assert.equal(adminRow.guardian_verified, 1);
    assert.equal(adminRow.safeguarding_flag, 1);
    assert.equal('private_notes' in adminRow, false);
    assert.equal('safeguarding_notes' in adminRow, false);

    const lookupRes = (await (
      await fetch(`${srv.baseUrl}/api/public/bookings/lookup`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({booking_ref: bookingRef, contact_verify: '0244998877'}),
      })
    ).json()) as {booking: Record<string, unknown>};
    assert.equal('private_notes' in lookupRes.booking, false);
    assert.equal('safeguarding_notes' in lookupRes.booking, false);

    const studentStateRes = (await (
      await fetch(`${srv.baseUrl}/api/public/student/counselling/state`, {
        headers: {Authorization: `Bearer ${minorToken}`},
      })
    ).json()) as {appointments: Array<Record<string, unknown>>};
    const studentAppt = studentStateRes.appointments.find((a) => a.booking_ref === bookingRef)!;
    assert.equal(studentAppt.guardian_verified, 1);
    assert.equal('private_notes' in studentAppt, false);
    assert.equal('safeguarding_notes' in studentAppt, false);

    // --- C. Act 843 Portable Personal Data Export ---
    const exportRes = await fetch(`${srv.baseUrl}/api/auth/export-data`, {
      headers: {Authorization: `Bearer ${minorToken}`},
    });
    assert.equal(exportRes.status, 200);
    const exportText = await exportRes.text();
    const exportJson = JSON.parse(exportText) as {
      account: Record<string, unknown>;
      privacyConsents: unknown[];
      counsellingBookings: Array<Record<string, unknown>>;
    };
    assert.equal(exportJson.account.email, 'minor.student@edutrust.example');
    assert.ok(exportJson.privacyConsents.length >= 3);
    assert.equal(exportJson.counsellingBookings.length, 1);
    assert.ok(!exportText.includes('password_hash'));
    assert.ok(!exportText.includes('mfa_secret'));
    assert.ok(!exportText.includes('mfa_pending_secret'));
    assert.ok(!exportText.includes('reset_token_hash'));
    assert.ok(!exportText.includes('Confidential safeguarding escalation note'));
    assert.ok(!exportText.includes('Confidential clinical session preparation note'));

    // --- D. Fail-Closed Teacher School Isolation ---
    const schoolRows = inspectDb
      .prepare('SELECT id, name FROM schools WHERE is_archived = 0 ORDER BY id ASC LIMIT 2')
      .all() as Array<{id: number; name: string}>;
    assert.equal(schoolRows.length, 2);
    const schoolA = schoolRows[0];
    const schoolB = schoolRows[1];

    // Create unassigned teacher + Teacher A (School A) + Teacher B (School B)
    await fetch(`${srv.baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({
        email: 'teacher.unassigned@edutrust.example',
        full_name: 'Unassigned Teacher',
        password: 'TeacherPass!123',
        role: 'teacher',
      }),
    });
    await fetch(`${srv.baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({
        email: 'teacher.a@edutrust.example',
        full_name: 'Teacher Alpha',
        password: 'TeacherPass!123',
        role: 'teacher',
        assigned_school_id: schoolA.id,
      }),
    });
    await fetch(`${srv.baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({
        email: 'teacher.b@edutrust.example',
        full_name: 'Teacher Beta',
        password: 'TeacherPass!123',
        role: 'teacher',
        assigned_school_id: schoolB.id,
      }),
    });

    const loginUser = async (email: string, password: string) => {
      const r = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email, password}),
      });
      assert.equal(r.status, 200);
      return ((await r.json()) as {sessionToken: string}).sessionToken;
    };

    const unassignedToken = await loginUser('teacher.unassigned@edutrust.example', 'TeacherPass!123');
    const teacherAToken = await loginUser('teacher.a@edutrust.example', 'TeacherPass!123');
    const teacherBToken = await loginUser('teacher.b@edutrust.example', 'TeacherPass!123');

    // Unassigned teacher fails closed across dashboard, candidates, export, and uploads
    const unassignedDash = (await (
      await fetch(`${srv.baseUrl}/api/admin/dashboard`, {headers: {Authorization: `Bearer ${unassignedToken}`}})
    ).json()) as {stats: {totalCandidates: number}; teacherScope: {candidate_access_enabled: boolean}};
    assert.equal(unassignedDash.stats.totalCandidates, 0);
    assert.equal(unassignedDash.teacherScope.candidate_access_enabled, false);

    assert.equal(
      (await fetch(`${srv.baseUrl}/api/admin/candidates`, {headers: {Authorization: `Bearer ${unassignedToken}`}})).status,
      403
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/candidates`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${unassignedToken}`},
          body: JSON.stringify({
            candidate_code: 'UNASS-001',
            full_name: 'Blocked Student',
            region: 'Greater Accra',
            exam_year: 2026,
          }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/export/candidates.csv`, {
          headers: {Authorization: `Bearer ${unassignedToken}`},
        })
      ).status,
      403
    );
    assert.equal(
      (await fetch(`${srv.baseUrl}/api/admin/uploads`, {headers: {Authorization: `Bearer ${unassignedToken}`}})).status,
      403
    );

    // Unassigned teacher cannot upload valid PNG
    const validPng = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const makePngForm = (schoolId?: number) => {
      const fd = new FormData();
      fd.append('file', new Blob([validPng], {type: 'image/png'}), 'doc.png');
      if (schoolId !== undefined) fd.append('school_id', String(schoolId));
      return fd;
    };
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/upload`, {
          method: 'POST',
          headers: {Authorization: `Bearer ${unassignedToken}`},
          body: makePngForm(),
        })
      ).status,
      403
    );

    // Teacher B creates candidate in School B; Teacher A creates candidate in School A
    const candBRes = await fetch(`${srv.baseUrl}/api/admin/candidates`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${teacherBToken}`},
      body: JSON.stringify({
        candidate_code: 'SCHB-001',
        full_name: 'School B Candidate',
        region: 'Ashanti',
        exam_year: 2026,
        preferred_school_id: schoolB.id,
      }),
    });
    assert.equal(candBRes.status, 201);
    const candBId = ((await candBRes.json()) as {id: number}).id;

    // Teacher A cannot create candidate for School B
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/candidates`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${teacherAToken}`},
          body: JSON.stringify({
            candidate_code: 'SCHA-CROSS',
            full_name: 'Cross School Attempt',
            region: 'Greater Accra',
            exam_year: 2026,
            preferred_school_id: schoolB.id,
          }),
        })
      ).status,
      403
    );

    const candARes = await fetch(`${srv.baseUrl}/api/admin/candidates`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${teacherAToken}`},
      body: JSON.stringify({
        candidate_code: 'SCHA-001',
        full_name: 'School A Candidate',
        region: 'Greater Accra',
        exam_year: 2026,
      }),
    });
    assert.equal(candARes.status, 201);

    // Teacher A only sees School A in list + CSV export; blocked from reading/updating/deleting School B candidate
    const listA = (await (
      await fetch(`${srv.baseUrl}/api/admin/candidates`, {headers: {Authorization: `Bearer ${teacherAToken}`}})
    ).json()) as {candidates: Array<{candidate_code: string}>};
    assert.ok(listA.candidates.some((c) => c.candidate_code === 'SCHA-001'));
    assert.ok(!listA.candidates.some((c) => c.candidate_code === 'SCHB-001'));

    const csvA = await (
      await fetch(`${srv.baseUrl}/api/admin/export/candidates.csv`, {headers: {Authorization: `Bearer ${teacherAToken}`}})
    ).text();
    assert.ok(csvA.includes('SCHA-001'));
    assert.ok(!csvA.includes('SCHB-001'));

    assert.equal(
      (await fetch(`${srv.baseUrl}/api/admin/candidates/${candBId}`, {headers: {Authorization: `Bearer ${teacherAToken}`}})).status,
      403
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/candidates/${candBId}`, {
          method: 'PATCH',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${teacherAToken}`},
          body: JSON.stringify({full_name: 'Tampered'}),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/candidates/${candBId}`, {
          method: 'DELETE',
          headers: {Authorization: `Bearer ${teacherAToken}`},
        })
      ).status,
      403
    );

    // Upload isolation: Teacher A blocked uploading for School B, allowed for School A, and /uploads excludes School B files
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/upload`, {
          method: 'POST',
          headers: {Authorization: `Bearer ${teacherAToken}`},
          body: makePngForm(schoolB.id),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/upload`, {
          method: 'POST',
          headers: {Authorization: `Bearer ${teacherBToken}`},
          body: makePngForm(schoolB.id),
        })
      ).status,
      201
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/upload`, {
          method: 'POST',
          headers: {Authorization: `Bearer ${teacherAToken}`},
          body: makePngForm(),
        })
      ).status,
      201
    );
    const uploadsA = (await (
      await fetch(`${srv.baseUrl}/api/admin/uploads`, {headers: {Authorization: `Bearer ${teacherAToken}`}})
    ).json()) as {documents: Array<{school_id: number | null}>};
    assert.ok(uploadsA.documents.length >= 1);
    assert.ok(uploadsA.documents.every((d) => d.school_id === schoolA.id));

    // --- E. Act 843 Privacy Requests & Data Retention Cleanup ---
    // Minor privacy request without guardian details rejected
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/privacy-requests`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${minorToken}`},
          body: JSON.stringify({
            request_type: 'Access / Export',
            details: 'Requesting copy of student placement profile records.',
            is_minor_subject: true,
          }),
        })
      ).status,
      400
    );

    const privReqRes = await fetch(`${srv.baseUrl}/api/public/privacy-requests`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${minorToken}`},
      body: JSON.stringify({
        request_type: 'Rectification',
        details: 'Please update region preference on student profile record.',
        is_minor_subject: true,
        guardian_name: 'Kofi Serwaa',
        guardian_contact: '0244001122',
      }),
    });
    assert.equal(privReqRes.status, 201);
    const privReqJson = (await privReqRes.json()) as {request_code: string; due_date: string; status: string};
    assert.equal(privReqJson.status, 'Received');
    assert.match(privReqJson.due_date, /^\d{4}-\d{2}-\d{2}$/);

    const myPrivReqs = (await (
      await fetch(`${srv.baseUrl}/api/public/privacy-requests/mine`, {
        headers: {Authorization: `Bearer ${minorToken}`},
      })
    ).json()) as {requests: Array<{id: number; request_code: string}>};
    const loggedPrivReq = myPrivReqs.requests.find((r) => r.request_code === privReqJson.request_code)!;
    assert.ok(loggedPrivReq);

    const adminPrivOverview = (await (
      await fetch(`${srv.baseUrl}/api/admin/privacy`, {headers: {Authorization: `Bearer ${adminToken}`}})
    ).json()) as {
      privacyRequests: Array<{request_code: string}>;
      summary: {registeredMinorsCount: number; safeguardingFlaggedCount: number};
    };
    assert.ok(adminPrivOverview.privacyRequests.some((r) => r.request_code === privReqJson.request_code));
    assert.ok(adminPrivOverview.summary.registeredMinorsCount >= 1);
    assert.ok(adminPrivOverview.summary.safeguardingFlaggedCount >= 1);

    const updatePrivReq = await fetch(`${srv.baseUrl}/api/admin/privacy/requests/${loggedPrivReq.id}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({status: 'Completed', resolution_notes: 'Rectification confirmed with guardian.'}),
    });
    assert.equal(updatePrivReq.status, 200);

    // Seed retention test records (>90d guest checklist, expired session, expired reset token, >90d ad visitor hash, >365d regular & safeguarding support tickets)
    const oldGuestKey = `guest-${crypto.randomBytes(16).toString('hex')}`;
    inspectDb
      .prepare(
        `INSERT INTO checklist_progress (session_key, user_id, checked_items_json, updated_at)
         VALUES (?, NULL, '[]', datetime('now', '-120 days'))`
      )
      .run(oldGuestKey);
    inspectDb
      .prepare(
        `INSERT INTO sessions (token_hash, user_id, expires_at)
         VALUES ('expired_test_hash_12345', ?, datetime('now', '-5 days'))`
      )
      .run(minorData.user.id);
    inspectDb
      .prepare(
        `UPDATE users SET reset_token_hash = 'expired_reset_hash_123', reset_expires_at = datetime('now', '-2 days')
         WHERE id = ?`
      )
      .run(minorData.user.id);

    const advRetId = Number(
      inspectDb
        .prepare(
          `INSERT INTO advertisers (organization_name, category, contact_name, contact_email, is_verified, is_test_data)
           VALUES ('Retention Test Books', 'Publishers', 'Ama Boateng', 'ama@retentiontest.gh', 1, 0)`
        )
        .run().lastInsertRowid
    );
    const adRetId = Number(
      inspectDb
        .prepare(
          `INSERT INTO advertisements (advertiser_id, advertiser_name, title, description, format, category, placement, destination_url, start_date, end_date, fee_ghs, approval_status, is_archived, is_test_data)
           VALUES (?, 'Retention Test Books', 'Retention Aggregate Ad', 'Testing visitor hash scrubbing.', 'Educational Banner', 'Publishers', 'Dashboard', 'https://example.com', '2024-01-01', '2099-12-31', 100, 'Approved', 0, 0)`
        )
        .run(advRetId).lastInsertRowid
    );
    inspectDb
      .prepare(
        `INSERT INTO ad_events (advertisement_id, event_type, placement, visitor_hash, is_test_data, created_at)
         VALUES (?, 'impression', 'Dashboard', 'stale_visitor_hash_abc', 0, datetime('now', '-120 days'))`
      )
      .run(adRetId);

    inspectDb
      .prepare(
        `INSERT INTO support_requests (ticket_code, category, sender_name, sender_email, sender_phone, subject, message, status, updated_at)
         VALUES ('TKT-RET-REG', 'General Help', 'John Regular', 'john@example.com', '0244111222', 'Old Resolved Query', 'Old resolved inquiry message.', 'Resolved', datetime('now', '-400 days'))`
      )
      .run();
    inspectDb
      .prepare(
        `INSERT INTO support_requests (ticket_code, category, sender_name, sender_email, sender_phone, subject, message, status, updated_at)
         VALUES ('TKT-RET-SAFE', 'Complaint / Safeguarding', 'Protected Reporter', 'safe@example.com', '0244333444', 'Old Safeguarding Report', 'Must never be anonymized prematurely.', 'Resolved', datetime('now', '-400 days'))`
      )
      .run();

    // Dry-run preview reports exact counts without mutating
    const dryRunRes = (await (
      await fetch(`${srv.baseUrl}/api/admin/privacy/retention/run`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
        body: JSON.stringify({dryRun: true}),
      })
    ).json()) as {dryRun: boolean; counts: Record<string, number>};
    assert.equal(dryRunRes.dryRun, true);
    assert.ok(dryRunRes.counts.expiredSessions >= 1);
    assert.ok(dryRunRes.counts.expiredResetTokens >= 1);
    assert.ok(dryRunRes.counts.staleGuestChecklists >= 1);
    assert.ok(dryRunRes.counts.scrubbedAdVisitorHashes >= 1);
    assert.ok(dryRunRes.counts.anonymizedClosedSupport >= 1);
    assert.ok(inspectDb.prepare('SELECT id FROM checklist_progress WHERE session_key = ?').get(oldGuestKey));

    // Execute retention cleanup
    const execRunRes = (await (
      await fetch(`${srv.baseUrl}/api/admin/privacy/retention/run`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
        body: JSON.stringify({dryRun: false}),
      })
    ).json()) as {dryRun: boolean; counts: Record<string, number>};
    assert.equal(execRunRes.dryRun, false);

    assert.equal(inspectDb.prepare('SELECT id FROM checklist_progress WHERE session_key = ?').get(oldGuestKey), undefined);
    assert.equal(
      inspectDb.prepare("SELECT id FROM sessions WHERE token_hash = 'expired_test_hash_12345'").get(),
      undefined
    );
    const minorUserPostRet = inspectDb
      .prepare('SELECT reset_token_hash FROM users WHERE id = ?')
      .get(minorData.user.id) as {reset_token_hash: string | null};
    assert.equal(minorUserPostRet.reset_token_hash, null);

    // Aggregate ad_events count preserved; visitor_hash scrubbed
    const adEvPost = inspectDb
      .prepare('SELECT visitor_hash FROM ad_events WHERE advertisement_id = ?')
      .get(adRetId) as {visitor_hash: string};
    assert.equal(adEvPost.visitor_hash, 'scrubbed');

    // Regular old resolved support anonymized; safeguarding ticket preserved intact; 215 schools intact
    const regSuppPost = inspectDb
      .prepare("SELECT sender_name, sender_email, sender_phone FROM support_requests WHERE ticket_code = 'TKT-RET-REG'")
      .get() as {sender_name: string; sender_email: string; sender_phone: string};
    assert.equal(regSuppPost.sender_name, 'Archived Submitter');
    assert.equal(regSuppPost.sender_email, 'archived@redacted.local');
    assert.equal(regSuppPost.sender_phone, '');

    const safeSuppPost = inspectDb
      .prepare("SELECT sender_name, sender_email FROM support_requests WHERE ticket_code = 'TKT-RET-SAFE'")
      .get() as {sender_name: string; sender_email: string};
    assert.equal(safeSuppPost.sender_name, 'Protected Reporter');
    assert.equal(safeSuppPost.sender_email, 'safe@example.com');

    const schoolCountPost = (inspectDb.prepare('SELECT COUNT(*) AS cnt FROM schools').get() as {cnt: number}).cnt;
    assert.equal(schoolCountPost, 215);

    inspectDb.close();
  } finally {
    await srv.stop();
  }
});

test('4. Phase 2.5 Deep Security, Minor Safeguarding, Consent Withdrawal, Privacy Verification, CSRF & Private Upload Access Control', async () => {
  const dir = makeTempDir('edutrust-sec-phase2_5-');
  const dbPath = copyLiveDbToTempDir(dir);
  const bootstrapToken = 'BootstrapInstallToken_Phase25_Min32Chars_9876543';
  const mfaKey = 'MfaMasterKey_Phase25_Min32Chars_1234567890abcdef';

  const srv = await startIsolatedServer({
    tempDir: dir,
    dbPath,
    nodeEnv: 'production',
    bootstrapToken,
    mfaEncryptionKey: mfaKey,
  });

  try {
    // Bootstrap Super Admin
    const bootRes = await fetch(`${srv.baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        bootstrapToken,
        email: 'p25.admin@edutrust.example',
        full_name: 'Phase 2.5 Admin',
        password: 'Phase25AdminPassword!99',
      }),
    });
    assert.equal(bootRes.status, 201);
    const adminToken = ((await bootRes.json()) as {sessionToken: string}).sessionToken;

    // Register a minor account & an adult account
    const minorReg = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'p25.minor@edutrust.example',
        full_name: 'Kwaku Minor',
        password: 'MinorPassword!123',
        privacyConsentAccepted: true,
        ageBracket: 'under_18',
        guardianConsentGiven: true,
        guardianName: 'Abena Mensah',
        guardianContact: '0244556677',
        guardianRelationship: 'Mother',
      }),
    });
    assert.equal(minorReg.status, 201);
    const minorToken = ((await minorReg.json()) as {sessionToken: string}).sessionToken;

    const adultReg = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        email: 'p25.adult@edutrust.example',
        full_name: 'Yaw Adult',
        password: 'AdultPassword!123',
        privacyConsentAccepted: true,
        ageBracket: '18_plus',
      }),
    });
    assert.equal(adultReg.status, 201);
    const adultToken = ((await adultReg.json()) as {sessionToken: string}).sessionToken;

    // --- A. Post-registration age/guardian profile lock ---
    const tamperProfileRes = await fetch(`${srv.baseUrl}/api/public/student/profile`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${minorToken}`},
      body: JSON.stringify({
        age_bracket: '18_plus',
        is_minor: false,
        guardian_name: 'Forged Self',
        preferred_region: 'Greater Accra',
      }),
    });
    assert.equal(tamperProfileRes.status, 403);

    // --- B. Setup approved counsellor & 2 future availability slots ---
    const cUserRes = await fetch(`${srv.baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({
        email: 'counsellor.p25@edutrust.example',
        full_name: 'Counselor P25',
        password: 'CounsellorPassword!123',
        role: 'counsellor',
      }),
    });
    assert.equal(cUserRes.status, 201);
    const cUserId = ((await cUserRes.json()) as {id: number}).id;

    const inspectDb = new Database(dbPath);
    const cRow = inspectDb.prepare('SELECT id FROM counsellors WHERE user_id = ?').get(cUserId) as {id: number};
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/counsellors/${cRow.id}`, {
          method: 'PATCH',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
          body: JSON.stringify({status: 'Approved'}),
        })
      ).status,
      200
    );
    const cLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email: 'counsellor.p25@edutrust.example', password: 'CounsellorPassword!123'}),
    });
    assert.equal(cLogin.status, 200);
    const cToken = ((await cLogin.json()) as {sessionToken: string}).sessionToken;

    const slot1 = (await (
      await fetch(`${srv.baseUrl}/api/counsellor/availability`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${cToken}`},
        body: JSON.stringify({available_date: '2099-06-10', start_time: '09:00', end_time: '09:45', mode: 'Both'}),
      })
    ).json()) as {id: number};
    const slot2 = (await (
      await fetch(`${srv.baseUrl}/api/counsellor/availability`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${cToken}`},
        body: JSON.stringify({available_date: '2099-06-11', start_time: '11:00', end_time: '11:45', mode: 'Both'}),
      })
    ).json()) as {id: number};

    // --- C. Minor Booking Safeguards & Bypass Prevention ---
    // Minor account omitting is_minor with Parent/Guardian role -> 400
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/bookings`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${minorToken}`},
          body: JSON.stringify({
            category: 'Career Guidance',
            counsellor_id: cRow.id,
            availability_id: slot1.id,
            appointment_date: '2099-06-10',
            appointment_time: '09:00',
            mode: 'Online',
            client_name: 'Kwaku Minor',
            client_role: 'Parent/Guardian',
            privacy_consent_accepted: true,
            contact_phone: '0244888111',
          }),
        })
      ).status,
      400
    );

    // Unauthenticated guest omitting explicit boolean is_minor -> 400
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/bookings`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            category: 'Career Guidance',
            counsellor_id: cRow.id,
            availability_id: slot1.id,
            appointment_date: '2099-06-10',
            appointment_time: '09:00',
            mode: 'Online',
            client_name: 'Guest Caller',
            client_role: 'Student',
            privacy_consent_accepted: true,
            contact_phone: '0244888111',
          }),
        })
      ).status,
      400
    );

    // Parent/Guardian booking on behalf of a minor requires guardian consent & logs counselling_minor_guardian_consent
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/bookings`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            category: 'Career Guidance',
            counsellor_id: cRow.id,
            availability_id: slot2.id,
            appointment_date: '2099-06-11',
            appointment_time: '11:00',
            mode: 'Online',
            client_name: 'Parent Booking Without Guardian Info',
            client_role: 'Parent/Guardian',
            is_minor: true,
            guardian_consent_given: false,
            privacy_consent_accepted: true,
            contact_phone: '0244777000',
          }),
        })
      ).status,
      400
    );

    const parentMinorBook = await fetch(`${srv.baseUrl}/api/public/bookings`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        category: 'Career Guidance',
        counsellor_id: cRow.id,
        availability_id: slot2.id,
        appointment_date: '2099-06-11',
        appointment_time: '11:00',
        mode: 'Online',
        client_name: 'Child of Akua',
        client_role: 'Parent/Guardian',
        is_minor: true,
        guardian_consent_given: true,
        guardian_name: 'Akua Owusu',
        guardian_phone: '0244777000',
        privacy_consent_accepted: true,
        contact_phone: '0244777000',
        contact_email: 'akua.parent@edutrust.example',
      }),
    });
    assert.equal(parentMinorBook.status, 201);
    const parentConsentLog = inspectDb
      .prepare("SELECT consent_type, is_minor, guardian_name FROM privacy_consents WHERE subject_email = 'akua.parent@edutrust.example' AND consent_type = 'counselling_minor_guardian_consent'")
      .get() as {consent_type: string; is_minor: number; guardian_name: string} | undefined;
    assert.ok(parentConsentLog);
    assert.equal(parentConsentLog.is_minor, 1);
    assert.equal(parentConsentLog.guardian_name, 'Akua Owusu');

    // Valid minor booking on minorToken
    const minorBookRes = await fetch(`${srv.baseUrl}/api/public/bookings`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${minorToken}`},
      body: JSON.stringify({
        category: 'Subject Combination',
        counsellor_id: cRow.id,
        availability_id: slot1.id,
        appointment_date: '2099-06-10',
        appointment_time: '09:00',
        mode: 'Online',
        client_name: 'Kwaku Minor',
        client_role: 'Student',
        is_minor: true,
        guardian_consent_given: true,
        guardian_name: 'Abena Mensah',
        guardian_phone: '0244556677',
        privacy_consent_accepted: true,
        contact_phone: '0244990011',
        contact_email: 'p25.minor@edutrust.example',
      }),
    });
    assert.equal(minorBookRes.status, 201);
    const minorBookJson = (await minorBookRes.json()) as {booking_ref: string};
    const minorBookingDb = inspectDb
      .prepare('SELECT id FROM counselling_bookings WHERE booking_ref = ?')
      .get(minorBookJson.booking_ref) as {id: number};

    // Counsellor setting guardian_verified without allowlisted method fails 400
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/counsellor/bookings/${minorBookingDb.id}`, {
          method: 'PATCH',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${cToken}`},
          body: JSON.stringify({
            status: 'Confirmed',
            guardian_verified: true,
            guardian_verification_method: 'Unapproved Method',
          }),
        })
      ).status,
      400
    );

    // Counsellor setting guardian_verified WITH valid method succeeds & logs history
    const verifyOk = await fetch(`${srv.baseUrl}/api/counsellor/bookings/${minorBookingDb.id}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${cToken}`},
      body: JSON.stringify({
        status: 'Confirmed',
        guardian_verified: true,
        guardian_verification_method: 'Parent/Guardian Present on Call',
        guardian_verification_notes: 'Mother Abena Mensah confirmed on telephone call.',
      }),
    });
    assert.equal(verifyOk.status, 200);
    const verifiedHistory = inspectDb
      .prepare("SELECT action, reason FROM counselling_booking_history WHERE booking_id = ? AND action = 'GUARDIAN_VERIFIED'")
      .get(minorBookingDb.id) as {action: string; reason: string} | undefined;
    assert.ok(verifiedHistory);

    // Client reschedule via PATCH /bookings/:bookingRef cannot tamper with guardian fields
    const clientResched = await fetch(`${srv.baseUrl}/api/public/bookings/${minorBookJson.booking_ref}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        contact_verify: '0244990011',
        action: 'reschedule',
        availability_id: slot1.id,
        appointment_date: '2099-06-10',
        appointment_time: '09:00',
        mode: 'Telephone',
        is_minor: false,
        guardian_verified: true,
      }),
    });
    assert.equal(clientResched.status, 200);
    const postReschedRow = inspectDb
      .prepare('SELECT is_minor, status FROM counselling_bookings WHERE id = ?')
      .get(minorBookingDb.id) as {is_minor: number; status: string};
    assert.equal(postReschedRow.is_minor, 1);
    assert.equal(postReschedRow.status, 'Rescheduled');

    // --- D. Minor Guardian Consent Withdrawal Side-Effects ---
    // Self-granting minor_guardian_consent via PUT /consents is blocked 400
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/consents`, {
          method: 'PUT',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${minorToken}`},
          body: JSON.stringify({consent_type: 'minor_guardian_consent', granted: true}),
        })
      ).status,
      400
    );

    // Withdrawing minor_guardian_consent succeeds and resets active minor booking verification & status
    const withdrawGuardianRes = await fetch(`${srv.baseUrl}/api/auth/consents`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${minorToken}`},
      body: JSON.stringify({consent_type: 'minor_guardian_consent', granted: false}),
    });
    assert.equal(withdrawGuardianRes.status, 200);

    const postWithdrawBooking = inspectDb
      .prepare('SELECT status, guardian_consent_given, guardian_verified, guardian_verification_method FROM counselling_bookings WHERE id = ?')
      .get(minorBookingDb.id) as {
        status: string;
        guardian_consent_given: number;
        guardian_verified: number;
        guardian_verification_method: string;
      };
    assert.equal(postWithdrawBooking.status, 'Pending');
    assert.equal(postWithdrawBooking.guardian_consent_given, 0);
    assert.equal(postWithdrawBooking.guardian_verified, 0);
    assert.equal(postWithdrawBooking.guardian_verification_method, '');
    assert.ok(
      inspectDb
        .prepare("SELECT action FROM counselling_booking_history WHERE booking_id = ? AND action = 'GUARDIAN_CONSENT_WITHDRAWN'")
        .get(minorBookingDb.id)
    );

    // --- E. Privacy Request Anti-Spoofing & Identity Verification Gate ---
    // Signed-in adult cannot submit under someone else's email
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/privacy-requests`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adultToken}`},
          body: JSON.stringify({
            requester_email: 'p25.minor@edutrust.example',
            request_type: 'Consent Withdrawal',
            details: 'Attempting to withdraw another user consent.',
          }),
        })
      ).status,
      403
    );

    // Unauthenticated Consent Withdrawal logs unverified request and does NOT immediately mutate privacy_consents
    const unauthWithdrawReq = await fetch(`${srv.baseUrl}/api/public/privacy-requests`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        requester_name: 'Unauth Visitor',
        requester_email: 'unauth.dsr@edutrust.example',
        request_type: 'Consent Withdrawal',
        details: 'Requesting withdrawal of marketing and optional communications.',
      }),
    });
    assert.equal(unauthWithdrawReq.status, 201);
    const unauthPrivJson = (await unauthWithdrawReq.json()) as {request_code: string; identity_verified: boolean};
    assert.equal(unauthPrivJson.identity_verified, false);
    assert.equal(
      inspectDb
        .prepare("SELECT id FROM privacy_consents WHERE subject_email = 'unauth.dsr@edutrust.example' AND consent_type = 'formal_consent_withdrawal_request'")
        .get(),
      undefined
    );

    // Duplicate open request of same type for same email -> 409
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/public/privacy-requests`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            requester_name: 'Unauth Visitor',
            requester_email: 'unauth.dsr@edutrust.example',
            request_type: 'Consent Withdrawal',
            details: 'Duplicate request submission test.',
          }),
        })
      ).status,
      409
    );

    const unauthPrivRow = inspectDb
      .prepare('SELECT id FROM privacy_requests WHERE request_code = ?')
      .get(unauthPrivJson.request_code) as {id: number};

    // Admin blocked from marking unverified request Completed without identity_verified: true + >=10 char notes
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/privacy/requests/${unauthPrivRow.id}`, {
          method: 'PATCH',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
          body: JSON.stringify({status: 'Completed', resolution_notes: 'Looks fine'}),
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/privacy/requests/${unauthPrivRow.id}`, {
          method: 'PATCH',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
          body: JSON.stringify({status: 'Completed', identity_verified: true, resolution_notes: 'Short'}),
        })
      ).status,
      400
    );

    // Completing WITH explicit verification succeeds, logs audit event, and appends privacy_consents entry
    const completeWithVerify = await fetch(`${srv.baseUrl}/api/admin/privacy/requests/${unauthPrivRow.id}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({
        status: 'Completed',
        identity_verified: true,
        resolution_notes: 'Verified caller via registered telephone number and reference confirmation.',
      }),
    });
    assert.equal(completeWithVerify.status, 200);
    assert.ok(
      inspectDb
        .prepare("SELECT id FROM privacy_consents WHERE subject_email = 'unauth.dsr@edutrust.example' AND consent_type = 'formal_consent_withdrawal_request'")
        .get()
    );
    assert.ok(
      inspectDb
        .prepare("SELECT id FROM activity_logs WHERE action = 'PRIVACY_REQUEST_IDENTITY_VERIFIED' AND target_id = ?")
        .get(unauthPrivJson.request_code)
    );

    // --- F. Cookie-Auth CSRF Protection ---
    const adultCookieLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email: 'p25.adult@edutrust.example', password: 'AdultPassword!123'}),
    });
    assert.equal(adultCookieLogin.status, 200);
    const setCookieHeader = adultCookieLogin.headers.get('set-cookie') || '';
    const sessionCookieMatch = setCookieHeader.match(/shs_session=([^;]+)/);
    assert.ok(sessionCookieMatch, 'Expected shs_session cookie on login');
    const cookieHeader = `shs_session=${sessionCookieMatch[1]}`;

    // Pure cookie mutation WITHOUT Origin/Referer or X-Requested-With -> 403
    const csrfBlockedRes = await fetch(`${srv.baseUrl}/api/auth/consents`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json', Cookie: cookieHeader},
      body: JSON.stringify({consent_type: 'notifications_admissions', granted: false}),
    });
    assert.equal(csrfBlockedRes.status, 403);

    // Cookie mutation WITH X-Requested-With header succeeds -> 200
    const csrfAllowedRes = await fetch(`${srv.baseUrl}/api/auth/consents`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json', Cookie: cookieHeader, 'X-Requested-With': 'EduTrustApp'},
      body: JSON.stringify({consent_type: 'notifications_admissions', granted: false}),
    });
    assert.equal(csrfAllowedRes.status, 200);

    // --- G. Private Upload Authorization & School Scoping ---
    const schoolRows = inspectDb
      .prepare('SELECT id FROM schools WHERE is_archived = 0 ORDER BY id ASC LIMIT 2')
      .all() as Array<{id: number}>;
    const schoolAId = schoolRows[0].id;
    const schoolBId = schoolRows[1].id;

    await fetch(`${srv.baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({
        email: 'p25.teachera@edutrust.example',
        full_name: 'Teacher A P25',
        password: 'TeacherPassword!123',
        role: 'teacher',
        assigned_school_id: schoolAId,
      }),
    });
    await fetch(`${srv.baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`},
      body: JSON.stringify({
        email: 'p25.teacherb@edutrust.example',
        full_name: 'Teacher B P25',
        password: 'TeacherPassword!123',
        role: 'teacher',
        assigned_school_id: schoolBId,
      }),
    });
    const loginToken = async (email: string, password: string) => {
      const r = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email, password}),
      });
      return ((await r.json()) as {sessionToken: string}).sessionToken;
    };
    const tAToken = await loginToken('p25.teachera@edutrust.example', 'TeacherPassword!123');
    const tBToken = await loginToken('p25.teacherb@edutrust.example', 'TeacherPassword!123');

    const validPng = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const privFd = new FormData();
    privFd.append('file', new Blob([validPng], {type: 'image/png'}), 'student-roster.png');
    privFd.append('category', 'General Document');

    const uploadPrivRes = await fetch(`${srv.baseUrl}/api/admin/upload`, {
      method: 'POST',
      headers: {Authorization: `Bearer ${tAToken}`},
      body: privFd,
    });
    assert.equal(uploadPrivRes.status, 201);
    const uploadPrivJson = (await uploadPrivRes.json()) as {id: number; url: string};

    // Unauthenticated & cross-school access blocked on BOTH /uploads/:file and /api/admin/uploads/:id/file
    assert.equal((await fetch(`${srv.baseUrl}${uploadPrivJson.url}`)).status, 401);
    assert.equal(
      (
        await fetch(`${srv.baseUrl}${uploadPrivJson.url}`, {
          headers: {Authorization: `Bearer ${tBToken}`},
        })
      ).status,
      403
    );
    assert.equal((await fetch(`${srv.baseUrl}/api/admin/uploads/${uploadPrivJson.id}/file`)).status, 401);
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/uploads/${uploadPrivJson.id}/file`, {
          headers: {Authorization: `Bearer ${tBToken}`},
        })
      ).status,
      403
    );

    // Same-school teacher & admin succeed
    assert.equal(
      (
        await fetch(`${srv.baseUrl}${uploadPrivJson.url}`, {
          headers: {Authorization: `Bearer ${tAToken}`},
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/uploads/${uploadPrivJson.id}/file`, {
          headers: {Authorization: `Bearer ${adminToken}`},
        })
      ).status,
      200
    );

    // Public asset category (Institution Logo) remains publicly fetchable
    const pubFd = new FormData();
    pubFd.append('file', new Blob([validPng], {type: 'image/png'}), 'school-logo.png');
    pubFd.append('category', 'Institution Logo');
    const uploadPubRes = await fetch(`${srv.baseUrl}/api/admin/upload`, {
      method: 'POST',
      headers: {Authorization: `Bearer ${adminToken}`},
      body: pubFd,
    });
    assert.equal(uploadPubRes.status, 201);
    const uploadPubJson = (await uploadPubRes.json()) as {id: number; url: string};
    assert.equal((await fetch(`${srv.baseUrl}${uploadPubJson.url}`)).status, 200);

    inspectDb.close();
  } finally {
    await srv.stop();
  }
});


