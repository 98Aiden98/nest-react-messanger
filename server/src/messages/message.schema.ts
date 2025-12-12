import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type MessageType = 'chat' | 'direct';

@Schema({ timestamps: true })
export class Message {
  @Prop({ required: true })
  content: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  sender: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Chat' })
  chat?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  recipient?: Types.ObjectId;

  @Prop({ required: true, enum: ['chat', 'direct'] })
  type: MessageType;
}

export type MessageDocument = HydratedDocument<Message>;

export const MessageSchema = SchemaFactory.createForClass(Message);

MessageSchema.set('toJSON', {
  transform: (_doc, ret: any) => {
    const result = { ...ret, id: String(ret._id) };
    delete result._id;
    delete result.__v;
    return result;
  },
});

MessageSchema.index({ chat: 1, createdAt: -1 });
MessageSchema.index({ sender: 1, recipient: 1, createdAt: -1 });
