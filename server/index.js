import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { Decimal } from 'decimal.js'
import PDFDocument from 'pdfkit'
import { query, transaction } from './db.js'

const app = express()
app.use(helmet({ crossOriginResourcePolicy: false }))
app.use(cors())
app.use(express.json())
app.use(morgan('dev'))

const sign = (user) => jwt.sign({ id: user.id, email: user.email }, process.env.JWT_SECRET || 'dev-secret', { expiresIn: '7d' })
const auth = (req, res, next) => {
  try {
    const token = (req.headers.authorization || '').replace('Bearer ', '')
    req.user = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret')
    next()
  } catch {
    res.status(401).json({ error: 'Unauthorized' })
  }
}

app.get('/api/health', (req, res) => res.json({ status: 'ok' }))

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const { name, email, password, businessName } = req.body
    const normalizedName = typeof name === 'string' ? name.trim() : ''
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
    const normalizedBusinessName = typeof businessName === 'string' ? businessName.trim() : ''
    if (!normalizedName || normalizedName.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
      typeof password !== 'string' || password.length < 8 || normalizedBusinessName.length > 180) {
      return res.status(400).json({ error: 'Enter a valid name and email, and a password of at least 8 characters' })
    }
    const hash = await bcrypt.hash(password, 12)
    const result = await query(
      'INSERT INTO users (name,email,password_hash,business_name) VALUES ($1,$2,$3,$4) RETURNING id,name,email,business_name',
      [normalizedName, normalizedEmail, hash, normalizedBusinessName || null],
    )
    const createdUser = result.rows[0]
    const user = {
      id: createdUser.id,
      name: createdUser.name,
      email: createdUser.email,
      businessName: createdUser.business_name,
    }
    res.status(201).json({ token: sign(user), user })
  } catch (error) {
    if (error.code === '23505' || error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Email already registered' })
    }
    next(error)
  }
})

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const { email, password } = req.body
    const result = await query('SELECT * FROM users WHERE email=$1', [String(email || '').toLowerCase()])
    const user = result.rows[0]
    if (!user || !(await bcrypt.compare(password || '', user.password_hash))) return res.status(401).json({ error: 'Invalid credentials' })
    res.json({ token: sign(user), user: { id: user.id, name: user.name, email: user.email, businessName: user.business_name } })
  } catch (error) { next(error) }
})

app.get('/api/auth/me', auth, async (req, res, next) => {
  try {
    const result = await query('SELECT id,name,email,business_name,phone,address,gst FROM users WHERE id=$1', [req.user.id])
    if (!result.rows[0]) return res.status(404).json({ error:'User not found' })
    res.json(result.rows[0])
  } catch (error) { next(error) }
})

app.post('/api/ai/chat', auth, async (req, res, next) => {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) return res.status(503).json({ error: 'AI chat is not configured. Add GROQ_API_KEY to the server environment.' })

  const messages = req.body?.messages
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 12) {
    return res.status(400).json({ error: 'Send between 1 and 12 chat messages.' })
  }
  const validMessages = messages.every(message =>
    message && ['user', 'assistant'].includes(message.role) &&
    typeof message.content === 'string' && message.content.trim().length > 0 &&
    message.content.length <= 4000,
  )
  const totalLength = messages.reduce((total, message) => total + (typeof message?.content === 'string' ? message.content.length : 0), 0)
  if (!validMessages || totalLength > 12000 || messages[messages.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'Messages must contain valid user and assistant text, ending with your message.' })
  }

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: 'You are FreelanceOS Assistant. Give clear, concise, practical advice to freelancers about running their business. Do not claim access to the user’s account or business data unless they provide it in this chat.' },
          ...messages.map(message => ({ role: message.role, content: message.content.trim() })),
        ],
        temperature: 0.6,
        max_tokens: 600,
      }),
      signal: AbortSignal.timeout(30000),
    })
    if (!response.ok) {
      console.warn(`Groq chat request failed with status ${response.status}`)
      return res.status(502).json({ error: response.status === 429 ? 'AI service is busy. Please try again shortly.' : 'AI service could not complete the request.' })
    }

    const result = await response.json()
    const reply = result.choices?.[0]?.message?.content
    if (typeof reply !== 'string' || !reply.trim()) {
      return res.status(502).json({ error: 'AI service returned an empty reply. Please try again.' })
    }
    res.json({ reply: reply.trim() })
  } catch (error) { next(error) }
})

