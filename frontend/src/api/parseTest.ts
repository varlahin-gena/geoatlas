import { apiFetch, apiFetchRaw } from './client';

export function fetchParseSamples(): Promise<unknown> {
  return apiFetch<unknown>('/api/parse-samples');
}

export function runParseTest(body: string, init?: RequestInit): Promise<Response> {
  return apiFetchRaw('/api/parse-test', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body,
    ...init,
  });
}
