import { LogError, Metadata, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { BaseAction } from '@memberjunction/actions';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { UserCache } from '@memberjunction/generic-database-provider';
import {
  assertAutoPostCaller,
  assertAutoPostPolicy,
  autoPostJournalEntryBatch,
  buildJournalEntryBatch,
  findStrandedJournalEntries,
  pendingCompanies,
  recordDispatchFailure,
  JournalEntryBatchFailureNotRecordedError,
  AutoPostDispatchError,
  EmptyJournalEntryBatchError,
  JournalEntryBatchSendRefusedError,
  TasksAppApprovalGate,
  requireDateBound,
  type BuildJournalEntryBatchResult,
  type StrandedJournalEntryBatch,
  type JournalEntryBatchTargetSystem,
  type BuildJournalEntryBatchOptions,
} from '@mj-biz-apps/accounting-core-entities-server';
import { AddDays, BusinessTimeZoneEngine, CalendarDayIn, FromCalendarDay, IsBeforeDay, IsCalendarDay, LastDayOfPriorMonth, ToCalendarDay } from '@mj-biz-apps/common-entities';

/**
 * Action: Accounting.BuildJournalEntryBatches
 *
 * Builds single-company GL posting batches from pending candidate journal entries.
 * Netted per (Company, GLAccount, Dimensions) and transactionally locked.
 *
 * Two modes:
 *   - DEFAULT (attended, A-US7): build only, behind the bizapps-tasks CFO approval gate. Batches
 *     land `Pending` and wait for a human decision. Like AutoPost, this path runs only as the MJ
 *     system user the scheduler resolves — a person builds through the Batches workspace's
 *     `Accounting.BuildJournalEntryBatch` operation, which checks the Finance role; a person
 *     running this action would skip that check.
 *   - AutoPost (unattended, A-US5/A-US6): build → approve → dispatch to the ERP per company through
 *     the engine's `autoPostJournalEntryBatch`, which holds the scheduled-posting approval waiver and
 *     its include-list policy (`assertAutoPostPolicy`) and its system-user restriction
 *     (`assertAutoPostCaller`, #269); both are also checked here before any company is read.
 *     No caller passes a gate into a send (#233).
 *
 * `CutoffMode` exists because scheduled-job action params are Static or SQL-Statement only, with no
 * relative-date value type, and the driver's SQL path returns a row set and swallows errors as
 * `null` — a null cutoff means NO date clause, which would post today's entries. So the relative
 * cutoff is resolved here, in TypeScript, at run time.
 */
@RegisterClass(BaseAction, 'Accounting.BuildJournalEntryBatches')
export class BuildJournalEntryBatchesAction extends BaseAction {
  protected async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
    const provider = Metadata.Provider;
    if (!provider) {
      throw new Error('The batch build could not run: the server has no metadata provider loaded.');
    }
    const user = params.ContextUser;
    const targetSystem = readParam<JournalEntryBatchTargetSystem>(params, 'TargetSystem') ?? 'BusinessCentral';
    const autoPost = isTrue(readParam<boolean | string>(params, 'AutoPost'));
    if (autoPost) assertAutoPostCaller(user);
    else assertSystemUser(user);
    await BusinessTimeZoneEngine.Instance.Config(false, user, provider);
    const options = readBatchOptions(params);
    if (autoPost) assertAutoPostPolicy(options);

    const outcomes = await sweep({ user, provider, targetSystem, options, autoPost });

    return withStrandedNote(summarize(params, outcomes, autoPost), await strandedNote(user, provider));
  }
}

// ─── Inputs ──────────────────────────────────────────────────────────────────────────────

function readParam<T>(params: RunActionParams, name: string): T | undefined {
  const value = params.Params.find(p => p.Name === name)?.Value;
  return (value ?? undefined) as T | undefined;
}

/** Fails closed when the user cache does not hold the system user. */
function assertSystemUser(contextUser: UserInfo): void {
  const systemUser = UserCache.Instance.GetSystemUser();
  if (!systemUser || !contextUser?.ID || !UUIDsEqual(contextUser.ID, systemUser.ID)) {
    throw new Error(
      'No batches were built: this action runs only as the MJ system user, which the scheduled build job runs as. ' +
      'Build a batch from the Batches workspace instead, which checks the Finance role.',
    );
  }
}

/** A scheduled-job Static param arrives JSON-parsed when it can be, and as a raw string when it
 *  cannot — so an admin who typed `True` gets the same answer as the shipped `true`. */
const isTrue = (value: boolean | string | undefined): boolean =>
  value === true || (typeof value === 'string' && value.toLowerCase() === 'true');

