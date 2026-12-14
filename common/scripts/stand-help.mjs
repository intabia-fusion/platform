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
import { spawnSync } from 'node:child_process'
import { dirname, resolve, normalize } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const credentials = {
  openobserve: ['OpenObserve', 'root@example.com', 'Monitoring1!', 'docker-compose.openobserve.yaml', 5080],
  clickstack: ['ClickStack', 'monitoring@fusion.localhost', 'Monitoring1!', 'docker-compose.monitoring.yaml', 8080]
}
const namespaces = { 'fusion-sanity': 'sanity', 'fusion-dev': 'dev', 'fusion-ws': 'ws', 'fusion-api': 'api', 'fusion-qms': 'qms' }

export function composeLines (containers, inspect, base = root) {
  const allowed = ['tests', 'ws-tests', 'qms-tests', 'api-tests', 'dev'].map((dir) => normalize(resolve(base, dir)))
  const groups = new Map()
  for (const c of containers) {
    const details = inspect(c.ID)
    if (details === undefined) continue
    const { project, service, configFiles, ports: binding } = details
    const workingDir = normalize(details.workingDir ?? '')
    if (!allowed.includes(workingDir) || project === undefined || !['nginx', 'openobserve', 'clickstack'].includes(service)) continue
    const key = `${project} (${workingDir})`
    const lines = groups.get(key) ?? []
    const portNumber = service === 'nginx' ? (workingDir === normalize(resolve(base, 'dev')) ? 8087 : 8083) : credentials[service][4]
    const ports = binding[`${portNumber}/tcp`] ?? []
    const hostPort = ports[0]?.HostPort
    const status = c.State === 'running' ? 'работает' : 'остановлен'
    const url = hostPort === undefined ? 'порт не опубликован' : `http://127.0.0.1:${hostPort}`
    if (service === 'nginx') lines.push(`  Front: ${status}, ${url}`)
    else {
      const [name, login, password, overlay] = credentials[service]
      const config = (configFiles ?? '').split(',').some((file) => file.endsWith(`/${overlay}`) || file.endsWith(`\\${overlay}`)) && workingDir === normalize(resolve(base, 'tests'))
      lines.push(`  ${name}: ${status}, ${c.State === 'running' ? '' : 'после запуска '}${url}${config ? `, тестовый логин ${login}, пароль ${password}` : ''}`)
    }
    groups.set(key, lines)
  }
  return [...groups].flatMap(([name, lines]) => [`Compose ${name}`, ...lines])
}

function command (bin, args) {
  const result = spawnSync(bin, args, { encoding: 'utf8', timeout: 5000 })
  if (result.error || result.status !== 0) return undefined
  return result.stdout
}

export function clusterLines (context, deployments, endpoints, httpsPort = '443') {
  const lines = [`Kubernetes ${context}`]
  for (const item of deployments.items ?? []) {
    const name = namespaces[item.metadata?.namespace]
    if (name === undefined || item.metadata?.name !== 'front') continue
    const ready = (item.status?.readyReplicas ?? 0) > 0
    const port = httpsPort === '443' ? '' : `:${httpsPort}`
    lines.push(`  ${name}: ${ready ? 'работает' : 'остановлен'}, https://${name}.fusion.localhost${port}`)
  }
  for (const [service, name, login, port] of [['openobserve', 'OpenObserve', 'root@example.com', 5080], ['monitoring-app', 'ClickStack', 'monitoring@fusion.localhost', 3000]]) {
    const endpoint = (endpoints.items ?? []).find((item) => item.metadata?.name === service)
    if (endpoint === undefined) continue
    const ready = endpoint.subsets?.some((part) => (part.addresses?.length ?? 0) > 0) === true
    lines.push(`  ${name}: ${ready ? 'работает' : 'не готов'}, после port-forward http://127.0.0.1:${port}, тестовые значения по умолчанию ${login} / Monitoring1!`)
    lines.push(`    kubectl --context ${context} -n monitoring port-forward svc/${service} ${port}:${port}`)
  }
  if (lines.length === 1) lines.push('  Стенды не найдены')
  return lines
}

export function main (run = command, print = console.log) {
  const data = run('docker', ['ps', '-a', '--format', '{{json .ID}}\t{{json .Names}}\t{{json .State}}'])
  if (data === undefined) { print('Docker недоступен'); return }
  const containers = data.trim().split('\n').filter(Boolean).map((line) => {
    const [ID, Names, State] = line.split('\t').map((field) => JSON.parse(field))
    return { ID, Names, State }
  })
  const lines = composeLines(containers, (id) => {
    const format = '{{json (index .Config.Labels "com.docker.compose.project")}}\t{{json (index .Config.Labels "com.docker.compose.service")}}\t{{json (index .Config.Labels "com.docker.compose.project.working_dir")}}\t{{json (index .Config.Labels "com.docker.compose.project.config_files")}}\t{{json .HostConfig.PortBindings}}'
    const output = run('docker', ['inspect', '--format', format, id])
    if (output === undefined) return undefined
    const [project, service, workingDir, configFiles, ports] = output.trim().split('\t').map((field) => JSON.parse(field))
    return { project, service, workingDir, configFiles, ports: ports ?? {} }
  })
  if (lines.length === 0) lines.push('Compose: стенды не найдены')
  for (const [container, context, proxy, internalPort] of [['k3d-fusion-server-0', 'k3d-fusion', 'k3d-fusion-serverlb', '443/tcp'], ['fusion-kind-control-plane', 'kind-fusion-kind', 'fusion-kind-control-plane', '30443/tcp']]) {
    if (!containers.some((c) => c.Names === container && c.State === 'running')) continue
    const columns = 'custom-columns=NS:.metadata.namespace,NAME:.metadata.name,READY:.status.readyReplicas'
    const deployments = run('kubectl', ['--context', context, 'get', 'deployments', '-A', '--no-headers', '-o', columns])
    const endpoints = run('kubectl', ['--context', context, '-n', 'monitoring', 'get', 'endpoints', '-o', 'json'])
    if (deployments === undefined) { lines.push(`Kubernetes ${context}: недоступен`); continue }
    const items = deployments.trim().split('\n').filter(Boolean).map((line) => {
      const [namespace, name, ready] = line.trim().split(/\s+/)
      return { metadata: { namespace, name }, status: { readyReplicas: Number(ready) || 0 } }
    })
    const binding = run('docker', ['port', proxy, internalPort])?.split('\n')[0].trim()
    const httpsPort = process.env.STAND_HTTPS_PORT || binding?.match(/:(\d+)$/)?.[1] || '443'
    lines.push(...clusterLines(context, { items }, endpoints === undefined ? {} : JSON.parse(endpoints), httpsPort))
  }
  print(lines.join('\n'))
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main()
