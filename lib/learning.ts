// Shrulik's learning loop.
// 1. Per-user dimension weights: when a result is bad and a detail was missing,
//    that detail's weight goes up (Shrulik asks for it harder next time). When a
//    result is good even though a detail was missing, its weight goes down.
// 2. Connector playbooks: each playbook keeps Beta(alpha, beta) success counts and
//    is picked by Thompson sampling, so proven playbooks win but new ones still get tried.
// 3. Exemplars: prompts that led to great results are saved per task type and
//    shown as examples of "specific enough".
import { DEFAULT_WEIGHTS, Dimension, HistoryItem, TaskType, Weights } from "./analyzer";
import { newId, readJSON, writeJSON } from "./store";

const LR = 0.25; // learning rate
const W_MIN = 3;
const W_MAX = 40;

export type UserProfile = {
  weights: Weights;
  checks: number;
  outcomes: number;
  avgRating: number;
  missingCounts: Partial<Record<Dimension, number>>;
  history?: HistoryItem[];
};

export async function getProfile(user: string): Promise<UserProfile> {
  const p = await readJSON<UserProfile | null>(`users/${user}/profile`, null);
  return (
    p ?? { weights: { ...DEFAULT_WEIGHTS }, checks: 0, outcomes: 0, avgRating: 0, missingCounts: {} }
  );
}

export async function saveProfile(user: string, p: UserProfile) {
  await writeJSON(`users/${user}/profile`, p);
}

export type CheckRecord = {
  id: string;
  user: string;
  prompt: string;
  taskType: TaskType;
  score: number;
  missing: Dimension[];
  connector?: string;
  playbookId?: string;
  createdAt: string;
  rating?: number;
};

export async function saveCheck(rec: Omit<CheckRecord, "id" | "createdAt">): Promise<CheckRecord> {
  const full: CheckRecord = { ...rec, id: newId("chk"), createdAt: new Date().toISOString() };
  await writeJSON(`users/${rec.user}/checks/${full.id}`, full);
  return full;
}

export async function getCheck(user: string, id: string) {
  return readJSON<CheckRecord | null>(`users/${user}/checks/${id}`, null);
}

/** Update weights from an outcome rating (1-5). Returns the weight changes. */
export function learnWeights(p: UserProfile, missing: Dimension[], present: Dimension[], rating: number) {
  // reward in [-1, 1]: 1 = great result, -1 = bad result
  const reward = (rating - 3) / 2;
  const changes: Partial<Record<Dimension, number>> = {};
  for (const d of missing) {
    // bad result + missing detail => that detail mattered => raise weight
    const delta = -reward * LR * p.weights[d];
    const nw = Math.max(W_MIN, Math.min(W_MAX, p.weights[d] + delta));
    changes[d] = +(nw - p.weights[d]).toFixed(2);
    p.weights[d] = +nw.toFixed(2);
  }
  if (reward > 0) {
    // good result: details that were present get a small boost (they helped)
    for (const d of present) {
      const nw = Math.min(W_MAX, p.weights[d] + reward * LR * 0.3 * p.weights[d] * 0.2);
      changes[d] = +((changes[d] ?? 0) + nw - p.weights[d]).toFixed(2);
      p.weights[d] = +nw.toFixed(2);
    }
  }
  p.avgRating = +((p.avgRating * p.outcomes + rating) / (p.outcomes + 1)).toFixed(2);
  p.outcomes += 1;
  return changes;
}

// ---------- Exemplars ----------
export type Exemplar = { prompt: string; rating: number; at: string };

export async function addExemplar(taskType: TaskType, prompt: string, rating: number) {
  const list = await readJSON<Exemplar[]>(`global/exemplars/${taskType}`, []);
  list.push({ prompt: prompt.slice(0, 1200), rating, at: new Date().toISOString() });
  list.sort((a, b) => b.rating - a.rating);
  await writeJSON(`global/exemplars/${taskType}`, list.slice(0, 20));
}

export async function getExemplars(taskType: TaskType, n = 2) {
  const list = await readJSON<Exemplar[]>(`global/exemplars/${taskType}`, []);
  return list.slice(0, n);
}

