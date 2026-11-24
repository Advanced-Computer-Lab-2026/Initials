const sources = new Map();

function registerRequestSource(requestType, loader) {
  if (typeof requestType !== 'string' || !requestType) throw new TypeError('A request type name is required');
  if (typeof loader !== 'function') throw new TypeError(`The loader for "${requestType}" must be a function`);
  sources.set(requestType, loader);
}

// Resolves to { requests, failed }. One broken loader must not take the whole dashboard down,
// so its type is reported in `failed` and the other types still load.
async function getPendingRequests() {
  const requests = [];
  const failed = [];

  for (const [requestType, loader] of sources) {
    try {
      const items = await loader();
      for (const item of items) requests.push({ ...item, requestType });
    } catch (error) {
      console.error(`Pending requests for "${requestType}" could not be loaded:`, error);
      failed.push(requestType);
    }
  }

  return { requests, failed };
}

for (const [type, model, filter] of [
  ['Slot Change', require('../models/SlotChangeRequest'), { status: 'Pending' }],
  ['Mandatory-Course Removal', require('../models/MandatoryRemovalRequest'), { status: 'Pending' }],
  ['Extra Hours', require('../models/ExtraHoursRequest'), { decision: 'Pending' }],
  ['Exit Exam', require('../models/ExitExamRequest'), { status: 'Pending' }],
  ['Graduation Plan', require('../models/GraduationPlan'), { status: 'Submitted' }],
]) {
  registerRequestSource(type, async () => {
    const rows = await model.find(filter).select('student createdAt submittedAt').lean();
    return rows.map(row => ({ id: row._id, student: row.student, submittedAt: row.submittedAt || row.createdAt }));
  });
}

// Only for tests.
function clearRequestSources() {
  sources.clear();
}

module.exports = { registerRequestSource, getPendingRequests, clearRequestSources };
