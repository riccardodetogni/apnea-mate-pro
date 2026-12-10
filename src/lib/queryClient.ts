import { QueryClient } from "@tanstack/react-query";

/**
 * The app-wide React Query client. It lives in its own module so that code
 * outside React components (lib helpers, mutation handlers) can refresh
 * cached lists through `refreshData` without threading `useQueryClient` around.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2 * 60 * 1000, // 2 minutes
      gcTime: 10 * 60 * 1000, // 10 minutes
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
});
