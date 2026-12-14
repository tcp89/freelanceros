import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

test('SQLite binds repeated numbered parameters and returns the updated row', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'freelanceos-sqlite-'))
  const previousPath = process.env.SQLITE_PATH
  process.env.SQLITE_PATH = path.join(directory, 'test.sqlite')
  let database

  try {
    const { query, sqliteDb } = await import('../server/db.js')
    database = sqliteDb
    const user = (await query('SELECT id FROM users WHERE email=$1', ['demo@freelanceos.app'])).rows[0]
    const created = await query(
      'INSERT INTO clients (user_id,name,email,company) VALUES ($1,$2,$3,$4) RETURNING *',
      [user.id, 'Before', 'sqlite-test@example.test', 'Before'],
    )
    const clientId = created.rows[0].id

    const updated = await query(
      "UPDATE clients SET name=COALESCE($1,name),status=COALESCE($2,status),archived_at=CASE WHEN $2='Archived' THEN NOW() ELSE NULL END WHERE id=$3 AND user_id=$4 RETURNING *",
      ['After', 'Archived', clientId, user.id],
    )

    assert.equal(updated.rows[0].name, 'After')
    assert.equal(updated.rows[0].status, 'Archived')
    assert.ok(updated.rows[0].archived_at)
  } finally {
    database?.close()
    if (previousPath === undefined) delete process.env.SQLITE_PATH
    else process.env.SQLITE_PATH = previousPath
    rmSync(directory, { recursive: true, force: true })
  }
})
