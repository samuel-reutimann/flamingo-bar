
export interface ActiveQueryInput {
  readonly previous: string;
  readonly available: readonly string[];
  readonly followedKey: string | undefined;
}

export function resolveActiveQuery(input: ActiveQueryInput): string {
  if (input.previous === '') {
    return '';
  }
  if (input.available.includes(input.previous)) {
    return input.previous;
  }
  const followed = input.followedKey;
  if (followed !== undefined && followed !== '' && input.available.includes(followed)) {
    return followed;
  }
  return '';
}
