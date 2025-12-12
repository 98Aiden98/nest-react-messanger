import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import type { Chat, Message, User } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../hooks/useSocket';

type Conversation =
  | { type: 'chat'; chat: Chat }
  | { type: 'direct'; user: User };

export const MainPage = () => {
  const { user, logout, token } = useAuth();
  const [chats, setChats] = useState<Chat[]>([]);
  const [directChats, setDirectChats] = useState<Chat[]>([]);
  const [friends, setFriends] = useState<User[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [newChatTitle, setNewChatTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [messageLoading, setMessageLoading] = useState(false);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [lastReadMap, setLastReadMap] = useState<Record<string, string>>({});
  const [presence, setPresence] = useState<Record<string, boolean>>({});
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [showAddFriendModal, setShowAddFriendModal] = useState(false);
  const [showParticipantsModal, setShowParticipantsModal] = useState(false);
  const fetchAbortRef = useRef<number>(0);
  const messagesAreaRef = useRef<HTMLDivElement | null>(null);
  const unreadAbortRef = useRef<number>(0);

  const avatarInitials = useMemo(() => {
    if (!user) return '';
    return user.name
      .split(' ')
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }, [user]);

  const fetchChats = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get<Chat[]>('/chats');
      setChats(data);
      setConversation((prev) => {
        if (!prev && data.length > 0) return { type: 'chat', chat: data[0] };
        if (prev?.type === 'chat') {
          const updated = data.find((c) => c.id === prev.chat.id);
          if (updated) return { type: 'chat', chat: updated };
        }
        return prev;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить чаты');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchFriends = useCallback(async () => {
    const { data } = await api.get<User[]>('/users/friends');
    setFriends(data);
    setConversation((prev) => {
      if (prev?.type !== 'direct') return prev;
      const updated = data.find((f) => f.id === prev.user.id);
      return updated ? { type: 'direct', user: updated } : prev;
    });
  }, []);

  const fetchDirectChats = useCallback(async () => {
    const { data } = await api.get<Chat[]>('/chats/direct');
    setDirectChats(data);
  }, []);

  const fetchMessages = useCallback(async (target: Conversation) => {
    const tokenKey = Date.now();
    fetchAbortRef.current = tokenKey;
    setMessageLoading(true);
    try {
      if (target.type === 'chat') {
        const { data } = await api.get<Message[]>(`/messages/chat/${target.chat.id}`);
        if (fetchAbortRef.current === tokenKey) setMessages(data);
      } else {
        const { data } = await api.get<Message[]>(`/messages/direct/${target.user.id}`);
        if (fetchAbortRef.current === tokenKey) setMessages(data);
      }
    } catch (err) {
      if (fetchAbortRef.current === tokenKey) {
        setError(err instanceof Error ? err.message : 'Не удалось загрузить сообщения');
      }
    } finally {
      if (fetchAbortRef.current === tokenKey) setMessageLoading(false);
    }
  }, []);

  const loadLastReadFromStorage = useCallback(
    (userId?: string | null) => {
      if (!userId) return {};
      try {
        const raw = localStorage.getItem(`messenger_last_read_${userId}`);
        return raw ? (JSON.parse(raw) as Record<string, string>) : {};
      } catch {
        return {};
      }
    },
    [],
  );

  const persistLastRead = useCallback((userId: string, data: Record<string, string>) => {
    try {
      localStorage.setItem(`messenger_last_read_${userId}`, JSON.stringify(data));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    fetchChats();
    fetchDirectChats();
    fetchFriends();
  }, [fetchChats, fetchDirectChats, fetchFriends]);

  useEffect(() => {
    if (conversation) {
      setMessages([]);
      fetchMessages(conversation);
    }
  }, [conversation, fetchMessages]);

  // unread counts are accumulated only during текущей сессии на новые входящие сообщения

  useEffect(() => {
    if (!user?.id) return;
    const stored = loadLastReadFromStorage(user.id);
    setLastReadMap(stored);
  }, [user?.id, loadLastReadFromStorage]);

  // Пересчёт непрочитанных при загрузке списков/lastRead
  useEffect(() => {
    if (!user?.id) return;
    const tokenKey = Date.now();
    unreadAbortRef.current = tokenKey;
    const lastSeenTime = user.lastSeenAt ? new Date(user.lastSeenAt).getTime() : 0;

    const calcForChat = async (chat: Chat) => {
      const key = chat.id;
      const since =
        (lastReadMap[key] ? new Date(lastReadMap[key]).getTime() : undefined) ??
        lastSeenTime;
      if (chat.updatedAt && new Date(chat.updatedAt).getTime() <= since) {
        return { key, count: 0 };
      }
      const { data } = await api.get<Message[]>(`/messages/chat/${chat.id}`);
      const count = data.filter(
        (m) =>
          m.createdAt &&
          new Date(m.createdAt).getTime() > since &&
          m.senderId !== user?.id,
      ).length;
      return { key, count };
    };

    const calcForDirect = async (chat: Chat) => {
      const otherId = chat.participants.find((pid) => pid !== user.id);
      if (!otherId) return null;
      const key = `direct:${otherId}`;
      const since =
        (lastReadMap[key] ? new Date(lastReadMap[key]).getTime() : undefined) ??
        lastSeenTime;
      if (chat.updatedAt && new Date(chat.updatedAt).getTime() <= since) {
        return { key, count: 0 };
      }
      const { data } = await api.get<Message[]>(`/messages/direct/${otherId}`);
      const count = data.filter(
        (m) =>
          m.createdAt &&
          new Date(m.createdAt).getTime() > since &&
          m.senderId !== user?.id,
      ).length;
      return { key, count };
    };

    (async () => {
      const tasks: Promise<{ key: string; count: number } | null>[] = [
        ...chats.map((c) => calcForChat(c)),
        ...directChats.map((c) => calcForDirect(c)),
      ];
      const results = await Promise.all(tasks);
      if (unreadAbortRef.current !== tokenKey) return;
      const next: Record<string, number> = {};
      results.forEach((res) => {
        if (!res) return;
        next[res.key] = res.count;
      });
      setUnread(next);
    })().catch(() => {});
  }, [user?.id, user?.lastSeenAt, chats, directChats, lastReadMap]);

  const handleIncoming = useCallback(
    (message: Message) => {
    setMessages((prev) => {
      if (
        conversation?.type === 'chat' &&
        message.type === 'chat' &&
        message.chatId === conversation.chat.id
        ) {
          return [...prev, message];
        }
        if (
          conversation?.type === 'direct' &&
          message.type === 'direct' &&
          ((message.senderId === conversation.user.id && message.recipientId === user?.id) ||
            (message.senderId === user?.id && message.recipientId === conversation.user.id))
        ) {
          return [...prev, message];
        }
        return prev;
      });

      if (message.chatId) {
        setChats((prev) =>
          prev.map((chat) =>
            chat.id === message.chatId
              ? { ...chat, lastMessage: message.content, updatedAt: message.createdAt }
              : chat,
          ),
        );
        if (
          message.senderId !== user?.id &&
          !(conversation?.type === 'chat' && conversation.chat.id === message.chatId)
        ) {
          setUnread((prev) => ({
            ...prev,
            [message.chatId as string]: (prev[message.chatId as string] ?? 0) + 1,
          }));
        }
      }

      if (message.type === 'direct') {
        const otherId =
          message.senderId === user?.id ? message.recipientId : message.senderId;
        if (otherId) {
          if (
            message.senderId !== user?.id &&
            !(conversation?.type === 'direct' && conversation.user.id === otherId)
          ) {
            setUnread((prev) => ({
              ...prev,
              [`direct:${otherId}`]: (prev[`direct:${otherId}`] ?? 0) + 1,
            }));
          }
        }
      }
    },
    [conversation, user?.id],
  );

  const handleMessageDeleted = useCallback((message: Message) => {
    setMessages((prev) => prev.filter((m) => m.id !== message.id));
  }, []);

  const handleChatRemoved = useCallback((chatId: string) => {
    setChats((prev) => prev.filter((c) => c.id !== chatId));
    setUnread((prev) => {
      const next = { ...prev };
      delete next[chatId];
      return next;
    });
    setConversation((prev) => {
      if (prev?.type === 'chat' && prev.chat.id === chatId) {
        setMessages([]);
        return null;
      }
      return prev;
    });
  }, []);

  const handleChatAdded = useCallback((chat: Chat) => {
    setChats((prev) => {
      if (prev.some((c) => c.id === chat.id)) return prev;
      return [chat, ...prev];
    });
  }, []);

  const handlePresenceInit = useCallback((userIds: string[]) => {
    const map: Record<string, boolean> = {};
    userIds.forEach((id) => (map[id] = true));
    setPresence(map);
  }, []);

  const handlePresenceUpdate = useCallback((data: { userId: string; online: boolean }) => {
    setPresence((prev) => ({ ...prev, [data.userId]: data.online }));
  }, []);

  const { sendMessage, deleteMessage } = useSocket({
    token,
    onMessage: handleIncoming,
    onMessageDeleted: handleMessageDeleted,
    onChatRemoved: handleChatRemoved,
    onChatAdded: handleChatAdded,
    onPresenceInit: handlePresenceInit,
    onPresenceUpdate: handlePresenceUpdate,
  });

  const handleSendMessage = () => {
    if (!newMessage.trim() || !conversation) return;
    if (conversation.type === 'chat') {
      sendMessage({ chatId: conversation.chat.id, content: newMessage });
    } else {
      sendMessage({ recipientId: conversation.user.id, content: newMessage });
    }
    setNewMessage('');
  };

  const handleCreateChat = async () => {
    if (!newChatTitle.trim()) return;
    try {
      const { data } = await api.post<Chat>('/chats', { title: newChatTitle.trim() });
      setChats((prev) => [data, ...prev]);
      setConversation({ type: 'chat', chat: data });
      setNewChatTitle('');
      setShowNewChatModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать чат');
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const { data } = await api.get<User[]>('/users/search', { params: { query: searchQuery } });
    setSearchResults(data);
  };

  const handleAddFriend = async (userId: string) => {
    await api.post('/users/friends', { userId });
    await fetchFriends();
  };

  const addFriendToChat = async (friendId: string) => {
    if (conversation?.type !== 'chat') return;
    const { data } = await api.post<Chat>(
      `/chats/${conversation.chat.id}/participants`,
      { userId: friendId },
    );
    setConversation({ type: 'chat', chat: data });
    fetchChats();
    setShowAddFriendModal(false);
  };

  const removeFriendFromChat = async (friendId: string) => {
    if (conversation?.type !== 'chat') return;
    const { data } = await api.post<Chat>(
      `/chats/${conversation.chat.id}/participants/remove`,
      { userId: friendId },
    );
    setConversation({ type: 'chat', chat: data });
    fetchChats();
  };

  const renderMessages = () => {
    if (!conversation) return null;
    if (messageLoading) {
      return (
        <div className="message-loader">
          <div className="loader" />
          <p className="muted">Загружаем сообщения...</p>
        </div>
      );
    }
    if (messages.length === 0) {
      return (
        <div className="message-empty">
          <p className="muted">Сообщений пока нет. Напишите первое сообщение.</p>
        </div>
      );
    }
    return messages.map((msg) => {
      const isMine = msg.senderId === user?.id;
      const authorName = isMine
        ? 'Вы'
        : conversation.type === 'direct'
          ? conversation.user.name
          : friends.find((f) => f.id === msg.senderId)?.name ?? 'Участник';
      return (
        <div key={msg.id} className={isMine ? 'message message--own' : 'message'}>
          <div className="message__meta">
            <div className="message__meta-text">
              <span>{authorName}</span>
              <span className="muted small">
                {msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString() : ''}
              </span>
            </div>
            {isMine && (
              <button
                className="ghost-btn small-btn icon-btn"
                title="Удалить сообщение"
                onClick={() => deleteMessage(msg.id)}
              >
                ×
              </button>
            )}
          </div>
          <p>{msg.content}</p>
        </div>
      );
    });
  };

  useEffect(() => {
    if (!conversation || !user?.id) return;
    const nowIso = new Date().toISOString();
    if (conversation.type === 'chat') {
      const key = conversation.chat.id;
      setUnread((prev) => ({ ...prev, [key]: 0 }));
      setLastReadMap((prev) => {
        const next = { ...prev, [key]: nowIso };
        persistLastRead(user.id!, next);
        return next;
      });
    } else if (conversation.type === 'direct') {
      const key = `direct:${conversation.user.id}`;
      setUnread((prev) => ({ ...prev, [key]: 0 }));
      setLastReadMap((prev) => {
        const next = { ...prev, [key]: nowIso };
        persistLastRead(user.id!, next);
        return next;
      });
    }
  }, [conversation, user?.id, persistLastRead]);

  const onlineText = (userId: string) => (presence[userId] ? 'онлайн' : 'оффлайн');

  useEffect(() => {
    if (!messagesAreaRef.current) return;
    messagesAreaRef.current.scrollTo({
      top: messagesAreaRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, messageLoading, conversation]);

  return (
    <div className="page page--main">
      <aside className="sidebar">
        <div className="profile-card">
          <div
            className="avatar"
            style={{ backgroundColor: user?.avatarColor ?? '#1d1f33' }}
          >
            {avatarInitials}
          </div>
          <div className="profile-meta">
            <p className="eyebrow">Профиль</p>
            <p className="profile-name">{user?.name}</p>
            <p className="muted small">{user?.email}</p>
          </div>
        </div>

        <div className="actions">
          <button className="primary-btn" onClick={() => setShowNewChatModal(true)}>
            Новый чат
          </button>
          <button className="ghost-btn" onClick={() => setShowSearchModal(true)}>
            Поиск людей
          </button>
        </div>

        <div className="sidebar-section">
          <div className="section-header">
            <p>Чаты</p>
            <button className="ghost-btn" onClick={fetchChats}>
              Обновить
            </button>
          </div>
          <div className="chat-list">
            {loading && <p className="muted">Загружается...</p>}
            {error && <p className="error inline">{error}</p>}
            {!loading && chats.length === 0 && (
              <p className="muted">Чатов пока нет, создайте новый.</p>
            )}
            {chats.map((chat) => (
              <button
                key={chat.id}
                className={
                  conversation?.type === 'chat' && conversation.chat.id === chat.id
                    ? 'chat-tile active'
                    : 'chat-tile'
                }
                onClick={() => setConversation({ type: 'chat', chat: { ...chat } })}
              >
                <div className="chat-icon">{chat.title[0]}</div>
                <div>
                  <p className="chat-title">
                    {chat.title}
                    {unread[chat.id] ? <span className="badge">{unread[chat.id]}</span> : null}
                  </p>
                  <p className="muted small">
                    {chat.lastMessage || 'Пока нет сообщений'}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="sidebar-section">
          <p className="eyebrow">Друзья</p>
          <div className="chat-list">
            {friends.map((friend) => (
              <button
                key={friend.id}
                className={
                  conversation?.type === 'direct' && conversation.user.id === friend.id
                    ? 'chat-tile active'
                    : 'chat-tile'
                }
                onClick={() => setConversation({ type: 'direct', user: { ...friend } })}
              >
                <div className="chat-icon">
                  <span className={presence[friend.id] ? 'online-dot' : 'offline-dot'} />
                  {friend.name[0]}
                </div>
                <div>
                  <p className="chat-title">
                    {friend.name}
                    {unread[`direct:${friend.id}`] ? (
                      <span className="badge">{unread[`direct:${friend.id}`]}</span>
                    ) : null}
                  </p>
                  <p className="muted small">
                    {friend.email} · {onlineText(friend.id)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>

        <button className="secondary-btn" onClick={logout}>
          Выйти
        </button>
      </aside>

      <main className="content">
        {conversation ? (
          <div className="chat-panel">
            <div className="chat-panel__header">
              <div>
                <p className="eyebrow">
                  {conversation.type === 'chat' ? 'Чат' : 'Личные сообщения'}
                </p>
                <h2>
                  {conversation.type === 'chat'
                    ? conversation.chat.title
                    : conversation.user.name}
                </h2>
              </div>
              {conversation.type === 'chat' && (
                <div className="header-actions">
                  <p className="pill">
                    {conversation.chat.isPublic ? 'Публичный' : 'Приватный'} чат
                  </p>
                  <button
                    className="ghost-btn small-btn"
                    onClick={() => setShowParticipantsModal(true)}
                  >
                    Участники
                  </button>
                  <button
                    className="ghost-btn small-btn"
                    onClick={() => setShowAddFriendModal(true)}
                  >
                    Добавить друга
                  </button>
                </div>
              )}
            </div>

            <div className="chat-panel__body messages-area" ref={messagesAreaRef}>
              {renderMessages()}
            </div>

            <div className="message-input">
              <input
                type="text"
                placeholder="Напишите сообщение..."
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSendMessage();
                }}
              />
              <button className="primary-btn" onClick={handleSendMessage}>
                Отправить
              </button>
            </div>
          </div>
        ) : (
          <div className="empty-state">
            <h2>Выберите чат или друга</h2>
            <p className="muted">
              Создайте чат, найдите людей или откройте личную переписку, чтобы начать общаться.
            </p>
          </div>
        )}
      </main>

      {showNewChatModal && (
        <div className="modal">
          <div className="modal__body">
            <div className="modal__header">
              <h3>Новый чат</h3>
              <button className="ghost-btn small-btn" onClick={() => setShowNewChatModal(false)}>
                ×
              </button>
            </div>
            <label className="field">
              <span>Название</span>
              <input
                type="text"
                placeholder="Название"
                value={newChatTitle}
                onChange={(e) => setNewChatTitle(e.target.value)}
              />
            </label>
            <div className="modal__actions">
              <button className="secondary-btn" onClick={() => setShowNewChatModal(false)}>
                Отменить
              </button>
              <button className="primary-btn" onClick={handleCreateChat}>
                Создать
              </button>
            </div>
          </div>
        </div>
      )}

      {showSearchModal && (
        <div className="modal">
          <div className="modal__body">
            <div className="modal__header">
              <h3>Поиск людей</h3>
              <button className="ghost-btn small-btn" onClick={() => setShowSearchModal(false)}>
                ×
              </button>
            </div>
            <div className="new-chat">
              <input
                type="text"
                placeholder="Имя или email"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button className="primary-btn" onClick={handleSearch}>
                Найти
              </button>
            </div>
            <div className="chat-list modal-list">
              {searchResults.map((person) => (
                <div key={person.id} className="chat-tile">
                  <div className="chat-icon">{person.name[0]}</div>
                  <div>
                    <p className="chat-title">{person.name}</p>
                    <p className="muted small">{person.email}</p>
                  </div>
                  <button className="ghost-btn" onClick={() => handleAddFriend(person.id)}>
                    Добавить в друзья
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {showAddFriendModal && conversation?.type === 'chat' && (
        <div className="modal">
          <div className="modal__body">
            <div className="modal__header">
              <h3>Добавить друга в чат</h3>
              <button className="ghost-btn small-btn" onClick={() => setShowAddFriendModal(false)}>
                ×
              </button>
            </div>
            <div className="chat-list modal-list">
              {friends
                .filter((f) => !conversation.chat.participants?.includes(f.id))
                .map((friend) => (
                  <div key={friend.id} className="chat-tile">
                    <div className="chat-icon">
                      <span className={presence[friend.id] ? 'online-dot' : 'offline-dot'} />
                      {friend.name[0]}
                    </div>
                    <div>
                      <p className="chat-title">{friend.name}</p>
                      <p className="muted small">{onlineText(friend.id)}</p>
                    </div>
                    <button className="ghost-btn" onClick={() => addFriendToChat(friend.id)}>
                      Добавить
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {showParticipantsModal && conversation?.type === 'chat' && (
        <div className="modal">
          <div className="modal__body">
            <div className="modal__header">
              <h3>Участники чата</h3>
              <button
                className="ghost-btn small-btn"
                onClick={() => setShowParticipantsModal(false)}
              >
                ×
              </button>
            </div>
            <div className="chat-list modal-list">
              {conversation.chat.participants?.map((pid) => {
                const friend = friends.find((f) => f.id === pid);
                return (
                  <div key={pid} className="chat-tile">
                    <div className="chat-icon">{friend ? friend.name[0] : pid[0]}</div>
                    <div>
                      <p className="chat-title">{friend ? friend.name : pid}</p>
                      {friend ? <p className="muted small">{friend.email}</p> : null}
                    </div>
                    <button
                      className="ghost-btn small-btn"
                      onClick={() => removeFriendFromChat(pid)}
                    >
                      Удалить
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
