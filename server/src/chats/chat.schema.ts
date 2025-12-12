import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

@Schema({ timestamps: true })
export class Chat {
  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ default: '' })
  lastMessage: string;

  @Prop({ default: true })
  isPublic: boolean;

  @Prop({ default: false })
  isDirect: boolean;

  @Prop({
    type: [{ type: Types.ObjectId, ref: 'User' }],
    default: [],
  })
  participants: Types.ObjectId[];

  @Prop({
    type: [{ type: Types.ObjectId, ref: 'Message' }],
    default: [],
  })
  messages: Types.ObjectId[];
}

export type ChatDocument = HydratedDocument<Chat>;

export const ChatSchema = SchemaFactory.createForClass(Chat);

ChatSchema.set('toJSON', {
  transform: (_doc, ret: any) => {
    const result = {
      ...ret,
      id: String(ret._id),
      participants: (ret.participants ?? []).map((p: Types.ObjectId) =>
        String(p),
      ),
      messages: (ret.messages ?? []).map((m: Types.ObjectId) => String(m)),
    };
    delete result._id;
    delete result.__v;
    return result;
  },
});
