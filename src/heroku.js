const API = 'https://api.heroku.com';

export class HerokuError extends Error {
  constructor(status, body) {
    super(`Heroku API ${status}: ${typeof body === 'string' ? body : JSON.stringify(body)}`);
    this.status = status;
    this.body = body;
  }
}

async function herokuFetch(path, { token, query } = {}) {
  const url = new URL(path.startsWith('http') ? path : `${API}${path}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, v);
    }
  }
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.heroku+json; version=3',
    },
  });
  if (!res.ok) {
    const body = await res.text();
    let parsed = body;
    try { parsed = JSON.parse(body); } catch { /* leave as text */ }
    throw new HerokuError(res.status, parsed);
  }
  return res.json();
}

export async function listTestRuns({ token, pipelineId, limit = 25 }) {
  return herokuFetch(`/pipelines/${pipelineId}/test-runs`, {
    token,
  }).then((runs) => runs.slice(0, limit));
}

export async function getTestRun({ token, pipelineId, number }) {
  return herokuFetch(`/pipelines/${pipelineId}/test-runs/${number}`, { token });
}

export async function getTestNodes({ token, runId }) {
  return herokuFetch(`/test-runs/${runId}/test-nodes`, { token });
}

export async function fetchStream(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new HerokuError(res.status, await res.text());
  }
  return res.text();
}

export function summarizeRun(run) {
  return {
    number: run.number,
    status: run.status,
    branch: run.commit_branch,
    sha: run.commit_sha?.slice(0, 7),
    commit_message: run.commit_message?.split('\n')[0]?.slice(0, 120),
    created_at: run.created_at,
    updated_at: run.updated_at,
    id: run.id,
  };
}

export function summarizeNode(node) {
  return {
    index: node.index,
    status: node.status,
    exit_code: node.exit_code,
    error_status: node.error_status,
    id: node.id,
  };
}
