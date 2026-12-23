import { timingSafeEqual } from 'crypto'
import express, { Application } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'

import { PrismaClient } from '@prisma/client'
import { registerAuthRoutes } from './routes/auth'
import { registerUserRoutes } from './routes/users'
import { registerMarketRoutes } from './routes/markets'
import { registerTradeRoutes } from './routes/trades'
import { registerPositionRoutes } from './routes/positions'
import { registerAdminRoutes } from './routes/admin'
import { asyncHandler, createErrorHandlingMiddleware } from './middleware/errorHandler'
import { syncIfStale } from './services/marketFreshness'
import { envSchema } from './types/env'

const env = envSchema.parse(process.env)

export const prisma = new PrismaClient({
    log: ['error', 'warn'],
})

const app: Application = express()

// One proxy (Vercel or nginx) sits in front and sets X-Forwarded-For
app.set('trust proxy', 1)

// The app can be served from a subpath, e.g. /papermarket/api/markets
const basePath = new URL(env.FRONTEND_URL).pathname.replace(/\/$/, '')
app.use((req, res, next) => {
    if (basePath && req.url.startsWith(`${basePath}/`)) {
        req.url = req.url.slice(basePath.length)
    }
    next()
})

app.use(helmet())
app.use(cors({
    origin: new URL(env.FRONTEND_URL).origin,
    credentials: true,
}))
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// Balances and prices must never be cached by a CDN
app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    next()
})

// Rate limiting for the endpoints that accept passwords. /me and /refresh are
// left out because every page load calls them. Only failures count, so visitors
// who share an IP don't lock each other out by signing in.
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 50, // 50 failed requests per window
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        res.status(429).json({
            error: 'Too many requests',
            message: 'Please try again later',
        })
    },
})
app.use(['/api/auth/login', '/api/auth/register'], authLimiter)

// Health check (no auth required)
app.get(['/health', '/api/health'], (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

// Public stats endpoint
app.get('/api/stats', asyncHandler(async (req, res) => {
    const userCount = await prisma.user.count()
    res.json({ userCount })
}))

// Daily Vercel cron. Vercel sends CRON_SECRET as a bearer token.
app.get('/api/cron/sync', asyncHandler(async (req, res) => {
    const expected = Buffer.from(`Bearer ${env.CRON_SECRET}`)
    const actual = Buffer.from(req.headers.authorization ?? '')
    if (!env.CRON_SECRET || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
        res.status(401).json({ error: 'Unauthorized' })
        return
    }
    if (env.POLYMARKET_SYNC_ENABLED !== 'true') {
        res.json({ ran: false, synced: 0 })
        return
    }
    res.json(await syncIfStale(prisma, parseInt(env.POLYMARKET_SYNC_LIMIT)))
}))

// Mount route handlers
app.use('/api/auth', registerAuthRoutes(prisma))
app.use('/api/users', registerUserRoutes(prisma))
app.use('/api/markets', registerMarketRoutes(prisma))
app.use('/api/trades', registerTradeRoutes(prisma))
app.use('/api/positions', registerPositionRoutes(prisma))
app.use('/api/admin', registerAdminRoutes(prisma))

// Error handling middleware (must be last)
app.use(createErrorHandlingMiddleware())

export default app