// ---------- Connector playbooks ----------
export type Playbook = {
  id: string;
  connector: string;
  taskType: string;
  tips: string[];
  promptTemplate: string;
  sources: string[];
  alpha: number; // successes + 1
  beta: number; // failures + 1
  uses: number;
  createdAt: string;
  updatedAt: string;
};

const norm = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-");

export async function getPlaybooks(connector: string, taskType: string) {
  return readJSON<Playbook[]>(`global/playbooks/${norm(connector)}__${norm(taskType)}`, []);
}

export async function savePlaybook(
  connector: string,
  taskType: string,
  tips: string[],
  promptTemplate: string,
  sources: string[],
) {
  const key = `global/playbooks/${norm(connector)}__${norm(taskType)}`;
  const list = await readJSON<Playbook[]>(key, []);
  const now = new Date().toISOString();
  const pb: Playbook = {
    id: newId("pb"),
    connector: norm(connector),
    taskType: norm(taskType),
    tips: tips.slice(0, 12),
    promptTemplate,
    sources: sources.slice(0, 10),
    alpha: 1,
    beta: 1,
    uses: 0,
    createdAt: now,
    updatedAt: now,
  };
  list.push(pb);
  // keep the 6 best by expected success, so the store doesn't grow forever
  list.sort((a, b) => b.alpha / (b.alpha + b.beta) - a.alpha / (a.alpha + a.beta));
  await writeJSON(key, list.slice(0, 6));
  return pb;
}

export async function rewardPlaybook(connector: string, taskType: string, id: string, rating: number) {
  const key = `global/playbooks/${norm(connector)}__${norm(taskType)}`;
  const list = await readJSON<Playbook[]>(key, []);
  const pb = list.find((p) => p.id === id);
  if (!pb) return null;
  const r = (rating - 1) / 4; // 0..1
  pb.alpha += r;
  pb.beta += 1 - r;
  pb.updatedAt = new Date().toISOString();
  await writeJSON(key, list);
  return pb;
}

export async function markPlaybookUsed(connector: string, taskType: string, id: string) {
  const key = `global/playbooks/${norm(connector)}__${norm(taskType)}`;
  const list = await readJSON<Playbook[]>(key, []);
  const pb = list.find((p) => p.id === id);
  if (pb) {
    pb.uses += 1;
    await writeJSON(key, list);
  }
}

// Thompson sampling with a Beta distribution (sampled via two Gamma draws).
function gamma(k: number): number {
  if (k < 1) return gamma(1 + k) * Math.pow(Math.random(), 1 / k);
  const d = k - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number, v: number;
    do {
      const u1 = Math.random(), u2 = Math.random();
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = Math.random();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
export function sampleBeta(a: number, b: number) {
  const x = gamma(a), y = gamma(b);
  return x / (x + y);
}

export function pickPlaybook(list: Playbook[]) {
  if (!list.length) return null;
  let best = list[0], bestS = -1;
  for (const p of list) {
    const s = sampleBeta(p.alpha, p.beta);
    if (s > bestS) { bestS = s; best = p; }
  }
  return best;
}

export function isStale(p: Playbook, days = 30) {
  return Date.now() - new Date(p.updatedAt).getTime() > days * 86400000;
}

// ---------- Pro (creator) prompt patterns ----------
export type ProPatterns = {
  taskType: string;
  patterns: string[];
  examples: { creator: string; prompt: string; source: string }[];
  updatedAt: string;
};

export async function getPro(taskType: string) {
  return readJSON<ProPatterns | null>(`global/pro/${norm(taskType)}`, null);
}

export async function savePro(taskType: string, patterns: string[], examples: ProPatterns["examples"]) {
  const prev = await getPro(taskType);
  const merged: ProPatterns = {
    taskType: norm(taskType),
    patterns: Array.from(new Set([...(patterns ?? []), ...(prev?.patterns ?? [])])).slice(0, 25),
    examples: [...(examples ?? []), ...(prev?.examples ?? [])].slice(0, 15),
    updatedAt: new Date().toISOString(),
  };
  await writeJSON(`global/pro/${norm(taskType)}`, merged);
  return merged;
}
