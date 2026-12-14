# FreelanceOS

FreelanceOS is a full-stack freelancer business and finance workspace built with React, Vite, Tailwind CSS, Node.js, Express, SQLite, Recharts and a lightweight Flask AI service.

The demo is localized for an Indian freelancer, uses Indian names and displays monetary values in INR.

## Features

- JWT authentication and user-owned records
- Self-service account signup with securely hashed passwords
- Clients, projects, tasks and project progress
- Invoice line items, discounts, tax and PDF endpoint
- Partial/full payments with overpayment protection and transactions
- Expense tracking and financial reporting
- Dashboard charts and CSV export
- Template-based AI summaries and payment reminders
- Optional Groq-powered AI chat (configure `GROQ_API_KEY` on the server)
- Docker Compose deployment and demo workspace

## Quick start with Docker

```bash
docker compose up --build
```

Open:

- Web application: http://localhost:5173
- API: http://localhost:4000/api/health
- AI service: http://localhost:5000

The web application's demo login is available immediately:

- Email: `demo@freelanceos.app`
- Password: `demo123`

SQLite is stored at `data/freelanceos.sqlite`. Open this file with the VS Code SQLite extension to view tables and records. Copy `.env.example` to `.env` and change `JWT_SECRET` for production.

To enable the AI chat, add your Groq API key as `GROQ_API_KEY` in `.env` before starting the API or Docker Compose. The optional `GROQ_MODEL` setting defaults to `llama-3.3-70b-versatile`. The chat key stays on the server, and chat messages are not saved to the database.

## Local development

```bash
npm install
npm run dev:full
```

This starts the Vite app and Express API together. SQLite is created at `data/freelanceos.sqlite` automatically, and the development server proxies API requests to Express. Press Ctrl+C to stop both processes. To run either separately, use `npm run dev` for Vite or `npm run server` for the API.

The Groq chat feature is optional: set `GROQ_API_KEY` in `.env` to enable it. Without a key, the existing summaries and payment reminders continue to work.

The Flask service:

```bash
cd ai
python -m pip install -r requirements.txt
python app.py
```

## Tests

```bash
npm test
npm run build
npm run lint
```

Tests cover precise invoice totals, payment statuses and overpayment validation.

## Demo workflow

1. Sign in with the demo account.
   New users can select **Create an account** to register; their account is saved to SQLite.
2. Add a client.
3. Create a project and mark tasks complete.
4. Create an invoice from the project.
5. Record a full or partial payment.
6. Review the updated dashboard and financial reports.
7. Record expenses and generate an AI summary or reminder draft.

## Architecture

The React client calls the modular Express API. SQLite is the source of truth for users, clients, projects, tasks, invoices, payments and expenses. The database is stored in `data/freelanceos.sqlite`. Decimal.js protects monetary calculations. Payment and invoice mutations run in SQLite transactions. Flask is an optional lightweight service for template-based financial summaries and reminders; set `OPENAI_API_KEY` when adding an LLM integration.
