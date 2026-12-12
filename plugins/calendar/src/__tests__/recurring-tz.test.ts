import { RecurringRule } from '..'
import { generateRecurringValues } from '../utils'

// Wall-clock time of a timestamp in the given zone, independent of process TZ.
function wall (ts: number, tz: string): string {
  return new Date(ts).toLocaleString('sv-SE', { timeZone: tz }).slice(0, 16)
}

// Node re-reads TZ on assignment, but only on the real process.env: Jest hands tests a copy.
const env: Record<string, string | undefined> = setTimeout.constructor('return process.env')()

describe.each(['UTC', 'America/Los_Angeles', 'Europe/Moscow', 'Asia/Bangkok'])('recurring values in %s', (tz) => {
  const saved = env.TZ

  beforeAll(() => {
    env.TZ = tz
  })

  afterAll(() => {
    if (saved === undefined) delete env.TZ
    else env.TZ = saved
  })

  function generate (rule: RecurringRule, start: Date, from: Date, to: Date): string[] {
    return generateRecurringValues(rule, start.getTime(), from.getTime(), to.getTime()).map((it) => wall(it, tz))
  }

  it.each(['01', '10', '23'])('monthly keeps day of month and %s:30 wall-clock across DST', (hour) => {
    const start = new Date(2024, 0, 15, Number(hour), 30)
    const result = generate({ freq: 'MONTHLY', interval: 1 }, start, new Date(2024, 0, 1), new Date(2024, 5, 30))
    expect(result).toEqual(['01', '02', '03', '04', '05', '06'].map((m) => `2024-${m}-15 ${hour}:30`))
  })

  it('monthly by month day skips months without that day', () => {
    const start = new Date(2024, 0, 31, 23, 0)
    const rule: RecurringRule = { freq: 'MONTHLY', interval: 1, byMonthDay: [31] }
    const result = generate(rule, start, new Date(2024, 0, 1), new Date(2024, 5, 30))
    expect(result).toEqual(['2024-01-31 23:00', '2024-03-31 23:00', '2024-05-31 23:00'])
  })

  it('monthly respects count', () => {
    const start = new Date(2024, 0, 15, 1, 0)
    const rule: RecurringRule = { freq: 'MONTHLY', interval: 2, count: 3 }
    const result = generate(rule, start, new Date(2024, 0, 1), new Date(2025, 0, 1))
    expect(result).toEqual(['2024-01-15 01:00', '2024-03-15 01:00', '2024-05-15 01:00'])
  })

  it.each(['01', '10', '23'])('monthly by setpos picks the first local Monday at %s:00', (hour) => {
    const start = new Date(2024, 0, 1, Number(hour), 0)
    const rule: RecurringRule = { freq: 'MONTHLY', interval: 1, byDay: ['MO'], bySetPos: [1] }
    const result = generate(rule, start, new Date(2024, 0, 1), new Date(2024, 5, 30))
    expect(result).toEqual(
      ['2024-01-01', '2024-02-05', '2024-03-04', '2024-04-01', '2024-05-06', '2024-06-03'].map((d) => `${d} ${hour}:00`)
    )
  })

  it.each(['01', '10', '23'])('yearly keeps date and %s:00 wall-clock across DST', (hour) => {
    // 2024-03-09 is before the US switch to DST, 2025-03-09 is the switch day, 2026-03-09 after it.
    const start = new Date(2024, 2, 9, Number(hour), 0)
    const result = generate({ freq: 'YEARLY', interval: 1 }, start, new Date(2024, 0, 1), new Date(2026, 11, 31))
    expect(result).toEqual([`2024-03-09 ${hour}:00`, `2025-03-09 ${hour}:00`, `2026-03-09 ${hour}:00`])
  })

  it('yearly by setpos picks the first local Sunday of January', () => {
    const start = new Date(2024, 0, 1, 1, 0)
    const rule: RecurringRule = { freq: 'YEARLY', interval: 1, byMonth: [0], byDay: ['SU'], bySetPos: [1] }
    const result = generate(rule, start, new Date(2024, 0, 1), new Date(2026, 11, 31))
    expect(result).toEqual(['2024-01-07 01:00', '2025-01-05 01:00', '2026-01-04 01:00'])
  })
})

describe('event time zone', () => {
  it('keeps valid New York times during the process zone DST gap', () => {
    const saved = env.TZ
    env.TZ = 'Europe/Berlin'
    try {
      expect(
        generateRecurringValues(
          { freq: 'DAILY', count: 3 },
          Date.parse('2026-03-28T06:30:00Z'),
          Date.parse('2026-03-28T00:00:00Z'),
          Date.parse('2026-04-02T00:00:00Z'),
          'America/New_York'
        )
      ).toEqual([
        Date.parse('2026-03-28T06:30:00Z'),
        Date.parse('2026-03-29T06:30:00Z'),
        Date.parse('2026-03-30T06:30:00Z')
      ])
    } finally {
      if (saved === undefined) delete env.TZ
      else env.TZ = saved
    }
  })

  it('keeps the New York wall time across spring DST independently of the process zone', () => {
    const result = generateRecurringValues(
      { freq: 'WEEKLY', count: 3 },
      Date.parse('2026-03-01T15:00:00Z'),
      Date.parse('2026-03-01T00:00:00Z'),
      Date.parse('2026-03-20T00:00:00Z'),
      'America/New_York'
    )
    expect(result).toEqual([
      Date.parse('2026-03-01T15:00:00Z'),
      Date.parse('2026-03-08T14:00:00Z'),
      Date.parse('2026-03-15T14:00:00Z')
    ])
  })
})

