import { IsString } from 'class-validator';

export class AddFriendDto {
  @IsString()
  userId: string;
}
