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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      acessos: {
        Row: {
          created_at: string
          email: string
          setor: Database["public"]["Enums"]["setor"]
          trocar_senha: boolean
        }
        Insert: {
          created_at?: string
          email: string
          setor: Database["public"]["Enums"]["setor"]
          trocar_senha?: boolean
        }
        Update: {
          created_at?: string
          email?: string
          setor?: Database["public"]["Enums"]["setor"]
          trocar_senha?: boolean
        }
        Relationships: []
      }
      administradores: {
        Row: {
          created_at: string
          email: string
        }
        Insert: {
          created_at?: string
          email: string
        }
        Update: {
          created_at?: string
          email?: string
        }
        Relationships: []
      }
      pedido_eventos: {
        Row: {
          acao: string
          created_at: string
          detalhe: string | null
          empresa_codigo: string | null
          id: string
          numero: string
          pedido_id: string
          setor: Database["public"]["Enums"]["setor"] | null
          usuario_email: string | null
        }
        Insert: {
          acao: string
          created_at?: string
          detalhe?: string | null
          empresa_codigo?: string | null
          id?: string
          numero: string
          pedido_id: string
          setor?: Database["public"]["Enums"]["setor"] | null
          usuario_email?: string | null
        }
        Update: {
          acao?: string
          created_at?: string
          detalhe?: string | null
          empresa_codigo?: string | null
          id?: string
          numero?: string
          pedido_id?: string
          setor?: Database["public"]["Enums"]["setor"] | null
          usuario_email?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pedido_eventos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
        ]
      }
      pedidos: {
        Row: {
          created_at: string
          criado_por: string
          criado_por_email: string | null
          devolutiva: string | null
          empresa_codigo: string | null
          divergencia: boolean
          excluido_em: string | null
          id: string
          numero: string
          observacao: string | null
          resolvido_em: string | null
          resolvido_por_email: string | null
          seq: number
          setor_destino: Database["public"]["Enums"]["setor"]
          setor_origem: Database["public"]["Enums"]["setor"]
          status: Database["public"]["Enums"]["status_pedido"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          criado_por?: string
          criado_por_email?: string | null
          devolutiva?: string | null
          empresa_codigo?: string | null
          divergencia?: boolean
          excluido_em?: string | null
          id?: string
          numero: string
          observacao?: string | null
          resolvido_em?: string | null
          resolvido_por_email?: string | null
          seq?: never
          setor_destino: Database["public"]["Enums"]["setor"]
          setor_origem: Database["public"]["Enums"]["setor"]
          status?: Database["public"]["Enums"]["status_pedido"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          criado_por?: string
          criado_por_email?: string | null
          devolutiva?: string | null
          empresa_codigo?: string | null
          divergencia?: boolean
          excluido_em?: string | null
          id?: string
          numero?: string
          observacao?: string | null
          resolvido_em?: string | null
          resolvido_por_email?: string | null
          seq?: never
          setor_destino?: Database["public"]["Enums"]["setor"]
          setor_origem?: Database["public"]["Enums"]["setor"]
          status?: Database["public"]["Enums"]["status_pedido"]
          updated_at?: string
        }
        Relationships: []
      }
      pedidos_parados_retirados: {
        Row: {
          empresa_codigo: string | null
          motivo: string
          numero: string
          pedido_id: string
          retirado_em: string
          retirado_por_email: string
        }
        Insert: {
          empresa_codigo?: string | null
          motivo: string
          numero: string
          pedido_id: string
          retirado_em?: string
          retirado_por_email: string
        }
        Update: {
          empresa_codigo?: string | null
          motivo?: string
          numero?: string
          pedido_id?: string
          retirado_em?: string
          retirado_por_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_parados_retirados_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: true
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          id: string
          nome: string | null
          setor: Database["public"]["Enums"]["setor"] | null
        }
        Insert: {
          created_at?: string
          email?: string | null
          id: string
          nome?: string | null
          setor?: Database["public"]["Enums"]["setor"] | null
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          nome?: string | null
          setor?: Database["public"]["Enums"]["setor"] | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      meu_email: { Args: never; Returns: string }
      meu_setor: { Args: never; Returns: Database["public"]["Enums"]["setor"] }
      preciso_trocar_senha: { Args: never; Returns: boolean }
      senha_trocada: { Args: never; Returns: undefined }
      sou_admin: { Args: never; Returns: boolean }
      classificar_empresa_pedido: { Args: { p_empresa_codigo: string; p_pedido_id: string }; Returns: undefined }
    }
    Enums: {
      setor: "FINANCEIRO" | "COMERCIAL" | "LOGISTICA" | "ESTOFADOS"
      status_pedido: "aguardando" | "confirmado" | "devolvido"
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
      setor: ["FINANCEIRO", "COMERCIAL", "LOGISTICA"],
      status_pedido: ["aguardando", "confirmado", "devolvido"],
    },
  },
} as const
