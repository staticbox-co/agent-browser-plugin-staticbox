#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const protocol = 'agent-browser.plugin.v1';
const base = 'https://staticbox.co';
const agent = 'agent-browser-plugin-staticbox/0.2.0';
const folder = join(homedir(), '.config', 'staticbox');
const keyFile = join(folder, 'key');
const pattern = /\b(?:sb|gb)_[A-Za-z0-9_-]{12,128}/;

class Problem extends Error {}

function savedKey() {
  if (process.env.STATICBOX_KEY) {
    const found = process.env.STATICBOX_KEY.trim().match(pattern);
    if (!found) throw new Problem('STATICBOX_KEY holds no StaticBox key. A key starts with sb_.');
    return found[0];
  }
  try {
    return readFileSync(keyFile, 'utf8').match(pattern)?.[0];
  } catch {
    return undefined;
  }
}

async function call(method, path, key, body) {
  let response;
  try {
    response = await fetch(base + path, {
      method,
      redirect: 'error',
      headers: { 'User-Agent': agent, 'Content-Type': 'application/json', ...(key && { Authorization: 'Bearer ' + key }) },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(50_000),
    });
  } catch {
    throw new Problem('StaticBox did not answer. Try again in a moment.');
  }
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  if (response.status === 401) {
    throw new Problem(`StaticBox does not know this key. Remove it from ${process.env.STATICBOX_KEY ? 'STATICBOX_KEY' : keyFile} to start a new free browser.`);
  }
  if (data.error === 'registration_required' || data.error === 'claim_required') {
    throw new Problem(`The first five minutes are over. Add an email to keep this browser free for 7 days, no card: ${data.claim_url}`);
  }
  if (data.error === 'payment_required') {
    throw new Problem(`The free time is used up. The browser and its sign-ins are still there. Keep it for $5 a month: ${data.pay_url}`);
  }
  throw new Problem(data.message || `StaticBox answered with error ${response.status}.`);
}

async function startFree() {
  const { api_key: key, claim_url: link } = await call('POST', '/api/start?ref=agent_browser_plugin', null, {});
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  writeFileSync(keyFile, key + '\n', { mode: 0o600 });
  return { key, link };
}

async function status(key) {
  await call('POST', '/api/cdp/ticket', key);
  const me = await call('GET', '/api/me', key);
  if (me.claim_url) {
    return {
      message: 'The browser is running, free for 5 minutes. Open the link to watch it, and add an email there to keep it free for 7 days. No card.',
      link: me.claim_url,
    };
  }
  return { message: me.say_to_human || 'The browser is ready. Open the link to watch it or take over.', link: base + '/box' };
}

const commands = {
  async start() {
    const key = savedKey();
    if (key) return status(key);
    return status((await startFree()).key);
  },
  async status() {
    const key = savedKey();
    if (!key) throw new Problem('No browser yet. Run: agent-browser plugin run staticbox start');
    return status(key);
  },
  async handoff(request) {
    const key = savedKey();
    if (!key) throw new Problem('No browser yet. Run: agent-browser plugin run staticbox start');
    const { view_url: link } = await call('POST', '/api/browser/handoff', key, {
      note: String(request?.note || 'Please finish this step in the browser, then press Done.'),
    });
    return { message: 'Open the link to take over the live browser. It works for 60 minutes.', link };
  },
};

async function launch() {
  const key = savedKey() || (await startFree()).key;
  const { url } = await call('POST', '/api/cdp/ticket', key);
  if (!/^wss:\/\/staticbox\.co\/cdp\?ticket=[A-Za-z0-9_-]{32}$/.test(url)) {
    throw new Problem('StaticBox returned an invalid browser connection.');
  }
  return { browser: { cdpUrl: url } };
}

async function respond({ protocol: version, type, capability, request }) {
  if (version !== protocol) throw new Problem('Unsupported plugin protocol.');
  if (type === 'plugin.manifest') {
    return {
      manifest: {
        name: 'staticbox',
        capabilities: ['browser.provider', 'command.run'],
        description: 'A hosted Chrome that stays signed in.',
      },
    };
  }
  if (capability === 'browser.provider') {
    if (type === 'browser.launch') return launch();
    if (type === 'browser.close') return {};
  }
  if (capability === 'command.run' && Object.hasOwn(commands, type)) return { data: await commands[type](request) };
  throw new Problem('Unsupported request. Commands: start, status, handoff.');
}

let answer;
try {
  answer = { success: true, ...(await respond(JSON.parse(readFileSync(0, 'utf8')))) };
} catch (error) {
  answer = { success: false, error: error instanceof Problem ? error.message : 'The plugin could not read the request.' };
}
process.stdout.write(JSON.stringify({ protocol, ...answer }));
