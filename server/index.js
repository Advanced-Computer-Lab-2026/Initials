require('dotenv').config()

const express = require('express')
const cors = require('cors')

const app = express()
const port = Number(process.env.PORT) || 5000

app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', credentials: true }))
app.use(express.json())

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' })
})

// The shared authentication middleware and Mongoose models are not part of
// this checkout, so academic routes cannot be safely mounted yet.
app.use('/api/academic', (req, res) => {
  res.status(503).json({
    error: {
      code: 'ACADEMIC_BACKEND_NOT_CONFIGURED',
      message: 'Academic routes need the shared authentication middleware and models.',
    },
  })
})

app.listen(port, () => {
  console.log(`Backend listening on http://localhost:${port}`)
})