const listRoute = (table, order = 'created_at DESC') => app.get(`/api/${table}`, auth, async (req, res, next) => {
  try {
    let sql
    if (table === 'invoices') {
      sql=`SELECT i.*, c.name AS client_name, c.company AS client_company, p.name AS project_name
        FROM invoices i
        LEFT JOIN clients c ON c.id=i.client_id
        LEFT JOIN projects p ON p.id=i.project_id
        WHERE i.user_id=$1 ORDER BY i.created_at DESC`
    } else if (table === 'projects') {
      sql=`SELECT p.*, c.name AS client_name, c.company AS client_company
        FROM projects p LEFT JOIN clients c ON c.id=p.client_id
        WHERE p.user_id=$1 ORDER BY p.created_at DESC`
    } else if (table === 'clients') {
      sql=`SELECT c.*,
        COALESCE((SELECT SUM(p.amount) FROM payments p
          JOIN invoices pi ON pi.id=p.invoice_id
          WHERE pi.client_id=c.id),0) AS received,
        COALESCE((SELECT SUM(GREATEST(i.total_amount-COALESCE(i.paid_amount,0),0))
          FROM invoices i WHERE i.client_id=c.id),0) AS outstanding
        FROM clients c
        WHERE c.user_id=$1 ORDER BY c.created_at DESC`
    } else {
      sql=`SELECT * FROM ${table} WHERE user_id=$1 ORDER BY ${order}`
    }
    const result = await query(sql, [req.user.id])
    if (table === 'projects' && result.rows.length) {
      const tasks = await query(
        `SELECT t.* FROM project_tasks t JOIN projects p ON p.id=t.project_id
          WHERE p.user_id=$1 ORDER BY t.created_at,t.rowid`,
        [req.user.id],
      )
      const tasksByProject = new Map()
      for (const task of tasks.rows) {
        const projectTasks = tasksByProject.get(task.project_id) || []
        projectTasks.push({ id: task.id, title: task.title, completed: Boolean(task.completed) })
        tasksByProject.set(task.project_id, projectTasks)
      }
      for (const project of result.rows) project.tasks = tasksByProject.get(project.id) || []
    }
    if (table === 'invoices' && result.rows.length) {
      const items = await query(
        `SELECT item.* FROM invoice_items item JOIN invoices invoice ON invoice.id=item.invoice_id
          WHERE invoice.user_id=$1 ORDER BY item.rowid`,
        [req.user.id],
      )
      const itemsByInvoice = new Map()
      for (const item of items.rows) {
        const invoiceItems = itemsByInvoice.get(item.invoice_id) || []
        invoiceItems.push({ description: item.description, quantity: Number(item.quantity), unitPrice: Number(item.unit_price) })
        itemsByInvoice.set(item.invoice_id, invoiceItems)
      }
      for (const invoice of result.rows) invoice.items = itemsByInvoice.get(invoice.id) || []
    }
    if (table === 'expenses' && result.rows.length) {
      const projects = await query(
        `SELECT e.id, p.name AS project_name FROM expenses e
          LEFT JOIN projects p ON p.id=e.project_id WHERE e.user_id=$1`,
        [req.user.id],
      )
      const projectNames = new Map(projects.rows.map(expense => [expense.id, expense.project_name]))
      for (const expense of result.rows) expense.project_name = projectNames.get(expense.id) || null
    }
    res.json(result.rows)
  } catch (error) { next(error) }
})

listRoute('clients')
listRoute('projects')
listRoute('expenses')
listRoute('invoices')

app.get('/api/payments', auth, async (req, res, next) => {
  try {
    const result = await query(`SELECT p.*, i.invoice_number, c.name as client_name
      FROM payments p
      JOIN invoices i ON i.id=p.invoice_id
      JOIN clients c ON c.id=i.client_id
      WHERE p.user_id=$1 ORDER BY p.created_at DESC`, [req.user.id])
    res.json(result.rows)
  } catch (error) { next(error) }
})

app.post('/api/clients', auth, async (req, res, next) => {
  try {
    const { name, email, phone, company, notes, status = 'Active' } = req.body
    if (!name || !email) return res.status(400).json({ error: 'Name and email are required' })
    const r = await query('INSERT INTO clients (user_id,name,email,phone,company,notes,status) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *', [req.user.id,name,email,phone,company,notes,status])
    res.status(201).json(r.rows[0])
  } catch (error) { next(error) }
})