function readBatchOptions(params: RunActionParams): BuildJournalEntryBatchOptions {
  const startDate = readParam<string>(params, 'StartDate');
  const entryTypeCodes = readParam<string[]>(params, 'EntryTypeCodes');
  const excludeEntryTypeCodes = readParam<string[]>(params, 'ExcludeEntryTypeCodes');
  const companyIds = readParam<string[]>(params, 'CompanyIDs');

  const now = new Date();
  const zone = BusinessTimeZoneEngine.Instance.Zone;
  const cutoff = resolveCutoff(readParam<string>(params, 'Cutoff'), readParam<string>(params, 'CutoffMode'), now, zone);
  return {
    cutoff,
    postingDate: postingDateForCutoff(cutoff, now, zone),
    // As written: the engine reads its shape (a day, or a date-time → the business day it falls on).
    startDate: startDate ? requireDateBound(startDate, 'Accounting.BuildJournalEntryBatches: StartDate') : null,
    companyIds: companyIds?.length ? companyIds : null,
    entryTypeCodes: entryTypeCodes?.length ? entryTypeCodes : null,
    excludeEntryTypeCodes: excludeEntryTypeCodes?.length ? excludeEntryTypeCodes : null,
  };
}

/**
 * The cutoff handed to `pendingCandidateFilter`, which turns a midnight-UTC cutoff into
 * `EffectiveDate < cutoff + 1 day` — the cutoff DAY is INCLUDED. So "strictly before the run date"
 * is YESTERDAY, and "strictly before the 1st of this month" is the LAST DAY OF THE PRIOR MONTH.
 * "The run date" is the calendar day in the BUSINESS zone: a job that fires at 1 AM UTC on the 1st
 * is still the last evening of the prior month in Chicago. An explicit `Cutoff` always wins, and its
 * SHAPE decides what it means: `YYYY-MM-DD` is that day; a date-time with an offset is the day it falls
 * on in `zone` (golive #168 — `2026-09-30T19:00:00-05:00` is UTC midnight, which `new Date()` made the
 * 1st). Anything else throws, naming `Cutoff`. The result is always a day at UTC midnight.
 */
export function resolveCutoff(explicitCutoff: string | undefined, mode: string | undefined, now: Date, zone: string): Date | null {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (explicitCutoff) {
    const cutoff = requireDateBound(explicitCutoff, 'Accounting.BuildJournalEntryBatches: Cutoff');
    return FromCalendarDay(IsCalendarDay(cutoff) ? cutoff : CalendarDayIn(new Date(cutoff), zone));
  }
  if (!mode) return null;
  const today = CalendarDayIn(now, zone);
  if (mode === 'PriorDay') return FromCalendarDay(AddDays(today, -1));
  if (mode === 'PriorMonth') return FromCalendarDay(LastDayOfPriorMonth(today));
  throw new Error(`The batch build could not run: unknown CutoffMode '${mode}'. Use 'PriorDay' or 'PriorMonth'.`);
}

/**
 * A batch is dated the last day of its sweep window (golive #314), not the run date: a nightly run on
 * 1 September with cutoff 31 August posts on 31 August, so the activity stays in August in the ERP.
 * A cutoff later than today ends the window today: the posting date also bounds the pool, and an
 * unattended run does not post ahead of the day it runs. No cutoff, no window end: null, and the
 * engine dates the batch today.
 */
export function postingDateForCutoff(cutoff: Date | null, now: Date, zone: string): Date | null {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (!cutoff) return null;
  const today = CalendarDayIn(now, zone);
  const cutoffDay = ToCalendarDay(cutoff) ?? today;
  return FromCalendarDay(IsBeforeDay(cutoffDay, today) ? cutoffDay : today);
}

// ─── The sweep ───────────────────────────────────────────────────────────────────────────

/** One company's result. `status` is the batch's real end state, or BUILD_FAILED if none exists. */
interface CompanyOutcome {
  companyId: string;
  batch: BuildJournalEntryBatchResult | null;
  status: string;
  error: string | null;
  /**
   * Whether a human has to look at this. NOT derivable from `status`: a batch that reached `Posted`
   * and then threw on the member `Batched → GLPosted` flip reads as Posted but has journal entries
   * stranded in `Batched`, and a run that reported itself clean would bury them.
   */
  needsAttention: boolean;
}

const BUILD_FAILED = 'BuildFailed';

interface SweepContext {
  user: UserInfo;
  provider: IMetadataProvider;
  targetSystem: JournalEntryBatchTargetSystem;
  options: BuildJournalEntryBatchOptions;
  autoPost: boolean;
}

