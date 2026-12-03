import { Injectable } from "@nestjs/common";

@Injectable()
export class WorkerStartupGate {
  private openGate!: () => void;
  private readonly ready = new Promise<void>((resolve) => { this.openGate = resolve; });

  waitUntilReady() {
    return this.ready;
  }

  open() {
    this.openGate();
  }
}
