import { environment } from '../../../environments/environment';

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export type LearningGoal =
  | 'BUILD_SKILLS'
  | 'EXAM_PREPARATION'
  | 'CAREER_GROWTH'
  | 'PERSONAL_INTEREST';

export type DifficultyLevel =
  | 'BEGINNER'
  | 'INTERMEDIATE'
  | 'ADVANCED';

  export type KnowledgeCheckMode =
  | 'off'
  | 'adaptive'
  | 'frequent';

export interface LearningPreferences {
  learningGoal: LearningGoal;
  difficultyLevel: DifficultyLevel;
  dailyStudyMinutes: number;
  sessionMinutes: number;
  studyDays: number[];
}


export type TeachingStyle =
  | 'FRIENDLY'
  | 'PROFESSIONAL'
  | 'SOCRATIC';

export type ExplanationDepth =
  | 'SIMPLE'
  | 'BALANCED'
  | 'DETAILED';

export type ResponseLength =
  | 'SHORT'
  | 'MEDIUM'
  | 'LONG';

export type TeachingLanguage =
  | 'en'
  | 'es'
  | 'hi'
  | 'te';

export interface AiPreferences {
  teachingStyle: TeachingStyle;
  explanationDepth: ExplanationDepth;
  responseLength: ResponseLength;
  teachingLanguage: TeachingLanguage;
  voiceName: string | null;
  speechRate: number;
  captionsEnabled: boolean;
  autoAdvance: boolean;
  codeExamplesEnabled: boolean;
  knowledgeCheckMode: KnowledgeCheckMode;
}


export interface NotificationPreferences {
  emailEnabled: boolean;
  studyReminders: boolean;
  examReminders: boolean;
  progressUpdates: boolean;
  reminderTime: string;
  timeZone: string;
  reminderDays: string;
}


export interface PrivacyPreferences {
  learningPersonalization: boolean;
  retentionDays: 30 | 90 | 365 | 1825;
}

export interface AccountDeletionStatus {
  status: 'NONE' | 'REQUESTED';
  requestedAt: string | null;
}

export interface AccountDataExport {
  exportedAt: string;
  account: {
    fullName: string;
    email: string;
  };
  privacyPreferences?: PrivacyPreferences;
  scope: string;
}



@Injectable({
  providedIn: 'root'
})
export class AccountSettingsService {

  private readonly http = inject(HttpClient);

  private readonly baseUrl =
    `${environment.apiUrl}/account`;

  getLearningPreferences(): Observable<LearningPreferences> {
    return this.http.get<LearningPreferences>(
      `${this.baseUrl}/learning-preferences`
    );
  }

  saveLearningPreferences(
    preferences: LearningPreferences
  ): Observable<LearningPreferences> {
    return this.http.put<LearningPreferences>(
      `${this.baseUrl}/learning-preferences`,
      preferences
    );
  }


getAiPreferences(): Observable<AiPreferences> {
  return this.http.get<AiPreferences>(
    `${this.baseUrl}/ai-preferences`
  );
}

saveAiPreferences(
  preferences: AiPreferences
): Observable<AiPreferences> {
  return this.http.put<AiPreferences>(
    `${this.baseUrl}/ai-preferences`,
    preferences
  );
}


getNotificationPreferences(): Observable<NotificationPreferences> {
  return this.http.get<NotificationPreferences>(
    `${this.baseUrl}/notifications`
  );
}

saveNotificationPreferences(
  preferences: NotificationPreferences
): Observable<NotificationPreferences> {
  return this.http.put<NotificationPreferences>(
    `${this.baseUrl}/notifications`,
    preferences
  );
}


getPrivacyPreferences(): Observable<PrivacyPreferences> {
  return this.http.get<PrivacyPreferences>(
    `${this.baseUrl}/privacy`
  );
}

savePrivacyPreferences(
  preferences: PrivacyPreferences
): Observable<PrivacyPreferences> {
  return this.http.put<PrivacyPreferences>(
    `${this.baseUrl}/privacy`,
    preferences
  );
}

exportAccountData(): Observable<AccountDataExport> {
  return this.http.get<AccountDataExport>(
    `${this.baseUrl}/privacy/export`
  );
}

getDeletionStatus(): Observable<AccountDeletionStatus> {
  return this.http.get<AccountDeletionStatus>(
    `${this.baseUrl}/privacy/deletion`
  );
}

requestAccountDeletion(): Observable<AccountDeletionStatus> {
  return this.http.post<AccountDeletionStatus>(
    `${this.baseUrl}/privacy/deletion-request`,
    {}
  );
}

cancelAccountDeletion(): Observable<AccountDeletionStatus> {
  return this.http.post<AccountDeletionStatus>(
    `${this.baseUrl}/privacy/cancel-deletion`,
    {}
  );
}


}
