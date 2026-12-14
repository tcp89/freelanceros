CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name VARCHAR(120) NOT NULL, email VARCHAR(180) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL, business_name VARCHAR(180), phone VARCHAR(40), address TEXT, created_at TIMESTAMP DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL, email VARCHAR(180) NOT NULL, phone VARCHAR(40), company VARCHAR(180), notes TEXT,
  status VARCHAR(20) DEFAULT 'Active', archived_at TIMESTAMP, created_at TIMESTAMP DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE, name VARCHAR(180) NOT NULL, description TEXT,
  budget NUMERIC(12,2) NOT NULL DEFAULT 0, start_date DATE, deadline DATE NOT NULL,
  status VARCHAR(20) DEFAULT 'Pending', created_at TIMESTAMP DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS project_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title VARCHAR(180) NOT NULL, completed BOOLEAN DEFAULT FALSE, created_at TIMESTAMP DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE, project_id UUID REFERENCES projects(id),
  invoice_number VARCHAR(40) UNIQUE NOT NULL, issue_date DATE NOT NULL, due_date DATE NOT NULL,
  discount_percent NUMERIC(6,2) DEFAULT 0, tax_percent NUMERIC(6,2) DEFAULT 0,
  total_amount NUMERIC(12,2) NOT NULL, paid_amount NUMERIC(12,2) DEFAULT 0,
  status VARCHAR(20) DEFAULT 'Unpaid', created_at TIMESTAMP DEFAULT NOW(), updated_at TIMESTAMP DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description VARCHAR(255) NOT NULL, quantity NUMERIC(10,2) NOT NULL, unit_price NUMERIC(12,2) NOT NULL,
  line_total NUMERIC(12,2) NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, amount NUMERIC(12,2) NOT NULL,
  payment_date DATE NOT NULL, method VARCHAR(40) DEFAULT 'Bank transfer', reference VARCHAR(100),
  idempotency_key VARCHAR(100), created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(invoice_id, idempotency_key)
);
CREATE TABLE IF NOT EXISTS expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES projects(id), amount NUMERIC(12,2) NOT NULL,
  category VARCHAR(40) NOT NULL, expense_date DATE NOT NULL, description TEXT, created_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO users (id,name,email,password_hash,business_name,phone,address)
VALUES ('10000000-0000-4000-8000-000000000001','Neha Malhotra','demo@freelanceos.app','$2b$12$z/7C3sVqBKXEN3RnToOnDu3B1N/7w48Z7SNfrYzlp90950GhJV0dC','Malhotra Design Studio','+91 99876 54321','Pune, Maharashtra')
ON CONFLICT (email) DO NOTHING;

INSERT INTO clients (id,user_id,name,email,phone,company,notes,status) VALUES
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Kavya Nair','kavya@tridenttech.in','+91 98765 43210','Trident Technologies','Brand and web platform client','Active'),
('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','Aarav Shah','aarav@pixelcraft.in','+91 98220 18432','PixelCraft Labs','Product design retainer','Active'),
('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','Ishita Kapoor','ishita@indigoworks.in','+91 98450 77612','Indigo Works','Long-term design partner','Active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO projects (id,user_id,client_id,name,budget,deadline,status) VALUES
('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Brand Identity System',112000,'2026-12-20','In Progress'),
('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','Fintech Mobile App',168000,'2027-01-08','In Progress')
ON CONFLICT (id) DO NOTHING;

INSERT INTO invoices (id,user_id,client_id,project_id,invoice_number,issue_date,due_date,total_amount,paid_amount,status) VALUES
('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','INV-2026-014','2026-12-01','2026-12-15',112000,84000,'Partially Paid'),
('40000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','INV-2026-013','2026-11-28','2026-12-12',84000,42000,'Overdue')
ON CONFLICT (id) DO NOTHING;
