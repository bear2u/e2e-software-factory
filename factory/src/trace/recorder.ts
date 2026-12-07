import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { ROOT } from '../config.ts';
import { printMessage } from './console.ts';
import type { Telemetry } from './otel.ts';
import { renderRunHtml } from './viewer.ts';

export const RUNS_DIR = resolve(ROOT, '.factory/runs');

export type Status = 'running' | 'passed' | 'failed' | 'skipped';

export type StageData = {
  id: string;
  name: string;
  agent?: string;
  model?: string;
  effort?: string;
  sandboxId?: string;
  sessionId?: string;
  startedAt: string;
  endedAt?: string;
  status: Status;
  costUsd?: number;
  numTurns?: number;
  usage?: { input: number; output: number; cacheRead: number; cacheWrite: number };
  /** File with every SDK message of this stage, one JSON object per line. */
  transcript?: string;
  summary?: string;
  output?: unknown;
  error?: string;
  /** Files copied out of the sandbox for this stage, relative to the run directory. */
  artifacts?: string[];
};

export type RunEvent = { at: string; message: string; url?: string };

export type RunData = {
  id: string;
  repo: string;
  issue: { number: number; title: string; url: string };
  startedAt: string;
  endedAt?: string;
  status: Status;
  pullRequest?: { number: number; url: string };
  costUsd: number;
  stages: StageData[];
  events: RunEvent[];
  otel?: { traceId: string };
};

/** Records one factory run on disk: run.json, a transcript per agent, artifacts, and index.html. */
export class RunTrace {
  readonly dir: string;
  readonly data: RunData;
  readonly telemetry: Telemetry;
  readonly sessionTotals = new Map<string, Record<'cost' | 'input' | 'output' | 'cacheRead' | 'cacheWrite', number>>();
  private seq = 0;

  constructor(data: Omit<RunData, 'stages' | 'events' | 'costUsd' | 'status' | 'startedAt'>, telemetry: Telemetry) {
    this.dir = join(RUNS_DIR, data.id);
    mkdirSync(this.dir, { recursive: true });
    this.telemetry = telemetry;
    this.data = { ...data, startedAt: new Date().toISOString(), status: 'running', costUsd: 0, stages: [], events: [] };
    const traceId = telemetry.traceId;
    if (traceId) this.data.otel = { traceId };
    this.save();
  }

  event(message: string, url?: string): void {
    this.data.events.push({ at: new Date().toISOString(), message, url });
    console.log(`\x1b[36m●\x1b[0m ${message}${url ? ` \x1b[2m${url}\x1b[0m` : ''}`);
    this.save();
  }

  stage(name: string, info: Partial<StageData> = {}): StageTrace {
    const id = `${String(++this.seq).padStart(2, '0')}-${name}`;
    const data: StageData = { id, name, startedAt: new Date().toISOString(), status: 'running', ...info };
    this.data.stages.push(data);
    this.save();
    return new StageTrace(this, data);
  }

  finish(status: Status): void {
    this.data.status = status;
    this.data.endedAt = new Date().toISOString();
    this.save();
  }

  save(): void {
    this.data.costUsd = this.data.stages.reduce((sum, stage) => sum + (stage.costUsd ?? 0), 0);
    writeFileSync(join(this.dir, 'run.json'), JSON.stringify(this.data, null, 2));
    writeFileSync(join(this.dir, 'index.html'), renderRunHtml(this.dir, this.data));
  }
}

export class StageTrace {
  readonly run: RunTrace;
  readonly data: StageData;
  readonly span: ReturnType<Telemetry['startStage']>;

  constructor(run: RunTrace, data: StageData) {
    this.run = run;
    this.data = data;
    this.span = run.telemetry.startStage(data);
  }

  get artifactsDir(): string {
    return join(this.run.dir, 'artifacts', this.data.id);
  }

  update(info: Partial<StageData>): void {
    Object.assign(this.data, info);
    this.run.save();
  }

  /** Appends one SDK message to the transcript and prints a one-line summary. */
  record(message: SDKMessage): void {
    if (!this.data.transcript) this.data.transcript = `${this.data.id}.jsonl`;
    appendFileSync(
      join(this.run.dir, this.data.transcript),
      `${JSON.stringify({ at: new Date().toISOString(), message })}\n`,
    );
    printMessage(this.data.agent ?? this.data.name, message);

    if (message.type === 'system' && message.subtype === 'init') {
      this.update({ sessionId: message.session_id, model: message.model });
    }
    if (message.type === 'result') {
      // A resumed session reports totals that include its earlier runs, so keep only the difference.
      const total = { cost: message.total_cost_usd, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
      for (const usage of Object.values(message.modelUsage ?? {})) {
        total.input += usage.inputTokens;
        total.output += usage.outputTokens;
        total.cacheRead += usage.cacheReadInputTokens;
        total.cacheWrite += usage.cacheCreationInputTokens;
      }
      const previous = this.run.sessionTotals.get(message.session_id);
      this.run.sessionTotals.set(message.session_id, total);
      const delta = (key: keyof typeof total) => Math.max(0, total[key] - (previous?.[key] ?? 0));
      this.update({
        costUsd: (this.data.costUsd ?? 0) + delta('cost'),
        numTurns: (this.data.numTurns ?? 0) + message.num_turns,
        usage: {
          input: (this.data.usage?.input ?? 0) + delta('input'),
          output: (this.data.usage?.output ?? 0) + delta('output'),
          cacheRead: (this.data.usage?.cacheRead ?? 0) + delta('cacheRead'),
          cacheWrite: (this.data.usage?.cacheWrite ?? 0) + delta('cacheWrite'),
        },
      });
    }
  }

  log(text: string): void {
    if (!this.data.transcript) this.data.transcript = `${this.data.id}.jsonl`;
    appendFileSync(
      join(this.run.dir, this.data.transcript),
      `${JSON.stringify({ at: new Date().toISOString(), log: text })}\n`,
    );
  }

  addArtifacts(paths: string[]): void {
    this.update({ artifacts: [...(this.data.artifacts ?? []), ...paths] });
  }

  end(status: Status, info: Partial<StageData> = {}): void {
    this.update({ ...info, status, endedAt: new Date().toISOString() });
    this.run.telemetry.endStage(this.span, this.data);
  }
}
