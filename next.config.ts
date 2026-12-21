import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `next dev` would otherwise inject managed blocks into the project's own AGENTS.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
