import { GetParametersCommand } from "@aws-sdk/client-ssm";

export async function loadSecrets(ssm, env) {
  const useGemini = env.AI_PROVIDER === "gemini" || env.AI_FALLBACK_ENABLED === "true";
  const names = [env.ORS_PARAMETER_NAME];
  if (useGemini) names.push(env.GEMINI_PARAMETER_NAME);
  if (names.some(name => !name) || new Set(names).size !== names.length) throw Error("Invalid parameter configuration");
  const { Parameters = [] } = await ssm.send(new GetParametersCommand({
    Names: names, WithDecryption: true,
  }), { abortSignal: AbortSignal.timeout(3000) });
  function read(name) {
    return Parameters.find(p => p.Name === name && p.Type === "SecureString")?.Value?.trim();
  }
  const ors = read(env.ORS_PARAMETER_NAME);
  if (!ors) throw Error("Required routing parameter unavailable");
  return { ors, geminiKey: useGemini ? read(env.GEMINI_PARAMETER_NAME) : undefined, useGemini };
}
