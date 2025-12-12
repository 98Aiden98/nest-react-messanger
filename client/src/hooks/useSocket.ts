import { useEffect, useMemo, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import type { Message } from '../api/types';

type UseSocketParams = {
  token: string | null;
  onMessage: (message: Message) => void;
  onMessageDeleted?: (message: Message) => void;
  onChatRemoved?: (chatId: string) => void;
  onChatAdded?: (chat: any) => void;
  onPresenceInit?: (userIds: string[]) => void;
  onPresenceUpdate?: (data: { userId: string; online: boolean }) => void;
};

export const useSocket = ({
  token,
  onMessage,
  onMessageDeleted,
  onChatRemoved,
  onChatAdded,
  onPresenceInit,
  onPresenceUpdate,
}: UseSocketParams) => {
  const socketRef = useRef<Socket | null>(null);
  const onMessageRef = useRef(onMessage);
  const onMessageDeletedRef = useRef<UseSocketParams['onMessageDeleted']>(undefined);
  const onChatRemovedRef = useRef<UseSocketParams['onChatRemoved']>(undefined);
  const onChatAddedRef = useRef<UseSocketParams['onChatAdded']>(undefined);
  const onPresenceInitRef = useRef<UseSocketParams['onPresenceInit']>(undefined);
  const onPresenceUpdateRef = useRef<UseSocketParams['onPresenceUpdate']>(undefined);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    onMessageDeletedRef.current = onMessageDeleted;
    onChatRemovedRef.current = onChatRemoved;
    onChatAddedRef.current = onChatAdded;
    onPresenceInitRef.current = onPresenceInit;
    onPresenceUpdateRef.current = onPresenceUpdate;
  }, [onChatAdded, onChatRemoved, onMessageDeleted, onPresenceInit, onPresenceUpdate]);

  useEffect(() => {
    if (!token) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      return;
    }
    const socket = io(import.meta.env.VITE_API_URL ?? 'http://localhost:3000', {
      auth: { token },
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      // eslint-disable-next-line no-console
      console.log('socket connected');
    });
    socket.on('message', (message: Message) => {
      onMessageRef.current?.(message);
    });
    socket.on('message_deleted', (message: Message) => {
      onMessageDeletedRef.current?.(message);
    });
    socket.on('chat_removed', (payload: { chatId: string }) => {
      onChatRemovedRef.current?.(payload.chatId);
    });
    socket.on('chat_added', (chat: any) => {
      onChatAddedRef.current?.(chat);
    });
    socket.on('presence:init', (userIds: string[]) => {
      onPresenceInitRef.current?.(userIds);
    });
    socket.on('presence:update', (data: { userId: string; online: boolean }) => {
      onPresenceUpdateRef.current?.(data);
    });
    socket.on('error', (err) => {
      // eslint-disable-next-line no-console
      console.error('socket error', err);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token]);

  return useMemo(
    () => ({
      sendMessage: (payload: { chatId?: string; recipientId?: string; content: string }) => {
        socketRef.current?.emit('send_message', payload);
      },
      deleteMessage: (messageId: string) => {
        socketRef.current?.emit('delete_message', { messageId });
      },
    }),
    [],
  );
};
