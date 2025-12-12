import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Chat, ChatDocument } from './chat.schema';

export type ChatDto = {
  id: string;
  title: string;
  lastMessage?: string;
  isPublic: boolean;
  isDirect?: boolean;
  participants: string[];
  createdAt?: Date;
  updatedAt?: Date;
};

@Injectable()
export class ChatsService implements OnModuleInit {
  constructor(
    @InjectModel(Chat.name) private readonly chatModel: Model<ChatDocument>,
  ) {}

  async onModuleInit() {
    const count = await this.chatModel.countDocuments();
    if (count === 0) {
      await this.chatModel.create([
        {
          title: 'General',
          lastMessage: 'Welcome to the general chat',
          isPublic: true,
        },
        {
          title: 'Product updates',
          lastMessage: 'Latest product updates land here',
          isPublic: true,
        },
      ]);
    }
  }

  async findForUser(userId: string): Promise<ChatDto[]> {
    const userObjectId = new Types.ObjectId(userId);
    const chats = await this.chatModel
      .find({
        isDirect: { $ne: true },
        $or: [{ isPublic: true }, { participants: userObjectId }],
      })
      .sort({ updatedAt: -1 })
      .exec();
    return chats.map((chat) => this.toDto(chat));
  }

  async findDirectForUser(userId: string): Promise<ChatDto[]> {
    const userObjectId = new Types.ObjectId(userId);
    const chats = await this.chatModel
      .find({
        isDirect: true,
        participants: userObjectId,
      })
      .sort({ updatedAt: -1 })
      .exec();
    return chats.map((chat) => this.toDto(chat));
  }

  async createForUser(
    title: string,
    userId: string,
    isPublic = false,
  ): Promise<ChatDto> {
    const chat = new this.chatModel({
      title,
      isPublic,
      participants: isPublic ? [] : [new Types.ObjectId(userId)],
    });
    const saved = await chat.save();
    return this.toDto(saved);
  }

  async addParticipant(chatId: string, userId: string): Promise<ChatDto> {
    const chat = await this.chatModel.findById(chatId);
    if (!chat) {
      throw new Error('Chat not found');
    }
    const userObjectId = new Types.ObjectId(userId);
    const hasParticipant = chat.participants.some((id) => id.equals(userObjectId));
    if (!hasParticipant) {
      chat.participants.push(userObjectId);
      await chat.save();
    }
    return this.toDto(chat);
  }

  async removeParticipant(chatId: string, userId: string): Promise<ChatDto> {
    const chat = await this.chatModel.findById(chatId);
    if (!chat) {
      throw new Error('Chat not found');
    }
    const userObjectId = new Types.ObjectId(userId);
    chat.participants = chat.participants.filter((id) => !id.equals(userObjectId));
    await chat.save();
    return this.toDto(chat);
  }

  async touchLastMessage(chatId: string, text: string): Promise<void> {
    await this.chatModel.findByIdAndUpdate(chatId, {
      lastMessage: text,
      updatedAt: new Date(),
    });
  }

  private toDto(chat: ChatDocument): ChatDto {
    return {
      id: chat._id.toString(),
      title: chat.title,
      lastMessage: chat.lastMessage,
      isPublic: chat.isPublic,
      isDirect: (chat as any).isDirect,
      participants: chat.participants.map((p) => p.toString()),
      createdAt: chat.get('createdAt'),
      updatedAt: chat.get('updatedAt'),
    };
  }
}
