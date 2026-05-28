#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import {
  fetchStream,
  getTestNodes,
  getTestRun,
  listTestRuns,
  summarizeNode,
  summarizeRun,
} from './heroku.js';

const token = process.env.HEROKU_API_KEY;
const pipelineId = process.env.HEROKU_PIPELINE_ID;

if (!token) {
  console.error('HEROKU_API_KEY env var is required');
  process.exit(1);
}
if (!pipelineId) {
  console.error('HEROKU_PIPELINE_ID env var is required');
  process.exit(1);
}

const ctx = { token, pipelineId };

const tools = [
  {
    name: 'ci_list_runs',
    description:
      'List recent Heroku CI test runs for the configured pipeline. Returns compact summaries (number, status, branch, sha, commit subject, timestamps). Use this first to find the run number you want to inspect.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: {
          type: 'integer',
          description: 'Max runs to return (default 25, max 50).',
          minimum: 1,
          maximum: 50,
        },
        branch: {
          type: 'string',
          description: 'If set, only return runs for this exact branch name.',
        },
        status: {
          type: 'string',
          description: 'If set, only return runs with this status (e.g. "failed", "succeeded", "errored").',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'ci_latest_for_branch',
    description:
      'Return the most recent test run for a given branch. Convenience wrapper around ci_list_runs.',
    inputSchema: {
      type: 'object',
      properties: {
        branch: { type: 'string', description: 'Exact branch name to look up.' },
      },
      required: ['branch'],
      additionalProperties: false,
    },
  },
  {
    name: 'ci_run_info',
    description:
      'Get detailed info for a single test run: run metadata plus per-node statuses (succeeded/failed, exit code). Use this to see which nodes failed before pulling their logs.',
    inputSchema: {
      type: 'object',
      properties: {
        number: { type: 'integer', description: 'Test run number (e.g. 5747).' },
      },
      required: ['number'],
      additionalProperties: false,
    },
  },
  {
    name: 'ci_node_log',
    description:
      'Fetch the full text log of a specific test node (RSpec output, Rubocop offenses, knapsack_pro lines, etc.). Use after ci_run_info identifies which node failed.',
    inputSchema: {
      type: 'object',
      properties: {
        number: { type: 'integer', description: 'Test run number.' },
        node_index: {
          type: 'integer',
          description: 'Zero-based node index (parallel CI nodes; typically 0..7).',
          minimum: 0,
        },
        stream: {
          type: 'string',
          enum: ['output', 'setup'],
          description: 'Which log to fetch: "output" (test execution, default) or "setup" (dyno/build setup).',
        },
        tail: {
          type: 'integer',
          description: 'If set, return only the last N characters (useful when logs are huge).',
          minimum: 100,
        },
      },
      required: ['number', 'node_index'],
      additionalProperties: false,
    },
  },
];

function asTextResult(payload) {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
  return { content: [{ type: 'text', text }] };
}

const handlers = {
  async ci_list_runs({ limit = 25, branch, status }) {
    const runs = await listTestRuns({ ...ctx, limit: 50 });
    let out = runs.map(summarizeRun);
    if (branch) out = out.filter((r) => r.branch === branch);
    if (status) out = out.filter((r) => r.status === status);
    return out.slice(0, limit);
  },

  async ci_latest_for_branch({ branch }) {
    const runs = await listTestRuns({ ...ctx, limit: 50 });
    const match = runs.find((r) => r.commit_branch === branch);
    if (!match) return { found: false, branch };
    return { found: true, ...summarizeRun(match) };
  },

  async ci_run_info({ number }) {
    const run = await getTestRun({ ...ctx, number });
    const nodes = await getTestNodes({ token, runId: run.id });
    return {
      ...summarizeRun(run),
      nodes: nodes.map(summarizeNode).sort((a, b) => a.index - b.index),
    };
  },

  async ci_node_log({ number, node_index, stream = 'output', tail }) {
    const run = await getTestRun({ ...ctx, number });
    const nodes = await getTestNodes({ token, runId: run.id });
    const node = nodes.find((n) => n.index === node_index);
    if (!node) {
      return { error: `node ${node_index} not found (have ${nodes.length} nodes)` };
    }
    const url = stream === 'setup' ? node.setup_stream_url : node.output_stream_url;
    if (!url) return { error: `no ${stream} stream url for node ${node_index}` };
    let log = await fetchStream(url);
    if (tail && log.length > tail) {
      log = `... [truncated, showing last ${tail} chars] ...\n` + log.slice(-tail);
    }
    return log;
  },
};

const server = new Server(
  { name: 'heroku-ci-mcp', version: '0.1.0' },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;
  const handler = handlers[name];
  if (!handler) {
    return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true };
  }
  try {
    const result = await handler(args ?? {});
    return asTextResult(result);
  } catch (err) {
    const msg = err?.message || String(err);
    return { content: [{ type: 'text', text: `Error: ${msg}` }], isError: true };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
