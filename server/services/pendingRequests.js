// Requests that are waiting for a staff decision, shown on the coordinator's pending-work dashboard (req 122).
//
// This module owns no request data. Each team that builds a request type (slot change,
// mandatory-course removal, extra hours, exit exam, ...) registers ONE loader for it here.
// Today nothing is registered, so the dashboard shows no requests.
//
// To plug a request type in, add a call below (or call it once when your module loads):
//
//   registerRequestSource('Slot Change', async () => {
//     const pending = await SlotChangeRequest.find({ status: 'Pending' }).lean();
//     return pending.map((r) => ({ id: r._id, student: r.student, submittedAt: r.createdAt, summary: r.courseCode }));
//   });
//
// The type name should be one of PENDING_REQUEST_TYPES in utils/enums.js.
// A loader returns only requests that still need action, each shaped like:
//   { id, student: <Student _id>, submittedAt: Date, summary?: string }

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

// Only for tests.
function clearRequestSources() {
  sources.clear();
}

module.exports = { registerRequestSource, getPendingRequests, clearRequestSources };
