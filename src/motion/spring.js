// Shared spring engine. See docs/motion.md.
/* 600Hz spring integrator and 45-point CSS baker. */
  const PRESETS = {
    pop:    [0.50,  0.50], // enter, icon pop, button release, dot hop
    morph:  [0.40,  0.36], // pill resize, glide, bar fill, trailing edge
    snap:   [0.38,  0.25], // fast exit, highlight move, leading edge
    settle: [0.32,  0.20], // fold back, retract
    firm:   [0.30, -0.12], // overdamped crisp collapse (zero bounce)
    press:  [0.26,  0.40], // press-grow, error shake kick
  };

  const REDUCED = typeof matchMedia === 'function'
    && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const globalMotion = { speed: 1, bounce: 1, press: 1, blur: 1 };

  function resolveMotion(ownerMotion) {
    const m = ownerMotion || {};
    return {
      speed: m.speed ?? globalMotion.speed ?? 1,
      bounce: m.bounce ?? globalMotion.bounce ?? 1,
      press: m.press ?? globalMotion.press ?? 1,
      blur: m.blur ?? globalMotion.blur ?? 1,
    };
  }

  function springParams(name, motion) {
    const m = resolveMotion(motion);
    let d, b;
    if (Array.isArray(name)) {
      d = name[0];
      b = name[1];
    } else {
      const p = PRESETS[name] || PRESETS.morph;
      d = p[0];
      b = p[1];
    }
    d = d / Math.max(0.25, m.speed);
    if (b > 0) b = Math.min(0.85, b * m.bounce);
    if (REDUCED) {
      b = Math.min(b, 0);
      d = Math.min(d, 0.25);
    }
    const k = Math.pow((2 * Math.PI) / d, 2);
    const c = b >= 0
      ? (4 * Math.PI * (1 - b)) / d
      : (4 * Math.PI) / (d * (1 + b));
    return { k, c };
  }

  const activeSprings = new Set();
  const owners = new Set();
  let rafId = 0;
  let lastTs = 0;

  function wake() {
    if (!rafId) {
      lastTs = performance.now() - 16;
      rafId = requestAnimationFrame(loop);
    }
  }

  function loop(now) {
    const dt = Math.min(Math.max(0, (now - lastTs) / 1000), 1 / 30);
    lastTs = now;
    rafId = 0;
    for (const s of activeSprings) {
      let rem = dt;
      while (rem > 1e-6) {
        const h = Math.min(1 / 600, rem);
        s.step(h);
        rem -= h;
      }
      if (Math.abs(s.v - s.t) < s.eps && Math.abs(s.vel) < s.eps * 12) {
        s.v = s.t;
        s.vel = 0;
        activeSprings.delete(s);
      }
      s.owner.dirty = true;
    }
    for (const o of owners) {
      if (o.dirty) {
        o.dirty = false;
        o.render();
      }
    }
    if (activeSprings.size) rafId = requestAnimationFrame(loop);
  }

  function mountOwner(owner) {
    owners.add(owner);
    owner.dirty = true;
    wake();
  }

  function unmountOwner(owner) {
    owners.delete(owner);
    for (const s of [...activeSprings]) {
      if (s.owner === owner) activeSprings.delete(s);
    }
  }

  class Spring {
    constructor(initial, owner, eps = 0.05) {
      this.v = initial;
      this.t = initial;
      this.vel = 0;
      this.owner = owner;
      this.eps = eps;
      this.k = 200;
      this.c = 20;
    }
    get done() {
      return !activeSprings.has(this);
    }
    to(target, preset = 'morph') {
      const { k, c } = springParams(preset, this.owner && this.owner.motion);
      this.k = k;
      this.c = c;
      this.t = target;
      if (Math.abs(this.v - target) > 1e-6 || Math.abs(this.vel) > 1e-6) {
        activeSprings.add(this);
        wake();
      } else {
        this.v = target;
        this.vel = 0;
      }
      return this;
    }
    jump(target) {
      this.v = target;
      this.t = target;
      this.vel = 0;
      activeSprings.delete(this);
      if (this.owner) {
        this.owner.dirty = true;
        wake();
      }
      return this;
    }
    kick(velocity, preset = 'pop') {
      const { k, c } = springParams(preset, this.owner && this.owner.motion);
      this.k = k;
      this.c = c;
      this.vel += velocity * Math.max(0.4, resolveMotion(this.owner && this.owner.motion).speed);
      activeSprings.add(this);
      wake();
      return this;
    }
    step(dt) {
      const a = -this.k * (this.v - this.t) - this.c * this.vel;
      this.vel += a * dt;
      this.v += this.vel * dt;
    }
  }

  class SpringHost {
    constructor(onRender, motion) {
      this.dirty = false;
      this.motion = motion || null;
      this._renderFn = onRender;
      this._timers = new Set();
      this._springs = [];
      mountOwner(this);
    }
    spring(initial, eps = 0.05) {
      const s = new Spring(initial, this, eps);
      this._springs.push(s);
      return s;
    }
    render() {
      if (this._renderFn) this._renderFn();
    }
    invalidate() {
      this.dirty = true;
      wake();
    }
    later(ms, fn) {
      const sp = resolveMotion(this.motion).speed;
      const wait = Math.max(0, ms / Math.max(0.25, sp));
      const id = setTimeout(() => {
        this._timers.delete(id);
        fn();
      }, wait);
      this._timers.add(id);
      return id;
    }
    clearTimers() {
      for (const id of this._timers) clearTimeout(id);
      this._timers.clear();
    }
    destroy() {
      this.clearTimers();
      unmountOwner(this);
    }
  }

  function bakeSpringCSS(preset, motion) {
    const { k, c } = springParams(preset, motion);
    let x = 0, v = 0;
    const samples = [];
    for (let ms = 0; ms <= 3000; ms++) {
      samples.push(x);
      const a = -k * (x - 1) - c * v;
      v += a / 1000;
      x += v / 1000;
    }
    let end = samples.length - 1;
    while (end > 0 && Math.abs(1 - samples[end]) < 0.002) end--;
    end = Math.min(samples.length - 1, end + 1);
    const N = 44;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      pts.push(+samples[Math.round((i * end) / N)].toFixed(4));
    }
    pts[N] = 1;
    const supportsLinear = typeof CSS !== 'undefined'
      && CSS.supports && CSS.supports('transition-timing-function', 'linear(0, 1)');
    return {
      easing: supportsLinear ? `linear(${pts.join(', ')})` : 'cubic-bezier(.3,1.25,.5,1)',
      ms: end,
    };
  }

  function applyBakedCSSToRoot(motion) {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const root = document.documentElement.style;
    for (const name of Object.keys(PRESETS)) {
      const baked = bakeSpringCSS(name, motion);
      root.setProperty(`--d-${name}`, baked.ms + 'ms');
      root.setProperty(`--e-${name}`, baked.easing);
    }
    root.setProperty('--blur', REDUCED ? '0' : String(resolveMotion(motion).blur));
  }

  class TwoEdgeSpring {
    constructor(host, initialLeft = 0, initialRight = 0, delayMs = 52) {
      this.host = host;
      this.L = host.spring(initialLeft, 0.04);
      this.R = host.spring(initialRight, 0.04);
      this.delayMs = delayMs;
      this._index = 0;
      this._timer = 0;
    }
    jump(left, right, index = 0) {
      if (this._timer) { clearTimeout(this._timer); this._timer = 0; }
      this.L.jump(left);
      this.R.jump(right);
      this._index = index;
    }
    moveTo(left, right, index) {
      if (this._timer) { clearTimeout(this._timer); this._timer = 0; }
      const dir = index >= this._index ? 1 : -1;
      this._index = index;
      const delay = this.delayMs;
      if (dir > 0) {
        this.R.to(right, 'snap');
        this._timer = this.host.later(delay, () => this.L.to(left, 'morph'));
      } else {
        this.L.to(left, 'snap');
        this._timer = this.host.later(delay, () => this.R.to(right, 'morph'));
      }
    }
    get left() { return this.L.v; }
    get width() { return Math.max(0, this.R.v - this.L.v); }
  }

