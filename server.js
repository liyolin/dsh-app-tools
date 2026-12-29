/**
 * App tools — Host half.
 *
 * Registers authenticated same-origin HTTP routes used by the Web Client pages:
 *  - a command runner that executes Bionic shell commands as the app user
 *    through the profile's `ctx.shell` executor, tracking the working directory
 *    with a sentinel printed after the command;
 *  - a file manager restricted to the app's own private data directory
 *    (`/data/data/<package>`), with listing, preview, rename, delete, mkdir and
 *    export to shared storage.
 *
 * The routes run inside the app process (same uid as the engine), so they see
 * the private directory without root. Authorization delegates to the Web
 * carrier's Connection service (0.4 `admit`, older `requestRejection`) for the
 * signed browser-session cookie; file routes also accept this plugin's own
 * token header (shown in the "ADB access" page) so `adb shell curl` can
 * manage files. Routes are
 * registered as `anonymous` so the handler can admit either credential;
 * Connection still applies its Host/Origin source check to those routes, and
 * without the Connection service the handler fails closed.
 */
import { createReadStream } from 'node:fs'
import { cp, lstat, mkdir, open, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'

export const name = 'dsh-app-tools'
export const inject = ['webServer', 'shell']

const API = '/api/app-tools'
const SHARED_EXPORT_DIR = '/sdcard/Download/dsh-out'
const ADB_TOKEN_HEADER = 'x-dsh-app-tools-token'
const UPLOAD_MAX_BYTES = 512 * 1024 * 1024
const LIMITS = { body: 1024 * 1024, text: 512 * 1024, image: 8 * 1024 * 1024 }
const IMAGE_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
}

class RouteError extends Error {
  constructor(status, code, detail) {
    super(detail || code)
    this.status = status
    this.code = code
    this.detail = detail || ''
  }
}

function getService(ctx, serviceName) {
  try {
    return ctx.get(serviceName)
  } catch {
    return undefined
  }
}

function sendJson(res, status, payload) {
  if (res.headersSent) return
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(payload))
}

function sendRouteError(res, error) {
  if (error instanceof RouteError) {
    sendJson(res, error.status, { ok: false, error: error.code, detail: error.detail })
    return
  }
  const code = error && typeof error === 'object' ? error.code : undefined
  const table = {
    ENOENT: [404, 'not-found'],
    EEXIST: [409, 'already-exists'],
    EACCES: [403, 'forbidden'],
    EPERM: [403, 'forbidden'],
    ENOTDIR: [400, 'wrong-type'],
    EISDIR: [400, 'wrong-type'],
    ENOTEMPTY: [409, 'not-empty'],
    ENOSPC: [507, 'no-space'],
    ENAMETOOLONG: [400, 'bad-name'],
  }
  const [status, name] = table[code] || [500, 'internal']
  sendJson(res, status, { ok: false, error: name, detail: error instanceof Error ? error.message : String(error) })
}

function headerOf(req, name) {
  const value = req.headers ? req.headers[name] : undefined
  return typeof value === 'string' ? value : Array.isArray(value) ? value[0] : ''
}

function tokenMatches(expected, provided) {
  if (typeof expected !== 'string' || expected.length < 8) return false
  if (typeof provided !== 'string' || provided.length !== expected.length) return false
  return timingSafeEqual(Buffer.from(expected), Buffer.from(provided))
}

function adbTokenPath() {
  const home = process.env.DSH_HOME || '/data/data/com.dsharnessmobile.shell/files/home/.dsh'
  return join(home, 'app-tools', 'adb-token.json')
}

let cachedToken = null

async function getAdbToken() {
  if (cachedToken !== null) return cachedToken
  try {
    const parsed = JSON.parse(await readFile(adbTokenPath(), 'utf8'))
    if (parsed && typeof parsed.token === 'string' && parsed.token.length >= 24) {
      cachedToken = parsed.token
      return cachedToken
    }
  } catch {}
  return rotateAdbToken()
}

