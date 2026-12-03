import { useQuery } from '@tanstack/react-query';
import { get } from '../api/client';

/** Counts for the signed-in student's own content, including posts waiting for moderator approval. */
export function useSummary(enabled = true) {
  return useQuery({ queryKey: ['me-summary'], queryFn: () => get('/me/summary'), enabled });
}

/** Total posts (reviews, mid-semester ratings, uploads) waiting for a moderator. */
export const waitingTotal = (summary) =>
  summary?.waiting ? summary.waiting.reviews + summary.waiting.midterms + summary.waiting.uploads : 0;
