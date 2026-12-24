//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2023 Hardcore Engineering Inc.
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

import core, {
  type Space,
  type AccountUuid,
  DOMAIN_MODEL,
  DateRangeMode,
  IndexKind,
  SocialIdType,
  type AttachedDoc,
  type Class,
  type Domain,
  type MarkupBlobRef,
  type PersonUuid,
  type Ref,
  type Timestamp
} from '@hcengineering/core'

import type {
  AvatarProvider,
  ChannelProvider,
  Contact,
  ContactsTab,
  Person,
  RecentlyUsedPersonsPreference,
  SocialIdentity,
  SocialIdentityProvider,
  Status,
  Translation,
  UserRole
} from '@hcengineering/contact'

import {
  Collection as CollectionType,
  Hidden,
  Index,
  Mixin,
  Type,
  Prop,
  ReadOnly,
  TypeBlob,
  TypeBoolean,
  TypeCollaborativeDoc,
  TypeDate,
  TypeNumber,
  TypeRecord,
  TypeRef,
  TypeString,
  TypeTimestamp,
  UX
} from '@hcengineering/model'
import { getEmbeddedLabel, type IntlString } from '@hcengineering/platform'
import preference from '@hcengineering/preference'
import contact from './index'

export { contactId } from '@hcengineering/contact'
export { default } from './index'

export const DOMAIN_CONTACT = 'contact' as Domain
export const DOMAIN_ROLE = 'role' as Domain
export const DOMAIN_CHANNEL = 'channel' as Domain

export interface TAvatarProvider extends AvatarProvider {}
@Type(contact.class.AvatarProvider, core.class.Doc, DOMAIN_MODEL)
export abstract class TAvatarProvider {}

export interface TChannelProvider extends ChannelProvider {}
@Type(contact.class.ChannelProvider, core.class.Doc, DOMAIN_MODEL)
export abstract class TChannelProvider {}

export interface TSocialIdentityProvider extends SocialIdentityProvider {}
@Type(contact.class.SocialIdentityProvider, core.class.Doc, DOMAIN_MODEL)
export abstract class TSocialIdentityProvider {}

export interface TContact extends Contact {}

export function createContactClass (input: {
  attachmentClass: Ref<Class<AttachedDoc>>
  attachmentsLabel: IntlString
  filesLabel: IntlString
  chatClass: Ref<Class<AttachedDoc>>
  commentsLabel: IntlString
}): abstract new () => TContact {
  interface ContactModel extends Contact {}
  @Type(contact.class.Contact, core.class.Doc, DOMAIN_CONTACT)
  @UX(contact.string.Contact, contact.icon.Person, 'CONT', 'name', undefined, contact.string.Persons)
  abstract class ContactModel {
    @Prop(TypeString(), contact.string.Name)
    @Index(IndexKind.FullText, { searchTitle: true })
    declare name: Contact['name']

    @Prop(TypeString(), contact.string.Avatar)
    @Hidden()
    declare avatarType: Contact['avatarType']

    @Prop(TypeBlob(), contact.string.Avatar)
    @Hidden()
    declare avatar: Contact['avatar']

    @Prop(TypeRecord(), contact.string.Avatar)
    @Hidden()
    declare avatarProps?: Contact['avatarProps']

    @Prop(CollectionType(contact.class.Channel), contact.string.ContactInfo)
    declare channels?: Contact['channels']

    @Prop(CollectionType(input.attachmentClass), input.attachmentsLabel, {
      shortLabel: input.filesLabel
    })
    declare attachments?: Contact['attachments']

    @Prop(CollectionType(input.chatClass), input.commentsLabel)
    declare comments?: Contact['comments']

    @Prop(TypeString(), contact.string.Location)
    @Index(IndexKind.FullText)
    declare city?: Contact['city']
  }
  return ContactModel
}

export interface TChannel extends AttachedDoc {}
@Type(contact.class.Channel, core.class.AttachedDoc, DOMAIN_CHANNEL)
@UX(contact.string.Channel, contact.icon.Person, undefined, undefined, undefined, undefined, 'value')
export abstract class TChannel {
  @Prop(TypeRef(contact.class.ChannelProvider), contact.string.ChannelProvider)
  @Index(IndexKind.Indexed)
  declare provider: Ref<ChannelProvider>

  @Prop(TypeString(), contact.string.Value)
  @Index(IndexKind.FullText)
  declare value: string

  @Prop(TypeTimestamp(), core.string.Modified)
  declare lastMessage?: Timestamp

  declare items?: number
}

