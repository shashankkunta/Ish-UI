import {
  Injectable,
  inject
} from '@angular/core';

import {
  ActivatedRouteSnapshot,
  PRIMARY_OUTLET,
  Router
} from '@angular/router';

import {
  ISH_NAVIGATION_ROUTES
} from '../models/ish-chat.model';

import {
  IshPageContext,
  IshPageFeatureId
} from '../models/ish-page-context.model';


// ============================================
// REGISTERED PAGE ROUTES
// ============================================

const ISH_PAGE_ROUTES: Readonly<
  Record<IshPageFeatureId, string>
> = Object.freeze({

  ...ISH_NAVIGATION_ROUTES,

  COURSE_DETAIL:
    '/learning-path/course/:id',

  AI_CLASSROOM:
    '/classroom/:lessonId',

  EXAM_TAKING:
    '/exams/backend/:attemptId/take',

  EXAM_RESULT:
    '/exams/backend/:attemptId/result'

});


@Injectable({
  providedIn: 'root'
})
export class IshPageContextService {

  private readonly router = inject(Router);


  // ============================================
  // GET CURRENT PAGE CONTEXT
  // ============================================

  getCurrentContext(): IshPageContext | null {

    const routePattern =
      this.resolveCurrentRoutePattern();

    if (routePattern === null) {

      return null;
    }

    const featureIds = Object.keys(
      ISH_PAGE_ROUTES
    ) as IshPageFeatureId[];

    const featureId = featureIds.find(
      id => ISH_PAGE_ROUTES[id] === routePattern
    );

    if (!featureId) {

      return null;
    }

    return {

      featureId

    };
  }


  // ============================================
  // RESOLVE ACTIVE ROUTE PATTERN
  // ============================================

  private resolveCurrentRoutePattern():
    string | null {

    if (!this.router.navigated) {

      return null;
    }

    const segments: string[] = [];

    let current:
      ActivatedRouteSnapshot | undefined =
        this.router.routerState.snapshot.root;

    while (current) {

      const routePath =
        current.routeConfig?.path;

      if (routePath === '**') {

        return null;
      }

      if (routePath) {

        segments.push(
          ...routePath
            .split('/')
            .filter(Boolean)
        );
      }

      current = current.children.find(
        child => child.outlet === PRIMARY_OUTLET
      );
    }

    return segments.length === 0

      ? '/'

      : `/${segments.join('/')}`;
  }

}