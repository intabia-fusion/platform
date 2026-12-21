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

import { allDayEnd } from '../allDay'

it('preserves the number of calendar days across a DST change', () => {
  const start = new Date(2026, 2, 6).getTime()
  const end = new Date(2026, 2, 8, 23, 59, 59, 999).getTime()
  const moved = new Date(2026, 2, 7).getTime()
  expect(allDayEnd(start, end, moved)).toBe(new Date(2026, 2, 9, 23, 59, 59, 999).getTime())
})

it('ends a single day at local midnight across both DST transitions', () => {
  for (const day of [new Date(2026, 2, 8), new Date(2026, 10, 1)]) {
    expect(allDayEnd(day.getTime(), day.getTime(), day.getTime())).toBe(
      new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999).getTime()
    )
  }
})
