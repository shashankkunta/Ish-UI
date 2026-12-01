
export interface SubjectResponse {
  id: number;
  name: string;
}

export interface DashboardSubject {
  id: number;
  name: string;
  icon: string;
  chaptersCompleted: number;
  totalChapters: number;
  progress: number;
}