/**
 * One batch per company (D7), each company independent under AutoPost.
 *
 * A build failure aborts the ATTENDED run, as it always has — those batches carry approval Tasks, so
 * they are visible and a human can act on them. It must NOT abort an UNATTENDED run: the auto-post waiver
 * raises no Task, so every batch already built in this sweep would be stranded `Pending` with no Task,
 * where nothing can approve it, dispatch it (the manual op needs a Task), or re-sweep it (its entries
 * are `Batched`, so the next night skips them). Dispatching each company as it is built keeps that
 * window to the single company that failed.
 */
async function sweep(ctx: SweepContext): Promise<CompanyOutcome[]> {
  const companies = await pendingCompanies(ctx.user, ctx.provider, ctx.options);
  const outcomes: CompanyOutcome[] = [];

  for (const companyId of companies) {
    try {
      // autoPostOne resolves its dispatch failures into an outcome, so only a build failure throws from here.
      outcomes.push(ctx.autoPost
        ? await autoPostOne(companyId, ctx)
        : { companyId, batch: await buildForApproval(companyId, ctx), status: 'Pending', error: null, needsAttention: false });
    } catch (e) {
      if (e instanceof EmptyJournalEntryBatchError) continue; // this company's candidates netted to zero
      if (!ctx.autoPost) throw e;
      const message = e instanceof Error ? e.message : String(e);
      LogError(`Accounting.BuildJournalEntryBatches: build for company ${companyId} failed: ${message}`);
      outcomes.push({ companyId, batch: null, status: BUILD_FAILED, error: message, needsAttention: true });
    }
  }
  return outcomes;
}

/** The attended build: a Pending batch behind the bizapps-tasks CFO gate, with its approval Task. */
function buildForApproval(companyId: string, ctx: SweepContext): Promise<BuildJournalEntryBatchResult> {
  return buildJournalEntryBatch(
    companyId, ctx.targetSystem, ctx.user.ID, ctx.user, ctx.provider, new TasksAppApprovalGate(ctx.provider), ctx.options,
  );
}

// ─── Dispatch (AutoPost only) ────────────────────────────────────────────────────────────

/**
 * Build → Approved → Sent → Posted for one company, through the engine's waiver. `ApprovedByUserID`
 * is stamped with the context user, which in a scheduled run IS the MJ System user the scheduler
 * resolves — the waiver removes the approval STEP, not the audit trail, so this is never null.
 * A build failure throws; a failure once the batch exists becomes an outcome.
 */
async function autoPostOne(companyId: string, ctx: SweepContext): Promise<CompanyOutcome> {
  try {
    const { build, batch: sent } = await autoPostJournalEntryBatch(companyId, ctx.targetSystem, ctx.user, ctx.provider, ctx.options);
    return { companyId, batch: build, status: sent.Status, error: sent.ErrorMessage ?? null, needsAttention: sent.Status !== 'Posted' };
  } catch (e) {
    if (!(e instanceof AutoPostDispatchError)) throw e;
    const batchId = e.Build.batchId;
    LogError(`Accounting.BuildJournalEntryBatches: dispatch of batch ${batchId} failed: ${e.message}`);
    // Another dispatch sent this batch first and owns it. Triage would mark that dispatch's
    // in-flight batch Failed, inviting a retry while its ERP call may still be running (#184).
    if (e.cause instanceof JournalEntryBatchSendRefusedError) {
      return { companyId, batch: e.Build, status: e.cause.Status, error: e.message, needsAttention: e.cause.Status !== 'Posted' };
    }
    // Every route through triage began with a throw, so every one of them needs a human — including
    // the `Posted` one, where the ERP has the journal but the member JE flip did not finish.
    // A Failed save that did not persist after the ERP accepted the batch: triage keeps the reference.
    const acceptedRef = e.cause instanceof JournalEntryBatchFailureNotRecordedError ? e.cause.ExternalJournalEntryBatchRef : null;
    return { companyId, batch: e.Build, needsAttention: true, ...(await triage(batchId, e.message, ctx.user, ctx.provider, acceptedRef)) };
  }
}

/**
 * Report the batch's REAL state after a dispatch throw, never the one we hoped for. `Failed` is
 * reachable only from `Sent`, so a throw that landed the batch elsewhere must be described, not
 * overwritten — see `recordDispatchFailure`.
 */
