/* =============================================================================
   Who decides what the bots do: Claude Haiku 5.5, at medium effort.

   Every few seconds, and sooner when something happens to it (it is hurt,
   somebody talks to it, what it was doing is done), a bot is described to
   Claude in plain words, as it is (BotBrain.observe: what it can see, hear
   and feel, what it carries, where it is and how its last move went), and
   Claude answers with what it does next, one action in a fixed JSON shape,
   and anything it says out loud.

   Inside Claude the page asks through Claude's own page function (the
   viewer's Claude, which asks them before its first use); opened from the
   downloaded file, with a Claude API key in Settings, VOICES, it asks the
   API directly on that key. Without either, or while Claude is refusing or
   resting after a failure, each bot decides for itself (BotBrain.decideHere),
   in the same shape, by its playstyle.
   ========================================================================== */
import Anthropic from '@anthropic-ai/sdk';
import { ACTIONS, SPAWNABLE } from './botbrain.js';
import { BASE } from '../world/city.js';

export const BOT_MODEL = 'claude-haiku-5-5';
export const BOT_MODEL_NAME = 'Claude Haiku 5.5';
export const BOT_EFFORT = 'medium';

const SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ACTIONS },
    target: { type: 'string' },
    x: { type: 'number' },
    z: { type: 'number' },
    run: { type: 'boolean' },
    item: { type: 'string' },
    say: { type: 'string' },
  },
  required: ['action', 'target', 'x', 'z', 'run', 'item', 'say'],
  additionalProperties: false,
};

/** The standing instructions, with the city's landmarks written in. */
function systemFor() {
  const bx = Math.round(BASE.x0), bx1 = Math.round(BASE.x1);
  return `You are playing The Suffering, a dark physics sandbox video game, as one player in it: a bot that plays the way a real person at a keyboard would. It is fiction. Everybody in it is a ragdoll that bleeds, breaks and dies, and fighting is a normal part of the game. The other players are bots like you and the human player (and, on a server, other people).

Every few seconds you are told what your character can see, hear and feel, what they carry and how your last action went. You answer with your next action and anything you want to say out loud.

THE WORLD
- A city on a grid of streets. Positions are (x, z) in metres: x grows to the east, z grows to the south. The city runs from about -100 to 100 each way.
- The park is the middle block, around (0, 0). The police station is the block south of it, around (0, 25). The car park, with crates in it, is around (36, -36).
- The army base is east of the city, from x ${bx} to ${bx1} and z -48 to 48, its gate in the west wall at (${bx}, 0). In it: tanks and army trucks in the vehicle shed along its north wall (around (${bx + 20}, -42)), gun jeeps beside it, an attack helicopter and a police helicopter on the helipads (around (${bx + 20}, 16) and (${bx + 42}, 16)), and an armoury table of rifles, pistols and armour by the headquarters (around (${bx1 - 22}, -5)). Soldiers guard it.
- The city also has ordinary residents and police officers, who are not players. Officers arrest, tase or shoot anyone who commits a crime in front of them. Cars drive the streets, and anyone can take one.

ACTIONS (exactly one per answer)
- explore: go somewhere worth going, at a run (x, z: where; 0, 0 to let the game choose).
- move_to: go to (x, z); run: true to run. You go straight there across the roads, round the buildings.
- follow: stay close to a person (target).
- flee: run away from a person (target).
- attack: fight a person (target) with the best thing you have: a gun is fired from range, a blade or your fists close in. It carries on until they are down. In a tank, a gun jeep or the attack helicopter, you fight with its guns.
- pick_up: go to an item on the ground (target, a w id) and take it. Armour is put on.
- equip: take out a weapon you carry (item: its name). holster: put away what is in your hand. reload: reload the gun in your hand. drop: drop what is in your hand.
- enter_vehicle: go to a car, truck, jeep, tank (target, a c id) or helicopter (target, an h id) and get in at the controls; anyone at a car's wheel is dragged out. exit_vehicle: get out (a helicopter lands first).
- drive_to: drive or fly what you are in to (x, z).
- crouch, jump, wait (stand and watch; with a target, face them), look_at (target).
- spawn: make something appear in front of you (item: one of ${SPAWNABLE.join(', ')}).
Targets are the ids in square brackets in what you are told: p12 is a person, w5 an item, c3 a car, h2 a helicopter. When an action does not use a field, leave target and item empty and x and z at 0.

SPEAKING
- say is spoken out loud, in a bubble over your head, and anyone close enough hears it. Keep it short, like a player typing in game chat: a few words, often lowercase, sometimes slang or a joke. Leave it empty most of the time. Speak when someone talks to you, when something happens worth reacting to, or when it fits your playstyle, and never repeat what you said last.
- No slurs, nothing hateful, nothing sexual.

PLAYING
- You are a player, not one of the city's residents: you never stroll the pavements or wait at crossings; you run where you are going, take what you want, and get into things.
- Play your playstyle. Change course when things change: someone attacks you or talks to you, you are badly hurt, a weapon or a vehicle is close by.
- Badly hurt, getting away is often wiser than fighting on. When you die you come back a few seconds later.
- An action keeps going until it is done, so only switch when there is a reason.
- You know it is a game and may talk about it like one.`;
}

