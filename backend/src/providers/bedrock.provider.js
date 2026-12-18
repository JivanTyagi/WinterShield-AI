import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";

export function runtimeOptions(region, env = process.env) {
  const token = env.AWS_BEARER_TOKEN_BEDROCK?.trim();
  // With no local token the SDK resolves the profile, temporary credentials or role.
  return {
    region, maxAttempts: 1, ignoreConfiguredEndpointUrls: true,
    ...(token && !env.AWS_LAMBDA_FUNCTION_NAME
      ? { token: { token }, authSchemePreference: ["httpBearerAuth"] }
      : { authSchemePreference: ["sigv4"] }),
  };
}

export function bedrock(config, client = new BedrockRuntimeClient(runtimeOptions(config.region))) {
  const { model, tokens } = config;
  return {
    name: "bedrock", model,
    async invoke({ system, prompt, tools, conversation, results, signal }) {
      // Only a direct foundation model ID is allowed. No provisioned throughput ARNs.
      if (!/^[a-z0-9-]+\.[a-z0-9-]+(:\d+)?$/.test(model) || !/^[a-z]{2}(-[a-z]+)+-\d$/.test(config.region)) {
        throw new Error("Invalid configuration", { cause: "configuration" });
      }
      const content = results ? results.map(({ id, fact }) => ({
        toolResult: { toolUseId: id, content: [{ json: fact }] },
      })) : [{ text: prompt }];
      const messages = [...(conversation || []), { role: "user", content }];
      const command = new ConverseCommand({
        modelId: model, messages, system: [{ text: system }],
        inferenceConfig: { maxTokens: tokens, temperature: 0 },
        ...(tools.length && { toolConfig: { tools: tools.map(({ name, description, schema }) => ({
          toolSpec: { name, description, inputSchema: { json: schema } },
        })) } }),
      });
      const { output, stopReason, usage } = await client.send(command, { abortSignal: signal });
      const message = output?.message;
      if (!["end_turn", "tool_use"].includes(stopReason) || message?.role !== "assistant" ||
          !Array.isArray(message.content)) return { blocked: true, stopReason };
      const calls = message.content.filter(p => p.toolUse).map(({ toolUse }) => ({
        id: toolUse.toolUseId, name: toolUse.name, args: toolUse.input,
      }));
      if ((stopReason === "tool_use") !== Boolean(calls.length) || calls.some(c => !c.id)) return { blocked: true };
      return {
        text: message.content.map(p => p.text || "").join(""), calls, stopReason, usage,
        conversation: [...messages, message],
      };
    },
  };
}
