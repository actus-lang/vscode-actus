export type AsyncOperation = () => Promise<void>;

export class SerialOperationQueue {
  private tail: Promise<void> = Promise.resolve();

  enqueue(operation: AsyncOperation): Promise<void> {
    const next = this.tail.then(operation, operation);
    this.tail = next;
    return next;
  }
}
