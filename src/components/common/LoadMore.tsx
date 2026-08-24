import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";

interface LoadMoreProps {
  hasMore: boolean;
  isLoading: boolean;
  onLoadMore: () => void;
}

/**
 * Infinite-scroll sentinel with a "load more" button fallback.
 * Renders nothing once the list is fully loaded.
 */
export const LoadMore = ({ hasMore, isLoading, onLoadMore }: LoadMoreProps) => {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isLoading) onLoadMore();
      },
      { rootMargin: "300px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, isLoading, onLoadMore]);

  if (!hasMore) return null;

  return (
    <div ref={ref} className="flex justify-center py-4">
      {isLoading ? (
        <Loader2 className="w-5 h-5 animate-spin text-primary" />
      ) : (
        <Button variant="outline" size="sm" onClick={onLoadMore}>
          {t("loadMore")}
        </Button>
      )}
    </div>
  );
};
