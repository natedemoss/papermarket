// Long-running server for local development and Docker.
// On Vercel, apps/web/api/index.js serves the same app as a function.
import app, { prisma } from './app'

const PORT = process.env.PORT || 8080

const startServer = async () => {
    try {
        await prisma.$connect()
        console.log('[db] Connected to PostgreSQL')

        app.listen(PORT, () => {
            console.log(`[server] Server running on port ${PORT}`)
        })
    } catch (error) {
        console.error('[server] Failed to start:', error)
        process.exit(1)
    }
}

startServer()

// Handle graceful shutdown
process.on('SIGTERM', async () => {
    console.log('[server] SIGTERM received, shutting down gracefully...')
    await prisma.$disconnect()
    process.exit(0)
})
