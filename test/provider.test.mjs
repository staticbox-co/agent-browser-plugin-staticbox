import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const plugin = fileURLToPath(new URL('../bin/staticbox.mjs', import.meta.url));
const protocol = 'agent-browser.plugin.v1';
const endpoint = 'wss://staticbox.co/cdp?ticket=' + 't'.repeat(32);

function invoke(type, capability, key = '', wireProtocol = protocol, url = endpoint) {
  const fixture = `
    import assert from 'node:assert/strict';
    globalThis.fetch = async (url, options) => {
      assert.equal(url, 'https://staticbox.co/api/cdp/ticket');
      assert.equal(options.method, 'POST');
      assert.equal(options.redirect, 'error');
      assert.deepEqual(options.headers, { Authorization: 'Bearer sb_fixture_key_for_provider' });
      return new Response(JSON.stringify({ url: ${JSON.stringify(url)} }));
    };
  `;
  const child = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(fixture), plugin], {
    encoding: 'utf8',
    env: { ...process.env, STATICBOX_KEY: key },
    input: JSON.stringify({ protocol: wireProtocol, type, capability, request: {} }),
  });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stderr, '');
  const response = JSON.parse(child.stdout);
  assert.equal(response.protocol, protocol);
  return response;
}

test('the installer can discover the provider without a key', () => {
  const result = invoke('plugin.manifest', 'plugin.manifest');
  assert.equal(result.success, true);
  assert.equal(result.manifest.name, 'staticbox');
  assert.deepEqual(result.manifest.capabilities, ['browser.provider']);
});

test('the provider exchanges a browser key for a short-lived connection URL', () => {
  const key = 'sb_fixture_key_for_provider';
  const result = invoke('browser.launch', 'browser.provider', key);
  assert.equal(result.success, true);
  assert.deepEqual(result.browser, { cdpUrl: endpoint });
  assert.equal(JSON.stringify(result).includes(key), false);
  assert.equal(invoke('browser.launch', 'browser.provider', key, protocol, 'wss://example.com/cdp').success, false);
});

test('invalid credentials and unsupported requests get safe errors', () => {
  const invalidKey = 'sb_wrong\r\nheader: value';
  const result = invoke('browser.launch', 'browser.provider', invalidKey);
  assert.equal(result.success, false);
  assert.match(result.error, /STATICBOX_KEY/);
  assert.ok(!JSON.stringify(result).includes(invalidKey));
  assert.equal(invoke('browser.launch', 'browser.provider', '', 'unknown').success, false);
  assert.equal(invoke('arbitrary-command', 'browser.provider').success, false);
});

test('closing the client does not request cleanup of the persistent browser', () => {
  const result = invoke('browser.close', 'browser.provider');
  assert.deepEqual(result, { protocol, success: true });
});
