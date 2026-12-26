// Starts the real server and checks that a malformed address cannot take it down.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 38417;
// http.request sends the path exactly as written; fetch would tidy it up first.
const get = (path) => new Promise((resolve, reject) => {
  request({ host: '127.0.0.1', port: PORT, path }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject).end();
});

test('a malformed address gets a 400 and the server keeps running', async () => {
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: mkdtempSync(join(tmpdir(), 'pc-finder-')), CHECK_ON_START: 'false' };
  const child = spawn(process.execPath, ['server.js'], { env, stdio: 'ignore' });
  try {
    let up = false;
    for (let i = 0; i < 50 && !up; i++) {
      up = await get('/healthz').then((s) => s === 200, () => false);
      if (!up) await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(up, 'server did not start');
    assert.equal(await get('//?_eael=1'), 400);
    assert.equal(await get('/healthz'), 200);
    // Without the ?v= tag, visitors keep the old script for hours after an update.
    const html = await (await fetch(`http://127.0.0.1:${PORT}/`)).text();
    for (const file of ['app.js', 'styles.css', 'ght-variables.css']) {
      const tagged = html.match(new RegExp(`/${file}\\?v=[0-9a-f]{8}`))?.[0];
      assert.ok(tagged, `${file} has no version tag`);
      assert.equal(await get(tagged), 200);
    }
  } finally {
    child.kill();
  }
});
