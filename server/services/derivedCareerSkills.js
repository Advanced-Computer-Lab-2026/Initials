function derivedSkillIdsByPath(mappings, activeSkillIds) {
  const result = new Map();
  for (const { course, careerPathIds, skillIds } of mappings) {
    if (course?.courseType !== 'elective') continue;
    const active = skillIds.map(String).filter((id) => activeSkillIds.has(id));
    for (const pathId of careerPathIds.map(String)) {
      if (!result.has(pathId)) result.set(pathId, new Set());
      const pathSkills = result.get(pathId);
      for (const id of active) pathSkills.add(id);
    }
  }
  return result;
}

module.exports = { derivedSkillIdsByPath };
