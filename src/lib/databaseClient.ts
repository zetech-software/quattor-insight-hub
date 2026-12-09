import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";

// Keep migration-owned RPC definitions separate from regenerated Cloud types.
// The content_items.environment column comes from migration 0016 and is not
// in the generated types yet; it is added here until the platform regenerates them.
type ApplicationDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Functions" | "Tables"> & {
    Tables: Omit<Database["public"]["Tables"], "content_items"> & {
      content_items: Omit<Database["public"]["Tables"]["content_items"], "Row" | "Insert" | "Update"> & {
        Row: Database["public"]["Tables"]["content_items"]["Row"] & { environment: string };
        Insert: Database["public"]["Tables"]["content_items"]["Insert"] & { environment?: string };
        Update: Database["public"]["Tables"]["content_items"]["Update"] & { environment?: string };
      };
    };
    Functions: Database["public"]["Functions"] & {
      calculation_history_page: {
        Args: {
          p_search?: string;
          p_limit?: number;
          p_before_created_at?: string;
          p_before_id?: string;
        };
        Returns: Json;
      };
      calculation_history_stats: {
        Args: { p_search?: string };
        Returns: Json;
      };
      admin_dashboard_stats: {
        Args: { _days: number };
        Returns: Json;
      };
      admin_dashboard_usage_clients: {
        Args: { _days: number; _page: number; _as_of: string };
        Returns: Json;
      };
    };
  };
};

// Reuse the existing authenticated client; this changes only its static type.
export const databaseClient = supabase as unknown as SupabaseClient<ApplicationDatabase>;