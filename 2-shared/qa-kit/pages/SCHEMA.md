# assignment.json

One file per repo: the single record per doc page. Formal schema: [assignment.schema.json](assignment.schema.json).

```json
{
 "framework": "OpenAI Agents (Python)", "ui": "react", "repo": "<repo name>",
 "docBase": "https://docs.copilotkit.ai/openai-agents-python/",
 "versions": {"@copilotkit/react-core": "1.90.0", "...": "..."},
 "testedContext": {"os": "Microsoft Windows 11 Pro", "packageManager": "npm 11 (Node 26.7.0)"},
 "pages": [{
  "id": "frontend-tools", "label": "Frontend Tools", "kind": "guide", "group": "Chat", "child": true,
  "docPath": "frontend-tools", "reachable": "sidebar",
  "status": "✅", "findings": [], "notes": [],
  "links": [{"clip": "OAP-react-12-FrontendTools", "loom": null, "filmed": "2026-11-29"}]
 }]
}
```

| Field | Meaning |
|---|---|
| `versions` | From the repo's `FINDINGS.md` `Stack:` line. |
| `kind`, `group`, `child`, `label` | Where the page sits in the docs sidebar (kept so a page can be found; nothing renders them here). |
| `reachable` | `sidebar` / `in-content` (linked from page content) / `none`. `none` pages are not tested or filmed. |
| `excluded` | Optional reason string: the owner took the page out of scope. Not filmed. |
| `status` | `✅` `⚠️` `❌` (QA-RULES §8), `N/A` (not tested, a note says why), `–` (a parent row), `python-only`. |
| `findings` | `FINDINGS.md` numbers. Required on every ❌/⚠️ page. |
| `notes` | One short line each. |
| `links[]` | The page's clips. **Only a ✅ page has any.** `clip` is the file stem in `3-output/<date>/deliver/` (copied there by `deliver.py` once a person has watched and approved the clip). `loom` stays `null` until the owner uploads the clip by hand and the link is pasted in. `filmed` (`YYYY-MM-DD`): with `scope=auto` and no CopilotKit change, CI re-films a working page whose newest `filmed` is missing or 4+ days old. |
| `quickstartBlocked` (top level) | One line: why the quickstart gives no working setup (QA-RULES §8b). |

`python 2-shared/qa-kit/doctor.py` fails when a page that is not ✅ has a clip, or a ❌/⚠️ page has no finding number.