export interface TSocialIdentity extends SocialIdentity {}
@Type(contact.class.SocialIdentity, core.class.AttachedDoc, DOMAIN_CHANNEL)
@UX(contact.string.SocialId)
export abstract class TSocialIdentity {
  @Prop(TypeString(), getEmbeddedLabel('Key'))
  @Hidden()
  declare key: string

  @Prop(TypeString(), contact.string.Type)
  declare type: SocialIdType

  @Prop(TypeString(), contact.string.Value)
  @Index(IndexKind.FullText)
  declare value: string

  @Prop(TypeNumber(), contact.string.Confirmed)
  @ReadOnly()
  declare verifiedOn?: number

  @Prop(TypeBoolean(), contact.string.Deleted)
  declare isDeleted?: boolean
}

export interface TPerson extends Person {}
@Type(contact.class.Person, contact.class.Contact)
@UX(contact.string.Person, contact.icon.Person, 'PRSN', 'name', undefined, contact.string.Persons)
export abstract class TPerson {
  @Prop(TypeString(), getEmbeddedLabel('UUID'))
  @Hidden()
  declare personUuid?: PersonUuid

  @Prop(TypeDate(DateRangeMode.DATE, false), contact.string.Birthday)
  declare birthday?: Person['birthday']

  @Prop(CollectionType(contact.class.SocialIdentity), contact.string.SocialIds)
  declare socialIds?: Person['socialIds']

  @Prop(TypeRef(contact.class.UserProfile), contact.string.UserProfile)
  @ReadOnly()
  declare profile?: Person['profile']
}

export interface TMember extends AttachedDoc {}
@Type(contact.class.Member, core.class.AttachedDoc, DOMAIN_CONTACT)
@UX(contact.string.Member, contact.icon.Person, undefined, 'name')
export abstract class TMember {
  @Prop(TypeRef(contact.class.Contact), contact.string.Contact)
  declare contact: Ref<Contact>
}

export interface TOrganization extends Contact {}
@Type(contact.class.Organization, contact.class.Contact)
@UX(contact.string.Organization, contact.icon.Company, 'ORG', 'name', undefined, contact.string.Organizations, 'name')
export abstract class TOrganization {
  @Prop(TypeCollaborativeDoc(), core.string.Description)
  @Index(IndexKind.FullText)
  declare description: MarkupBlobRef | null

  @Prop(CollectionType(contact.class.Member), contact.string.Members)
  declare members: number
}

export interface TStatus extends Status {}
@Type(contact.class.Status, core.class.AttachedDoc, DOMAIN_CONTACT)
@UX(contact.string.Status)
export abstract class TStatus {}

export interface TEmployee extends Person {}
@Mixin(contact.mixin.Employee, contact.class.Person)
@UX(contact.string.Employee, contact.icon.Person, 'EMP', 'name')
export abstract class TEmployee {
  @Prop(TypeBoolean(), contact.string.Active)
  @ReadOnly()
  @Hidden()
  declare active: boolean

  // Informational only
  @Prop(TypeString(), contact.string.Role)
  @ReadOnly()
  @Hidden()
  declare role?: 'USER' | 'GUEST'

  @Prop(CollectionType(contact.class.Status), contact.string.Status)
  @Hidden()
  declare statuses?: number

  @Prop(TypeString(), contact.string.Position)
  @Hidden()
  declare position?: string | null

  @Prop(TypeString(), contact.string.Timezone)
  @Hidden()
  declare timezone?: string

  declare personUuid?: AccountUuid
}

export interface TContactsTab extends ContactsTab {}
@Type(contact.class.ContactsTab, core.class.Doc, DOMAIN_MODEL)
export abstract class TContactsTab {}

export interface TPersonSpace extends Space {}
@Type(contact.class.PersonSpace, core.class.Space)
export abstract class TPersonSpace {
  @Prop(TypeRef(contact.class.Person), contact.string.Person)
  @Index(IndexKind.Indexed)
  declare person: Ref<Person>

  declare account: AccountUuid
}

export interface TUserRole extends UserRole {}
@Type(contact.class.UserRole, core.class.Doc, DOMAIN_ROLE)
export abstract class TUserRole {}

export interface TTranslation extends Translation {}
@Type(contact.class.Translation, preference.class.Preference)
export abstract class TTranslation {}

export interface TRecentlyUsedPersonsPreference extends RecentlyUsedPersonsPreference {}
@Type(contact.class.RecentlyUsedPersonsPreference, preference.class.Preference)
export abstract class TRecentlyUsedPersonsPreference {}
