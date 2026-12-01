export type IshRole = 'assistant' | 'user';


export const ISH_NAVIGATION_ROUTES = Object.freeze({

  DASHBOARD: '/',

  MY_LEARNING: '/learning',

  LEARNING_PATHS: '/learning-path',

  CREATE_LEARNING_PATH: '/learning-path/create',

  UPLOAD_STUDY_MATERIAL: '/learning-path/upload',

  EXAMS: '/exams',

  CREATE_EXAM: '/exams/create',

  EXAM_ANALYTICS: '/exams-analytics',

  ADAPTIVE_PRACTICE: '/adaptive-practice',

  TOPIC_MASTERY: '/exams/mastery',

  ACCOUNT_SETTINGS: '/account'

} as const);


export type IshActionTarget =
  keyof typeof ISH_NAVIGATION_ROUTES;



export function isIshActionTarget(
  value: unknown
): value is IshActionTarget {

  return typeof value === 'string'
    && Object.prototype.hasOwnProperty.call(
      ISH_NAVIGATION_ROUTES,
      value
    );

}

export function resolveIshNavigationRoute(
  target: unknown
): string | null {

  if (!isIshActionTarget(target)) {

    return null;

  }

  return ISH_NAVIGATION_ROUTES[target];

}

export interface IshAction {

  label: string;

  target: IshActionTarget;

}


export interface IshMessage {

  id: number;

  role: IshRole;

  text: string;

  actions?: IshAction[];

}


export interface IshResponse {

  text: string;

  actions?: IshAction[];

}