async function rotateAdbToken() {
  const token = randomBytes(24).toString('base64url')
  const file = adbTokenPath()
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify({ token, createdAt: new Date().toISOString() }) + '\n', { mode: 0o600 })
  cachedToken = token
  return token
}

/**
 * Admit a request either through the Web carrier's browser session or, for
 * routes that opt in, through this plugin's persistent token header
 * (`x-dsh-app-tools-token`, shown in the ADB access page). Host/Origin
 * rejections (403) are never bypassed by a token.
 */
async function authorizeRequest(readConnection, req, res, allowToken) {
  const connection = readConnection()
  if (!connection) {
    // Fail closed: this Web deployment authenticates every request through
    // Connection, so without it there is no trustworthy request identity.
    sendJson(res, 503, { ok: false, error: 'auth-unavailable', detail: '' })
    return false
  }
  let rejection = 401
  try {
    rejection = connectionRejection(connection, req)
  } catch {
    rejection = 401
  }
  if (rejection === undefined) return true
  if (rejection === 403) {
    sendJson(res, 403, { ok: false, error: 'forbidden', detail: '' })
    return false
  }
  if (allowToken) {
    const pluginToken = await getAdbToken()
    if (tokenMatches(pluginToken, headerOf(req, ADB_TOKEN_HEADER))) return true
  }
  sendJson(res, 401, {
    ok: false,
    error: 'unauthorized',
    detail: allowToken ? `send a valid ${ADB_TOKEN_HEADER} header` : '',
  })
  return false
}

/** 0.4 Connection returns a Peer admission; the older handle returns a rejection code directly. */
function connectionRejection(connection, request) {
  if (typeof connection.requestRejection === 'function') return connection.requestRejection(request)
  if (typeof connection.admit !== 'function') return 403
  const result = connection.admit(request)
  if (!result || typeof result !== 'object') return 403
  if ('rejection' in result) return result.rejection === 401 ? 401 : 403
  const peer = result.peer
  const principal = peer && peer.principal
  return principal && principal.kind === 'owner' && peer.signal && peer.signal.aborted === false ? undefined : 403
}

function readJson(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = []
    let size = 0
    let settled = false
    const fail = (error) => {
      if (settled) return
      settled = true
      rejectBody(error)
    }
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > LIMITS.body) {
        fail(new RouteError(413, 'body-too-large'))
        try { req.resume() } catch {}
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (settled) return
      settled = true
      if (chunks.length === 0) {
        resolveBody({})
        return
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        resolveBody(parsed && typeof parsed === 'object' ? parsed : {})
      } catch {
        rejectBody(new RouteError(400, 'bad-json'))
      }
    })
    req.on('error', (error) => fail(error))
  })
}

/** Canonical app data directory: <HOME>/../.. -> realpath /data/data/<package>. */
let cachedRoot = null
async function appRoot() {
  if (cachedRoot !== null) return cachedRoot
  const home = process.env.HOME || '/data/data/com.dsharnessmobile.shell/files/home'
  cachedRoot = await realpath(resolve(home, '..', '..'))
  return cachedRoot
}

async function appHome() {
  const home = process.env.HOME || '/data/data/com.dsharnessmobile.shell/files/home'
  try {
    return await realpath(home)
  } catch {
    return appRoot()
  }
}

function isInside(root, candidate) {
  return candidate === root || candidate.startsWith(root + sep)
}

function requireAbsolute(input) {
  if (typeof input !== 'string' || input === '' || input.includes('\0') || !input.startsWith('/')) {
    throw new RouteError(400, 'bad-path')
  }
}

/**
 * Resolve a client path to a canonical path inside the app data directory,
 * following a leaf symlink (used by listing and preview).
 */
