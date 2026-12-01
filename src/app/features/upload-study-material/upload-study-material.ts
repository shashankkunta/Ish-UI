
import {
  Component,
  computed,
  inject,
  signal
} from '@angular/core';

import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { BackButton } from '../../shared/components/back-button/back-button';
import {
  StudyMaterialService,
  StudyMaterialCoursePreview,
  StudyMaterialPreviewModule,
  StudyMaterialPreviewLesson
} from '../../core/services/study-material.service';

type MaterialKind = 'CHAPTER' | 'PAGES' | 'NOTES';
type LearningGoal = 'UNDERSTAND' | 'EXAM' | 'REVISE';

interface SelectedMaterial {
  id: number;
  file: File;
  name: string;
  size: number;
  isPdf: boolean;
}

@Component({
  selector: 'app-upload-study-material',
  standalone: true,
  imports: [FormsModule, RouterLink, BackButton],
  templateUrl: './upload-study-material.html',
  styleUrl: './upload-study-material.scss'
})
export class UploadStudyMaterial {

  readonly studyMaterialService =
    inject(StudyMaterialService);

  private readonly router = inject(Router);

readonly extractedPageCount = signal<number | null>(null);


  readonly maxPages = 50;
  readonly maxPdfBytes = 20 * 1024 * 1024;
  readonly maxImageBytes = 15 * 1024 * 1024;

  readonly files = signal<SelectedMaterial[]>([]);
  readonly error = signal('');
  readonly notice = signal('');

  readonly materialKind = signal<MaterialKind>('CHAPTER');
  readonly learningGoal = signal<LearningGoal>('UNDERSTAND');
  readonly courseName = signal('');
  readonly dragging = signal(false);

  readonly generating = signal(false);
  readonly saving = signal(false);

  readonly preview =
    signal<StudyMaterialCoursePreview | null>(null);

  readonly materialId = signal<number | null>(null);

  private nextId = 1;

  readonly imageCount = computed(() =>
    this.files().filter(item => !item.isPdf).length
  );

  readonly hasPdf = computed(() =>
    this.files().some(item => item.isPdf)
  );

  readonly knownPages = computed(() => this.imageCount());

  readonly pageCountPending = computed(() => this.hasPdf());

  readonly remainingPages = computed(() =>
    Math.max(0, this.maxPages - this.knownPages())
  );

  readonly progressPercent = computed(() =>
    Math.min(
      100,
      (this.knownPages() / this.maxPages) * 100
    )
  );

  readonly canPrepare = computed(() =>
    this.files().length === 1 &&
    this.hasPdf() &&
    this.courseName().trim().length > 0 &&
    this.courseName().trim().length <= 120 &&
    !this.studyMaterialService.uploading() &&
    !this.generating() &&
    !this.saving()
  );

  readonly canSave = computed(() => {
    const course = this.preview();

    if (!course || this.saving() || this.generating()) {
      return false;
    }

    if (
      !course.title.trim() ||
      !course.goal.trim() ||
      !course.topic.trim() ||
      course.durationWeeks < 1 ||
      course.durationWeeks > 52 ||
      course.hoursPerDay < 0.5 ||
      course.hoursPerDay > 12
    ) {
      return false;
    }

    return (
      course.modules.length > 0 &&
      course.modules.length <= 12 &&
      course.modules.every(module =>
        module.title.trim().length > 0 &&
        module.lessons.length > 0 &&
        module.lessons.length <= 15 &&
        module.lessons.every(lesson =>
          lesson.title.trim().length > 0 &&
          lesson.description.trim().length > 0 &&
          lesson.sourcePages.length > 0
        )
      )
    );
  });

  setKind(value: MaterialKind): void {
    this.materialKind.set(value);
    this.invalidatePreview();
  }

  setGoal(value: LearningGoal): void {
    this.learningGoal.set(value);
    this.invalidatePreview();
  }

  onCourseNameChange(value: string): void {
    this.courseName.set(value);
    this.invalidatePreview();
  }

  onFileInput(event: Event): void {
    const input = event.target as HTMLInputElement;

    if (input.files) {
      this.addFiles(Array.from(input.files));
    }

    input.value = '';
  }

