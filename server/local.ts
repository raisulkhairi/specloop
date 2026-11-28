import type { Request } from 'express'

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/
const safeHost = (o: string) => { try { return new URL(o).host } catch { return '' } }

/** Hanya localhost: host header & (jika ada) origin harus lokal. */
export function isLocalRequest(req: Request) {
  const origin = req.headers.origin
  return LOCAL.test(req.headers.host ?? '') && (!origin || LOCAL.test(safeHost(origin)))
}
