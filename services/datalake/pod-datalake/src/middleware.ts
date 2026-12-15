//
// Copyright © 2025 Hardcore Engineering Inc.
// Copyright © 2026 Intabia Fusion.
//
// Licensed under the Eclipse Public License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may
// obtain a copy of the License at https://www.eclipse.org/legal/epl-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
//
// See the License for the specific language governing permissions and
// limitations under the License.
//

import { readOnlyGuestAccountUuid, systemAccountUuid } from '@hcengineering/core'
import { extractToken, hasWorkspaceAccess } from '@hcengineering/server-client'
import { ADMIN_SESSION_TTL_SEC, hasAdminSession, Token } from '@hcengineering/server-token'
import { type Response, type Request, type NextFunction, RequestHandler } from 'express'
import { validate } from 'uuid'
import { type PublicFileAccess } from './datalake/publicFileAccess'
import { ApiError } from './error'

export const withSystemAuthorization: RequestHandler = (req, res, next) => {
  try {
    const token = extractToken(req.headers)
    if (token?.account !== systemAccountUuid) throw new ApiError(401, 'Unauthorized')
    next()
  } catch (error) {
    next(error)
  }
}

export const withStorageAdminAuthorization: RequestHandler = (req, res, next) => {
  const token = extractToken(req.headers)
  if (
    token === undefined ||
    (token.extra?.admin !== 'true' && token.extra?.billingAdmin !== 'true') ||
    token.account === systemAccountUuid ||
    token.extra?.service !== undefined ||
    !hasAdminSession(token, ADMIN_SESSION_TTL_SEC)
  ) {
    res.sendStatus(403)
    return
  }
  next()
}

export interface KeepAliveOptions {
  timeout: number
  max: number
}

export interface RequestWithAuth extends Request {
  token?: Token
}

export const keepAlive = (options: KeepAliveOptions): RequestHandler => {
  const { timeout, max } = options
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Connection', 'keep-alive')
    res.setHeader('Keep-Alive', `timeout=${timeout}, max=${max}`)
    next()
  }
}

export const withAdminAuthorization = (req: RequestWithAuth, res: Response, next: NextFunction): void => {
  try {
    const token = extractToken(req.headers)
    if (token == null || !(token.account === systemAccountUuid || token.extra?.admin === 'true')) {
      throw new ApiError(401, 'Unauthorized')
    }
    req.token = token

    next()
  } catch (err: any) {
    next(err)
  }
}

// Guest links used to carry the pod name in `service`. Old love ones have no guest flag,
// only the read-only guest account.
export const isServiceToken = (token?: Token): boolean =>
  token?.extra?.service !== undefined && token.extra.guest !== 'true' && token.account !== readOnlyGuestAccountUuid

export function createAuthorization (publicFiles?: Pick<PublicFileAccess, 'canRead'>): RequestHandler {
  return (req: RequestWithAuth, res, next) => {
    const token = extractToken(req.headers)
    if (publicFiles !== undefined) {
      // The same URL can be requested with member or guest credentials.
      res.vary('Cookie').vary('Authorization')
      res.setHeader('Cache-Control', 'no-store')
    }
    if (
      token?.extra?.guest === 'true' &&
      publicFiles !== undefined &&
      (req.method === 'GET' || req.method === 'HEAD')
    ) {
      const { workspace, name } = req.params
      const { linkId } = token.extra
      if (
        token.workspace !== workspace ||
        !validate(workspace) ||
        typeof linkId !== 'string' ||
        linkId.length === 0 ||
        linkId.length > 255 ||
        name.length > 255
      ) {
        next(new ApiError(404))
        return
      }
      void publicFiles
        .canRead(workspace, linkId, name)
        .then((allowed) => {
          if (!allowed) throw new ApiError(404)
          req.token = token
          res.locals.publicFile = true
          next()
        })
        .catch(next)
      return
    }
    if (
      token == null ||
      token.extra?.guest === 'true' ||
      token.extra?.readonly === 'true' ||
      token.account === readOnlyGuestAccountUuid
    ) {
      next(new ApiError(401, 'Unauthorized'))
      return
    }
    req.token = token
    next()
  }
}

export const withAuthorization: RequestHandler = createAuthorization()

export const withWorkspace = (req: RequestWithAuth, res: Response, next: NextFunction): void => {
  if (req.params.workspace === undefined || req.params.workspace === '' || !validate(req.params.workspace)) {
    next(new ApiError(400, 'Missing workspace'))
    return
  }
  // If authorization is not enforced allow any workspace
  if (req.token != null) {
    if (!hasWorkspaceAccess(req.token, req.params.workspace) && req.token.extra?.admin !== 'true') {
      throw new ApiError(401, 'Unauthorized')
    }
  }

  next()
}

export const withBlob = (req: RequestWithAuth, res: Response, next: NextFunction): void => {
  if (req.params.workspace === undefined || req.params.workspace === '' || !validate(req.params.workspace)) {
    next(new ApiError(400, 'Missing workspace'))
    return
  }
  if (req.params.name === undefined || req.params.name === '') {
    next(new ApiError(400, 'Missing blob name'))
    return
  }
  // If authorization is not enforced allow any workspace
  if (req.token != null) {
    if (!hasWorkspaceAccess(req.token, req.params.workspace) && req.token.extra?.admin !== 'true') {
      throw new ApiError(401, 'Unauthorized')
    }
  }

  next()
}

export const withReadonly = (req: RequestWithAuth, res: Response, next: NextFunction): void => {
  if (req.method === 'GET' || req.method === 'HEAD') {
    next()
    return
  }

  next(new ApiError(403, 'Service is in read-only mode'))
}
