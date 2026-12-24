//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021 Hardcore Engineering Inc.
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

import type { Asset } from './index'
import { plugin, type IntlString, type Plugin, type Resource } from './platform'

/**
 * Describe a browser URI location parsed to path, query and fragment.
 */
export interface Location {
  path: string[] // A useful path value
  query?: Record<string, string | null> // a value of query parameters, no duplication are supported
  fragment?: string // a value of fragment
}

export interface ResolvedLocation {
  loc: Location
  defaultLocation: Location
  /** Restore the underlying page and panel when the resolved panel is closed. */
  returnToPreviousPanel?: boolean
}

/**
 * @public
 *
 * Component extension points.
 */
export type ComponentExtensionId = string & { __componentPointId: true }

/**
 * Renderer integration supplies the component type through module augmentation.
 * @public
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ComponentRegistry {}

declare const componentTypeReference: unique symbol
export interface ComponentTypeRegistry<Props extends Record<string, any>, Methods extends object> {
  readonly [componentTypeReference]?: { props: Props, methods: Methods }
}

export type ComponentInstance<Props extends Record<string, any>, Methods extends object = object> =
  ComponentTypeRegistry<Props, Methods> extends { instance: infer C } ? C : Methods
export type TypedComponent<Props extends Record<string, any>, Methods extends object = object> =
  ComponentTypeRegistry<Props, Methods> extends { constructorType: infer C } ? C : ComponentReference<Props, Methods>

export interface Readable<T> {
  // eslint-disable-next-line @typescript-eslint/method-signature-style, @typescript-eslint/no-invalid-void-type
  subscribe(this: void, run: (value: T) => void, invalidate?: (value?: T) => void): () => void
}

declare const componentReference: unique symbol
interface ComponentReference<Props = unknown, Methods = unknown> {
  readonly [componentReference]: true
  readonly props?: Props
  readonly methods?: Methods
}

/** @public */
export type ComponentImplementation = ComponentRegistry extends { component: infer C } ? C : ComponentReference
/** @public */
export type AnyComponent = Resource<ComponentImplementation>

/** @public */
export interface ColorDefinition {
  name: string
  color: string
  icon?: string
  iconText?: string
  title?: string
  number?: string
  background?: string
}

/** @public */
export enum PaletteColorIndexes {
  Firework,
  Watermelon,
  Pink,
  Fuchsia,
  Lavander,
  Mauve,
  Heather,
  Orchid,
  Blueberry,
  Arctic,
  Sky,
  Cerulean,
  Waterway,
  Ocean,
  Turquoise,
  Houseplant,
  Crocodile,
  Grass,
  Sunshine,
  Orange,
  Pumpkin,
  Cloud,
  Coin,
  Porpoise
}

// 'bottom-end': below the target, right edges aligned
export type TooltipAlignment = 'top' | 'bottom' | 'bottom-end' | 'left' | 'right'
type UIEvent = ComponentRegistry extends { event: infer E } ? E : unknown
type UIRect = ComponentRegistry extends { rect: infer R } ? R : unknown
export type VerticalAlignment = 'top' | 'bottom'
export type HorizontalAlignment = 'left' | 'right'

export interface Action {
  id?: string
  label: IntlString
  labelParams?: Record<string, any>
  icon?: Asset | ComponentImplementation
  iconProps?: Record<string, any>
  action: (props: any, ev: UIEvent) => Promise<void>
  inline?: boolean
  link?: string
  // Shows a check mark: the action toggles a setting that is on
  checked?: boolean
  // Shows an arrow: the action opens another page
  opensPage?: boolean

  // Submenu component
  component?: AnyComponent | ComponentImplementation
  props?: Record<string, any>
  isSubmenuRightClicking?: boolean
  // Called with submenu popup close/update result for components which do not apply changes themselves
  onSubmenuResult?: (result: any) => void | Promise<void>

  inlineComponent?: AnyComponent | ComponentImplementation
  inlineComponentProps?: Record<string, any>

  group?: string
  order?: number
}

export interface PopupPositionElement {
  getBoundingClientRect: () => UIRect
  position?: {
    v: VerticalAlignment
    h: HorizontalAlignment
  }
  kind?: 'submenu'
}

export const posAlignment = [
  'right',
  'top',
  'float',
  'logo',
  'logo-mini',
  'logo-portrait',
  'account',
  'account-portrait',
  'account-mobile',
  'notify',
  'notify-mobile',
  'full',
  'content',
  'middle',
  'help-center',
  'centered',
  'center',
  'status',
  'movable',
  'full-centered'
] as const

