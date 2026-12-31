import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMeetingNoteToolHandlers, extractTasksInputSchema, registerMeetingNoteTools,
} from '../../lib/mcp/tools/meeting-notes.ts';
import { AiExtractionError, extractTasks, toParsedTasks } from '../../lib/application/meeting-notes/extraction.ts';

const context = { userId: 'u1', email: 'a@b.c', memberId: 'u1', orgId: 'org-1', userRole: 'member' };
const transcript = 'Ali will fix the login page by Friday.';
const note = {
  id: 'n1', title: 'Sync', source: 'paste', status: 'draft', project_id: null, task_count: 0,
  created_at: '2026-12-01', purged_at: null, transcript,
  parsed_tasks: [{ title: 'Fix login', priority: 'high', due_date: '2026-12-04', assignee_name: 'Ali' }],
};

function harness({ denied = false, allowed = true, raw = [{ title: 'Fix login', assignee: 'Ali' }], fail } = {}) {
  const calls = { list: [], extract: [], save: [] };
  const handlers = createMeetingNoteToolHandlers(context, {
    async resolveOrganisation() { return { ...context, isOwner: false }; },
    async authorizeResource() {
      if (denied) {
        const error = new Error('secret');
        error.name = 'McpAuthorizationError';
        throw error;
      }
      return { orgId: 'org-1' };
    },
    async listNotes(input) { calls.list.push(input); return { notes: [note], total: 1 }; },
    async getNote() { return note; },
    async listMembers() { return [{ id: 'm1', name: 'Ali Khan' }]; },
    async extract(text) { calls.extract.push(text); if (fail) throw fail; return raw; },
    async saveDraft(values) { calls.save.push(values); return 'n2'; },
    checkLimit: () => ({ success: allowed, remaining: 0, resetMs: 60000 }),
  });
  return { handlers, calls };
}

const page = { limit: 50, offset: 0 };

test('registers both meeting note tools', () => {
  const names = [];
  registerMeetingNoteTools({ registerTool: (name) => names.push(name) }, context, {});
  assert.deepEqual(names, ['get_meeting_notes', 'extract_tasks_from_meeting']);
});

test('members list only their own notes, without transcripts', async () => {
  const { handlers, calls } = harness();
  const result = await handlers.getMeetingNotes(page);
  assert.equal(calls.list[0].createdBy, 'u1');
  assert.equal(JSON.stringify(result).includes(transcript), false);
  const detail = await handlers.getMeetingNotes({ ...page, noteId: 'n1' });
  assert.equal(detail.note.tasks[0].assigneeId, 'm1');
  assert.equal('transcript' in detail.note, false);
});

test('checks access before reading or sending notes to the AI', async () => {
  const { handlers, calls } = harness({ denied: true });
  await assert.rejects(handlers.getMeetingNotes({ ...page, noteId: 'n1' }), /^Error: Meeting notes unavailable$/);
  await assert.rejects(handlers.extractTasksFromMeeting({ noteId: 'n1' }), /^Error: Meeting notes unavailable$/);
  assert.deepEqual(calls.extract, []);
});

test('saves new text as a draft and only previews saved notes', async () => {
  const { handlers, calls } = harness();
  assert.equal((await handlers.extractTasksFromMeeting({ transcript })).saved, true);
  assert.equal(calls.save[0].org_id, 'org-1');
  assert.equal(calls.save[0].created_by, 'u1');
  assert.equal((await handlers.extractTasksFromMeeting({ noteId: 'n1' })).saved, false);
  assert.equal(calls.save.length, 1);
});

test('does not save after malformed output, provider failure or rate limit', async () => {
  for (const options of [
    { raw: [null, 'x', { title: '' }] },
    { fail: new AiExtractionError('The AI service took too long. Please try again.') },
    { fail: new Error('key=secret') },
    { allowed: false },
  ]) {
    const { handlers, calls } = harness(options);
    await assert.rejects(handlers.extractTasksFromMeeting({ transcript }), (error) => !error.message.includes('secret'));
    assert.deepEqual(calls.save, []);
  }
});

test('validates model fields', () => {
  const [task] = toParsedTasks([{ title: 'a'.repeat(600), priority: 'urgent', dueDate: '2026-02-31', assignee: 'Sam' }], []);
  assert.equal(task.title.length, 500);
  assert.equal(task.priority, 'normal');
  assert.equal(task.due_date, null);
  assert.equal(task.assignee_id, null);
});

test('turns provider problems into safe errors', async (t) => {
  const reply = (text) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
  const fetchMock = t.mock.method(globalThis, 'fetch');
  t.mock.method(console, 'error', () => {});
  for (const [response, message] of [
    [() => new Response('secret detail', { status: 500 }), /could not process/],
    [() => new Response('', { status: 429 }), /limit/],
    [() => reply('no json here'), /Could not read/],
    [() => { throw Object.assign(new Error('x'), { name: 'TimeoutError' }); }, /too long/],
  ]) {
    fetchMock.mock.mockImplementation(async () => response());
    await assert.rejects(extractTasks(transcript, 'key'), message);
  }
  fetchMock.mock.mockImplementation(async () => reply('[{"title":"ok"}]'));
  assert.deepEqual(await extractTasks(transcript, 'key'), [{ title: 'ok' }]);
  await assert.rejects(extractTasks(transcript, undefined), /not configured/);
});

test('needs exactly one source', () => {
  for (const input of [{}, { noteId: 'n1', transcript }, { transcript: 'short' }]) {
    assert.equal(extractTasksInputSchema.safeParse(input).success, false);
  }
});