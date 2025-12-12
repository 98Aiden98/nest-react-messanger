import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel, InjectConnection } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { Message, MessageDocument, MessageType } from './message.schema';
import { Chat, ChatDocument } from '../chats/chat.schema';

export type MessageDto = {
  id: string;
  content: string;
  senderId: string;
  recipientId?: string;
  chatId?: string;
  type: MessageType;
  createdAt?: Date;
};

@Injectable()
export class MessagesService {
  constructor(
    @InjectModel(Message.name) private readonly messageModel: Model<MessageDocument>,
    @InjectModel(Chat.name) private readonly chatModel: Model<ChatDocument>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async createChatMessage(
    chatId: string,
    senderId: string,
    content: string,
  ): Promise<MessageDto> {
    const payload = {
      content,
      sender: new Types.ObjectId(senderId),
      chat: new Types.ObjectId(chatId),
      type: 'chat' as const,
    };

    // несколько попыток на случай редкого WriteConflict в MongoDB
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const saved = await this.messageModel.create(payload);
        await this.connection.collection('chats').updateOne(
          { _id: new Types.ObjectId(chatId) },
          {
            $set: { lastMessage: content, updatedAt: new Date() },
            $push: { messages: saved._id } as any,
          },
        );
        return this.toDto(saved);
      } catch (err: any) {
        const isConflict = err?.codeName === 'WriteConflict' || err?.code === 112;
        if (!isConflict || attempt === 2) {
          throw err;
        }
      }
    }
    throw new Error('Не получилось сохранить сообщение');
  }

  async createDirectMessage(
    senderId: string,
    recipientId: string,
    content: string,
  ): Promise<MessageDto> {
    const ids = [new Types.ObjectId(senderId), new Types.ObjectId(recipientId)];
    const chat =
      (await this.chatModel.findOne({
        isDirect: true,
        participants: { $all: ids, $size: 2 },
      })) ??
      (await this.chatModel.create({
        title: 'Direct chat',
        isPublic: false,
        isDirect: true,
        participants: ids,
      }));

    const message = new this.messageModel({
      content,
      sender: new Types.ObjectId(senderId),
      recipient: new Types.ObjectId(recipientId),
      chat: chat._id,
      type: 'direct',
    });
    const saved = await message.save();

    await this.chatModel.updateOne(
      { _id: chat._id },
      {
        $set: { lastMessage: content, updatedAt: new Date() },
        $push: { messages: saved._id },
      },
    );

    return this.toDto(saved);
  }

  async getChatMessages(chatId: string, limit = 50): Promise<MessageDto[]> {
    const chat = await this.chatModel
      .findById(chatId)
      .populate({
        path: 'messages',
        options: { sort: { createdAt: -1 }, limit },
      })
      .exec();

    const messages = (chat?.messages ?? []) as any[];
    return messages.map((m) => this.toDto(m as MessageDocument)).reverse();
  }

  async getDirectMessages(
    userId: string,
    otherUserId: string,
    limit = 50,
  ): Promise<MessageDto[]> {
    const userObj = new Types.ObjectId(userId);
    const otherObj = new Types.ObjectId(otherUserId);
    const messages = await this.messageModel
      .find({
        $or: [
          { sender: userObj, recipient: otherObj },
          { sender: otherObj, recipient: userObj },
        ],
        type: 'direct',
      })
      .sort({ createdAt: -1 })
      .limit(limit)
      .exec();
    return messages.map((m) => this.toDto(m)).reverse();
  }

  async deleteMessage(id: string, requesterId: string): Promise<MessageDto> {
    const message = await this.messageModel.findById(id);
    if (!message) {
      throw new NotFoundException('Сообщение не найдено');
    }
    if (message.sender.toString() !== requesterId) {
      throw new ForbiddenException('Нельзя удалять чужие сообщения');
    }
    const dto = this.toDto(message);
    await message.deleteOne();
    return dto;
  }

  private toDto(doc: MessageDocument): MessageDto {
    return {
      id: doc._id.toString(),
      content: doc.content,
      senderId: doc.sender.toString(),
      recipientId: doc.recipient?.toString(),
      chatId: doc.chat?.toString(),
      type: doc.type,
      createdAt: doc.get('createdAt'),
    };
  }
}
