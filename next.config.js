/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  experimental: {
    appDir: false
  },
  async redirects() {
    return [
      {
        source: '/admin',
        destination: '/admin/events',
        permanent: true,
      },
    ]
  },
}

export default nextConfig