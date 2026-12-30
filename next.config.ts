import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  // The sample feed is read from disk at run time, so it has to ship with the function.
  outputFileTracingIncludes: { '/api/sample': ['./data/*'] },
}

export default config
