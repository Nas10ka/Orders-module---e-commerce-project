import { Injectable } from "@nestjs/common";
@Injectable()
export class Clock {
  now(): number {
    return Date.now();
  }
}
export class ControlledClock extends Clock {
  constructor(public time: number) {
    super();
  }
  now(): number {
    return this.time;
  }
  advance(ms: number): void {
    this.time += ms;
  }
}
