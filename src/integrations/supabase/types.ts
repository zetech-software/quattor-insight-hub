export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "calculations": {
                  Row: {
                    "created_at": string,"dac20": number | null,"data": string,"densidade_amostra": number,"diferenca_volume": number | null,"dnf20": number | null,"fcct": number | null,"fcnf": number | null,"id": string,"massa_especifica_20_nf": number,"municipio_base": string | null,"numero_nf": string | null,"peso_liquido": number,"placa_ct": string | null,"qualidade_diff": number | null,"situacao": string | null,"situacao_seta": number | null,"temperatura_amostra": number,"temperatura_ct": number,"temperatura_estimada": number | null,"user_id": string,"v20": number | null,"valor_nf": number | null,"vct": number | null,"vct_max": number | null,"vct_min": number | null,"volume_atestado": number | null,"volume_nf": number,"volume_recebido": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"dac20"?: number | null,"data"?: string,"densidade_amostra": number,"diferenca_volume"?: number | null,"dnf20"?: number | null,"fcct"?: number | null,"fcnf"?: number | null,"id"?: string,"massa_especifica_20_nf": number,"municipio_base"?: string | null,"numero_nf"?: string | null,"peso_liquido": number,"placa_ct"?: string | null,"qualidade_diff"?: number | null,"situacao"?: string | null,"situacao_seta"?: number | null,"temperatura_amostra": number,"temperatura_ct": number,"temperatura_estimada"?: number | null,"user_id": string,"v20"?: number | null,"valor_nf"?: number | null,"vct"?: number | null,"vct_max"?: number | null,"vct_min"?: number | null,"volume_atestado"?: number | null,"volume_nf": number,"volume_recebido"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"dac20"?: number | null,"data"?: string,"densidade_amostra"?: number,"diferenca_volume"?: number | null,"dnf20"?: number | null,"fcct"?: number | null,"fcnf"?: number | null,"id"?: string,"massa_especifica_20_nf"?: number,"municipio_base"?: string | null,"numero_nf"?: string | null,"peso_liquido"?: number,"placa_ct"?: string | null,"qualidade_diff"?: number | null,"situacao"?: string | null,"situacao_seta"?: number | null,"temperatura_amostra"?: number,"temperatura_ct"?: number,"temperatura_estimada"?: number | null,"user_id"?: string,"v20"?: number | null,"valor_nf"?: number | null,"vct"?: number | null,"vct_max"?: number | null,"vct_min"?: number | null,"volume_atestado"?: number | null,"volume_nf"?: number,"volume_recebido"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"course_modules": {
                  Row: {
                    "code": string,"created_at": string,"description": string | null,"duration_minutes": number,"is_published": boolean,"sort_order": number,"title": string,"updated_at": string,"video_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"description"?: string | null,"duration_minutes"?: number,"is_published"?: boolean,"sort_order"?: number,"title": string,"updated_at"?: string,"video_url"?: string | null
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"description"?: string | null,"duration_minutes"?: number,"is_published"?: boolean,"sort_order"?: number,"title"?: string,"updated_at"?: string,"video_url"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"diesel_usage": {
                  Row: {
                    "period_start": string,"updated_at": string,"used": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "period_start": string,"updated_at"?: string,"used"?: number,"user_id": string
                  }
                  Update: {
                    "period_start"?: string,"updated_at"?: string,"used"?: number,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"diesel_usage_requests": {
                  Row: {
                    "calculation_id": string,"created_at": string,"payload_hash": string,"period_start": string,"request_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calculation_id": string,"created_at"?: string,"payload_hash": string,"period_start": string,"request_id": string,"user_id": string
                  }
                  Update: {
                    "calculation_id"?: string,"created_at"?: string,"payload_hash"?: string,"period_start"?: string,"request_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"news_posts": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"is_published": boolean,"published_at": string | null,"summary": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"is_published"?: boolean,"published_at"?: string | null,"summary"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"is_published"?: boolean,"published_at"?: string | null,"summary"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"payment_events": {
                  Row: {
                    "attempts": number,"created_at": string,"environment": string,"error": string | null,"event_id": string,"event_type": string,"id": string,"payload": Json | null,"processed_at": string | null,"received_at": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"environment": string,"error"?: string | null,"event_id": string,"event_type": string,"id"?: string,"payload"?: Json | null,"processed_at"?: string | null,"received_at"?: string,"status"?: string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"environment"?: string,"error"?: string | null,"event_id"?: string,"event_type"?: string,"id"?: string,"payload"?: Json | null,"processed_at"?: string | null,"received_at"?: string,"status"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"cnpj": string | null,"company_name": string | null,"created_at": string,"full_name": string | null,"id": string,"is_active": boolean,"municipio": string | null,"must_change_password": boolean,"password_change_required_at": string,"phone": string | null,"uf": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"cnpj"?: string | null,"company_name"?: string | null,"created_at"?: string,"full_name"?: string | null,"id"?: string,"is_active"?: boolean,"municipio"?: string | null,"must_change_password"?: boolean,"password_change_required_at"?: string,"phone"?: string | null,"uf"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "avatar_url"?: string | null,"cnpj"?: string | null,"company_name"?: string | null,"created_at"?: string,"full_name"?: string | null,"id"?: string,"is_active"?: boolean,"municipio"?: string | null,"must_change_password"?: boolean,"password_change_required_at"?: string,"phone"?: string | null,"uf"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"regina_interactions": {
                  Row: {
                    "created_at": string,"id": string,"input_tokens": number | null,"origin": string,"output_tokens": number | null,"question": string,"status": Database["public"]['Enums']["regina_interaction_status"],"topic": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"input_tokens"?: number | null,"origin"?: string,"output_tokens"?: number | null,"question": string,"status"?: Database["public"]['Enums']["regina_interaction_status"],"topic"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"input_tokens"?: number | null,"origin"?: string,"output_tokens"?: number | null,"question"?: string,"status"?: Database["public"]['Enums']["regina_interaction_status"],"topic"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"stripe_contracts": {
                  Row: {
                    "access_until": string | null,"cancel_at_period_end": boolean,"customer_id": string | null,"environment": string,"mode": string,"object_id": string,"plan_code": string,"price_id": string,"product_id": string,"status": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access_until"?: string | null,"cancel_at_period_end"?: boolean,"customer_id"?: string | null,"environment": string,"mode": string,"object_id": string,"plan_code": string,"price_id": string,"product_id": string,"status": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "access_until"?: string | null,"cancel_at_period_end"?: boolean,"customer_id"?: string | null,"environment"?: string,"mode"?: string,"object_id"?: string,"plan_code"?: string,"price_id"?: string,"product_id"?: string,"status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"stripe_webhook_leases": {
                  Row: {
                    "environment": string,"expires_at": string,"object_id": string,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "environment": string,"expires_at": string,"object_id": string,"token": string
                  }
                  Update: {
                    "environment"?: string,"expires_at"?: string,"object_id"?: string,"token"?: string
                  }
                  Relationships: [
                    
                  ]
                },"subscription_plans": {
                  Row: {
                    "amount_cents": number | null,"billing_period": string,"checkout_mode": string,"code": string,"created_at": string,"currency": string,"description": string | null,"environment": string,"features": (string)[],"id": string,"is_active": boolean,"is_recommended": boolean,"monthly_calculation_limit": number | null,"name": string,"product": string,"sort_order": number,"stripe_price_id": string | null,"stripe_product_id": string | null,"unlimited_calculations": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents"?: number | null,"billing_period"?: string,"checkout_mode"?: string,"code": string,"created_at"?: string,"currency"?: string,"description"?: string | null,"environment"?: string,"features"?: (string)[],"id"?: string,"is_active"?: boolean,"is_recommended"?: boolean,"monthly_calculation_limit"?: number | null,"name": string,"product"?: string,"sort_order"?: number,"stripe_price_id"?: string | null,"stripe_product_id"?: string | null,"unlimited_calculations"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "amount_cents"?: number | null,"billing_period"?: string,"checkout_mode"?: string,"code"?: string,"created_at"?: string,"currency"?: string,"description"?: string | null,"environment"?: string,"features"?: (string)[],"id"?: string,"is_active"?: boolean,"is_recommended"?: boolean,"monthly_calculation_limit"?: number | null,"name"?: string,"product"?: string,"sort_order"?: number,"stripe_price_id"?: string | null,"stripe_product_id"?: string | null,"unlimited_calculations"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"subscriptions": {
                  Row: {
                    "billing_period": string | null,"cancel_at_period_end": boolean,"cancelled_at": string | null,"created_at": string,"current_period_end": string | null,"current_period_start": string | null,"environment": string | null,"expires_at": string | null,"id": string,"plan_code": string | null,"plan_name": string,"starts_at": string,"status": Database["public"]['Enums']["subscription_status"],"stripe_customer_id": string | null,"stripe_price_id": string | null,"stripe_product_id": string | null,"stripe_subscription_id": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_period"?: string | null,"cancel_at_period_end"?: boolean,"cancelled_at"?: string | null,"created_at"?: string,"current_period_end"?: string | null,"current_period_start"?: string | null,"environment"?: string | null,"expires_at"?: string | null,"id"?: string,"plan_code"?: string | null,"plan_name"?: string,"starts_at"?: string,"status"?: Database["public"]['Enums']["subscription_status"],"stripe_customer_id"?: string | null,"stripe_price_id"?: string | null,"stripe_product_id"?: string | null,"stripe_subscription_id"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "billing_period"?: string | null,"cancel_at_period_end"?: boolean,"cancelled_at"?: string | null,"created_at"?: string,"current_period_end"?: string | null,"current_period_start"?: string | null,"environment"?: string | null,"expires_at"?: string | null,"id"?: string,"plan_code"?: string | null,"plan_name"?: string,"starts_at"?: string,"status"?: Database["public"]['Enums']["subscription_status"],"stripe_customer_id"?: string | null,"stripe_price_id"?: string | null,"stripe_product_id"?: string | null,"stripe_subscription_id"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"ticket_attachments": {
                  Row: {
                    "created_at": string,"file_name": string,"id": string,"message_id": string,"mime_type": string | null,"size_bytes": number | null,"storage_path": string,"ticket_id": string,"uploaded_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"file_name": string,"id"?: string,"message_id": string,"mime_type"?: string | null,"size_bytes"?: number | null,"storage_path": string,"ticket_id": string,"uploaded_by": string
                  }
                  Update: {
                    "created_at"?: string,"file_name"?: string,"id"?: string,"message_id"?: string,"mime_type"?: string | null,"size_bytes"?: number | null,"storage_path"?: string,"ticket_id"?: string,"uploaded_by"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_attachments_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "ticket_messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_attachments_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"ticket_messages": {
                  Row: {
                    "author_id": string,"author_is_support": boolean,"author_name": string | null,"body": string,"created_at": string,"id": string,"is_internal": boolean,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"author_is_support"?: boolean,"author_name"?: string | null,"body": string,"created_at"?: string,"id"?: string,"is_internal"?: boolean,"ticket_id": string
                  }
                  Update: {
                    "author_id"?: string,"author_is_support"?: boolean,"author_name"?: string | null,"body"?: string,"created_at"?: string,"id"?: string,"is_internal"?: boolean,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_messages_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"ticket_reads": {
                  Row: {
                    "last_read_at": string,"ticket_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "last_read_at"?: string,"ticket_id": string,"user_id": string
                  }
                  Update: {
                    "last_read_at"?: string,"ticket_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_reads_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"tickets": {
                  Row: {
                    "assigned_name": string | null,"assigned_to": string | null,"category": string,"closed_at": string | null,"created_at": string,"id": string,"last_message_at": string,"priority": Database["public"]['Enums']["ticket_priority"],"requester_company": string | null,"requester_email": string | null,"requester_id": string,"requester_name": string | null,"requester_role": string | null,"status": Database["public"]['Enums']["ticket_status"],"subject": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_name"?: string | null,"assigned_to"?: string | null,"category"?: string,"closed_at"?: string | null,"created_at"?: string,"id"?: string,"last_message_at"?: string,"priority"?: Database["public"]['Enums']["ticket_priority"],"requester_company"?: string | null,"requester_email"?: string | null,"requester_id": string,"requester_name"?: string | null,"requester_role"?: string | null,"status"?: Database["public"]['Enums']["ticket_status"],"subject": string,"updated_at"?: string
                  }
                  Update: {
                    "assigned_name"?: string | null,"assigned_to"?: string | null,"category"?: string,"closed_at"?: string | null,"created_at"?: string,"id"?: string,"last_message_at"?: string,"priority"?: Database["public"]['Enums']["ticket_priority"],"requester_company"?: string | null,"requester_email"?: string | null,"requester_id"?: string,"requester_name"?: string | null,"requester_role"?: string | null,"status"?: Database["public"]['Enums']["ticket_status"],"subject"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"user_roles": {
                  Row: {
                    "created_at": string,"id": string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"role"?: Database["public"]['Enums']["app_role"],"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "active_diesel_contracts":
{ Args: { "p_user": string }; Returns: {
              "monthly_limit": number,"plan_code": string,"plan_name": string,"source": string,"unlimited": boolean
            }[]
                           },
"claim_stripe_event":
{ Args: { "p_environment": string,"p_event_id": string,"p_event_type": string,"p_object_id": string }; Returns: string
                           },
"clear_must_change_password":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"diesel_entitlement":
{ Args: { "p_user": string }; Returns: {
              "contract_count": number,"monthly_limit": number,"plan_code": string,"plan_name": string,"source": string,"unlimited": boolean
            }[]
                           },
"diesel_multiple_contracts":
{ Args: Record<PropertyKey, never>; Returns: {
              "contracts": number,"plan_codes": (string)[],"user_id": string
            }[]
                           },
"diesel_usage_next_reset":
{ Args: { "p_at"?: string }; Returns: string
                           },
"diesel_usage_period":
{ Args: { "p_at"?: string }; Returns: string
                           },
"finish_stripe_event":
{ Args: { "p_contract"?: Json,"p_environment": string,"p_error"?: string,"p_event_id": string,"p_object_id": string,"p_status": string,"p_token": string }; Returns: undefined
                           },
"get_diesel_usage":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"has_admin_area_access":
{ Args: { "_user_id": string }; Returns: boolean
                           },
"has_product_access":
{ Args: { "p_code"?: string,"p_product": string }; Returns: boolean
                           },
"has_role":
{ Args: { "_role": Database["public"]['Enums']["app_role"],"_user_id": string }; Returns: boolean
                           },
"has_staff_read_access":
{ Args: { "_user_id": string }; Returns: boolean
                           },
"has_stripe_access":
{ Args: { "p_course_code"?: string }; Returns: boolean
                           },
"is_account_ready":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"reserve_regina_interaction":
{ Args: { "_question": string,"_topic": string,"_user_id": string }; Returns: string
                           },
"save_diesel_calculation":
{ Args: { "p_calculation": Json,"p_request_id": string }; Returns: Json
                           },
"set_legacy_plan":
{ Args: { "_plan_code": string,"_user_id": string }; Returns: undefined
                           }
          }
          Enums: {
            "app_role": "admin"|"client"|"manager"|"support","regina_interaction_status": "pendente"|"respondida"|"falha","subscription_status": "active"|"trial"|"expired"|"cancelled","ticket_priority": "baixa"|"normal"|"alta"|"urgente","ticket_status": "aberto"|"em_atendimento"|"aguardando_cliente"|"resolvido"|"fechado"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "app_role": ["admin", "client", "manager", "support"],"regina_interaction_status": ["pendente", "respondida", "falha"],"subscription_status": ["active", "trial", "expired", "cancelled"],"ticket_priority": ["baixa", "normal", "alta", "urgente"],"ticket_status": ["aberto", "em_atendimento", "aguardando_cliente", "resolvido", "fechado"]
          }
        }
} as const
