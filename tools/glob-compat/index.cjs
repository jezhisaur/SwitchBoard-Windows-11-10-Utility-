// @electron/asar 3 promisifies glob.glob and rimraf 2 uses the callback and sync APIs.
const modern = require('modern-glob')
const optionsFor = options => ({ windowsPathsNoEscape: process.platform === 'win32', ...options })
function glob(pattern, options, callback) {
  if (typeof options === 'function') return glob(pattern, {}, options)
  const results = modern.glob(pattern, optionsFor(options))
  if (!callback) return results
  results.then(files => callback(null, files), callback)
}
module.exports = Object.assign(glob, {
  glob,
  sync: (pattern, options) => modern.globSync(pattern, optionsFor(options)),
  hasMagic: pattern => modern.hasMagic(pattern, optionsFor({}))
})
