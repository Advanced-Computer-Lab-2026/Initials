const { buildTranscriptPdf } = require('../services/transcriptPdfService')

function createAcademicController(service) {
  return {
    history: async (req, res) => res.json({ data: {
      ...await service.history(req.academicStudent),
      permissions: { canViewMandatoryCourses: ['advisor', 'coordinator'].includes(req.user.role) },
    } }),
    mandatoryCourses: async (req, res) => res.json({ data: await service.mandatoryCourses(req.academicStudent) }),
    academicYears: async (req, res) => res.json({ data: { academicYears: await service.academicYears(req.academicStudent) } }),
    transcript: async (req, res) => res.json({ data: await service.transcript(req.academicStudent, req.academicRequest.academicYear) }),
    transcriptPdf: async (req, res) => {
      const transcript = await service.transcript(req.academicStudent, req.academicRequest.academicYear)
      const pdf = await buildTranscriptPdf(transcript)
      const filename = `transcript-${req.academicRequest.studentId}-${req.academicRequest.academicYear}.pdf`
      res.set('Content-Disposition', `attachment; filename="${filename}"`)
      res.type('application/pdf').send(pdf)
    },
  }
}

module.exports = { createAcademicController }
