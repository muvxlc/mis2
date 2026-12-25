// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },

  future: {
    compatibilityVersion: 4
  },

  modules: [
    '@nuxt/ui',
    '@nuxt/eslint'
  ],

  icon: {
    serverBundle: 'local',
  },

  ui: {
    colors: {
      primary: 'blue'
    }
  },

  runtimeConfig: {
    geminiApiKey: ''
  },

  nitro: {
    experimental: {
      openAPI: process.env.NODE_ENV !== 'production'
    },
    routeRules: {
      '/**': {
        headers: {
          'X-Frame-Options': 'DENY',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
          'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
          'X-XSS-Protection': '0',
          'Content-Security-Policy':
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        }
      }
    }
  },

  colorMode: {
    preference: 'light'
  },

  vite: {
    server: {
      allowedHosts: ['mis.bangkhan.com', 'localhost'],
    },
    esbuild: {
      drop: process.env.NODE_ENV === 'production' ? ['console', 'debugger'] : []
    }
  },

  hooks: {
    'vite:extendConfig'(config) {
      if (process.env.NODE_ENV === 'production') {
        config.build = config.build || {}
        config.build.minify = 'terser'
        config.build.terserOptions = {
          compress: {
            drop_console: true,
            drop_debugger: true,
          },
        }
      }
    }
  }
})
