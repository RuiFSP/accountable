/** The Copilot's one route: one turn of the conversation at a time.
 *
 * Messages go in the shape the backend's route accepts — the user's words,
 * the assistant's replies with any tool calls, and the tool results they ask
 * for — and the assistant's message comes back: text to show, or the calls
 * the panel runs itself (copilot decision 1).
 */

import { post } from "./client";

/** One call the assistant wants run: an id, its name and its arguments. */
export interface CopilotToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export type CopilotRole = "user" | "assistant" | "tool";

export interface CopilotMessage {
  role: CopilotRole;
  content?: string | null;
  tool_calls?: CopilotToolCall[];
  /** Which call a tool result answers, with the tool's name beside it. */
  tool_call_id?: string;
  name?: string;
  /** The panel's own mark that a step failed; the route reads it as one
   * more field it does not use. */
  error?: boolean;
}

export interface CopilotReply {
  message: {
    role: "assistant";
    content: string | null;
    tool_calls?: CopilotToolCall[];
  };
}

/** One turn: the conversation in, the assistant's message out. */
export function turn(messages: CopilotMessage[]): Promise<CopilotReply> {
  return post<CopilotReply>("/api/copilot", { messages });
}
