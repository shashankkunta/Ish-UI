
import { Injectable, inject } from '@angular/core';

import {
  HttpClient,
  HttpParams
} from '@angular/common/http';

import {
  Observable,
  throwError
} from 'rxjs';

import { environment } from '../../../environments/environment';

import {
  AskIshChatRequest,
  AskIshChatResponse,
  AskIshConversation,
  AskIshConversationHistory,
  AskIshConversationPage,
  AskIshConversationQuery,
  AskIshRenameRequest,
  AskIshStopRequest
} from '../models/ask-ish.model';


// ==========================================
// ASK ISH SERVICE
// ==========================================

@Injectable({
  providedIn: 'root'
})
export class AskIshService {


  // ========================================
  // DEPENDENCIES
  // ========================================

  private readonly http =
    inject(HttpClient);


  // ========================================
  // API CONFIGURATION
  // ========================================

  private readonly apiUrl =
    `${environment.apiUrl}/ish/ask`;

  private readonly conversationsUrl =
    `${this.apiUrl}/conversations`;

  private readonly messagesUrl =
    `${this.apiUrl}/messages`;


  // ========================================
  // LIMITS
  // ========================================

  readonly maxMessageLength = 4000;

  readonly maxTitleLength = 200;

  readonly maxSearchLength = 200;

  readonly defaultConversationPageSize = 20;

  readonly defaultMessagePageSize = 30;


  // ========================================
  // LIST AND SEARCH CONVERSATIONS
  // ========================================

  listConversations(
    query: AskIshConversationQuery = {}
  ): Observable<AskIshConversationPage> {

    let params = new HttpParams()

      .set(
        'status',
        query.status ?? 'ACTIVE'
      )

      .set(
        'page',
        query.page ?? 0
      )

      .set(
        'size',
        query.size ??
          this.defaultConversationPageSize
      );


    const search =
      query.search?.trim();


    if (search) {

      if (
        Array.from(search).length >
        this.maxSearchLength
      ) {

        return throwError(
          () => new Error(
            'Search text is too long.'
          )
        );

      }

      params = params.set(
        'search',
        search
      );

    }


    return this.http.get<AskIshConversationPage>(

      this.conversationsUrl,

      { params }

    );

  }


  // ========================================
  // GET CONVERSATION
  // ========================================

  getConversation(
    conversationId: string
  ): Observable<AskIshConversation> {

    return this.http.get<AskIshConversation>(

      this.conversationUrl(
        conversationId
      )

    );

  }


  // ========================================
  // GET MESSAGE HISTORY
  // ========================================

  getConversationHistory(

    conversationId: string,

    beforeSequence: string | null = null,

    size: number = this.defaultMessagePageSize

  ): Observable<AskIshConversationHistory> {

    let params =
      new HttpParams()
        .set('size', size);


    if (beforeSequence !== null) {

      params = params.set(

        'beforeSequence',

        beforeSequence

      );

    }


    return this.http.get<AskIshConversationHistory>(

      `${this.conversationUrl(conversationId)}/messages`,

      { params }

    );

  }


  // ========================================
  // SEND MESSAGE
  // ========================================

  sendMessage(

    request: AskIshChatRequest

  ): Observable<AskIshChatResponse> {


    if (!request.message.trim()) {

      return throwError(
        () => new Error(
          'Message is required.'
        )
      );

    }


    if (
      request.message.length >
      this.maxMessageLength
    ) {

      return throwError(
        () => new Error(
          'Message exceeds maximum length.'
        )
      );

    }


    if (request.message.includes('\0')) {

      return throwError(
        () => new Error(
          'Message contains invalid characters.'
        )
      );

    }


    return this.http.post<AskIshChatResponse>(

      this.messagesUrl,

      request

    );

  }


  // ========================================
  // CREATE MESSAGE REQUEST
  // ========================================

  createMessageRequest(

    conversationId: string | null,

    message: string

  ): AskIshChatRequest {

    return {

      conversationId,

      requestId: crypto.randomUUID(),

      message

    };

  }


  // ========================================
  // RENAME CONVERSATION
  // ========================================

  renameConversation(

    conversationId: string,

    title: string

  ): Observable<AskIshConversation> {

    const normalizedTitle =
      title.trim()
        .replace(/\s+/gu, ' ');


    if (!normalizedTitle) {

      return throwError(
        () => new Error(
          'Conversation title is required.'
        )
      );

    }


    if (
      Array.from(normalizedTitle).length >
      this.maxTitleLength
    ) {

      return throwError(
        () => new Error(
          'Conversation title is too long.'
        )
      );

    }


    const request: AskIshRenameRequest = {

      title: normalizedTitle

    };


    return this.http.patch<AskIshConversation>(

      `${this.conversationUrl(conversationId)}/title`,

      request

    );

  }


  // ========================================
  // ARCHIVE CONVERSATION
  // ========================================

  archiveConversation(

    conversationId: string

  ): Observable<AskIshConversation> {

    return this.http.post<AskIshConversation>(

      `${this.conversationUrl(conversationId)}/archive`,

      null

    );

  }


  // ========================================
  // UNARCHIVE CONVERSATION
  // ========================================

  unarchiveConversation(

    conversationId: string

  ): Observable<AskIshConversation> {

    return this.http.post<AskIshConversation>(

      `${this.conversationUrl(conversationId)}/unarchive`,

      null

    );

  }


  // ========================================
  // DELETE CONVERSATION
  // ========================================

  deleteConversation(

    conversationId: string

  ): Observable<void> {

    return this.http.delete<void>(

      this.conversationUrl(
        conversationId
      )

    );

  }


  // ========================================
  // STOP GENERATION
  // ========================================

  stopGeneration(

    conversationId: string,

    requestId: string

  ): Observable<AskIshChatResponse> {

    const request: AskIshStopRequest = {

      requestId

    };


    return this.http.post<AskIshChatResponse>(

      `${this.conversationUrl(conversationId)}/stop`,

      request

    );

  }


  // ========================================
  // CONVERSATION URL
  // ========================================

  private conversationUrl(

    conversationId: string

  ): string {

    return `${this.conversationsUrl}/${encodeURIComponent(conversationId)}`;

  }

}
