import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true })
  passwordHash: string;

  @Prop({ required: true })
  avatarColor: string;

  @Prop({ type: [{ type: String, ref: 'User' }], default: [] })
  friends: string[];

  @Prop({ type: Date, default: () => new Date() })
  lastSeenAt: Date;
}

export type UserDocument = HydratedDocument<User>;

export const UserSchema = SchemaFactory.createForClass(User);

UserSchema.set('toJSON', {
  transform: (_doc, ret: any) => {
    const result = { ...ret, id: String(ret._id) };
    delete result._id;
    delete result.__v;
    delete result.passwordHash;
    return result;
  },
});
