#!/bin/sh
#
# Copyright © 2026 Intabia Fusion.
#
# Licensed under the Eclipse Public License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License. You may
# obtain a copy of the License at https://www.eclipse.org/legal/epl-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
#
# See the License for the specific language governing permissions and
# limitations under the License.
#
set -eu

for attempt in $(seq 1 120); do
    code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 2 \
        -H 'Content-Type: application/json' \
        -d '{"email":"monitoring@fusion.localhost","password":"Monitoring1!","confirmPassword":"Monitoring1!"}' \
        http://127.0.0.1:8000/register/password 2>/dev/null || true)
    case "$code" in
        200|201|409) break ;;
    esac
    if [ "$attempt" -eq 120 ]; then
        echo "ClickStack registration failed: HTTP $code" >&2
        exit 1
    fi
    sleep 2
done

mongo hyperdx --quiet --eval 'db.teams.updateMany({}, {$set: {apiKey: "7f3c2a91-4b8e-4d2a-9c1f-6e5d8b3a2c10"}})' >/dev/null
teams=$(mongo hyperdx --quiet --eval 'db.teams.countDocuments({})')
[ "$teams" = 1 ] || { echo "ClickStack has $teams teams after registration" >&2; exit 1; }

for attempt in $(seq 1 120); do
    code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 2 \
        -H 'Authorization: 7f3c2a91-4b8e-4d2a-9c1f-6e5d8b3a2c10' \
        -H 'Content-Type: application/x-protobuf' --data-binary '' \
        http://127.0.0.1:4318/v1/traces 2>/dev/null || true)
    if [ "$code" = 200 ]; then
        echo 'ClickStack OTLP receiver is ready'
        exit 0
    fi
    if [ "$attempt" -eq 120 ]; then
        echo "ClickStack OTLP receiver failed: HTTP $code" >&2
        exit 1
    fi
    sleep 2
done
