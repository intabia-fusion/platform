import { plugin, type Plugin, type Resource } from '@hcengineering/platform'

export const serverLoveId = 'server-love' as Plugin

export default plugin(serverLoveId, {
  function: {
    MeetingMinutesUrlPresenter: '' as Resource<unknown>
  },
  trigger: {
    OnEmployee: '' as Resource<unknown>,
    OnUserStatus: '' as Resource<unknown>,
    OnParticipantInfo: '' as Resource<unknown>,
    OnRoomInfo: '' as Resource<unknown>,
    OnKnock: '' as Resource<unknown>,
    OnUserMeetingInvite: '' as Resource<unknown>,
    OnEventUpdate: '' as Resource<unknown>,
    OnPermanentMeetingUpdate: '' as Resource<unknown>
  }
})
