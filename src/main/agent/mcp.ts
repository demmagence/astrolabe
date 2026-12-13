import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { getDatabaseSummary, listLowStock } from '../db/repository'

function createTools() {
  const server = new McpServer({ name: 'astrolabe', version: '1.0.0' })
  const result = (data: unknown) => ({
    content: [{ type: 'text' as const, text: JSON.stringify(data) }]
  })
  server.registerTool(
    'get_database_summary',
    {
      description: 'Jumlah transaksi, selisih, stok, dan persetujuan Kedai Kopi Pagi.'
    },
    () => result(getDatabaseSummary())
  )
  server.registerTool(
    'check_low_stock',
    {
      description: 'Daftar bahan baku di bawah batas minimum beserta pemasok.'
    },
    () => result(listLowStock())
  )
  return server
}

// A per-session capability keeps the read-only tools private to the child process.
export async function startMcp() {
  const path = '/' + randomUUID()
  const http = createServer(async (req, res) => {
    if (req.url !== path || req.headers.origin || req.method !== 'POST') {
      res.writeHead(404).end()
      return
    }
    const server = createTools()
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    })
    res.on('close', () => void server.close())
    try {
      await server.connect(transport)
      await transport.handleRequest(req, res)
    } catch {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    }
  })
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  const address = http.address()
  if (!address || typeof address === 'string') throw new Error('Alamat MCP tidak tersedia')
  return {
    config: {
      type: 'http' as const,
      name: 'astrolabe',
      url: 'http://127.0.0.1:' + address.port + path,
      headers: []
    },
    close() {
      http.close()
      http.closeAllConnections()
    }
  }
}
