# Love meetings: single source, two calendars

- A meeting created in the "Meetings" tab is a `PermanentMeeting`; only `Event` is created beside it, in the calendar `<uuid>_meetings_calendar` (`meetingsCalendarId` in `plugins/love-resources/src/permanentMeetingSchedule.ts`).
- The Planner hides that calendar by name: `!(p._id as string).endsWith('_meetings_calendar')` in `plugins/time-resources/src/components/team/WithTeamData.svelte` and `plugins/time-resources/src/components/PlanningCalendar.svelte`. A renamed suffix breaks the split silently.

- The event link is kept on the meeting as `PermanentMeeting.event` (`@Hidden`): a query by the link mixin's nested field (`love:mixin:MeetingEventLink.permanentMeeting`) answered empty often enough that the writer created duplicate events.
- HMR on `description.ts` / model edits prints `[HMR] Cannot apply update. Need to do a full reload!` — the open tab keeps the old bundle; Ctrl+Shift+R is required before any visual check.
