import { Children, Fragment, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Users, FolderKanban, ReceiptText, CreditCard, WalletCards,
  BarChart3, Bot, Settings, Search, Bell, Plus, ArrowUpRight, ArrowDownRight,
  MoreHorizontal, Menu, X, CalendarDays, Check, Clock3,
  Download, Sparkles, Trash2, LogOut, Edit3, Archive, Eye, Sun, Moon, Send
} from 'lucide-react'
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { jsPDF } from 'jspdf'
import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || '/api'

async function loadDatabaseData(token) {
  const http = axios.create({ baseURL: API_URL, headers: { Authorization: `Bearer ${token}` } })
  const [me, clients, projects, invoices, expenses, payments] = await Promise.all([
    http.get('/auth/me'),
    http.get('/clients'),
    http.get('/projects'),
    http.get('/invoices'),
    http.get('/expenses'),
    http.get('/payments'),
  ])
  return {
    profile: {
      name: me.data.name || '',
      businessName: me.data.business_name || '',
      email: me.data.email || '',
      phone: me.data.phone || '',
      address: me.data.address || '',
      gst: me.data.gst || '',
    },
    clients: clients.data.map(c=>({id:c.id,name:c.name,company:c.company||'',email:c.email,phone:c.phone||'',received:Number(c.received||0),outstanding:Number(c.outstanding||0),status:c.status||'Active',notes:c.notes||''})),
    projects: projects.data.map(p=>{const taskList=(p.tasks||[]).map(task=>task.title);const done=(p.tasks||[]).filter(task=>task.completed).length;return {id:p.id,name:p.name,client:p.client_company||p.client_name||'',clientId:p.client_id,budget:Number(p.budget||0),status:p.status||'Pending',deadline:p.deadline?String(p.deadline).slice(0,10):'',progress:taskList.length?Math.round(done/taskList.length*100):0,tasks:taskList.length,done,taskList,completedTasks:(p.tasks||[]).map(task=>Boolean(task.completed)),description:p.description||''}}),
    invoices: invoices.data.map(i=>({uuid:i.id,id:i.invoice_number,client:i.client_company||i.client_name||'',clientId:i.client_id,project:i.project_name||'',projectId:i.project_id,issue:String(i.issue_date||'').slice(0,10),due:String(i.due_date||'').slice(0,10),total:Number(i.total_amount||0),paid:Number(i.paid_amount||0),status:i.status||'Unpaid',description:i.items?.[0]?.description||'',unitPrice:Number(i.items?.[0]?.unitPrice||i.total_amount||0),discountPercent:Number(i.discount_percent||0),taxPercent:Number(i.tax_percent||0)})),
    expenses: expenses.data.map(e=>({id:e.id,description:e.description||'',category:e.category,amount:Number(e.amount||0),date:String(e.expense_date||'').slice(0,10),project:e.project_name||'General',projectId:e.project_id||''})),
    payments: payments.data.map(p=>({uuid:p.id,id:p.id,invoice:p.invoice_number,client:p.client_name||'',amount:Number(p.amount||0),date:String(p.payment_date||'').slice(0,10),method:p.method||'Bank transfer'})),
  }
}

async function persistDatabase(method, path, body) {
  const token=localStorage.getItem('freelanceos_token')
  if (!token) throw new Error('You are signed out. Sign in again before saving changes.')
  const response=await axios({method,url:`${API_URL}${path}`,data:body,headers:{Authorization:`Bearer ${token}`}})
  window.dispatchEvent(new Event('freelanceos:database-changed'))
  return response
}

async function saveDatabaseAction(method, path, body, notify) {
  try {
    return await persistDatabase(method,path,body)
  } catch (error) {
    notify(error.response?.data?.error||error.message||'Could not save changes to the database.')
    return null
  }
}

const seed = {
  profile: { name: 'Neha Malhotra', businessName: 'Malhotra Design Studio', email: 'neha@malhotradesign.in', phone: '+91 99876 54321', address: 'Pune, Maharashtra', gst: '27ABCDE1234F1Z5' },
  clients: [
    { id: 1, name: 'Kavya Nair', company: 'Trident Technologies', email: 'kavya@tridenttech.in', phone: '+91 98765 43210', received: 148000, outstanding: 28000, status: 'Active', notes: 'Brand and web platform client' },
    { id: 2, name: 'Aarav Shah', company: 'PixelCraft Labs', email: 'aarav@pixelcraft.in', phone: '+91 98220 18432', received: 96000, outstanding: 42000, status: 'Active', notes: 'Product design retainer' },
    { id: 3, name: 'Ishita Kapoor', company: 'Indigo Works', email: 'ishita@indigoworks.in', phone: '+91 98450 77612', received: 225000, outstanding: 0, status: 'Active', notes: 'Long-term design partner' },
  ],
  projects: [
    { id: 1, name: 'Brand Identity System', client: 'Trident Technologies', budget: 112000, status: 'In Progress', deadline: '2026-12-20', progress: 72, tasks: 5, done: 4, taskList: ['Discovery call','Moodboards','Logo concepts','Brand guidelines','Presentation'] },
    { id: 2, name: 'Fintech Mobile App', client: 'PixelCraft Labs', budget: 168000, status: 'In Progress', deadline: '2027-01-08', progress: 50, tasks: 8, done: 4, taskList: ['Wireframes','User flows','UI kit','Dashboard','Payments','Onboarding','Prototype','Handoff'] },
    { id: 3, name: 'Commerce Website', client: 'Indigo Works', budget: 225000, status: 'Completed', deadline: '2026-11-30', progress: 100, tasks: 6, done: 6, taskList: ['Audit','Sitemap','Wireframes','Homepage','Checkout','Launch'] },
  ],
  invoices: [
    { id: 'INV-2026-014', client: 'Trident Technologies', project: 'Brand Identity System', issue: '2026-12-01', due: '2026-12-15', total: 112000, paid: 84000, status: 'Partially Paid' },
    { id: 'INV-2026-013', client: 'PixelCraft Labs', project: 'Fintech Mobile App', issue: '2026-11-28', due: '2026-12-12', total: 84000, paid: 42000, status: 'Overdue' },
    { id: 'INV-2026-012', client: 'Indigo Works', project: 'Commerce Website', issue: '2026-11-15', due: '2026-11-29', total: 225000, paid: 225000, status: 'Paid' },
  ],
  expenses: [
    { id: 1, description: 'Figma Professional', category: 'Software', amount: 1650, date: '2026-12-10', project: 'General' },
    { id: 2, description: 'Indiranagar coworking desk', category: 'Office', amount: 9800, date: '2026-12-08', project: 'General' },
    { id: 3, description: 'Adobe Creative Cloud', category: 'Software', amount: 2400, date: '2026-12-03', project: 'General' },
  ],
}

function currentDate(daysFromNow=0) {
  const date=new Date()
  date.setDate(date.getDate()+daysFromNow)
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
}

function currentPeriodLabel() {
  return new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric'}).format(new Date())
}

function dateDistance(value, reference=currentDate()) {
  const target=Date.parse(`${String(value||'').slice(0,10)}T00:00:00Z`)
  const start=Date.parse(`${reference}T00:00:00Z`)
  return Number.isFinite(target)?Math.round((target-start)/86400000):null
}