async function resolveInside(input, options = {}) {
  requireAbsolute(input)
  const root = await appRoot()
  const candidate = resolve(input)
  if (!isInside(root, candidate)) throw new RouteError(403, 'outside-root')
  if (options.mustExist === false) {
    let parentReal
    try {
      parentReal = await realpath(dirname(candidate))
    } catch (error) {
      if (error && error.code === 'ENOENT') throw new RouteError(404, 'not-found')
      throw error
    }
    if (!isInside(root, parentReal)) throw new RouteError(403, 'outside-root')
    return join(parentReal, basename(candidate))
  }
  let real
  try {
    real = await realpath(candidate)
  } catch (error) {
    if (error && error.code === 'ENOENT') throw new RouteError(404, 'not-found')
    throw error
  }
  if (!isInside(root, real)) throw new RouteError(403, 'outside-root')
  return real
}

/**
 * Resolve an existing entry for delete/rename without following a final
 * symlink: the parent is canonicalized and checked, the leaf itself is kept.
 */
async function resolveLeaf(input) {
  requireAbsolute(input)
  const root = await appRoot()
  const candidate = resolve(input)
  if (!isInside(root, candidate)) throw new RouteError(403, 'outside-root')
  let parentReal
  try {
    parentReal = await realpath(dirname(candidate))
  } catch (error) {
    if (error && error.code === 'ENOENT') throw new RouteError(404, 'not-found')
    throw error
  }
  if (!isInside(root, parentReal)) throw new RouteError(403, 'outside-root')
  const leaf = join(parentReal, basename(candidate))
  if (leaf === root) throw new RouteError(400, 'bad-path')
  try {
    await lstat(leaf)
  } catch (error) {
    if (error && error.code === 'ENOENT') throw new RouteError(404, 'not-found')
    throw error
  }
  return leaf
}

function validateName(value) {
  if (typeof value !== 'string') throw new RouteError(400, 'bad-name')
  const name = value.trim()
  if (name === '' || name === '.' || name === '..' || name.includes('/') || name.includes('\0')) {
    throw new RouteError(400, 'bad-name')
  }
  return name
}

async function exists(path) {
  try {
    await lstat(path)
    return true
  } catch {
    return false
  }
}

async function statusPayload() {
  const root = await appRoot()
  const home = await appHome()
  const workspaces = join(home, '.dsh', 'workspaces')
  return {
    ok: true,
    root,
    home,
    paths: {
      root,
      files: join(root, 'files'),
      home,
      workspaces,
      incoming: join(workspaces, 'incoming'),
    },
  }
}

async function terminalExec(ctx, body, signal) {
  const shell = getService(ctx, 'shell')
  if (!shell) throw new RouteError(503, 'shell-unavailable', 'No shell executor is available in this profile.')
  const command = typeof body.command === 'string' ? body.command : ''
  if (command.trim() === '') throw new RouteError(400, 'empty-command')
  const home = await appHome()
  let cwd = typeof body.cwd === 'string' && body.cwd !== '' ? body.cwd : home
  try {
    const info = await stat(cwd)
    if (!info.isDirectory()) cwd = home
  } catch {
    cwd = home
  }

  // Print a sentinel with the shell's post-command PWD so a `cd` in this
  // command carries over to the next one, then exit with the command's status.
  const marker = `__DSH_APP_TOOLS_CWD_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}__`
  const wrapped = `${command}\n__dsh_app_tools_rc=$?\nprintf '%s%s%s' '${marker}' "$PWD" '${marker}'\nexit $__dsh_app_tools_rc`
  const timeoutMs = Number.isFinite(body.timeoutMs) && body.timeoutMs >= 1000 ? Math.min(body.timeoutMs, 600000) : 120000
  const spec = shell.resolve({ command: wrapped, workdir: cwd, timeoutMs, onExpiry: 'kill', signal })
  const startedAt = Date.now()
  const handle = await shell.execute(spec)
  const result = await handle.result()
  let stdout = result.stdout && typeof result.stdout.text === 'string' ? result.stdout.text : ''
  const stderr = result.stderr && typeof result.stderr.text === 'string' ? result.stderr.text : ''
  let nextCwd = cwd
  const first = stdout.indexOf(marker)
  if (first !== -1) {
    const second = stdout.indexOf(marker, first + marker.length)
    if (second !== -1) {
      const found = stdout.slice(first + marker.length, second)
      if (found !== '') nextCwd = found
      stdout = stdout.slice(0, first) + stdout.slice(second + marker.length)
    }
  }
  return {
    ok: true,
    cwd: nextCwd,
    stdout,
    stderr,
    exitCode: result.exitCode,
    signal: result.signal,
    timedOut: result.timedOut,
    aborted: result.aborted,
    stdoutTruncated: Boolean(result.stdout && result.stdout.truncated),
    stderrTruncated: Boolean(result.stderr && result.stderr.truncated),
    durationMs: Date.now() - startedAt,
  }
}