async function triage(
  batchId: string, message: string, user: UserInfo, provider: IMetadataProvider, acceptedRef: string | null,
): Promise<{ status: string; error: string }> {
  try {
    const { status, marked } = await recordDispatchFailure(batchId, message, user, provider, acceptedRef);
    if (marked) return { status, error: message };
    if (status === 'Posted') {
      // The ERP took this journal. Only the member Batched→GLPosted flip is incomplete, and the
      // repair is to finish that flip — NOT to post again.
      const warning = `ALREADY POSTED TO THE ERP — DO NOT RE-POST. The batch reached the ERP, but some of its journal entries are not yet marked posted; finish them with Resume posting on the batch: ${message}`;
      LogError(`Accounting.BuildJournalEntryBatches: batch ${batchId} ${warning}`);
      return { status, error: warning };
    }
    return { status, error: `Batch left ${status} and NOT marked Failed (only a Sent batch may be): ${message}` };
  } catch (e) {
    const failure = e instanceof Error ? e.message : String(e);
    LogError(`Accounting.BuildJournalEntryBatches: could not record the dispatch failure for batch ${batchId}: ${failure}`);
    return { status: 'Unknown', error: `${message} (and recording that failure also failed: ${failure})` };
  }
}

// ─── Result ──────────────────────────────────────────────────────────────────────────────

function summarize(params: RunActionParams, outcomes: CompanyOutcome[], autoPost: boolean): ActionResultSimple {
  const built = outcomes.filter(o => o.batch !== null);
  const batchesParam = params.Params.find(p => p.Name === 'Batches');
  if (batchesParam) batchesParam.Value = JSON.stringify(outcomes);
  const countParam = params.Params.find(p => p.Name === 'BatchCount');
  if (countParam) countParam.Value = built.length;

  // Nothing to do is a clean run. Nothing BUILT is not, if a company failed trying.
  if (outcomes.length === 0) {
    return { Success: true, Message: 'No candidate journal entries found to batch.', ResultCode: 'NO_BATCHES' };
  }

  const totals = `Dr ${sum(built, b => b.totalDebits).toFixed(2)}, Cr ${sum(built, b => b.totalCredits).toFixed(2)}`;
  const summary = `Built ${built.length} batch(es) containing ${sum(built, b => b.jeCount)} journal entries (${totals}).`;
  if (!autoPost) return { Success: true, Message: `${summary} Awaiting approval.`, ResultCode: 'SUCCESS' };

  const problems = outcomes.filter(o => o.needsAttention);
  if (problems.length === 0) {
    return { Success: true, Message: `${summary} All dispatched to the ERP.`, ResultCode: 'SUCCESS' };
  }
  const detail = problems
    .map(o => `${o.batch?.batchId ?? `company ${o.companyId}`} (${o.status}: ${o.error ?? 'no detail'})`)
    .join('; ');
  return {
    Success: false,
    Message: `${summary} ${problems.length} of ${outcomes.length} company(ies) did not post: ${detail}`,
    ResultCode: 'POST_INCOMPLETE',
  };
}

// ─── Stranded entries ────────────────────────────────────────────────────────────────────

/**
 * What this run cannot see (#145): entries held at `Batched` by a Failed batch or a partly-flipped
 * Posted one. The sweep gathers `Status='Pending'` only, so they drop out of every run without a
 * trace, and a failure on one night would otherwise be reported once and then never again. Runs
 * never retry them — a retry is an operator's call — so reporting them every run is the recovery.
 *
 * Best-effort: failing to COUNT stranded entries must not turn a run that posted into a failed one,
 * so a scan error is reported in the message instead.
 */
async function strandedNote(user: UserInfo, provider: IMetadataProvider): Promise<string | null> {
  try {
    const stranded = await findStrandedJournalEntries(user, provider);
    if (stranded.length === 0) return null;
    const total = stranded.reduce((n, b) => n + b.journalEntryCount, 0);
    const detail = stranded
      .map(b => `${b.batchNumber ?? b.batchId} (${b.batchStatus}, ${b.journalEntryCount} — ${recoveryStep(b)})`)
      .join('; ');
    return `${total} journal entries are stranded in ${stranded.length} batch(es) that no run will pick up: ${detail}.`;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    LogError(`Accounting.BuildJournalEntryBatches: could not count stranded journal entries: ${message}`);
    return `Could not count stranded journal entries: ${message}`;
  }
}

/**
 * A Failed batch may already be in the ERP — the post can succeed with the response lost, or succeed
 * and then fail to record Posted — so the step is to check the ERP first, never just to retry (#182).
 */
function recoveryStep(b: StrandedJournalEntryBatch): string {
  return b.recovery === 'Retry'
    ? `confirm in the ERP that document ${b.batchNumber ?? b.batchId} has not posted before retrying the dispatch; if it has, do not retry`
    : 'resume its GL posting';
}

function withStrandedNote(result: ActionResultSimple, note: string | null): ActionResultSimple {
  return note ? { ...result, Message: `${result.Message} ${note}` } : result;
}

const sum = (outcomes: CompanyOutcome[], pick: (b: BuildJournalEntryBatchResult) => number): number =>
  outcomes.reduce((total, o) => total + (o.batch ? pick(o.batch) : 0), 0);
