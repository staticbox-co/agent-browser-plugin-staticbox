# StaticBox for agent-browser

Run [agent-browser](https://github.com/vercel-labs/agent-browser) in a hosted Chrome that stays signed in. The next session finds the same tabs, cookies and logins. Sites see a real US home IP address. You can watch the browser live and take over at any time.

## Try it

Needs agent-browser 0.45 or newer and Node.js 18 or newer.

```bash
agent-browser plugin add agent-browser-plugin-staticbox
agent-browser plugin run staticbox start
agent-browser --provider staticbox open https://example.com
agent-browser --provider staticbox snapshot -i
```

`start` needs no sign-up. It opens a browser that is free for 5 minutes and prints a link where you can watch it. Add your email there to keep it free for 7 days, no card. After that it is $5 a month if you want to go on.

To use it for every command, set `AGENT_BROWSER_PROVIDER=staticbox`.

## Pick up where you left off

```bash
agent-browser --session monday --provider staticbox open https://example.com
agent-browser --session monday --provider staticbox close
agent-browser --session tuesday --provider staticbox get title
```

`close` ends the connection and leaves the tabs open, so the second session reads `Example Domain`.

## When a site needs a person

```bash
agent-browser plugin run staticbox handoff --payload '{"note":"Please sign in, then press Done."}'
```

This prints a private link to the live browser that works for 60 minutes. Sign in there once and the browser stays signed in, so your agent never needs the password.

## When a command cannot connect

agent-browser hides the reason when a browser plugin fails. Ask the plugin for it:

```bash
agent-browser plugin run staticbox status
```

It tells you what to do and prints the link for it.

## The key

`start` saves the key of your browser in `~/.config/staticbox/key`, readable only by you. To use a StaticBox you already have, open it, choose **Connect agent** and put the key in `STATICBOX_KEY`. In CI, keep it as a secret.

Each connection uses a ticket that works once, within a minute. Use a separate StaticBox for each browser profile you want to keep apart.

Use StaticBox for sites you own and accounts you are allowed to use ([terms](https://staticbox.co/terms)). [See the live demo](https://staticbox.co/demo?ref=agent_browser_plugin). Questions: hello@staticbox.co
