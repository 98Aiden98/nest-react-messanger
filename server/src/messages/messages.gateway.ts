import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service';
import { MessagesService, MessageDto } from './messages.service';
import { ChatsService } from '../chats/chats.service';

type SendMessagePayload = {
  content: string;
  chatId?: string;
  recipientId?: string;
};

@WebSocketGateway({
  cors: {
    origin: process.env.CLIENT_ORIGIN ?? '*',
  },
})
export class MessagesGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private onlineUsers = new Map<string, number>();

  constructor(
    private readonly authService: AuthService,
    private readonly messagesService: MessagesService,
    private readonly chatsService: ChatsService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token = this.extractToken(client);
      const user = await this.authService.verifyToken(token);
      client.data.userId = user._id.toString();
      client.join(`user:${user._id.toString()}`);

      const chats = await this.chatsService.findForUser(user._id.toString());
      chats.forEach((chat) => client.join(`chat:${chat.id}`));

      this.setUserOnline(user._id.toString());
      client.emit('presence:init', Array.from(this.onlineUsers.keys()));
      this.server.emit('presence:update', {
        userId: user._id.toString(),
        online: true,
      });
    } catch (err) {
      client.emit('error', 'Auth failed');
      client.disconnect();
    }
  }

  async handleDisconnect(client: Socket) {
    const userId = client.data.userId as string | undefined;
    if (!userId) return;
    this.setUserOffline(userId);
  }

  @SubscribeMessage('send_message')
  async onSendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: SendMessagePayload,
  ) {
    const senderId = client.data.userId as string | undefined;
    if (!senderId) {
      client.emit('error', 'Not authorized');
      return;
    }
    if (!payload?.content) {
      client.emit('error', 'Content is required');
      return;
    }

    let message: MessageDto | null = null;

    if (payload.chatId) {
      client.join(`chat:${payload.chatId}`);
      message = await this.messagesService.createChatMessage(
        payload.chatId,
        senderId,
        payload.content,
      );
      this.server.to(`chat:${payload.chatId}`).emit('message', message);
    } else if (payload.recipientId) {
      message = await this.messagesService.createDirectMessage(
        senderId,
        payload.recipientId,
        payload.content,
      );
      this.server
        .to(`user:${payload.recipientId}`)
        .to(`user:${senderId}`)
        .emit('message', message);
    } else {
      client.emit('error', 'Destination not provided');
    }
  }

  @SubscribeMessage('delete_message')
  async onDeleteMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody('messageId') messageId: string,
  ) {
    const userId = client.data.userId as string | undefined;
    if (!userId) {
      client.emit('error', 'Not authorized');
      return;
    }
    const deleted = await this.messagesService.deleteMessage(messageId, userId);
    this.broadcastMessageDelete(deleted);
  }

  broadcastMessageDelete(message: MessageDto) {
    if (message.type === 'chat' && message.chatId) {
      this.server.to(`chat:${message.chatId}`).emit('message_deleted', message);
    } else if (message.type === 'direct') {
      const targets = [message.senderId, message.recipientId].filter(Boolean) as string[];
      targets.forEach((uid) => {
        this.server.to(`user:${uid}`).emit('message_deleted', message);
      });
    }
  }

  async joinUserToChat(userId: string, chatId: string) {
    const sockets = await this.server.in(`user:${userId}`).fetchSockets();
    sockets.forEach((s) => s.join(`chat:${chatId}`));
  }

  async leaveUserFromChat(userId: string, chatId: string) {
    const sockets = await this.server.in(`user:${userId}`).fetchSockets();
    sockets.forEach((s) => s.leave(`chat:${chatId}`));
  }

  notifyChatAdded(userId: string, chat: any) {
    this.server.to(`user:${userId}`).emit('chat_added', chat);
  }

  notifyChatRemoved(userId: string, chatId: string) {
    this.server.to(`user:${userId}`).emit('chat_removed', { chatId });
  }

  private extractToken(client: Socket): string {
    const { token } = client.handshake.auth;
    if (typeof token === 'string') return token;
    const header = client.handshake.headers.authorization;
    if (!header) throw new Error('No token provided');
    const [type, value] = header.split(' ');
    if (type !== 'Bearer' || !value) {
      throw new Error('Invalid authorization header');
    }
    return value;
  }

  private setUserOnline(userId: string) {
    const count = this.onlineUsers.get(userId) ?? 0;
    this.onlineUsers.set(userId, count + 1);
  }

  private setUserOffline(userId: string) {
    const count = this.onlineUsers.get(userId);
    if (count === undefined) return;
    if (count <= 1) {
      this.onlineUsers.delete(userId);
      this.server.emit('presence:update', { userId, online: false });
    } else {
      this.onlineUsers.set(userId, count - 1);
    }
  }
}
