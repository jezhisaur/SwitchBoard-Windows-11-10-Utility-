// Only target a disposable child owned by this test. Never select a PID by name.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawn, spawnSync } = require('node:child_process')
const { once } = require('node:events')
const { join } = require('node:path')
const helper = join(__dirname, '../build/generated/Switchboard.Processes.exe')
test('process snapshots and instance-bound termination', async t => {
  const child = spawn(process.execPath, ['-e',
    "global.pad = Buffer.alloc(192*1024*1024, 5); console.log('ready'); setTimeout(()=>{}, 15000)"],
    {windowsHide:true})
  t.after(() => { if (child.exitCode === null) child.kill() })
  await once(child.stdout, 'data')
  const sample = spawnSync(helper, [], { input:'list\nlist\n', encoding:'utf8', timeout:5000 })
  assert.equal(sample.status, 0)
  const snapshots = sample.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line))
  assert.equal(snapshots.length, 2)
  for (const rows of snapshots) {
    assert.ok(rows.length > 0 && rows.length <= 25)
    assert.ok(rows.every((row,i) => i === 0 || row.memory <= rows[i-1].memory))
    assert.ok(rows.filter(row => row.name.startsWith('Switchboard')).every(row => !row.identity))
  }
  const target = snapshots[0].find(row => row.pid === child.pid)
  if (!target) return t.skip('Fixture outside the top 25')
  assert.match(target.identity, /^\d{15,20}$/)
  const end = id => spawnSync(helper, ['end', String(child.pid), String(id)], { timeout:5000 }).status
  assert.equal(end(BigInt(target.identity) - 1n), 2)
  assert.equal(child.exitCode, null)
  const exit = once(child, 'exit')
  assert.equal(end(target.identity), 0)
  await exit
})
