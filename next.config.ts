import type { NextConfig } from 'next';
import bundleAnalyzer from '@next/bundle-analyzer';
import { PRODUCT_CATEGORIES } from './src/constants/productCategories';

const withBundleAnalyzer = bundleAnalyzer({ enabled: process.env.ANALYZE === 'true' });

// mlstatic.com sirve las fotos publicadas en Mercado Libre, que se comparan en la ficha.
const IMAGE_SOURCES = "img-src 'self' data: blob: https://res.cloudinary.com https://placehold.co https://picsum.photos https://images.unsplash.com https://*.mlstatic.com";

const nextConfig: NextConfig = {
  reactStrictMode: true,

  // Compression y optimización
  compress: true,
  productionBrowserSourceMaps: false,

  // Optimización de Turbopack
  experimental: {
    optimizePackageImports: ['lucide-react', '@heroicons/react', '@ant-design/icons', 'antd', 'framer-motion', 'dayjs'],
    reactCompiler: false,
  },

  // Packages used only on the server — Turbopack/webpack must not bundle them
  serverExternalPackages: ['resend', 'svix', 'postal-mime'],

  images: {
    // 512 fits the product cards of most phones, which otherwise receive the 640 one.
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384, 512],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'placehold.co',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'vueltaymediabcn.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**',
      },
    ],
  },

  // The catalogue is a saved page and cannot read the address, so the old ?category= links are resolved here.
  async redirects() {
    return [
      {
        source: '/products',
        has: [{ type: 'query', key: 'category', value: `(?<category>${PRODUCT_CATEGORIES.join('|')})` }],
        destination: '/products/category/:category',
        permanent: false,
      },
      { source: '/cuenta/favoritos', destination: '/favoritos', permanent: true },
    ];
  },

  async headers() {
    const isProd = process.env.NODE_ENV === 'production';

    const securityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=(), payment=()'
      },
      {
        key: 'Content-Security-Policy',
        value: [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
          "style-src 'self' 'unsafe-inline'",
          IMAGE_SOURCES,
          "media-src 'self' https://res.cloudinary.com",
          "font-src 'self' data:",
          "connect-src 'self' https://res.cloudinary.com https://api.cloudinary.com",
          "frame-src 'self' https://checkout.payulatam.com https://sandbox.checkout.payulatam.com",
          "form-action 'self' https://checkout.payulatam.com https://sandbox.checkout.payulatam.com",
          "base-uri 'self'",
          "object-src 'none'",
        ].join('; ')
      },
      ...(isProd
        ? [
            {
              key: 'Strict-Transport-Security',
              value: 'max-age=31536000; includeSubDomains; preload',
            },
          ]
        : []),
    ];

    return [
      {
        source: '/admin/(.*)',
        headers: [
          ...securityHeaders.filter((h) => h.key !== 'X-Frame-Options'),
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
              "style-src 'self' 'unsafe-inline'",
              IMAGE_SOURCES,
              "media-src 'self' https://res.cloudinary.com",
              "font-src 'self' data:",
              "connect-src 'self' https://res.cloudinary.com https://api.cloudinary.com",
              "frame-src 'self' https://checkout.payulatam.com https://sandbox.checkout.payulatam.com",
              "frame-ancestors 'self'",
              "form-action 'self' https://checkout.payulatam.com https://sandbox.checkout.payulatam.com",
              "base-uri 'self'",
              "object-src 'none'",
            ].join('; '),
          },
        ],
      },
      {
        source: '/(.*)',
        headers: [
          ...securityHeaders,
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
        ],
      },
      // Search results are not a page for Google.
      ...['q', 'search'].map((key) => ({
        source: '/products',
        has: [{ type: 'query' as const, key }],
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, follow' }],
      })),
      {
        source: '/images/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/:path*.webp',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/:path*.avif',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
    ];
  },
};

export default withBundleAnalyzer(nextConfig);