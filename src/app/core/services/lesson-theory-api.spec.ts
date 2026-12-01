
import { TestBed } from '@angular/core/testing';

import {
  provideHttpClient
} from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';

import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach
} from 'vitest';

import {
  LessonTheoryApiService
} from './lesson-theory-api';

import type {
  LessonTheoryResponse
} from '../models/lesson-theory';

describe('LessonTheoryApiService', () => {

  let service: LessonTheoryApiService;
  let httpTesting: HttpTestingController;

  const apiUrl =
    'http://localhost:8080/api/lessons';

  const lessonId = 21;
  const stepId = 49;

  const theoryUrl =
    `${apiUrl}/${lessonId}/steps/${stepId}/detailed-theory`;

  const mockResponse: LessonTheoryResponse = {
    lessonId: 21,
    stepId: 49,

    title: 'Handling Side Effects with useEffect',

    content: {
      introduction: 'Introduction to side effects.',

      theory: 'Detailed explanation of useEffect.',

      whyItMatters: 'Synchronizes external systems.',

      howItWorks: 'React manages effect execution.',

      realWorldAnalogy: 'An automated watering system.',

      examples: [
        {
          title: 'Document Title Sync',

          explanation:
            'Update the browser document title.',

          code:
            'useEffect(() => { document.title = "Hello"; }, []);',

          language: 'javascript'
        }
      ],

      commonMistakes: [
        'Missing reactive dependencies.'
      ],

      keyTakeaways: [
        'Effects synchronize with external systems.'
      ],

      practiceQuestions: [
        {
          question: 'Why is cleanup important?',

          answer:
            'Cleanup releases resources used by an effect.'
        }
      ],

      teachingSentences: [
        'Today we will learn about side effects.',
        'Effects synchronize external systems.'
      ]
    },

    provider: 'GEMINI',

    model: 'gemini-3.1-flash-lite',

    cached: true
  };

  beforeEach(() => {

    TestBed.configureTestingModule({
      providers: [
        LessonTheoryApiService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });

    service = TestBed.inject(
      LessonTheoryApiService
    );

    httpTesting = TestBed.inject(
      HttpTestingController
    );
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should be created', () => {

    expect(service).toBeTruthy();
  });

  it('should retrieve existing detailed theory', () => {

    service.getDetailedTheory(
      lessonId,
      stepId
    ).subscribe(response => {

      expect(response).toEqual(mockResponse);

      expect(response.cached).toBe(true);
    });

    const request = httpTesting.expectOne(
      theoryUrl
    );

    expect(request.request.method).toBe('GET');

    request.flush(mockResponse);
  });

  it('should generate detailed theory', () => {

    const generatedResponse: LessonTheoryResponse = {
      ...mockResponse,
      cached: false
    };

    service.generateDetailedTheory(
      lessonId,
      stepId
    ).subscribe(response => {

      expect(response.cached).toBe(false);

      expect(response.content.theory).toBe(
        generatedResponse.content.theory
      );
    });

    const request = httpTesting.expectOne(
      `${theoryUrl}/generate`
    );

    expect(request.request.method).toBe('POST');

    expect(request.request.body).toEqual({});

    request.flush(generatedResponse);
  });

  it('should reuse existing theory without generation', () => {

    service.getOrGenerateDetailedTheory(
      lessonId,
      stepId
    ).subscribe(response => {

      expect(response.cached).toBe(true);
    });

    const request = httpTesting.expectOne(
      theoryUrl
    );

    request.flush(mockResponse);

    httpTesting.expectNone(
      `${theoryUrl}/generate`
    );
  });

  it('should generate theory when existing theory is missing', () => {

    service.getOrGenerateDetailedTheory(
      lessonId,
      stepId
    ).subscribe(response => {

      expect(response.cached).toBe(false);
    });

    const getRequest = httpTesting.expectOne(
      theoryUrl
    );

    getRequest.flush(
      {
        message: 'Detailed theory not found'
      },
      {
        status: 404,
        statusText: 'Not Found'
      }
    );

    const postRequest = httpTesting.expectOne(
      `${theoryUrl}/generate`
    );

    expect(postRequest.request.method).toBe(
      'POST'
    );

    postRequest.flush({
      ...mockResponse,
      cached: false
    });
  });

  it('should not generate theory when access is forbidden', () => {

    let receivedStatus: number | undefined;

    service.getOrGenerateDetailedTheory(
      lessonId,
      stepId
    ).subscribe({
      next: () => {
        throw new Error('Expected forbidden response');
      },
      error: error => {
        receivedStatus = error.status;
      }
    });

    const request = httpTesting.expectOne(
      theoryUrl
    );

    request.flush(
      {
        message: 'Forbidden'
      },
      {
        status: 403,
        statusText: 'Forbidden'
      }
    );

    expect(receivedStatus).toBe(403);

    httpTesting.expectNone(
      `${theoryUrl}/generate`
    );
  });

  it('should propagate server errors without generation', () => {

    let receivedStatus: number | undefined;

    service.getOrGenerateDetailedTheory(
      lessonId,
      stepId
    ).subscribe({
      next: () => {
        throw new Error('Expected server error');
      },
      error: error => {
        receivedStatus = error.status;
      }
    });

    const request = httpTesting.expectOne(
      theoryUrl
    );

    request.flush(
      {
        message: 'Internal server error'
      },
      {
        status: 500,
        statusText: 'Internal Server Error'
      }
    );

    expect(receivedStatus).toBe(500);

    httpTesting.expectNone(
      `${theoryUrl}/generate`
    );
  });
});