export type PopupPosAlignment = (typeof posAlignment)[number]

export function isPopupPosAlignment (x: any): x is PopupPosAlignment {
  return typeof x === 'string' && posAlignment.includes(x as PopupPosAlignment)
}

export type PopupAlignment = PopupPosAlignment | PopupPositionElement | null

type UIElement = ComponentRegistry extends { element: infer E } ? E : unknown

export interface LabelAndProps {
  type?: 'tooltip'
  label?: IntlString
  element?: UIElement
  direction?: TooltipAlignment
  component?: ComponentImplementation | AnyComponent
  props?: any
  anchor?: UIElement
  onUpdate?: (result: any) => void
  kind?: 'tooltip' | 'submenu' | 'popup'
  keys?: string[]
  timeout?: number
  style?: 'default' | 'modern'
  noArrow?: boolean
  textAlign?: 'left' | 'center' | 'right'
}

/**
 * @public
 */
export const uiId = 'ui' as Plugin

const ui = plugin(uiId, {
  icon: {
    Archive: '' as Asset,
    ArrowBarToLeft: '' as Asset,
    ArrowBarToRight: '' as Asset,
    ArrowBendUpLeft: '' as Asset,
    ArrowBendUpRight: '' as Asset,
    ArrowClockwise: '' as Asset,
    ArrowCounterClockwise: '' as Asset,
    ArrowDown: '' as Asset,
    ArrowElbowLeftUp: '' as Asset,
    ArrowFatUp: '' as Asset,
    ArrowIn: '' as Asset,
    ArrowInSquare: '' as Asset,
    ArrowLeft: '' as Asset,
    ArrowOut: '' as Asset,
    ArrowRight: '' as Asset,
    ArrowSquareOut: '' as Asset,
    ArrowUp: '' as Asset,
    ArrowUpLines: '' as Asset,
    ArrowUpRight: '' as Asset,
    ArrowUturnLeft: '' as Asset,
    ArrowUturnRight: '' as Asset,
    ArrowsClockwise: '' as Asset,
    ArrowsHorizontal: '' as Asset,
    ArrowsIn: '' as Asset,
    ArrowsInCorners: '' as Asset,
    ArrowsInLineHorizontal: '' as Asset,
    ArrowsLeftRight: '' as Asset,
    ArrowsMove: '' as Asset,
    ArrowsOut: '' as Asset,
    ArrowsOutLineHorizontal: '' as Asset,
    At: '' as Asset,
    Bell: '' as Asset,
    BellSlash: '' as Asset,
    Bookmark: '' as Asset,
    BookmarkFill: '' as Asset,
    Bookmarks: '' as Asset,
    Books: '' as Asset,
    BoxArrowUp: '' as Asset,
    Branch: '' as Asset,
    Briefcase: '' as Asset,
    BriefcasePlay: '' as Asset,
    Bubble: '' as Asset,
    BubbleArrowRight: '' as Asset,
    BubbleDots: '' as Asset,
    BubblePerson: '' as Asset,
    BubblePlus: '' as Asset,
    Bubbles: '' as Asset,
    BubblesSquare: '' as Asset,
    BulletList: '' as Asset,
    Building: '' as Asset,
    Calendar: '' as Asset,
    CalendarX: '' as Asset,
    Camera: '' as Asset,
    CameraOff: '' as Asset,
    CaretDownFill: '' as Asset,
    CaretRightFill: '' as Asset,
    CaretUpFill: '' as Asset,
    ChartSquare: '' as Asset,
    Check: '' as Asset,
    CheckCircle: '' as Asset,
    CheckCircleFill: '' as Asset,
    CheckCircleSmallFill: '' as Asset,
    CheckDouble: '' as Asset,
    CheckSingle: '' as Asset,
    CheckSmall: '' as Asset,
    CheckSquare: '' as Asset,
    ChevronDoubleRight: '' as Asset,
    ChevronDown: '' as Asset,
    ChevronDownSmall: '' as Asset,
    ChevronLeft: '' as Asset,
    ChevronLeftLarge: '' as Asset,
    ChevronRight: '' as Asset,
    ChevronRightLarge: '' as Asset,
    ChevronRightSmall: '' as Asset,
    ChevronUp: '' as Asset,
    ChevronUpSmall: '' as Asset,
    Circle: '' as Asset,
    CircleDashed: '' as Asset,
    CircleDot: '' as Asset,
    CircleGapDot: '' as Asset,
    CircleHalfFill: '' as Asset,
    CircleQuarters: '' as Asset,
    CirclesThree: '' as Asset,
    Clipboard: '' as Asset,
    Clock: '' as Asset,
    ClockCounterClockwise: '' as Asset,
    CloudDownload: '' as Asset,
    CloudTree: '' as Asset,
    CloudUpload: '' as Asset,
    Code: '' as Asset,
    Command: '' as Asset,
    Copy: '' as Asset,
    CopyPlus: '' as Asset,
    Cross: '' as Asset,
    CrossCircle: '' as Asset,
    CrossCircleFill: '' as Asset,
    CrossCircleSmallFill: '' as Asset,
    Crosshair: '' as Asset,
    Cube: '' as Asset,
    CubeArrowLeft: '' as Asset,
    CubeArrowRight: '' as Asset,
    Database: '' as Asset,
    DatabaseSearch: '' as Asset,
    Diamond: '' as Asset,
    Document: '' as Asset,
    DoorKnock: '' as Asset,
    DoorOpen: '' as Asset,
    DoorSlash: '' as Asset,
    DotsHorizontal: '' as Asset,
    DotsSixVertical: '' as Asset,
    DotsVertical: '' as Asset,
    Download: '' as Asset,
    Ellipse: '' as Asset,
    Envelope: '' as Asset,
    EnvelopeFill: '' as Asset,
    Equals: '' as Asset,
    Eraser: '' as Asset,
    ExclamationCircle: '' as Asset,
    ExclamationSquareFill: '' as Asset,
    Eye: '' as Asset,
    EyeSlash: '' as Asset,
    Feather: '' as Asset,
    File: '' as Asset,
    FileArrowIn: '' as Asset,
    FilePlay: '' as Asset,
    Files: '' as Asset,
    Folder: '' as Asset,
    FolderLine: '' as Asset,
    FolderOpenFill: '' as Asset,
    FolderTab: '' as Asset,
    Funnel: '' as Asset,
    Gear: '' as Asset,
    Globe: '' as Asset,
    GlobeStand: '' as Asset,
    GraduationCap: '' as Asset,
    Graph: '' as Asset,
    Grid: '' as Asset,
    GripVertical: '' as Asset,
    HardDrive: '' as Asset,
    Hash: '' as Asset,
    Hierarchy: '' as Asset,
    House: '' as Asset,
    HouseFill: '' as Asset,
    IdCard: '' as Asset,
    Image: '' as Asset,
    InfoCircle: '' as Asset,
    Kanban: '' as Asset,
    Key: '' as Asset,
    Layers: '' as Asset,
    LayersFill: '' as Asset,
    LayersSlash: '' as Asset,
    LayersStack: '' as Asset,
    Layout: '' as Asset,
    LayoutSplit: '' as Asset,
    Lightning: '' as Asset,
    LineSegment: '' as Asset,
    Link: '' as Asset,
    ListCheck: '' as Asset,
    ListSquares: '' as Asset,
    Lock: '' as Asset,
    LockFill: '' as Asset,
    LockOpen: '' as Asset,
    LockOpenLine: '' as Asset,
    Mailbox: '' as Asset,
    MapPin: '' as Asset,
    Mic: '' as Asset,
    MicOff: '' as Asset,
    Minus: '' as Asset,
    Network: '' as Asset,
    NotePencil: '' as Asset,
    NotebookArrows: '' as Asset,
    NotebookQuestion: '' as Asset,
    NotepadPencil: '' as Asset,
    OpenFile: '' as Asset,
    Option: '' as Asset,
    Palette: '' as Asset,
    PanelLeft: '' as Asset,
    PanelRight: '' as Asset,
    PanelRightFill: '' as Asset,
    PanelRightLine: '' as Asset,
    PaperPlane: '' as Asset,
    PaperPlaneRight: '' as Asset,
    Paperclip: '' as Asset,
    Path: '' as Asset,
    PencilFill: '' as Asset,
    PencilLine: '' as Asset,
    PencilSquare: '' as Asset,
    People: '' as Asset,
    PeopleFill: '' as Asset,
    PeopleGroup: '' as Asset,
    Person: '' as Asset,
    PersonCircle: '' as Asset,
    PauseFill: '' as Asset,
    PersonCross: '' as Asset,
    PersonPlus: '' as Asset,
    PersonRefresh: '' as Asset,
    PersonSearch: '' as Asset,
    PhonePlus: '' as Asset,
    PlayFill: '' as Asset,
    Plus: '' as Asset,
    PlusCircle: '' as Asset,
    PushPin: '' as Asset,
    PushPinFill: '' as Asset,
    QuestionCircle: '' as Asset,
    QuestionCircleSmallFill: '' as Asset,
    Receipt: '' as Asset,
    Rectangle: '' as Asset,
    ScreenShare: '' as Asset,
    ScreenShareStop: '' as Asset,
    Scribble: '' as Asset,
    Search: '' as Asset,
    Separator: '' as Asset,
    ShieldHalf: '' as Asset,
    Shuffle: '' as Asset,
    Signpost: '' as Asset,
    Sliders: '' as Asset,
    SlidersHorizontal: '' as Asset,
    Smiley: '' as Asset,
    SmileyPlus: '' as Asset,
    Sparkle: '' as Asset,
    SquareFill: '' as Asset,
    Star: '' as Asset,
    StarFill: '' as Asset,
    Steps: '' as Asset,
    Sun: '' as Asset,
    Table: '' as Asset,
    TableCells: '' as Asset,
    Tag: '' as Asset,
    Tags: '' as Asset,
    TextAa: '' as Asset,
    TextAaSquare: '' as Asset,
    TextAlignLeft: '' as Asset,
    TextIndent: '' as Asset,
    TextLines: '' as Asset,
    TextLinesSquare: '' as Asset,
    TextOutdent: '' as Asset,
    TextT: '' as Asset,
    Translate: '' as Asset,
    Trash: '' as Asset,
    Tray: '' as Asset,
    TreeNodes: '' as Asset,
    Wifi: '' as Asset,
    WindowText: '' as Asset,
    Windows: '' as Asset
  },
  string: {
    EditBoxPlaceholder: '' as IntlString,
    Ok: '' as IntlString,
    Cancel: '' as IntlString,
    Save: '' as IntlString,
    Publish: '' as IntlString,
    SaveDraft: '' as IntlString,
    MinutesAgo: '' as IntlString,
    HoursAgo: '' as IntlString,
    DaysAgo: '' as IntlString,
    MonthsAgo: '' as IntlString,
    YearsAgo: '' as IntlString,
    Minutes: '' as IntlString,
    Hours: '' as IntlString,
    Days: '' as IntlString,
    Weeks: '' as IntlString,
    Months: '' as IntlString,
    Years: '' as IntlString,
    Before: '' as IntlString,
    After: '' as IntlString,
    MinutesShort: '' as IntlString,
    HoursShort: '' as IntlString,
    DaysShort: '' as IntlString,
    ShowMore: '' as IntlString,
    MoreOptions: '' as IntlString,
    Add: '' as IntlString,
    ShowLess: '' as IntlString,
    Search: '' as IntlString,
    Settings: '' as IntlString,
    SearchDots: '' as IntlString,
    SearchResults: '' as IntlString,
    Suggested: '' as IntlString,
    TimeTooltip: '' as IntlString,
    SelectDate: '' as IntlString,
    SelectTime: '' as IntlString,
    None: '' as IntlString,
    NotSelected: '' as IntlString,
    Today: '' as IntlString,
    TodayDate: '' as IntlString,
    Yesterday: '' as IntlString,
    ThisWeek: '' as IntlString,
    ThisMonth: '' as IntlString,
    ThisYear: '' as IntlString,
    NoDate: '' as IntlString,
    StartDate: '' as IntlString,
    EndDate: '' as IntlString,
    TargetDate: '' as IntlString,
    Overdue: '' as IntlString,
    DueDate: '' as IntlString,
    AddDueDate: '' as IntlString,
    SetDueDate: '' as IntlString,
    EditDueDate: '' as IntlString,
    SaveDueDate: '' as IntlString,
    NeedsToBeCompletedByThisDate: '' as IntlString,
    English: '' as IntlString,
    Russian: '' as IntlString,
    Spanish: '' as IntlString,
    Portuguese: '' as IntlString,
    Chinese: '' as IntlString,
    French: '' as IntlString,
    Italian: '' as IntlString,
    Czech: '' as IntlString,
    German: '' as IntlString,
    Japanese: '' as IntlString,
    Turkish: '' as IntlString,
    PortugueseBrazil: '' as IntlString,
    MinutesBefore: '' as IntlString,
    HoursBefore: '' as IntlString,
    DaysBefore: '' as IntlString,
    WeeksBefore: '' as IntlString,
    MonthsBefore: '' as IntlString,
    MinutesAfter: '' as IntlString,
    HoursAfter: '' as IntlString,
    DaysAfter: '' as IntlString,
    WeeksAfter: '' as IntlString,
    MonthsAfter: '' as IntlString,
    NoActionsDefined: '' as IntlString,
    Incoming: '' as IntlString,
    HoursLabel: '' as IntlString,
    Back: '' as IntlString,
    Next: '' as IntlString,
    DropdownDefaultLabel: '' as IntlString,
    DD: '' as IntlString,
    MM: '' as IntlString,
    YYYY: '' as IntlString,
    HH: '' as IntlString,
    DueDatePopupTitle: '' as IntlString,
    DueDatePopupOverdueTitle: '' as IntlString,
    DueDatePopupDescription: '' as IntlString,
    DueDatePopupOverdueDescription: '' as IntlString,

    SmileysAndPeople: '' as IntlString,
    Components: '' as IntlString,
    AnimalsAndNature: '' as IntlString,
    FoodAndDrink: '' as IntlString,
    TravelAndPlaces: '' as IntlString,
    Activities: '' as IntlString,
    Objects: '' as IntlString,
    Symbols: '' as IntlString,
    Flags: '' as IntlString,
    FrequentlyUsed: '' as IntlString,
    GettingWorkDone: '' as IntlString,
    DefaultSkinTone: '' as IntlString,
    NoTone: '' as IntlString,
    Light: '' as IntlString,
    MediumLight: '' as IntlString,
    Medium: '' as IntlString,
    MediumDark: '' as IntlString,
    Dark: '' as IntlString,
    Remove: '' as IntlString,
    Breadcrumbs: '' as IntlString,
    RemoveItem: '' as IntlString,
    NewActivity: '' as IntlString,
    Loading: '' as IntlString,
    Increase: '' as IntlString,
    Decrease: '' as IntlString,
    CodeDigit: '' as IntlString,
    Close: '' as IntlString,
    Reset: '' as IntlString,
    PreviousMonth: '' as IntlString,
    NextMonth: '' as IntlString,
    ShowNavigator: '' as IntlString,
    HideNavigator: '' as IntlString,
    NoResults: '' as IntlString,
    MoreCount: '' as IntlString,
    Spacious: '' as IntlString,
    Compact: '' as IntlString,
    ThemeLight: '' as IntlString,
    ThemeDark: '' as IntlString,
    ThemeSystem: '' as IntlString,
    NoTimeZonesFound: '' as IntlString,
    Selected: '' as IntlString,
    Submit: '' as IntlString,
    NextStep: '' as IntlString,
    TypeHere: '' as IntlString,

    NormalSize: '' as IntlString,
    FullSize: '' as IntlString,
    UseMaxWidth: '' as IntlString,
    CenteredWidth: '' as IntlString,
    FullWidth: '' as IntlString,
    Sidebar: '' as IntlString,
    Properties: '' as IntlString,
    FontSize: '' as IntlString,
    Language: '' as IntlString,
    DaysWOValue: '' as IntlString,
    WeeksWOValue: '' as IntlString,
    MonthsWOValue: '' as IntlString,

    Filter: '' as IntlString,
    Clear: '' as IntlString,
    ClearFilters: '' as IntlString,
    FilterBy: '' as IntlString,
    ClearFilter: '' as IntlString,
    Completed: '' as IntlString,

    ReadOnlyModeWarning: '' as IntlString,

    EmojiStyle: '' as IntlString,
    EmojiSystem: '' as IntlString,
    EmojiNoto: '' as IntlString,
    AccentColor: '' as IntlString,
    Connection: '' as IntlString,
    Connected: '' as IntlString,
    Reconnecting: '' as IntlString,
    WorkspaceLimitsExhausted: '' as IntlString,
    RateLimit: '' as IntlString,
    RateLimitValue: '' as IntlString,
    RateLimitUsage: '' as IntlString,
    Sent: '' as IntlString,
    Received: '' as IntlString,
    TrafficValue: '' as IntlString,
    Latency: '' as IntlString,
    LatencyValue: '' as IntlString,
    StatusError: '' as IntlString,
    StatusWarning: '' as IntlString,
    StatusInfo: '' as IntlString,
    Download: '' as IntlString,
    PreviewUnavailable: '' as IntlString,
    PreviewFailed: '' as IntlString,
    Play: '' as IntlString,
    Pause: '' as IntlString,
    PlaybackPosition: '' as IntlString,
    PlaybackSpeed: '' as IntlString,
    LinkPreviewUnavailable: '' as IntlString,
    UploadProgress: '' as IntlString,
    UploadFailed: '' as IntlString,
    Retry: '' as IntlString,
    VoiceStarting: '' as IntlString,
    VoiceDiscard: '' as IntlString,
    VoiceAttach: '' as IntlString
  }
})

export default ui