// Numeric counters use TextMorph from the same local spring engine.
class TextMorph {
    constructor(el, initial = '') {
      this.el = el;
      el.classList.add('tm');
      this.chars = [];
      this.text = '';
      this.set(initial, { instant: true });
    }
    mk(ch) {
      const s = document.createElement('span');
      s.className = 'ch';
      s.textContent = ch === ' ' ? '\u00A0' : ch;
      return s;
    }
    set(next, { instant = false, stagger = 12, roll = 0, delay = 0 } = {}) {
      next = String(next ?? '');
      const prev = this.text;
      if (next === prev) return;
      this.text = next;

      if (instant) {
        this.el.textContent = '';
        this.chars = [...next].map((ch) => {
          const n = this.mk(ch);
          this.el.appendChild(n);
          return n;
        });
        return;
      }

      let h = 0;
      while (h < prev.length && h < next.length && prev[h] === next[h]) h++;
      let c = 0;
      while (
        c < prev.length - h &&
        c < next.length - h &&
        prev[prev.length - 1 - c] === next[next.length - 1 - c]
      ) {
        c++;
      }

      const head = this.chars.slice(0, h);
      const tail = this.chars.slice(this.chars.length - c);
      const gone = this.chars.slice(h, this.chars.length - c);
      const added = [...next.slice(h, next.length - c)].map((ch) => this.mk(ch));
      const kept = head.concat(tail);

      const boxLeft = this.el.getBoundingClientRect().left;
      const before = new Map(kept.concat(gone).map((n) => [n, n.getBoundingClientRect().left]));

      for (const g of gone) {
        g.style.position = 'absolute';
        g.style.top = '0';
        g.style.left = (before.get(g) - boxLeft) + 'px';
      }
      const anchor = tail[0] || null;
      for (const a of added) this.el.insertBefore(a, anchor);
      this.chars = head.concat(added, tail);

      for (const k of kept) {
        const dx = before.get(k) - k.getBoundingClientRect().left;
        if (Math.abs(dx) > 0.3) {
          k.style.transition = 'none';
          k.style.transform = `translateX(${dx.toFixed(2)}px)`;
        }
      }
      const iy = roll ? `${roll * 0.62}em` : '0px';
      const oy = roll ? `${-roll * 0.62}em` : '0px';
      for (const a of added) {
        a.style.setProperty('--iy', iy);
        a.style.setProperty('--is', roll ? '1' : '.6');
        a.classList.add('in');
      }
      void this.el.offsetWidth;
      for (const k of kept) {
        k.style.transition = '';
        k.style.transform = '';
      }
      added.forEach((a, idx) => {
        const dl = delay + idx * stagger;
        a.style.transitionDelay = dl + 'ms';
        a.classList.remove('in');
        setTimeout(() => { a.style.transitionDelay = ''; }, dl + 650);
      });
      for (const g of gone) {
        g.style.setProperty('--oy', oy);
        g.style.setProperty('--os', roll ? '1' : '.6');
        g.style.transitionDelay = '0ms';
        g.classList.add('out');
        setTimeout(() => g.remove(), 240);
      }
    }
  }
export {Spring, SpringHost, TwoEdgeSpring, TextMorph, applyBakedCSSToRoot, REDUCED};