async function fsList(url) {
  const root = await appRoot()
  const requested = url.searchParams.get('path')
  const dir = await resolveInside(requested === null || requested === '' ? root : requested)
  const info = await stat(dir)
  if (!info.isDirectory()) throw new RouteError(400, 'not-a-directory')
  const dirents = await readdir(dir, { withFileTypes: true })
  const entries = await Promise.all(dirents.map(async (dirent) => {
    const full = join(dir, dirent.name)
    let stats = null
    try {
      stats = await lstat(full)
    } catch {}
    let kind = 'other'
    let link = false
    if (dirent.isSymbolicLink()) {
      link = true
      kind = 'link'
      // Resolve the link only for navigation hints, and only while it stays
      // inside the app directory; the entry path stays the link itself.
      try {
        const real = await realpath(full)
        if (isInside(root, real)) {
          const target = await stat(real)
          if (target.isDirectory()) kind = 'dir'
          else if (target.isFile()) kind = 'file'
        }
      } catch {}
    } else if (dirent.isDirectory()) kind = 'dir'
    else if (dirent.isFile()) kind = 'file'
    return {
      name: dirent.name,
      path: full,
      kind,
      link,
      size: stats ? stats.size : null,
      mtimeMs: stats ? stats.mtimeMs : null,
    }
  }))
  const rank = { dir: 0, file: 1, link: 2, other: 3 }
  entries.sort((a, b) => (rank[a.kind] - rank[b.kind]) || a.name.localeCompare(b.name, 'zh'))
  return { ok: true, path: dir, parent: dir === root ? null : dirname(dir), root, entries }
}

function looksBinary(chunk) {
  const limit = Math.min(chunk.length, 8192)
  for (let index = 0; index < limit; index += 1) {
    if (chunk[index] === 0) return true
  }
  return false
}

async function fsContent(url) {
  const file = await resolveInside(url.searchParams.get('path') || '')
  const info = await stat(file)
  if (!info.isFile()) throw new RouteError(400, 'not-a-file')
  const mime = IMAGE_MIME[extname(file).toLowerCase()]
  if (mime) {
    if (info.size > LIMITS.image) return { ok: true, kind: 'binary', size: info.size, mime }
    const buffer = await readFile(file)
    return { ok: true, kind: 'image', size: info.size, mime, dataUrl: `data:${mime};base64,${buffer.toString('base64')}` }
  }
  const handle = await open(file, 'r')
  try {
    const length = Math.min(info.size, LIMITS.text + 1)
    const buffer = Buffer.alloc(length)
    const { bytesRead } = await handle.read(buffer, 0, length, 0)
    const chunk = buffer.subarray(0, bytesRead)
    if (looksBinary(chunk)) return { ok: true, kind: 'binary', size: info.size }
    return {
      ok: true,
      kind: 'text',
      size: info.size,
      truncated: info.size > LIMITS.text,
      text: chunk.toString('utf8', 0, Math.min(bytesRead, LIMITS.text)),
    }
  } finally {
    await handle.close()
  }
}

