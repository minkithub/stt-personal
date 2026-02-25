import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
    serverExternalPackages: ["fluent-ffmpeg", "ffmpeg-static"],
    turbopack: {
        root: path.join(__dirname),
    },
};

export default nextConfig;
