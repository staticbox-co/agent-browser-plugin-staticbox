#!/usr/bin/env node
import { readFileSync } from 'node:fs';

const protocol = 'agent-browser.plugin.v1';

async function respond(input) {
  if (input?.protocol !== protocol) return { success: false, error: 'Unsupported plugin protocol.' };

  if (input.type === 'plugin.manifest' && input.capability === 'plugin.manifest') {
    return {
      success: true,
      manifest: {
        name: 'staticbox',
        capabilities: ['browser.provider'],
        description: 'Connect to a persistent StaticBox browser.',
      },
    };
  }

  if (input.capability !== 'browser.provider') return { success: false, error: 'Unsupported capability.' };
  if (input.type === 'browser.close') return { success: true };
  if (input.type !== 'browser.launch') return { success: false, error: 'Unsupported request.' };

  const key = process.env.STATICBOX_KEY?.trim() || '';
  if (!/^(?:sb|gb)_[A-Za-z0-9_-]{12,128}$/.test(key)) {
    return { success: false, error: 'Set STATICBOX_KEY to a browser API key from StaticBox.' };
  }

  try {
    const response = await fetch('https://staticbox.co/api/cdp/ticket', {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + key },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401) return { success: false, error: 'StaticBox rejected the browser API key.' };
    if (response.status === 402) return { success: false, error: 'Renew browser access from your StaticBox dashboard.' };
    if (!response.ok) return { success: false, error: 'StaticBox could not issue a browser connection.' };
    const { url } = await response.json();
    if (/^wss:\/\/staticbox\.co\/cdp\?ticket=[A-Za-z0-9_-]{32}$/.test(url)) {
      return { success: true, browser: { cdpUrl: url } };
    }
  } catch {
    return { success: false, error: 'StaticBox could not issue a browser connection.' };
  }
  return { success: false, error: 'StaticBox returned an invalid browser connection.' };
}

let response;
try {
  response = await respond(JSON.parse(readFileSync(0, 'utf8')));
} catch {
  response = { success: false, error: 'Invalid plugin request.' };
}
process.stdout.write(JSON.stringify({ protocol, ...response }));
