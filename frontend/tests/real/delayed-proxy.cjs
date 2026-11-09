// This local-only test proxy forwards real API calls and delays refresh responses.
const http = require('node:http')

http.createServer((request, response) => {
  const apiRequest = request.url.startsWith('/api/')
  const port = apiRequest ? 8081 : 5175
  const headers = { ...request.headers, host: `127.0.0.1:${port}` }
  const upstream = http.request({ host: '127.0.0.1', port, path: request.url, method: request.method, headers }, (result) => {
    if (request.url !== '/api/v1/auth/refresh') {
      response.writeHead(result.statusCode, result.headers)
      result.pipe(response)
      return
    }
    const chunks = []
    result.on('data', (chunk) => chunks.push(chunk))
    result.on('end', () => setTimeout(() => {
      if (!response.destroyed) {
        response.writeHead(result.statusCode, result.headers)
        response.end(Buffer.concat(chunks))
      }
    }, 3000))
  })
  upstream.on('error', () => {
    if (!response.headersSent) response.writeHead(502)
    response.end()
  })
  request.pipe(upstream)
}).listen(5177, '127.0.0.1', () => console.log('Local delayed-response proxy listening on 127.0.0.1:5177'))
