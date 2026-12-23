<!--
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
-->
<!--
  The one window that creates and edits a permanent meeting: name, date and time, repeat period,
  participants, reminder and guest password. A meeting is its own entity and belongs to no office
  room, so nothing here picks one - see `createPermanentMeetingWithSchedule`.
-->
<script lang="ts">
  import calendar, { type ReccuringEvent, type RecurringRule } from '@hcengineering/calendar'
  import contact, { getCurrentEmployeeSpace } from '@hcengineering/contact'
  import type { AccountUuid, Space } from '@hcengineering/core'
  import { generateId, getCurrentAccount, makeCollabId } from '@hcengineering/core'
  import type { PermanentMeeting } from '@hcengineering/love'
  import { defaultMeetingAccess, descriptionMarkup, descriptionText } from '@hcengineering/love'
  import type { Ref } from '@hcengineering/core'
  import { createMarkup, getClient } from '@hcengineering/presentation'
  import presentation from '@hcengineering/presentation'
  import { getCurrentLanguage } from '@hcengineering/theme'
  import { setPlatformStatus, Severity, Status } from '@hcengineering/platform'
  import ui, { DebouncedCaller, getUserTimezone, Label, Spinner } from '@hcengineering/ui'
  import { Dropdown, TextArea, TextInput, WizardDialog } from '@hcengineering/ui/kit'
  import { createEventDispatcher, onDestroy } from 'svelte'
  import love from '../plugin'
  import { ruleToPeriod } from '../period'
  import { isPermanentMeetingCreator } from '../permissions'
  import MeetingParticipants from './MeetingParticipants.svelte'
  import MeetingLinkReady from './MeetingLinkReady.svelte'
  import PermanentMeetingScheduleFields from './PermanentMeetingScheduleFields.svelte'
  import { getLoveClient } from '../loveClient'
  import {
    createPermanentMeetingWithSchedule,
    meetingsCalendarId,
    findPrimaryCalendarId,
    isScheduleComplete,
    localScheduleDate,
    scheduleEnd,
    retryMeetingSave,
    savedGuestPassword,
    updatePermanentMeetingWithSchedule,
    type PermanentMeetingInput,
    type ScheduleContext,
    withOwners
  } from '../permanentMeetingSchedule'

  export let object: PermanentMeeting | undefined = undefined
  export let scheduleOnly = false

  export let date: Date | number | undefined = undefined
  export let withTime: boolean | undefined = undefined
  export let space: Ref<Space> | undefined = undefined

  $: sections = [
    { id: 'general', label: love.string.MeetingGeneralSection, icon: ui.icon.Gear, completed: name.trim() !== '' },
    { id: 'schedule', label: love.string.MeetingScheduleSection, icon: ui.icon.Calendar },
    { id: 'participants', label: love.string.MeetingParticipantsSection, icon: contact.icon.Contacts },
    { id: 'access', label: love.string.MeetingAccessSection, icon: ui.icon.Lock }
  ] as const
  const linkStep = { id: 'link', label: love.string.MeetingLink } as const
  let section: (typeof sections)[number]['id'] | 'link' = 'general'
  let createdMeeting: { meeting: Ref<PermanentMeeting>, password?: string } | undefined
  let recurrenceInvalid = false

  const dispatch = createEventDispatcher()
  const client = getClient()

  const MINUTE = 60 * 1000

  // Editing must start from what the document says: defaulting to "half an hour from now"
  // moved a meeting to the present on the first save and took the reader's zone.
  let name: string = object?.name ?? ''
  let description: string = descriptionText(object?.description)
  const initialDescription = description
  let startDate: number | undefined =
    (object?.event !== undefined ? object.startDate : undefined) ?? (date instanceof Date ? date.getTime() : date)
  let dueDate = scheduleEnd(startDate, object?.event !== undefined ? object.duration : undefined, withTime === false)
  // A save passes the schedule and the description only when the user changed them: a rename must
  // not rewrite the series' date or its description markup.
  let initialStartDate = startDate
  let initialDueDate = dueDate
  let allDay = withTime === false
  let initialAllDay = allDay
  let timeZone: string = object?.timeZone ?? getUserTimezone()
  let period: number | undefined = object?.repeatEvery
  let rules: RecurringRule[] = []
  let rulesTouched = false

  let hadEvent = object?.event !== undefined
  let inCalendar = object === undefined ? date !== undefined : hadEvent
  let seriesChecked = object === undefined
  let initialSchedule: ReturnType<typeof scheduleState> | undefined
  const scheduleDebounce = new DebouncedCaller(1000)
  let closeRequested = false
  onDestroy(() => {
    clearTimeout(scheduleDebounce.timeout)
  })
  async function initSeriesKind (): Promise<void> {
    if (object === undefined) return
    const event =
      object.event !== undefined
        ? await client.findOne(calendar.class.Event, { _id: object.event })
        : await client.findOne(love.mixin.MeetingEventLink, {
          permanentMeeting: object._id,
          recurringEventId: { $exists: false }
        })
    if (event !== undefined) {
      hadEvent = true
      inCalendar = true
      startDate = localScheduleDate(event.date, event.allDay)
      dueDate = localScheduleDate(event.dueDate, event.allDay)
      initialStartDate = startDate
      initialDueDate = dueDate
      allDay = event.allDay
      initialAllDay = allDay
      timeZone = event.timeZone ?? timeZone
      if (!rulesTouched) {
        rules = (event as ReccuringEvent).rules ?? []
        period = rules.length > 0 ? (object.repeatEvery ?? ruleToPeriod(rules[0])) : undefined
      }
    }
    initialSchedule = scheduleState()
    seriesChecked = true
  }
  void initSeriesKind()
  // The policy of the guest link lives on the meeting: who may start it, and whether a password is
  // needed. Only `start` is edited here; `past`, `afterTtl` and the password hash stay as they are.
  let startAccess: 'link' | 'members' = object?.meetingAccess?.start ?? defaultMeetingAccess.start
  const startItems = [
    { id: 'link', label: love.string.StartAnyoneWithLink },
    { id: 'members', label: love.string.StartMembersOnly }
  ]
  function setStart (id: string): void {
    startAccess = id === 'members' ? 'members' : 'link'
  }

  let members: AccountUuid[] = object?.members ?? []
  let reminderMinutes: number | undefined = Math.round((object?.reminderBefore ?? 15 * MINUTE) / MINUTE)
  let password: string = ''
  let saving = false
  // The meeting a failed create already wrote: the next Save edits it instead of creating another.
  let retryId: Ref<PermanentMeeting> | undefined

  function membersChanged (value: AccountUuid[]): void {
    // An owner stays a member: the server pushes them back anyway, and a list that shows them gone
    // would be a lie until the next refresh. The creator is an owner on every meeting we write.
    members = withOwners(value, object?.owners ?? [])
  }

  function scheduleState (): {
    inCalendar: boolean
    startDate: number | undefined
    dueDate: number | undefined
    allDay: boolean
    timeZone: string
    rules: RecurringRule[]
    period: number | undefined
    reminderMinutes: number
  } {
    return {
      inCalendar,
      startDate,
      dueDate,
      allDay,
      timeZone,
      rules: structuredClone(rules),
      period,
      reminderMinutes: reminderMinutes ?? initialSchedule?.reminderMinutes ?? 15
    }
  }

  function scheduleChanged (state: ReturnType<typeof scheduleState>): boolean {
    const initial = initialSchedule
    if (initial === undefined) return false
    return (
      state.inCalendar !== initial.inCalendar ||
      (state.inCalendar &&
        (state.startDate !== initial.startDate ||
          state.dueDate !== initial.dueDate ||
          state.allDay !== initial.allDay ||
          state.timeZone !== initial.timeZone ||
          state.reminderMinutes !== initial.reminderMinutes ||
          JSON.stringify(state.rules) !== JSON.stringify(initial.rules)))
    )
  }

  function queueSchedule (state: ReturnType<typeof scheduleState>, invalid: boolean): void {
    if (invalid || !isScheduleComplete(state.inCalendar, state.startDate, state.dueDate) || !scheduleChanged(state)) {
      clearTimeout(scheduleDebounce.timeout)
      scheduleDebounce.timeout = undefined
      return
    }
    scheduleDebounce.call(() => {
      void saveSchedule()
    })
  }

  $: if (scheduleOnly && seriesChecked) {
    queueSchedule(
      {
        inCalendar,
        startDate,
        dueDate,
        allDay,
        timeZone,
        rules: structuredClone(rules),
        period,
        reminderMinutes: reminderMinutes ?? initialSchedule?.reminderMinutes ?? 15
      },
      recurrenceInvalid
    )
  }

  export function canClose (): boolean {
    if (!scheduleOnly || !seriesChecked || recurrenceInvalid) {
      clearTimeout(scheduleDebounce.timeout)
      scheduleDebounce.timeout = undefined
      return true
    }
    if (!saving && !isScheduleComplete(inCalendar, startDate, dueDate)) return true
    if (!saving && !scheduleChanged(scheduleState())) return true
    closeRequested = true
    clearTimeout(scheduleDebounce.timeout)
    scheduleDebounce.timeout = undefined
    if (!saving) void saveSchedule()
    return false
  }

  async function saveSchedule (): Promise<void> {
    if (saving || object === undefined) return
    if (recurrenceInvalid) {
      if (closeRequested) dispatch('close')
      return
    }
    const state = scheduleState()
    if (!isScheduleComplete(state.inCalendar, state.startDate, state.dueDate)) {
      if (closeRequested) dispatch('close')
      return
    }
    if (!scheduleChanged(state)) {
      if (closeRequested) dispatch('close')
      return
    }
    const saved = await save(state)
    if (saved) {
      initialSchedule = state
      hadEvent = state.inCalendar
    } else {
      closeRequested = false
    }
    if (!saved) return
    if (closeRequested) {
      if (!recurrenceInvalid && scheduleChanged(scheduleState())) void saveSchedule()
      else dispatch('close')
    } else {
      queueSchedule(scheduleState(), recurrenceInvalid)
    }
  }

  async function save (snapshot?: ReturnType<typeof scheduleState>): Promise<boolean> {
    if (saving || createdMeeting !== undefined || recurrenceInvalid || (!scheduleOnly && name.trim() === '')) {
      return false
    }
    saving = true
    const draft = snapshot ?? scheduleState()
    const { inCalendar, startDate, dueDate, allDay, timeZone, rules, period, reminderMinutes } = draft
    if (!isScheduleComplete(inCalendar, startDate, dueDate)) {
      saving = false
      return false
    }
    const changedRules =
      snapshot !== undefined ? JSON.stringify(rules) !== JSON.stringify(initialSchedule?.rules) : rulesTouched
    try {
      const acc = getCurrentAccount()
      const current =
        scheduleOnly && object !== undefined
          ? await client.findOne(love.class.PermanentMeeting, { _id: object._id })
          : object
      if (scheduleOnly && (current === undefined || !isPermanentMeetingCreator(current, acc))) {
        throw new Error('Meeting is unavailable or cannot be edited')
      }
      const calendarId =
        current?.planner === true && inCalendar ? await findPrimaryCalendarId(client) : meetingsCalendarId(acc.uuid)
      if (calendarId === undefined) throw new Error('Meeting calendar is unavailable')
      const ctx: ScheduleContext = {
        calendarId,
        space: space ?? getCurrentEmployeeSpace(),
        timeZone,
        me: acc.uuid,
        primarySocialId: acc.primarySocialId,
        language: getCurrentLanguage(),
        setGuestPassword: async (meeting, value, start) => {
          await getLoveClient().setGuestPassword(meeting, value, 'meeting', start)
        },
        setMeetingAccess: async (meeting, patch) => {
          await getLoveClient().setMeetingAccess(meeting, patch, 'meeting')
        }
      }
      // A meeting with no start date at all (the booking path creates one) takes the schedule from
      // the form on its first save, or `rebuiltInput` has nothing to build the series with.
      const scheduled =
        !hadEvent ||
        current?.startDate === undefined ||
        startDate !== (snapshot !== undefined ? initialSchedule?.startDate : initialStartDate) ||
        dueDate !== (snapshot !== undefined ? initialSchedule?.dueDate : initialDueDate) ||
        allDay !== (snapshot !== undefined ? initialSchedule?.allDay : initialAllDay)
      const input: PermanentMeetingInput = {
        name: scheduleOnly ? (current?.name ?? name.trim()) : name.trim(),
        // The schedule and the description travel only when the user changed them: a rename must not
        // rewrite the date of the series or its markup.
        ...(inCalendar && scheduled && startDate !== undefined && dueDate !== undefined
          ? { startDate, duration: Math.max(15 * MINUTE, dueDate - startDate) }
          : {}),
        period: inCalendar ? period : undefined,
        ...(inCalendar && changedRules ? { rules } : {}),
        allDay,
        members: scheduleOnly ? (current?.members ?? []) : members,
        ...(object === undefined || (!scheduleOnly && description.trim() !== initialDescription)
          ? { description: description.trim() }
          : {}),
        timeZone,
        // A repeating meeting never holds a room: it is an always-open space, and a room would
        // reserve one for every occurrence. A one-off meeting runs in the room it was given.
        // 0 turns the reminder off, absent falls back to the default, so the value is explicit.
        reminderBefore: Math.max(0, Math.round(reminderMinutes)) * MINUTE,
        ...(object !== undefined && reminderMinutes !== (initialSchedule?.reminderMinutes ?? 15)
          ? { reminders: reminderMinutes > 0 ? [Math.round(reminderMinutes) * MINUTE] : [] }
          : {}),
        guestPassword: savedGuestPassword(password),
        calendar: inCalendar,
        ...(!scheduleOnly &&
        (object === undefined || startAccess !== (object.meetingAccess?.start ?? defaultMeetingAccess.start))
          ? { startAccess }
          : {})
      }
      // A save after a failed create edits the meeting that create wrote. The document is read again
      // here: a shell holding only the id carries no `space`, `_class` or schedule for the update.
      if (retryId !== undefined) {
        if ((await retryMeetingSave(client, retryId, input, ctx)) !== 'created') {
          await setPlatformStatus(
            new Status(Severity.ERROR, love.string.MeetingCreateFailed, {}, undefined, { timeout: 4000 })
          )
          return false
        }
        createdMeeting = { meeting: retryId, password: input.guestPassword ?? undefined }
        section = 'link'
        return true
      }
      if (current !== undefined) {
        await updatePermanentMeetingWithSchedule(client, current, input, ctx)
        if (snapshot === undefined) dispatch('close')
        return true
      }
      const meetingId = generateId<PermanentMeeting>()
      const descriptionRef =
        description.trim() === ''
          ? null
          : await createMarkup(
            makeCollabId(love.class.PermanentMeeting, meetingId, 'descriptionRef'),
            descriptionMarkup(description)
          )
      const created = await createPermanentMeetingWithSchedule(client, { ...input, descriptionRef }, ctx, meetingId)
      if (created.passwordFailed === true || created.setupFailed === true) {
        // The meeting exists: remembering its id makes the next Save an update of it, not a second one.
        retryId = created.meeting
        await setPlatformStatus(
          new Status(Severity.ERROR, love.string.MeetingCreateFailed, {}, undefined, { timeout: 4000 })
        )
        return false
      }
      createdMeeting = { meeting: created.meeting, password: input.guestPassword ?? undefined }
      section = 'link'
      return true
    } catch (err: any) {
      // A failed create or password must keep the window open with everything typed in it.
      console.error('Failed to save the meeting', { error: err?.message ?? err })
      await setPlatformStatus(
        new Status(Severity.ERROR, love.string.MeetingCreateFailed, {}, undefined, { timeout: 4000 })
      )
      return false
    } finally {
      saving = false
    }
  }
