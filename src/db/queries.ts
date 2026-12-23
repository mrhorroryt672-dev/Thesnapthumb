import { and, desc, eq, gt, gte, inArray, lt, sql } from 'drizzle-orm';
import { FREE_PLAN_LIMITS } from '../config/planLimits.ts';
import { db } from './index.ts';
import {
  activityLogs,
  chapterTemplates,
  contactMessages,
  lookupHistory,
  mediaPresets,
  pipelineItems,
  savedThumbnails,
  sharedKits,
  siteReviews,
  thumbnailAbTests,
  trackedChannels,
  uploadChecklists,
  userSessions,
  users,
  type ChapterItem,
} from './schema.ts';

export function sanitizeUser<T extends { passwordHash?: string | null }>(
  user: T,
): Omit<T, 'passwordHash'> {
  const { passwordHash: _omitted, ...safeUser } = user;
  return safeUser;
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string;
  avatarUrl?: string;
}) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: params.displayName ?? '',
        avatarUrl: params.avatarUrl ?? '',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          ...(params.avatarUrl
            ? {
                avatarUrl: sql`CASE WHEN ${users.avatarUrl} = '' THEN ${params.avatarUrl} ELSE ${users.avatarUrl} END`,
              }
            : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    return sanitizeUser(result[0]);
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to sync creator profile. Please try again.', { cause: error });
  }
}

