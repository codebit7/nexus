# MCP prompts

Prompts load authorized Nexus data and hand it to your AI app with instructions. Nexus calls no AI provider and writes nothing. All need `mcp:read`.

| Prompt | Arguments | Use |
|---|---|---|
| `project_summary` | `projectId` | Current state of a project |
| `weekly_report` | `projectId?`, `weekEnding?` (YYYY-MM-DD) | Tasks due in that week and the next |
| `task_planning` | `projectId`, `goal?` (500 characters) | Order of work for open tasks |
| `project_risk_review` | `projectId` | Possible delivery risks, with counted indicators |

## Limits
- The split between "From Nexus" and "AI suggestions" is an instruction. The AI app may not follow it, so check important claims.
- Task completion dates are not recorded, so the weekly report cannot say what was finished that week.
- At most 50 tasks are listed per group; counts and planning examine at most 100 tasks. Progress covers all tasks.
- Team members see only what the read tools show them.
- Descriptions, comments, emails and client details are not included. Task and project names are sent to your AI app.
