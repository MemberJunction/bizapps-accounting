import { Component, EventEmitter, Input, Output } from '@angular/core';
import { formatJournalMoney } from './journal-entry-panel.helpers';
import {
    AriaSort,
    DimensionSortKey,
    LineNet,
    NextSort,
    SortIconClass,
    SortJournalLines,
    type DimensionColumn,
    type JournalLineRow,
    type JournalLineSortKey,
    type TableSort,
} from './journal-entry-batch-form.model';

/**
 * One journal entry's lines as a table: account, a column per dimension, debit, credit and net.
 * Every column sorts, and a footer can total them. It is what an opened row shows, on the batch form's source entries and in the
 * Build Batch dialog's candidates, so an entry reads the same way before and after it is batched.
 *
 * A host showing several entries passes one `Sort` to all of them and takes `SortChange`, so two open
 * entries read the same way; left alone, the table keeps its own sort.
 */
@Component({
    standalone: true,
    selector: 'mja-journal-entry-lines-table',
    styleUrls: ['./journal-entry-batch-form.css'],
    template: `
        <table class="mja-bf-table mja-bf-table--inner" [attr.aria-label]="Label">
            <thead>
                <tr>
                    <th [attr.aria-sort]="SortState('account')">
                        <button type="button" class="mja-bf-sort" (click)="SortBy('account')">Account <i [class]="SortIcon('account')" aria-hidden="true"></i></button>
                    </th>
                    @for (column of Columns; track column.DimensionID) {
                        <th [title]="column.Name" [attr.aria-sort]="SortState(DimensionKey(column))">
                            <button type="button" class="mja-bf-sort" (click)="SortBy(DimensionKey(column))">{{ column.Code }} <i [class]="SortIcon(DimensionKey(column))" aria-hidden="true"></i></button>
                        </th>
                    }
                    <th class="mja-bf-num" [attr.aria-sort]="SortState('debit')">
                        <button type="button" class="mja-bf-sort" (click)="SortBy('debit')">Debit <i [class]="SortIcon('debit')" aria-hidden="true"></i></button>
                    </th>
                    <th class="mja-bf-num" [attr.aria-sort]="SortState('credit')">
                        <button type="button" class="mja-bf-sort" (click)="SortBy('credit')">Credit <i [class]="SortIcon('credit')" aria-hidden="true"></i></button>
                    </th>
                    <th class="mja-bf-num" [attr.aria-sort]="SortState('net')">
                        <button type="button" class="mja-bf-sort" (click)="SortBy('net')">Net <i [class]="SortIcon('net')" aria-hidden="true"></i></button>
                    </th>
                </tr>
            </thead>
            <tbody>
                @for (line of SortedLines; track line.ID) {
                    <tr>
                        <td>
                            @if (line.AccountCode) { <span class="mja-bf-code">{{ line.AccountCode }}</span> }
                            {{ line.AccountName }}
                        </td>
                        @for (cell of line.Cells; track $index) {
                            <td class="mja-bf-code mja-bf-dim" [title]="cell?.Name || 'No value'">{{ cell?.Code || '' }}</td>
                        }
                        <td class="mja-bf-num">{{ FormatAmount(line.Debit) }}</td>
                        <td class="mja-bf-num">{{ FormatAmount(line.Credit) }}</td>
                        <td class="mja-bf-num">{{ FormatNet(line) }}</td>
                    </tr>
                }
            </tbody>
            @if (ShowTotals) {
                <tfoot>
                    <tr>
                        <td [attr.colspan]="1 + Columns.length">Total</td>
                        <td class="mja-bf-num">{{ FormatAmount(Totals.Debit) }}</td>
                        <td class="mja-bf-num">{{ FormatAmount(Totals.Credit) }}</td>
                        <td class="mja-bf-num">{{ FormatNet(Totals) }}</td>
                    </tr>
                </tfoot>
            }
        </table>
    `,
    host: { class: 'mja-bf-lines' },
})
export class JournalEntryLinesTableComponent {
    @Input({ required: true }) Lines: readonly JournalLineRow[] = [];
    @Input() Columns: readonly DimensionColumn[] = [];
    /** The table's accessible name, e.g. "Lines of JE-2026-000002". */
    @Input() Label = 'Journal entry lines';
    /** Null leaves the lines in line order, the way the entry was written. */
    @Input() Sort: TableSort<JournalLineSortKey> | null = null;
    @Output() SortChange = new EventEmitter<TableSort<JournalLineSortKey>>();
    /** Adds a footer row with the debit, credit and net totals of the lines. */
    @Input() ShowTotals = false;

    /** The lines' totals, to the cent. */
    public get Totals(): { Debit: number; Credit: number } {
        const cents = (pick: (line: JournalLineRow) => number | null): number =>
            Math.round(this.Lines.reduce((sum, line) => sum + Number(pick(line) ?? 0), 0) * 100) / 100;
        return { Debit: cents((line) => line.Debit), Credit: cents((line) => line.Credit) };
    }

    public get SortedLines(): JournalLineRow[] {
        return SortJournalLines(this.Lines, this.Sort, this.Columns);
    }

    public SortBy(key: JournalLineSortKey): void {
        this.Sort = NextSort(this.Sort, key);
        this.SortChange.emit(this.Sort);
    }

    public SortState(key: JournalLineSortKey): 'ascending' | 'descending' | 'none' {
        return AriaSort(this.Sort, key);
    }

    public SortIcon(key: JournalLineSortKey): string {
        return SortIconClass(AriaSort(this.Sort, key));
    }

    public DimensionKey(column: DimensionColumn): JournalLineSortKey {
        return DimensionSortKey(column);
    }

    public FormatAmount(amount: number | null): string {
        return formatJournalMoney(amount);
    }

    /** A line's debit less its credit; a credit shows as a negative number. */
    public FormatNet(line: Pick<JournalLineRow, 'Debit' | 'Credit'>): string {
        return LineNet(line).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
}