app.post('/api/projects', auth, async (req, res, next) => {
  try {
    const { clientId, name, description, budget, startDate, deadline, status = 'Pending' } = req.body
    if (!clientId || !name || !deadline) return res.status(400).json({ error: 'Client, name and deadline are required' })
    if (!['Pending', 'In Progress', 'Completed', 'Cancelled'].includes(status)) return res.status(400).json({ error: 'Invalid project status' })
    const owned = await query('SELECT id FROM clients WHERE id=$1 AND user_id=$2', [clientId, req.user.id])
    if (!owned.rows[0]) return res.status(404).json({ error: 'Client not found' })
    const r = await query('INSERT INTO projects (user_id,client_id,name,description,budget,start_date,deadline,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *', [req.user.id,clientId,name,description,new Decimal(budget || 0).toFixed(2),startDate || null,deadline,status])
    res.status(201).json(r.rows[0])
  } catch (error) { next(error) }
})

app.post('/api/invoices', auth, async (req, res, next) => {
  try {
    const { clientId, projectId, items = [], discount = 0, taxPercent = 0, issueDate, dueDate } = req.body
    if (!clientId || !issueDate || !dueDate || !items.length) return res.status(400).json({ error: 'Client, dates and at least one item are required' })
    const owned = await query('SELECT id FROM clients WHERE id=$1 AND user_id=$2', [clientId, req.user.id])
    if (!owned.rows[0]) return res.status(404).json({ error: 'Client not found' })
    if (projectId) {
      const project = await query('SELECT id FROM projects WHERE id=$1 AND user_id=$2 AND client_id=$3', [projectId, req.user.id, clientId])
      if (!project.rows[0]) return res.status(404).json({ error: 'Project not found for this client' })
    }
    const invoice = await transaction(async (client) => {
      const subtotal = items.reduce((sum, item) => sum.plus(new Decimal(item.quantity).times(item.unitPrice)), new Decimal(0))
      const discountAmount = subtotal.times(new Decimal(discount).div(100))
      const taxable = subtotal.minus(discountAmount)
      const total = taxable.plus(taxable.times(new Decimal(taxPercent).div(100)))
      const number = `INV-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`
      const ir = await client.query('INSERT INTO invoices (user_id,client_id,project_id,invoice_number,issue_date,due_date,discount_percent,tax_percent,total_amount,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *', [req.user.id,clientId,projectId || null,number,issueDate,dueDate,discount,taxPercent,total.toFixed(2),'Unpaid'])
      for (const item of items) {
        await client.query('INSERT INTO invoice_items (invoice_id,description,quantity,unit_price,line_total) VALUES ($1,$2,$3,$4,$5)', [ir.rows[0].id,item.description,item.quantity,item.unitPrice,new Decimal(item.quantity).times(item.unitPrice).toFixed(2)])
      }
      return ir.rows[0]
    })
    res.status(201).json(invoice)
  } catch (error) { next(error) }
})

