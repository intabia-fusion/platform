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

import { type WorkspaceLoginInfo } from '@hcengineering/account-client'
import core, { type WorkspaceIds } from '@hcengineering/core'
import love, { MeetingStatus, RecordingState, TranscriptionState } from '@hcengineering/love'
import { EgressStatus } from 'livekit-server-sdk'
import { EventEmitter } from 'events'
import { QueueWorkspaceEvent, LimitCategory, LimitStatus } from '@hcengineering/server-core'
import { LimitsState } from '../limits'
import { RecordingProcessor, templateStartFailed } from '../recordings'
import { WorkspaceClient } from '../workspaceClient'
import config from '../config'
import { createMockContext, createMockMeeting, TEST_IDS } from './test-helpers'

jest.mock('../workspaceClient')
jest.mock('../storage', () => ({
  getS3UploadParams: jest.fn(async () => ({
    filepath: 'ws/file.mp4',
    endpoint: 'http://minio:9000',
    accessKey: 'k',
    secret: 's',
    region: 'auto',
    bucket: 'blobs'
  }))
}))
jest.mock('../config', () => ({
  __esModule: true,
  default: {
    RecordingPreset: 'H264_720P_30',
    RecordingTemplateUrl: '',
    UseEgressWebHook: false,
    WebHookUrl: '',
    ApiKey: 'key'
  }
}))

const roomName = 'ws_meeting'
const meeting = createMockMeeting()
const wsLoginInfo = {
  workspace: TEST_IDS.workspace,
  workspaceDataId: TEST_IDS.workspace,
  workspaceUrl: 'ws'
} as unknown as WorkspaceLoginInfo
const wsIds = { uuid: TEST_IDS.workspace, url: 'ws' } as unknown as WorkspaceIds

/** Rows written by `createPendingRecording` come back from `findPendingRecordingsByMeeting`. */
function createMockWsClient (): Record<string, any> {
  const pending: any[] = []
  return {
    findMeetingById: jest.fn().mockResolvedValue(meeting),
    findPendingRecordingsByMeeting: jest.fn(async () => [...pending]),
    // Check and insert in one synchronous step, as the transactor runs a scoped TxApplyIf.
    createPendingRecording: jest.fn(async (params: any) => {
      const held = pending.some(
        (it) =>
          it.format === params.format &&
          (it.status === 'active' || it.status === 'completed') &&
          (it.egressId !== undefined || it.startedAt > params.reservedAfter)
      )
      if (held) return undefined
      const id = `rec-${pending.length + 1}`
      pending.push({ ...params, _id: id, status: 'active', startedAt: Date.now() })
      return id
    }),
    setPendingRecordingEgressId: jest.fn(async (id: string, egressId: string) => {
      const row = pending.find((it) => it._id === id)
      if (row === undefined) return undefined
      row.egressId = egressId
      return row.status
    }),
    removePendingRecordingById: jest.fn(async (id: string) => {
      const idx = pending.findIndex((it) => it._id === id)
      if (idx >= 0) pending.splice(idx, 1)
    }),
    updateMeetingRecordingState: jest.fn().mockResolvedValue(undefined),
    updateMeetingTranscriptionState: jest.fn().mockResolvedValue(undefined),
    cancelPendingRecording: jest.fn(async (row: any) => {
      const found = pending.find((it) => it._id === row._id)
      if (found !== undefined) found.status = 'cancelled'
    }),
    findPendingRecordingByEgressId: jest.fn(async (egressId: string) => pending.find((it) => it.egressId === egressId)),
    __pending: pending
  }
}

