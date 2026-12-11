import 'dotenv/config';
import readline from 'node:readline';
import {closeDb, checkpointDb, getDb} from '../db.ts';
import {hashPassword, logActivity} from '../security.ts';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const nonTtyLineQueue: string[] = [];
const nonTtyWaiters: Array<(line: string) => void> = [];
let nonTtyClosed = false;
let nonTtyInitialized = false;

function initNonTtyReader() {
  if (nonTtyInitialized) return;
  nonTtyInitialized = true;
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });
  rl.on('line', (line) => {
    const waiter = nonTtyWaiters.shift();
    if (waiter) {
      waiter(line);
    } else {
      nonTtyLineQueue.push(line);
    }
  });
  rl.on('close', () => {
    nonTtyClosed = true;
    while (nonTtyWaiters.length > 0) {
      const waiter = nonTtyWaiters.shift();
      waiter?.('');
    }
  });
}

function readNextNonTtyLine(): Promise<string> {
  initNonTtyReader();
  if (nonTtyLineQueue.length > 0) {
    return Promise.resolve(nonTtyLineQueue.shift() ?? '');
  }
  if (nonTtyClosed) {
    return Promise.resolve('');
  }
  return new Promise((resolve) => {
    nonTtyWaiters.push(resolve);
  });
}

function askLine(promptText: string): Promise<string> {
  if (!process.stdin.isTTY) {
    process.stdout.write(promptText);
    return readNextNonTtyLine();
  }
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(promptText, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

function askHidden(promptText: string): Promise<string> {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    if (!stdin.isTTY) {
      askLine(promptText).then(resolve);
      return;
    }

    stdout.write(promptText);
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';
    const onData = (ch: string) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.removeListener('data', onData);
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        stdout.write('\n');
        resolve(value);
        return;
      }
      if (ch === '\u0003') {
        stdin.removeListener('data', onData);
        stdin.setRawMode(Boolean(wasRaw));
        stdout.write('\nCancelled.\n');
        process.exit(130);
      }
      if (ch === '\u007f' || ch === '\b') {
        if (value.length > 0) {
          value = value.slice(0, -1);
          stdout.write('\b \b');
        }
        return;
      }
      value += ch;
      stdout.write('*');
    };

    stdin.on('data', onData);
  });
}

async function main() {
  const db = getDb();
  try {
    const existingAdmin = db
      .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin')")
      .get() as {cnt: number};
    const lockFlag = db
      .prepare("SELECT value FROM app_settings WHERE key = 'initial_admin_bootstrapped'")
      .get() as {value: string} | undefined;

    if (existingAdmin.cnt > 0 || lockFlag?.value === '1') {
      console.error(
        'Refused: An administrator account already exists (or initial provisioning has already completed). Use an existing administrator account to manage staff roles.'
      );
      process.exitCode = 1;
      return;
    }

    console.log('EduTrust Ghana — Secure First-Time Super Administrator Provisioning');
    console.log('-------------------------------------------------------------------');

    const fullName = (await askLine('Full name (min 2 chars): ')).trim();
    if (fullName.length < 2 || fullName.length > 120) {
      console.error('Error: Full name must be between 2 and 120 characters.');
      process.exitCode = 1;
      return;
    }

    const email = (await askLine('Administrator email: ')).trim().toLowerCase();
    if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
      console.error('Error: Valid email address is required.');
      process.exitCode = 1;
      return;
    }

    const password = await askHidden('Password (min 10 chars): ');
    if (password.trim().length < 10 || password.length > 128) {
      console.error('Error: Password must be between 10 and 128 characters.');
      process.exitCode = 1;
      return;
    }
    if (password.trim().toLowerCase() === email) {
      console.error('Error: Password must not match your email address.');
      process.exitCode = 1;
      return;
    }

    const confirm = await askHidden('Confirm password: ');
    if (password !== confirm) {
      console.error('Error: Passwords do not match.');
      process.exitCode = 1;
      return;
    }

    const passwordHash = hashPassword(password);

    const createTx = db.transaction(() => {
      const recheckAdmin = db
        .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin')")
        .get() as {cnt: number};
      const recheckFlag = db
        .prepare("SELECT value FROM app_settings WHERE key = 'initial_admin_bootstrapped'")
        .get() as {value: string} | undefined;

      if (recheckAdmin.cnt > 0 || recheckFlag?.value === '1') {
        throw new Error('ADMIN_EXISTS');
      }

      const duplicate = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as {id: number} | undefined;
      if (duplicate) {
        throw new Error('EMAIL_EXISTS');
      }

      const info = db
        .prepare(
          `INSERT INTO users (email, full_name, password_hash, role, is_active)
           VALUES (?, ?, ?, 'super_admin', 1)`
        )
        .run(email, fullName, passwordHash);

      const userId = Number(info.lastInsertRowid);
      db.prepare(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ('initial_admin_bootstrapped', '1', datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
      ).run();

      logActivity(db, {
        actorUserId: userId,
        actorEmail: email,
        actorRole: 'super_admin',
        action: 'ADMIN_BOOTSTRAP_CLI',
        targetType: 'user',
        targetId: userId,
        details: 'Initial super administrator created via secure CLI provisioning.',
        ipAddress: 'local-cli',
      });

      return userId;
    }).immediate;

    const createdId = createTx();
    checkpointDb(db);
    console.log(`Success: Super Administrator created (ID ${createdId}) for ${email}. Initial bootstrap is now permanently disabled.`);
  } catch (err) {
    if (err instanceof Error && err.message === 'ADMIN_EXISTS') {
      console.error('Refused: Administrator account already exists.');
    } else if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
      console.error('Refused: An account with that email address already exists.');
    } else {
      console.error('Failed to provision administrator:', err instanceof Error ? err.message : String(err));
    }
    process.exitCode = 1;
  } finally {
    closeDb();
  }
}

main();
