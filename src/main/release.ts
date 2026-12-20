import { createHash, createPublicKey, verify } from 'crypto'
import { releaseModulus } from './updateKey'
import { open, unlink } from 'fs/promises'

const api = 'https://api.github.com/repos/jezhisaur/SwitchBoard-Windows-11-10-Utility-/releases'
const hosts = new Set(['api.github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'])
const versionPattern = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/

export class UpdateError extends Error {}

type Asset = { id: number; name: string; size: number; digest: string }
type Release = { draft: boolean; prerelease: boolean; assets: Asset[] }

function newer(candidate: string, current: string): boolean {
  if (!versionPattern.test(candidate) || !versionPattern.test(current)) return false
  const a = candidate.split('.').map(Number)
  const b = current.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]
  return false
}

// Releases may use a rolling tag. Only the exact builder output names identify a build.
export function selectBuild(release: Release, current: string, portable: boolean) {
  if (release.draft !== false || release.prerelease !== false || !Array.isArray(release.assets)) {
    throw new UpdateError('No stable release is available.')
  }
  const pattern = portable ? /^Switchboard-([\d.]+)-portable\.exe$/ : /^Switchboard-Setup-([\d.]+)\.exe$/
  const builds = release.assets.filter(asset => typeof asset?.name === 'string' && pattern.test(asset.name))
  const asset = builds[0]
  const version = asset && pattern.exec(asset.name)?.[1]
  if (builds.length !== 1 || !version || !versionPattern.test(version)) {
    throw new UpdateError('The release has no unique matching Windows build.')
  }
  if (!newer(version, current)) return null
  if (!Number.isSafeInteger(asset.id) || asset.id <= 0 || !Number.isSafeInteger(asset.size) ||
      asset.size < 1 || asset.size > 256 * 1024 * 1024 || !/^sha256:[a-f0-9]{64}$/.test(asset.digest)) {
    throw new UpdateError('GitHub did not provide a valid file size and SHA-256 checksum.')
  }
  return { id: asset.id, name: asset.name, size: asset.size, digest: asset.digest, version }
}

async function request(id: number | null, signal: AbortSignal) {
  let url = new URL(id ? api + '/assets/' + id : api + '/latest')
  for (let i = 0; i < 4; i++) {
    if (url.protocol !== 'https:' || !hosts.has(url.hostname) || url.port || url.username || url.password) {
      throw new UpdateError('Blocked an unexpected update address.')
    }
    const response = await fetch(url, {
      redirect: 'manual', signal, credentials: 'omit',
      headers: { Accept: id ? 'application/octet-stream' : 'application/vnd.github+json', 'User-Agent': 'Switchboard' }
    })
    if (response.status === 200 && response.body) return response.body
    await response.body?.cancel()
    if (response.status === 404) throw new UpdateError('No public release is available on GitHub.')
    const location = response.headers.get('location')
    if (!id || !location || ![301, 302, 303, 307, 308].includes(response.status)) break
    url = new URL(location, url)
  }
  throw new UpdateError('GitHub is unavailable. Please try again later.')
}

async function* chunks(body: ReadableStream<Uint8Array>, limit: number) {
  const reader = body.getReader()
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return
      size += value.length
      if (size > limit) throw new UpdateError('The update exceeded its expected size.')
      yield value
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

const releaseKey = createPublicKey({
  key: { kty: 'RSA', n: releaseModulus, e: 'AQAB' }, format: 'jwk'
})

async function authenticate(release: Release, build: Asset & { version: string }, signal: AbortSignal) {
  const manifests = release.assets.filter(a => a?.name === 'Switchboard-' + build.version + '-signatures.json')
  const asset = manifests[0]
  const invalid = new UpdateError('The release signature is missing or invalid. No update was downloaded.')
  if (manifests.length !== 1 || !Number.isSafeInteger(asset.id) || asset.id <= 0 ||
      !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > 8192) throw invalid
  const data = []
  for await (const chunk of chunks(await request(asset.id, signal), asset.size)) data.push(chunk)
  const bytes = Buffer.concat(data)
  if (bytes.length !== asset.size) throw invalid
  let signature: unknown
  try { signature = JSON.parse(bytes.toString('utf8'))?.[build.name] } catch { throw invalid }
  const message = Buffer.from(['Switchboard-v1', build.name, build.size, build.digest].join('|'))
  if (typeof signature !== 'string' || !/^[A-Za-z0-9+/]{512}$/.test(signature) ||
      !verify('sha256', message, releaseKey, Buffer.from(signature, 'base64'))) throw invalid
}

export async function latestBuild(current: string, portable: boolean, signal: AbortSignal) {
  const data = []
  for await (const chunk of chunks(await request(null, signal), 1024 * 1024)) data.push(chunk)
  const release = JSON.parse(Buffer.concat(data).toString('utf8'))
  const build = selectBuild(release, current, portable)
  if (build) await authenticate(release, build, signal)
  return build
}

export async function downloadBuild(asset: Asset, file: string, signal: AbortSignal, progress: (n: number) => void) {
  const handle = await open(file, 'wx')
  let verified = false
  try {
    const hash = createHash('sha256')
    let size = 0
    for await (const chunk of chunks(await request(asset.id, signal), asset.size)) {
      hash.update(chunk)
      await handle.writeFile(chunk)
      size += chunk.length
      progress(size / asset.size)
    }
    if (size !== asset.size || 'sha256:' + hash.digest('hex') !== asset.digest) {
      throw new UpdateError('Update verification failed. The download was discarded.')
    }
    signal.throwIfAborted()
    verified = true
  } finally {
    await handle.close()
    if (!verified) await unlink(file)
  }
}