export async function findUserByEmailCaseInsensitive(email: string) {
  const normalized = email.trim().toLowerCase();
  const rows = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalized}`)
    .limit(1);
  return rows[0] ?? null;
}

export async function createPasswordUser(params: {
  uid: string;
  email: string;
  displayName: string;
  passwordHash: string;
}) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: params.displayName,
        passwordHash: params.passwordHash,
      })
      .returning();
    return sanitizeUser(result[0]);
  } catch (error) {
    console.error('Failed to create password user:', error);
    throw new Error('Failed to create account. Please try again.', { cause: error });
  }
}

export async function createUserSession(params: {
  userId: number;
  tokenHash: string;
  expiresAt: Date;
}) {
  await db.insert(userSessions).values(params);
}

export async function findActiveUserBySessionHash(tokenHash: string) {
  const now = new Date();
  const rows = await db
    .select({ user: users })
    .from(userSessions)
    .innerJoin(users, eq(userSessions.userId, users.id))
    .where(and(eq(userSessions.tokenHash, tokenHash), gt(userSessions.expiresAt, now)))
    .limit(1);
  return rows[0]?.user ? sanitizeUser(rows[0].user) : null;
}

export async function deleteUserSessionByHash(tokenHash: string) {
  await db.delete(userSessions).where(eq(userSessions.tokenHash, tokenHash));
}

export async function updateUserProfile(
  userId: number,
  data: {
    displayName?: string;
    channelHandle?: string;
    avatarUrl?: string;
    saveHistory?: boolean;
    confirmClear?: boolean;
    themePref?: string;
  },
) {
  try {
    const result = await db
      .update(users)
      .set({
        ...(typeof data.displayName === 'string' ? { displayName: data.displayName } : {}),
        ...(typeof data.channelHandle === 'string' ? { channelHandle: data.channelHandle } : {}),
        ...(typeof data.avatarUrl === 'string' ? { avatarUrl: data.avatarUrl } : {}),
        ...(typeof data.saveHistory === 'boolean' ? { saveHistory: data.saveHistory } : {}),
        ...(typeof data.confirmClear === 'boolean' ? { confirmClear: data.confirmClear } : {}),
        ...(typeof data.themePref === 'string' ? { themePref: data.themePref } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return sanitizeUser(result[0]);
  } catch (error) {
    console.error('Failed to update user profile:', error);
    throw new Error('Failed to update profile.', { cause: error });
  }
}

export async function getUserWorkspaceStats(userId: number) {
  try {
    const [activityAgg] = await db
      .select({
        totalInputBytes: sql<number>`coalesce(sum(${activityLogs.inputBytes}), 0)::bigint`,
        totalOutputBytes: sql<number>`coalesce(sum(${activityLogs.outputBytes}), 0)::bigint`,
        totalItems: sql<number>`coalesce(sum(${activityLogs.itemCount}), 0)::int`,
        totalRuns: sql<number>`count(*)::int`,
      })
      .from(activityLogs)
      .where(eq(activityLogs.userId, userId));

    const [thumbAgg] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(savedThumbnails)
      .where(eq(savedThumbnails.userId, userId));

    const historyCutoff = new Date(
      Date.now() - FREE_PLAN_LIMITS.historyRetentionDays * 24 * 60 * 60 * 1000,
    );
    const [historyAgg] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(lookupHistory)
      .where(and(eq(lookupHistory.userId, userId), gte(lookupHistory.lookedUpAt, historyCutoff)));

    const [presetAgg] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(mediaPresets)
      .where(eq(mediaPresets.userId, userId));

    const [draftAgg] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(chapterTemplates)
      .where(eq(chapterTemplates.userId, userId));

    const [checklistAgg] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(uploadChecklists)
      .where(eq(uploadChecklists.userId, userId));

    const totalIn = Number(activityAgg?.totalInputBytes ?? 0);
    const totalOut = Number(activityAgg?.totalOutputBytes ?? 0);

    return {
      totalInputBytes: totalIn,
      totalOutputBytes: totalOut,
      totalBytesSaved: Math.max(0, totalIn - totalOut),
      totalItemsProcessed: Number(activityAgg?.totalItems ?? 0),
      totalRuns: Number(activityAgg?.totalRuns ?? 0),
      savedThumbnailsCount: Number(thumbAgg?.count ?? 0),
      historyCount: Number(historyAgg?.count ?? 0),
      presetsCount: Number(presetAgg?.count ?? 0),
      draftsCount: Number(draftAgg?.count ?? 0),
      checklistsCount: Number(checklistAgg?.count ?? 0),
    };
  } catch (error) {
    console.error('Failed to fetch workspace stats:', error);
    throw new Error('Failed to load workspace statistics.', { cause: error });
  }
}

export async function getDailyToolUsageCount(
  userId: number,
  toolName: string,
): Promise<number> {
  try {
    const now = new Date();
    const startOfUtcDay = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
    );
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(activityLogs)
      .where(
        and(
          eq(activityLogs.userId, userId),
          eq(activityLogs.toolName, toolName),
          gte(activityLogs.createdAt, startOfUtcDay),
        ),
      );
    return Number(row?.count ?? 0);
  } catch (error) {
    console.error(`Failed to count daily usage for ${toolName}:`, error);
    throw new Error('Failed to check daily Free Plan quota.', { cause: error });
  }
}

export async function getDailyAiScanCount(userId: number): Promise<number> {
  return getDailyToolUsageCount(userId, 'gemini_bot_chat');
}

export async function getDailyArenaStudioCount(userId: number): Promise<number> {
  try {
    const now = new Date();
    const startOfUtcDay = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
    );
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(activityLogs)
      .where(
        and(
          eq(activityLogs.userId, userId),
          inArray(activityLogs.toolName, ['arena_title_synergy']),
          gte(activityLogs.createdAt, startOfUtcDay),
        ),
      );
    return Number(row?.count ?? 0);
  } catch (error) {
    console.error('Failed to count daily Arena Studio usage:', error);
    throw new Error('Failed to check daily Arena AI quota.', { cause: error });
  }
}

export async function getUserLibraryStorageBytes(userId: number): Promise<number> {
  try {
    const [thumbBytes] = await db
      .select({
        bytes: sql<number>`coalesce(sum(octet_length(${savedThumbnails.title}) + octet_length(${savedThumbnails.authorName}) + octet_length(${savedThumbnails.videoUrl}) + octet_length(${savedThumbnails.thumbnailUrl}) + octet_length(${savedThumbnails.notes})), 0)::bigint`,
      })
      .from(savedThumbnails)
      .where(eq(savedThumbnails.userId, userId));

    const [abBytes] = await db
      .select({
        bytes: sql<number>`coalesce(sum(octet_length(${thumbnailAbTests.title}) + octet_length(${thumbnailAbTests.videoTitle}) + octet_length(${thumbnailAbTests.variantAUrl}) + octet_length(${thumbnailAbTests.variantBUrl}) + octet_length(${thumbnailAbTests.notes})), 0)::bigint`,
      })
      .from(thumbnailAbTests)
      .where(eq(thumbnailAbTests.userId, userId));

    const [kitBytes] = await db
      .select({
        bytes: sql<number>`coalesce(sum(octet_length(${sharedKits.title}) + octet_length(${sharedKits.description}) + octet_length(${sharedKits.thumbnailUrl}) + octet_length(${sharedKits.tagsCsv}) + octet_length(${sharedKits.chaptersText}) + octet_length(${sharedKits.notes})), 0)::bigint`,
      })
      .from(sharedKits)
      .where(eq(sharedKits.userId, userId));

    const [presetBytes] = await db
      .select({
        bytes: sql<number>`coalesce(sum(octet_length(${mediaPresets.name}) + octet_length(${mediaPresets.configJson}::text)), 0)::bigint`,
      })
      .from(mediaPresets)
      .where(eq(mediaPresets.userId, userId));

    const [draftBytes] = await db
      .select({
        bytes: sql<number>`coalesce(sum(octet_length(${chapterTemplates.title}) + octet_length(${chapterTemplates.videoTitle}) + octet_length(${chapterTemplates.descriptionIntro}) + octet_length(${chapterTemplates.tagsCsv}) + octet_length(${chapterTemplates.chaptersJson}::text)), 0)::bigint`,
      })
      .from(chapterTemplates)
      .where(eq(chapterTemplates.userId, userId));

    const [userAvatarBytes] = await db
      .select({
        bytes: sql<number>`coalesce(octet_length(${users.avatarUrl}), 0)::bigint`,
      })
      .from(users)
      .where(eq(users.id, userId));

    return (
      Number(thumbBytes?.bytes ?? 0) +
      Number(abBytes?.bytes ?? 0) +
      Number(kitBytes?.bytes ?? 0) +
      Number(presetBytes?.bytes ?? 0) +
      Number(draftBytes?.bytes ?? 0) +
      Number(userAvatarBytes?.bytes ?? 0)
    );
  } catch (error) {
    console.error('Failed to estimate library storage:', error);
    throw new Error('Failed to check Saved Library storage usage.', { cause: error });
  }
}

function getHistoryRetentionCutoff(): Date {
  return new Date(Date.now() - FREE_PLAN_LIMITS.historyRetentionDays * 24 * 60 * 60 * 1000);
}

export async function listLookupHistory(userId: number) {
  try {
    const cutoff = getHistoryRetentionCutoff();
    await db
      .delete(lookupHistory)
      .where(and(eq(lookupHistory.userId, userId), lt(lookupHistory.lookedUpAt, cutoff)))
      .catch(() => {});

    return await db
      .select()
      .from(lookupHistory)
      .where(and(eq(lookupHistory.userId, userId), gte(lookupHistory.lookedUpAt, cutoff)))
      .orderBy(desc(lookupHistory.lookedUpAt))
      .limit(50);
  } catch (error) {
    console.error('Failed to list lookup history:', error);
    throw new Error('Failed to load lookup history.', { cause: error });
  }
}

export async function recordLookupHistory(
  userId: number,
  input: { videoId: string; title: string; authorName: string },
) {
  try {
    const cutoff = getHistoryRetentionCutoff();
    await db
      .delete(lookupHistory)
      .where(and(eq(lookupHistory.userId, userId), lt(lookupHistory.lookedUpAt, cutoff)))
      .catch(() => {});

    await db
      .delete(lookupHistory)
      .where(and(eq(lookupHistory.userId, userId), eq(lookupHistory.videoId, input.videoId)));

    const result = await db
      .insert(lookupHistory)
      .values({
        userId,
        videoId: input.videoId,
        title: input.title,
        authorName: input.authorName,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to save lookup history:', error);
    throw new Error('Failed to record lookup history.', { cause: error });
  }
}

export async function deleteLookupHistoryItem(userId: number, id: number) {
  try {
    const result = await db
      .delete(lookupHistory)
      .where(and(eq(lookupHistory.id, id), eq(lookupHistory.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to delete lookup history item:', error);
    throw new Error('Failed to remove history item.', { cause: error });
  }
}

export async function clearLookupHistory(userId: number) {
  try {
    await db.delete(lookupHistory).where(eq(lookupHistory.userId, userId));
  } catch (error) {
    console.error('Failed to clear lookup history:', error);
    throw new Error('Failed to clear lookup history.', { cause: error });
  }
}

export async function listSavedThumbnails(userId: number) {
  try {
    return await db
      .select()
      .from(savedThumbnails)
      .where(eq(savedThumbnails.userId, userId))
      .orderBy(desc(savedThumbnails.createdAt))
      .limit(50);
  } catch (error) {
    console.error('Failed to list saved thumbnails:', error);
    throw new Error('Failed to load saved thumbnails.', { cause: error });
  }
}

export async function createSavedThumbnail(
  userId: number,
  input: {
    videoId: string;
    videoUrl: string;
    title: string;
    authorName: string;
    resolution: string;
    thumbnailUrl: string;
    notes: string;
  },
) {
  try {
    const result = await db
      .insert(savedThumbnails)
      .values({
        userId,
        ...input,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to save thumbnail:', error);
    throw new Error('Failed to save thumbnail to library.', { cause: error });
  }
}

export async function deleteSavedThumbnail(userId: number, id: number) {
  try {
    const result = await db
      .delete(savedThumbnails)
      .where(and(eq(savedThumbnails.id, id), eq(savedThumbnails.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to delete saved thumbnail:', error);
    throw new Error('Failed to delete thumbnail.', { cause: error });
  }
}

export async function listMediaPresets(userId: number) {
  try {
    return await db
      .select()
      .from(mediaPresets)
      .where(eq(mediaPresets.userId, userId))
      .orderBy(desc(mediaPresets.createdAt))
      .limit(50);
  } catch (error) {
    console.error('Failed to list presets:', error);
    throw new Error('Failed to load presets.', { cause: error });
  }
}

export async function createMediaPreset(
  userId: number,
  input: { name: string; toolType: string; configJson: Record<string, unknown> },
) {
  try {
    const result = await db
      .insert(mediaPresets)
      .values({
        userId,
        name: input.name,
        toolType: input.toolType,
        configJson: input.configJson,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to create preset:', error);
    throw new Error('Failed to save preset.', { cause: error });
  }
}

export async function deleteMediaPreset(userId: number, id: number) {
  try {
    const result = await db
      .delete(mediaPresets)
      .where(and(eq(mediaPresets.id, id), eq(mediaPresets.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to delete preset:', error);
    throw new Error('Failed to delete preset.', { cause: error });
  }
}

export async function listChapterTemplates(userId: number) {
  try {
    return await db
      .select()
      .from(chapterTemplates)
      .where(eq(chapterTemplates.userId, userId))
      .orderBy(desc(chapterTemplates.updatedAt))
      .limit(40);
  } catch (error) {
    console.error('Failed to list chapter templates:', error);
    throw new Error('Failed to load saved video drafts.', { cause: error });
  }
}

export async function createChapterTemplate(
  userId: number,
  input: {
    title: string;
    videoTitle: string;
    descriptionIntro: string;
    tagsCsv: string;
    chaptersJson: ChapterItem[];
  },
) {
  try {
    const result = await db
      .insert(chapterTemplates)
      .values({
        userId,
        ...input,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to save chapter template:', error);
    throw new Error('Failed to save video draft.', { cause: error });
  }
}

export async function updateChapterTemplate(
  userId: number,
  id: number,
  input: {
    title: string;
    videoTitle: string;
    descriptionIntro: string;
    tagsCsv: string;
    chaptersJson: ChapterItem[];
  },
) {
  try {
    const result = await db
      .update(chapterTemplates)
      .set({
        ...input,
        updatedAt: new Date(),
      })
      .where(and(eq(chapterTemplates.id, id), eq(chapterTemplates.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to update chapter template:', error);
    throw new Error('Failed to update video draft.', { cause: error });
  }
}

export async function deleteChapterTemplate(userId: number, id: number) {
  try {
    const result = await db
      .delete(chapterTemplates)
      .where(and(eq(chapterTemplates.id, id), eq(chapterTemplates.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to delete chapter template:', error);
    throw new Error('Failed to delete video draft.', { cause: error });
  }
}

export async function listUploadChecklists(userId: number) {
  try {
    return await db
      .select()
      .from(uploadChecklists)
      .where(eq(uploadChecklists.userId, userId))
      .orderBy(desc(uploadChecklists.updatedAt))
      .limit(40);
  } catch (error) {
    console.error('Failed to list upload checklists:', error);
    throw new Error('Failed to load upload checklists.', { cause: error });
  }
}

export async function createUploadChecklist(
  userId: number,
  input: {
    videoTopic: string;
    hookIdea: string;
    targetPublishDate: string;
    checksJson: Record<string, boolean>;
  },
) {
  try {
    const result = await db
      .insert(uploadChecklists)
      .values({
        userId,
        ...input,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to save upload checklist:', error);
    throw new Error('Failed to save upload checklist.', { cause: error });
  }
}

export async function updateUploadChecklist(
  userId: number,
  id: number,
  input: {
    videoTopic: string;
    hookIdea: string;
    targetPublishDate: string;
    checksJson: Record<string, boolean>;
  },
) {
  try {
    const result = await db
      .update(uploadChecklists)
      .set({
        ...input,
        updatedAt: new Date(),
      })
      .where(and(eq(uploadChecklists.id, id), eq(uploadChecklists.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to update upload checklist:', error);
    throw new Error('Failed to update upload checklist.', { cause: error });
  }
}

export async function deleteUploadChecklist(userId: number, id: number) {
  try {
    const result = await db
      .delete(uploadChecklists)
      .where(and(eq(uploadChecklists.id, id), eq(uploadChecklists.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to delete upload checklist:', error);
    throw new Error('Failed to delete upload checklist.', { cause: error });
  }
}

export async function listActivityLogs(userId: number) {
  try {
    return await db
      .select()
      .from(activityLogs)
      .where(eq(activityLogs.userId, userId))
      .orderBy(desc(activityLogs.createdAt))
      .limit(30);
  } catch (error) {
    console.error('Failed to list activity logs:', error);
    throw new Error('Failed to load activity history.', { cause: error });
  }
}

export async function createActivityLog(
  userId: number,
  input: {
    toolName: string;
    summary: string;
    inputBytes: number;
    outputBytes: number;
    itemCount: number;
  },
) {
  try {
    const result = await db
      .insert(activityLogs)
      .values({
        userId,
        ...input,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to record activity:', error);
    throw new Error('Failed to log activity.', { cause: error });
  }
}

// Tracked Channels (Competitor Watchlist)
export async function listTrackedChannels(userId: number) {
  try {
    return await db
      .select()
      .from(trackedChannels)
      .where(eq(trackedChannels.userId, userId))
      .orderBy(desc(trackedChannels.createdAt))
      .limit(30);
  } catch (error) {
    console.error('Failed to list tracked channels:', error);
    throw new Error('Failed to load tracked channels.', { cause: error });
  }
}

export async function createTrackedChannel(
  userId: number,
  input: {
    channelId: string;
    channelHandle: string;
    channelName: string;
    channelUrl: string;
  },
) {
  try {
    await db
      .delete(trackedChannels)
      .where(
        and(
          eq(trackedChannels.userId, userId),
          eq(trackedChannels.channelId, input.channelId),
        ),
      );

    const result = await db
      .insert(trackedChannels)
      .values({
        userId,
        ...input,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to save tracked channel:', error);
    throw new Error('Failed to track channel.', { cause: error });
  }
}

export async function deleteTrackedChannel(userId: number, id: number) {
  try {
    const result = await db
      .delete(trackedChannels)
      .where(and(eq(trackedChannels.id, id), eq(trackedChannels.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to delete tracked channel:', error);
    throw new Error('Failed to remove channel.', { cause: error });
  }
}

// Thumbnail A/B Tests
export async function listAbTests(userId: number) {
  try {
    return await db
      .select()
      .from(thumbnailAbTests)
      .where(eq(thumbnailAbTests.userId, userId))
      .orderBy(desc(thumbnailAbTests.createdAt))
      .limit(30);
  } catch (error) {
    console.error('Failed to list A/B tests:', error);
    throw new Error('Failed to load thumbnail A/B tests.', { cause: error });
  }
}

export async function createAbTest(
  userId: number,
  input: {
    title: string;
    videoTitle: string;
    durationLabel: string;
    variantALabel: string;
    variantAUrl: string;
    variantBLabel: string;
    variantBUrl: string;
    winner: string;
    notes: string;
  },
) {
  try {
    const result = await db
      .insert(thumbnailAbTests)
      .values({
        userId,
        ...input,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to create A/B test:', error);
    throw new Error('Failed to save thumbnail A/B test.', { cause: error });
  }
}

export async function updateAbTestWinner(userId: number, id: number, winner: string) {
  try {
    const result = await db
      .update(thumbnailAbTests)
      .set({ winner })
      .where(and(eq(thumbnailAbTests.id, id), eq(thumbnailAbTests.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to update A/B test:', error);
    throw new Error('Failed to update A/B winner.', { cause: error });
  }
}

export async function deleteAbTest(userId: number, id: number) {
  try {
    const result = await db
      .delete(thumbnailAbTests)
      .where(and(eq(thumbnailAbTests.id, id), eq(thumbnailAbTests.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to delete A/B test:', error);
    throw new Error('Failed to delete A/B test.', { cause: error });
  }
}

// Creator Upload Pipeline
export async function listPipelineItems(userId: number) {
  try {
    return await db
      .select()
      .from(pipelineItems)
      .where(eq(pipelineItems.userId, userId))
      .orderBy(desc(pipelineItems.updatedAt))
      .limit(50);
  } catch (error) {
    console.error('Failed to list pipeline items:', error);
    throw new Error('Failed to load upload pipeline.', { cause: error });
  }
}

export async function createPipelineItem(
  userId: number,
  input: {
    title: string;
    stage: string;
    hookText: string;
    targetDate: string;
    notes: string;
  },
) {
  try {
    const result = await db
      .insert(pipelineItems)
      .values({
        userId,
        ...input,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to create pipeline item:', error);
    throw new Error('Failed to create pipeline video.', { cause: error });
  }
}

export async function updatePipelineStage(userId: number, id: number, stage: string) {
  try {
    const result = await db
      .update(pipelineItems)
      .set({ stage, updatedAt: new Date() })
      .where(and(eq(pipelineItems.id, id), eq(pipelineItems.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to update pipeline item:', error);
    throw new Error('Failed to move pipeline card.', { cause: error });
  }
}

export async function deletePipelineItem(userId: number, id: number) {
  try {
    const result = await db
      .delete(pipelineItems)
      .where(and(eq(pipelineItems.id, id), eq(pipelineItems.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to delete pipeline item:', error);
    throw new Error('Failed to delete pipeline item.', { cause: error });
  }
}

// Shareable Creator Media Kits
export async function listSharedKits(userId: number) {
  try {
    return await db
      .select()
      .from(sharedKits)
      .where(eq(sharedKits.userId, userId))
      .orderBy(desc(sharedKits.createdAt))
      .limit(30);
  } catch (error) {
    console.error('Failed to list shared kits:', error);
    throw new Error('Failed to load shared creator kits.', { cause: error });
  }
}

export async function createSharedKit(
  userId: number,
  input: {
    slug: string;
    title: string;
    description: string;
    videoId: string;
    thumbnailUrl: string;
    tagsCsv: string;
    chaptersText: string;
    notes: string;
  },
) {
  try {
    const result = await db
      .insert(sharedKits)
      .values({
        userId,
        ...input,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to create shared kit:', error);
    throw new Error('Failed to create shareable creator kit.', { cause: error });
  }
}

export async function getPublicSharedKit(slug: string) {
  try {
    const result = await db
      .update(sharedKits)
      .set({ viewsCount: sql`${sharedKits.viewsCount} + 1` })
      .where(eq(sharedKits.slug, slug))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to load public shared kit:', error);
    throw new Error('Failed to load shared kit.', { cause: error });
  }
}

export async function deleteSharedKit(userId: number, id: number) {
  try {
    const result = await db
      .delete(sharedKits)
      .where(and(eq(sharedKits.id, id), eq(sharedKits.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to delete shared kit:', error);
    throw new Error('Failed to delete shared kit.', { cause: error });
  }
}

// Contact Messages
export async function createContactMessage(input: {
  name: string;
  email: string;
  subject: string;
  message: string;
}) {
  try {
    const result = await db.insert(contactMessages).values(input).returning();
    return result[0];
  } catch (error) {
    console.error('Failed to submit contact message:', error);
    throw new Error('Failed to send message.', { cause: error });
  }
}

// Public Visitor Reviews
export async function listPublicSiteReviews(limit = 40) {
  try {
    const [items, statsRows] = await Promise.all([
      db
        .select({
          id: siteReviews.id,
          reviewerName: siteReviews.reviewerName,
          roleOrFeature: siteReviews.roleOrFeature,
          rating: siteReviews.rating,
          comment: siteReviews.comment,
          createdAt: siteReviews.createdAt,
        })
        .from(siteReviews)
        .orderBy(desc(siteReviews.createdAt))
        .limit(limit),
      db
        .select({
          totalCount: sql<number>`count(*)::int`,
          averageRating: sql<number>`coalesce(round(avg(${siteReviews.rating})::numeric, 1), 0)::float`,
        })
        .from(siteReviews),
    ]);

    return {
      items,
      totalCount: Number(statsRows[0]?.totalCount ?? 0),
      averageRating: Number(statsRows[0]?.averageRating ?? 0),
    };
  } catch (error) {
    console.error('Failed to load visitor reviews:', error);
    throw new Error('Failed to load reviews.', { cause: error });
  }
}

export async function createPublicSiteReview(input: {
  reviewerName: string;
  roleOrFeature: string;
  rating: number;
  comment: string;
}) {
  try {
    const result = await db
      .insert(siteReviews)
      .values(input)
      .returning({
        id: siteReviews.id,
        reviewerName: siteReviews.reviewerName,
        roleOrFeature: siteReviews.roleOrFeature,
        rating: siteReviews.rating,
        comment: siteReviews.comment,
        createdAt: siteReviews.createdAt,
      });
    return result[0];
  } catch (error) {
    console.error('Failed to save visitor review:', error);
    throw new Error('Failed to publish review.', { cause: error });
  }
}
