/**
 * Resolves a CommonJS or transpiled ESM default/named export across bundler
 * wrappers (e.g. Rolldown, esbuild, SWC, or native Node CJS/ESM interop).
 */
function resolveExport(mod, namedKey = null) {
  if (typeof mod === 'function') return mod;
  if (mod && namedKey && typeof mod[namedKey] === 'function') return mod[namedKey];
  if (mod && typeof mod.default === 'function') return mod.default;
  if (mod && mod.default && namedKey && typeof mod.default[namedKey] === 'function') return mod.default[namedKey];
  if (mod && mod.default && typeof mod.default.default === 'function') return mod.default.default;
  if (mod && namedKey && mod[namedKey] !== undefined) return mod[namedKey];
  if (mod && 'default' in mod && mod.default !== undefined) return mod.default;
  return mod;
}

module.exports = { resolveExport };