async function fsMkdir(body) {
  const base = await resolveInside(body.path)
  const baseInfo = await stat(base)
  if (!baseInfo.isDirectory()) throw new RouteError(400, 'not-a-directory')
  const name = validateName(body.name)
  const target = join(base, name)
  const root = await appRoot()
  if (!isInside(root, target)) throw new RouteError(403, 'outside-root')
  await mkdir(target)
  return { ok: true, path: target }
}

async function fsRename(body) {
  const source = await resolveLeaf(body.path)
  const root = await appRoot()
  const name = validateName(body.name)
  const target = join(dirname(source), name)
  if (!isInside(root, target)) throw new RouteError(403, 'outside-root')
  if (target === source) return { ok: true, path: target }
  if (await exists(target)) throw new RouteError(409, 'already-exists')
  await rename(source, target)
  return { ok: true, path: target }
}

async function fsDelete(body) {
  const target = await resolveLeaf(body.path)
  await rm(target, { recursive: true, force: false })
  return { ok: true }
}

async function fsExport(body) {
  const source = await resolveInside(body.path)
  const root = await appRoot()
  if (source === root) throw new RouteError(400, 'bad-path')
  await mkdir(SHARED_EXPORT_DIR, { recursive: true })
  const baseName = basename(source) || 'item'
  let dest = join(SHARED_EXPORT_DIR, baseName)
  let counter = 1
  while (await exists(dest)) {
    dest = join(SHARED_EXPORT_DIR, `${baseName} (${counter})`)
    counter += 1
  }
  await cp(source, dest, { recursive: true, force: false, errorOnExist: false })
  return { ok: true, source, dest }
}

/** Stream one file's raw bytes (download for adb/curl); the handler owns the response. */
async function fsReadRaw(req, res, url) {
  const file = await resolveInside(url.searchParams.get('path') || '')
  const handle = await open(file, 'r')
  try {
    const info = await handle.stat()
    if (!info.isFile()) throw new RouteError(400, 'not-a-file')
    const name = basename(file)
    res.writeHead(200, {
      'content-type': IMAGE_MIME[extname(file).toLowerCase()] || 'application/octet-stream',
      'content-length': String(info.size),
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      'cache-control': 'no-store',
    })
    await pipeline(handle.createReadStream({ autoClose: false }), res)
  } finally {
    await handle.close().catch(() => {})
  }
}

/** Write the raw request body to one file (upload for adb/curl); overwrite by default. */
async function fsWriteRaw(req, res, url) {
  const target = await resolveInside(url.searchParams.get('path') || '', { mustExist: false })
  const existing = await lstat(target).catch(() => null)
  if (existing && existing.isDirectory()) throw new RouteError(400, 'not-a-file')
  if (url.searchParams.get('overwrite') === '0' && existing) throw new RouteError(409, 'already-exists')
  const temp = join(dirname(target), `.dsh-upload-${randomBytes(6).toString('hex')}.tmp`)
  const handle = await open(temp, 'wx', 0o600)
  let size = 0
  try {
    for await (const chunk of req) {
      size += chunk.length
      if (size > UPLOAD_MAX_BYTES) throw new RouteError(413, 'body-too-large')
      let offset = 0
      while (offset < chunk.length) {
        const { bytesWritten } = await handle.write(chunk, offset, chunk.length - offset)
        if (bytesWritten <= 0) throw new Error('app-tools: short write while uploading')
        offset += bytesWritten
      }
    }
    await handle.sync().catch(() => {})
    await handle.close()
    await rename(temp, target)
  } catch (error) {
    await handle.close().catch(() => {})
    await rm(temp, { force: true }).catch(() => {})
    throw error
  }
  return { ok: true, path: target, size }
}

