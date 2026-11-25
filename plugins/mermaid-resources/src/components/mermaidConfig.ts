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
import type { MermaidConfig } from 'mermaid'

export function mermaidConfig (theme: MermaidConfig['theme'], maxTextSize?: number): MermaidConfig {
  const useMaxWidth = false
  return {
    startOnLoad: false,
    securityLevel: 'antiscript',
    logLevel: 5,
    theme,
    suppressErrorRendering: true,
    ...(maxTextSize === undefined ? {} : { maxTextSize }),
    fontFamily: 'var(--font-family)',
    fontSize: 16,
    flowchart: { useMaxWidth },
    sequence: { useMaxWidth },
    gantt: { useMaxWidth },
    journey: { useMaxWidth },
    timeline: { useMaxWidth },
    class: { useMaxWidth },
    state: { useMaxWidth },
    er: { useMaxWidth },
    pie: { useMaxWidth },
    quadrantChart: { useMaxWidth },
    xyChart: { useMaxWidth },
    requirement: { useMaxWidth }
  }
}
