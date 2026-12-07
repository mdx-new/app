/** A change sent to the server: refreshes what it affects and says how it went. */
import { type QueryKey, useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../api.ts';
import { useToast } from './toast.tsx';

interface Options<Result> {
  /** What to reload afterwards. */
  refresh?: QueryKey[];
  /** The confirmation to show. */
  done?: string;
  onDone?(result: Result): void;
  /** The screen shows the error itself, next to the form. */
  inline?: boolean;
}

export function useAction<Input = void, Result = unknown>(
  run: (input: Input) => Promise<Result>,
  options: Options<Result> = {},
) {
  const client = useQueryClient();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: run,
    onSuccess: async (result) => {
      await Promise.all((options.refresh ?? []).map((queryKey) => client.invalidateQueries({ queryKey })));
      if (options.done) toast(options.done);
      options.onDone?.(result);
    },
    onError: (error) => {
      if (!options.inline) toast(error.message, 'danger');
    },
  });
  const problem = mutation.error instanceof ApiError ? mutation.error.problem : null;
  return {
    run: mutation.mutate,
    busy: mutation.isPending,
    problem,
    /** The error for one form field, or for the form as a whole when no field is given. */
    errorFor: (field?: string) =>
      problem && (problem.field || undefined) === field ? problem.detail : undefined,
    reset: mutation.reset,
  };
}
