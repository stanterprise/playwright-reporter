export interface EnqueueOptions {
  /**
   * Tasks sharing a lane run strictly in enqueue order. Tasks in different
   * lanes may run concurrently, up to the queue's `maxInFlight` limit.
   */
  lane?: string;
  /**
   * A barrier waits for every previously enqueued task to settle and runs
   * alone; every later task waits for the barrier to settle.
   */
  barrier?: boolean;
}

const DEFAULT_LANE = "";

/**
 * An async message queue that pipelines gRPC calls while preserving the order
 * the server relies on.
 *
 * Observer orders events per partition key (run + test), so only events of the
 * same test must arrive in order. Each task joins a lane; a lane runs its
 * tasks one at a time, and up to `maxInFlight` tasks from different lanes run
 * concurrently. Barrier tasks (run start/end) fence everything around them.
 *
 * With `maxInFlight = 1` (the default) every task runs strictly in enqueue
 * order, matching the original sequential behaviour.
 */
export class MessageQueue {
  readonly maxInFlight: number;

  private laneTails = new Map<string, Promise<void>>();
  private fence: Promise<void> = Promise.resolve();
  private pending = new Set<Promise<void>>();
  private active = 0;
  private slotWaiters: Array<() => void> = [];
  private settledCount = 0;

  constructor(maxInFlight: number = 1) {
    if (!Number.isInteger(maxInFlight) || maxInFlight < 1) {
      throw new RangeError("maxInFlight must be an integer >= 1");
    }
    this.maxInFlight = maxInFlight;
  }

  /** Number of tasks enqueued but not yet settled. */
  get size(): number {
    return this.pending.size;
  }

  /** Number of tasks that have settled (resolved or rejected). */
  get settled(): number {
    return this.settledCount;
  }

  /**
   * Adds a task to the queue and returns a Promise that resolves (or rejects)
   * with the task's result once it has been executed.
   */
  enqueue<T>(fn: () => Promise<T>, opts: EnqueueOptions = {}): Promise<T> {
    let startAfter: Promise<unknown>;
    let lane: string | undefined;

    if (opts.barrier) {
      startAfter = Promise.all(this.pending);
    } else {
      lane =
        this.maxInFlight === 1 ? DEFAULT_LANE : (opts.lane ?? DEFAULT_LANE);
      const tail = this.laneTails.get(lane);
      startAfter = tail ? Promise.all([this.fence, tail]) : this.fence;
    }

    const result = startAfter.then(() => this.runWithSlot(fn));
    const done: Promise<void> = result.then(
      () => undefined,
      () => undefined,
    );

    this.pending.add(done);
    void done.then(() => {
      this.pending.delete(done);
      this.settledCount++;
      if (lane !== undefined && this.laneTails.get(lane) === done) {
        this.laneTails.delete(lane);
      }
    });

    if (opts.barrier) {
      this.fence = done;
      this.laneTails.clear();
    } else {
      this.laneTails.set(lane!, done);
    }

    return result;
  }

  /**
   * Resolves once every task enqueued so far, and any enqueued while
   * draining, has settled. Resolves immediately if the queue is idle.
   */
  async drain(): Promise<void> {
    while (this.pending.size > 0) {
      await Promise.all(this.pending);
    }
  }

  private async runWithSlot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxInFlight) {
      await new Promise<void>((resolve) => this.slotWaiters.push(resolve));
    } else {
      this.active++;
    }
    try {
      return await fn();
    } finally {
      const next = this.slotWaiters.shift();
      if (next) {
        next();
      } else {
        this.active--;
      }
    }
  }
}
