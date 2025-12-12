import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from './user.schema';

export type SafeUser = {
  id: string;
  email: string;
  name: string;
  avatarColor: string;
  friends?: string[];
  lastSeenAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
};

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  async create(data: {
    email: string;
    name: string;
    passwordHash: string;
    avatarColor?: string;
  }): Promise<UserDocument> {
    const avatarColor =
      data.avatarColor ?? this.pickColor(data.email, ['#6bcbef', '#69db7c', '#ffd43b', '#ffa94d']);

    const user = new this.userModel({
      email: data.email,
      name: data.name,
      passwordHash: data.passwordHash,
      avatarColor,
    });

    return user.save();
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email }).exec();
  }

  async findById(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id).exec();
  }

  sanitize(user: UserDocument): SafeUser {
    return {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      avatarColor: user.avatarColor,
      friends: user.friends,
      lastSeenAt: user.lastSeenAt,
      createdAt: user.get('createdAt'),
      updatedAt: user.get('updatedAt'),
    };
  }

  async search(query: string): Promise<SafeUser[]> {
    if (!query) return [];
    const regex = new RegExp(query, 'i');
    const results = await this.userModel
      .find({ $or: [{ name: regex }, { email: regex }] })
      .limit(20)
      .exec();
    return results.map((user) => this.sanitize(user));
  }

  async addFriend(userId: string, friendId: string): Promise<void> {
    if (userId === friendId) {
      throw new Error('Нельзя добавить себя в друзья');
    }

    const [user, friend] = await Promise.all([
      this.userModel.findById(userId),
      this.userModel.findById(friendId),
    ]);
    if (!user || !friend) {
      throw new Error('Пользователь не найден');
    }

    const hasFriend = user.friends?.includes(friendId);
    if (hasFriend) return;

    user.friends = Array.from(new Set([...(user.friends ?? []), friendId]));
    friend.friends = Array.from(new Set([...(friend.friends ?? []), userId]));
    await Promise.all([user.save(), friend.save()]);
  }

  async getFriends(userId: string): Promise<SafeUser[]> {
    const user = await this.userModel.findById(userId);
    if (!user || !user.friends?.length) return [];
    const friends = await this.userModel
      .find({ _id: { $in: user.friends } })
      .exec();
    return friends.map((f) => this.sanitize(f));
  }

  async updateLastSeen(userId: string, when: Date = new Date()): Promise<Date> {
    await this.userModel.updateOne({ _id: userId }, { $set: { lastSeenAt: when } });
    return when;
  }

  private pickColor(seed: string, palette: string[]): string {
    const index =
      seed.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) %
      palette.length;
    return palette[index];
  }
}
