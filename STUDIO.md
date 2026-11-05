# Stacki Studio: Flamingo Bar

Project-specific setup, deployment and recovery for the hosted editor. Generic
reference: `studio/docs/cloudflare.md`, `studio/docs/releases.md`.

Installed Studio version: **1.0.12** (`studio/package.json`). Updates are
opt-in; never upgrade as a side effect of other work.

## Layout

| Thing               | Value                                                                  |
| ------------------- | ---------------------------------------------------------------------- |
| Repository / branch | `samuel-reutimann/flamingo-bar` → `main` (Studio publishes here)       |
| Cloudflare account  | Samuel.reutimann@webroids.com's Account (`1138b58e0e939d00d48ad87334e14283`) |
| Public site Worker  | `flamingo-bar` (`wrangler.jsonc` at the root)                          |
| Public site         | `https://flamingobar.ch` (staging copy: `https://flamingo.resa.dev`)   |
| Studio Worker       | `flamingo-bar-studio` (`studio/cloudflare/wrangler.jsonc`)             |
| Studio editor       | `https://studio.flamingobar.ch/studio`                                 |
| Isolated preview    | `https://preview.flamingobar.ch`                                       |
| Container           | 1× `standard-2`, 3-minute sleep, only reachable via Worker             |
| Draft bucket (R2)   | `flamingo-bar-studio-drafts` (private)                                 |
| GitHub App          | _pending (step 7)_                                                     |
| Deployment check    | `https://flamingobar.ch/__studio-deployment`                           |
| Content sources     | Astro collections in `src/content/` (YAML). Keystatic Cloud stays (see below) |

The public site and Studio are separate Workers. The site's only Studio changes
are `src/worker.ts`, which reports the running Git commit (version tag) at
`/__studio-deployment` and hands everything else to Astro, and the
`version_metadata` binding `SITE_VERSION` in `wrangler.jsonc`. The Worker entry
is type-checked on its own (`tsconfig.worker.json`) because the generated
workerd types would otherwise replace the DOM types in page scripts.

## Two editors on the same content

Keystatic Cloud (`/keystatic`, used by the bar owner) and Studio's Collections
panel edit the same YAML files in `src/content/`. Both commit to `main`. Studio
pulls GitHub changes into open drafts every ~15 s and three-way merges them.
**Open decision:** keep both, or retire Keystatic once the owner works in
Studio. Retiring it is its own task (Keystatic config, its SSR routes, the
Keystatic Cloud project).

## Local editing

- **Stacki desktop**: the website preview opens Studio at
  `http://localhost:<port>/studio` and edits the real files. Commit as usual.
- **Isolated draft**: `npm --prefix studio run dev` →
  `http://localhost:4350/studio`, edits in `studio/.studio/workspace`. Delete
  that folder to throw a draft away. After deleting it, also clear the
  browser's site data for `127.0.0.1:4350`, or Studio reports "Needs
  attention" (the browser still holds the old draft's identity).
- The editor pauses while its tab is hidden. An automated browser in a hidden
  pane stays on "Reconnecting…" — that is not a fault.

## Deployments

- **Site**: Workers Builds on `main`, root `/`, build `npm run build`,
  deploy `npx wrangler deploy -c dist/server/wrangler.json --tag "$WORKERS_CI_COMMIT_SHA"`,
  path exclude `studio/*`. GitHub Actions (`.github/workflows/ci.yml`) only
  type-checks and builds; it no longer deploys.
- **Studio**: Workers Builds on `main`, root `/studio`, build `npm run build`,
  deploy `npx wrangler deploy --config cloudflare/wrangler.jsonc`, path include
  `studio/*`. Cloudflare builds the Container image remotely.
- Secrets on the Studio Worker: `GITHUB_PRIVATE_KEY`, `GITHUB_CLIENT_SECRET`,
  `SESSION_SECRET`, `CONTAINER_TOKEN`. GitHub credentials are kept in
  _pending (step 7)_.
- Editors: repository collaborators with Write (`EDITOR_ACCESS: "repository"`).

## Acceptance checks

- [ ] `/__studio-deployment` returns the branch head SHA.
- [ ] GitHub sign-in works; a non-collaborator is denied.
- [ ] Two browsers edit the same page; cursors and text merge.
- [ ] Image upload survives a reload.
- [ ] After the container sleeps or restarts, the draft and upload come back from R2.
- [ ] Publish creates one commit, the site deploys it, and Studio reports it live.
- [ ] A failing build fails Publish; the live site keeps the previous version.
- [ ] Phone layout works; the preview host without a session is refused.

## Day-to-day

- Content: Studio → Publish → commit → site rebuild.
- Code: normal commits. Studio merges GitHub changes into open drafts every
  ~15 s; dependency changes need a Studio redeploy.
- Deploy Studio only while nobody is publishing.

## Studio updates (opt-in)

```sh
node studio/dist/cli.mjs check-update
node studio/dist/cli.mjs update . <version> --replace-customizations
```

Keeps `studio/cloudflare/`, `.env*`, `.dev.vars*`, `.studio`, `.studio-state`,
`.wrangler`; replaces all other Studio source (reapply customizations below).

## Recovery

- Bad Studio deploy: `cd studio && npx wrangler rollback --config cloudflare/wrangler.jsonc`, or revert the `studio/` commit.
- Bad site deploy: `npx wrangler rollback --name flamingo-bar`, or revert.
- Rotate a GitHub credential: generate a new one under the app's Credentials,
  `secret put` it, revoke the old one. Rotating `SESSION_SECRET` signs everyone
  out and invalidates saved CMS connection keys.
- Turn Studio off: remove the `studio.`/`preview.` custom domains or delete the
  Studio Worker; keep the R2 bucket until drafts are published or abandoned.
- Keep the R2 bucket private and the Container behind the Worker.

## Studio customizations (reapply after an update)

- **`&` in string props re-escaped on every save** —
  `studio/src/features/source/source.ts`, `escapeAttribute`: only replace `"`
  with `&quot;`. Stacki passes attribute values as raw source text, so escaping
  `&` turned `Tom & Jerry` into `&amp;`, then `&amp;amp;`. Verify: parse a page
  with `nodesOf`/`flatten`, call `setAttributes` from
  `src/features/settings/settingsEdits.ts` twice with the read-back value
  (`npx tsx` from `studio/`); the attribute must stay unchanged. Still present
  in 1.0.12.
- **Preview fails with "Denied ID …@fontsource….woff2?url"** —
  `studio/src/server/integration.ts`, `servedRoots()` passed as Vite
  `server.fs.allow`. The draft workspace (and the container, via
  `/opt/site/node_modules`) links `node_modules` outside the project root; Vite
  resolves the link, so the self-hosted fonts imported from packages fell
  outside `fs.allow`. Verify: isolated draft preview renders the homepage and
  the network log shows the `.woff2` files as 200.
