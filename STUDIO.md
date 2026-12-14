# Stacki Studio: Flamingo Bar

Project-specific setup, deployment and recovery for the hosted editor. Generic
reference: `studio/docs/cloudflare.md`, `studio/docs/releases.md`.

Installed Studio version: **1.4.32** (`studio/package.json`). Updates are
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
| Roles               | `.stacki/roles.json`: `admin` (samuel-reutimann), `content`           |
| GitHub App          | _pending (step 7)_                                                     |
| Deployment check    | `https://flamingobar.ch/__studio-deployment`                           |
| Content sources     | Astro collections in `src/content/` (YAML), no external CMS          |

The public site and Studio are separate Workers. The site's only Studio changes
are `src/worker.ts`, which reports the running Git commit (version tag) at
`/__studio-deployment` and hands everything else to Astro, and the
`version_metadata` binding `SITE_VERSION` in `wrangler.jsonc`. The Worker entry
is type-checked on its own (`tsconfig.worker.json`) because the generated
workerd types would otherwise replace the DOM types in page scripts.

## Hosting status (14.12.2026)

Done: site Worker `flamingo-bar` on Workers Builds (trigger "Deploy main",
path exclude `studio/*`), `/__studio-deployment` reports the live commit.

Blocked on the Cloudflare account, which needs the owner's hand:

1. **Workers Paid** ($5/month) for Containers:
   https://dash.cloudflare.com/1138b58e0e939d00d48ad87334e14283/workers/plans
   (`wrangler containers list` answers "requires the Workers Paid plan").
2. **Enable R2** (free tier is enough):
   https://dash.cloudflare.com/1138b58e0e939d00d48ad87334e14283/r2/overview
   (`wrangler r2 bucket list` answers code 10042).

After that, continue with the `stacki-studio-setup` steps: create the bucket
`flamingo-bar-studio-drafts`, deploy the Studio Worker with
`--containers-rollout=none`, `SESSION_SECRET`/`CONTAINER_TOKEN` via
`wrangler secret put`, the GitHub App via the manifest flow (owner clicks
Create and Install), the "Deploy Studio" Workers Build, then the acceptance
checks below.

## Content editing

Content lives only in this repository: Astro content collections under
`src/content/` (YAML, one file per entry for `glob()` collections, one file for
`hours`, `happyHour`, `settings` via `file()`), schemas in
`src/content.config.ts`. Studio's CMS panel lists and edits all eight
collections; Publish commits to `main`. Keystatic (and its Keystatic Cloud
project `flamingo-bar/flamingo-bar`) was removed in December 2026; nothing in
the site reads from an external CMS.

## Roles

`.stacki/roles.json` (tracked; the rest of `.stacki/` stays ignored):

- `admin`: `samuel-reutimann`. A roles file without an admin member is
  "unclaimed" and has no effect. `defaultRole: admin`, so collaborators
  without a role keep full rights as before.
- `content`: pages, assets, CMS and Publish; `editorOff` turns off the side
  panel, drag, insert, delete, duplicate, copy and paste. Texts (including
  links) and images with alt text can be changed in the canvas, CMS entries
  and media edited, nothing moved, added or removed, no code. Add GitHub
  logins to `members` to use it.

Check with the Stacki 1.4.32 CLI: `stacki doctor --project .` and
`stacki list roles --project .`.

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

1.0.12 → 1.4.32 (Dec 2026): the 1.0.12 CLI stops with "Unsupported Studio
release" (new release format). The update was run with the CLI of a Studio
1.4.32 build (`stacki` upstream 5f73aea79, `studio/`, `npm run build`, then
`node dist/cli.mjs update <this repo> 1.4.32 --replace-customizations`). From
1.4.32 on, `studio/dist/cli.mjs` here can do it itself. The backup of the old
code lands in `.stacki/studio/updates/` (ignored).

Since 1.4.30 the Worker needs the `enable_request_signal` compatibility flag
(added in `studio/cloudflare/wrangler.jsonc`), or the container can stay awake,
and billed, around the clock.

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

All four were checked against stock 1.4.32 and are still needed there. Each
carries a `Flamingo Bar customization` / `Project customization` comment.

1. **`&` in string props re-escaped on every save** —
   `studio/src/features/source/source.ts`, `escapeAttribute`: only replace `"`
   with `&quot;`. Stacki passes attribute values as raw source text, so
   escaping `&` turned `Tom & Jerry` into `&amp;`, then `&amp;amp;`. Verify:
   parse a page with `nodesOf`/`flatten`, call `setAttributes` from
   `src/features/settings/settingsEdits.ts` twice with the read-back value
   (`npx tsx` from `studio/`); the attribute must stay unchanged.
2. **Preview fails with "Denied ID …@fontsource….woff2?url"** —
   `studio/src/server/integration.ts`, `servedRoots()` passed as Vite
   `server.fs.allow`. The draft workspace (and the container, via
   `/opt/site/node_modules`) links `node_modules` outside the project root;
   Vite resolves the link, so the self-hosted fonts imported from packages
   fell outside `fs.allow`. Verify: isolated draft preview renders the
   homepage and the network log shows the `.woff2` files as 200.
3. **Project name** — `studio/src/features/project/projectServer.ts`,
   `projectDisplayName()`: a hosted workspace is always the folder
   `workspace`, which upstream shows as "Example site". It now reads
   `SITE_NAME` from `src/consts.ts` ("Flamingo Bar"). Verify:
   `/studio/api/project` returns `"name":"Flamingo Bar"`.
4. **Pull from GitHub skips links** —
   `studio/src/features/history/gitWorkspaceMerge.ts`, `prepareMergeCheckout`
   passes `{ symbolicLinks: 'skip' }` to `publishTreeFiles`, as the startup
   checkout does. `CLAUDE.md` is a link to `AGENTS.md`; without this every
   Pull from GitHub into an open draft is refused.
