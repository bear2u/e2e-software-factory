import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';

const COLORS: Record<string, string> = {
  planner: '\x1b[35m',
  implementer: '\x1b[34m',
  reviewer: '\x1b[33m',
  merger: '\x1b[32m',
};

function oneLine(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

export function describeToolInput(name: string, input: Record<string, unknown>): string {
  const pick = input.command ?? input.file_path ?? input.pattern ?? input.url ?? input.query ?? input.description;
  if (typeof pick === 'string') return pick;
  return JSON.stringify(input);
}

/** Prints a compact live view of what an agent is doing. The full message goes to the transcript. */
export function printMessage(agent: string, message: SDKMessage): void {
  if (process.env.FACTORY_QUIET) return;
  const color = COLORS[agent] ?? '\x1b[37m';
  const prefix = `${color}[${agent}]\x1b[0m`;
  if (message.type === 'assistant') {
    for (const block of message.message.content) {
      if (block.type === 'text' && block.text.trim()) console.log(`${prefix} ${oneLine(block.text)}`);
      if (block.type === 'tool_use') {
        const input = block.input as Record<string, unknown>;
        console.log(`${prefix} \x1b[2m→ ${block.name}\x1b[0m ${oneLine(describeToolInput(block.name, input), 140)}`);
      }
    }
  } else if (message.type === 'result') {
    const status = message.subtype === 'success' ? '\x1b[32mdone\x1b[0m' : `\x1b[31m${message.subtype}\x1b[0m`;
    console.log(
      `${prefix} ${status} in ${(message.duration_ms / 1000).toFixed(0)}s, ${message.num_turns} turns, $${message.total_cost_usd.toFixed(2)}`,
    );
  } else if (message.type === 'system' && message.subtype === 'init') {
    console.log(`${prefix} \x1b[2msession ${message.session_id} on ${message.model}\x1b[0m`);
  }
}
