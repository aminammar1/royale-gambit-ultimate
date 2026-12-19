import type { NextConfig } from "next";

// A static site: `next build` writes plain files to out/, which Vercel serves. No server code.
const config: NextConfig = {
  output: "export",
  images: { unoptimized: true },
};

export default config;
