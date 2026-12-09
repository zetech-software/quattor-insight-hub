export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      calculations: {
        Row: {
          created_at: string
          dac20: number | null
          data: string
          densidade_amostra: number
          diferenca_volume: number | null
          dnf20: number | null
          fcct: number | null
          fcnf: number | null
          id: string
          massa_especifica_20_nf: number
          municipio_base: string | null
          numero_nf: string | null
          peso_liquido: number
          placa_ct: string | null
          qualidade_diff: number | null
          situacao: string | null
          situacao_seta: number | null
          temperatura_amostra: number
          temperatura_ct: number
          temperatura_estimada: number | null
          user_id: string
          v20: number | null
          valor_nf: number | null
          vct: number | null
          vct_max: number | null
          vct_min: number | null
          volume_atestado: number | null
          volume_nf: number
          volume_recebido: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dac20?: number | null
          data?: string
          densidade_amostra: number
          diferenca_volume?: number | null
          dnf20?: number | null
          fcct?: number | null
          fcnf?: number | null
          id?: string
          massa_especifica_20_nf: number
          municipio_base?: string | null
          numero_nf?: string | null
          peso_liquido: number
          placa_ct?: string | null
          qualidade_diff?: number | null
          situacao?: string | null
          situacao_seta?: number | null
          temperatura_amostra: number
          temperatura_ct: number
          temperatura_estimada?: number | null
          user_id: string
          v20?: number | null
          valor_nf?: number | null
          vct?: number | null
          vct_max?: number | null
          vct_min?: number | null
          volume_atestado?: number | null
          volume_nf: number
          volume_recebido?: number | null
        }
        Update: {
          created_at?: string
          dac20?: number | null
          data?: string
          densidade_amostra?: number
          diferenca_volume?: number | null
          dnf20?: number | null
          fcct?: number | null
          fcnf?: number | null
          id?: string
          massa_especifica_20_nf?: number
          municipio_base?: string | null
          numero_nf?: string | null
          peso_liquido?: number
          placa_ct?: string | null
          qualidade_diff?: number | null
          situacao?: string | null
          situacao_seta?: number | null
          temperatura_amostra?: number
          temperatura_ct?: number
          temperatura_estimada?: number | null
          user_id?: string
          v20?: number | null
          valor_nf?: number | null
          vct?: number | null
          vct_max?: number | null
          vct_min?: number | null
          volume_atestado?: number | null
          volume_nf?: number
          volume_recebido?: number | null
        }
        Relationships: []
      }
      content_items: {
        Row: {
          content_type: string
          created_at: string
          created_by: string | null
          description: string | null
          environment: string
          file_name: string | null
          file_url: string | null
          id: string
          is_active: boolean
          plan_code: string
          sort_order: number
          storage_path: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_type?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          environment?: string
          file_name?: string | null
          file_url?: string | null
          id?: string
          is_active?: boolean
          plan_code: string
          sort_order?: number
          storage_path?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          content_type?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          environment?: string
          file_name?: string | null
          file_url?: string | null
          id?: string
          is_active?: boolean
          plan_code?: string
          sort_order?: number
          storage_path?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      one_time_access: {
        Row: {
          created_at: string
          environment: string
          expires_at: string
          id: string
          plan_code: string
          starts_at: string
          stripe_checkout_session_id: string
          stripe_customer_id: string | null
          stripe_payment_intent_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          environment: string
          expires_at: string
          id?: string
          plan_code: string
          starts_at?: string
          stripe_checkout_session_id: string
          stripe_customer_id?: string | null
          stripe_payment_intent_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          environment?: string
          expires_at?: string
          id?: string
          plan_code?: string
          starts_at?: string
          stripe_checkout_session_id?: string
          stripe_customer_id?: string | null
          stripe_payment_intent_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      payment_events: {
        Row: {
          attempts: number
          created_at: string
          environment: string
          error: string | null
          event_id: string
          event_type: string
          id: string
          payload: Json | null
          processed_at: string | null
          received_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          environment: string
          error?: string | null
          event_id: string
          event_type: string
          id?: string
          payload?: Json | null
          processed_at?: string | null
          received_at?: string
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          environment?: string
          error?: string | null
          event_id?: string
          event_type?: string
          id?: string
          payload?: Json | null
          processed_at?: string | null
          received_at?: string
          status?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          cnpj: string | null
          company_name: string | null
          created_at: string
          full_name: string | null
          id: string
          is_active: boolean
          municipio: string | null
          must_change_password: boolean
          phone: string | null
          uf: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          cnpj?: string | null
          company_name?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          is_active?: boolean
          municipio?: string | null
          must_change_password?: boolean
          phone?: string | null
          uf?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          cnpj?: string | null
          company_name?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          is_active?: boolean
          municipio?: string | null
          must_change_password?: boolean
          phone?: string | null
          uf?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      recurring_checkout_holds: {
        Row: {
          environment: string
          expires_at: string
          id: string
          product_family: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          environment: string
          expires_at: string
          id?: string
          product_family: string
          user_id: string
        }
        Update: {
          environment?: string
          expires_at?: string
          id?: string
          product_family?: string
          user_id?: string
        }
        Relationships: []
      }
      regina_interactions: {
        Row: {
          created_at: string
          id: string
          origin: string
          question: string
          status: Database["public"]["Enums"]["regina_interaction_status"]
          topic: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          origin?: string
          question: string
          status?: Database["public"]["Enums"]["regina_interaction_status"]
          topic?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          origin?: string
          question?: string
          status?: Database["public"]["Enums"]["regina_interaction_status"]
          topic?: string
          user_id?: string
        }
        Relationships: []
      }
      staff_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          initial_password_hash: string | null
          invited_by: string
          invited_role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          initial_password_hash?: string | null
          invited_by: string
          invited_role: string
          user_id: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          initial_password_hash?: string | null
          invited_by?: string
          invited_role?: string
          user_id?: string
        }
        Relationships: []
      }
      subscription_plans: {
        Row: {
          amount_cents: number | null
          billing_period: string
          code: string
          created_at: string
          currency: string
          description: string | null
          environment: string
          features: string[]
          id: string
          is_active: boolean
          is_recommended: boolean
          name: string
          payment_mode: string
          sort_order: number
          stripe_price_id: string | null
          stripe_product_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number | null
          billing_period?: string
          code: string
          created_at?: string
          currency?: string
          description?: string | null
          environment?: string
          features?: string[]
          id?: string
          is_active?: boolean
          is_recommended?: boolean
          name: string
          payment_mode?: string
          sort_order?: number
          stripe_price_id?: string | null
          stripe_product_id?: string | null
          updated_at?: string
        }
        Update: {
          amount_cents?: number | null
          billing_period?: string
          code?: string
          created_at?: string
          currency?: string
          description?: string | null
          environment?: string
          features?: string[]
          id?: string
          is_active?: boolean
          is_recommended?: boolean
          name?: string
          payment_mode?: string
          sort_order?: number
          stripe_price_id?: string | null
          stripe_product_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          billing_period: string | null
          cancel_at_period_end: boolean
          cancelled_at: string | null
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          environment: string | null
          expires_at: string | null
          id: string
          plan_code: string | null
          plan_name: string
          product_family: string | null
          starts_at: string
          status: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id: string | null
          stripe_price_id: string | null
          stripe_product_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          billing_period?: string | null
          cancel_at_period_end?: boolean
          cancelled_at?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string | null
          expires_at?: string | null
          id?: string
          plan_code?: string | null
          plan_name?: string
          product_family?: never
          starts_at?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_price_id?: string | null
          stripe_product_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          billing_period?: string | null
          cancel_at_period_end?: boolean
          cancelled_at?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string | null
          expires_at?: string | null
          id?: string
          plan_code?: string | null
          plan_name?: string
          product_family?: never
          starts_at?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_price_id?: string | null
          stripe_product_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ticket_attachments: {
        Row: {
          created_at: string
          file_name: string
          id: string
          message_id: string
          mime_type: string | null
          size_bytes: number | null
          storage_path: string
          ticket_id: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          message_id: string
          mime_type?: string | null
          size_bytes?: number | null
          storage_path: string
          ticket_id: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          message_id?: string
          mime_type?: string | null
          size_bytes?: number | null
          storage_path?: string
          ticket_id?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_attachments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "ticket_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ticket_attachments_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_messages: {
        Row: {
          author_id: string
          author_is_support: boolean
          author_name: string | null
          body: string
          created_at: string
          id: string
          is_internal: boolean
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          author_is_support?: boolean
          author_name?: string | null
          body: string
          created_at?: string
          id?: string
          is_internal?: boolean
          ticket_id: string
        }
        Update: {
          author_id?: string
          author_is_support?: boolean
          author_name?: string | null
          body?: string
          created_at?: string
          id?: string
          is_internal?: boolean
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_reads: {
        Row: {
          last_read_at: string
          ticket_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_read_at?: string
          ticket_id: string
          user_id: string
        }
        Update: {
          last_read_at?: string
          ticket_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_reads_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      tickets: {
        Row: {
          assigned_name: string | null
          assigned_to: string | null
          category: string
          closed_at: string | null
          created_at: string
          id: string
          last_message_at: string
          priority: Database["public"]["Enums"]["ticket_priority"]
          requester_company: string | null
          requester_email: string | null
          requester_id: string
          requester_name: string | null
          requester_role: string | null
          status: Database["public"]["Enums"]["ticket_status"]
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_name?: string | null
          assigned_to?: string | null
          category?: string
          closed_at?: string | null
          created_at?: string
          id?: string
          last_message_at?: string
          priority?: Database["public"]["Enums"]["ticket_priority"]
          requester_company?: string | null
          requester_email?: string | null
          requester_id: string
          requester_name?: string | null
          requester_role?: string | null
          status?: Database["public"]["Enums"]["ticket_status"]
          subject: string
          updated_at?: string
        }
        Update: {
          assigned_name?: string | null
          assigned_to?: string | null
          category?: string
          closed_at?: string | null
          created_at?: string
          id?: string
          last_message_at?: string
          priority?: Database["public"]["Enums"]["ticket_priority"]
          requester_company?: string | null
          requester_email?: string | null
          requester_id?: string
          requester_name?: string | null
          requester_role?: string | null
          status?: Database["public"]["Enums"]["ticket_status"]
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_dashboard_stats: { Args: { _days: number }; Returns: Json }
      admin_dashboard_usage_clients: {
        Args: { _as_of: string; _days: number; _page: number }
        Returns: Json
      }
      calculation_history_page: {
        Args: {
          p_before_created_at?: string
          p_before_id?: string
          p_limit?: number
          p_search?: string
        }
        Returns: Json
      }
      calculation_history_stats: { Args: { p_search?: string }; Returns: Json }
      clear_must_change_password: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      has_admin_area_access: { Args: { _user_id: string }; Returns: boolean }
      has_paid_plan_access:
        | { Args: { _plan_code: string }; Returns: boolean }
        | {
            Args: { _environment: string; _plan_code: string }
            Returns: boolean
          }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_staff_read_access: { Args: { _user_id: string }; Returns: boolean }
      is_pending_staff_invitation: {
        Args: { _user_id: string }
        Returns: boolean
      }
      recurring_product_family: {
        Args: { _plan_code: string }
        Returns: string
      }
      register_staff_invitation: {
        Args: {
          _actor: string
          _email: string
          _full_name: string
          _nonce: string
          _recipient: string
          _role: string
        }
        Returns: undefined
      }
      reserve_recurring_checkout: {
        Args: { _environment: string; _plan_code: string; _user_id: string }
        Returns: string
      }
      staff_invitation_preflight: {
        Args: { _actor: string; _email: string }
        Returns: string
      }
    }
    Enums: {
      app_role: "admin" | "client" | "manager" | "support" | "tech"
      regina_interaction_status: "pendente" | "respondida" | "falha"
      subscription_status: "active" | "trial" | "expired" | "cancelled"
      ticket_priority: "baixa" | "normal" | "alta" | "urgente"
      ticket_status:
        | "aberto"
        | "em_atendimento"
        | "aguardando_cliente"
        | "resolvido"
        | "fechado"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "client", "manager", "support", "tech"],
      regina_interaction_status: ["pendente", "respondida", "falha"],
      subscription_status: ["active", "trial", "expired", "cancelled"],
      ticket_priority: ["baixa", "normal", "alta", "urgente"],
      ticket_status: [
        "aberto",
        "em_atendimento",
        "aguardando_cliente",
        "resolvido",
        "fechado",
      ],
    },
  },
} as const
