/** Only immutable records present in the supplied historical state are eligible. */
export function trainingHistory(state) {
  const result = state.designs?.at(-1) || null;
  const input = result?.manifest?.inputs ?? result?.input ?? null;
  const modelId = input?.modelId ?? result?.modelId ?? state.models?.at(-1)?.id ?? '';
  const model = state.models?.find(record => record.id === modelId) || null;
  const config = model?.manifest?.inputs ?? null;
  return {result, input, modelId, config,
    functionText: typeof input?.function === 'string' ? input.function : '',
    temperature: typeof input?.temperature === 'number' ? input.temperature : ''};
}
