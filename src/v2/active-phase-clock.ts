/** Preserve sub-second active time across genuine media waits, without counting
 * those waits or catching up after a long suspended browser timer. */
export class ActivePhaseClock {
  private key = "";
  private carry = 0;
  private lastAt: number | null = null;

  activate(key: string, now: number) {
    if (key !== this.key) {
      this.key = key;
      this.carry = 0;
    }
    this.lastAt = now;
  }

  private accrue(now: number) {
    if (this.lastAt === null) return;
    this.carry += Math.max(0, Math.min(1000, now - this.lastAt));
    this.lastAt = now;
  }

  sample(now: number): boolean {
    if (this.lastAt === null) return false;
    this.accrue(now);
    if (this.carry < 1000) return false;
    this.carry -= 1000;
    return true;
  }

  hold(now: number) {
    this.accrue(now);
    this.lastAt = null;
  }
}