it('keeps daily wall time over both DST transitions and honours the end timestamp', () => {
  const zone = 'America/New_York'
  expect(
    generateRecurringValues(
      { freq: 'DAILY', endDate: Date.parse('2026-03-09T13:59:59Z') },
      Date.parse('2026-03-07T15:00:00Z'),
      Date.parse('2026-03-07T00:00:00Z'),
      Date.parse('2026-03-12T00:00:00Z'),
      zone
    )
  ).toEqual([Date.parse('2026-03-07T15:00:00Z'), Date.parse('2026-03-08T14:00:00Z')])
  expect(
    generateRecurringValues(
      { freq: 'DAILY', count: 3 },
      Date.parse('2026-10-31T14:00:00Z'),
      Date.parse('2026-10-31T00:00:00Z'),
      Date.parse('2026-11-04T00:00:00Z'),
      zone
    )
  ).toEqual([
    Date.parse('2026-10-31T14:00:00Z'),
    Date.parse('2026-11-01T15:00:00Z'),
    Date.parse('2026-11-02T15:00:00Z')
  ])
})

it('skips nonexistent local times without consuming the occurrence count', () => {
  expect(
    generateRecurringValues(
      { freq: 'DAILY', count: 3 },
      Date.parse('2026-03-07T07:30:00Z'),
      Date.parse('2026-03-07T00:00:00Z'),
      Date.parse('2026-03-12T00:00:00Z'),
      'America/New_York'
    )
  ).toEqual([
    Date.parse('2026-03-07T07:30:00Z'),
    Date.parse('2026-03-09T06:30:00Z'),
    Date.parse('2026-03-10T06:30:00Z')
  ])
})

it('uses the first occurrence of an ambiguous local time', () => {
  expect(
    generateRecurringValues(
      { freq: 'DAILY', count: 3 },
      Date.parse('2026-10-31T05:30:00Z'),
      Date.parse('2026-10-31T00:00:00Z'),
      Date.parse('2026-11-04T00:00:00Z'),
      'America/New_York'
    )
  ).toEqual([
    Date.parse('2026-10-31T05:30:00Z'),
    Date.parse('2026-11-01T05:30:00Z'),
    Date.parse('2026-11-02T06:30:00Z')
  ])
})

it('keeps the existing local-zone behavior for numeric legacy time zones', () => {
  const rule: RecurringRule = { freq: 'DAILY', count: 2 }
  const start = Date.parse('2026-03-07T15:00:00Z')
  const end = Date.parse('2026-03-11T00:00:00Z')
  expect(generateRecurringValues(rule, start, start, end, 3)).toEqual(generateRecurringValues(rule, start, start, end))
  expect(generateRecurringValues(rule, start, start, end, '3')).toEqual(
    generateRecurringValues(rule, start, start, end)
  )
})

it('applies count from the series start even when the window begins later', () => {
  expect(
    generateRecurringValues(
      { freq: 'MONTHLY', count: 2 },
      Date.parse('2026-01-15T15:00:00Z'),
      Date.parse('2026-03-01T00:00:00Z'),
      Date.parse('2026-06-01T00:00:00Z'),
      'America/New_York'
    )
  ).toEqual([])
})

it('keeps the existing local-zone behavior for an unrecognized legacy time zone', () => {
  const rule: RecurringRule = { freq: 'DAILY', count: 2 }
  const start = Date.parse('2026-03-07T15:00:00Z')
  const end = Date.parse('2026-03-11T00:00:00Z')
  expect(generateRecurringValues(rule, start, start, end, 'legacy-invalid')).toEqual(
    generateRecurringValues(rule, start, start, end)
  )
  expect(generateRecurringValues(rule, start, start, end, '')).toEqual(generateRecurringValues(rule, start, start, end))
})

it('keeps all-day starts at midnight in the event zone over a 23-hour day', () => {
  expect(
    generateRecurringValues(
      { freq: 'DAILY', count: 3 },
      Date.parse('2026-03-08T05:00:00Z'),
      Date.parse('2026-03-08T00:00:00Z'),
      Date.parse('2026-03-12T00:00:00Z'),
      'America/New_York'
    )
  ).toEqual([
    Date.parse('2026-03-08T05:00:00Z'),
    Date.parse('2026-03-09T04:00:00Z'),
    Date.parse('2026-03-10T04:00:00Z')
  ])
})

it('preserves the stored start when it is the second occurrence of a folded time', () => {
  expect(
    generateRecurringValues(
      { freq: 'DAILY', count: 2 },
      Date.parse('2026-11-01T06:30:00Z'),
      Date.parse('2026-11-01T00:00:00Z'),
      Date.parse('2026-11-04T00:00:00Z'),
      'America/New_York'
    )
  ).toEqual([Date.parse('2026-11-01T06:30:00Z'), Date.parse('2026-11-02T06:30:00Z')])
})

it('uses the first folded occurrence in London too', () => {
  expect(
    generateRecurringValues(
      { freq: 'DAILY', count: 3 },
      Date.parse('2026-10-24T00:30:00Z'),
      Date.parse('2026-10-24T00:00:00Z'),
      Date.parse('2026-10-28T00:00:00Z'),
      'Europe/London'
    )
  ).toEqual([
    Date.parse('2026-10-24T00:30:00Z'),
    Date.parse('2026-10-25T00:30:00Z'),
    Date.parse('2026-10-26T01:30:00Z')
  ])
})