</script>

{#if scheduleOnly}
  <div class="antiPopup schedule-popup p-3 flex-col flex-gap-2" class:schedule-popup--inactive={!inCalendar}>
    {#if !seriesChecked}
      <Spinner size="small" />
    {:else}
      <PermanentMeetingScheduleFields
        compact
        bind:recurrenceInvalid
        bind:inCalendar
        bind:startDate
        bind:dueDate
        bind:allDay
        bind:timeZone
        bind:rules
        bind:reminderMinutes
        on:ruleschange={(event) => {
          rulesTouched = true
          period = event.detail.length > 0 ? ruleToPeriod(event.detail[0]) : undefined
        }}
      />
    {/if}
  </div>
{:else}
  <WizardDialog
    id="permanent-meeting-wizard"
    autocomplete="off"
    label={love.string.NewMeeting}
    submitLabel={createdMeeting === undefined ? presentation.string.Create : presentation.string.Close}
    steps={createdMeeting === undefined ? sections : [...sections, linkStep]}
    bind:selected={section}
    selectableSteps
    completed={createdMeeting !== undefined}
    canSubmit={createdMeeting !== undefined ||
      (name.trim() !== '' && seriesChecked && !recurrenceInvalid && isScheduleComplete(inCalendar, startDate, dueDate))}
    earlySubmit
    loading={saving}
    on:submit={() => {
      if (createdMeeting !== undefined) dispatch('close')
      else void save()
    }}
    on:close={() => dispatch('close')}
  >
    {#if createdMeeting !== undefined}
      <div class="meeting-container"><MeetingLinkReady {...createdMeeting} /></div>
    {:else}
      <div class="meeting-container">
        <div class="meeting-layout">
          <div class="meeting-content">
            <div class="form-section" hidden={section !== 'general'}>
              <section class="antiGrid meeting-form">
                <div class="description-field">
                  <span id="meeting-name-label"><Label label={love.string.MeetingName} /></span>
                  <TextInput bind:value={name} aria-labelledby="meeting-name-label" autofocus />
                </div>
                <div class="description-field">
                  <span id="meeting-description-label"><Label label={love.string.MeetingDescription} /></span>
                  <TextArea bind:value={description} aria-labelledby="meeting-description-label" rows={4} maxRows={6} />
                </div>
              </section>
            </div>
            <div class="form-section" hidden={section !== 'schedule'}>
              <PermanentMeetingScheduleFields
                bind:recurrenceInvalid
                bind:inCalendar
                bind:startDate
                bind:dueDate
                bind:allDay
                bind:timeZone
                bind:rules
                bind:reminderMinutes
                on:ruleschange={(event) => {
                  rulesTouched = true
                  period = event.detail.length > 0 ? ruleToPeriod(event.detail[0]) : undefined
                }}
              />
            </div>
            <div class="form-section" hidden={section !== 'participants'}>
              <section class="antiGrid meeting-form">
                <MeetingParticipants {members} owners={[getCurrentAccount().uuid]} onChange={membersChanged} />
              </section>
            </div>
            <div class="form-section" hidden={section !== 'access'}>
              <section class="antiGrid meeting-form">
                <div class="antiGrid-row">
                  <div class="antiGrid-row__header"><Label label={love.string.GuestPassword} /></div>
                  <div class="flex-row-center gap-2">
                    <div class="password-box">
                      {#if section === 'access'}
                        <TextInput
                          bind:value={password}
                          type="password"
                          name="meeting-guest-password"
                          autocomplete="off"
                          placeholder={love.string.EnterPassword}
                        />
                      {/if}
                    </div>
                  </div>
                </div>
                <div class="antiGrid-row">
                  <div class="antiGrid-row__header"><Label label={love.string.WhoCanStart} /></div>
                  <div class="flex-row-center gap-2">
                    <!-- The values are saved with the window, the same way the name and the period are. -->
                    <Dropdown
                      items={startItems}
                      selected={startAccess}
                      placeholder={love.string.WhoCanStart}
                      size="medium"
                      kind="secondary"
                      on:selected={(event) => {
                        setStart(event.detail)
                      }}
                    />
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    {/if}
  </WizardDialog>
{/if}

<style lang="scss">
  .schedule-popup {
    width: 42rem;
    max-width: calc(100vw - 2rem);
    container-type: inline-size;
    max-height: min(75vh, 42rem);
    overflow-y: auto;
  }
  .schedule-popup--inactive {
    width: 14rem;
  }
  .meeting-container {
    container-type: inline-size;
    min-width: 0;
    min-height: min(28rem, calc(80vh - 10.75rem));
  }
  .meeting-layout {
    display: flex;
    gap: 1.5rem;
    min-width: 0;
  }
  .meeting-content {
    flex: 1;
    min-width: 0;
  }
  .form-section[hidden] {
    display: none;
  }
  .meeting-form[hidden] {
    display: none;
  }

  // The shared grid puts 8px under every row and gives the caption 15rem: in a form this long the
  // first stacks into uneven gaps and the second pushes every control to the right of one column.
  .meeting-form .antiGrid-row {
    margin-bottom: 0;
    min-height: 2.25rem;
  }
  .meeting-form .antiGrid-row__header {
    width: 12rem;
    flex-shrink: 0;
  }
  // A control takes the width it needs instead of stretching across the whole second column.
  .meeting-form .antiGrid-row > :not(.antiGrid-row__header) {
    max-width: 28rem;
  }
  .meeting-form {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  // The password keeps its field next to its button, not across the row.
  .password-box {
    flex: 0 1 16rem;
    min-width: 10rem;
  }
  .description-field {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  @media (max-width: 36rem) {
    .meeting-container {
      min-height: 0;
    }
  }
  @container (max-width: 600px) {
    .meeting-layout {
      flex-direction: column;
      gap: 1rem;
    }
    .meeting-form .antiGrid-row {
      flex-direction: column;
      align-items: stretch;
    }
    .meeting-form .antiGrid-row__header {
      width: auto;
    }
  }
</style>
