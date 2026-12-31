import type { ParsedTask } from '../../db/meeting-notes.ts';

/** ~40k characters is roughly a 2-3 hour meeting. */
export const MAX_TRANSCRIPT_CHARS = 40_000;
export const MIN_TRANSCRIPT_CHARS = 20;
/** The model regularly returns more than asked for; anything past this is noise. */
export const MAX_TASKS = 100;
const MAX_TITLE = 500;
const MAX_DESCRIPTION = 10_000;
const AI_TIMEOUT_MS = 45_000;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** An AI failure whose message is safe to show to the user. */
export class AiExtractionError extends Error {}

/** The model uses three levels. 'urgent' is left for a person to decide. */
function mapPriority(value: unknown): ParsedTask['priority'] {
  switch (String(value ?? '').toLowerCase()) {
    case 'urgent': return 'normal';
    case 'high': return 'high';
    case 'low': return 'low';
    default: return 'normal';
  }
}

/** Keep a date only if it is real. `2026-02-31` matches the regex but is not a day. */
export function cleanDate(value: unknown): string | null {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().startsWith(value) ? value : null;
}

export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null') return null;
  return trimmed.slice(0, max);
}

/** Exact full name, or a first name only one person has. Otherwise unassigned. */
function resolveAssignee(name: string | null, members: { id: string; name: string | null }[]): string | null {
  const needle = name?.trim().toLowerCase();
  if (!needle) return null;

  const full = members.filter((m) => (m.name ?? '').trim().toLowerCase() === needle);
  if (full.length === 1) return full[0].id;

  const first = members.filter((m) => (m.name ?? '').trim().toLowerCase().split(/\s+/)[0] === needle);
  return first.length === 1 ? first[0].id : null;
}

/** Model output is untrusted: every field is re-checked here. */
export function toParsedTasks(raw: unknown[], members: { id: string; name: string | null }[]): ParsedTask[] {
  const tasks: ParsedTask[] = [];
  for (const item of raw.slice(0, MAX_TASKS)) {
    const entry = (item ?? {}) as Record<string, unknown>;
    const title = cleanText(entry.title, MAX_TITLE);
    if (!title) continue;

    const assigneeName = cleanText(entry.assignee, 120);
    tasks.push({
      title,
      description: cleanText(entry.description, MAX_DESCRIPTION),
      priority: mapPriority(entry.priority),
      due_date: cleanDate(entry.dueDate),
      assignee_name: assigneeName,
      assignee_id: resolveAssignee(assigneeName, members),
    });
  }
  return tasks;
}

const SYSTEM_PROMPT =
  'You are a helpful assistant that extracts tasks from meeting notes. Always respond with valid JSON only.';

/** Ported from notes2board's parse-notes function. Tuned prompt — kept as-is
 *  apart from dropping fields nexus-app has nowhere to store. */
function buildPrompt(notes: string): string {
  return `
Analyze the following meeting notes as an experienced project manager and scrum master. Extract ALL actionable tasks with professional project management insights.

${notes}

ANALYSIS APPROACH:
1. **Identify Context Patterns**: Look for mentions of different systems, features, modules, or contexts mentioned in the conversation
2. **Extract ALL actionable items** mentioned in the meeting, even if they seem minor
3. **Analyze each task** for dependencies, risks, and business impact
4. **Assess priority** based on urgency, business value, and technical complexity
5. **Identify who is responsible** and any resource constraints
6. **Consider timeline implications** and potential blockers

CONTEXT INTELLIGENCE GUIDELINES:
- **Pay attention to context switches** in the conversation - when speakers move from discussing one topic/system to another
- **Identify specific features, modules, or components** mentioned
- **Don't over-consolidate** - if multiple tasks relate to the same feature but are distinct, keep them separate
- **Include context clues** in task descriptions to help with organization and prioritization
- **Adapt to any domain** - software, marketing, healthcare, education, or any other field
- **Ignore things that were explicitly parked, rejected or deferred** - they are not tasks

Return only valid JSON in this exact format:
[
  {
    "title": "Clear, actionable task title",
    "description": "Description including: who raised it, specific requirements, technical details, business context, dependencies, risks, timeline implications, and any constraints or blockers identified.",
    "assignee": "Person responsible exactly as named in the notes, otherwise null",
    "dueDate": "YYYY-MM-DD if a date is mentioned, otherwise null",
    "priority": "low|medium|high"
  }
]

PRIORITY ASSESSMENT:
- High: Critical bugs, security issues, blocking dependencies, high business impact
- Medium: Regular features, improvements, moderate business value
- Low: Nice-to-have features, optimizations, low business impact

Return an empty array [] if the notes contain no actionable tasks.
`;
}

/** Ask Gemini and pull the JSON array out of the reply. */
export async function extractTasks(notes: string, apiKey: string | undefined): Promise<unknown[]> {
  if (!apiKey) throw new AiExtractionError('The AI service is not configured yet.');

  const response = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent',
    {
      method: 'POST',
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: buildPrompt(notes) }] }],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 4000,
          responseMimeType: 'application/json',
        },
      }),
    }
  ).catch((error: unknown) => {
    throw new AiExtractionError(error instanceof Error && error.name === 'TimeoutError'
      ? 'The AI service took too long. Please try again.'
      : 'The AI service could not be reached. Please try again.');
  });

  if (!response.ok) {
    if (response.status === 429) {
      throw new AiExtractionError(
        'The Gemini free-tier limit has been reached or the service is busy. Please try again later.'
      );
    }
    console.error('[parse-notes] Gemini error', response.status);
    throw new AiExtractionError('The AI service could not process these notes. Please try again.');
  }

  const data = (await response.json().catch(() => ({}))) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const content = data.candidates?.[0]?.content?.parts
    ?.flatMap((part) => (typeof part.text === 'string' ? [part.text] : []))
    .join('');

  if (typeof content !== 'string') {
    throw new AiExtractionError('The AI service returned an unexpected response.');
  }

  // The model sometimes wraps the array in prose or a code fence.
  const match = content.match(/\[[\s\S]*\]/);
  if (!match) {
    console.error('[parse-notes] no JSON array in reply');
    throw new AiExtractionError('Could not read the AI response. Please try again.');
  }

  try {
    const parsed = JSON.parse(match[0]);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    console.error('[parse-notes] invalid JSON in reply');
    throw new AiExtractionError('Could not read the AI response. Please try again.');
  }
}