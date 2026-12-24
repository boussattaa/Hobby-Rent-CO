/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [
        {
          source: '/campaigns/:path*',
          destination: 'https://agent-factory-smoky.vercel.app/campaigns/:path*',
        },
        {
          source: '/api/og',
          destination: 'https://agent-factory-smoky.vercel.app/api/og',
        },
        {
          source: '/api/og/:path*',
          destination: 'https://agent-factory-smoky.vercel.app/api/og/:path*',
        },
      ],
      fallback: [
        {
          source: '/_next/static/:path*',
          destination: 'https://agent-factory-smoky.vercel.app/_next/static/:path*',
        },
      ],
    };
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.supabase.co',
      },
      {
        protocol: 'https',
        hostname: '**.supabase.in',
      },
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/housing',
        destination: '/tools',
        permanent: true,
      },
      {
        source: '/equipment',
        destination: '/tools',
        permanent: true,
      },
      {
        source: '/watersports',
        destination: '/water',
        permanent: true,
      },
      {
        source: '/browse',
        destination: '/search',
        permanent: true,
      },
      {
        source: '/listings',
        destination: '/search',
        permanent: true,
      },
      {
        source: '/insurance',
        destination: '/protection-plan',
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
