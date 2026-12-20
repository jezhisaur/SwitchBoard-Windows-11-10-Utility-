import sharp from 'sharp'
import pngToIco from 'png-to-ico'
import { mkdir, writeFile } from 'fs/promises'
import { join } from 'path'

const root = process.cwd()
const svg = join(root, 'resources', 'logo.svg')
const buildDir = join(root, 'build')
await mkdir(buildDir, { recursive: true })

const sizes = [16, 24, 32, 48, 64, 128, 256, 512]
const paths = []
for (const size of sizes) {
  const out = join(buildDir, `icon-${size}.png`)
  await sharp(svg).resize(size, size).png().toFile(out)
  paths.push(out)
}

await sharp(svg).resize(512, 512).png().toFile(join(root, 'resources', 'icon.png'))

const icoPaths = [16, 24, 32, 48, 64, 128, 256].map((size) => join(buildDir, `icon-${size}.png`))
const ico = await pngToIco(icoPaths)
await writeFile(join(buildDir, 'icon.ico'), ico)

console.log('Generated build/icon.ico and resources/icon.png')