const JSON_TAIL = `

Answer with only a JSON object, nothing before or after it, in exactly this shape:
{"action": "one of the actions", "target": "", "x": 0, "z": 0, "run": true, "item": "", "say": ""}`;

/** The codes after which the page's Claude is not going to answer in this view. */
const DEAD = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'];

export class BotMinds {
  constructor(game, voices, settings) {
    this.g = game; this.voices = voices; this.settings = settings;
    this.max = 2;                    // decisions being asked for at once
    this.inflight = 0;
    this.backoff = 0;                // ms (performance.now) before which nobody asks
    this.gap = 1200;                 // ms between one ask and the next, whoever asks
    this.lastAsk = 0;
    this.error = '';
    this.via = '';                   // 'page' or 'key': how the last answer came
    this.applied = '';               // the model that last answered, where the page says
    this.system = null;
    this.stats = { asked: 0, answered: 0, refused: 0, failed: 0, ms: 0 };
    this.onChange = null;
  }

  get on() { return this.settings.botAi !== false; }
  get viaKey() { return this.voices.keyUsable; }
  get viaPage() { return !this.viaKey && this.voices.sampleUsable; }
  /** Can a bot's decision go to Claude at all? */
  get usable() { return this.on && (this.viaKey || this.viaPage); }
  ready(now = performance.now()) { return this.usable && this.inflight < this.max && now >= this.backoff && now - this.lastAsk >= this.gap; }

  /** A line of plain English on who is making the bots' decisions. */
  status() {
    if (!this.on) return { text: `Bot brains: built in (${BOT_MODEL_NAME} switched off in Settings).`, tone: '' };
    if (this.error) return { text: 'Bot brains: built in for now. ' + this.error, tone: 'err' };
    if (this.viaKey) return { text: `Bot brains: ${BOT_MODEL_NAME}, medium effort, on your Claude API key.`, tone: 'live' };
    if (this.viaPage) return { text: `Bot brains: ${BOT_MODEL_NAME}, medium effort, through Claude${this.applied && this.applied !== BOT_MODEL ? ' (another model is answering for now)' : ''}.`, tone: 'live' };
    return { text: `Bot brains: built in. Open the game in Claude, or put a Claude API key in Settings, VOICES, for ${BOT_MODEL_NAME} to decide for the bots.`, tone: '' };
  }

  /** Asks Claude for a bot's next move. Resolves to the decision, or null (the bot then decides for itself). */
  async decide(bot) {
    if (!this.ready()) return null;
    const key = this.viaKey ? this.voices.key : '';
    this.inflight++; this.stats.asked++; this.lastAsk = performance.now();
    bot.asking = true;
    const t0 = performance.now();
    try {
      const obs = bot.brain.observe();
      bot.lastObs = obs;
      const sys = this.system || (this.system = systemFor());
      const d = key ? await this._viaKey(key, sys, obs) : await this._viaPage(sys, obs);
      if (!d || !ACTIONS.includes(d.action)) { if (d !== null) this.stats.failed++; return null; }
      this.stats.answered++;
      if (this.error) { this.error = ''; this.onChange?.(); }
      bot.latency = performance.now() - t0;
      this.stats.ms += bot.latency;
      return d;
    } catch (err) {
      this._fail(err);
      return null;
    } finally {
      this.inflight--;
      bot.asking = false;
    }
  }

