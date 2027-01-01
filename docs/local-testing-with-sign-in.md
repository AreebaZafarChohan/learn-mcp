# Test Locally Once Sign-In Is On

Up to step 3 you can point any MCP client at `http://localhost:5173/mcp` and it works. From step 4 the server asks every client to sign in, and the client must first say who it is. That is where local testing starts to fail for many learners, and this page explains why and what to use instead.

## Why the MCP Inspector says it needs Dynamic Client Registration

A client can introduce itself to your auth server in two ways:

- **Client ID Metadata Document (CIMD).** The client's ID is an `https://` URL. Your server fetches that URL and reads who the client is. The 2026-07-28 spec prefers this.
- **Dynamic Client Registration (DCR).** The client posts its details to a registration endpoint on your server. The spec has deprecated this.

Claude and ChatGPT each publish a metadata document, so they use CIMD with no setup. The MCP Inspector supports CIMD too, but it does **not** publish a document of its own. Until you give it one, it tries DCR. If your server has no registration endpoint, the Inspector stops with an error about Dynamic Client Registration.

So both things you may have heard are true: the Inspector supports CIMD, and out of the box it still asks for DCR.

**Don't ask Claude to add DCR just to get past this.** Step 4 lets a server keep DCR as a fallback, and if yours has it, the Inspector can use it. If yours doesn't, leave it that way: a server that only accepts the clients you chose is the safer design. Use one of the routes below.

## Route 1 (recommended): Claude Code against localhost, no tunnel

Claude Code runs on your computer, so it can reach `http://localhost` directly. Its metadata document is `https://claude.ai/oauth/claude-code-client-metadata`, under the same `claude.ai/oauth/` path as the document the Claude app uses. No tunnel is needed, and if your server accepts any document under that path, nothing changes in your server.

Ask Claude:

```text
Run npm run dev. Then add this step's local server to Claude Code as an HTTP MCP server named stockroom-local at http://localhost:5173/mcp (use the port npm run dev prints), and tell me how to sign in to it and how to check that its tools are listed.
```

Sign in when the browser opens. You keep everything you had with the tunnel: the dev server's logs, the debugger and the local database.

If sign-in fails, ask Claude to read the dev server's log for the client metadata fetch. If your allowlist names one exact URL instead of the `claude.ai/oauth/` path, add the Claude Code URL above to it.

## Route 2: the tests

`npm test` calls your tools in the same process, with a signed-in user you create in the test. It needs no client, no browser and no tunnel. It is the fastest check for tool logic, tenant isolation and roles, and it is what CI runs. Use Route 1 for what only a real client shows: the sign-in screens, widgets and how the model picks tools.

## Route 3: the MCP Inspector with your own metadata document

Use this when you want the Inspector itself, for example to read raw responses.

1. Host a small JSON file at a public `https://` URL you control, such as GitHub Pages. `client_id` must be exactly the URL the file is served from:

   ```json
   {
     "client_id": "https://YOUR-NAME.github.io/YOUR-REPO/inspector-client.json",
     "client_name": "MCP Inspector (local testing)",
     "redirect_uris": [
       "http://localhost:6274/oauth/callback",
       "http://127.0.0.1:6274/oauth/callback"
     ],
     "grant_types": ["authorization_code", "refresh_token"],
     "response_types": ["code"],
     "token_endpoint_auth_method": "none"
   }
   ```

2. In the Inspector, open **Client Settings**, then **OAuth**, turn on **Use CIMD** and paste that URL. The Inspector accepts only `https://` here, so a file on `localhost` won't do.
3. Let your **local** server accept that one URL. Ask Claude to read it from a `.dev.vars` value and add it to the client allowlist only when that value is set, so the deployed server never accepts it.

The Inspector's menus change between versions. If you can't find the setting, ask Claude to look it up in the Inspector's docs for the version you have.

## Route 4: a deployed test Worker

Some things can't be tested from your computer at all. ChatGPT's sign-in is one (see the tip in step 4). For those, ask Claude to deploy the step to a second Worker with its own name and its own databases, connect Claude and ChatGPT to that URL, and read its logs with `cf workers tail`. You lose the debugger, but the URL never changes.

## If you still want the tunnel

The link that `npm run dev` gives you is a temporary quick tunnel. It gets a new address every time, and sign-in links contain the address. So after each restart, remove the old connector in Claude, add the new link, and make sure the server's own URL setting matches it. A stale connector pointing at an old address is the usual cause of a tunnel that works one minute and fails the next.
