import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { TypeSummary, type EntryTypeOption } from './accounting-batches.model';

/**
 * The Build Batch dialog's entry types: one dropdown of checkboxes. A ticked type is in the pool, an
 * unticked one is left out, so unlike a list filter an empty selection means nothing, not everything.
 * The trigger says how many are ticked; the dialog owns the options and is told of each change.
 */
@Component({
    standalone: true,
    selector: 'mja-entry-type-picker',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <button type="button" class="mja-etp__trigger mj-input" aria-label="Entry types" aria-haspopup="listbox"
            [attr.aria-expanded]="IsOpen" [disabled]="Disabled || Options.length === 0" (click)="IsOpen = !IsOpen">
            <span class="mja-etp__value">{{ Summary }}</span>
            <i class="fa-solid fa-chevron-down mja-etp__arrow" aria-hidden="true"></i>
        </button>
        @if (IsOpen && Options.length > 0) {
            <div class="mja-etp__panel" role="listbox" aria-multiselectable="true" aria-label="Entry types">
                <div class="mja-etp__all">
                    <button type="button" class="mja-etp__link" [disabled]="Disabled" (click)="SetAll.emit(true)">Select all</button>
                    <button type="button" class="mja-etp__link" [disabled]="Disabled" (click)="SetAll.emit(false)">Clear</button>
                </div>
                @for (option of Options; track option.Code) {
                    <label class="mja-etp__opt" role="option" [attr.aria-selected]="option.Included">
                        <input type="checkbox" [checked]="option.Included" [disabled]="Disabled" (change)="OnToggle(option, $event)"
                            [attr.aria-label]="'Include ' + option.Label + ' entries'" />
                        <span>{{ option.Label }}</span>
                    </label>
                }
            </div>
        }
    `,
    styles: [`
        :host { display: block; position: relative; }
        .mja-etp__trigger {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            width: 100%;
            height: 34px;
            padding: 0 10px;
            border: 1px solid var(--mj-border-default);
            border-radius: var(--mj-radius-sm, 6px);
            background: var(--mj-bg-surface);
            color: var(--mj-text-primary);
            font: inherit;
            font-size: 13px;
            text-align: left;
            cursor: pointer;
        }
        .mja-etp__trigger:disabled { cursor: default; color: var(--mj-text-muted); }
        .mja-etp__trigger:focus-visible { border-color: var(--mj-brand-primary); outline: none; }
        .mja-etp__value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .mja-etp__arrow { flex: none; font-size: 11px; color: var(--mj-text-muted); }
        .mja-etp__panel {
            position: absolute;
            top: calc(100% + 4px);
            left: 0;
            z-index: 60;
            min-width: 100%;
            max-height: 320px;
            overflow-y: auto;
            padding: 6px;
            background: var(--mj-bg-surface-elevated, var(--mj-bg-surface));
            border: 1px solid var(--mj-border-default);
            border-radius: 8px;
            box-shadow: 0 4px 16px rgba(0, 0, 0, 0.16);
        }
        .mja-etp__all {
            display: flex;
            gap: 14px;
            padding: 4px 9px 8px;
            border-bottom: 1px solid var(--mj-border-subtle);
            margin-bottom: 4px;
        }
        .mja-etp__link {
            padding: 0;
            border: none;
            background: none;
            color: var(--mj-brand-primary);
            font: inherit;
            font-size: 12px;
            cursor: pointer;
        }
        .mja-etp__link:hover { text-decoration: underline; }
        .mja-etp__opt {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 6px 9px;
            border-radius: 6px;
            font-size: 13px;
            color: var(--mj-text-primary);
            white-space: nowrap;
            cursor: pointer;
        }
        .mja-etp__opt:hover { background: var(--mj-bg-surface-hover); }
        .mja-etp__opt input { width: 16px; height: 16px; accent-color: var(--mj-brand-primary); cursor: pointer; }
    `],
})
export class EntryTypePickerComponent implements OnInit, OnDestroy {
    private host = inject(ElementRef).nativeElement as HTMLElement;
    private cdr = inject(ChangeDetectorRef);

    /** The types offered, each with whether it is ticked. */
    @Input() Options: readonly EntryTypeOption[] = [];
    @Input() Disabled = false;

    @Output() Changed = new EventEmitter<{ Option: EntryTypeOption; Included: boolean }>();
    @Output() SetAll = new EventEmitter<boolean>();

    public IsOpen = false;

    public get Summary(): string {
        return TypeSummary(this.Options);
    }

    public OnToggle(option: EntryTypeOption, event: Event): void {
        this.Changed.emit({ Option: option, Included: (event.target as HTMLInputElement).checked });
    }

    /**
     * A press anywhere outside closes the list. It is heard on the way down (capture), because the
     * dialog this sits in stops clicks from reaching the document, so a listener there never fires.
     */
    private readonly closeOnOutsidePress = (event: Event): void => {
        if (!this.IsOpen || this.host.contains(event.target as Node)) return;
        this.IsOpen = false;
        this.cdr.markForCheck();
    };

    /**
     * Escape closes the open list and goes no further: the dialog this sits in also closes on Escape,
     * and one press should close one thing. Heard on the way down, ahead of the dialog's listener.
     */
    private readonly closeOnEscape = (event: KeyboardEvent): void => {
        if (!this.IsOpen || event.key !== 'Escape') return;
        event.stopPropagation();
        this.IsOpen = false;
        this.cdr.markForCheck();
    };

    public ngOnInit(): void {
        document.addEventListener('pointerdown', this.closeOnOutsidePress, true);
        document.addEventListener('keydown', this.closeOnEscape, true);
    }

    public ngOnDestroy(): void {
        document.removeEventListener('pointerdown', this.closeOnOutsidePress, true);
        document.removeEventListener('keydown', this.closeOnEscape, true);
    }
}
