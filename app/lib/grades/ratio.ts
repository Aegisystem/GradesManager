/**
 * Exact rational numbers on bigint, for grade math (ADR 0001: no binary
 * floats; round only at the end, half-up).
 */
function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

export class Ratio {
  private constructor(
    readonly num: bigint,
    readonly den: bigint,
  ) {}

  static of(num: number | bigint, den: number | bigint = 1): Ratio {
    let n = BigInt(num);
    let d = BigInt(den);
    if (d === 0n) throw new RangeError("Division by zero");
    if (d < 0n) [n, d] = [-n, -d];
    const g = gcd(n, d) || 1n;
    return new Ratio(n / g, d / g);
  }

  static zero(): Ratio {
    return Ratio.of(0);
  }

  add(o: Ratio): Ratio {
    return Ratio.of(this.num * o.den + o.num * this.den, this.den * o.den);
  }

  sub(o: Ratio): Ratio {
    return Ratio.of(this.num * o.den - o.num * this.den, this.den * o.den);
  }

  mul(o: Ratio): Ratio {
    return Ratio.of(this.num * o.num, this.den * o.den);
  }

  div(o: Ratio): Ratio {
    return Ratio.of(this.num * o.den, this.den * o.num);
  }

  compare(o: Ratio): -1 | 0 | 1 {
    const d = this.num * o.den - o.num * this.den;
    return d === 0n ? 0 : d > 0n ? 1 : -1;
  }

  equals(o: Ratio): boolean {
    return this.compare(o) === 0;
  }

  /** Half-up rounding (away from zero at exactly .5) to `decimals` places, as "3.00". */
  toFixed(decimals: number): string {
    const scale = 10n ** BigInt(decimals);
    const negative = this.num < 0n;
    const n = negative ? -this.num : this.num;
    const scaled = n * scale;
    let units = scaled / this.den;
    if ((scaled % this.den) * 2n >= this.den) units += 1n;
    const whole = units / scale;
    const fraction = (units % scale).toString().padStart(decimals, "0");
    const text = decimals > 0 ? `${whole}.${fraction}` : `${whole}`;
    return negative && units !== 0n ? `-${text}` : text;
  }

  /** Rounded up (toward +infinity) to `decimals` places, as "2.99". For amounts that must be enough, like "needed to pass". */
  ceilFixed(decimals: number): string {
    const scale = 10n ** BigInt(decimals);
    const scaled = this.num * scale;
    let units = scaled / this.den;
    if (scaled % this.den !== 0n && scaled > 0n) units += 1n;
    return Ratio.of(units, scale).toFixed(decimals);
  }

  toString(): string {
    return this.den === 1n ? `${this.num}` : `${this.num}/${this.den}`;
  }
}
