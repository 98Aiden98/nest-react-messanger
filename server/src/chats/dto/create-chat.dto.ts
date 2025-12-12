import { IsBoolean, IsOptional, IsString, MinLength } from 'class-validator';

export class CreateChatDto {
  @IsString()
  @MinLength(2)
  title: string;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;
}
