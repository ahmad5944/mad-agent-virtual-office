import { Injectable } from "@nestjs/common";

@Injectable()
export class TaskCancellationRegistry {
  private readonly controllers = new Map<string, AbortController>();

  begin(taskId: string) {
    if (this.controllers.has(taskId)) return null;
    const controller = new AbortController();
    this.controllers.set(taskId, controller);
    return controller;
  }

  cancel(taskId: string) {
    this.controllers.get(taskId)?.abort(new Error("Tugas dibatalkan oleh pemilik workspace."));
  }

  finish(taskId: string, controller: AbortController) {
    if (this.controllers.get(taskId) === controller) this.controllers.delete(taskId);
  }
}
