import { Controller, Get, UnauthorizedException, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { UsersService } from './users.service';
import type { SafeUser } from './users.service';
import type { UserDocument } from './user.schema';
import { Query, Post, Body } from '@nestjs/common';
import { AddFriendDto } from './dto/add-friend.dto';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  getProfile(@CurrentUser() user?: UserDocument): SafeUser {
    if (!user) {
      throw new UnauthorizedException('User context missing in request');
    }
    return this.usersService.sanitize(user);
  }

  @Get('search')
  search(@Query('query') query: string): Promise<SafeUser[]> {
    return this.usersService.search(query);
  }

  @Post('friends')
  async addFriend(
    @Body() dto: AddFriendDto,
    @CurrentUser() user?: UserDocument,
  ) {
    if (!user) {
      throw new UnauthorizedException('User context missing in request');
    }
    await this.usersService.addFriend(user._id.toString(), dto.userId);
    return { ok: true };
  }

  @Get('friends')
  async listFriends(
    @CurrentUser() user?: UserDocument,
  ): Promise<SafeUser[]> {
    if (!user) {
      throw new UnauthorizedException('User context missing in request');
    }
    return this.usersService.getFriends(user._id.toString());
  }

  @Post('last-seen')
  async touchLastSeen(@CurrentUser() user?: UserDocument) {
    if (!user) {
      throw new UnauthorizedException('User context missing in request');
    }
    const lastSeenAt = await this.usersService.updateLastSeen(
      user._id.toString(),
      new Date(),
    );
    return { ok: true, lastSeenAt };
  }
}
