export type User = {
  id: string;
  email: string;
  name: string;
  avatarColor: string;
  friends?: string[];
  lastSeenAt?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type AuthResponse = {
  token: string;
  user: User;
};

export type Chat = {
  id: string;
  title: string;
  lastMessage?: string;
  isPublic: boolean;
  isDirect?: boolean;
  participants: string[];
  createdAt?: string;
  updatedAt?: string;
};

export type Message = {
  id: string;
  content: string;
  senderId: string;
  recipientId?: string;
  chatId?: string;
  type: 'chat' | 'direct';
  createdAt?: string;
};
