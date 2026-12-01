
import {
  Directive,
  ElementRef,
  OnDestroy,
  AfterViewInit,
  inject
} from '@angular/core';

@Directive({
  selector: '[appClassroomSplitter]',
  standalone: true
})
export class ClassroomSplitterDirective
  implements AfterViewInit, OnDestroy {

  private readonly element =
    inject(ElementRef<HTMLElement>);

  private splitter!: HTMLElement;
  private grid!: HTMLElement;

  private dragging = false;
  private pointerId: number | null = null;

  ngAfterViewInit(): void {
    this.splitter = this.element.nativeElement;
    this.grid = this.splitter.parentElement!;

    this.splitter.addEventListener(
      'pointerdown',
      this.onPointerDown
    );

    document.addEventListener(
      'pointermove',
      this.onPointerMove
    );

    document.addEventListener(
      'pointerup',
      this.onPointerUp
    );

    document.addEventListener(
      'pointercancel',
      this.onPointerUp
    );

    this.splitter.addEventListener(
      'dblclick',
      this.onDoubleClick
    );

    this.splitter.addEventListener(
      'keydown',
      this.onKeyDown
    );

    console.log(
      '[ClassroomSplitter] Initialized',
      this.grid
    );
  }

  private readonly onPointerDown = (
    event: PointerEvent
  ): void => {
    if (event.button !== 0 || !event.isPrimary) {
      return;
    }

    event.preventDefault();

    this.dragging = true;
    this.pointerId = event.pointerId;

    this.splitter.classList.add('is-dragging');

    document.body.classList.add(
      'classroom-resizing'
    );

    this.updatePosition(event.clientX);
  };

  private readonly onPointerMove = (
    event: PointerEvent
  ): void => {
    if (
      !this.dragging ||
      event.pointerId !== this.pointerId
    ) {
      return;
    }

    event.preventDefault();

    this.updatePosition(event.clientX);
  };

  private readonly onPointerUp = (
    event: PointerEvent
  ): void => {
    if (event.pointerId !== this.pointerId) {
      return;
    }

    this.stopDragging();
  };

  private readonly onDoubleClick = (
    event: MouseEvent
  ): void => {
    event.preventDefault();
    this.setPercent(42.5);
  };

  private readonly onKeyDown = (
    event: KeyboardEvent
  ): void => {
    const current = this.currentPercent();
    const step = event.shiftKey ? 10 : 5;

    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        this.setPercent(current - step);
        break;

      case 'ArrowRight':
        event.preventDefault();
        this.setPercent(current + step);
        break;

      case 'Home':
        event.preventDefault();
        this.setPercent(20);
        break;

      case 'End':
        event.preventDefault();
        this.setPercent(80);
        break;
    }
  };

  private updatePosition(clientX: number): void {
    const rect = this.grid.getBoundingClientRect();

    if (rect.width <= 0) {
      return;
    }

    const percent = Math.max(
      20,
      Math.min(
        80,
        ((clientX - rect.left) / rect.width) * 100
      )
    );

    this.setPercent(percent);
  }

  private setPercent(percent: number): void {
    const value = Math.max(
      20,
      Math.min(80, percent)
    );

    this.grid.style.setProperty(
      '--teacher-panel-percent',
      `${value}%`
    );

    this.splitter.setAttribute(
      'aria-valuenow',
      String(Math.round(value))
    );
  }

  private currentPercent(): number {
    const value = getComputedStyle(this.grid)
      .getPropertyValue('--teacher-panel-percent');

    return Number.parseFloat(value) || 42.5;
  }

  private stopDragging(): void {
    this.dragging = false;
    this.pointerId = null;

    this.splitter.classList.remove('is-dragging');

    document.body.classList.remove(
      'classroom-resizing'
    );
  }

  ngOnDestroy(): void {
    if (!this.splitter) {
      return;
    }

    this.stopDragging();

    this.splitter.removeEventListener(
      'pointerdown',
      this.onPointerDown
    );

    document.removeEventListener(
      'pointermove',
      this.onPointerMove
    );

    document.removeEventListener(
      'pointerup',
      this.onPointerUp
    );

    document.removeEventListener(
      'pointercancel',
      this.onPointerUp
    );

    this.splitter.removeEventListener(
      'dblclick',
      this.onDoubleClick
    );

    this.splitter.removeEventListener(
      'keydown',
      this.onKeyDown
    );
  }
}
