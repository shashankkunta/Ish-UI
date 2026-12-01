import { IshActionTarget } from './ish-chat.model';

export type IshPageFeatureId =
  | IshActionTarget
  | 'COURSE_DETAIL'
  | 'AI_CLASSROOM'
  | 'EXAM_TAKING'
  | 'EXAM_RESULT';

export interface IshPageContext {
  readonly featureId: IshPageFeatureId;
}