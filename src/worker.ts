import { handle } from "@astrojs/cloudflare/handler";

/*
 * Worker entry for the public site (`main` in wrangler.jsonc). Static files
 * are served before this runs; it only sees requests that match no file.
 *
 * `/__studio-deployment` reports the Git commit this Worker version was built
 * from, so Stacki Studio can confirm a Publish is live. Workers Builds deploys
 * with `--tag "$WORKERS_CI_COMMIT_SHA"`; anything that is not a full SHA
 * reports `null`. Everything else goes to Astro (Keystatic, robots.txt, 404).
 */
export default {
  fetch(request, env, context) {
    if (new URL(request.url).pathname === "/__studio-deployment") {
      const tag = env.SITE_VERSION.tag;
      const sha = /^[a-f0-9]{40}$/.test(tag) ? tag : null;
      return Response.json(
        { sha },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    return handle(request, env, context);
  },
} satisfies ExportedHandler<Env>;
