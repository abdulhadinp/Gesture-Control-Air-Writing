/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false, // false so camera/mediapipe hooks don't double-init
  swcMinify: true,
};

module.exports = nextConfig;
