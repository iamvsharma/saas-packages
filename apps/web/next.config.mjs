/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: [
    "@vaibhav/auth",
    "@vaibhav/logger",
    "@vaibhav/sentry",
    "@vaibhav/payment",
  ],
};

export default nextConfig;
