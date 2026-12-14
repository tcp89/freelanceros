import Database from 'better-sqlite3'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const databaseDir = path.resolve(process.cwd(), 'data')
fs.mkdirSync(databaseDir, { recursive: true })
const databasePath = process.env.SQLITE_PATH || path.join(databaseDir, 'freelanceos.sqlite')
const db = new Database(databasePath)
db.pragma('foreign_keys = ON')
db.pragma('journal_mode = WAL')
db.function('GREATEST', { deterministic: true, varargs: true }, (...values) => Math.max(...values.map(value => Number(value ?? 0))))

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL, business_name TEXT, phone TEXT, address TEXT, gst TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT, company TEXT, notes TEXT,
  status TEXT DEFAULT 'Active', archived_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL, description TEXT, budget NUMERIC(12,2) DEFAULT 0,
  start_date TEXT, deadline TEXT NOT NULL, status TEXT DEFAULT 'Pending',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS project_tasks (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL, completed INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id), invoice_number TEXT UNIQUE NOT NULL,
  issue_date TEXT NOT NULL, due_date TEXT NOT NULL, discount_percent NUMERIC(6,2) DEFAULT 0,
  tax_percent NUMERIC(6,2) DEFAULT 0, total_amount NUMERIC(12,2) NOT NULL,
  paid_amount NUMERIC(12,2) DEFAULT 0, status TEXT DEFAULT 'Unpaid',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS invoice_items (
  id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL, quantity NUMERIC(10,2) NOT NULL,
  unit_price NUMERIC(12,2) NOT NULL, line_total NUMERIC(12,2) NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, amount NUMERIC(12,2) NOT NULL,
  payment_date TEXT NOT NULL, method TEXT DEFAULT 'Bank transfer', reference TEXT,
  idempotency_key TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(invoice_id, idempotency_key)
);
CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id), amount NUMERIC(12,2) NOT NULL,
  category TEXT NOT NULL, expense_date TEXT NOT NULL, description TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`)

const userColumns = new Set(db.prepare('PRAGMA table_info(users)').all().map(column => column.name))
if (!userColumns.has('gst')) db.exec('ALTER TABLE users ADD COLUMN gst TEXT')

function convertSql(sql) {
  let converted = sql
    .replace(/\bNOW\(\)/gi, 'CURRENT_TIMESTAMP')
    .replace(/\s+FOR UPDATE/gi, '')
    .replace(/\s+RETURNING\s+\*/gi, '')
    .replace(/\s+RETURNING\s+[a-zA-Z0-9_,.]+/gi, '')
  converted = converted.replace(/\$(\d+)/g, '?')
  return converted
}

function normalizeParams(params) {
  if (!params) return []
  if (Array.isArray(params)) return params
  return [params]
}

function expandParams(sql, params) {
  const indexes = [...sql.matchAll(/\$(\d+)/g)].map(match => Number(match[1]) - 1)
  if (!indexes.length) return params
  return indexes.map(index => params[index])
}

function execute(sql, params) {
  const original = sql.trim()
  const converted = convertSql(original)
  const inputParams = normalizeParams(params)
  let finalParams = expandParams(original, inputParams)
  let insertId

  const insertMatch = converted.match(/^INSERT\s+INTO\s+(\w+)\s*\(([^)]+)\)/i)
  if (insertMatch) {
    const table = insertMatch[1]
    const columns = insertMatch[2]
    if (!/\bid\b/i.test(columns.split(',').map(s => s.trim()).join(','))) {
      insertId = crypto.randomUUID()
      converted.replace(/^INSERT\s+INTO\s+\w+\s*/, () => '')
      const fixed = converted.replace(
        /^INSERT\s+INTO\s+(\w+)\s*\(([^)]+)\)/i,
        `INSERT INTO $1 (id,$2)`,
      )
        .replace(/\)\s+VALUES\s*\(/i, ') VALUES (?,' )
      finalParams = [insertId, ...finalParams]
      const statement = db.prepare(fixed)
      const result = statement.run(...finalParams)
      if (original.match(/RETURNING/i)) {
        const row = db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(insertId)
        return { rows: row ? [row] : [], rowCount: result.changes }
      }
      return { rows: [], rowCount: result.changes }
    }
  }

  const statement = db.prepare(converted)
  if (/^(SELECT|WITH|PRAGMA)/i.test(converted)) {
    return { rows: statement.all(...finalParams), rowCount: undefined }
  }
  if (/^DELETE\s/i.test(converted) && /RETURNING/i.test(original)) {
    const tableMatch = original.match(/^DELETE\s+FROM\s+(?:ONLY\s+)?(\w+)/i)
    const idMatch = original.match(/WHERE\s+.*?id=\$(\d+)/i)
    let row
    if (tableMatch && idMatch) {
      const idIndex = Number(idMatch[1]) - 1
      row = db.prepare(`SELECT * FROM ${tableMatch[1]} WHERE id=?`).get(inputParams[idIndex])
    }
    const result = statement.run(...finalParams)
    return { rows: row ? [row] : [], rowCount: result.changes }
  }
  const result = statement.run(...finalParams)
  if (/RETURNING/i.test(original) || /UPDATE\s/.test(original)) {
    const returningMatch = original.match(/WHERE\s+id=\$(\d+)/i)
    if (returningMatch) {
      const index = Number(returningMatch[1]) - 1
      const id = inputParams[index]
      const tableMatch = original.match(/UPDATE\s+(?:ONLY\s+)?(\w+)/i)
      if (tableMatch) {
        const row = db.prepare(`SELECT * FROM ${tableMatch[1]} WHERE id=?`).get(id)
        if (row) return { rows: [row], rowCount: result.changes }
      }
    }
  }
  return { rows: [], rowCount: result.changes, lastInsertRowid: result.lastInsertRowid }
}

export const query = async (text, params) => execute(text, params)

export const transaction = async (callback) => {
  db.exec('BEGIN')
  const client = { query: async (text, params) => execute(text, params) }
  try {
    const result = await callback(client)
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export const sqliteDb = db

const demoPasswordHash = '$2b$12$z/7C3sVqBKXEN3RnToOnDu3B1N/7w48Z7SNfrYzlp90950GhJV0dC'
const demoUser = db.prepare('SELECT id FROM users WHERE email=?').get('demo@freelanceos.app')
if (!demoUser) {
  const seed = db.transaction(() => {
    const userId = crypto.randomUUID()
    db.prepare(`INSERT INTO users (id,name,email,password_hash,business_name,phone,address)
      VALUES (?,?,?,?,?,?,?)`).run(userId,'Neha Malhotra','demo@freelanceos.app',demoPasswordHash,'Malhotra Design Studio','+91 99876 54321','Pune, Maharashtra')

    const clients = [
      ['Kavya Nair','kavya@tridenttech.in','+91 98765 43210','Trident Technologies','Brand and web platform client'],
      ['Aarav Shah','aarav@pixelcraft.in','+91 98220 18432','PixelCraft Labs','Product design retainer'],
      ['Ishita Kapoor','ishita@indigoworks.in','+91 98450 77612','Indigo Works','Long-term design partner'],
    ]
    const clientIds=[]
    const insertClient=db.prepare(`INSERT INTO clients (id,user_id,name,email,phone,company,notes,status) VALUES (?,?,?,?,?,?,?,?)`)
    for (const c of clients) {
      const id=crypto.randomUUID()
      clientIds.push(id)
      insertClient.run(id,userId,c[0],c[1],c[2],c[3],c[4],'Active')
    }

    const insertProject=db.prepare(`INSERT INTO projects (id,user_id,client_id,name,budget,deadline,status) VALUES (?,?,?,?,?,?,?)`)
    const projectIds=[crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()]
    insertProject.run(projectIds[0],userId,clientIds[0],'Brand Identity System',112000,'2026-12-20','In Progress')
    insertProject.run(projectIds[1],userId,clientIds[1],'Fintech Mobile App',168000,'2027-01-08','In Progress')
    insertProject.run(projectIds[2],userId,clientIds[2],'Commerce Website',225000,'2026-11-30','Completed')

    const insertInvoice=db.prepare(`INSERT INTO invoices (id,user_id,client_id,project_id,invoice_number,issue_date,due_date,total_amount,paid_amount,status) VALUES (?,?,?,?,?,?,?,?,?,?)`)
    insertInvoice.run(crypto.randomUUID(),userId,clientIds[0],projectIds[0],'INV-2026-014','2026-12-01','2026-12-15',112000,84000,'Partially Paid')
    insertInvoice.run(crypto.randomUUID(),userId,clientIds[1],projectIds[1],'INV-2026-013','2026-11-28','2026-12-12',84000,42000,'Overdue')
    insertInvoice.run(crypto.randomUUID(),userId,clientIds[2],projectIds[2],'INV-2026-012','2026-11-15','2026-11-29',225000,225000,'Paid')

    const insertExpense=db.prepare(`INSERT INTO expenses (id,user_id,amount,category,expense_date,description) VALUES (?,?,?,?,?,?)`)
    insertExpense.run(crypto.randomUUID(),userId,1650,'Software','2026-12-10','Figma Professional')
    insertExpense.run(crypto.randomUUID(),userId,9800,'Office','2026-12-08','Indiranagar coworking desk')
    insertExpense.run(crypto.randomUUID(),userId,2400,'Software','2026-12-03','Adobe Creative Cloud')
  })
  seed()
}
