import type { Config } from "@react-router/dev/config";

export default {
  ssr: true,
  // Legal pages are built as static HTML so they load even if the Worker's
  // database is down (Google checks them when verifying the OAuth app).
  prerender: ["/privacidad", "/terminos"],
} satisfies Config;
