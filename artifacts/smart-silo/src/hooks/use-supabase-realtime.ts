import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createClient, type RealtimeChannel } from "@supabase/supabase-js";
import {
  getGetDashboardSummaryQueryKey,
  getListReadingsQueryKey,
  getListAlertsQueryKey,
} from "@workspace/api-client-react";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as
  | string
  | undefined;

/**
 * Subscribes to Supabase Realtime on `readings` and `alerts` so the dashboard
 * refreshes when ESP32 (or another client) inserts rows via Supabase REST.
 */
export function useSupabaseRealtime() {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!supabaseUrl || !supabaseAnonKey) return;

    const supabase = createClient(supabaseUrl, supabaseAnonKey);
    let channel: RealtimeChannel;

    const invalidate = () => {
      void queryClient.invalidateQueries({
        queryKey: getGetDashboardSummaryQueryKey(),
      });
      void queryClient.invalidateQueries({ queryKey: getListReadingsQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getListAlertsQueryKey() });
    };

    channel = supabase
      .channel("smart-silo")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "readings" },
        invalidate,
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "alerts" },
        invalidate,
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);
}
