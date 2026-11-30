import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Every page is rendered per request, so no cache store: "SSR route will work out of the box
// without any caching config" (research 18, section 1).
export default defineCloudflareConfig({});
