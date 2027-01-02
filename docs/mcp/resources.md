# MCP resources

Read-only JSON. All need the `mcp:read` scope and follow the same visibility rules as the read tools.

| URI | Returns |
|---|---|
| `nexus://projects` | 50 newest visible projects, with `total` and `hasMore` |
| `nexus://projects/{id}` | One project and its task progress |
| `nexus://tasks` | 50 newest visible tasks, with `total` and `hasMore` |
| `nexus://tasks/{id}` | One task; description cut at 5000 characters |
| `nexus://team` | Up to 100 people: id, name, job title, access role |
| `nexus://team/{id}` | One person |

For more than the first page or for filtering, use `list_projects` and `list_tasks`. Emails and avatars are not included. A missing, invalid or inaccessible URI returns a resource error without saying which. Subscriptions are not supported.
