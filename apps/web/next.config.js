
// In development LMS_URL points at the local LMS, so its course covers need
// allowing too. Production only uses the learn.grithub.org.za pattern below.
const isDev = process.env.NODE_ENV === 'development'
const localLms = isDev && process.env.LMS_URL ? new URL(process.env.LMS_URL) : null

const NextConfig = {
    output: 'standalone',
    reactStrictMode: true,
    reactCompiler: true,
    cacheComponents: true,
    transpilePackages: [
        "ui",
        "next-mdx-remote"
    ],
    turbopack: {
        resolveAlias: {
            canvas: { browser: './empty-module.js' }, 
        },
    },
    serverExternalPackages: ['sharp'],
    pageExtensions: ['mdx', 'jsx', 'js'],
    // Bootstrap 5's own SCSS source still uses @import, bare global color/math
    // functions (red()/green()/blue(), unit()), and declarations after nested
    // rules — none of which it has migrated off yet. These are warnings about
    // Bootstrap's code, not ours, and can't be fixed from here; silence them
    // until Bootstrap ships that migration.
    sassOptions: {
        silenceDeprecations: ['import', 'mixed-decls', 'global-builtin', 'color-functions'],
    },
    env: {
        NEXT_PUBLIC_url: "https://grithub.org.za",
        NEXT_PUBLIC_GA_ID: 'G-NH2S1GEN8H'
    },
    images: {
        // The image optimizer refuses local addresses unless told otherwise.
        dangerouslyAllowLocalIP: localLms?.hostname === 'localhost',
        remotePatterns: [
            ...(localLms ? [{
                protocol: localLms.protocol.replace(':', ''),
                hostname: localLms.hostname,
                port: localLms.port,
                pathname: '/learn/courses/**',
            }] : []),
            {
                protocol: 'https',
                hostname: 'cdn.sanity.io',
            },
            {
                // Course cover images from the LMS feed (components/programs/CourseCard).
                // They must go through the image optimizer: the LMS sends
                // Cross-Origin-Resource-Policy: same-site, so browsers block direct links.
                protocol: 'https',
                hostname: 'learn.grithub.org.za',
                pathname: '/learn/courses/**',
            },
            {
                protocol: 'https',
                hostname: '"maps.googleapis.com',
            }
        ],
        localPatterns: [
            {
                pathname: '/ads/**',
                search: '',
            },
            {
                pathname: '/assets/**',
                search: '',
            },
            {
                pathname: '/thirdparty/**',
                search: '',
            },
            {
                pathname: '/whitepapers/**',
                search: '',
            },
            
        ],
    },
    async rewrites() {
        return [
            {
                source: '/api/c15t/:path*',
                destination: `${process.env.NEXT_PUBLIC_C15T_URL}/:path*`,
            },
        ];
    },
    async redirects() {
        return [
           
            {
                source: '/dojo',
                destination: '/programs/dojo',
                permanent: true,
            },
            {
                source: "/incubation",
                destination: "/programs/incubation",
                permanent: true
            }
        ]
    },
    async headers() {
        return [
            {
                source: "/api/eskomSE/:path*",
                headers: [
                    { key: "Access-Control-Allow-Credentials", value: "false" },
                    { key: "Access-Control-Allow-Origin", value: "*" },
                    { key: "Access-Control-Allow-Methods", value: "GET,POST" },
                    { key: "Access-Control-Allow-Headers", value: "Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date" },
                ]
            },
            {
                source: '/(.*)',
                headers: [
                  {
                    key: 'X-Content-Type-Options',
                    value: 'nosniff',
                  },
                  {
                    key: 'X-Frame-Options',
                    value: 'SAMEORIGIN',
                  },
                  {
                    key: 'Referrer-Policy',
                    value: 'no-referrer-when-downgrade'
                  },
                ],
            },
            {
                source: '/sw.js',
                headers: [
                    {
                        key: 'Content-Type',
                        value: 'application/javascript; charset=utf-8',
                    },
                    {
                        key: 'Cache-Control',
                        value: 'no-cache, no-store, must-revalidate',
                    },
                    {
                        key: 'Content-Security-Policy',
                        value: "default-src 'self'; script-src 'self'",
                    },
                ],
            },
        ]
    }
}

module.exports = NextConfig;