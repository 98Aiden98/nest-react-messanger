import {
  Controller,
  Delete,
  Get,
  Param,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { UserDocument } from '../users/user.schema';
import { MessagesService, MessageDto } from './messages.service';
import { MessagesGateway } from './messages.gateway';

@Controller('messages')
@UseGuards(JwtAuthGuard)
export class MessagesController {
  constructor(
    private readonly messagesService: MessagesService,
    private readonly messagesGateway: MessagesGateway,
  ) {}

  @Get('chat/:chatId')
  getChatMessages(
    @Param('chatId') chatId: string,
    @CurrentUser() user?: UserDocument,
  ): Promise<MessageDto[]> {
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return this.messagesService.getChatMessages(chatId);
  }

  @Get('direct/:userId')
  getDirectMessages(
    @Param('userId') otherUserId: string,
    @CurrentUser() user?: UserDocument,
  ): Promise<MessageDto[]> {
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return this.messagesService.getDirectMessages(
      user._id.toString(),
      otherUserId,
    );
  }

  @Delete(':id')
  async deleteMessage(
    @Param('id') id: string,
    @CurrentUser() user?: UserDocument,
  ): Promise<{ ok: true }> {
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    const deleted = await this.messagesService.deleteMessage(
      id,
      user._id.toString(),
    );
    this.messagesGateway.broadcastMessageDelete(deleted);
    return { ok: true };
  }
}