function engineBaseUrl(ctx) {
  let port = 4145
  let origin = ''
  try {
    if (typeof ctx.webServer.getOrigin === 'function') origin = ctx.webServer.getOrigin()
    const value = ctx.webServer.port
    if (typeof value === 'number' && value > 0) port = value
  } catch {}
  return `${origin !== '' ? origin : `http://127.0.0.1:${port}`}${API}`
}

async function adbInfoPayload(ctx) {
  return {
    ok: true,
    token: await getAdbToken(),
    tokenHeader: ADB_TOKEN_HEADER,
    baseUrl: engineBaseUrl(ctx),
    root: await appRoot(),
    home: await appHome(),
  }
}

async function adbRotatePayload(ctx) {
  await rotateAdbToken()
  return adbInfoPayload(ctx)
}

export function apply(ctx) {
  // Create the adb token eagerly so the first adb request does not wait for
  // token generation and the UI can show it immediately.
  getAdbToken().catch(() => {})

  // 0.4 Connection traces `admit()` through a scope holding its authentication
  // registry; older profiles have no such service, so the callback simply never
  // runs and the root service is used.
  let connectionScope = ctx
  try {
    if (typeof ctx.inject === 'function') {
      ctx.inject(['connection:authentication'], (scope) => {
        connectionScope = scope
        scope.effect(() => () => {
          if (connectionScope === scope) connectionScope = ctx
        }, 'app-tools: connection scope')
      })
    }
  } catch {}
  const readConnection = () => {
    try {
      return connectionScope.get('connection')
    } catch {
      return undefined
    }
  }

  const register = (method, path, handler, options = {}) => {
    const allowToken = options.token === true
    const raw = options.raw === true
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: API + path,
      // Anonymous at the WebServer level so the handler can admit either the
      // browser session or a loopback token; Connection still enforces its
      // Host/Origin source check for anonymous routes.
      auth: 'anonymous',
      handler: async (req, res) => {
        try {
          if (!(await authorizeRequest(readConnection, req, res, allowToken))) return
          if (req.method !== method) {
            sendJson(res, 405, { ok: false, error: 'method-not-allowed', detail: '' })
            return
          }
          const url = new URL(req.url || '/', 'http://127.0.0.1')
          if (raw) {
            const result = await handler(req, res, url)
            if (result !== undefined && !res.headersSent) sendJson(res, 200, result)
            return
          }
          const body = method === 'POST' ? await readJson(req) : undefined
          // Abort the command when the browser cancels the fetch or leaves the
          // page: the response closes before it finished normally.
          let signal
          if (method === 'POST') {
            const controller = new AbortController()
            signal = controller.signal
            res.on('close', () => {
              if (!res.writableEnded) controller.abort()
            })
          }
          const result = await handler(body, url, signal)
          sendJson(res, 200, result)
        } catch (error) {
          if (res.headersSent) {
            try { res.destroy() } catch {}
            return
          }
          sendRouteError(res, error)
        }
      },
    }), `app-tools: route ${path}`)
  }
  register('GET', '/status', () => statusPayload(), { token: true })
  register('POST', '/terminal/exec', (body, url, signal) => terminalExec(ctx, body, signal))
  register('GET', '/fs/list', (body, url) => fsList(url), { token: true })
  register('GET', '/fs/content', (body, url) => fsContent(url), { token: true })
  register('GET', '/fs/read', (req, res, url) => fsReadRaw(req, res, url), { token: true, raw: true })
  register('POST', '/fs/write', (req, res, url) => fsWriteRaw(req, res, url), { token: true, raw: true })
  register('POST', '/fs/mkdir', body => fsMkdir(body), { token: true })
  register('POST', '/fs/rename', body => fsRename(body), { token: true })
  register('POST', '/fs/delete', body => fsDelete(body), { token: true })
  register('POST', '/fs/export', body => fsExport(body), { token: true })
  register('GET', '/adb/info', () => adbInfoPayload(ctx), { token: true })
  register('POST', '/adb/token/rotate', () => adbRotatePayload(ctx))
}