describe('RecordingProcessor.startRecording', () => {
  let roomClient: { listRooms: jest.Mock, updateRoomMetadata: jest.Mock }
  let egressClient: { startRoomCompositeEgress: jest.Mock, stopEgress: jest.Mock, listEgress: jest.Mock }
  let eventProducer: { send: jest.Mock }
  let wsClient: Record<string, any>
  let processor: RecordingProcessor

  // The verdict contract these tests pin down.
  type StartVerdict = { started: true } | { started: false, reason: string }
  type StopVerdict = { stopped: true } | { stopped: false, reason: string }
  const verdict = (
    p: RecordingProcessor
  ): {
      startRecording: (...a: Parameters<RecordingProcessor['startRecording']>) => Promise<StartVerdict>
      stopRecording: (...a: Parameters<RecordingProcessor['stopRecording']>) => Promise<StopVerdict>
    } => p

  function createProcessor (limits?: LimitsState): RecordingProcessor {
    return new RecordingProcessor(
      createMockContext(),
      roomClient as any,
      eventProducer as any,
      egressClient as any,
      { storages: [] } as any,
      undefined,
      limits
    )
  }

  beforeEach(() => {
    jest.clearAllMocks()
    roomClient = { listRooms: jest.fn().mockResolvedValue([{ name: roomName }]), updateRoomMetadata: jest.fn() }
    let egresses = 0
    egressClient = {
      startRoomCompositeEgress: jest.fn(async () => ({ egressId: `EG_${++egresses}` })),
      stopEgress: jest.fn().mockResolvedValue(undefined),
      listEgress: jest.fn().mockResolvedValue([{ status: EgressStatus.EGRESS_ACTIVE }])
    }
    eventProducer = { send: jest.fn().mockResolvedValue(undefined) }
    wsClient = createMockWsClient()
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    processor = createProcessor()
  })

  it('keeps an active egress running when an exhausted event arrives', async () => {
    const consumer = jest.fn(() => ({ close: jest.fn() }))
    const limits = new LimitsState(createMockContext(), { createBatchConsumer: consumer } as any)
    await createProcessor(limits).startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')
    const onMessages = (consumer.mock.calls as any)[0][3]
    await onMessages(createMockContext(), [
      {
        workspace: TEST_IDS.workspace,
        value: { type: QueueWorkspaceEvent.LimitsChanged, category: LimitCategory.Disk, status: LimitStatus.Exhausted }
      }
    ])
    expect(limits.isExhausted(TEST_IDS.workspace)).toBe(true)
    expect(egressClient.stopEgress).not.toHaveBeenCalled()
    expect(wsClient.cancelPendingRecording).not.toHaveBeenCalled()
  })

  it('preserves an active recording when the limit becomes exhausted', async () => {
    const refresh = jest.fn().mockRejectedValue(new Error('billing offline'))
    const limits = { refresh, isExhausted: () => true } as unknown as LimitsState
    wsClient.findPendingRecordingsByMeeting.mockResolvedValue([
      { format: 'video', status: 'active', egressId: 'EG_active' }
    ])
    const result = await createProcessor(limits).startRecording(
      roomName,
      TEST_IDS.workspace,
      meeting._id,
      wsIds,
      'All hands'
    )
    expect(result).toEqual({ started: false, reason: 'already-running' })
    expect(refresh).not.toHaveBeenCalled()
    expect(egressClient.stopEgress).not.toHaveBeenCalled()
  })

  it('continues an admitted recording through an internal template fallback despite exhaustion', async () => {
    const refresh = jest.fn().mockRejectedValue(new Error('billing offline'))
    const limits = { refresh, isExhausted: () => true } as unknown as LimitsState
    const result = await createProcessor(limits).startWithBuiltInLayout(
      roomName,
      TEST_IDS.workspace,
      meeting._id,
      'page-load-failed'
    )
    expect(result).toBe(true)
    expect(refresh).not.toHaveBeenCalled()
    expect(egressClient.startRoomCompositeEgress).toHaveBeenCalledTimes(1)
    expect(egressClient.stopEgress).not.toHaveBeenCalled()
  })

  it('checks persisted limits before starting an egress', async () => {
    const refresh = jest.fn().mockResolvedValue(undefined)
    const limits = { refresh, isExhausted: () => true } as unknown as LimitsState
    const result = await createProcessor(limits).startRecording(
      roomName,
      TEST_IDS.workspace,
      meeting._id,
      wsIds,
      'All hands'
    )
    expect(refresh).toHaveBeenCalledWith(TEST_IDS.workspace)
    expect(result).toEqual({ started: false, reason: 'limits-exhausted' })
    expect(egressClient.startRoomCompositeEgress).not.toHaveBeenCalled()
  })

  it('does not start an egress when the persisted limits cannot be checked', async () => {
    const limits = { refresh: jest.fn().mockRejectedValue(new Error('billing offline')) } as unknown as LimitsState
    await expect(
      createProcessor(limits).startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')
    ).rejects.toThrow('billing offline')
    expect(egressClient.startRoomCompositeEgress).not.toHaveBeenCalled()
  })

  describe('recording template', () => {
    const templateUrl = 'http://love:8096/egress-template/'
    let fetchMock: jest.SpyInstance

    beforeEach(() => {
      fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as unknown as Response)
    })

    afterEach(() => {
      config.RecordingTemplateUrl = ''
      fetchMock.mockRestore()
      jest.useRealTimers()
    })

    const egressOpts = (call = 0): Record<string, any> => egressClient.startRoomCompositeEgress.mock.calls[call][2]

    it('keeps the built-in layout when no template is configured', async () => {
      await processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')
      const opts = egressClient.startRoomCompositeEgress.mock.calls[0][2]
      expect(opts.customBaseUrl).toBeUndefined()
      expect(opts.layout).toBe('grid')
    })

    it('points egress at the template with explicit frame dimensions', async () => {
      config.RecordingTemplateUrl = templateUrl
      await processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')
      const opts = egressOpts()
      expect(opts.customBaseUrl).toBe(templateUrl)
      // Egress sizes the template's window from these; without them it opens at 720p.
      expect(opts.encodingOptions).toMatchObject({ width: 1920, height: 1080 })
    })

    it.each([
      ['does not answer', () => Promise.reject(new Error('ECONNREFUSED'))],
      ['answers with an error', () => Promise.resolve({ ok: false } as unknown as Response)]
    ])('records with the built-in layout when the template %s', async (_name, answer) => {
      config.RecordingTemplateUrl = templateUrl
      fetchMock.mockImplementation(answer)

      const result = await processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')

      expect(result).toEqual({ started: true })
      expect(egressOpts().customBaseUrl).toBeUndefined()
    })

    it('checks on a template start after the stuck-start window', async () => {
      jest.useFakeTimers()
      config.RecordingTemplateUrl = templateUrl
      const recover = jest.spyOn(processor, 'recoverStuckStart').mockResolvedValue(undefined)

      await processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')
      jest.advanceTimersByTime(RecordingProcessor.STUCK_START_MS - 1)
      expect(recover).not.toHaveBeenCalled()
      jest.advanceTimersByTime(1)

      expect(recover).toHaveBeenCalledWith(roomName, TEST_IDS.workspace, meeting._id, 'EG_1')
    })

    it('does not watch a built-in layout start', async () => {
      jest.useFakeTimers()
      const recover = jest.spyOn(processor, 'recoverStuckStart').mockResolvedValue(undefined)

      await processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')
      jest.advanceTimersByTime(RecordingProcessor.STUCK_START_MS * 2)

      expect(recover).not.toHaveBeenCalled()
    })

    describe('a template that never sent its start signal', () => {
      beforeEach(async () => {
        config.RecordingTemplateUrl = templateUrl
        await processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')
        egressClient.startRoomCompositeEgress.mockClear()
      })

      it('is replaced by a recording on the built-in layout', async () => {
        egressClient.listEgress.mockResolvedValue([{ status: EgressStatus.EGRESS_STARTING }])

        await processor.recoverStuckStart(roomName, TEST_IDS.workspace, meeting._id, 'EG_1')

        expect(egressClient.stopEgress).toHaveBeenCalledWith('EG_1')
        expect(egressClient.startRoomCompositeEgress).toHaveBeenCalledTimes(1)
        expect(egressOpts().customBaseUrl).toBeUndefined()
        const rows = wsClient.__pending
        expect(rows.find((r: any) => r.egressId === 'EG_1').status).toBe('cancelled')
        expect(rows.find((r: any) => r.egressId === 'EG_2').status).toBe('active')
      })

      it('is left alone once it started writing', async () => {
        egressClient.listEgress.mockResolvedValue([{ status: EgressStatus.EGRESS_ACTIVE }])

        await processor.recoverStuckStart(roomName, TEST_IDS.workspace, meeting._id, 'EG_1')

        expect(egressClient.stopEgress).not.toHaveBeenCalled()
        expect(egressClient.startRoomCompositeEgress).not.toHaveBeenCalled()
      })

      it('is not restarted after a user stopped it', async () => {
        egressClient.listEgress.mockResolvedValue([{ status: EgressStatus.EGRESS_STARTING }])
        wsClient.__pending.find((r: any) => r.egressId === 'EG_1').status = 'cancelled'

        await processor.recoverStuckStart(roomName, TEST_IDS.workspace, meeting._id, 'EG_1')

        expect(egressClient.startRoomCompositeEgress).not.toHaveBeenCalled()
      })
    })
  })

  describe('templateStartFailed', () => {
    const template = { case: 'roomComposite', value: { customBaseUrl: 'https://host/_love/egress-template/' } }
    const info = (over: Record<string, unknown> = {}): any => ({
      status: EgressStatus.EGRESS_FAILED,
      request: template,
      fileResults: [],
      ...over
    })

    it('is a template egress that failed without a file while nobody stopped it', () => {
      expect(templateStartFailed(info(), 'active')).toBe(true)
      expect(templateStartFailed(info({ status: EgressStatus.EGRESS_ABORTED }), 'active')).toBe(true)
      // Queue JSON may carry the enum by name.
      expect(templateStartFailed(info({ status: 'EGRESS_FAILED' }), 'active')).toBe(true)
    })

    it.each([
      ['a stopped recording', info(), 'cancelled'],
      [
        'a built-in layout egress',
        info({ request: { case: 'roomComposite', value: { customBaseUrl: '' } } }),
        'active'
      ],
      ['an egress with a file', info({ fileResults: [{ size: 10 }] }), 'active'],
      ['a completed egress', info({ status: EgressStatus.EGRESS_COMPLETE }), 'active']
    ])('is not %s', (_name, egress, rowStatus) => {
      expect(templateStartFailed(egress, rowStatus as any)).toBe(false)
    })
  })

  it('reserves before the egress call and attaches the egress id afterwards', async () => {
    await processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')

    expect(egressClient.startRoomCompositeEgress).toHaveBeenCalledTimes(1)
    expect(wsClient.createPendingRecording).toHaveBeenCalledTimes(1)
    expect(wsClient.createPendingRecording.mock.calls[0][0]).toMatchObject({
      meeting: meeting._id,
      format: 'video'
    })
    // The reservation must be written first - that is what a second replica sees.
    expect(wsClient.createPendingRecording.mock.invocationCallOrder[0]).toBeLessThan(
      egressClient.startRoomCompositeEgress.mock.invocationCallOrder[0]
    )
    expect(wsClient.setPendingRecordingEgressId).toHaveBeenCalledWith('rec-1', 'EG_1')
    expect(wsClient.updateMeetingRecordingState).toHaveBeenCalledWith(meeting, RecordingState.Recording)
  })

  // The video path got the reservation guard in FUSIO-1242; the audio path (started by
  // `/transcription`) had none, so a second call produced a second egress of the same room.
  describe('startAudioRecording', () => {
    it('reserves before the egress call', async () => {
      await processor.startAudioRecording(roomName, TEST_IDS.workspace, meeting._id, wsLoginInfo)

      expect(wsClient.createPendingRecording.mock.calls[0][0]).toMatchObject({ format: 'audio' })
      expect(wsClient.createPendingRecording.mock.invocationCallOrder[0]).toBeLessThan(
        egressClient.startRoomCompositeEgress.mock.invocationCallOrder[0]
      )
      expect(wsClient.setPendingRecordingEgressId).toHaveBeenCalledWith('rec-1', 'EG_1')
    })

    it('two concurrent starts produce a single egress', async () => {
      let release: (v: { egressId: string }) => void = () => {}
      const gate = new Promise<{ egressId: string }>((resolve) => {
        release = resolve
      })
      egressClient.startRoomCompositeEgress.mockImplementation(async () => await gate)

      const first = processor.startAudioRecording(roomName, TEST_IDS.workspace, meeting._id, wsLoginInfo)
      while (egressClient.startRoomCompositeEgress.mock.calls.length === 0) {
        await new Promise((resolve) => setTimeout(resolve, 5))
      }
      const second = processor.startAudioRecording(roomName, TEST_IDS.workspace, meeting._id, wsLoginInfo)
      release({ egressId: 'EG_1' })
      await Promise.all([first, second])

      expect(egressClient.startRoomCompositeEgress).toHaveBeenCalledTimes(1)
      expect(wsClient.__pending.filter((it: any) => it.format === 'audio')).toHaveLength(1)
    })

    // Real race from the stand: the test's `/transcription` and ai-bot's auto-connect both
    // checked for a running recording before either wrote its reservation.
    it('two starts racing before any reservation produce a single egress', async () => {
      await Promise.all([
        processor.startAudioRecording(roomName, TEST_IDS.workspace, meeting._id, wsLoginInfo),
        processor.startAudioRecording(roomName, TEST_IDS.workspace, meeting._id, wsLoginInfo)
      ])

      expect(egressClient.startRoomCompositeEgress).toHaveBeenCalledTimes(1)
      expect(wsClient.__pending.filter((it: any) => it.format === 'audio')).toHaveLength(1)
    })

    it('releases the reservation when the egress fails', async () => {
      egressClient.startRoomCompositeEgress.mockRejectedValueOnce(new Error('egress down'))

      await processor.startAudioRecording(roomName, TEST_IDS.workspace, meeting._id, wsLoginInfo)
      expect(wsClient.__pending).toHaveLength(0)

      await processor.startAudioRecording(roomName, TEST_IDS.workspace, meeting._id, wsLoginInfo)
      expect(egressClient.startRoomCompositeEgress).toHaveBeenCalledTimes(2)
      expect(wsClient.__pending.filter((it: any) => it.format === 'audio')).toHaveLength(1)
    })
  })

  it('stops an egress that came up after the recording was cancelled', async () => {
    let release: (v: { egressId: string }) => void = () => {}
    egressClient.startRoomCompositeEgress.mockImplementation(
      async () =>
        await new Promise<{ egressId: string }>((resolve) => {
          release = resolve
        })
    )

    const started = processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')
    while (egressClient.startRoomCompositeEgress.mock.calls.length === 0) {
      await new Promise((resolve) => setImmediate(resolve))
    }
    // Stop pressed while the egress had no id yet - stopRecordingByKind only cancels the row.
    wsClient.__pending[0].status = 'cancelled'
    release({ egressId: 'EG_1' })
    await started

    expect(egressClient.stopEgress).toHaveBeenCalledWith('EG_1')
    expect(wsClient.updateMeetingRecordingState).not.toHaveBeenCalled()
  })

  it('releases the reservation so the next recording can start once the egress failed', async () => {
    egressClient.startRoomCompositeEgress.mockRejectedValueOnce(new Error('livekit down'))
    await expect(
      processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')
    ).rejects.toThrow('livekit down')
    expect(wsClient.removePendingRecordingById).toHaveBeenCalledWith('rec-1')

    await processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')
    expect(egressClient.startRoomCompositeEgress).toHaveBeenCalledTimes(2)
    expect(wsClient.__pending).toHaveLength(1)
  })

  it('skips when a video recording already exists for the meeting', async () => {
    wsClient.findPendingRecordingsByMeeting.mockResolvedValue([
      { format: 'video', status: 'active', egressId: 'EG_0', startedAt: Date.now() }
    ])

    await processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')

    expect(egressClient.startRoomCompositeEgress).not.toHaveBeenCalled()
    expect(wsClient.createPendingRecording).not.toHaveBeenCalled()
  })

  it('does nothing when the LiveKit room is gone', async () => {
    roomClient.listRooms.mockResolvedValue([])

    await processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')

    expect(egressClient.startRoomCompositeEgress).not.toHaveBeenCalled()
  })

  it('reports a refusal when a recording is already running (defect: /startRecord answers 200)', async () => {
    wsClient.findPendingRecordingsByMeeting.mockResolvedValue([
      { format: 'video', status: 'active', egressId: 'EG_0', startedAt: Date.now() }
    ])

    // Must be a returned verdict, not a throw: auto-record calls this from the queue
    // consumer, where an exception triggers endless redelivery.
    const result = await verdict(processor).startRecording(
      roomName,
      TEST_IDS.workspace,
      meeting._id,
      wsIds,
      'All hands'
    )

    expect(result).toEqual({ started: false, reason: 'already-running' })
    expect(egressClient.startRoomCompositeEgress).not.toHaveBeenCalled()
  })

  it('repairs a meeting whose recordingState lags behind the live egress (defect: button stuck on start)', async () => {
    wsClient.findMeetingById.mockResolvedValue({ ...meeting, recordingState: RecordingState.NotStarted })
    wsClient.findPendingRecordingsByMeeting.mockResolvedValue([
      { format: 'video', status: 'active', egressId: 'EG_0', startedAt: Date.now() }
    ])

    await processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')

    // Without this the client keeps reading `None`, renders a red button and routes every press
    // back into /startRecord -> 409 forever.
    expect(wsClient.updateMeetingRecordingState).toHaveBeenCalledWith(
      expect.objectContaining({ _id: meeting._id }),
      RecordingState.Recording
    )
  })

  it('two users pressing record at once start one egress and the loser is told (defect: read-then-create race)', async () => {
    let release: (v: { egressId: string }) => void = () => {}
    const gate = new Promise<{ egressId: string }>((resolve) => {
      release = resolve
    })
    egressClient.startRoomCompositeEgress.mockImplementation(async () => await gate)

    const both = Promise.all([
      verdict(processor).startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands'),
      verdict(processor).startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')
    ])
    await new Promise((resolve) => setImmediate(resolve))
    release({ egressId: 'EG_1' })
    const results = await both

    expect(egressClient.startRoomCompositeEgress).toHaveBeenCalledTimes(1)
    expect(wsClient.__pending.filter((it: any) => it.format === 'video')).toHaveLength(1)
    expect(results.filter((r) => r.started)).toHaveLength(1)
    expect(results.filter((r) => !r.started)).toEqual([{ started: false, reason: 'already-running' }])
  })

  it('refuses to stop a recording that started moments ago (defect: no cooldown on state flips)', async () => {
    wsClient.findPendingRecordingsByMeeting.mockResolvedValue([
      { _id: 'rec-0', format: 'video', status: 'active', egressId: 'EG_0', startedAt: Date.now() - 500 }
    ])

    const result = await verdict(processor).stopRecording(roomName, TEST_IDS.workspace, meeting._id)

    expect(result).toEqual({ stopped: false, reason: 'cooldown' })
    expect(egressClient.stopEgress).not.toHaveBeenCalled()
  })

  it('allows the stop once the cooldown has passed', async () => {
    wsClient.findPendingRecordingsByMeeting.mockResolvedValue([
      { _id: 'rec-0', format: 'video', status: 'active', egressId: 'EG_0', startedAt: Date.now() - 10_000 }
    ])

    const result = await verdict(processor).stopRecording(roomName, TEST_IDS.workspace, meeting._id)

    expect(result).toEqual({ stopped: true })
    expect(egressClient.stopEgress).toHaveBeenCalledWith('EG_0')
  })

  it('does not let a stale reservation without an egress id block a new recording (defect: stuck PendingRecording)', async () => {
    // Reservation from a process that died between createPendingRecording and the egress
    // call: no egress_ended will ever arrive to clear it.
    wsClient.findPendingRecordingsByMeeting.mockResolvedValue([
      { format: 'video', status: 'active', egressId: undefined, startedAt: Date.now() - 60 * 60 * 1000 }
    ])

    await processor.startRecording(roomName, TEST_IDS.workspace, meeting._id, wsIds, 'All hands')

    expect(egressClient.startRoomCompositeEgress).toHaveBeenCalledTimes(1)
    expect(wsClient.createPendingRecording).toHaveBeenCalledTimes(1)
  })
})

