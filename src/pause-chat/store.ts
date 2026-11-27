import { randomUUID } from 'node:crypto';
import type { Outcome } from './contract';

export type StoredMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
};

/**
 * Almacenamiento del asistente de pausa. Solo guarda mensajes y resultado de
 * cada conversación (D-20); el contexto de RF-10 nunca llega aquí.
 */
export type ChatStore = {
  conversationOwner(conversationId: string): Promise<string | null>;
  listMessages(conversationId: string): Promise<StoredMessage[]>;
  saveTurn(params: {
    installationId: string;
    conversationId: string;
    userText: string;
    reply: string;
    now: Date;
  }): Promise<{ assistantMessageId: string }>;
  setOutcome(params: {
    installationId: string;
    conversationId: string;
    outcome: Outcome;
  }): Promise<boolean>;
  reportMessage(params: {
    installationId: string;
    messageId: string;
    now: Date;
  }): Promise<boolean>;
  deleteConversations(installationId: string): Promise<number>;
  /** Suma uno al contador de la clave en esa ventana y devuelve el total. */
  incrementRate(key: string, windowStart: number): Promise<number>;
};

type MemoryConversation = {
  id: string;
  installationId: string;
  createdAt: Date;
  outcome: Outcome | null;
};

type MemoryMessage = StoredMessage & {
  conversationId: string;
  createdAt: Date;
  reported: boolean;
};

/** Implementación en memoria, para tests y para probar sin Supabase. */
export function createMemoryStore() {
  const conversations = new Map<string, MemoryConversation>();
  const messages: MemoryMessage[] = [];
  const rates = new Map<string, number>();

  const ownedMessage = (installationId: string, messageId: string) => {
    const message = messages.find((item) => item.id === messageId);
    if (!message) {
      return null;
    }
    const conversation = conversations.get(message.conversationId);
    return conversation?.installationId === installationId ? message : null;
  };

  const store: ChatStore = {
    conversationOwner(conversationId) {
      return Promise.resolve(
        conversations.get(conversationId)?.installationId ?? null,
      );
    },
    listMessages(conversationId) {
      return Promise.resolve(
        messages
          .filter((message) => message.conversationId === conversationId)
          .map(({ id, role, text }) => ({ id, role, text })),
      );
    },
    saveTurn({ installationId, conversationId, userText, reply, now }) {
      if (!conversations.has(conversationId)) {
        conversations.set(conversationId, {
          id: conversationId,
          installationId,
          createdAt: now,
          outcome: null,
        });
      }
      const assistantMessageId = randomUUID();
      messages.push(
        {
          id: randomUUID(),
          conversationId,
          role: 'user',
          text: userText,
          createdAt: now,
          reported: false,
        },
        {
          id: assistantMessageId,
          conversationId,
          role: 'assistant',
          text: reply,
          createdAt: now,
          reported: false,
        },
      );
      return Promise.resolve({ assistantMessageId });
    },
    setOutcome({ installationId, conversationId, outcome }) {
      const conversation = conversations.get(conversationId);
      if (!conversation || conversation.installationId !== installationId) {
        return Promise.resolve(false);
      }
      conversation.outcome = outcome;
      return Promise.resolve(true);
    },
    reportMessage({ installationId, messageId }) {
      const message = ownedMessage(installationId, messageId);
      if (!message || message.role !== 'assistant') {
        return Promise.resolve(false);
      }
      message.reported = true;
      return Promise.resolve(true);
    },
    deleteConversations(installationId) {
      const ids = [...conversations.values()]
        .filter(
          (conversation) => conversation.installationId === installationId,
        )
        .map((conversation) => conversation.id);
      ids.forEach((id) => conversations.delete(id));
      for (let index = messages.length - 1; index >= 0; index -= 1) {
        if (ids.includes(messages[index].conversationId)) {
          messages.splice(index, 1);
        }
      }
      return Promise.resolve(ids.length);
    },
    incrementRate(key, windowStart) {
      const rateKey = `${key}@${windowStart}`;
      const next = (rates.get(rateKey) ?? 0) + 1;
      rates.set(rateKey, next);
      return Promise.resolve(next);
    },
  };

  return {
    store,
    /** Copia de todo lo guardado, para comprobar en tests qué se persiste. */
    snapshot: () => ({
      conversations: [...conversations.values()].map((item) => ({ ...item })),
      messages: messages.map((item) => ({ ...item })),
    }),
  };
}
