// benkite.co serves AI Fast Start at /tinkering/ai-fast-start, so the app lives under that path.
const basePath = "/tinkering/ai-fast-start";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};

module.exports = nextConfig;
