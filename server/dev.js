import { spawn } from 'node:child_process'

const children = [
  spawn(process.execPath, ['server/index.js'], { stdio: 'inherit', env: process.env }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', ...process.argv.slice(2)], { stdio: 'inherit', env: process.env }),
]
let stopping = false

function stop(code = 0) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of children) {
    if (child.exitCode === null) child.kill()
  }
}

for (const child of children) {
  child.on('error', error => {
    console.error('Development process failed:', error)
    stop(1)
  })
  child.on('exit', code => {
    if (!stopping) stop(code || 0)
  })
}

process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
