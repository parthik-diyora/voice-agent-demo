import { ChatOpenAI } from "@langchain/openai";
import { config } from "../config.js";

export function chatModel(temperature = 0.2): ChatOpenAI {
  return new ChatOpenAI({
    apiKey: config.openaiKey,
    model: config.chatModel,
    temperature,
    configuration: { baseURL: config.openaiBaseURL },
  });
}

/** Ask the model for JSON and parse it, tolerating code fences. */
export async function invokeJson<T>(system: string, user: string, temperature = 0): Promise<T> {
  const res = await chatModel(temperature).invoke(
    [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    { response_format: { type: "json_object" } } as any,
  );
  const raw = String(res.content).replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  return JSON.parse(raw) as T;
}
