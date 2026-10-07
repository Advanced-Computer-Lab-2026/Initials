const dns = require('dns')
const app = require('./src/app')
const connectDB = require('./config/db')

const port = process.env.PORT || 5000

// mongodb+srv:// URIs need an SRV lookup. Some networks refuse it on the system
// DNS; others block public DNS instead. So keep the system DNS when it works and
// only switch to public DNS when it does not.
async function pickDnsForMongo() {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI || ''
  if (!uri.startsWith('mongodb+srv://')) return

  const host = new URL(uri.replace('mongodb+srv://', 'http://')).hostname
  try {
    await dns.promises.resolveSrv(`_mongodb._tcp.${host}`)
  } catch {
    dns.setServers(['8.8.8.8', '1.1.1.1'])
  }
}

async function startServer() {
  await pickDnsForMongo()
  await connectDB()

  app.listen(port, () => console.log(`Server listening on port ${port}`))
}

startServer()
