import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

/** The posting of the job board, as JSON-LD (schema.org `JobPosting`), the way job sites publish it. */
export const POSTING = {
  '@context': 'https://schema.org',
  '@type': 'JobPosting',
  title: 'Senior QA Automation Engineer',
  hiringOrganization: { '@type': 'Organization', name: 'Acme' },
  jobLocationType: 'TELECOMMUTE',
  applicantLocationRequirements: { '@type': 'Country', name: 'European Union' },
  employmentType: 'FULL_TIME',
  datePosted: '2026-11-30',
  description:
    '<p>Join our quality team.</p><ul><li>5+ years of test automation</li><li>Playwright and TypeScript</li><li>CI/CD</li><li>Fluent English</li></ul><p>Nice to have: k6 load testing, AWS.</p>',
}

const PAGE = `<!doctype html>
<html lang="en">
  <head>
    <title>Senior QA Automation Engineer at Acme | Jobs</title>
    <script type="application/ld+json">${JSON.stringify(POSTING).replaceAll('<', '\\u003c')}</script>
  </head>
  <body>
    <nav><a href="/">All jobs</a></nav>
    <main><h1>Senior QA Automation Engineer</h1><p>Acme · Remote (EU)</p></main>
  </body>
</html>`

/** A job site on 127.0.0.1, which the extension may read like any site the user allowed. */
export async function startJobBoard(): Promise<{ postingUrl: string; close: () => Promise<void> }> {
  const server = createServer((request, response) => {
    if (request.url?.startsWith('/jobs/42')) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(PAGE)
    } else {
      response.writeHead(404)
      response.end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    postingUrl: `http://127.0.0.1:${port}/jobs/42?utm_source=newsletter`,
    close: () => {
      server.closeAllConnections()
      return new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      )
    },
  }
}
