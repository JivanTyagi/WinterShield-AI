import { GoogleGenAI } from "@google/genai";

export function gemini(config, client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, vertexai: false })) {
  const model = config.geminiModel;
  return {
    name: "gemini", model,
    async invoke({ system, prompt, tools, conversation, results, signal }) {
      const parts = results ? results.map(({ id, name, fact }) => ({
        functionResponse: { id, name, response: fact },
      })) : [{ text: prompt }];
      const contents = [...(conversation || []), { role: "user", parts }];
      const response = await client.models.generateContent({
        model, contents,
        config: {
          systemInstruction: system, maxOutputTokens: config.tokens, abortSignal: signal,
          httpOptions: { retryOptions: { attempts: 1 } },
          ...(tools.length && { tools: [{ functionDeclarations: tools.map(({ name, description, schema }) => ({
            name, description, parametersJsonSchema: schema,
          })) }] }),
        },
      });
      const candidate = response.candidates?.[0];
      const reply = candidate?.content;
      if (candidate?.finishReason !== "STOP" || !Array.isArray(reply?.parts)) return { blocked: true };
      return {
        text: reply.parts.filter(p => !p.thought).map(p => p.text || "").join(""),
        calls: reply.parts.filter(p => p.functionCall).map(p => {
          const { id, name, args } = p.functionCall;
          return { id, name, args: args ?? {} };
        }),
        stopReason: candidate.finishReason,
        usage: { inputTokens: response.usageMetadata?.promptTokenCount, outputTokens: response.usageMetadata?.candidatesTokenCount },
        // Preserve original parts, including thought signatures, only inside this request.
        conversation: [...contents, reply],
      };
    },
  };
}
