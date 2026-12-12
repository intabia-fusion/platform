//
// Copyright © 2022, 2024 Hardcore Engineering Inc.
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

/**
 * @public
 */
export interface Config {
  ServiceID: string
  Secret: string

  Interval: number
  StorageRetryCount: number
  StorageRetryInterval: number
  ActivityAggregationDelay: number
  StoreDebounce: number

  Port: number

  AccountsUrl: string
}

const envMap: { [key in keyof Config]: string } = {
  ServiceID: 'SERVICE_ID',
  Secret: 'SECRET',
  Interval: 'INTERVAL',
  Port: 'COLLABORATOR_PORT',
  AccountsUrl: 'ACCOUNTS_URL',
  StorageRetryCount: 'STORAGE_RETRY_COUNT',
  StorageRetryInterval: 'STORAGE_RETRY_INTERVAL',
  ActivityAggregationDelay: 'ACTIVITY_AGGREGATION_DELAY',
  StoreDebounce: 'COLLABORATOR_STORE_DEBOUNCE'
}

const required: Array<keyof Config> = ['Secret', 'ServiceID', 'Port', 'AccountsUrl']

const config: Config = (() => {
  const storeDebounce = process.env[envMap.StoreDebounce] ?? '10000'
  if (!/^\d+$/.test(storeDebounce) || !Number.isSafeInteger(Number(storeDebounce))) {
    throw Error(`Invalid ${envMap.StoreDebounce}: ${storeDebounce}`)
  }

  const params: Partial<Config> = {
    Secret: process.env[envMap.Secret],
    ServiceID: process.env[envMap.ServiceID] ?? 'collaborator-service',
    Interval: parseInt(process.env[envMap.Interval] ?? '30000'),
    Port: parseInt(process.env[envMap.Port] ?? '3078'),
    AccountsUrl: process.env[envMap.AccountsUrl],
    StorageRetryCount: parseInt(process.env[envMap.StorageRetryCount] ?? '5'),
    StorageRetryInterval: parseInt(process.env[envMap.StorageRetryInterval] ?? '50'),
    ActivityAggregationDelay: parseInt(process.env[envMap.ActivityAggregationDelay] ?? '300000'),
    StoreDebounce: Number(storeDebounce)
  }

  const missingEnv = required.filter((key) => params[key] === undefined).map((key) => envMap[key])

  if (missingEnv.length > 0) {
    throw Error(`Missing env variables: ${missingEnv.join(', ')}`)
  }

  return params as Config
})()

export default config
