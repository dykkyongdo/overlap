import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {};

export default nextConfig;

// `next dev` gets the Worker's bindings (the AGENT service) from wrangler.jsonc.
initOpenNextCloudflareForDev();
