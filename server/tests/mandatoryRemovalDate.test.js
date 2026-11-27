const notifications = require('../services/notificationDispatcher');
require('node:test').beforeEach(t => { t.mock.method(notifications, 'safeEmit', async () => ({ delivered: 1 })); });
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Request = require('../models/MandatoryRemovalRequest');
const { listRemovalRequests } = require('../controllers/mandatoryRemovalController');
const response = () => ({ code:200,status(code) { this.code=code;return this; },json(body) { this.body=body;return this; } });

test('submission date filters the entire selected day and retains other filters',async t=>{
  let captured;
  const documents=[{_id:'one',createdAt:new Date('2026-11-26T23:59:59.999Z')}];
  t.mock.method(Request,'find',filter=>{captured=filter;const chain={populate(){return chain;},sort(){return chain;},lean:async()=>documents};return chain;});
  const res=response();
  await listRemovalRequests({query:{date:'2026-11-26',status:'Pending',advisor:'000000000000000000000001'}},res);
  assert.equal(res.code,200);
  assert.equal(captured.createdAt.$gte.toISOString(),'2026-11-26T00:00:00.000Z');
  assert.equal(captured.createdAt.$lt.toISOString(),'2026-11-27T00:00:00.000Z');
  assert.equal(captured.status,'Pending');
  assert.equal(captured.advisor,'000000000000000000000001');
  assert.deepEqual(res.body.requests,documents);
});
test('invalid and impossible submission dates are rejected before querying',async t=>{
  t.mock.method(Request,'find',()=>{throw Error('Invalid date reached the database');});
  for(const date of ['2026-02-30','2026-13-01','11/26/2026','abc',['2026-11-26']]){
    const res=response();await listRemovalRequests({query:{date}},res);assert.equal(res.code,400);
  }
});
