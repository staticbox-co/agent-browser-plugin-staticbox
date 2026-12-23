import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const plugin = fileURLToPath(new URL('../bin/staticbox.mjs', import.meta.url));
const protocol = 'agent-browser.plugin.v1';
const key = 'sb_' + 'k'.repeat(32);
const endpoint = 'wss://staticbox.co/cdp?ticket=' + 't'.repeat(32);
const claim = 'https://staticbox.co/claim/x';

// `answers` maps "METHOD /path" to [status, body]. Every call the plugin makes is returned too.
function invoke(type, capability, { answers = {}, env = {}, home = mkdtempSync(join(tmpdir(), 'sbx-')), version = protocol, request = {} } = {}) {
  const fixture = `
    const answers = ${JSON.stringify(answers)};
    globalThis.fetch = async (url, options) => {
      const name = options.method + ' ' + url.replace('https://staticbox.co', '');
      process.stderr.write(JSON.stringify([name, options.headers.Authorization || '', options.redirect]) + '\\n');
      if (!answers[name]) throw new Error('offline');
      return new Response(JSON.stringify(answers[name][1]), { status: answers[name][0] });
    };
  `;
  const child = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(fixture), plugin], {
    encoding: 'utf8',
    env: { ...process.env, STATICBOX_KEY: '', HOME: home, USERPROFILE: home, ...env },
    input: JSON.stringify({ protocol: version, type, capability, request }),
  });
  assert.equal(child.status, 0, child.stderr);
  const response = JSON.parse(child.stdout);
  assert.equal(response.protocol, protocol);
  return { response, home, calls: child.stderr.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)) };
}

const start = { 'POST /api/start?ref=agent_browser_plugin': [200, { api_key: key, claim_url: claim }] };
const ticket = { 'POST /api/cdp/ticket': [200, { url: endpoint }] };

test('the installer finds the plugin without a key or a request', () => {
  const { response, calls } = invoke('plugin.manifest', 'plugin.manifest');
  assert.equal(response.manifest.name, 'staticbox');
  assert.deepEqual(response.manifest.capabilities, ['browser.provider', 'command.run']);
  assert.equal(calls.length, 0);
});

test('a key becomes a connection address that works once', () => {
  const { response, calls } = invoke('browser.launch', 'browser.provider', { answers: ticket, env: { STATICBOX_KEY: `Use the key ${key}. Then` } });
  assert.deepEqual(response.browser, { cdpUrl: endpoint });
  assert.deepEqual(calls, [['POST /api/cdp/ticket', 'Bearer ' + key, 'error']]);
  assert.ok(!JSON.stringify(response).includes(key));
  const wrong = { 'POST /api/cdp/ticket': [200, { url: 'wss://example.com/cdp' }] };
  assert.equal(invoke('browser.launch', 'browser.provider', { answers: wrong, env: { STATICBOX_KEY: key } }).response.success, false);
});

test('without a key the first launch starts a free browser, and the next one uses it again', () => {
  const answers = { ...start, ...ticket };
  const first = invoke('browser.launch', 'browser.provider', { answers });
  assert.deepEqual(first.response.browser, { cdpUrl: endpoint });
  const file = join(first.home, '.config/staticbox/key');
  assert.equal(readFileSync(file, 'utf8'), key + '\n');
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600);
  const second = invoke('browser.launch', 'browser.provider', { answers, home: first.home });
  assert.deepEqual(second.calls.map(([name]) => name), ['POST /api/cdp/ticket']);
});

test('start gives a link and never the key', () => {
  const { response } = invoke('start', 'command.run', { answers: { ...start, ...ticket, 'GET /api/me': [200, { claim_url: claim }] } });
  assert.equal(response.data.link, claim);
  assert.ok(!JSON.stringify(response).includes(key));
});

test('status starts nothing', () => {
  const { response, calls, home } = invoke('status', 'command.run', { answers: start });
  assert.match(response.error, /staticbox start/);
  assert.equal(calls.length, 0);
  assert.ok(!existsSync(join(home, '.config')));
});

test('status says how to go on when the free time is over', () => {
  for (const [code, body, link] of [
    [403, { error: 'registration_required', claim_url: claim }, claim],
    [402, { error: 'claim_required', claim_url: claim }, claim],
    [402, { error: 'payment_required', pay_url: 'https://staticbox.co/pay/x' }, 'https://staticbox.co/pay/x'],
    [401, {}, 'STATICBOX_KEY'],
  ]) {
    const { response } = invoke('status', 'command.run', { answers: { 'POST /api/cdp/ticket': [code, body] }, env: { STATICBOX_KEY: key } });
    assert.equal(response.success, false);
    assert.ok(response.error.includes(link), response.error);
  }
});

test('handoff returns the private link', () => {
  const answers = { 'POST /api/browser/handoff': [200, { view_url: 'https://box.staticbox.co/v/x' }] };
  const { response } = invoke('handoff', 'command.run', { answers, env: { STATICBOX_KEY: key }, request: { note: 'Sign in' } });
  assert.equal(response.data.link, 'https://box.staticbox.co/v/x');
});

test('bad keys, unknown requests and a lost connection give safe errors', () => {
  const bad = 'wrong\r\nheader: value';
  const { response } = invoke('browser.launch', 'browser.provider', { env: { STATICBOX_KEY: bad } });
  assert.match(response.error, /STATICBOX_KEY/);
  assert.ok(!JSON.stringify(response).includes(bad));
  assert.equal(invoke('browser.launch', 'browser.provider', { version: 'unknown' }).response.success, false);
  assert.equal(invoke('toString', 'command.run').response.success, false);
  assert.match(invoke('browser.launch', 'browser.provider', { env: { STATICBOX_KEY: key } }).response.error, /did not answer/);
});

test('closing leaves the browser as it is', () => {
  const { response, calls } = invoke('browser.close', 'browser.provider');
  assert.equal(response.success, true);
  assert.equal(calls.length, 0);
});
