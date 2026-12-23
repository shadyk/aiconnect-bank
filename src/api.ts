// The page's calls to the bank's server.

export async function post<T>(path: string, body: unknown = {}, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal,
  });
  const answer = await response.json() as T & { error?: string };
  if (!response.ok) {
    throw new Error(answer.error ?? 'The bank did not answer.');
  }
  return answer;
}
