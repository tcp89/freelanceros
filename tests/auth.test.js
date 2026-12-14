import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import bcrypt from 'bcryptjs'
import test from 'node:test'

test('registration saves a user and returns an authenticated public profile', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'freelanceos-auth-'))
  const previousPath = process.env.SQLITE_PATH
  process.env.SQLITE_PATH = path.join(directory, 'test.sqlite')
  let server
  let database

  try {
    const [{ app }, { query, sqliteDb }] = await Promise.all([
      import('../server/index.js'),
      import('../server/db.js'),
    ])
    database = sqliteDb
    server = app.listen(0)
    await once(server, 'listening')
    const address = server.address()
    const baseUrl = `http://127.0.0.1:${address.port}/api/auth/register`
    const response = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: '  Morgan Lee  ',
        email: '  Morgan@Example.test ',
        password: 'secure-pass-123',
        businessName: '  Morgan Studio  ',
      }),
    })
    const body = await response.json()

    assert.equal(response.status, 201)
    assert.equal(body.user.name, 'Morgan Lee')
    assert.equal(body.user.email, 'morgan@example.test')
    assert.equal(body.user.businessName, 'Morgan Studio')
    assert.ok(body.token)
    assert.equal(Object.hasOwn(body.user, 'password_hash'), false)

    const saved = (await query('SELECT * FROM users WHERE email=$1', ['morgan@example.test'])).rows[0]
    assert.equal(saved.name, 'Morgan Lee')
    assert.equal(saved.business_name, 'Morgan Studio')
    assert.equal(await bcrypt.compare('secure-pass-123', saved.password_hash), true)

    const duplicateResponse = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Morgan Lee', email: 'MORGAN@example.test', password: 'secure-pass-123' }),
    })
    assert.equal(duplicateResponse.status, 409)

    const invalidResponse = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Morgan Lee', email: 'not-an-email', password: 'short' }),
    })
    assert.equal(invalidResponse.status, 400)
  } finally {
    if (server) await new Promise(resolve => server.close(resolve))
    database?.close()
    if (previousPath === undefined) delete process.env.SQLITE_PATH
    else process.env.SQLITE_PATH = previousPath
    rmSync(directory, { recursive: true, force: true })
  }
})