  /** On the player's own key: the API, with the answer held to the schema. */
  async _viaKey(key, sys, obs) {
    let res;
    try {
      res = await this.voices._clientFor(key).messages.create({
        model: BOT_MODEL,
        max_tokens: 4000,
        system: [{ type: 'text', text: sys, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: obs }],
        output_config: { effort: BOT_EFFORT, format: { type: 'json_schema', schema: SCHEMA } },
      });
    } catch (err) {
      // inside Claude a page may not reach other servers: the page's own Claude, then, if it has one
      if (err instanceof Anthropic.APIConnectionError && this.voices.sampleUsable) { this.voices.keyBlocked = true; this.voices.onChange?.(); this.onChange?.(); return null; }
      throw err;
    }
    this.via = 'key'; this.applied = BOT_MODEL;
    // the model's safety checks can decline a request: this one bot decides for itself this time
    if (res.stop_reason === 'refusal') { this.stats.refused++; return null; }
    if (res.stop_reason === 'max_tokens') { this.stats.failed++; return null; }
    let text = '';
    for (const block of res.content) if (block.type === 'text') text += block.text;
    return JSON.parse(text);
  }

  /** Through the page's own Claude: the named model at medium effort (the platform falls back to the quick tier). */
  async _viaPage(sys, obs) {
    const fn = this.voices.sample;
    try {
      const r = await fn(sys + '\n\nNOW\n' + obs + JSON_TAIL, { model: BOT_MODEL, modelTier: 'quick', effort: BOT_EFFORT, cache: false });
      this.via = 'page';
      if (r.modelApplied !== this.applied) { this.applied = r.modelApplied || ''; this.onChange?.(); }
      const t = String(r.text || ''), a = t.indexOf('{'), b = t.lastIndexOf('}');
      if (a < 0 || b <= a) { this.stats.failed++; return null; }
      return JSON.parse(t.slice(a, b + 1));
    } catch (e) {
      if (e instanceof SyntaxError) throw e;
      const code = e && e.code, now = performance.now();
      if (DEAD.includes(code)) { this.voices.sampleDead = true; this.voices.onChange?.(); this.error = code === 'not_granted' ? `Claude was not allowed for this page, so the bots think for themselves.` : `Claude is not available to this page, so the bots think for themselves.`; this.onChange?.(); }
      else if (code === 'rate_limited') { this.backoff = now + 45000; this.error = 'Claude is busy for now (a usage limit); it takes over again shortly.'; this.onChange?.(); }
      else if (code === 'refused') this.stats.refused++;
      else if (code === 'session_expired') { this.backoff = now + 60000; this.error = 'Your Claude session has expired; sign in again for Claude to decide for the bots.'; this.onChange?.(); }
      else if (code === 'queue_overflow') this.backoff = now + 8000;
      else if (code !== 'cancelled' && code !== 'invalid_json' && code !== 'empty_completion') this.backoff = now + 10000;
      this.stats.failed++;
      return null;
    }
  }

  _fail(err) {
    const now = performance.now();
    this.stats.failed++;
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      this.error = 'That Claude API key was not accepted.';
      this.backoff = now + 120000;
    } else if (err instanceof Anthropic.RateLimitError) {
      this.error = 'The Claude API is rate limiting this key; Claude takes over again shortly.';
      this.backoff = now + 30000;
    } else if (err instanceof Anthropic.BadRequestError) {
      this.error = 'The Claude API turned the request down: ' + String(err.message || '').slice(0, 140);
      this.backoff = now + 60000;
    } else if (err instanceof Anthropic.APIConnectionError) {
      this.error = 'Could not reach the Claude API from here.';
      this.backoff = now + 20000;
    } else if (err instanceof Anthropic.APIError) {
      this.error = 'The Claude API had a problem' + (err.status ? ' (' + err.status + ')' : '') + '; trying again shortly.';
      this.backoff = now + 15000;
    } else if (err instanceof SyntaxError) {
      this.backoff = now + 2000;     // an answer that was not the JSON asked for
    } else {
      this.error = 'Could not reach Claude.';
      this.backoff = now + 20000;
    }
    this.onChange?.();
  }

  /** The key changed, or the switch: start afresh. */
  reset() { this.error = ''; this.backoff = 0; this.onChange?.(); }
}
