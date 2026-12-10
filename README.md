# StaticBox for agent-browser

Use the browser in your StaticBox from [agent-browser](https://github.com/vercel-labs/agent-browser). Connect a second CLI session to pick up the tabs and cookies already in that browser.

## Install

Use agent-browser 0.45.0 or newer and Node.js 18 or newer.

```bash
agent-browser plugin add staticbox-co/agent-browser-plugin-staticbox
```

[Start a StaticBox trial](https://staticbox.co/start?ref=agent_browser_plugin) and set `STATICBOX_KEY` in your environment to the browser's API key from **Connect**.

## Check a page

```bash
agent-browser --session staging --provider staticbox open https://example.com/
agent-browser --session staging --provider staticbox get title
agent-browser --session staging --provider staticbox close
agent-browser --session review --provider staticbox tab list
```

Replace Example Domain with a staging page you have permission to check. Open the StaticBox dashboard to watch the same browser or take over.

The plugin exchanges the API key with StaticBox for a connection ticket that expires after one minute or when used. Keep the key in the environment or your secret manager. Use a separate StaticBox for each browser profile you want to keep isolated.

[StaticBox setup guide](https://staticbox.co/agents.md?ref=agent_browser_plugin)
Use a persistent StaticBox browser from agent-browser
