function createAcademicController(service) {
  return {
    history: async (req, res) => res.json({ data: await service.history(req.academicStudent) }),
    mandatoryCourses: async (req, res) => res.json({ data: await service.mandatoryCourses(req.academicStudent) }),
    academicYears: async (req, res) => res.json({ data: { academicYears: await service.academicYears(req.academicStudent) } }),
    transcript: async (req, res) => res.json({ data: await service.transcript(req.academicStudent, req.academicRequest.academicYear) }),
  }
}

module.exports = { createAcademicController }