describe('persisted meeting limits', () => {
  function createLimits (getWorkspaceLimitStates?: jest.Mock): LimitsState {
    return new LimitsState(
      createMockContext(),
      {
        createBatchConsumer: jest.fn(() => ({ close: jest.fn() }))
      } as any,
      getWorkspaceLimitStates === undefined ? undefined : ({ getWorkspaceLimitStates } as any)
    )
  }

  it('restores disk limits after restart and clears them after recovery', async () => {
    const snapshot = jest.fn().mockResolvedValue([{ category: 'disk', exhausted: true }])
    const limits = createLimits(snapshot)
    await limits.refresh(TEST_IDS.workspace)
    expect(limits.isExhausted(TEST_IDS.workspace)).toBe(true)
    expect(limits.isTranscriptionExhausted(TEST_IDS.workspace)).toBe(true)
    snapshot.mockResolvedValue([{ category: 'disk', exhausted: false }])
    await limits.refresh(TEST_IDS.workspace)
    expect(limits.isExhausted(TEST_IDS.workspace)).toBe(false)
  })

  it.each(['tokens', 'transcript'])('blocks transcription only for %s exhaustion', async (category) => {
    const limits = createLimits(jest.fn().mockResolvedValue([{ category, exhausted: true }]))
    await limits.refresh(TEST_IDS.workspace)
    expect(limits.isExhausted(TEST_IDS.workspace)).toBe(false)
    expect(limits.isTranscriptionExhausted(TEST_IDS.workspace)).toBe(true)
  })

  it('rejects refresh failures instead of permitting a start', async () => {
    const limits = createLimits(jest.fn().mockRejectedValue(new Error('billing offline')))
    await expect(limits.refresh(TEST_IDS.workspace)).rejects.toThrow('billing offline')
  })

  it('supports installations without billing', async () => {
    const limits = createLimits()
    await limits.refresh(TEST_IDS.workspace)
    expect(limits.isExhausted(TEST_IDS.workspace)).toBe(false)
  })
})

