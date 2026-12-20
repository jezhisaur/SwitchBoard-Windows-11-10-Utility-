const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

// Embed the package inventory in the uninstaller. Never trust a list in the installation directory.
module.exports = async ({ appOutDir, electronPlatformName }) => {
  if (electronPlatformName !== 'win32') return
  const output = path.resolve('build/generated')
  fs.mkdirSync(output, { recursive: true })
  const files = new Set(['Uninstall Switchboard.exe', 'resources\\elevate.exe'])
  for (const name of fs.readdirSync(appOutDir, { recursive: true })) {
    const item = fs.lstatSync(path.join(appOutDir, name))
    if (item.isDirectory()) continue
    if (!item.isFile() || /[\r\n]/.test(name)) throw Error('Unexpected package entry')
    files.add(name)
  }
  if (!files.has('Switchboard.exe') || !files.has('resources\\app.asar')) throw Error('Incomplete package')
  const manifest = path.join(output, 'installed-files.txt')
  fs.writeFileSync(manifest, [...files].sort().join('\n'))
  const compiler = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
  execFileSync(compiler, ['/nologo', '/optimize+', '/platform:x64', '/resource:' + manifest + ',inventory',
    '/out:' + path.join(output, 'InstallGuard.exe'), path.resolve('tools/installer/InstallGuard.cs')], { stdio: 'inherit' })
}