  onCameraInput(event: Event): void {
    const input = event.target as HTMLInputElement;

    this.error.set(
      'Camera scanning will be available after OCR ' +
      'and secure image storage are implemented. ' +
      'Please upload a selectable-text PDF for now.'
    );

    input.value = '';
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);

    if (event.dataTransfer?.files) {
      this.addFiles(Array.from(event.dataTransfer.files));
    }
  }

  addFiles(incoming: File[]): void {
    this.error.set('');
    this.notice.set('');

    const next = [...this.files()];
    const failures: string[] = [];

    for (const file of incoming) {
      const isPdf =
        file.type === 'application/pdf' ||
        /\.pdf$/i.test(file.name);

      if (!isPdf) {
        failures.push(
          `${file.name}: only PDF uploads are supported ` +
          'until image OCR is implemented.'
        );
        continue;
      }

      if (file.size === 0 || file.size > this.maxPdfBytes) {
        failures.push(
          `${file.name}: PDF must be between 1 byte and 20 MB.`
        );
        continue;
      }

      if (next.length > 0) {
        failures.push('Only one PDF can be uploaded at a time.');
        continue;
      }

      next.push({
        id: this.nextId++,
        file,
        name: file.name,
        size: file.size,
        isPdf: true
      });
    }

    if (next.length !== this.files().length) {
      this.invalidatePreview();
    }

    this.files.set(next);

    if (failures.length) {
      this.error.set(failures.join(' '));
    }
  }

  removeFile(id: number): void {
    this.files.update(current =>
      current.filter(item => item.id !== id)
    );

    this.invalidatePreview();
    this.error.set('');
    this.notice.set('');
  }

  formatSize(bytes: number): string {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  private invalidatePreview(): void {
    this.preview.set(null);
    this.materialId.set(null);
    this.extractedPageCount.set(null);
  }

  async prepareCourse(): Promise<void> {
    if (!this.canPrepare()) {
      return;
    }

    this.error.set('');
    this.notice.set('');
    this.preview.set(null);

    try {
      const result = await this.studyMaterialService.extract({
        files: this.files().map(item => item.file),
        courseName: this.courseName().trim(),
        materialKind: this.materialKind(),
        learningGoal: this.learningGoal()
      });

      this.materialId.set(result.materialId);

      if (result.status !== 'TEXT_EXTRACTED') {
        this.notice.set(
          `${result.ocrRequiredPageCount} page(s) require OCR. ` +
          'AI generation is unavailable until OCR is completed.'
        );
        return;
      }

      this.generating.set(true);
      this.extractedPageCount.set(result.pageCount);

      const generated =
        await this.studyMaterialService.generatePreview(
          result.materialId
        );

      this.preview.set(generated);

      this.notice.set(
        `Course preview generated from ${result.pageCount} pages. ` +
        'Review and edit it before saving.'
      );

    } catch (error: unknown) {
      this.error.set(this.errorMessage(error));
    } finally {
      this.generating.set(false);
    }
  }

  updateCourseField(
    field: 'title' | 'goal' | 'topic',
    value: string
  ): void {
    this.preview.update(course =>
      course ? { ...course, [field]: value } : null
    );
  }

  updateCourseNumber(
    field: 'durationWeeks' | 'hoursPerDay',
    value: number
  ): void {
    this.preview.update(course =>
      course ? { ...course, [field]: value } : null
    );
  }

  updateModuleTitle(
    moduleIndex: number,
    title: string
  ): void {
    this.changeModules(modules => {
      modules[moduleIndex].title = title;
    });
  }

  updateLesson(
    moduleIndex: number,
    lessonIndex: number,
    field: 'title' | 'description',
    value: string
  ): void {
    this.changeModules(modules => {
      const lesson = modules[moduleIndex].lessons[lessonIndex];
      lesson[field] = value;
    });
  }

  addModule(): void {
    const course = this.preview();

    if (!course || course.modules.length >= 12) {
      return;
    }

    const firstPage = this.firstSourcePage();

    this.changeModules(modules => {
      modules.push({
        title: 'New Module',
        lessons: [{
          title: 'New Lesson',
          description: 'Describe what this lesson covers.',
          sourcePages: [firstPage]
        }]
      });
    });
  }

  removeModule(moduleIndex: number): void {
    const course = this.preview();

    if (!course || course.modules.length <= 1) {
      return;
    }

    this.changeModules(modules => {
      modules.splice(moduleIndex, 1);
    });
  }

  moveModule(
    moduleIndex: number,
    direction: -1 | 1
  ): void {
    this.changeModules(modules => {
      const target = moduleIndex + direction;

      if (target < 0 || target >= modules.length) {
        return;
      }

      [modules[moduleIndex], modules[target]] =
        [modules[target], modules[moduleIndex]];
    });
  }

  addLesson(moduleIndex: number): void {
    const course = this.preview();
    const module = course?.modules[moduleIndex];

    if (!module || module.lessons.length >= 15) {
      return;
    }

    const firstPage = this.firstSourcePage();

    this.changeModules(modules => {
      modules[moduleIndex].lessons.push({
        title: 'New Lesson',
        description: 'Describe what this lesson covers.',
        sourcePages: [firstPage]
      });
    });
  }

  removeLesson(
    moduleIndex: number,
    lessonIndex: number
  ): void {
    const course = this.preview();
    const module = course?.modules[moduleIndex];

    if (!module || module.lessons.length <= 1) {
      return;
    }

    this.changeModules(modules => {
      modules[moduleIndex].lessons.splice(lessonIndex, 1);
    });
  }

  moveLesson(
    moduleIndex: number,
    lessonIndex: number,
    direction: -1 | 1
  ): void {
    this.changeModules(modules => {
      const lessons = modules[moduleIndex].lessons;
      const target = lessonIndex + direction;

      if (target < 0 || target >= lessons.length) {
        return;
      }

      [lessons[lessonIndex], lessons[target]] =
        [lessons[target], lessons[lessonIndex]];
    });
  }

  
updateSourcePages(
  moduleIndex: number,
  lessonIndex: number,
  value: string
): void {

  const maxPage = this.extractedPageCount();

  const parts = value
    .split(',')
    .map(item => item.trim());

  const valid =
    maxPage !== null &&
    parts.length > 0 &&
    parts.every(item => {
      if (!/^\d+$/.test(item)) {
        return false;
      }

      const page = Number(item);

      return Number.isSafeInteger(page) &&
        page >= 1 &&
        page <= maxPage;
    });

  if (!valid) {
    this.error.set(
      `Enter valid page numbers between 1 and ${maxPage ?? 1}, ` +
      'separated by commas.'
    );
    return;
  }

  const pages = [
    ...new Set(parts.map(Number))
  ];

  this.error.set('');

  this.changeModules(modules => {
    modules[moduleIndex]
      .lessons[lessonIndex]
      .sourcePages = pages;
  });
}


  private firstSourcePage(): number {
    const course = this.preview();

    return course?.modules
      .flatMap(module => module.lessons)
      .flatMap(lesson => lesson.sourcePages)[0] ?? 1;
  }

  private changeModules(
    change: (modules: StudyMaterialPreviewModule[]) => void
  ): void {
    this.preview.update(course => {
      if (!course) {
        return null;
      }

      const modules = structuredClone(course.modules);
      change(modules);

      return { ...course, modules };
    });
  }

  private errorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }

    return 'Unable to prepare the learning path.';
  }


updateLevel(
  level: 'beginner' | 'intermediate' | 'advanced'
): void {
  this.preview.update(course =>
    course ? { ...course, level } : null
  );
}



async saveCourse(): Promise<void> {

  const course = this.preview();
  const materialId = this.materialId();

  if (!course || materialId === null || !this.canSave()) {
    this.error.set(
      'Review the course details before saving.'
    );
    return;
  }

  this.error.set('');
  this.notice.set('');
  this.saving.set(true);

  try {

    const saved =
      await this.studyMaterialService.confirmCourse(
        materialId,
        course
      );

    this.notice.set(
      `Course "${saved.title}" saved successfully.`
    );

    await this.router.navigate(['/learning-path']);

  } catch (error: unknown) {

    this.error.set(
      error instanceof Error
        ? error.message
        : 'Unable to save your course.'
    );

  } finally {
    this.saving.set(false);
  }
}

}
