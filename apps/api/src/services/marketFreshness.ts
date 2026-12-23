import { PrismaClient } from '@prisma/client'
import { Request, Response, NextFunction } from 'express'
import { PolymarketSyncService } from './polymarketSync'

const SYNC_ID = 'polymarket'
const MAX_AGE_MS = 10 * 60 * 1000
const RETRY_AFTER_FAILURE_MS = 60 * 1000

/**
 * Syncs from Polymarket if the last sync is older than maxAgeMs.
 *
 * Serverless functions have no background timer, so requests that need current
 * prices call this instead. The conditional update on SyncState is the lock:
 * only one request, across all instances, can claim a given sync.
 */
export async function syncIfStale(
    prisma: PrismaClient,
    limit: number,
    maxAgeMs: number = MAX_AGE_MS
): Promise<{ ran: boolean; synced: number }> {
    const now = Date.now()

    await prisma.syncState.createMany({
        data: [{ id: SYNC_ID, startedAt: new Date(0) }],
        skipDuplicates: true,
    })
    const claim = await prisma.syncState.updateMany({
        where: { id: SYNC_ID, startedAt: { lte: new Date(now - maxAgeMs) } },
        data: { startedAt: new Date(now) },
    })
    if (claim.count === 0) return { ran: false, synced: 0 }

    const { synced, errors } = await new PolymarketSyncService(prisma, limit).run()
    if (errors.length > 0) console.error(`[sync] ${errors.length} errors, first: ${errors[0]}`)
    console.log(`[sync] Synced ${synced} markets in ${Date.now() - now}ms`)

    if (synced === 0) {
        // Nothing came back, so allow another attempt soon rather than in 10 minutes
        await prisma.syncState.update({
            where: { id: SYNC_ID },
            data: { startedAt: new Date(now - MAX_AGE_MS + RETRY_AFTER_FAILURE_MS) },
        })
    }
    return { ran: true, synced }
}

/** Refreshes stale prices before the request is handled. Never fails the request. */
export const ensureFreshMarkets = (prisma: PrismaClient) => {
    const enabled = (process.env.POLYMARKET_SYNC_ENABLED ?? 'true') === 'true'
    const limit = parseInt(process.env.POLYMARKET_SYNC_LIMIT ?? '50')

    return async (req: Request, res: Response, next: NextFunction) => {
        if (enabled) {
            try {
                await syncIfStale(prisma, limit)
            } catch (error) {
                console.error('[sync] Error during sync:', error)
            }
        }
        next()
    }
}
