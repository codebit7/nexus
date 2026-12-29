// Turn a meeting transcript into a reviewable list of tasks.
//
// This replaces notes2board's `parse-notes` edge function. That app is Vite —
// no server — so anything holding an AI key had to run on Supabase. Here the
// route handler already runs server-side, so the key stays in Vercel's env
// and never goes near the browser.
//
// Nothing reaches the `tasks` table from here. The result is stored as a draft
// in `meeting_notes` and the caller gets its id, which becomes the review URL.
// That is what makes a page refresh safe: reload the draft instead of calling
// Gemini for the same transcript twice.

import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getTeamMemberByEmail } from '@/lib/db/team-members';
import { createMeetingNote } from '@/lib/db/meeting-notes';
import { checkRateLimit, formatResetTime } from '@/lib/rate-limit';
import {
  MAX_TRANSCRIPT_CHARS,
  MIN_TRANSCRIPT_CHARS,
  cleanText,
  extractTasks,
  toParsedTasks,
} from '@/lib/application/meeting-notes/extraction';

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status });
}



export async function POST(req: NextRequest) {
  // ── Who is asking ─────────────────────────────────────────────────────────
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return json({ error: 'Not signed in' }, 401);

  const member = await getTeamMemberByEmail(user.email).catch(() => null);
  if (!member?.org_id) return json({ error: 'No workspace found for this account' }, 403);

  // Keyed by member, not IP — one person's uploads must not block their colleagues.
  const { success, resetMs } = checkRateLimit(`parse-notes:${member.id}`);
  if (!success) {
    return json(
      { error: `That is a lot of uploads. Please try again in ${formatResetTime(resetMs)}.` },
      429
    );
  }

  // ── Input ─────────────────────────────────────────────────────────────────
  let body: { transcript?: unknown; title?: unknown; source?: unknown; fileName?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }

  const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : '';

  if (transcript.length < MIN_TRANSCRIPT_CHARS) {
    return json({ error: 'These notes are too short to pull tasks from.' }, 400);
  }
  if (transcript.length > MAX_TRANSCRIPT_CHARS) {
    return json(
      {
        error: `These notes are too long (${transcript.length.toLocaleString()} characters, limit ${MAX_TRANSCRIPT_CHARS.toLocaleString()}). Split the meeting into parts and upload them one at a time.`,
      },
      400
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('[parse-notes] GEMINI_API_KEY is not set');
    return json({ error: 'The AI service is not configured yet.' }, 503);
  }

  // ── Ask the model ─────────────────────────────────────────────────────────
  let raw: unknown[];
  try {
    raw = await extractTasks(transcript, apiKey);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Failed to read the notes' }, 502);
  }

  // ── Clean what came back ──────────────────────────────────────────────────
  // Model output is untrusted input. Every field is re-checked here, and again
  // in the server action before anything is written to `tasks`.
  const { data: memberRows } = await supabaseAdmin
    .from('team_members')
    .select('id, name')
    .eq('org_id', member.org_id);

  const members = (memberRows ?? []) as { id: string; name: string | null }[];

  const tasks = toParsedTasks(raw, members);

  if (tasks.length === 0) {
    return json(
      { error: 'No tasks were found in these notes. Check the text and try again.' },
      422
    );
  }

  // ── Save as a draft ───────────────────────────────────────────────────────
  const title = cleanText(body.title, 200) ?? 'Meeting notes';
  const source = body.source === 'paste' ? 'paste' : 'upload';

  try {
    const note = await createMeetingNote({
      title,
      source,
      fileName: cleanText(body.fileName, 300),
      transcript,
      parsedTasks: tasks,
      createdBy: member.id,
    });

    return json({ id: note.id, taskCount: tasks.length }, 201);
  } catch (err) {
    console.error('[parse-notes] failed to save draft', err);
    return json({ error: 'Could not save these notes. Please try again.' }, 500);
  }
}
