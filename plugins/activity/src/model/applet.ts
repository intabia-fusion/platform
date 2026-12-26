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

import activity, { type ActivityMessage, type Applet, type AppletInstance } from '@hcengineering/activity'
import core, { type Domain, DOMAIN_MODEL, IndexKind, type Ref } from '@hcengineering/core'
import { Hidden, Index, Type, Prop, TypeRef, TypeString } from '@hcengineering/model'

const DOMAIN_APPLET = 'applet' as Domain

export interface TApplet extends Applet {}
@Type(activity.class.Applet, core.class.Doc, DOMAIN_MODEL)
export abstract class TApplet {}

export interface TAppletInstance extends AppletInstance {}
@Type(activity.class.AppletInstance, core.class.AttachedDoc, DOMAIN_APPLET)
export abstract class TAppletInstance {
  @Prop(TypeRef(activity.class.ActivityMessage), core.string.AttachedTo)
  @Index(IndexKind.Indexed)
  declare attachedTo: Ref<ActivityMessage>

  @Prop(TypeRef(activity.class.Applet), activity.string.Applet)
  declare applet: AppletInstance['applet']

  @Prop(TypeString(), core.string.Collection)
  @Hidden()
  declare collection: 'applets'
}
