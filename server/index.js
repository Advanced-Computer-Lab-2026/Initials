// Some networks refuse Node's SRV lookups, which breaks mongodb+srv:// URIs.
require('dns').setServers(['8.8.8.8', '1.1.1.1'])

const app = require('./src/app')
const connectDB = require('./config/db')

const port = process.env.PORT || 5000

async function startServer() {
  await connectDB()

  app.listen(port, () => console.log(`Server listening on port ${port}`))
}

startServer()
