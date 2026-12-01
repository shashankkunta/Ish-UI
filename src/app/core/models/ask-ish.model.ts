import type { IshAction } from './ish-chat.model';

export type AskIshMessageRole =
  | 'user'
  | 'assistant';


export type AskIshConversationStatus =
  | 'ACTIVE'
  | 'ARCHIVED'
  | 'DELETED';


export type AskIshTitleSource =
  | 'DEFAULT'
  | 'AUTOMATIC'
  | 'MANUAL';


export type AskIshMessageStatus =
  | 'PENDING'
  | 'STREAMING'
  | 'COMPLETED'
  | 'STOPPED'
  | 'FAILED';


export interface AskIshConversation {

  readonly id: string;

  readonly title: string;

  readonly titleSource: AskIshTitleSource;

  readonly status: AskIshConversationStatus;

  readonly createdAt: string;

  readonly updatedAt: string;

  readonly lastMessageAt: string | null;

}


export interface AskIshMessage {

  readonly id: string;

  readonly conversationId: string;

  readonly sequenceNumber: string;

  readonly requestId: string;

  readonly role: AskIshMessageRole;

  readonly content: string;

  readonly actions?: readonly IshAction[];

  readonly status: AskIshMessageStatus;

  readonly createdAt: string;

  readonly updatedAt: string;

  readonly completedAt: string | null;

}



export interface AskIshChatRequest {

  readonly conversationId: string | null;

  readonly requestId: string;

  readonly message: string;

}



export interface AskIshChatResponse {

  readonly conversation: AskIshConversation;

  readonly userMessage: AskIshMessage;

  readonly assistantMessage: AskIshMessage;

  readonly replayed: boolean;

}


export interface AskIshConversationPage {

  readonly conversations:
    readonly AskIshConversation[];

  readonly page: number;

  readonly size: number;

  readonly totalElements: string;

  readonly totalPages: number;

  readonly hasNext: boolean;

  readonly hasPrevious: boolean;

}


export interface AskIshConversationHistory {

  readonly conversation: AskIshConversation;

  readonly messages: readonly AskIshMessage[];

  readonly hasOlderMessages: boolean;

  readonly nextBeforeSequence: string | null;

}

export interface AskIshConversationQuery {

  readonly status?: 'ACTIVE' | 'ARCHIVED';

  readonly search?: string;

  readonly page?: number;

  readonly size?: number;

}



export interface AskIshRenameRequest {

  readonly title: string;

}


export interface AskIshStopRequest {

  readonly requestId: string;

}

export type AskIshStatus =
  | 'idle'
  | 'loading-history'
  | 'loading-conversations'
  | 'loading-older-messages'
  | 'sending-message'
  | 'stopping-generation'
  | 'clearing-conversation'
  | 'error';
