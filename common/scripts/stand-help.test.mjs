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
import test from 'node:test'
import assert from 'node:assert/strict'
import { composeLines, clusterLines, main } from './stand-help.mjs'

const details = (workingDir, service, configFiles, ports) => ({ project: 'sanity', workingDir, service, configFiles, ports })

test('reports stopped monitoring with configured port and only local test credentials', () => {
  const containers = [
    { ID: 'front', State: 'running', Names: 'front' },
    { ID: 'monitor', State: 'exited', Names: 'monitor' },
    { ID: 'foreign', State: 'running', Names: 'foreign' }
  ]
  const ports = { front: details('/repo/tests', 'nginx', '', { '8083/tcp': [{ HostPort: '8083' }] }), monitor: details('/repo/tests', 'openobserve', '/repo/tests/docker-compose.openobserve.yaml', { '5080/tcp': [{ HostPort: '18082' }] }), foreign: details('/other/tests', 'clickstack', '/other/tests/docker-compose.monitoring.yaml', {}) }
  const output = composeLines(containers, (id) => ports[id], '/repo').join('\n')
  assert.match(output, /Front: работает, http:\/\/127\.0\.0\.1:8083/)
  assert.match(output, /OpenObserve: остановлен, после запуска http:\/\/127\.0\.0\.1:18082/)
  assert.match(output, /root@example.com.*Monitoring1!/)
  assert.doesNotMatch(output, /ClickStack/)
})

test('shows ready Kubernetes services and explicit local context', () => {
  const deployments = { items: [{ metadata: { namespace: 'fusion-sanity', name: 'front' }, status: { readyReplicas: 1 } }, { metadata: { namespace: 'external', name: 'front' }, status: { readyReplicas: 1 } }] }
  const endpoints = { items: [{ metadata: { name: 'openobserve' }, subsets: [{ addresses: [{}] }] }, { metadata: { name: 'monitoring-app' } }] }
  const output = clusterLines('k3d-fusion', deployments, endpoints).join('\n')
  assert.match(output, /sanity: работает/)
  assert.match(output, /OpenObserve: работает/)
  assert.match(output, /ClickStack: не готов/)
  assert.match(output, /kubectl --context k3d-fusion/)
  assert.doesNotMatch(output, /external/)
})

test('distinguishes unavailable Docker from an empty list and does not query external clusters', () => {
  const messages = []
  main(() => undefined, (line) => messages.push(line))
  assert.deepEqual(messages, ['Docker недоступен'])
  messages.length = 0
  const calls = []
  main((bin, args) => { calls.push([bin, args]); return '' }, (line) => messages.push(line))
  assert.deepEqual(messages, ['Compose: стенды не найдены'])
  assert.equal(calls.length, 1)
  assert.equal(calls[0][0], 'docker')
})

test('reports the published HTTPS port for a running local cluster', () => {
  const output = []
  const run = (bin, args) => {
    if (bin === 'docker' && args[0] === 'ps') return '"cluster"\t"k3d-fusion-server-0"\t"running"\n'
    if (bin === 'docker' && args[0] === 'inspect') return undefined
    if (bin === 'docker' && args[0] === 'port') return '0.0.0.0:8443\r\n[::]:8443\r\n'
    if (bin === 'kubectl' && args.includes('deployments')) return 'fusion-sanity front 1\n'
    if (bin === 'kubectl') return '{"items":[]}'
  }
  main(run, (line) => output.push(line))
  assert.match(output.join('\n'), /https:\/\/sanity\.fusion\.localhost:8443/)
})
