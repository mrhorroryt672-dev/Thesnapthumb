export type PageId =
  | 'home'
  | 'bot'
  | 'inspect'
  | 'saved'
  | 'tools'
  | 'discover'
  | 'history'
  | 'profile'
  | 'settings'
  | 'guide'
  | 'about'
  | 'privacy'
  | 'terms'
  | 'dmca'
  | 'contact'
  | 'login';

export type SavedSubTab = 'thumbnails' | 'activity';
export type ToolsSubTab =
  | 'bulk'
  | 'synergy'
  | 'pdf'
  | 'zip'
  | 'compress'
  | 'filesize'
  | 'resize'
  | 'qrcode'
  | 'safezone'
  | 'quickid';

export interface CreatorUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  channelHandle: string;
  saveHistory: boolean;
  confirmClear: boolean;
  themePref: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceStats {
  totalInputBytes: number;
  totalOutputBytes: number;
  totalBytesSaved: number;
  totalItemsProcessed: number;
  totalRuns: number;
  savedThumbnailsCount: number;
  historyCount: number;
  presetsCount: number;
  draftsCount: number;
  checklistsCount: number;
}

export interface PlanUsage {
  plan: 'free';
  aiScansUsed: number;
  aiScansLimit: number;
  aiScansRemaining: number;
  arenaToolsUsed: number;
  arenaToolsLimit: number;
  arenaToolsRemaining: number;
  aiResetAt: string;
  libraryBytesUsed: number;
  libraryBytesLimit: number;
  maxImageBytes: number;
  maxImageDimension: number;
  bulkMaxBatch: number;
  historyRetentionDays: number;
}

export interface ThumbnailVariant {
  key: string;
  label: string;
  width: number;
  height: number;
  available: boolean;
  sizeBytes: number;
  directUrl: string;
  proxyUrl: string;
}

export interface InspectedThumbnail {
  videoId: string;
  canonicalUrl: string;
  title: string;
  authorName: string;
  variants: ThumbnailVariant[];
}

export interface LiveFeedVideo {
  videoId: string;
  title: string;
  channelName: string;
  channelId: string;
  publishedText: string;
  lengthText: string;
  viewCountText: string;
  isLive: boolean;
  thumbnailUrl: string;
}

export interface HiddenVideoDetails {
  videoId: string;
  canonicalUrl: string;
  title: string;
  channelName: string;
  channelId: string;
  channelUrl: string;
  category: string;
  publishDate: string;
  publishedText: string;
  lengthSeconds: number;
  viewCount: string;
  viewCountText: string;
  isLiveContent: boolean;
  isLiveNow: boolean;
  isFamilySafe: boolean;
  keywords: string[];
  hashtags: string[];
  tagsSource: 'tags' | 'hashtags' | 'none';
  shortDescription: string;
  variants: ThumbnailVariant[];
}

export interface SavedThumbnailRow {
  id: number;
  videoId: string;
  videoUrl: string;
  title: string;
  authorName: string;
  resolution: string;
  thumbnailUrl: string;
  notes: string;
  createdAt: string;
}

export interface LookupHistoryRow {
  id?: number;
  videoId: string;
  title: string;
  authorName: string;
  lookedUpAt: string;
}

export interface MediaPresetRow {
  id: number;
  name: string;
  toolType: string;
  configJson: Record<string, unknown>;
  createdAt: string;
}

export interface ChapterItem {
  id: string;
  time: string;
  label: string;
}

export interface ChapterTemplateRow {
  id: number;
  title: string;
  videoTitle: string;
  descriptionIntro: string;
  tagsCsv: string;
  chaptersJson: ChapterItem[];
  updatedAt: string;
  createdAt: string;
}

export interface UploadChecklistRow {
  id: number;
  videoTopic: string;
  hookIdea: string;
  targetPublishDate: string;
  checksJson: Record<string, boolean>;
  updatedAt: string;
  createdAt: string;
}

export interface ActivityLogRow {
  id: number;
  toolName: string;
  summary: string;
  inputBytes: number;
  outputBytes: number;
  itemCount: number;
  createdAt: string;
}

export interface TrackedChannelRow {
  id: number;
  channelId: string;
  channelHandle: string;
  channelName: string;
  channelUrl: string;
  createdAt: string;
}

export interface ChannelRssVideo {
  videoId: string;
  title: string;
  publishedAt: string;
  views: string;
  thumbnailUrl: string;
}

export interface ThumbnailAbTestRow {
  id: number;
  title: string;
  videoTitle: string;
  durationLabel: string;
  variantALabel: string;
  variantAUrl: string;
  variantBLabel: string;
  variantBUrl: string;
  winner: 'A' | 'B' | 'undecided' | string;
  notes: string;
  createdAt: string;
}

export type PipelineStage =
  | 'idea'
  | 'scripting'
  | 'thumbnail_ready'
  | 'scheduled'
  | 'published';

export interface PipelineItemRow {
  id: number;
  title: string;
  stage: PipelineStage | string;
  hookText: string;
  targetDate: string;
  notes: string;
  updatedAt: string;
  createdAt: string;
}

export interface SharedKitRow {
  id: number;
  slug: string;
  title: string;
  description: string;
  videoId: string;
  thumbnailUrl: string;
  tagsCsv: string;
  chaptersText: string;
  notes: string;
  viewsCount: number;
  createdAt: string;
}

export type ImageOutputFormat = 'image/webp' | 'image/jpeg' | 'image/png';
export type ResizeFitMode = 'cover' | 'contain' | 'stretch';

export interface HandoffImageAsset {
  name: string;
  url: string;
  file?: File;
}

export interface SiteReviewRow {
  id: number;
  reviewerName: string;
  roleOrFeature: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface SiteReviewsSummary {
  items: SiteReviewRow[];
  totalCount: number;
  averageRating: number;
}
