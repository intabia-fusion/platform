//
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

import { type IncomingHttpHeaders } from 'http'

/**
 * The address the outermost trusted proxy appended to x-forwarded-for, counted from the right.
 * The left entries are whatever the client sent. Callers pass how many proxies in front of the
 * service they trust; at 0 the socket address is used.
 */
export function clientAddress (headers: IncomingHttpHeaders, ip: string, trustedProxyHops: number): string {
  if (trustedProxyHops <= 0) return ip
  const fwd = headers['x-forwarded-for']
  const entries = ((Array.isArray(fwd) ? fwd.join(',') : fwd) ?? '').split(',')
  const parts = entries.map((h) => h.trim()).filter((h) => h !== '')
  return parts.length === 0 ? ip : parts[Math.max(parts.length - trustedProxyHops, 0)]
}
