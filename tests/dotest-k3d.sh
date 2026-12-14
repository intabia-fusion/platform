#!/usr/bin/env bash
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
# Sanity on a Kubernetes stand: keeps the base (cluster, platform-base) and recreates the
# sanity namespace on every run. Thin wrapper over dotest.sh.
#
#   ./dotest-k3d.sh              # recreate fusion-sanity, run once
#   ./dotest-k3d.sh 3            # three runs, restore between them
#   CLEAN=0 ./dotest-k3d.sh      # upgrade the stand in place instead of recreating it
#   KAFKA_MODE=strimzi ./dotest-k3d.sh   # production-parity broker instead of Redpanda
# OpenObserve is enabled by default; set STAND_MONITORING=0 to disable monitoring.
#   STAND_MONITORING=1 ./dotest-k3d.sh   # ClickStack (ClickHouse/HyperDX) for span debugging
#   STAND_MONITORING=1 STAND_MONITORING_LOGS=1 ./dotest-k3d.sh  # also export OTLP logs
#   STAND_OTEL_DISABLED=1 ./dotest-k3d.sh  # no OTel SDK at all: untraced k3d baseline
#
set -euo pipefail

cd "$(dirname "$0")"

export STAND_BACKEND=k3s
export STAND_RUNTIME="${STAND_RUNTIME:-k3d}"
# Redpanda is the compose broker: one lightweight container instead of the Strimzi operator and a
# Kafka JVM. Every transaction waits for its queue produce (middleware QueueMiddleware), so the
# broker latency shows up in test time.
export KAFKA_MODE="${KAFKA_MODE:-redpanda}"
# CLEAN=1 drops the stand namespace and deploys it again. prepare-test-stand.sh runs base-up.sh
# first, which only ensures the cluster and platform-base, so the base survives either way.
export CLEAN="${CLEAN:-1}"

exec ./dotest.sh "$@"
