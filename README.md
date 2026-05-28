# heroku-ci-mcp

MCP server exposing Heroku CI test-run results to LLM agents (Cyrus, Claude Code, etc).

## Tools

| Tool | What it does |
|---|---|
| `ci_list_runs` | Recent runs in the pipeline, optional `branch` / `status` filter |
| `ci_latest_for_branch` | Most recent run for a given branch |
| `ci_run_info` | Run metadata + per-node statuses (which nodes failed) |
| `ci_node_log` | Full stdout of a node (`output` or `setup` stream), optional `tail` |

## Env

| Var | Required | Notes |
|---|---|---|
| `HEROKU_API_KEY` | yes | Bearer token. Use a read-only service-account token (`heroku authorizations:create --scope read`) |
| `HEROKU_PIPELINE_ID` | yes | Pipeline UUID, e.g. `049fbd00-20dd-44db-8de6-d031dc5ff8c6` for `easy-e` |

## Wiring into Cyrus

Integrations → Custom → Add custom MCP:

- **Name**: `heroku-ci`
- **Type**: Command
- **Command**: `npx`
- **Arguments**: `-y`, `github:QuitCarbon/heroku-ci-mcp`
- **Environment**:
  - `HEROKU_API_KEY=<token>`
  - `HEROKU_PIPELINE_ID=049fbd00-20dd-44db-8de6-d031dc5ff8c6`

Allowlist all four tools.

For pinned versions use `github:QuitCarbon/heroku-ci-mcp#v0.1.0` (after tagging a release).

## Wiring into local Claude Code (`.mcp.json`)

```json
{
  "mcpServers": {
    "heroku-ci": {
      "command": "npx",
      "args": ["-y", "github:QuitCarbon/heroku-ci-mcp"],
      "env": {
        "HEROKU_API_KEY": "<token from 1Password>",
        "HEROKU_PIPELINE_ID": "049fbd00-20dd-44db-8de6-d031dc5ff8c6"
      }
    }
  }
}
```

For local dev against the working tree:

```json
{
  "mcpServers": {
    "heroku-ci": {
      "command": "node",
      "args": ["/Users/you/Work/mcps/heroku-ci-mcp/src/index.js"],
      "env": { "HEROKU_API_KEY": "…", "HEROKU_PIPELINE_ID": "…" }
    }
  }
}
```

## Local dev

```bash
npm install
HEROKU_API_KEY=… HEROKU_PIPELINE_ID=… node src/index.js
```

Server speaks MCP over stdio.

## Token

Generated under service account `cooper.bolinas@gmail.com`:

```bash
heroku login                                  # as the service account
heroku authorizations:create -d "Cyrus CI MCP" --scope read
```

The token grants read-only access only to apps the account is added to. For the
`easy-e` pipeline, the account is a collaborator on `easy-e-stage` (which gives
it pipeline visibility for test-runs).

## Publishing

Push this repo to `github.com/QuitCarbon/heroku-ci-mcp` (public). `npx github:…`
installs straight from repo HEAD; tag releases (`git tag v0.1.0 && git push --tags`)
and reference them with `#v0.1.0` for pinned versions.
