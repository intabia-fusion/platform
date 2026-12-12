//
// Copyright © 2026 Intabia Fusion.
//
// Licensed under the Eclipse Public License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may
// obtain a copy of the License at https://www.eclipse.org/legal/epl-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
//
// See the License for the specific language governing permissions and
// limitations under the License.
//

import { MeasureMetricsContext, type WorkspaceUuid } from '@hcengineering/core'
import { minioConfig, postgresUrl } from '@hcengineering/test-containers'
import express from 'express'
import { randomUUID } from 'crypto'
import { once } from 'events'
import { createServer, type Server } from 'http'
import postgres, { type Sql } from 'postgres'
import { DatalakeImpl } from '../datalake/datalake'
import { PostgresDB } from '../datalake/db'
import { handleBlobGet, handleBlobHead } from '../handlers/blob'
import { handleS3CreateBlob } from '../handlers/s3'
import { createBucket, createClient, type S3Bucket } from '../s3'
import { createErrorHandler } from '../server'

jest.setTimeout(120000)

const ctx = new MeasureMetricsContext('storage-test', {})
const workspace = randomUUID() as WorkspaceUuid
const bucketName = 'storage-test'
const servers: Server[] = []
let sql: Sql
let admin: Sql
const database = randomUUID()
let db: PostgresDB
let available: string
let unavailable: string

async function bind (server: Server): Promise<string> {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  servers.push(server)
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('missing server address')
  return `http://127.0.0.1:${address.port}`
}

async function bindHandlers (bucket: S3Bucket): Promise<string> {
  const datalake = new DatalakeImpl(db, [{ location: 'eu', bucket }], { send: jest.fn() } as any, {
    cacheControl: 'no-store',
    cache: { enabled: false, blobSize: 0, blobCount: 0 }
  })
  const app = express()
  app.use(express.json())
  app.head('/blob/:workspace/:name', (req, res, next) => {
    void handleBlobHead(ctx, req, res, datalake).catch(next)
  })
  app.get('/blob/:workspace/:name', (req, res, next) => {
    void handleBlobGet(ctx, req, res, datalake).catch(next)
  })
  app.post('/upload/:workspace/:name', (req, res, next) => {
    ;(req as any).token = {}
    void handleS3CreateBlob(ctx, req, res, datalake).catch(next)
  })
  app.use(createErrorHandler(ctx))
  return await bind(createServer(app))
}

beforeAll(async () => {
  const [url, config] = await Promise.all([postgresUrl(), minioConfig()])
  const dbUrl = new URL(url)
  admin = postgres(dbUrl.toString(), { max: 1, onnotice: () => {} })
  await admin`CREATE DATABASE ${admin(database)}`
  dbUrl.pathname = `/${database}`
  sql = postgres(dbUrl.toString(), { onnotice: () => {} })
  await sql`CREATE SCHEMA IF NOT EXISTS global_account`
  await sql`CREATE TABLE IF NOT EXISTS global_account.workspace (uuid uuid, data_id text)`
  db = await PostgresDB.create(ctx, sql)
  const connect = async (endpoint: string): Promise<S3Bucket> =>
    await createBucket(
      ctx,
      createClient({
        endpoint,
        accessKey: config.accessKey,
        secretKey: config.secretKey,
        region: 'us-east-1'
      }),
      bucketName
    )
  const bucket = await connect(`http://${config.endPoint}:${config.port}`)
  available = await bindHandlers(bucket)
  const endpoint = await bind(
    createServer((req, res) => {
      if (req.url === `/${bucketName}/`) {
        res.writeHead(200).end()
        return
      }
      res.writeHead(503, { 'Content-Type': 'application/xml' })
      res.end('<Error><Code>ServiceUnavailable</Code><Message>Injected failure</Message></Error>')
    })
  )
  unavailable = await bindHandlers(await connect(endpoint))
  const payload = Buffer.from('working blob')
  await bucket.put(ctx, 'present-key', payload, {
    contentType: 'text/plain',
    contentLength: payload.length,
    lastModified: Date.now(),
    cacheControl: 'no-store'
  })
  for (const [name, filename] of [
    ['present', 'present-key'],
    ['gone', 'gone-key']
  ]) {
    await db.createBlobData(ctx, {
      workspace,
      name,
      filename,
      location: 'eu',
      hash: randomUUID() as any,
      size: payload.length,
      type: 'text/plain'
    })
  }
})

afterAll(async () => {
  await Promise.all(
    servers.map(async (server) => {
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve()
        })
      })
    })
  )
  await sql?.end()
  if (admin !== undefined) {
    await admin`DROP DATABASE IF EXISTS ${admin(database)}`
    await admin.end()
  }
})

it('reads an existing object and returns 404 for a missing object', async () => {
  expect((await fetch(`${available}/blob/${workspace}/present`, { method: 'HEAD' })).status).toBe(200)
  const response = await fetch(`${available}/blob/${workspace}/present`)
  expect(response.status).toBe(200)
  expect(await response.text()).toBe('working blob')
  expect((await fetch(`${available}/blob/${workspace}/gone`, { method: 'HEAD' })).status).toBe(404)
  expect((await fetch(`${available}/blob/${workspace}/gone`)).status).toBe(404)
})

it('returns 503 for HEAD and GET when S3 is unavailable', async () => {
  expect((await fetch(`${unavailable}/blob/${workspace}/present`, { method: 'HEAD' })).status).toBe(503)
  expect((await fetch(`${unavailable}/blob/${workspace}/present`)).status).toBe(503)
  const response = await fetch(`${unavailable}/upload/${workspace}/registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename: 'present-key' })
  })
  expect(response.status).toBe(503)
  expect(await db.getBlob(ctx, { workspace, name: 'registration' })).toBeNull()
})

it('does not register an absent object', async () => {
  const response = await fetch(`${available}/upload/${workspace}/registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename: 'gone-key' })
  })
  expect(response.status).toBe(404)
  expect(await db.getBlob(ctx, { workspace, name: 'registration' })).toBeNull()
})

it('registers an existing object', async () => {
  const response = await fetch(`${available}/upload/${workspace}/registered`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename: 'present-key' })
  })
  expect(response.status).toBe(200)
  expect(await db.getBlob(ctx, { workspace, name: 'registered' })).toMatchObject({ filename: 'present-key' })
})
