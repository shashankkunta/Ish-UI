import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AiRateLimit, aiLimitBucket } from '../core/services/ai-rate-limit';
import { Auth } from '../core/services/auth';
export const aiRateLimitInterceptor: HttpInterceptorFn = (request, next) => {
  const limits = inject(AiRateLimit);
  const generation = inject(Auth).getSessionGeneration();
  const bucket = request.method === 'POST' ? aiLimitBucket(request.url) : null;
  return next(request).pipe(
    catchError((error: unknown) => {
      if (bucket && error instanceof HttpErrorResponse && error.status === 429)
        limits.record(bucket, error.headers.get('Retry-After'), generation);
      return throwError(() => error);
    }),
  );
};
