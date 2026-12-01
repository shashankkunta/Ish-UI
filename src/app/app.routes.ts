
import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth-guard';

export const routes: Routes = [

  // =========================
  // PUBLIC ROUTES
  // =========================

  {
    path: 'login',
    loadComponent: () =>
      import('./features/auth/login/login')
        .then(m => m.Login)
  },

  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./features/auth/forgot-password/forgot-password')
        .then(m => m.ForgotPassword)
  },

  {
    path: 'register',
    loadComponent: () =>
      import('./features/auth/register/register')
        .then(m => m.Register)
  },

  // =========================
  // AUTHENTICATED APPLICATION
  // =========================

  {
    path: '',
    canActivate: [authGuard],

    loadComponent: () =>
      import('./layout/app-layout/app-layout')
        .then(m => m.AppLayout),

    children: [

      // DASHBOARD
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('./features/dashboard/dashboard')
            .then(m => m.Dashboard)
      },

      // ASK ISH
{
  path: 'ask-ish',
  loadComponent: () =>
    import('./features/ask-ish/ask-ish')
      .then(m => m.AskIsh)
},

      // AI CLASSROOM
      {
        path: 'classroom/:lessonId',
        loadComponent: () =>
          import('./features/ai-classroom/ai-classroom')
            .then(m => m.AiClassroom)
      },

      // =========================
      // EXAMS
      // =========================

      // Exam listing
      {
        path: 'exams',
        pathMatch: 'full',
        loadComponent: () =>
          import('./features/exams/exam-list/exam-list')
            .then(m => m.ExamList)
      },

      // Subject, chapter and lesson selection
      {
        path: 'exams/create',
        loadComponent: () =>
          import('./features/exams/exam-selection/exam-selection')
            .then(m => m.ExamSelection)
      },

      // AI-generated exam taking
      {
        path: 'exams/backend/:attemptId/take',
        loadComponent: () =>
          import('./features/exams/exam-taking/exam-taking')
            .then(m => m.ExamTaking)
      },

      // AI-generated exam results
      {
        path: 'exams/backend/:attemptId/result',
        loadComponent: () =>
          import('./features/exams/exam-result/exam-result')
            .then(m => m.ExamResult)
      },

      // Existing mock exam taking
      {
        path: 'exams/:examId/take',
        loadComponent: () =>
          import('./features/exams/exam-taking/exam-taking')
            .then(m => m.ExamTaking)
      },

      // Existing mock exam results
      {
        path: 'exams/result/:attemptId',
        loadComponent: () =>
          import('./features/exams/exam-result/exam-result')
            .then(m => m.ExamResult)
      },

      // Exam analytics
      {
        path: 'exams-analytics',
        loadComponent: () =>
          import('./features/exams/exam-analytics/exam-analytics')
            .then(m => m.ExamAnalytics)
      },

      // Adaptive practice
      {
        path: 'adaptive-practice',
        loadComponent: () =>
          import('./features/exams/adaptive-practice/adaptive-practice')
            .then(m => m.AdaptivePractice)
      },

      // Topic mastery
      {
        path: 'exams/mastery',
        loadComponent: () =>
          import('./features/exams/topic-mastery/topic-mastery')
            .then(m => m.TopicMasteryPage)
      },

      // =========================
      // LEARNING PATH
      // =========================

      {
        path: 'learning-path',
        loadComponent: () =>
          import('./features/exams/learning-path/learning-path')
            .then(m => m.LearningPath)
      },

      {
        path: 'learning-path/create',
        loadComponent: () =>
          import('./features/exams/course-builder/course-builder')
            .then(m => m.CourseBuilderPage)
      },

{
  path: 'account',
  loadComponent: () =>
    import('./features/account/account-settings/account-settings')
      .then(m => m.AccountSettings)
},


      {
        path: 'learning-path/course/:id',
        loadComponent: () =>
          import('./features/exams/course-detail/course-detail')
            .then(m => m.CourseDetail)
      },


{
  path: 'learning-path/upload',
  loadComponent: () =>
    import(
      './features/upload-study-material/upload-study-material'
    ).then(m => m.UploadStudyMaterial)
},

      // LEARNING LIBRARY
      {
        path: 'learning',
        loadComponent: () =>
          import('./features/learning-library/learning-library')
            .then(m => m.LearningLibrary)
      }

    ]
  },

  // =========================
  // FALLBACK
  // =========================

  {
    path: '**',
    redirectTo: ''
  }

];
