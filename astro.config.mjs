// @ts-check
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import cloudflare from "@astrojs/cloudflare";
import { SITE_URL } from "./src/consts.ts";
import { isNoindexRoute } from "./src/utils/seo.ts";

export default defineConfig({
  site: SITE_URL,

  // `trailingSlash` steht bewusst auf dem Standard ("ignore").
  //
  // Der Build legt jede Seite als `<route>/index.html` ab, und Cloudflares
  // Asset-Router beantwortet `/kontakt` mit einer 307 auf `/kontakt/`.
  // Interne Links, Canonicals und Structured Data nennen deshalb überall die
  // Form mit Schrägstrich — damit entsteht die Weiterleitung gar nicht erst.

  // Alle Inhaltsseiten sind vorgerendert. Der Adapter bleibt, weil zwei Dinge
  // serverseitig laufen: `robots.txt` (hängt vom Host ab) und der Worker-
  // Einstieg `src/worker.ts`, der Stacki Studio unter `/__studio-deployment`
  // den live laufenden Commit meldet.
  adapter: cloudflare({ imageService: "compile" }),

  vite: {
    css: {
      // Vite 8 minifiert CSS mit Lightning CSS. Ohne Zielbrowser fasst es
      // `backdrop-filter` und `-webkit-backdrop-filter` zu einer Eigenschaft
      // zusammen und behält nur die zuletzt notierte — die Glaspille der
      // Navigation kam so ausschließlich mit `-webkit-` heraus und blieb in
      // Firefox ungeblurrt, weil das dort die unbekannte Schreibweise ist.
      //
      // Mit Zielbrowsern setzt Lightning CSS die Präfixe selbst. Deshalb steht
      // in den Komponenten nur noch die ungepräfixte Eigenschaft: eine von
      // Hand nachgezogene `-webkit-`-Zeile wäre genau der Fall, der oben
      // zusammenfällt.
      //
      // Die Zahlen sind das Format von Lightning CSS: Major << 16.
      // Safari/iOS 15 sorgt für die `-webkit-`-Fassung, Firefox 90 liegt unter
      // den 103, ab denen `backdrop-filter` dort überhaupt greift — die
      // `@supports`-Ausnahmen in `Nav.astro` und `galerie.astro` fangen das ab.
      lightningcss: {
        targets: {
          safari: 15 << 16,
          ios_saf: 15 << 16,
          firefox: 90 << 16,
          chrome: 90 << 16,
          edge: 90 << 16,
        },
      },
    },
  },

  integrations: [
    sitemap({
      filter: (page) => {
        const { pathname } = new URL(page);
        return !isNoindexRoute(pathname);
      },
    }),
  ],
});