describe('transcription route', () => {
  const routes: Record<string, (req: any, res: any) => Promise<void>> = {}
  const routeRoomClient = { listRooms: jest.fn(), deleteRoom: jest.fn() }
  const routeLimits = { refresh: jest.fn(), isTranscriptionExhausted: jest.fn(), close: jest.fn() }
  const routeRecording = { startAudioRecording: jest.fn(), stopAudioRecording: jest.fn() }
  const routeWorkspace = { findMeetingById: jest.fn(), updateMeetingTranscriptionState: jest.fn() }
  const routeSend = jest.fn()
  const consumers: Record<string, (ctx: any, msg: any) => Promise<void>> = {}
  let txConsumer: (ctx: any, msgs: any[]) => Promise<void>
  const events = ['SIGINT', 'SIGTERM', 'uncaughtException', 'unhandledRejection'] as const
  const listeners = new Map<(typeof events)[number], ReturnType<typeof process.rawListeners>>()
  const processEvents: EventEmitter = process

  beforeAll(async () => {
    jest.useFakeTimers()
    for (const event of events) {
      listeners.set(event, process.rawListeners(event))
    }
    const app = {
      disable: jest.fn(),
      use: jest.fn(),
      get: jest.fn(),
      post: jest.fn((path: string, handler: any) => {
        routes[path] = handler
      }),
      listen: jest.fn(() => ({ close: jest.fn() }))
    }
    const express = Object.assign(
      jest.fn(() => app),
      { raw: jest.fn(), json: jest.fn(), static: jest.fn() }
    )
    const queue = {
      getProducer: jest.fn(() => ({ send: routeSend, close: jest.fn() })),
      createConsumer: jest.fn((_ctx, _topic, group, handler) => {
        consumers[group] = handler
        return { close: jest.fn() }
      }),
      createBatchConsumer: jest.fn((_ctx, _topic, _group, handler) => {
        txConsumer = handler
        return { close: jest.fn() }
      }),
      shutdown: jest.fn()
    }
    const context = createMockContext()
    jest.doMock('express', () => ({ __esModule: true, default: express }))
    jest.doMock('cors', () => ({ __esModule: true, default: jest.fn() }))
    jest.doMock('@hcengineering/kafka', () => ({ getPlatformQueue: () => queue }))
    jest.doMock('@hcengineering/server-storage', () => ({ storageConfigFromEnv: () => ({ storages: [] }) }))
    jest.doMock('@hcengineering/server-core', () => ({
      ...jest.requireActual('@hcengineering/server-core'),
      initStatisticsContext: () => context
    }))
    jest.doMock('@hcengineering/account-client', () => ({
      ...jest.requireActual('@hcengineering/account-client'),
      getClient: () => ({ listWorkspaces: async () => [], getLoginInfoByToken: async () => wsLoginInfo }),
      isWorkspaceLoginInfo: () => true
    }))
    jest.doMock('@hcengineering/server-token', () => ({
      __esModule: true,
      ...jest.requireActual('@hcengineering/server-token'),
      generateToken: jest.fn(() => 'test-token')
    }))
    jest.doMock('livekit-server-sdk', () => ({
      RoomServiceClient: jest.fn(() => routeRoomClient),
      EgressClient: jest.fn(),
      WebhookReceiver: jest.fn()
    }))
    jest.doMock('../limits', () => ({ LimitsState: jest.fn(() => routeLimits) }))
    jest.doMock('../recordings', () => ({ RecordingProcessor: jest.fn(() => routeRecording) }))
    jest.doMock('../workspaceClient', () => ({ WorkspaceClient: { create: async () => routeWorkspace } }))
    jest.doMock('../polling', () => ({
      LiveKitPollingService: jest.fn(() => ({ start: jest.fn(), addWorkspaceToCheck: jest.fn() }))
    }))
    jest.doMock('../webhook', () => ({ WebhookProcessor: jest.fn() }))
    jest.doMock('../guests', () => ({ GuestManager: jest.fn() }))
    jest.doMock('../utils', () => ({
      ...jest.requireActual('../utils'),
      decodeMeetingToken: () => ({ meetingId: TEST_IDS.meeting, workspaceId: TEST_IDS.workspace })
    }))
    jest.resetModules()
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { main } = require('../main')
    await main()
  })

  afterAll(() => {
    jest.clearAllTimers()
    jest.useRealTimers()
    for (const [event, original] of listeners) {
      for (const listener of process.rawListeners(event)) {
        if (!original.includes(listener)) processEvents.removeListener(event, listener as (...args: unknown[]) => void)
      }
    }
    for (const module of [
      'express',
      'cors',
      '@hcengineering/kafka',
      '@hcengineering/server-storage',
      '@hcengineering/server-core',
      '@hcengineering/account-client',
      '@hcengineering/server-token',
      'livekit-server-sdk',
      '../limits',
      '../recordings',
      '../workspaceClient',
      '../polling',
      '../webhook',
      '../guests',
      '../utils'
    ]) {
      jest.dontMock(module)
    }
    jest.resetModules()
  })

  beforeEach(() => {
    jest.clearAllMocks()
    routeRoomClient.listRooms.mockResolvedValue([{ metadata: JSON.stringify({ transcription: true }) }])
    routeLimits.refresh.mockResolvedValue(undefined)
    routeLimits.isTranscriptionExhausted.mockReturnValue(false)
    routeWorkspace.updateMeetingTranscriptionState.mockResolvedValue(undefined)
    routeSend.mockResolvedValue(undefined)
  })

  it('queues a trusted finish without waiting for LiveKit and retries a failed closure', async () => {
    const ctx = createMockContext()
    const tx = {
      _class: core.class.TxUpdateDoc,
      objectClass: love.class.MeetingMinutes,
      objectId: TEST_IDS.meeting,
      modifiedBy: core.account.System,
      operations: { status: MeetingStatus.Finished }
    }
    const msg = { workspace: TEST_IDS.workspace, value: tx }
    routeRoomClient.deleteRoom.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(undefined)

    await expect(txConsumer(ctx, [msg])).resolves.toBeUndefined()
    expect(routeRoomClient.deleteRoom).not.toHaveBeenCalled()
    expect(routeSend).toHaveBeenCalledWith(ctx, TEST_IDS.workspace, [
      { type: 'close-room', meetingId: TEST_IDS.meeting }
    ])

    const close = { workspace: TEST_IDS.workspace, value: { type: 'close-room', meetingId: TEST_IDS.meeting } }
    await expect(consumers['love-webhook-producer'](ctx, close)).resolves.toBeUndefined()
    expect(routeRoomClient.deleteRoom).not.toHaveBeenCalled()
    await expect(consumers['love-close-room'](ctx, close)).rejects.toThrow('timeout')
    await expect(consumers['love-close-room'](ctx, close)).resolves.toBeUndefined()
    expect(routeRoomClient.deleteRoom).toHaveBeenCalledTimes(2)
  })

  async function transcription (enabled: boolean): Promise<any> {
    const res: any = { status: jest.fn().mockReturnThis(), send: jest.fn().mockReturnThis() }
    await routes['/transcription']({ body: { transcription: enabled } }, res)
    return res
  }

  async function stop (): Promise<void> {
    let state = TranscriptionState.Transcribing
    routeWorkspace.findMeetingById.mockImplementation(async () => ({ transcriptionState: state }))
    routeWorkspace.updateMeetingTranscriptionState.mockImplementation(
      async (_id: unknown, value: TranscriptionState) => {
        state = value
      }
    )
    const res = await transcription(false)
    expect(res.status).toHaveBeenCalledWith(200)
    expect(routeRecording.stopAudioRecording).toHaveBeenCalledTimes(1)
    expect(routeWorkspace.updateMeetingTranscriptionState).toHaveBeenCalledWith(
      TEST_IDS.meeting,
      TranscriptionState.Finished
    )
    expect(state).toBe(TranscriptionState.Finished)
    routeSend.mockClear()
    routeWorkspace.updateMeetingTranscriptionState.mockClear()
  }

  it('starts audio when metadata still says active after a stop', async () => {
    await stop()
    const res = await transcription(true)
    expect(res.status).toHaveBeenCalledWith(200)
    expect(routeLimits.refresh).toHaveBeenCalledWith(TEST_IDS.workspace)
    expect(routeRecording.startAudioRecording).toHaveBeenCalledTimes(1)
  })

  it('rejects a restart when the transcription limit is exhausted', async () => {
    await stop()
    routeLimits.isTranscriptionExhausted.mockReturnValue(true)
    const res = await transcription(true)
    expect(res.status).toHaveBeenCalledWith(413)
    expect(routeSend).not.toHaveBeenCalled()
    expect(routeWorkspace.updateMeetingTranscriptionState).not.toHaveBeenCalled()
    expect(routeRecording.startAudioRecording).not.toHaveBeenCalled()
  })

  it('allows an already transcribing meeting to continue without a new limit check', async () => {
    routeWorkspace.findMeetingById.mockResolvedValue({ transcriptionState: TranscriptionState.Transcribing })
    routeLimits.isTranscriptionExhausted.mockReturnValue(true)
    const res = await transcription(true)
    expect(res.status).toHaveBeenCalledWith(200)
    expect(routeLimits.refresh).not.toHaveBeenCalled()
    expect(routeRecording.startAudioRecording).toHaveBeenCalledTimes(1)
  })

  it('retries audio after an unsuccessful start even if the limit is exhausted', async () => {
    let state = TranscriptionState.Finished
    routeWorkspace.findMeetingById.mockImplementation(async () => ({ transcriptionState: state }))
    routeWorkspace.updateMeetingTranscriptionState.mockImplementation(
      async (_id: unknown, value: TranscriptionState) => {
        state = value
      }
    )
    routeRecording.startAudioRecording.mockResolvedValue(undefined)

    const first = await transcription(true)
    expect(first.status).toHaveBeenCalledWith(200)
    expect(state).toBe(TranscriptionState.Transcribing)
    expect(routeRecording.startAudioRecording).toHaveBeenCalledTimes(1)

    routeLimits.refresh.mockClear()
    routeLimits.isTranscriptionExhausted.mockReturnValue(true)
    const second = await transcription(true)
    expect(second.status).toHaveBeenCalledWith(200)
    expect(routeLimits.refresh).not.toHaveBeenCalled()
    expect(routeRecording.startAudioRecording).toHaveBeenCalledTimes(2)
    expect(routeRecording.startAudioRecording).toHaveBeenLastCalledWith(
      expect.any(String),
      TEST_IDS.workspace,
      TEST_IDS.meeting,
      wsLoginInfo,
      true
    )
  })
})
