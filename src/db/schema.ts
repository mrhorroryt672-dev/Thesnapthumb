import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface ChapterItem {
  id: string;
  time: string;
  label: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  passwordHash: text('password_hash'),
  displayName: text('display_name').default('').notNull(),
  avatarUrl: text('avatar_url').default('').notNull(),
  channelHandle: text('channel_handle').default('').notNull(),
  saveHistory: boolean('save_history').default(true).notNull(),
  confirmClear: boolean('confirm_clear').default(true).notNull(),
  themePref: text('theme_pref').default('dark').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userSessions = pgTable('user_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const savedThumbnails = pgTable('saved_thumbnails', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  videoId: text('video_id').notNull(),
  videoUrl: text('video_url').notNull(),
  title: text('title').notNull(),
  authorName: text('author_name').default('').notNull(),
  resolution: text('resolution').notNull(),
  thumbnailUrl: text('thumbnail_url').notNull(),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const lookupHistory = pgTable('lookup_history', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  videoId: text('video_id').notNull(),
  title: text('title').default('YouTube thumbnail').notNull(),
  authorName: text('author_name').default('').notNull(),
  lookedUpAt: timestamp('looked_up_at').defaultNow().notNull(),
});

export const mediaPresets = pgTable('media_presets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  toolType: text('tool_type').notNull(),
  configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chapterTemplates = pgTable('chapter_templates', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  videoTitle: text('video_title').default('').notNull(),
  descriptionIntro: text('description_intro').default('').notNull(),
  tagsCsv: text('tags_csv').default('').notNull(),
  chaptersJson: jsonb('chapters_json').$type<ChapterItem[]>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const uploadChecklists = pgTable('upload_checklists', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  videoTopic: text('video_topic').notNull(),
  hookIdea: text('hook_idea').default('').notNull(),
  targetPublishDate: text('target_publish_date').default('').notNull(),
  checksJson: jsonb('checks_json').$type<Record<string, boolean>>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  toolName: text('tool_name').notNull(),
  summary: text('summary').notNull(),
  inputBytes: integer('input_bytes').default(0).notNull(),
  outputBytes: integer('output_bytes').default(0).notNull(),
  itemCount: integer('item_count').default(1).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const trackedChannels = pgTable('tracked_channels', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  channelId: text('channel_id').notNull(),
  channelHandle: text('channel_handle').default('').notNull(),
  channelName: text('channel_name').notNull(),
  channelUrl: text('channel_url').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const thumbnailAbTests = pgTable('thumbnail_ab_tests', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  videoTitle: text('video_title').notNull(),
  durationLabel: text('duration_label').default('12:34').notNull(),
  variantALabel: text('variant_a_label').default('Concept A').notNull(),
  variantAUrl: text('variant_a_url').notNull(),
  variantBLabel: text('variant_b_label').default('Concept B').notNull(),
  variantBUrl: text('variant_b_url').notNull(),
  winner: text('winner').default('undecided').notNull(),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pipelineItems = pgTable('pipeline_items', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  stage: text('stage').default('idea').notNull(),
  hookText: text('hook_text').default('').notNull(),
  targetDate: text('target_date').default('').notNull(),
  notes: text('notes').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sharedKits = pgTable('shared_kits', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').default('').notNull(),
  videoId: text('video_id').default('').notNull(),
  thumbnailUrl: text('thumbnail_url').default('').notNull(),
  tagsCsv: text('tags_csv').default('').notNull(),
  chaptersText: text('chapters_text').default('').notNull(),
  notes: text('notes').default('').notNull(),
  viewsCount: integer('views_count').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  subject: text('subject').default('').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const siteReviews = pgTable('site_reviews', {
  id: serial('id').primaryKey(),
  reviewerName: text('reviewer_name').notNull(),
  roleOrFeature: text('role_or_feature').default('').notNull(),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  userSessions: many(userSessions),
  savedThumbnails: many(savedThumbnails),
  lookupHistory: many(lookupHistory),
  mediaPresets: many(mediaPresets),
  chapterTemplates: many(chapterTemplates),
  uploadChecklists: many(uploadChecklists),
  activityLogs: many(activityLogs),
  trackedChannels: many(trackedChannels),
  thumbnailAbTests: many(thumbnailAbTests),
  pipelineItems: many(pipelineItems),
  sharedKits: many(sharedKits),
}));

export const userSessionsRelations = relations(userSessions, ({ one }) => ({
  user: one(users, {
    fields: [userSessions.userId],
    references: [users.id],
  }),
}));

export const savedThumbnailsRelations = relations(savedThumbnails, ({ one }) => ({
  user: one(users, {
    fields: [savedThumbnails.userId],
    references: [users.id],
  }),
}));

export const lookupHistoryRelations = relations(lookupHistory, ({ one }) => ({
  user: one(users, {
    fields: [lookupHistory.userId],
    references: [users.id],
  }),
}));

export const mediaPresetsRelations = relations(mediaPresets, ({ one }) => ({
  user: one(users, {
    fields: [mediaPresets.userId],
    references: [users.id],
  }),
}));

export const chapterTemplatesRelations = relations(chapterTemplates, ({ one }) => ({
  user: one(users, {
    fields: [chapterTemplates.userId],
    references: [users.id],
  }),
}));

export const uploadChecklistsRelations = relations(uploadChecklists, ({ one }) => ({
  user: one(users, {
    fields: [uploadChecklists.userId],
    references: [users.id],
  }),
}));

export const activityLogsRelations = relations(activityLogs, ({ one }) => ({
  user: one(users, {
    fields: [activityLogs.userId],
    references: [users.id],
  }),
}));

export const trackedChannelsRelations = relations(trackedChannels, ({ one }) => ({
  user: one(users, {
    fields: [trackedChannels.userId],
    references: [users.id],
  }),
}));

export const thumbnailAbTestsRelations = relations(thumbnailAbTests, ({ one }) => ({
  user: one(users, {
    fields: [thumbnailAbTests.userId],
    references: [users.id],
  }),
}));

export const pipelineItemsRelations = relations(pipelineItems, ({ one }) => ({
  user: one(users, {
    fields: [pipelineItems.userId],
    references: [users.id],
  }),
}));

export const sharedKitsRelations = relations(sharedKits, ({ one }) => ({
  user: one(users, {
    fields: [sharedKits.userId],
    references: [users.id],
  }),
}));
