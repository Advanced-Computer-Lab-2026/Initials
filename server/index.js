const dns = require('dns')
const app = require('./src/app')
const connectDB = require('./config/db')
const { seedInstructors } = require('./seed/seedInstructors')
const { migrateStaffRoles, migrateSummerRounds, syncTeachingDirectory } = require('./services/teachingStaff')

const port = process.env.PORT || 5000

// Atlas SRV connections need both SRV and TXT records. Only switch DNS after
// confirming that the alternative can resolve both on this network.
async function pickDnsForMongo() {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI || ''
  if (!uri.startsWith('mongodb+srv://')) return

  const host = new URL(uri.replace('mongodb+srv://', 'http://')).hostname
  const candidates = [dns.getServers(), ['8.8.8.8'], ['1.1.1.1']]
  for (const servers of candidates) {
    const resolver = new dns.promises.Resolver({ timeout: 3000, tries: 1 })
    resolver.setServers(servers)
    try {
      await Promise.all([
        resolver.resolveSrv(`_mongodb._tcp.${host}`),
        resolver.resolveTxt(host),
      ])
      dns.setServers(servers)
      return
    } catch (error) {
      // A missing TXT record is valid; an unreachable DNS server is not.
      if (error.code === 'ENODATA' || error.code === 'ENOTFOUND') {
        try {
          await resolver.resolveSrv(`_mongodb._tcp.${host}`)
          dns.setServers(servers)
          return
        } catch {
          // Try the next resolver when the SRV record is also unavailable.
        }
      }
    }
  }
  throw new Error(
    `Cannot resolve MongoDB SRV/TXT records for ${host}. Try a different network or use the standard mongodb:// connection string provided by Atlas.`
  )
}

async function startServer() {
  await pickDnsForMongo()
  await connectDB()
  await seedInstructors()
  // Teaching assistants and instructors: bring older data up to date, then make sure
  // each of their accounts can be chosen for a course offering.
  await migrateStaffRoles()
  await migrateSummerRounds()
  await syncTeachingDirectory()

  app.listen(port, () => console.log(`Server listening on port ${port}`))

    app.listen(port, () => console.log(`Server listening on port ${port}`))
  require('./services/deadlineReminders').startReminderScheduler()
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error(`Server startup failed: ${error.message}`)
    process.exitCode = 1
  })
}

module.exports = { startServer, pickDnsForMongo }
