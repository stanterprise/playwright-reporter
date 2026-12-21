/**
 * Tests for the MessageQueue class
 */
import { MessageQueue } from "../src/client/messageQueue";
import { queueOptionsFor } from "../src/client/grpcClient";
import {
  StepRun,
  TestCaseRun,
} from "@stanterprise/protobuf/testsystem/v1/entities";
import {
  StdErrorEventRequest,
  StepBeginEventRequest,
  TestBeginEventRequest,
} from "@stanterprise/protobuf/testsystem/v1/events";

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

describe("MessageQueue", () => {
  describe("enqueue", () => {
    it("should execute a single task and resolve its value", async () => {
      const queue = new MessageQueue();
      const result = await queue.enqueue(async () => 42);
      expect(result).toBe(42);
    });

    it("should execute tasks sequentially, not concurrently", async () => {
      const queue = new MessageQueue();
      const order: number[] = [];

      // Second task resolves before first if run concurrently, but the queue
      // must hold it back until the first one finishes.
      const first = queue.enqueue(
        () =>
          new Promise<void>((resolve) =>
            setTimeout(() => {
              order.push(1);
              resolve();
            }, 50),
          ),
      );

      const second = queue.enqueue(async () => {
        order.push(2);
      });

      await Promise.all([first, second]);

      expect(order).toEqual([1, 2]);
    });

    it("should maintain FIFO order for many tasks", async () => {
      const queue = new MessageQueue();
      const order: number[] = [];
      const N = 10;

      const tasks = Array.from({ length: N }, (_, i) =>
        queue.enqueue(async () => {
          order.push(i);
        }),
      );

      await Promise.all(tasks);

      expect(order).toEqual(Array.from({ length: N }, (_, i) => i));
    });

    it("should propagate task errors to the caller without stopping the queue", async () => {
      const queue = new MessageQueue();
      const order: number[] = [];

      const failing = queue.enqueue(async () => {
        order.push(1);
        throw new Error("task failed");
      });

      const succeeding = queue.enqueue(async () => {
        order.push(2);
        return "ok";
      });

      await expect(failing).rejects.toThrow("task failed");
      await expect(succeeding).resolves.toBe("ok");
      expect(order).toEqual([1, 2]);
    });

    it("should continue processing after an error in one task", async () => {
      const queue = new MessageQueue();
      const results: string[] = [];

      // Mix of failing and succeeding tasks
      const promises = [
        queue.enqueue(async () => {
          results.push("a");
        }),
        queue.enqueue(async () => {
          throw new Error("boom");
        }),
        queue.enqueue(async () => {
          results.push("b");
        }),
        queue.enqueue(async () => {
          throw new Error("bang");
        }),
        queue.enqueue(async () => {
          results.push("c");
        }),
      ];

      const settled = await Promise.allSettled(promises);

      expect(results).toEqual(["a", "b", "c"]);
      expect(settled[0].status).toBe("fulfilled");
      expect(settled[1].status).toBe("rejected");
      expect(settled[2].status).toBe("fulfilled");
      expect(settled[3].status).toBe("rejected");
      expect(settled[4].status).toBe("fulfilled");
    });
  });

  describe("drain", () => {
    it("should resolve immediately when the queue is empty", async () => {
      const queue = new MessageQueue();
      await expect(queue.drain()).resolves.toBeUndefined();
    });

    it("should resolve only after all enqueued tasks complete", async () => {
      const queue = new MessageQueue();
      const completed: number[] = [];

      queue.enqueue(
        () =>
          new Promise<void>((resolve) =>
            setTimeout(() => {
              completed.push(1);
              resolve();
            }, 20),
          ),
      );
      queue.enqueue(async () => {
        completed.push(2);
      });

      await queue.drain();

      expect(completed).toEqual([1, 2]);
    });

    it("should resolve after tasks added while draining are also complete", async () => {
      const queue = new MessageQueue();
      const completed: number[] = [];

      queue.enqueue(async () => {
        completed.push(1);
        // Enqueue another task while the queue is still running
        queue.enqueue(async () => {
          completed.push(2);
        });
      });

      await queue.drain();

      // Both tasks must be done before drain resolves
      expect(completed).toEqual([1, 2]);
    });

    it("multiple concurrent drain() calls should all resolve when done", async () => {
      const queue = new MessageQueue();
      const completed: number[] = [];

      queue.enqueue(
        () =>
          new Promise<void>((resolve) =>
            setTimeout(() => {
              completed.push(1);
              resolve();
            }, 20),
          ),
      );

      // Two independent drain watchers
      const [d1, d2] = [queue.drain(), queue.drain()];
      await Promise.all([d1, d2]);

      expect(completed).toEqual([1]);
    });

    it("should resolve immediately when called after the queue has already drained", async () => {
      const queue = new MessageQueue();

      await queue.enqueue(async () => {});
      // Queue is now idle; drain should resolve immediately
      await expect(queue.drain()).resolves.toBeUndefined();
    });
  });

  describe("concurrency guard", () => {
    it("should never run two tasks at the same time", async () => {
      const queue = new MessageQueue();
      let running = 0;
      let maxConcurrent = 0;

      const tasks = Array.from({ length: 5 }, () =>
        queue.enqueue(
          () =>
            new Promise<void>((resolve) => {
              running++;
              maxConcurrent = Math.max(maxConcurrent, running);
              setTimeout(() => {
                running--;
                resolve();
              }, 10);
            }),
        ),
      );

      await Promise.all(tasks);

      expect(maxConcurrent).toBe(1);
    });
  });

  describe("pipelining", () => {
    it("runs different lanes concurrently up to maxInFlight", async () => {
      const queue = new MessageQueue(3);
      let running = 0;
      let maxRunning = 0;
      const tasks = Array.from({ length: 9 }, (_, i) =>
        queue.enqueue(
          async () => {
            running++;
            maxRunning = Math.max(maxRunning, running);
            await sleep(10);
            running--;
          },
          { lane: `test:${i}` },
        ),
      );
      await Promise.all(tasks);
      expect(maxRunning).toBe(3);
    });

    it("keeps tasks of one lane in order while other lanes overtake", async () => {
      const queue = new MessageQueue(4);
      const order: string[] = [];
      const record = (name: string, ms: number) => async () => {
        await sleep(ms);
        order.push(name);
      };
      await Promise.all([
        queue.enqueue(record("a1", 30), { lane: "a" }),
        queue.enqueue(record("a2", 0), { lane: "a" }),
        queue.enqueue(record("b1", 0), { lane: "b" }),
      ]);
      expect(order).toEqual(["b1", "a1", "a2"]);
    });

    it("runs a barrier alone after earlier tasks and before later ones", async () => {
      const queue = new MessageQueue(8);
      const order: string[] = [];
      let running = 0;
      const record = (name: string, ms: number) => async () => {
        running++;
        if (name === "barrier") {
          expect(running).toBe(1);
        }
        await sleep(ms);
        order.push(name);
        running--;
      };
      await Promise.all([
        queue.enqueue(record("before-slow", 30), { lane: "a" }),
        queue.enqueue(record("before-fast", 0), { lane: "b" }),
        queue.enqueue(record("barrier", 5), { barrier: true }),
        queue.enqueue(record("after", 0), { lane: "c" }),
      ]);
      expect(order).toEqual(["before-fast", "before-slow", "barrier", "after"]);
    });

    it("sends everything in enqueue order when maxInFlight is 1", async () => {
      const queue = new MessageQueue(1);
      const order: number[] = [];
      await Promise.all(
        [30, 0, 10].map((ms, i) =>
          queue.enqueue(
            async () => {
              await sleep(ms);
              order.push(i);
            },
            { lane: `test:${i}` },
          ),
        ),
      );
      expect(order).toEqual([0, 1, 2]);
    });

    it("drain waits for tasks enqueued while draining", async () => {
      const queue = new MessageQueue(4);
      let lateDone = false;
      void queue.enqueue(async () => {
        await sleep(10);
        void queue.enqueue(async () => {
          await sleep(10);
          lateDone = true;
        });
      });
      await queue.drain();
      expect(lateDone).toBe(true);
      expect(queue.size).toBe(0);
    });

    it("rejects an invalid maxInFlight", () => {
      expect(() => new MessageQueue(0)).toThrow(RangeError);
    });
  });

  describe("queueOptionsFor", () => {
    it("fences run start and run end", () => {
      expect(
        queueOptionsFor(
          "/testsystem.v1.observer.TestEventCollector/ReportRunStart",
          {},
        ),
      ).toEqual({ barrier: true });
      expect(
        queueOptionsFor(
          "/testsystem.v1.observer.TestEventCollector/ReportRunEnd",
          {},
        ),
      ).toEqual({ barrier: true });
    });

    it("puts test and step events of one test in the same lane", () => {
      const testEvent = new TestBeginEventRequest({
        test_case: new TestCaseRun({ id: "t-1" }),
      });
      const stepEvent = new StepBeginEventRequest({
        step: new StepRun({ id: "s-1", test_case_id: "t-1" }),
      });
      expect(
        queueOptionsFor(
          "/testsystem.v1.observer.TestEventCollector/ReportTestBegin",
          testEvent,
        ),
      ).toEqual({ lane: "test:t-1" });
      expect(
        queueOptionsFor(
          "/testsystem.v1.observer.TestEventCollector/ReportStepBegin",
          stepEvent,
        ),
      ).toEqual({ lane: "test:t-1" });
    });

    it("uses the default lane for run-level events", () => {
      expect(
        queueOptionsFor(
          "/testsystem.v1.observer.TestEventCollector/ReportStdError",
          new StdErrorEventRequest({ run_id: "r" }),
        ),
      ).toEqual({});
    });
  });
});