app.post('/api/payments', auth, async (req, res, next) => {
  try {
    const { invoiceId, amount, paymentDate, method = 'Bank transfer', reference } = req.body
    const value = new Decimal(amount || 0)
    if (value.lte(0)) return res.status(400).json({ error: 'Payment amount must be positive' })
    const payment = await transaction(async (client) => {
      const ir = await client.query('SELECT * FROM invoices WHERE id=$1 AND user_id=$2 FOR UPDATE', [invoiceId, req.user.id])
      if (!ir.rows[0]) throw Object.assign(new Error('Invoice not found'), { status: 404 })
      const invoice = ir.rows[0]
      const existing = await client.query('SELECT COALESCE(SUM(amount),0) total FROM payments WHERE invoice_id=$1', [invoiceId])
      const paid = new Decimal(existing.rows[0].total)
      const outstanding = new Decimal(invoice.total_amount).minus(paid)
      if (value.gt(outstanding)) throw Object.assign(new Error('Payment exceeds outstanding balance'), { status: 400 })
      const pr = await client.query('INSERT INTO payments (invoice_id,user_id,amount,payment_date,method,reference) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [invoiceId,req.user.id,value.toFixed(2),paymentDate || new Date(),method,reference])
      const newPaid = paid.plus(value)
      const status = newPaid.gte(invoice.total_amount) ? 'Paid' : 'Partially Paid'
      await client.query('UPDATE invoices SET status=$1,paid_amount=$2,updated_at=NOW() WHERE id=$3', [status,newPaid.toFixed(2),invoiceId])
      return pr.rows[0]
    })
    res.status(201).json(payment)
  } catch (error) { if (error.status) return res.status(error.status).json({ error: error.message }); next(error) }
})

app.post('/api/expenses', auth, async (req, res, next) => {
  try {
    const { amount, category, date, description, projectId } = req.body
    if (!amount || !category || !date) return res.status(400).json({ error: 'Amount, category and date are required' })
    if (projectId) {
      const project = await query('SELECT id FROM projects WHERE id=$1 AND user_id=$2', [projectId, req.user.id])
      if (!project.rows[0]) return res.status(404).json({ error: 'Project not found' })
    }
    const r = await query('INSERT INTO expenses (user_id,project_id,amount,category,expense_date,description) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [req.user.id,projectId || null, new Decimal(amount).toFixed(2), category, date, description])
    res.status(201).json(r.rows[0])
  } catch (error) { next(error) }
})

app.patch('/api/profile', auth, async (req, res, next) => {
  try {
    const { name, businessName, email, phone, address } = req.body
    if (email) {
      const existing = await query('SELECT id FROM users WHERE email=$1 AND id<>$2', [email.toLowerCase(), req.user.id])
      if (existing.rows[0]) return res.status(409).json({ error: 'Email already in use' })
    }
    const { gst } = req.body
    const r = await query('UPDATE users SET name=COALESCE($1,name),business_name=COALESCE($2,business_name),email=COALESCE($3,email),phone=COALESCE($4,phone),address=COALESCE($5,address),gst=COALESCE($6,gst) WHERE id=$7 RETURNING id,name,email,business_name,phone,address,gst', [name || null,businessName || null,email ? email.toLowerCase() : null,phone || null,address || null,gst || null,req.user.id])
    res.json(r.rows[0])
  } catch (error) { next(error) }
})

app.patch('/api/clients/:id', auth, async (req, res, next) => {
  try {
    const { name, email, phone, company, notes, status } = req.body
    const r = await query('UPDATE clients SET name=COALESCE($1,name),email=COALESCE($2,email),phone=COALESCE($3,phone),company=COALESCE($4,company),notes=COALESCE($5,notes),status=COALESCE($6,status),archived_at=CASE WHEN $6=\'Archived\' THEN NOW() ELSE NULL END WHERE id=$7 AND user_id=$8 RETURNING *', [name || null,email || null,phone || null,company || null,notes || null,status || null,req.params.id,req.user.id])
    if (!r.rows[0]) return res.status(404).json({ error: 'Client not found' })
    res.json(r.rows[0])
  } catch (error) { next(error) }
})

app.delete('/api/clients/:id', auth, async (req, res, next) => {
  try {
    const r = await query('DELETE FROM clients WHERE id=$1 AND user_id=$2 RETURNING id', [req.params.id,req.user.id])
    if (!r.rows[0]) return res.status(404).json({ error: 'Client not found' })
    res.status(204).send()
  } catch (error) { next(error) }
})

app.patch('/api/projects/:id', auth, async (req, res, next) => {
  try {
    const { name, description, budget, startDate, deadline, status, clientId } = req.body
    if (clientId) {
      const client = await query('SELECT id FROM clients WHERE id=$1 AND user_id=$2', [clientId, req.user.id])
      if (!client.rows[0]) return res.status(404).json({ error: 'Client not found' })
    }
    const r = await query('UPDATE projects SET name=COALESCE($1,name),description=COALESCE($2,description),budget=COALESCE($3,budget),start_date=COALESCE($4,start_date),deadline=COALESCE($5,deadline),status=COALESCE($6,status),client_id=COALESCE($7,client_id) WHERE id=$8 AND user_id=$9 RETURNING *', [name || null,description ?? null,budget !== undefined ? new Decimal(budget).toFixed(2) : null,startDate ?? null,deadline || null,status || null,clientId || null,req.params.id,req.user.id])
    if (!r.rows[0]) return res.status(404).json({ error: 'Project not found' })
    res.json(r.rows[0])
  } catch (error) { next(error) }
})

app.delete('/api/projects/:id', auth, async (req, res, next) => {
  try {
    const r = await query('DELETE FROM projects WHERE id=$1 AND user_id=$2 RETURNING id', [req.params.id,req.user.id])
    if (!r.rows[0]) return res.status(404).json({ error: 'Project not found' })
    res.status(204).send()
  } catch (error) { next(error) }
})

app.put('/api/projects/:id/tasks', auth, async (req, res, next) => {
  try {
    await transaction(async (client) => {
      const owned = await client.query('SELECT id FROM projects WHERE id=$1 AND user_id=$2', [req.params.id,req.user.id])
      if (!owned.rows[0]) throw Object.assign(new Error('Project not found'), { status: 404 })
      await client.query('DELETE FROM project_tasks WHERE project_id=$1', [req.params.id])
      for (const task of Array.isArray(req.body.tasks) ? req.body.tasks : []) {
        await client.query('INSERT INTO project_tasks (project_id,title,completed) VALUES ($1,$2,$3)', [req.params.id,task.title,task.completed ? 1 : 0])
      }
      const progress = await client.query('SELECT COUNT(*) total,SUM(completed) done FROM project_tasks WHERE project_id=$1', [req.params.id])
      const total = Number(progress.rows[0].total)
      const done = Number(progress.rows[0].done || 0)
      const status = total > 0 && done === total ? 'Completed' : done > 0 ? 'In Progress' : 'Pending'
      await client.query('UPDATE projects SET status=$1 WHERE id=$2', [status,req.params.id])
    })
    res.json({ updated: true })
  } catch (error) { if (error.status) return res.status(error.status).json({ error:error.message }); next(error) }
})

app.patch('/api/invoices/:id', auth, async (req, res, next) => {
  try {
    const { issueDate, dueDate, clientId, projectId, items, discount, taxPercent } = req.body
    const updated = await transaction(async client => {
      const existing = await client.query('SELECT * FROM invoices WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id])
      if (!existing.rows[0]) throw Object.assign(new Error('Invoice not found'), { status: 404 })
      const invoice = existing.rows[0]
      const nextClientId = clientId || invoice.client_id
      const clientOwnership = await client.query('SELECT id FROM clients WHERE id=$1 AND user_id=$2', [nextClientId, req.user.id])
      if (!clientOwnership.rows[0]) throw Object.assign(new Error('Client not found'), { status:404 })
      if (projectId) {
        const project = await client.query('SELECT id FROM projects WHERE id=$1 AND user_id=$2 AND client_id=$3', [projectId, req.user.id, nextClientId])
        if (!project.rows[0]) throw Object.assign(new Error('Project not found for this client'), { status: 404 })
      }
      let totalAmount
      if (Array.isArray(items) && items.length) {
        const subtotal = items.reduce((sum, item) => sum.plus(new Decimal(item.quantity).times(item.unitPrice)), new Decimal(0))
        const discounted = subtotal.minus(subtotal.times(new Decimal(discount || 0).div(100)))
        totalAmount = discounted.plus(discounted.times(new Decimal(taxPercent || 0).div(100))).toFixed(2)
        if (new Decimal(invoice.paid_amount).gt(totalAmount)) throw Object.assign(new Error('Invoice total cannot be less than the amount already paid'), { status: 400 })
        await client.query('DELETE FROM invoice_items WHERE invoice_id=$1', [req.params.id])
        for (const item of items) {
          await client.query('INSERT INTO invoice_items (invoice_id,description,quantity,unit_price,line_total) VALUES ($1,$2,$3,$4,$5)', [req.params.id,item.description,item.quantity,item.unitPrice,new Decimal(item.quantity).times(item.unitPrice).toFixed(2)])
        }
      }
      const status = new Decimal(invoice.paid_amount).gte(totalAmount || invoice.total_amount) ? 'Paid' : new Decimal(invoice.paid_amount).gt(0) ? 'Partially Paid' : 'Unpaid'
      const result = await client.query('UPDATE invoices SET client_id=$1,issue_date=COALESCE($2,issue_date),due_date=COALESCE($3,due_date),project_id=$4,total_amount=COALESCE($5,total_amount),status=$6,updated_at=NOW() WHERE id=$7 AND user_id=$8 RETURNING *', [nextClientId,issueDate || null,dueDate || null,projectId === undefined ? invoice.project_id : projectId || null,totalAmount || null,status,req.params.id,req.user.id])
      return result.rows[0]
    })
    res.json(updated)
  } catch (error) { if (error.status) return res.status(error.status).json({ error: error.message }); next(error) }
})

app.delete('/api/invoices/:id', auth, async (req, res, next) => {
  try {
    const r = await query('DELETE FROM invoices WHERE id=$1 AND user_id=$2 RETURNING id', [req.params.id,req.user.id])
    if (!r.rows[0]) return res.status(404).json({ error: 'Invoice not found' })
    res.status(204).send()
  } catch (error) { next(error) }
})

app.patch('/api/payments/:id', auth, async (req, res, next) => {
  try {
    await transaction(async (client) => {
      const pr = await client.query('SELECT * FROM payments WHERE id=$1 AND user_id=$2 FOR UPDATE', [req.params.id,req.user.id])
      if (!pr.rows[0]) throw Object.assign(new Error('Payment not found'), { status:404 })
      const { amount, paymentDate, method, reference, invoiceId } = req.body
      const nextAmount = amount === undefined ? pr.rows[0].amount : new Decimal(amount).toFixed(2)
      const oldInvoiceId = pr.rows[0].invoice_id
      const newInvoiceId = invoiceId || oldInvoiceId
      const ir = await client.query('SELECT * FROM invoices WHERE id=$1 AND user_id=$2', [newInvoiceId,req.user.id])
      if (!ir.rows[0]) throw Object.assign(new Error('Invoice not found'), { status:404 })
      if (new Decimal(nextAmount).lte(0)) throw Object.assign(new Error('Payment amount must be positive'), { status:400 })
      const currentOnNewInvoice = await client.query('SELECT COALESCE(SUM(amount),0) total FROM payments WHERE invoice_id=$1 AND id<>$2', [newInvoiceId,req.params.id])
      if (new Decimal(currentOnNewInvoice.rows[0].total).plus(nextAmount).gt(ir.rows[0].total_amount)) throw Object.assign(new Error('Payment exceeds outstanding balance'), { status:400 })
      await client.query('UPDATE payments SET invoice_id=$1,amount=$2,payment_date=COALESCE($3,payment_date),method=COALESCE($4,method),reference=COALESCE($5,reference) WHERE id=$6', [newInvoiceId,nextAmount,paymentDate || null,method || null,reference || null,req.params.id])
      for (const affectedInvoiceId of new Set([oldInvoiceId, newInvoiceId])) {
        const sum = await client.query('SELECT COALESCE(SUM(amount),0) total FROM payments WHERE invoice_id=$1', [affectedInvoiceId])
        const affected = await client.query('SELECT total_amount FROM invoices WHERE id=$1 AND user_id=$2', [affectedInvoiceId,req.user.id])
        const paid = new Decimal(sum.rows[0].total)
        const status = paid.gte(affected.rows[0].total_amount) ? 'Paid' : paid.gt(0) ? 'Partially Paid' : 'Unpaid'
        await client.query('UPDATE invoices SET paid_amount=$1,status=$2,updated_at=NOW() WHERE id=$3', [paid.toFixed(2),status,affectedInvoiceId])
      }
    })
    res.json({ updated:true })
  } catch (error) { if (error.status) return res.status(error.status).json({ error:error.message }); next(error) }
})

app.delete('/api/payments/:id', auth, async (req, res, next) => {
  try {
    await transaction(async (client) => {
      const pr = await client.query('SELECT * FROM payments WHERE id=$1 AND user_id=$2 FOR UPDATE', [req.params.id,req.user.id])
      if (!pr.rows[0]) throw Object.assign(new Error('Payment not found'), { status:404 })
      await client.query('DELETE FROM payments WHERE id=$1', [req.params.id])
      const ir = await client.query('SELECT total_amount FROM invoices WHERE id=$1 AND user_id=$2 FOR UPDATE', [pr.rows[0].invoice_id,req.user.id])
      const sum = await client.query('SELECT COALESCE(SUM(amount),0) total FROM payments WHERE invoice_id=$1', [pr.rows[0].invoice_id])
      const paid = new Decimal(sum.rows[0].total)
      const status = paid.gte(ir.rows[0].total_amount) ? 'Paid' : paid.gt(0) ? 'Partially Paid' : 'Unpaid'
      await client.query('UPDATE invoices SET paid_amount=$1,status=$2,updated_at=NOW() WHERE id=$3', [paid.toFixed(2),status,pr.rows[0].invoice_id])
    })
    res.status(204).send()
  } catch (error) { if (error.status) return res.status(error.status).json({ error:error.message }); next(error) }
})

app.patch('/api/expenses/:id', auth, async (req, res, next) => {
  try {
    const { amount, category, date, description, projectId } = req.body
    if (projectId) {
      const project = await query('SELECT id FROM projects WHERE id=$1 AND user_id=$2', [projectId, req.user.id])
      if (!project.rows[0]) return res.status(404).json({ error: 'Project not found' })
    }
    const r = await query('UPDATE expenses SET amount=COALESCE($1,amount),category=COALESCE($2,category),expense_date=COALESCE($3,expense_date),description=COALESCE($4,description),project_id=$5 WHERE id=$6 AND user_id=$7 RETURNING *', [amount !== undefined ? new Decimal(amount).toFixed(2) : null,category || null,date || null,description ?? null,projectId || null,req.params.id,req.user.id])
    if (!r.rows[0]) return res.status(404).json({ error:'Expense not found' })
    res.json(r.rows[0])
  } catch (error) { next(error) }
})

app.delete('/api/expenses/:id', auth, async (req, res, next) => {
  try {
    const r = await query('DELETE FROM expenses WHERE id=$1 AND user_id=$2 RETURNING id', [req.params.id,req.user.id])
    if (!r.rows[0]) return res.status(404).json({ error:'Expense not found' })
    res.status(204).send()
  } catch (error) { next(error) }
})

app.get('/api/reports/dashboard', auth, async (req, res, next) => {
  try {
    const [payments, expenses, active, outstanding] = await Promise.all([
      query("SELECT COALESCE(SUM(amount),0) earnings FROM payments WHERE user_id=$1", [req.user.id]),
      query("SELECT COALESCE(SUM(amount),0) expenses FROM expenses WHERE user_id=$1", [req.user.id]),
      query("SELECT COUNT(*) active FROM projects WHERE user_id=$1 AND status='In Progress'", [req.user.id]),
      query("SELECT COALESCE(SUM(GREATEST(total_amount-paid_amount,0)),0) outstanding FROM invoices WHERE user_id=$1", [req.user.id]),
    ])
    res.json({ earnings: payments.rows[0].earnings, expenses: expenses.rows[0].expenses, netIncome: new Decimal(payments.rows[0].earnings).minus(expenses.rows[0].expenses).toFixed(2), activeProjects: Number(active.rows[0].active), outstanding: outstanding.rows[0].outstanding })
  } catch (error) { next(error) }
})

app.get('/api/invoices/:id/pdf', auth, async (req, res, next) => {
  try {
    const r = await query('SELECT i.*, c.name,c.company,c.email,u.business_name,u.name as user_name FROM invoices i JOIN clients c ON c.id=i.client_id JOIN users u ON u.id=i.user_id WHERE i.id=$1 AND i.user_id=$2', [req.params.id, req.user.id])
    if (!r.rows[0]) return res.status(404).json({ error: 'Invoice not found' })
    const invoice=r.rows[0]; res.setHeader('Content-Type','application/pdf'); res.setHeader('Content-Disposition',`attachment; filename="${invoice.invoice_number}.pdf"`)
    const doc=new PDFDocument({margin:50});doc.pipe(res);doc.fontSize(22).text(invoice.business_name || 'FreelanceOS');doc.moveDown();doc.fontSize(16).text(invoice.invoice_number);doc.fontSize(10).text(`Bill to: ${invoice.name} (${invoice.company||''})`);doc.text(`Issue: ${invoice.issue_date}  Due: ${invoice.due_date}`);doc.moveDown();doc.fontSize(12).text(`Total: $${invoice.total_amount}`,{align:'right'});doc.end()
  } catch (error) { next(error) }
})

app.use((error, req, res, _next) => { console.error(error); res.status(500).json({ error: 'Internal server error' }) })

const port = process.env.PORT || 4000
export { app }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  app.listen(port, () => console.log(`FreelanceOS API running on port ${port}`))
}
