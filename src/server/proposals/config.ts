import { createOpenRouterProvider, defaultOpenRouterModel, modelSlug } from "./openrouter";
import { syntheticProvider, type AdaptationProvider } from "./provider";

export function configuredProvider(selected: string | undefined, key?: string, configuredModel?: string): AdaptationProvider | null {
  const name = selected?.trim();
  if (!name || name === syntheticProvider.provider) return syntheticProvider;
  const model = configuredModel?.trim() || defaultOpenRouterModel;
  return name === "openrouter" && key?.trim() && modelSlug.test(model) ? createOpenRouterProvider(key.trim(), model) : null;
}
