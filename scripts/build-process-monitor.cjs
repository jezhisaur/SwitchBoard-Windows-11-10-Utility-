const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const { mkdirSync } = require('node:fs')
const compiler = join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
mkdirSync('build/generated', { recursive: true })
execFileSync(compiler, ['/nologo','/optimize+','/platform:x64','/r:System.Web.dll',
  '/out:' + join('build', 'generated', 'Switchboard.Processes.exe'), join('tools', 'processes', 'Program.cs')], { stdio: 'inherit' })
execFileSync(compiler, ['/nologo', '/optimize+', '/platform:x64', '/r:System.Management.dll',
  '/out:' + join('build', 'generated', 'Switchboard.Windows.exe'), join('tools', 'windows', 'Program.cs'),
  join('tools', 'windows', 'UpdateCleanup.cs')], { stdio: 'inherit' })
