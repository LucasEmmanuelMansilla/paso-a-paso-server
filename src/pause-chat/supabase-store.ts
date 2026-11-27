import type { SupabaseClient } from '@supabase/supabase-js';
import type { ChatStore, StoredMessage } from './store';

/**
 * `ChatStore` sobre Supabase. Usa el cliente con la service role: el asistente
 * no tiene cuentas, así que las tablas no se exponen a `anon` ni a
 * `authenticated` (ver supabase/migrations/20261126120000_create_pause_chat.sql).
 */
export function createSupabaseStore(
  getClient: () => SupabaseClient,
): ChatStore {
  // El cliente se crea al primer uso: sin Supabase configurado el resto del servidor arranca igual.
  let cached: SupabaseClient | null = null;
  const db = () => (cached ??= getClient());

  const fail = (operation: string, message: string): never => {
    throw new Error(`pause-chat ${operation}: ${message}`);
  };

  // El cliente no tiene tipos generados: cada llamada declara lo que devuelve.
  const rpc = async <T>(
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ data: T | null; error: { message: string } | null }> => {
    const result = await db().rpc(name, args);
    return {
      data: result.data as T | null,
      error: result.error ? { message: result.error.message } : null,
    };
  };

  return {
    async conversationOwner(conversationId) {
      const { data, error } = await db()
        .from('pause_chat_conversations')
        .select('installation_id')
        .eq('id', conversationId)
        .maybeSingle<{ installation_id: string }>();
      if (error) {
        fail('conversationOwner', error.message);
      }
      return data?.installation_id ?? null;
    },

    async listMessages(conversationId) {
      const { data, error } = await db()
        .from('pause_chat_messages')
        .select('id, role, text')
        .eq('conversation_id', conversationId)
        .order('seq', { ascending: true })
        .returns<StoredMessage[]>();
      if (error) {
        fail('listMessages', error.message);
      }
      return data ?? [];
    },

    async saveTurn({ installationId, conversationId, userText, reply, now }) {
      // Una sola función SQL: conversación y dos mensajes en la misma transacción.
      const { data, error } = await rpc<string>('pause_chat_save_turn', {
        p_conversation_id: conversationId,
        p_installation_id: installationId,
        p_user_text: userText,
        p_reply: reply,
        p_now: now.toISOString(),
      });
      if (error || typeof data !== 'string') {
        fail('saveTurn', error?.message ?? 'sin id');
      }
      return { assistantMessageId: data as string };
    },

    async setOutcome({ installationId, conversationId, outcome }) {
      const { data, error } = await db()
        .from('pause_chat_conversations')
        .update({ outcome })
        .eq('id', conversationId)
        .eq('installation_id', installationId)
        .select('id');
      if (error) {
        fail('setOutcome', error.message);
      }
      return (data?.length ?? 0) > 0;
    },

    async reportMessage({ installationId, messageId, now }) {
      const { data, error } = await rpc<boolean>('pause_chat_report_message', {
        p_installation_id: installationId,
        p_message_id: messageId,
        p_now: now.toISOString(),
      });
      if (error) {
        fail('reportMessage', error.message);
      }
      return data === true;
    },

    async deleteConversations(installationId) {
      // Los mensajes se borran en cascada.
      const { data, error } = await db()
        .from('pause_chat_conversations')
        .delete()
        .eq('installation_id', installationId)
        .select('id');
      if (error) {
        fail('deleteConversations', error.message);
      }
      return data?.length ?? 0;
    },

    async incrementRate(key, windowStart) {
      const { data, error } = await rpc<number>('pause_chat_hit_rate', {
        p_key: key,
        p_window_start: windowStart,
      });
      if (error || typeof data !== 'number') {
        fail('incrementRate', error?.message ?? 'sin contador');
      }
      return data as number;
    },
  };
}
