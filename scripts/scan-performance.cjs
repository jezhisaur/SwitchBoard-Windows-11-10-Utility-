// Local fixtures only. Never scan or clear the real profile.
const { registerHooks, stripTypeScriptTypes } = require('node:module')
const { join } = require('node:path')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const root = fs.mkdtempSync(join(require('node:os').tmpdir(), 'switchboard-bench-'))
globalThis.fixture = root
registerHooks({
  resolve(name, context, next) {
    if (name === 'electron') return { shortCircuit:true, url:'data:text/javascript,export const app={getPath:()=>globalThis.fixture},shell={},dialog={}' }
    if (name.startsWith('.') && context.parentURL?.endsWith('.ts')) name += '.ts'
    return next(name, context)
  },
  load(url, context, next) {
    if (!url.endsWith('.ts')) return next(url, context)
    const source = stripTypeScriptTypes(fs.readFileSync(new URL(url),'utf8'))
    return {shortCircuit:true,format:'module',source}
  }
})
const storage = require('../src/main/storage.ts')
const files = require('../src/main/filetools.ts')
async function main() {
  const [left,right] = ['a','b'].map(name => join(root,name))
  process.env.TEMP = left
  process.env.LOCALAPPDATA = join(root,'local')
  process.env.SystemRoot = join(root,'windows')
  for (const dir of [left,right]) {
    fs.mkdirSync(dir)
    for (let i=0;i<1200;i++) fs.writeFileSync(join(dir, i+'.bin'),Buffer.alloc(1024,i%200))
  }
  const tests = {
    storage: async () => {
      const result = await storage.scanStorage()
      assert.equal(result.candidates[0].bytes,1200*1024)
    },
    compare: async () => assert.equal((await files.compareFolders(left,right)).same,1200),
    duplicates: async () => assert.equal((await files.findDuplicates(left)).groups.length,200)
  }
  for (const [name,run] of Object.entries(tests)) {
    const samples=[]
    for (let i=0;i<4;i++) {
      const start=performance.now()
      await run()
      if(i) samples.push(Math.round(performance.now()-start))
    }
    console.log(name,samples,'median ms',samples.slice().sort((a,b)=>a-b)[1])
  }
}
main().finally(()=>fs.rmSync(root,{recursive:true,force:true}))
