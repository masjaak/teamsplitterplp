import { teamPair } from "./team-schedule.mjs";

export class TeamDisplayController {
  constructor(teams, { load, display, opacity, invalidate, clock = () => performance.now(),
    schedule = (callback, delay) => setTimeout(callback, delay), cancel = timer => clearTimeout(timer) }) {
    if (teams.length < 2 || new Set(teams.map(t => t.id)).size !== teams.length) {
      throw new Error("Team displays require at least two unique teams");
    }
    Object.assign(this, { teams, load, display, opacity, invalidate, clock, schedule, cancel });
    this.cache = new Map();
    this.current = teamPair(teams, 0);
    this.index = 1;
    this.enabled = false;
    this.disposed = false;
    this.diagnostics = { transitions: 0, failures: [], maxCache: 0, cacheLimit: 4 };
  }

  async texture(team) {
    if (!this.cache.has(team.id)) {
      const entry = {};
      entry.promise = this.load(team).then(texture => {
        if (this.disposed) { texture.dispose(); return; }
        entry.texture = texture;
        return texture;
      }).catch(error => {
        this.cache.delete(team.id);
        this.diagnostics.failures.push({ team: team.id, message: error.message });
        throw error;
      });
      this.cache.set(team.id, entry);
      this.diagnostics.maxCache = Math.max(this.diagnostics.maxCache, this.cache.size);
    }
    return this.cache.get(team.id).promise;
  }

  async initialize() {
    const textures = await Promise.all(this.current.map(team => this.texture(team)));
    if (this.disposed) return;
    this.current.forEach((team, side) => this.display(side, team, textures[side]));
    this.due = this.clock() + 6000;
    this.paused = this.clock();
  }

  preload() {
    this.next = teamPair(this.teams, this.index);
    const keep = new Set([...this.current, ...this.next].map(t => t.id));
    for (const [id, entry] of this.cache) if (!keep.has(id)) {
      entry.texture?.dispose();
      this.cache.delete(id);
    }
    this.ready = false;
    Promise.all(this.next.map(team => this.texture(team))).then(textures => {
      if (this.disposed) return;
      this.upcoming = textures;
      this.ready = true;
    }).catch(() => { this.ready = false; });
  }

  setEnabled(enabled) {
    if (this.disposed || this.enabled === enabled) return;
    const time = this.clock();
    this.enabled = enabled;
    this.cancel(this.timer);
    if (enabled) {
      if (!this.next) this.preload();
      const delay = time - this.paused;
      this.due += delay;
      if (this.transition) this.transition.start += delay;
      this.wake();
    } else {
      this.paused = time;
    }
  }

  wake() {
    if (!this.enabled || this.disposed) return;
    this.cancel(this.timer);
    this.timer = this.schedule(() => {
      if (!this.enabled || this.disposed) return;
      if (this.clock() < this.due) this.wake();
      else this.invalidate();
    }, Math.max(1, Math.ceil(this.due - this.clock())));
  }

  update() {
    if (!this.enabled || this.disposed) return false;
    const time = this.clock();
    if (!this.transition && time >= this.due) {
      if (!this.ready) {
        this.due = time + 6000;
        this.preload();
        this.wake();
        return false;
      }
      this.transition = { start: time, changed: [false, false] };
      this.cancel(this.timer);
    }
    if (!this.transition) return false;
    const elapsed = time - this.transition.start;
    for (let side = 0; side < 2; side++) {
      const p = Math.max(0, Math.min(1, (elapsed - side * 700) / 400));
      if (p >= 0.5 && !this.transition.changed[side]) {
        if (this.next[side].id === this.current[1 - side].id) throw new Error("Duplicate team handoff");
        this.current[side] = this.next[side];
        this.display(side, this.current[side], this.upcoming[side]);
        this.transition.changed[side] = true;
      }
      this.opacity(side, 1 - 0.22 * Math.sin(Math.PI * p));
    }
    if (elapsed < 1100) return true;
    this.diagnostics.transitions++;
    this.index++;
    this.transition = null;
    this.due = time + 4900;
    this.preload();
    this.wake();
    return false;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.cancel(this.timer);
    for (const entry of this.cache.values()) entry.texture?.dispose();
    this.cache.clear();
  }
}