function monthlyCashFlow(data, now=new Date()) {
  const periods=Array.from({length:6},(_,index)=>{
    const date=new Date(now.getFullYear(),now.getMonth()-(5-index),1)
    const key=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`
    return {key,month:new Intl.DateTimeFormat('en-IN',{month:'short'}).format(date),income:0,expense:0}
  })
  const periodByKey=new Map(periods.map(period=>[period.key,period]))
  for(const payment of data.payments||[]){
    const period=periodByKey.get(String(payment.date||'').slice(0,7))
    if(period)period.income+=Number(payment.amount)||0
  }
  for(const expense of data.expenses||[]){
    const period=periodByKey.get(String(expense.date||'').slice(0,7))
    if(period)period.expense+=Number(expense.amount)||0
  }
  return periods.map(({month,income,expense})=>({month,income,expense}))
}

function money(v) { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(v) }

function recomputeClientTotals(clients, invoices) {
  return clients.map(client => {
    const company=String(client.company||'').trim()
    const matching=invoices.filter(invoice => String(invoice.client||'').trim().toLowerCase()===company.toLowerCase())
    return {
      ...client,
      received:matching.reduce((sum,invoice)=>sum+Number(invoice.paid||0),0),
      outstanding:matching.reduce((sum,invoice)=>sum+Math.max(0,Number(invoice.total||0)-Number(invoice.paid||0)),0),
    }
  })
}

function App() {
  const [loggedIn, setLoggedIn] = useState(() => Boolean(localStorage.getItem('freelanceos_token')))
  const [data, setData] = useState(() => JSON.parse(localStorage.getItem('freelanceos_data_v3') || 'null') || seed)
  const [apiToken,setApiToken]=useState(()=>localStorage.getItem('freelanceos_token')||'')
  const [sidebar, setSidebar] = useState(false)
  const [toast, setToast] = useState('')
  const [searchQuery,setSearchQuery]=useState('')
  const [notificationsOpen,setNotificationsOpen]=useState(false)
  const [theme,setTheme]=useState(()=>localStorage.getItem('freelanceos_theme')||'light')
  const [dataLoadState,setDataLoadState]=useState('idle')
  const [dataError,setDataError]=useState('')
  const [refreshKey,setRefreshKey]=useState(0)
  const dataStatus=apiToken?(dataLoadState==='idle'?'loading':dataLoadState):'ready'
  const notifications=[
    ...data.invoices.filter(invoice=>invoice.total>invoice.paid&&dateDistance(invoice.due)<0).map(invoice=>({key:invoice.uuid,title:'Invoice overdue',detail:`${invoice.id} is overdue by ${Math.abs(dateDistance(invoice.due))} days`,path:'/invoices'})),
    ...data.projects.filter(project=>project.status!=='Completed'&&dateDistance(project.deadline)>=0&&dateDistance(project.deadline)<=7).map(project=>({key:project.id,title:'Project deadline approaching',detail:`${project.name} is due in ${dateDistance(project.deadline)} days`,path:'/projects'})),
  ]
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    localStorage.setItem('freelanceos_theme',theme)
    document.documentElement.dataset.theme=theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#11120f':'#f7f6f2')
  }, [theme])
  useEffect(() => {
    if (!apiToken) return
    let active=true
    loadDatabaseData(apiToken)
      .then(dbData=>{if(active){setData(prev=>({...dbData,profile:dbData.profile.name?dbData.profile:prev.profile,payments:dbData.payments}));setDataLoadState('ready')}})
      .catch(error=>{if(active){setDataError(error.response?.data?.error||error.message||'Your saved workspace could not be refreshed.');setDataLoadState('error')}})
    return ()=>{active=false}
  }, [apiToken,refreshKey])
  useEffect(() => {
    const refresh=()=>setRefreshKey(key=>key+1)
    window.addEventListener('freelanceos:database-changed',refresh)
    return ()=>window.removeEventListener('freelanceos:database-changed',refresh)
  }, [])
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 2600); return () => clearTimeout(t) } }, [toast])

  const notify = (text) => setToast(text)
  const retryLoad = () => { setDataError('');setDataLoadState('loading');setRefreshKey(key=>key+1) }
  const logout = () => { localStorage.removeItem('freelanceos_token'); setApiToken('');setDataLoadState('idle');setLoggedIn(false);navigate('/') }
  const completeAuthentication = (result) => {
    localStorage.setItem('freelanceos_token',result.token)
    setApiToken(result.token)
    setDataLoadState('idle')
    setDataError('')
    setLoggedIn(true)
    navigate('/dashboard')
  }

  if (!loggedIn) return <Login
    theme={theme}
    onThemeChange={setTheme}
    onLogin={async (email,password) => {
      const result=await axios.post(`${API_URL}/auth/login`,{email,password})
      completeAuthentication(result.data)
    }}
    onRegister={async (name,email,password,businessName) => {
      const result=await axios.post(`${API_URL}/auth/register`,{name,email,password,businessName})
      completeAuthentication(result.data)
    }}
  />

  const navGroups = [
    {label:'Workspace',items:[['Dashboard','/dashboard',LayoutDashboard]]},
    {label:'Manage',items:[['Clients','/clients',Users],['Projects','/projects',FolderKanban],['Invoices','/invoices',ReceiptText],['Payments','/payments',CreditCard],['Expenses','/expenses',WalletCards]]},
    {label:'Review',items:[['Reports','/reports',BarChart3],['AI Assistant','/ai',Bot]]},
  ]

  return (
    <div className={`app-shell theme-${theme} min-h-screen bg-[#f5f7f6] text-[#17211e]`}>
      {toast && <div role="status" className="app-toast fixed right-5 top-5 z-50 px-4 py-3 text-sm">{toast}</div>}
      {sidebar && <div className="fixed inset-0 z-40 bg-black/20 lg:hidden" onClick={() => setSidebar(false)} />}
      <aside id="primary-navigation" className={`app-sidebar fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col border-r border-[#e3e8e5] bg-white transition-transform lg:translate-x-0 ${sidebar ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex h-[68px] items-center justify-between px-6">
          <div className="flex items-center"><span className="brand-mark mr-3">F</span><span className="text-[16px] font-semibold tracking-tight">FreelanceOS</span></div>
          <button onClick={()=>setSidebar(false)} className="icon-button sidebar-close lg:hidden" aria-label="Close navigation"><X size={16}/></button>
        </div>
        <nav className="flex-1 space-y-6 px-4 py-5">
          {navGroups.map(group=><section key={group.label}>
            <h2 className="nav-section-label">{group.label}</h2>
            <div className="space-y-1">{group.items.map(([label,path,Icon])=><Link key={path} to={path} onClick={()=>setSidebar(false)} aria-current={location.pathname===path?'page':undefined} className={`nav-link ${location.pathname===path?'is-active':''}`}><Icon size={16} strokeWidth={1.7}/>{label}</Link>)}</div>
          </section>)}
        </nav>
        <div className="sidebar-bottom">
          <button className="sidebar-action" onClick={()=>setTheme(theme==='light'?'dark':'light')} aria-label={`Switch to ${theme==='light'?'dark':'light'} theme`} aria-pressed={theme==='dark'}><span>{theme==='light'?<Moon size={16}/>:<Sun size={16}/>}</span>{theme==='light'?'Dark appearance':'Light appearance'}</button>
          <Link to="/settings" className="sidebar-action"><Settings size={16}/>Settings</Link>
          <div className="profile-block">
            <div className="profile-avatar">{data.profile?.name?.split(' ').map(n=>n[0]).join('').slice(0,2)||'NM'}</div>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{data.profile?.name||'Neha Malhotra'}</p><p className="truncate text-xs text-[#929e98]">{data.profile?.businessName||'Freelance workspace'}</p></div>
            <button onClick={logout} className="icon-button" aria-label="Log out" title="Log out"><LogOut size={16}/></button>
          </div>
        </div>
      </aside>

      <main className="lg:ml-[248px]">
        <header className="app-header sticky top-0 z-30 flex h-[64px] items-center justify-between border-b border-[#e3e8e5] bg-white/95 px-5 lg:px-8">
          <button onClick={() => setSidebar(!sidebar)} className="rounded-md p-2 lg:hidden" aria-label={sidebar?'Close navigation':'Open navigation'} aria-expanded={sidebar} aria-controls="primary-navigation"><Menu size={20}/></button>
          <div className="relative hidden w-[320px] md:block">
            <div className="flex items-center gap-2 rounded-lg border border-[#e2e7e4] bg-[#fafbfa] px-3 py-2">
              <Search size={16} className="text-[#9aa49f]"/>
              <input value={searchQuery} onChange={e=>setSearchQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){const q=searchQuery.toLowerCase();if(q.includes('client'))navigate('/clients');else if(q.includes('project'))navigate('/projects');else if(q.includes('invoice'))navigate('/invoices');else if(q.includes('expense'))navigate('/expenses');else if(q.includes('report'))navigate('/reports');setSearchQuery('')}}} className="w-full bg-transparent text-sm outline-none" placeholder="Search clients, projects, invoices"/>
            </div>
            {searchQuery && <div className="absolute left-0 right-0 top-12 z-50 rounded-lg border border-[#e2e7e4] bg-white p-2 shadow-xl">
              {[...data.clients.map(c=>({label:c.name,type:'Client',path:'/clients'})),...data.projects.map(p=>({label:p.name,type:'Project',path:'/projects'})),...data.invoices.map(i=>({label:i.id,type:'Invoice',path:'/invoices'}))]
                .filter(r=>r.label.toLowerCase().includes(searchQuery.toLowerCase())).slice(0,5).map(r=><button key={`${r.type}-${r.label}`} onClick={()=>{navigate(r.path);setSearchQuery('')}} className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-[#f5f7f6]"><span>{r.label}</span><span className="text-xs text-[#929e98]">{r.type}</span></button>)}
            </div>}
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <button onClick={()=>setNotificationsOpen(!notificationsOpen)} aria-label={`Notifications, ${notifications.length} alerts`} aria-expanded={notificationsOpen} className="relative rounded-md p-2 text-[#68736f] hover:bg-[#f3f5f4]"><Bell size={19}/>{notifications.length>0&&<span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#d85d45]"/>}</button>
              {notificationsOpen&&<div className="absolute right-0 top-12 z-50 w-80 rounded-xl border border-[#e2e7e4] bg-white p-2 shadow-xl"><p className="px-3 py-2 text-sm font-semibold">Notifications</p>{notifications.length?notifications.map(item=><button key={item.key} onClick={()=>{navigate(item.path);setNotificationsOpen(false)}} className="w-full rounded-lg px-3 py-3 text-left hover:bg-[#f5f7f6]"><p className="text-sm font-medium">{item.title}</p><p className="mt-1 text-xs text-[#929e98]">{item.detail}</p></button>):<p className="px-3 py-3 text-sm text-[#929e98]">You're all caught up.</p>}</div>}
            </div>
          </div>
        </header>
        {dataStatus==='loading'&&<div className="workspace-state" role="status" aria-live="polite"><span className="skeleton-line"/><span className="skeleton-line short"/>Syncing workspace</div>}
        {dataStatus==='error'&&<div className="workspace-error" role="alert"><span>{dataError}</span><button onClick={retryLoad}>Retry</button></div>}
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace/>}/>
          <Route path="/dashboard" element={<Dashboard data={data} notify={notify} navigate={navigate}/>}/>
          <Route path="/clients" element={<Clients data={data} notify={notify}/>}/>
          <Route path="/projects" element={<Projects data={data} notify={notify}/>}/>
          <Route path="/invoices" element={<Invoices data={data} notify={notify}/>}/>
          <Route path="/payments" element={<Payments data={data} notify={notify}/>}/>
          <Route path="/expenses" element={<Expenses data={data} notify={notify}/>}/>
          <Route path="/reports" element={<Reports data={data}/>}/>
          <Route path="/ai" element={<AI data={data}/>}/>
          <Route path="/settings" element={<SettingsPage data={data} setData={setData} notify={notify}/>}/>
        </Routes>
      </main>
    </div>
  )
}

function Login({ onLogin, onRegister, theme, onThemeChange }) {
  const [mode,setMode]=useState('login')
  const [name,setName]=useState('')
  const [businessName,setBusinessName]=useState('')
  const [email, setEmail] = useState('demo@freelanceos.app')
  const [password, setPassword] = useState('demo123')
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(false)
  const isRegistering=mode==='register'
  const switchMode=(nextMode)=>{
    setMode(nextMode)
    setName('')
    setBusinessName('')
    setEmail('')
    setPassword('')
    setError('')
  }
  return (
    <div className={`login-shell theme-${theme} grid min-h-screen bg-[#f5f7f6] lg:grid-cols-[1fr_480px]`}>
      <button className="login-theme-toggle" onClick={()=>onThemeChange(theme==='light'?'dark':'light')} aria-label={`Switch to ${theme==='light'?'dark':'light'} theme`} aria-pressed={theme==='dark'}>{theme==='light'?<Moon size={16}/>:<Sun size={16}/>}</button>
      <div className="login-art hidden items-center justify-center p-12 lg:flex">
        <div className="max-w-md"><span className="login-brand">FreelanceOS</span><h1 className="mt-8 text-5xl font-medium leading-tight">Run your freelance business with clarity.</h1><p className="mt-6 text-lg text-[#bdd0c7]">Clients, projects, invoices and finances—all in one focused workspace.</p></div>
      </div>
      <div className="flex items-center justify-center p-6"><div className="w-full max-w-[380px]">
        <div className="mb-10 lg:hidden"><span className="login-brand">FreelanceOS</span></div>
        <h2 className="text-3xl font-medium tracking-tight">{isRegistering?'Create your account':'Welcome back'}</h2>
        <p className="mt-2 text-sm text-[#7b8781]">{isRegistering?'Start managing your freelance business':'Sign in to your freelancer workspace'}</p>
        <form onSubmit={async(e) => {
          e.preventDefault()
          setError('')
          setLoading(true)
          try {
            if (isRegistering) await onRegister(name,email,password,businessName)
            else await onLogin(email,password)
          } catch(err) {
            setError(err.response?.data?.error||'Could not reach the database. Start the API server and try again.')
          } finally {
            setLoading(false)
          }
        }} className="mt-8 space-y-5">
          {isRegistering&&<>
            <label className="block text-sm font-medium">Full name<input value={name} onChange={e=>setName(e.target.value)} type="text" autoComplete="name" maxLength={120} required className="mt-2 w-full rounded-lg border border-[#dde4e0] bg-white px-3 py-3 outline-none focus:border-[#5a9b80]"/></label>
            <label className="block text-sm font-medium">Business name <span className="font-normal text-[#95a09b]">(optional)</span><input value={businessName} onChange={e=>setBusinessName(e.target.value)} type="text" autoComplete="organization" maxLength={180} className="mt-2 w-full rounded-lg border border-[#dde4e0] bg-white px-3 py-3 outline-none focus:border-[#5a9b80]"/></label>
          </>}
          <label className="block text-sm font-medium">Email<input value={email} onChange={e=>setEmail(e.target.value)} type="email" autoComplete="email" required className="mt-2 w-full rounded-lg border border-[#dde4e0] bg-white px-3 py-3 outline-none focus:border-[#5a9b80]"/></label>
          <label className="block text-sm font-medium">Password<input value={password} onChange={e=>setPassword(e.target.value)} type="password" autoComplete={isRegistering?'new-password':'current-password'} minLength={isRegistering?8:undefined} required className="mt-2 w-full rounded-lg border border-[#dde4e0] bg-white px-3 py-3 outline-none focus:border-[#5a9b80]"/>{isRegistering&&<span className="mt-1 block text-xs font-normal text-[#95a09b]">Use at least 8 characters.</span>}</label>
          {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
          <button disabled={loading} className="primary-button w-full py-3 text-sm font-medium">{loading?(isRegistering?'Creating account…':'Connecting…'):(isRegistering?'Create account':'Sign in')}</button>
        </form>
        {isRegistering
          ? <p className="mt-5 text-center text-sm text-[#7b8781]">Already have an account? <button type="button" onClick={()=>switchMode('login')} className="font-medium text-[#4e5d88] hover:underline">Sign in</button></p>
          : <><p className="mt-5 text-center text-xs text-[#95a09b]">Demo credentials are pre-filled</p><p className="mt-4 text-center text-sm text-[#7b8781]">New to FreelanceOS? <button type="button" onClick={()=>switchMode('register')} className="font-medium text-[#4e5d88] hover:underline">Create an account</button></p></>}
      </div></div>
    </div>
  )
}

function Page({ title, subtitle, action, children }) {
  return <div className="app-page mx-auto max-w-[1500px] p-5 md:p-8"><div className="mb-7 flex items-start justify-between">{title ? <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{subtitle && <p className="mt-1 text-sm text-[#829087]">{subtitle}</p>}</div> : <div/>}{action}</div>{children}</div>
}

function StatCard({ label, value, change, positive=true, icon: Icon }) {
  const trendingUp=String(change||'').trim().startsWith('+')
  const TrendIcon=trendingUp?ArrowUpRight:ArrowDownRight
  return <div className="stat-card"><div className="flex items-center justify-between"><p className="text-sm font-medium text-[#77847e]">{label}</p>{Icon && <Icon size={17}/>}</div><p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p>{change && <p className={`mt-2 flex items-center gap-1 text-xs ${positive ? 'trend-positive' : 'trend-negative'}`}><TrendIcon size={13}/><span className="font-semibold">{change}</span><span className="text-[#98a39e]">vs last month</span></p>}</div>
}

function Dashboard({ data, navigate }) {
  const outstanding = data.invoices.reduce((a,i)=>a+i.total-i.paid,0)
  const earnings = data.invoices.reduce((sum,i)=>sum+i.paid,0)
  const expenses = data.expenses.reduce((sum,e)=>sum+e.amount,0)
  const netIncome=earnings-expenses
  const chartData=monthlyCashFlow(data)
  const sparkValues=chartData.map(point=>point.income-point.expense)
  const hasFinancialData=chartData.some(point=>point.income||point.expense)
  return <Page title="Overview" subtitle={currentPeriodLabel()} action={<button onClick={()=>navigate('/invoices')} className="primary-button flex items-center gap-2 px-3 py-2 text-sm font-medium"><Plus size={16}/>New invoice</button>}>
    <section className="dashboard-financials">
      <div className="net-income-block">
        <div><p className="eyebrow">Net income</p><p className="net-income-value">{money(netIncome)}</p><p className="net-income-note">All-time total</p></div>
        <svg className="dashboard-sparkline" viewBox="0 0 160 48" role="img" aria-label="Net income trend over the last six months"><polyline points={sparklinePoints(sparkValues)} fill="none" stroke="var(--text-quiet)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </div>
      <div className="inline-stats">
        <div><span>Total collected</span><strong>{money(earnings)}</strong></div>
        <div><span>Outstanding</span><strong>{money(outstanding)}</strong></div>
        <div><span>Expenses</span><strong>{money(expenses)}</strong></div>
      </div>
    </section>
    <section className="dashboard-content-grid">
      <div className="dashboard-chart-section">
        <div className="section-heading"><div><h2>Cash flow</h2><p>Income and expenses · last six months</p></div>{hasFinancialData&&<div className="chart-legend"><span><i className="legend-accent"/>Income</span><span><i className="legend-neutral"/>Expenses</span></div>}</div>
        {hasFinancialData?<div className="h-[250px]"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{top:12,right:8,bottom:0,left:0}}><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{fontSize:12,fill:'var(--text-muted)'}}/><YAxis axisLine={false} tickLine={false} tickFormatter={compactRupees} tick={{fontSize:12,fill:'var(--text-muted)'}} width={54}/><Tooltip formatter={value=>money(value)} contentStyle={{background:'var(--surface)',border:'1px solid var(--line)',borderRadius:6}}/><Area type="monotone" dataKey="income" name="Income" stroke="var(--accent)" fill="transparent" strokeWidth={2.2} activeDot={{r:4}}/><Area type="monotone" dataKey="expense" name="Expenses" stroke="var(--chart-neutral)" fill="transparent" strokeWidth={1.8} activeDot={{r:3}}/></AreaChart></ResponsiveContainer></div>:<EmptyState title="No financial activity yet" detail="Invoices and expenses will appear here as you record them."/>}
      </div>
      <div className="dashboard-projects-section">
        <div className="section-heading"><div><h2>Active projects</h2><p>{data.projects.filter(p=>p.status!=='Completed').length} in progress</p></div><button onClick={()=>navigate('/projects')} className="text-sm font-medium">View all</button></div>
        {data.projects.filter(p=>p.status!=='Completed').length ? <div className="project-summary-list">{data.projects.filter(p=>p.status!=='Completed').map(p=><div className="project-summary" key={p.id}><div className="flex items-start justify-between gap-4"><div><p className="font-medium">{p.name}</p><p className="mt-1 text-xs text-[#929e98]">{p.client}</p></div><span className="text-xs tabular-nums">{p.progress}%</span></div><div className="project-progress-track"><div style={{width:`${p.progress}%`}}/></div></div>)}</div> : <EmptyState title="No active projects" detail="Projects you start will appear here."/>}
      </div>
    </section>
    <section className="dashboard-invoices-section">
      <div className="section-heading"><div><h2>Recent invoices</h2><p>Latest client billing activity</p></div><button onClick={()=>navigate('/invoices')} className="text-sm font-medium">View all</button></div>
      <Table className="invoice-table" headers={['Invoice','Client','Due date','Amount','Status']}><InvoiceRows invoices={data.invoices.slice(0,4)}/></Table>
    </section>
  </Page>
}

function sparklinePoints(values) {
  const min=Math.min(...values),max=Math.max(...values),range=max-min||1
  return values.map((value,index)=>`${(index/(values.length-1))*160},${44-((value-min)/range)*36}`).join(' ')
}

function compactRupees(value) {
  const amount=Number(value)||0
  if(Math.abs(amount)>=100000)return `₹${(amount/100000).toFixed(Math.abs(amount)%100000>=5000?1:0)}L`
  if(Math.abs(amount)>=1000)return `₹${Math.round(amount/1000)}K`
  return `₹${amount}`
}

function Table({ headers, children, className='', isEmpty=false, emptyMessage='No records yet', emptyDetail='New records will appear here.' }) {
  const inferredClass=className||(headers[0]==='Client'?'client-table':headers.includes('Paid')?'invoices-table':headers.includes('Received')?'payment-table':headers[0]==='Description'?'expense-table':'')
  const noRows=isEmpty||(children?.type===Fragment&&Children.count(children.props.children)===0)
  return <div className={`table-wrap ${inferredClass}`}><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{noRows?<tr><td colSpan={headers.length}><EmptyState title={emptyMessage} detail={emptyDetail}/></td></tr>:children}</tbody></table></div>
}
function Status({ value }) {
  const tone=['Paid','Completed','Active'].includes(value)?'positive':['Overdue','Cancelled'].includes(value)?'negative':['Pending','Partially Paid'].includes(value)?'warning':'neutral'
  return <span className={`status-label status-${tone}`}><i aria-hidden="true"/>{value}</span>
}
function EmptyState({ title, detail }) { return <div className="empty-state"><p>{title}</p>{detail&&<span>{detail}</span>}</div> }
function InvoiceRows({ invoices }) { return invoices.length ? <>{invoices.map(i=><tr key={i.id} className="hover:bg-[#fafbfa]"><td className="font-medium">{i.id}</td><td>{i.client}</td><td className="text-muted">{i.due}</td><td className="amount-cell">{money(i.total)}</td><td><Status value={i.status}/></td></tr>)}</> : <tr><td colSpan="5"><EmptyState title="No invoices yet" detail="Create an invoice to see billing activity here."/></td></tr> }

function Modal({ title, children, onClose }) {
  return <div className="modal-overlay fixed inset-0 z-[60] flex items-center justify-center p-4" onMouseDown={onClose}><div onMouseDown={e=>e.stopPropagation()} className="modal-panel max-h-[90vh] w-full max-w-lg overflow-auto"><div className="flex items-center justify-between border-b border-[#edf0ee] px-6 py-4"><h2 className="font-semibold">{title}</h2><button onClick={onClose} className="rounded p-1 text-[#87938d]" aria-label="Close dialog"><X size={18}/></button></div><div className="p-6">{children}</div></div></div>
}

function Field({ label, children, full=false }) { return <label className={`block ${full?'sm:col-span-2':''}`}><span className="mb-2 block text-xs font-medium text-[#68736f]">{label}</span>{children}</label> }
const inputClass = "w-full rounded-lg border border-[#dde4e0] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#68a488]"

function RowMenu({ items }) {
  const [open,setOpen]=useState(false)
  const [position,setPosition]=useState({top:0,left:0})
  const buttonRef=useRef(null)
  const menuRef=useRef(null)

  useEffect(()=>{
    if (!open) return
    const closeOutside=(event)=>{
      if (menuRef.current?.contains(event.target) || buttonRef.current?.contains(event.target)) return
      setOpen(false)
    }
    document.addEventListener('pointerdown',closeOutside)
    return ()=>{
      document.removeEventListener('pointerdown',closeOutside)
    }
  },[open])

  const toggle=()=>{
    if (open) { setOpen(false); return }
    const rect=buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    const menuWidth=176
    setPosition({
      top:Math.min(rect.bottom+6,window.innerHeight-220),
      left:Math.max(8,Math.min(rect.right-menuWidth,window.innerWidth-menuWidth-8)),
    })
    setOpen(true)
  }

  return (
    <div className="relative">
      <button ref={buttonRef} type="button" onClick={toggle} className="rounded-md p-1.5 text-[#87938d] hover:bg-[#edf1ef]" aria-expanded={open}>
        <MoreHorizontal size={18}/>
      </button>
      {open && createPortal(
        <div ref={menuRef} style={{top:position.top,left:position.left}} className="row-menu-popup fixed z-[100] w-44 rounded-lg border border-[#e2e7e4] bg-white py-1 shadow-xl">
          {items.map((item,i)=>item===null ? (
            <div key={i} className="my-1 border-t border-[#edf0ee]" />
          ) : (
            <button
              key={item.label}
              type="button"
              onClick={()=>{setOpen(false);item.onClick()}}
              className={`row-menu-item flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${item.danger?'text-red-600 hover:bg-red-50':'text-[#596760] hover:bg-[#f5f7f6]'}`}
            >
              {item.icon}{item.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  )
}

function Clients({ data,notify }) {
  const [open,setOpen]=useState(false), [search,setSearch]=useState(''), [editing,setEditing]=useState(null), [viewing,setViewing]=useState(null)
  const clientRows=recomputeClientTotals(data.clients,data.invoices)
  const filtered=clientRows.filter(c=>`${c.name} ${c.company}`.toLowerCase().includes(search.toLowerCase()))
  const save=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const values={name:f.get('name'),company:f.get('company'),email:f.get('email'),phone:f.get('phone'),notes:f.get('notes')};const result=await saveDatabaseAction(editing?'patch':'post',editing?`/clients/${editing.id}`:'/clients',values,notify);if(!result)return;setEditing(null);setOpen(false);notify(editing?'Client updated':'Client added')}
  const remove=async c=>{if(!window.confirm(`Delete ${c.name}?`))return;const result=await saveDatabaseAction('delete',`/clients/${c.id}`,undefined,notify);if(result)notify('Client deleted')}
  const toggleArchive=async c=>{const status=c.status==='Active'?'Archived':'Active';const result=await saveDatabaseAction('patch',`/clients/${c.id}`,{status},notify);if(result)notify(status==='Archived'?'Client archived':'Client restored')}
  return <Page title="Clients" subtitle={`${data.clients.filter(c=>c.status==='Active').length} active clients`} action={<button onClick={()=>setOpen(true)} className="primary-button flex items-center gap-2 px-3 py-2 text-sm font-medium"><Plus size={16}/>Add client</button>}><div className="mb-4"><div className="search-field flex w-full max-w-sm items-center gap-2"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search clients" className="w-full text-sm outline-none"/></div></div><Table className="client-table" emptyMessage={search?'No matching clients':'No clients yet'} emptyDetail={search?'Try a different search.':'Add your first client to start tracking work.'} isEmpty={!filtered.length} headers={['Client','Email','Phone','Received','Outstanding','Status','']}><>{filtered.map(c=><tr key={c.id}><td><div className="flex items-center gap-3"><div className="client-avatar">{c.name.split(' ').map(n=>n[0]).join('')}</div><div><p className="text-sm font-medium">{c.name}</p><p className="mt-0.5 text-xs text-[#929e98]">{c.company}</p></div></div></td><td className="text-sm text-[#68736f]">{c.email}</td><td className="text-sm text-[#68736f]">{c.phone}</td><td className="amount-cell">{money(c.received)}</td><td className="amount-cell">{money(c.outstanding)}</td><td><Status value={c.status}/></td><td><RowMenu items={[{label:'View details',icon:<Eye size={15}/>,onClick:()=>setViewing(c)},{label:'Edit client',icon:<Edit3 size={15}/>,onClick:()=>setEditing(c)},{label:c.status==='Active'?'Archive':'Restore',icon:<Archive size={15}/>,onClick:()=>{  toggleArchive(c)}},null,{label:'Delete',icon:<Trash2 size={15}/>,danger:true,onClick:()=>remove(c)}]}/></td></tr>)}</></Table>{(open||editing)&&<Modal title={editing?'Edit client':'Add client'} onClose={()=>{setOpen(false);setEditing(null)}}><form onSubmit={save} className="grid gap-4 sm:grid-cols-2"><Field label="Name"><input name="name" defaultValue={editing?.name||''} required className={inputClass}/></Field><Field label="Company"><input name="company" defaultValue={editing?.company||''} className={inputClass}/></Field><Field label="Email"><input name="email" type="email" defaultValue={editing?.email||''} required className={inputClass}/></Field><Field label="Phone"><input name="phone" defaultValue={editing?.phone||''} className={inputClass}/></Field><Field label="Notes" full><textarea name="notes" defaultValue={editing?.notes||''} rows="3" className={inputClass}/></Field><div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={()=>{setOpen(false);setEditing(null)}} className="rounded-lg border border-[#dde4e0] px-4 py-2 text-sm">Cancel</button><button className="primary-button px-4 py-2 text-sm font-medium">{editing?'Save changes':'Add client'}</button></div></form></Modal>}{viewing&&<Modal title="Client details" onClose={()=>setViewing(null)}><div className="space-y-4 text-sm"><div><p className="text-xs text-[#929e98]">Client</p><p className="mt-1 font-semibold">{viewing.name}</p></div><div className="grid grid-cols-2 gap-4"><div><p className="text-xs text-[#929e98]">Company</p><p className="mt-1">{viewing.company}</p></div><div><p className="text-xs text-[#929e98]">Status</p><div className="mt-1"><Status value={viewing.status}/></div></div></div><div><p className="text-xs text-[#929e98]">Email</p><p className="mt-1">{viewing.email}</p></div><div><p className="text-xs text-[#929e98]">Phone</p><p className="mt-1">{viewing.phone}</p></div><div><p className="text-xs text-[#929e98]">Notes</p><p className="mt-1 text-[#68736f]">{viewing.notes||'No notes'}</p></div><div className="client-detail-totals grid grid-cols-2 gap-3 p-4"><div><p className="text-xs text-[#929e98]">Received</p><p className="mt-1 font-semibold">{money(viewing.received)}</p></div><div><p className="text-xs text-[#929e98]">Outstanding</p><p className="mt-1 font-semibold">{money(viewing.outstanding)}</p></div></div></div></Modal>}</Page>
}

function Projects({ data,notify }) {
  const [open,setOpen]=useState(false),[editing,setEditing]=useState(null),[taskProject,setTaskProject]=useState(null),[selected,setSelected]=useState(null)
  const save=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const values={name:f.get('name'),client:f.get('client'),budget:Number(f.get('budget')),deadline:f.get('deadline'),description:f.get('description'),status:f.get('status')||'Pending'};const client=data.clients.find(c=>c.company===values.client);if(!client)return notify('Select a valid client before saving this project');const body={clientId:client.id,name:values.name,description:values.description,budget:values.budget,deadline:values.deadline,status:values.status};const result=await saveDatabaseAction(editing?'patch':'post',editing?`/projects/${editing.id}`:'/projects',body,notify);if(!result)return;setEditing(null);setOpen(false);notify(editing?'Project updated':'Project created')}
  const toggleTask=async(projectId,index)=>{const project=data.projects.find(p=>p.id===projectId);if(!project)return;const completedTasks=[...(project.completedTasks||project.taskList.map((_,i)=>i<project.done))];completedTasks[index]=!completedTasks[index];const result=await saveDatabaseAction('put',`/projects/${project.id}/tasks`,{tasks:project.taskList.map((title,i)=>({title,completed:completedTasks[i]}))},notify);if(result)notify('Task progress updated')}
  const saveTasks=async e=>{e.preventDefault();const tasks=Object.fromEntries(new FormData(e.currentTarget)).tasks;const list=String(tasks||'').split('\n').map(s=>s.trim()).filter(Boolean);const previous=taskProject.completedTasks||taskProject.taskList.map((_,i)=>i<taskProject.done);const result=await saveDatabaseAction('put',`/projects/${taskProject.id}/tasks`,{tasks:list.map((title,i)=>({title,completed:Boolean(previous[i])}))},notify);if(!result)return;setTaskProject(null);notify('Tasks updated')}
  const remove=async p=>{if(!window.confirm(`Delete ${p.name}?`))return;const result=await saveDatabaseAction('delete',`/projects/${p.id}`,undefined,notify);if(result)notify('Project deleted')}
  const active=data.projects.filter(p=>p.status==='In Progress'||p.status==='Pending'),completed=data.projects.filter(p=>p.status==='Completed')
  const Card=({p})=><div className="rounded-xl border border-[#e4e9e6] bg-white p-5"><div className="flex items-start justify-between"><div><h3 className="font-semibold">{p.name}</h3><p className="mt-1 text-xs text-[#929e98]">{p.client}</p></div><RowMenu items={[{label:'View tasks',icon:<Check size={15}/>,onClick:()=>setSelected(selected===p.id?null:p.id)},{label:'Add / edit tasks',icon:<Plus size={15}/>,onClick:()=>setTaskProject(p)},{label:'Edit project',icon:<Edit3 size={15}/>,onClick:()=>setEditing(p)},null,{label:'Delete',icon:<Trash2 size={15}/>,danger:true,onClick:()=>remove(p)}]}/></div><div className="mt-5 flex items-center justify-between text-sm"><Status value={p.status}/><span className="font-medium">{money(p.budget)}</span></div><div className="mt-5"><div className="mb-2 flex justify-between text-xs"><span className="text-[#929e98]">Progress</span><span>{p.progress}%</span></div><div className="h-1.5 rounded-full bg-[#edf1ef]"><div className={`h-full rounded-full ${p.status==='Completed'?'bg-[#267557]':'bg-[#3a9270]'}`} style={{width:`${p.progress}%`}}/></div></div>{selected===p.id&&<div className="mt-4 space-y-2 border-t border-[#edf0ee] pt-4">{p.taskList?.length?(p.taskList.map((task,i)=>{const completed=p.completedTasks?.[i]??i<p.done;return <button key={task} onClick={()=>toggleTask(p.id,i)} className="flex w-full items-center gap-2 text-left text-xs text-[#68736f]"><span className={`flex h-4 w-4 items-center justify-center rounded border ${completed?'border-[#3a9270] bg-[#3a9270] text-white':'border-[#ccd6d1]'}`}>{completed&&<Check size={11}/>}</span>{task}</button>})):<button onClick={()=>setTaskProject(p)} className="text-xs font-medium text-[#25845d]">Add the first task</button>}</div>}<div className="mt-5 flex items-center justify-between border-t border-[#edf0ee] pt-4 text-xs text-[#929e98]"><span className="flex items-center gap-1"><Check size={13}/>{p.done}/{p.tasks||p.taskList?.length||0} tasks</span><span className="flex items-center gap-1"><CalendarDays size={13}/>{p.deadline}</span></div></div>
  return <Page title="Projects" subtitle={`${active.length} active · ${completed.length} complete`} action={<button onClick={()=>setOpen(true)} className="primary-button flex items-center gap-2 px-3 py-2 text-sm font-medium"><Plus size={16}/>New project</button>}><div className="mb-5 flex items-center gap-2 text-sm"><span className="rounded-full bg-[#edf4f1] px-3 py-1.5 font-medium text-[#1d704f]">{active.length} Ongoing</span><span className="rounded-full bg-[#e8f4ee] px-3 py-1.5 font-medium text-[#267557]">{completed.length} Completed</span></div>{active.length>0&&<section className="mb-7"><h2 className="mb-3 text-sm font-semibold text-[#68736f]">Ongoing</h2><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{active.map(p=><Card key={p.id} p={p}/>)}</div></section>}<section><h2 className="mb-3 text-sm font-semibold text-[#68736f]">Completed</h2>{completed.length?<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{completed.map(p=><Card key={p.id} p={p}/>)}</div>:<div className="rounded-xl border border-dashed border-[#dfe5e1] bg-white p-8 text-center text-sm text-[#929e98]">No completed projects yet</div>}</section>{(open||editing)&&<Modal title={editing?'Edit project':'New project'} onClose={()=>{setOpen(false);setEditing(null)}}><form onSubmit={save} className="grid gap-4 sm:grid-cols-2"><Field label="Project name"><input name="name" defaultValue={editing?.name||''} required className={inputClass}/></Field><Field label="Client"><select name="client" defaultValue={editing?.client||data.clients[0]?.company} className={inputClass}>{data.clients.map(c=><option key={c.id}>{c.company}</option>)}</select></Field><Field label="Budget"><input name="budget" type="number" step="0.01" defaultValue={editing?.budget||''} required className={inputClass}/></Field>  <Field label="Deadline"><input name="deadline" type="date" defaultValue={editing?.deadline||''} required className={inputClass}/></Field><Field label="Status"><select name="status" defaultValue={editing?.status||'Pending'} className={inputClass}><option>Pending</option><option>In Progress</option><option>Completed</option><option>Cancelled</option></select></Field><Field label="Description" full><textarea name="description" defaultValue={editing?.description||''} rows="3" className={inputClass}/></Field><div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={()=>{setOpen(false);setEditing(null)}} className="secondary-button px-4 py-2 text-sm">Cancel</button><button className="primary-button px-4 py-2 text-sm font-medium">{editing?'Save changes':'Create project'}</button></div></form></Modal>}{taskProject&&<Modal title={`Tasks — ${taskProject.name}`} onClose={()=>setTaskProject(null)}><form onSubmit={saveTasks} className="space-y-4"><Field label="One task per line" full><textarea name="tasks" defaultValue={taskProject.taskList?.join('\n')||''} rows="8" placeholder={'Discovery\nWireframes\nDesign review'} className={inputClass}/></Field><div className="flex justify-end gap-2"><button type="button" onClick={()=>setTaskProject(null)} className="secondary-button px-4 py-2 text-sm">Cancel</button><button className="primary-button px-4 py-2 text-sm font-medium">Save tasks</button></div></form></Modal>}</Page>
}

function Invoices({ data,notify }) {
  const [open,setOpen]=useState(false),[editing,setEditing]=useState(null)
  const save=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const subtotal=Number(f.get('amount'));const taxPercent=Number(f.get('tax'))||0;const discount=Number(f.get('discount'))||0;const client=data.clients.find(c=>c.company===f.get('client'));const project=data.projects.find(p=>p.name===f.get('project'));if(!client)return notify('Select a valid client before saving this invoice');const body={clientId:client.id,projectId:project?.id||null,issueDate:f.get('issue'),dueDate:f.get('due'),discount,taxPercent,items:[{description:f.get('description')||f.get('project')||'Professional services',quantity:1,unitPrice:subtotal}]};const result=await saveDatabaseAction(editing?'patch':'post',editing?`/invoices/${editing.uuid}`:'/invoices',body,notify);if(!result)return;setEditing(null);setOpen(false);notify(editing?'Invoice updated':'Invoice created')}
  const downloadPDF=i=>{const doc=new jsPDF({unit:'mm',format:'a4'});const profile=data.profile||{};doc.setFillColor(29,122,86);doc.rect(0,0,210,38,'F');doc.setTextColor(255,255,255);doc.setFont('helvetica','bold');doc.setFontSize(22);doc.text(profile.businessName||'Malhotra Design Studio',15,16);doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text(profile.address||'Pune, Maharashtra',15,23);doc.text(profile.phone||'',15,28);doc.text(profile.email||'',15,33);doc.setFontSize(18);doc.text('INVOICE',155,18,{align:'right'});doc.setFontSize(10);doc.text(i.id,155,25,{align:'right'});doc.setTextColor(45,54,49);doc.setFontSize(10);doc.text('BILL TO',15,52);doc.setFont('helvetica','bold');doc.text(i.client,15,59);doc.setFont('helvetica','normal');doc.text(i.project||'Professional services',15,65);doc.text(`Issue date: ${i.issue}`,145,52);doc.text(`Due date: ${i.due}`,145,59);doc.setFillColor(i.status==='Paid'?232:254, i.status==='Paid'?244:249, i.status==='Paid'?238:249);doc.roundedRect(145,64,50,10,2,2,'F');doc.setTextColor(i.status==='Paid'?38:154,i.status==='Paid'?117:112,i.status==='Paid'?87:47);doc.setFont('helvetica','bold');doc.text(i.status.toUpperCase(),170,70,{align:'center'});doc.setTextColor(45,54,49);doc.setFillColor(244,247,245);doc.roundedRect(15,78,180,12,2,2,'F');doc.setFontSize(9);doc.text('DESCRIPTION',20,86);doc.text('AMOUNT',190,86,{align:'right'});doc.setFont('helvetica','normal');doc.text(i.description||i.project||'Professional services',20,101);doc.text(money(i.total),190,101,{align:'right'});doc.line(20,108,190,108);doc.setFont('helvetica','bold');doc.text('Subtotal',145,118,{align:'right'});doc.text(money(i.total-i.total*0.18),190,118,{align:'right'});doc.setFont('helvetica','normal');doc.text('GST (18%)',145,126,{align:'right'});doc.text(money(i.total*0.18/(1.18)),190,126,{align:'right'});doc.setFont('helvetica','bold');doc.setFontSize(12);doc.text('Total',145,138,{align:'right'});doc.text(money(i.total),190,138,{align:'right'});doc.setFontSize(9);doc.text(`Amount paid: ${money(i.paid)}`,145,146,{align:'right'});doc.text(`Balance due: ${money(i.total-i.paid)}`,145,153,{align:'right'});doc.setFillColor(248,250,249);doc.roundedRect(15,232,180,35,3,3,'F');doc.setFontSize(9);doc.setTextColor(90,105,98);doc.text('Payment details',20,242);doc.setFont('helvetica','normal');doc.text('Bank Transfer / UPI / Card',20,249);doc.text('Thank you for your business.',20,258);doc.text('Payment is due by the stated due date.',190,258,{align:'right'});doc.save(`${i.id}.pdf`);notify(`Downloaded ${i.id}.pdf`)}
  const remove=async i=>{if(!window.confirm(`Delete ${i.id}?`))return;const result=await saveDatabaseAction('delete',`/invoices/${i.uuid}`,undefined,notify);if(result)notify('Invoice deleted')}
  return <Page title="Invoices" subtitle="Create and manage client invoices" action={<button onClick={()=>setOpen(true)} className="flex items-center gap-2 rounded-lg bg-[#1d7a56] px-3 py-2 text-sm font-semibold text-white"><Plus size={16}/>Create invoice</button>}><div className="overflow-hidden rounded-xl border border-[#e4e9e6] bg-white"><Table headers={['Invoice','Client','Issue date','Due date','Amount','Paid','Status','']}><>{data.invoices.map(i=><tr key={i.id} className="hover:bg-[#fafbfa]"><td className="px-5 py-4 text-sm font-medium">{i.id}</td><td className="px-5 py-4 text-sm">{i.client}</td><td className="px-5 py-4 text-sm text-[#68736f]">{i.issue}</td><td className="px-5 py-4 text-sm text-[#68736f]">{i.due}</td><td className="px-5 py-4 text-sm font-medium">{money(i.total)}</td><td className="px-5 py-4 text-sm">{money(i.paid)}</td><td className="px-5 py-4"><Status value={i.status}/></td><td className="px-5 py-4"><RowMenu items={[{label:'Download PDF',icon:<Download size={15}/>,onClick:()=>downloadPDF(i)},{label:'Edit invoice',icon:<Edit3 size={15}/>,onClick:()=>setEditing(i)},null,{label:'Delete',icon:<Trash2 size={15}/>,danger:true,onClick:()=>remove(i)}]}/></td></tr>)}</></Table></div>{(open||editing)&&<Modal title={editing?'Edit invoice':'Create invoice'} onClose={()=>{setOpen(false);setEditing(null)}}><form onSubmit={save} className="grid gap-4 sm:grid-cols-2"><Field label="Client"><select name="client" defaultValue={editing?.client||data.clients[0]?.company} className={inputClass}>{data.clients.map(c=><option key={c.id}>{c.company}</option>)}</select></Field><Field label="Project"><select name="project" defaultValue={editing?.project||'General'} className={inputClass}><option>General</option>{data.projects.map(p=><option key={p.id}>{p.name}</option>)}</select></Field>  <Field label="Issue date"><input name="issue" type="date" defaultValue={editing?.issue||currentDate()} className={inputClass}/></Field><Field label="Due date"><input name="due" type="date" defaultValue={editing?.due||currentDate(14)} className={inputClass}/></Field><Field label="Service description" full><input name="description" defaultValue={editing?.description||''} placeholder="Brand strategy and visual identity" className={inputClass}/></Field>  <Field label="Amount"><input name="amount" type="number" step="0.01" defaultValue={editing?.unitPrice||''} required className={inputClass}/></Field><Field label="Tax %"><input name="tax" type="number" step="0.01" defaultValue={editing?.taxPercent??18} className={inputClass}/></Field><Field label="Discount %" full><input name="discount" type="number" step="0.01" defaultValue={editing?.discountPercent??0} className={inputClass}/></Field><div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={()=>{setOpen(false);setEditing(null)}} className="rounded-lg border border-[#dde4e0] px-4 py-2 text-sm">Cancel</button><button className="rounded-lg bg-[#1d7a56] px-4 py-2 text-sm font-semibold text-white">{editing?'Save changes':'Create invoice'}</button></div></form></Modal>}</Page>
}

function Payments({ data,notify }) {
  const [open,setOpen]=useState(false),[editing,setEditing]=useState(null),[duplicate,setDuplicate]=useState(null)
  const history=data.payments||[
    {id:1,invoice:'INV-2026-014',client:'Trident Technologies',amount:84000,date:'2026-12-08',method:'UPI'},
    {id:2,invoice:'INV-2026-013',client:'PixelCraft Labs',amount:42000,date:'2026-12-01',method:'Bank transfer'},
  ]
  const monthKey=currentDate().slice(0,7)
  const receivedThisMonth=history.filter(payment=>String(payment.date||'').slice(0,7)===monthKey).reduce((sum,payment)=>sum+Number(payment.amount||0),0)
  const averagePayment=history.length?history.reduce((sum,payment)=>sum+Number(payment.amount||0),0)/history.length:0
  const outstandingBalance=data.invoices.reduce((sum,invoice)=>sum+Math.max(0,invoice.total-invoice.paid),0)
  const save=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const id=f.get('invoice');const amount=Number(f.get('amount'));const invoice=data.invoices.find(i=>i.id===id);if(!invoice||amount<=0)return notify('Enter a valid payment amount');const outstanding=editing?(invoice.total-invoice.paid+(editing.invoice===invoice.id?editing.amount:0)):(invoice.total-invoice.paid);if(amount>outstanding)return notify(`Maximum payable is ${money(outstanding)}`);const body={invoiceId:invoice.uuid,amount,paymentDate:f.get('date'),method:f.get('method')};const result=await saveDatabaseAction(editing&&!duplicate?'patch':'post',editing&&!duplicate?`/payments/${editing.uuid}`:'/payments',body,notify);if(!result)return;setEditing(null);setDuplicate(null);setOpen(false);notify(editing&&!duplicate?'Payment updated':'Payment recorded successfully')}
  const remove=async p=>{if(!window.confirm('Delete this payment record?'))return;const result=await saveDatabaseAction('delete',`/payments/${p.uuid}`,undefined,notify);if(result)notify('Payment deleted')}
  return <Page title="Payments" subtitle="Record and review received payments" action={<button onClick={()=>{setEditing(null);setDuplicate(null);setOpen(true)}} className="flex items-center gap-2 rounded-lg bg-[#1d7a56] px-3 py-2 text-sm font-semibold text-white"><Plus size={16}/>Record payment</button>}><div className="grid gap-4 md:grid-cols-3"><StatCard label="Received this month" value={money(receivedThisMonth)} icon={CreditCard}/><StatCard label="Outstanding" value={money(outstandingBalance)} positive={false} icon={Clock3}/><StatCard label="Average payment" value={money(averagePayment)} icon={BarChart3}/></div><div className="mt-5 overflow-hidden rounded-xl border border-[#e4e9e6] bg-white"><Table headers={['Invoice','Client','Received','Date','Method','Status','']}><>{history.map(p=><tr key={p.id}><td className="px-5 py-4 text-sm font-medium">{p.invoice}</td><td className="px-5 py-4 text-sm">{p.client}</td><td className="px-5 py-4 text-sm font-medium text-[#267557]">{money(p.amount)}</td><td className="px-5 py-4 text-sm text-[#68736f]">{p.date}</td><td className="px-5 py-4"><span className="rounded-full bg-[#f1f4f2] px-2.5 py-1 text-xs">{p.method}</span></td><td className="px-5 py-4"><Status value="Paid"/></td><td className="px-5 py-4"><RowMenu items={[{label:'Edit payment',icon:<Edit3 size={15}/>,onClick:()=>{setDuplicate(null);setEditing(p);setOpen(true)}},{label:'Duplicate',icon:<CreditCard size={15}/>,onClick:()=>{setEditing(null);setDuplicate(p);setOpen(true)}},null,{label:'Delete',icon:<Trash2 size={15}/>,danger:true,onClick:()=>remove(p)}]}/></td></tr>)}</></Table></div>{(open||editing||duplicate)&&<Modal title={editing?'Edit payment':duplicate?'Duplicate payment':'Record payment'} onClose={()=>{setOpen(false);setEditing(null);setDuplicate(null)}}><form onSubmit={save} className="grid gap-4 sm:grid-cols-2"><Field label="Invoice"><select name="invoice" defaultValue={(editing||duplicate)?.invoice||data.invoices.find(i=>i.paid<i.total)?.id} className={inputClass}>{data.invoices.filter(i=>i.paid<i.total||editing||duplicate).map(i=><option value={i.id} key={i.id}>{i.id} — {i.client}</option>)}</select></Field><Field label="Amount"><input name="amount" type="number" step="0.01" min="0.01" defaultValue={(editing||duplicate)?.amount||''} required className={inputClass}/></Field><Field label="Payment date"><input name="date" type="date" defaultValue={(editing||duplicate)?.date||currentDate()} className={inputClass}/></Field><Field label="Method"><select name="method" defaultValue={(editing||duplicate)?.method||'UPI'} className={inputClass}><option>UPI</option><option>Bank transfer</option><option>Credit card</option><option>Debit card</option><option>Apple Pay</option><option>Cash</option><option>Cheque</option></select></Field><div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={()=>{setOpen(false);setEditing(null);setDuplicate(null)}} className="rounded-lg border border-[#dde4e0] px-4 py-2 text-sm">Cancel</button><button className="rounded-lg bg-[#1d7a56] px-4 py-2 text-sm font-semibold text-white">{editing?'Save changes':duplicate?'Record duplicate':'Record payment'}</button></div></form></Modal>}</Page>
}

function Expenses({ data,notify }) {
  const [open,setOpen]=useState(false),[editing,setEditing]=useState(null)
  const monthKey=currentDate().slice(0,7)
  const monthTotal=data.expenses.filter(expense=>expense.date.startsWith(monthKey)).reduce((sum,expense)=>sum+expense.amount,0)
  const softwareTotal=data.expenses.filter(expense=>expense.category==='Software').reduce((sum,expense)=>sum+expense.amount,0)
  const officeTotal=data.expenses.filter(expense=>expense.category==='Office').reduce((sum,expense)=>sum+expense.amount,0)
  const save=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const selectedProject=data.projects.find(p=>p.name===f.get('project'));const body={description:f.get('description'),category:f.get('category'),amount:Number(f.get('amount')),date:f.get('date'),projectId:selectedProject?.id||null};const result=await saveDatabaseAction(editing?'patch':'post',editing?`/expenses/${editing.id}`:'/expenses',body,notify);if(!result)return;setEditing(null);setOpen(false);notify(editing?'Expense updated':'Expense added')}
  const remove=async id=>{if(!window.confirm('Delete this expense?'))return;const result=await saveDatabaseAction('delete',`/expenses/${id}`,undefined,notify);if(result)notify('Expense deleted')}
  return <Page title="Expenses" subtitle="Track and categorize business spending" action={<button onClick={()=>setOpen(true)} className="flex items-center gap-2 rounded-lg bg-[#1d7a56] px-3 py-2 text-sm font-semibold text-white"><Plus size={16}/>Add expense</button>}><div className="grid gap-4 md:grid-cols-3"><StatCard label="This month" value={money(monthTotal)} icon={WalletCards}/><StatCard label="Software" value={money(softwareTotal)} icon={CreditCard}/><StatCard label="Office" value={money(officeTotal)} icon={FolderKanban}/></div><div className="mt-5 overflow-hidden rounded-xl border border-[#e4e9e6] bg-white"><Table headers={['Description','Category','Project','Date','Amount','']}><>{data.expenses.map(e=><tr key={e.id}><td className="px-5 py-4 text-sm font-medium">{e.description}</td><td className="px-5 py-4"><span className="rounded-full bg-[#f1f4f2] px-2.5 py-1 text-xs">{e.category}</span></td><td className="px-5 py-4 text-sm text-[#68736f]">{e.project}</td><td className="px-5 py-4 text-sm text-[#68736f]">{e.date}</td><td className="px-5 py-4 text-sm font-medium">{money(e.amount)}</td><td className="px-5 py-4"><RowMenu items={[{label:'Edit expense',icon:<Edit3 size={15}/>,onClick:()=>setEditing(e)},null,{label:'Delete',icon:<Trash2 size={15}/>,danger:true,onClick:()=>remove(e.id)}]}/></td></tr>)}</></Table></div>{(open||editing)&&<Modal title={editing?'Edit expense':'Add expense'} onClose={()=>{setOpen(false);setEditing(null)}}><form onSubmit={save} className="grid gap-4 sm:grid-cols-2"><Field label="Description" full><input name="description" defaultValue={editing?.description||''} required className={inputClass}/></Field><Field label="Amount"><input name="amount" type="number" step="0.01" defaultValue={editing?.amount||''} required className={inputClass}/></Field><Field label="Category"><select name="category" defaultValue={editing?.category||'Software'} className={inputClass}><option>Software</option><option>Equipment</option><option>Internet</option><option>Travel</option><option>Office</option><option>Miscellaneous</option></select></Field><Field label="Date"><input name="date" type="date" defaultValue={editing?.date||currentDate()} className={inputClass}/></Field><Field label="Project"><select name="project" defaultValue={editing?.project||'General'} className={inputClass}><option>General</option>{data.projects.map(p=><option key={p.id}>{p.name}</option>)}</select></Field><div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={()=>{setOpen(false);setEditing(null)}} className="rounded-lg border border-[#dde4e0] px-4 py-2 text-sm">Cancel</button><button className="rounded-lg bg-[#1d7a56] px-4 py-2 text-sm font-semibold text-white">{editing?'Save changes':'Add expense'}</button></div></form></Modal>}</Page>
}

function Reports({ data }) {
  const chartData=monthlyCashFlow(data)
  const hasMonthlyActivity=chartData.some(point=>point.income||point.expense)
  const exportCSV=()=>{const rows=['Month,Income,Expenses',...chartData.map(r=>`${r.month},${r.income},${r.expense}`)];const blob=new Blob([rows.join('\n')],{type:'text/csv'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='freelanceos-financial-report.csv';a.click();URL.revokeObjectURL(a.href)}
  const earnings=data.invoices.reduce((sum,i)=>sum+i.paid,0)
  const outstanding=data.invoices.reduce((sum,i)=>sum+i.total-i.paid,0)
  const expenses=data.expenses.reduce((sum,e)=>sum+e.amount,0)
  const net=earnings-expenses
  const margin=earnings?((net/earnings)*100).toFixed(1):'0.0'
  const clientRows=recomputeClientTotals(data.clients,data.invoices)
  return <Page title="Reports" subtitle={currentPeriodLabel()} action={<button onClick={exportCSV} className="secondary-button flex shrink-0 items-center gap-2 px-3 py-2 text-sm"><Download size={16}/>Export CSV</button>}>
    <div className="grid min-w-0 gap-5 sm:grid-cols-3"><StatCard label="Net income" value={money(net)}/><StatCard label="Outstanding" value={money(outstanding)} positive={false}/><StatCard label="Profit margin" value={`${margin}%`}/></div>
    <div className="reports-grid">
      <section className="reports-chart"><div className="section-heading"><div><h2>Monthly performance</h2><p>Income and expenses</p></div><div className="chart-legend"><span><i className="legend-accent"/>Income</span><span><i className="legend-neutral"/>Expenses</span></div></div>
        {hasMonthlyActivity?<div className="h-[300px] min-w-0"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{top:12,right:8,bottom:0,left:0}}><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{fontSize:12,fill:'var(--text-muted)'}}/><YAxis axisLine={false} tickLine={false} tickFormatter={compactRupees} tick={{fontSize:12,fill:'var(--text-muted)'}} width={58}/><Tooltip formatter={value=>money(value)} contentStyle={{background:'var(--surface)',border:'1px solid var(--line)',borderRadius:6}}/><Area type="monotone" dataKey="income" name="Income" stroke="var(--accent)" fill="transparent" strokeWidth={2.2} activeDot={{r:4}}/><Area type="monotone" dataKey="expense" name="Expenses" stroke="var(--chart-neutral)" fill="transparent" strokeWidth={1.8} activeDot={{r:3}}/></AreaChart></ResponsiveContainer></div>:<EmptyState title="No monthly activity" detail="Financial data will appear when you record invoices or expenses."/>}
      </section>
      <section className="client-earnings"><h2>Client earnings</h2>{clientRows.length?clientRows.map(c=><div key={c.id} className="client-earning-row"><div><span>{c.company}</span><strong className="amount-cell">{money(c.received)}</strong></div><div className="project-progress-track"><div style={{width:`${Math.min(100,Math.max(8,c.received/2250))}%`}}/></div></div>):<EmptyState title="No client earnings yet" detail="Paid invoices will show a breakdown here."/>}</section>
    </div>
  </Page>
}

function AI({ data }) {
  const [tab,setTab]=useState('Summary')
  const [draft,setDraft]=useState('')
  const [chatMessages,setChatMessages]=useState([])
  const [selectedInvoice,setSelectedInvoice]=useState(()=>(data.invoices||[]).find(i=>i.status==='Overdue')?.id||data.invoices?.[0]?.id||'')
  const earned=(data.invoices||[]).reduce((sum,i)=>sum+i.paid,0)
  const expenses=(data.expenses||[]).reduce((sum,e)=>sum+e.amount,0)
  const outstanding=(data.invoices||[]).reduce((sum,i)=>sum+i.total-i.paid,0)
  const net=earned-expenses
  const invoice=(data.invoices||[]).find(i=>i.id===selectedInvoice)
  const generateReminder=()=>{if(!invoice)return setDraft('No invoice is selected.');setDraft(`Subject: Friendly reminder — ${invoice.id}\n\nHi ${invoice.client},\n\nA friendly reminder that invoice ${invoice.id} for ${money(invoice.total-invoice.paid)} is currently outstanding, with a due date of ${invoice.due}. We would appreciate payment at your earliest convenience.\n\nPayment can be made by UPI or bank transfer. Please let us know if you need an updated copy or have any questions.\n\nThank you,\n${data.profile?.name||'Neha Malhotra'}\n${data.profile?.businessName||'Malhotra Design Studio'}`)}
  const summary=`December performance is healthy. Received payments currently total ${money(earned)}, against ${money(expenses)} in recorded expenses, producing net income of ${money(net)}. The clearest collection opportunity is ${money(outstanding)} in outstanding balances.`
  const copyDraft=async()=>{if(!draft)return;await navigator.clipboard?.writeText(draft)}
  return <Page title="AI Assistant" subtitle="Data-grounded insights and professional drafting">
    <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
      <div className="min-w-0 rounded-xl border border-[#e4e9e6] bg-white">
        <div className="flex overflow-x-auto border-b border-[#edf0ee] px-5">
          {['Summary','Payment reminder','Insights','AI Chat'].map(item=><button key={item} onClick={()=>setTab(item)} className={`shrink-0 border-b-2 px-4 py-4 text-sm font-medium ${tab===item?'border-[#2d8a64] text-[#1d704f]':'border-transparent text-[#929e98]'}`}>{item}</button>)}
        </div>
        <div className="p-5 md:p-6">
          <div className="mb-5 flex items-center gap-2 text-sm font-semibold"><Sparkles size={17} className="text-[#2d8a64]"/>FreelanceOS Assistant</div>
          {tab==='Summary'&&<div>
            <p className="leading-7 text-[#596760]">{summary}</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-[#f5f8f6] p-4"><p className="text-xs text-[#929e98]">Net income</p><p className="mt-2 font-semibold">{money(net)}</p></div>
              <div className="rounded-lg bg-[#f5f8f6] p-4"><p className="text-xs text-[#929e98]">Collected</p><p className="mt-2 font-semibold">{money(earned)}</p></div>
              <div className="rounded-lg bg-[#f5f8f6] p-4"><p className="text-xs text-[#929e98]">Outstanding</p><p className="mt-2 font-semibold text-[#b95243]">{money(outstanding)}</p></div>
            </div>
          </div>}
          {tab==='Payment reminder'&&<div>
            <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto]">
              <select value={selectedInvoice} onChange={event=>setSelectedInvoice(event.target.value)} className="rounded-lg border border-[#dde4e0] px-3 py-2.5 text-sm outline-none">
                {(data.invoices||[]).filter(item=>item.paid<item.total).map(item=><option value={item.id} key={item.id}>{item.id} — {item.client}</option>)}
              </select>
              <button onClick={generateReminder} className="flex items-center justify-center gap-2 rounded-lg bg-[#1d7a56] px-4 py-2.5 text-sm font-semibold text-white"><Sparkles size={15}/>Generate draft</button>
            </div>
            {draft?<><textarea value={draft} onChange={event=>setDraft(event.target.value)} rows="10" className="w-full rounded-lg border border-[#dde4e0] p-3 text-sm leading-6 outline-none"/><button onClick={copyDraft} className="mt-3 rounded-lg border border-[#dde4e0] px-3 py-2 text-sm font-medium">Copy draft</button></>:<p className="text-sm text-[#929e98]">Select an unpaid invoice and generate a professional reminder.</p>}
          </div>}
          {tab==='Insights'&&<div className="space-y-3">{[
            `Collections cover ${earned?Math.round((earned/(earned+outstanding))*100):0}% of current billed revenue.`,
            `The largest overdue balance should be followed up first: ${money(outstanding)} remains outstanding.`,
            `${data.projects.filter(project=>project.status==='Completed').length} projects are complete and ${data.projects.filter(project=>project.status==='In Progress'||project.status==='Pending').length} are still active.`,
            `Recorded expenses represent ${earned?Math.round(expenses/earned*100):0}% of received payments.`,
          ].map((item,index)=><div key={index} className="rounded-lg border border-[#edf0ee] p-4 text-sm leading-6 text-[#596760]"><span className="mr-2 font-bold text-[#2d8a64]">{index+1}</span>{item}</div>)}</div>}
          <div hidden={tab!=='AI Chat'}><AIChat messages={chatMessages} setMessages={setChatMessages}/></div>
        </div>
      </div>
      <aside className="min-w-0 space-y-5">
        <div className="rounded-xl border border-[#e4e9e6] bg-white p-5">
          <h2 className="font-semibold">AI status</h2>
          <div className="mt-4 flex items-center gap-2 text-sm"><span className="h-2 w-2 rounded-full bg-[#55a77e]"/><span>Template insights + Groq chat</span></div>
          <p className="mt-3 text-xs leading-5 text-[#929e98]">Insights use saved workspace records. Chat uses Groq when a server API key is configured.</p>
        </div>
        <div className="rounded-xl border border-[#e4e9e6] bg-white p-5">
          <h2 className="font-semibold">Priority actions</h2>
          <div className="mt-4 space-y-3 text-xs">
            <button onClick={()=>setTab('Payment reminder')} className="w-full rounded-lg bg-[#fff4df] p-3 text-left text-[#8e682e]">Send a payment reminder</button>
            <button onClick={()=>setTab('Insights')} className="w-full rounded-lg bg-[#edf4f1] p-3 text-left text-[#267557]">Review business insights</button>
            <button onClick={()=>setTab('AI Chat')} className="w-full rounded-lg bg-[#f5f8f6] p-3 text-left text-[#4e5d88]">Try AI chat</button>
          </div>
        </div>
      </aside>
    </div>
  </Page>
}

function AIChat({ messages, setMessages }) {
 const [input,setInput]=useState('')
 const [error,setError]=useState('')
 const [sending,setSending]=useState(false)

 const sendMessage=async event=>{
   event.preventDefault()
   const content=input.trim()
   if(!content||sending)return
   const nextMessages=[...messages,{role:'user',content}].slice(-12)
   setMessages(nextMessages)
   setInput('')
   setError('')
   setSending(true)
   try {
     const token=localStorage.getItem('freelanceos_token')
     const response=await axios.post(`${API_URL}/ai/chat`,{messages:nextMessages},{
       headers:{Authorization:`Bearer ${token}`},
       timeout:35000,
     })
     setMessages([...nextMessages,{role:'assistant',content:response.data.reply}].slice(-12))
   } catch (requestError) {
     setError(requestError.response?.data?.error||'Could not reach the AI service. Please try again.')
   } finally {
     setSending(false)
   }
 }

 return <section aria-label="AI chat">
   <p className="mb-4 text-sm text-[#929e98]">Ask for practical freelance-business advice. Chat is temporary and is not saved to your account.</p>
   <div className="mb-4 max-h-[420px] min-h-40 space-y-3 overflow-y-auto rounded-lg bg-[#f5f8f6] p-4" aria-live="polite">
     {!messages.length&&!sending&&<p className="text-sm leading-6 text-[#596760]">Hi! I can help with proposals, client communication, pricing, and running your freelance business. What would you like help with?</p>}
     {messages.map((message,index)=><div key={`${index}-${message.role}`} className={`max-w-[90%] whitespace-pre-wrap rounded-lg px-3 py-2.5 text-sm leading-6 ${message.role==='user'?'ml-auto bg-[#e8eee9] text-[#26342d]':'bg-white text-[#46544c]'}`}><span className="mb-1 block text-xs font-semibold text-[#829087]">{message.role==='user'?'You':'FreelanceOS AI'}</span>{message.content}</div>)}
     {sending&&<p className="text-sm text-[#829087]">Groq is thinking…</p>}
   </div>
   {error&&<p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
   <form onSubmit={sendMessage} className="flex items-end gap-2">
     <textarea value={input} onChange={event=>setInput(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();event.currentTarget.form.requestSubmit()}}} maxLength={4000} rows={2} placeholder="Ask a question… (Enter to send)" aria-label="Your message" className="min-h-12 flex-1 resize-y rounded-lg border border-[#dde4e0] px-3 py-2.5 text-sm outline-none focus:border-[#5a9b80]" disabled={sending}/>
     <button type="submit" disabled={sending||!input.trim()} className="flex h-12 items-center gap-2 rounded-lg bg-[#1d7a56] px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"><Send size={15}/>Send</button>
   </form>
   <p className="mt-2 text-xs text-[#929e98]">Do not include passwords, API keys, or sensitive client information.</p>
 </section>
}

function SettingsPage({ data,setData,notify }) {
  const profile=data.profile||{}
  const save=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const next={name:f.get('name'),businessName:f.get('businessName'),email:f.get('email'),phone:f.get('phone'),address:f.get('address'),gst:f.get('gst')};const result=await saveDatabaseAction('patch','/profile',next,notify);if(!result)return;setData({...data,profile:next});notify('Profile and business details saved')}
  return <Page title="Settings" subtitle="Manage your profile and business information"><div className="max-w-2xl rounded-xl border border-[#e4e9e6] bg-white p-6"><form onSubmit={save} className="grid gap-5 sm:grid-cols-2"><Field label="Full name"><input name="name" defaultValue={profile.name||''} required className={inputClass}/></Field><Field label="Business name"><input name="businessName" defaultValue={profile.businessName||''} className={inputClass}/></Field><Field label="Email"><input name="email" defaultValue={profile.email||''} type="email" className={inputClass}/></Field><Field label="Phone"><input name="phone" defaultValue={profile.phone||''} className={inputClass}/></Field><Field label="GSTIN"><input name="gst" defaultValue={profile.gst||''} className={inputClass}/></Field><Field label="Business address" full><input name="address" defaultValue={profile.address||''} className={inputClass}/></Field><div className="sm:col-span-2"><button className="rounded-lg bg-[#1d7a56] px-4 py-2 text-sm font-semibold text-white">Save changes</button></div></form></div></Page>
}

export default App

