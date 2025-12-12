import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ChatsService, ChatDto } from './chats.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { UserDocument } from '../users/user.schema';
import { CreateChatDto } from './dto/create-chat.dto';
import { MessagesGateway } from '../messages/messages.gateway';

@Controller('chats')
@UseGuards(JwtAuthGuard)
export class ChatsController {
  constructor(
    private readonly chatsService: ChatsService,
    private readonly messagesGateway: MessagesGateway,
  ) {}

  @Get()
  getChats(@CurrentUser() user?: UserDocument): Promise<ChatDto[]> {
    if (!user) {
      throw new UnauthorizedException('User not found in request');
    }
    return this.chatsService.findForUser(user._id.toString());
  }

  @Post()
  createChat(
    @Body() dto: CreateChatDto,
    @CurrentUser() user?: UserDocument,
  ): Promise<ChatDto> {
    if (!user) {
      throw new UnauthorizedException('User not found in request');
    }
    return this.chatsService.createForUser(
      dto.title,
      user._id.toString(),
      dto.isPublic ?? false,
    );
  }

  @Get('direct')
  getDirectChats(@CurrentUser() user?: UserDocument): Promise<ChatDto[]> {
    if (!user) {
      throw new UnauthorizedException('User not found in request');
    }
    return this.chatsService.findDirectForUser(user._id.toString());
  }

  @Post(':id/participants')
  addParticipant(
    @Param('id') chatId: string,
    @Body('userId') userId: string,
    @CurrentUser() user?: UserDocument,
  ): Promise<ChatDto> {
    if (!user) {
      throw new UnauthorizedException('User not found in request');
    }
    return this.chatsService.addParticipant(chatId, userId).then((chat) => {
      this.messagesGateway.joinUserToChat(userId, chatId);
      this.messagesGateway.notifyChatAdded(userId, chat);
      return chat;
    });
  }

  @Post(':id/participants/remove')
  removeParticipant(
    @Param('id') chatId: string,
    @Body('userId') userId: string,
    @CurrentUser() user?: UserDocument,
  ): Promise<ChatDto> {
    if (!user) {
      throw new UnauthorizedException('User not found in request');
    }
    return this.chatsService.removeParticipant(chatId, userId).then((chat) => {
      this.messagesGateway.leaveUserFromChat(userId, chatId);
      this.messagesGateway.notifyChatRemoved(userId, chatId);
      return chat;
    });
  }
}
