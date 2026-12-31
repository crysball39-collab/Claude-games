/* The playing AI.
 *
 * Unless they are blue, the ghosts never act at random: where each one turns
 * depends only on where Pac-Man is and which way he faces. So for any route he
 * might take, what the ghosts will do about it can be worked out exactly. That
 * is the whole idea here, in three parts:
 *
 *   1. A simulator. The board boiled down to a row of numbers, moved on by the
 *      same rules as js/game.js, one tick at a time: speeds, cornering, house
 *      release, scatter and chase, Elroy, energisers, fruit, all eight ghosts.
 *      A test runs it side by side with the real game and compares positions.
 *   2. A search. On every new tile it plays possible routes out five seconds
 *      deep, throws away the ones that end with him caught, and carries the
 *      most promising of the rest forward. If a light search finds no way out it
 *      looks again, harder. The work is spread over the frames he spends
 *      crossing the tile before, so that no single one has to wait for it.
 *   3. Commitment. The route already chosen is always one of the candidates and
 *      wins ties, and turning back costs something. Without that a player who
 *      re-thinks constantly shuffles on the spot between two equal choices
 *      while the ghosts close in.
 */
(function (global) {
  'use strict';

  var COLS = 28, ROWS = 31, TILE = 8, SIZE = COLS * ROWS, WIDTH = COLS * TILE;

  // Numbered in the order ghosts consider their exits, which settles their
  // ties. d ^ 2 is the way back.
  var UP = 0, LEFT = 1, RIGHT = 3;
  var NAMES = ['up', 'left', 'down', 'right'];
  var CODE = { up: 0, left: 1, down: 2, right: 3 };
  var DX = [0, -1, 0, 1], DY = [-1, 0, 1, 0];

  /* ---- tuning --------------------------------------------------------- */

  /* Rewards are in points, so they can be read against the game's own. */
  var WORTH = {
    dot: 10,
    clear: 600,
    ghost: 0.7,          // of face value: a blue ghost may still wander off
    fruit: 0.8,
    spend: 260,          // what using up an energiser costs, so it buys something
    turn: 40,            // turning back at all
    fidget: 130,         // turning back again straight afterwards, on top
    stick: 2             // per step a route agrees with the one being followed
  };
  var FADE = 340;        // ticks for a future reward to lose about 63% of its pull

  /* How hard it thinks: how many ticks ahead, and how many routes it carries at
     once. The first is enough more than 99 times in 100. Five seconds is not
     generous - at four it starts walking into traps on the late levels, where
     the ghosts are the faster ones. */
  var EFFORT = [{ ticks: 300, width: 12 }, { ticks: 300, width: 30 }, { ticks: 300, width: 64 }];
  /* The two-player opponent is meant to be beatable. He sees under half a second
     ahead and does not always look up; see `glances`. */
  var CASUAL = { ticks: 24, width: 6 };
  var SLICE = 6;         // ticks per search layer: no more than it takes to cross a tile
  var SHARE = 240;       // steps to look at per tick while he is on his way

  /* ---- the maze as lookup tables -------------------------------------- */

  var ready = false;
  var next = new Int16Array(SIZE * 4);        // neighbour tile, -1 for a wall
  var ghostMay = new Uint8Array(SIZE * 4);    // the same, less the no-up tiles
  var eyesMay = new Uint8Array(SIZE * 4);     // eaten ghosts use the house door
  var exits = new Uint8Array(SIZE);
  var dotAt = new Int16Array(SIZE);           // dot number on a tile, -1 for none
  var dotInfo = [];                           // by dot number: { tile, power }
  var cell = new Int16Array(SIZE);            // compact index of a corridor tile
  var cells = 0, dots = 0, tunnelRow = 0;
  var apart = null;                           // steps between any two corridor tiles
  var nearby = null;                          // for each tile, every dot, nearest first

  function buildMaze() {
    var Maze = global.Maze, fresh = Maze.freshDots(), t, d;
    function at(c, r) { return r * COLS + (c + COLS) % COLS; }
    tunnelRow = Maze.TUNNEL_ROW;
    cell.fill(-1);
    dotAt.fill(-1);
    for (t = 0; t < SIZE; t++) {
      var c = t % COLS, r = (t - c) / COLS;
      if (!Maze.isWall(c, r)) cell[t] = cells++;
      if (fresh[r][c]) { dotAt[t] = dots++; dotInfo.push({ tile: t, power: fresh[r][c] === 2 }); }
      for (d = 0; d < 4; d++) {
        var nc = c + DX[d], nr = r + DY[d], wc = (nc + COLS) % COLS;
        var open = Maze.isWalkable(wc, nr);
        next[t * 4 + d] = open ? at(nc, nr) : -1;
        ghostMay[t * 4 + d] = open && !(d === UP && Maze.isNoUpTile(c, r)) ? 1 : 0;
        eyesMay[t * 4 + d] = Maze.isWalkableGhost(wc, nr, true) ? 1 : 0;
        if (open) exits[t]++;
      }
    }
    apart = new Uint8Array(cells * cells).fill(255);
    nearby = new Uint8Array(cells * dots);
    var queue = new Int16Array(SIZE);
    for (t = 0; t < SIZE; t++) {
      if (cell[t] < 0) continue;
      var row = cell[t] * cells, seen = cell[t] * dots, head = 0, tail = 0;
      apart[row + cell[t]] = 0;
      queue[tail++] = t;
      while (head < tail) {
        var q = queue[head++];
        if (dotAt[q] >= 0) nearby[seen++] = dotAt[q];
        for (d = 0; d < 4; d++) {
          var n = next[q * 4 + d];
          if (n < 0 || apart[row + cell[n]] !== 255) continue;
          apart[row + cell[n]] = apart[row + cell[q]] + 1;
          queue[tail++] = n;
        }
      }
    }
    ready = true;
  }

  /* ---- a board as a row of numbers ------------------------------------ */

  // One simulated board is STRIDE doubles in `S`, so copying it is one memmove.
  var X = 0, Y = 1, DIR = 2, FRIGHT = 3, CHAIN = 4, PHASE = 5, PHASE_T = 6,
      REMAIN = 7, ATE = 8, FORCE = 9, HOUSE_N = 10, ELROY = 11, FRUIT = 12,
      CLOCK = 13, AGE = 14, VALUE = 15, TURNED = 16, TURNS = 17,
      X2 = 18, Y2 = 19, DIR2 = 20,            // the other player, laid out as X, Y, DIR
      PELLETS = 21,                           // eight words: a bit for each dot still there
      TRAIL = 29,                             // Nox's last six tiles
      GHOSTS = 35;
  // ...and each ghost within it.
  var G_STATE = 3, G_BLUE = 4, G_REVERSE = 5, G_COUNT = 6, G_BOB = 7, G_LEG = 8,
      G_FOCUS = 9, G_PATROL = 10, G_STALK = 11, G_RUN = 12, G_SIZE = 13;

  var NORMAL = 0, HOUSE = 1, LEAVING = 2, EATEN = 3, ENTERING = 4, WAITING = 5;
  var STATES = { normal: 0, house: 1, leaving: 2, eaten: 3, entering: 4, waiting: 5 };
  var STATE_NAMES = Object.keys(STATES);
  var KINDS = ['blinky', 'pinky', 'inky', 'clyde', 'lumo', 'vexa', 'grimm', 'nox'];
  var BLINKY = 0, PINKY = 1, INKY = 2, CLYDE = 3, LUMO = 4, VEXA = 5, GRIMM = 6, NOX = 7;

  var MAX_GHOSTS = KINDS.length;
  var STRIDE = GHOSTS + MAX_GHOSTS * G_SIZE;
  var SLOTS = 900;
  var S = new Float64Array(SLOTS * STRIDE);

  // What stays fixed for the length of one search.
  var rules, spec, phases, forceLimit, ghosts, last;    // `last` is one past the final ghost
  var harmless, fleeing, rival, focusMode, rivalMoved, clockStep;
  var kind = [], info = [], patrol = [];

  function tileOf(b) { return (S[b + 1] >> 3) * COLS + (S[b] >> 3); }

  /** Read the real game into the first slot. Nothing is ever written back. */
  function load(game, pac) {
    var i, k;
    if (!ready) buildMaze();
    rules = game.RULES;
    spec = game.spec;
    phases = game.phases;
    forceLimit = rules.forceExitTime(game.level);
    clockStep = rules.TICK / (game.speedScale || 1);
    fleeing = !!game.ghostsFlee;
    harmless = !!game.godmode || (fleeing && !!pac.armedOwner);

    rival = null;
    for (i = 0; i < game.players.length; i++) {
      var o = game.players[i];
      if (o !== pac && !o.out && !o.dead) rival = o;
    }
    // Who the ghosts are after: 0 always him, 1 always the other, 2 the nearer.
    focusMode = !rival ? 0 : !fleeing ? 2 : pac.armedOwner ? 1 : rival.armedOwner ? 0 : 2;
    rivalMoved = !!rival && rival.id < pac.id;
    fleeing = fleeing && !!pac.armedOwner && !rival;       // with company, they hunt the other one

    S[X] = pac.x; S[Y] = pac.y; S[DIR] = CODE[pac.dir];
    S[FRIGHT] = game.frightTimer; S[CHAIN] = game.ghostsEaten;
    S[PHASE] = game.phaseIndex; S[PHASE_T] = game.phaseTimer;
    S[REMAIN] = game.dotsRemaining; S[ATE] = game.dotsEaten;
    S[FORCE] = game.forceExitTimer; S[HOUSE_N] = game.globalDotCounter;
    S[ELROY] = game.elroyStage; S[FRUIT] = game.fruit ? game.fruitTimer : 0;
    S[CLOCK] = game.globalTime; S[AGE] = 0; S[VALUE] = 0;
    S[TURNED] = -1e4; S[TURNS] = 0;
    S[X2] = rival ? rival.x : 0; S[Y2] = rival ? rival.y : 0; S[DIR2] = rival ? CODE[rival.dir] : 0;

    for (i = 0; i < 8; i++) S[PELLETS + i] = 0;
    for (i = 0; i < SIZE; i++) {
      k = dotAt[i];
      if (k >= 0 && game.dots[(i / COLS) | 0][i % COLS]) S[PELLETS + (k >> 5)] |= 1 << (k & 31);
    }
    for (i = 0; i < 6; i++) S[TRAIL + i] = -1;

    ghosts = Math.min(game.ghosts.length, MAX_GHOSTS);
    last = GHOSTS + ghosts * G_SIZE;
    for (i = 0; i < ghosts; i++) {
      var gh = game.ghosts[i], g = GHOSTS + i * G_SIZE;
      kind[i] = KINDS.indexOf(gh.name);
      info[i] = gh;
      patrol[i] = gh.ai ? global.ExtraGhosts.byId(gh.ai).patrol : null;
      S[g] = gh.x; S[g + 1] = gh.y; S[g + 2] = CODE[gh.dir];
      S[g + G_STATE] = STATES[gh.state];
      S[g + G_BLUE] = gh.frightened ? 1 : 0;
      S[g + G_REVERSE] = gh.pendingReverse ? 1 : 0;
      S[g + G_COUNT] = gh.dotCounter;
      S[g + G_BOB] = gh.bob;
      S[g + G_LEG] = gh.waypoints ? 2 - gh.waypoints.length : 0;
      S[g + G_RUN] = 0;
      S[g + G_FOCUS] = gh.focusId === undefined ? -1 : gh.focusId;
      S[g + G_PATROL] = gh.patrolIndex || 0;
      S[g + G_STALK] = gh.stalk === 'back' ? 1 : 0;
      if (gh.recent) {
        for (k = 0; k < gh.recent.length; k++) {
          var cr = gh.recent[k].split(',');
          S[TRAIL + 6 - gh.recent.length + k] = cr[1] * COLS + +cr[0];
        }
      }
    }
  }

  /* ---- moving a board on by one tick ----------------------------------- */

  function modeTimers(b) {
    var g;
    if (S[b + FRIGHT] > 0) {
      S[b + FRIGHT] -= rules.TICK;
      if (S[b + FRIGHT] <= 0) {
        S[b + FRIGHT] = 0;
        S[b + CHAIN] = 0;
        for (g = b + GHOSTS; g < b + last; g += G_SIZE) S[g + G_BLUE] = 0;
      }
      return;                                  // scatter and chase wait while they are blue
    }
    S[b + PHASE_T] += rules.TICK;
    if (S[b + PHASE_T] >= phases[S[b + PHASE]]) {
      S[b + PHASE_T] = 0;
      S[b + PHASE] = Math.min(S[b + PHASE] + 1, phases.length - 1);
      reverseAll(b);
    }
  }

  function reverseAll(b) {
    for (var g = b + GHOSTS; g < b + last; g += G_SIZE) {
      if (S[g + G_STATE] === NORMAL) S[g + G_REVERSE] = 1;
    }
  }

  function movePac(b, want) {
    var x = S[b], y = S[b + 1], dir = S[b + DIR];
    var dot = dotAt[(y >> 3) * COLS + (x >> 3)];
    var onDot = dot >= 0 && (S[b + PELLETS + (dot >> 5)] & (1 << (dot & 31))) !== 0;
    var dist = (S[b + FRIGHT] > 0 ? spec.pacFright : onDot ? spec.pacDotSpeed : spec.pacSpeed) *
               rules.BASE_SPEED;
    if (want === dir && next[((y >> 3) * COLS + (x >> 3)) * 4 + dir] >= 0) {
      x += DX[dir] * dist;                     // straight on: nothing to corner or bump into
      S[b] = x < 0 ? x + WIDTH : x >= WIDTH ? x - WIDTH : x;
      S[b + 1] = y + DY[dir] * dist;
      return;
    }
    var steps = Math.ceil(dist), per = dist / steps;
    for (var i = 0; i < steps; i++) {
      var c = x >> 3, r = y >> 3, cx = c * TILE + 4, cy = r * TILE + 4, t4 = (r * COLS + c) * 4;
      if (want !== dir) {
        if (want === (dir ^ 2)) dir = want;
        else if (next[t4 + want] >= 0) {
          if (want & 1) { if (Math.abs(y - cy) <= 1.0) { y = cy; dir = want; } }
          else if (Math.abs(x - cx) <= 1.0) { x = cx; dir = want; }
        }
      }
      var nx = x + DX[dir] * per, ny = y + DY[dir] * per;
      if (next[t4 + dir] < 0) {
        if (dir === RIGHT && nx > cx) nx = cx;
        else if (dir === LEFT && nx < cx) nx = cx;
        else if (dir === UP && ny < cy) ny = cy;
        else if (dir === (UP ^ 2) && ny > cy) ny = cy;
      }
      x = nx < 0 ? nx + WIDTH : nx >= WIDTH ? nx - WIDTH : nx;
      y = ny;
    }
    S[b] = x; S[b + 1] = y; S[b + DIR] = dir;
  }

  function earn(b, points) { S[b + VALUE] += points * fade[S[b + AGE]]; }

  function eat(b) {
    var dot = dotAt[tileOf(b)], g;
    if (dot < 0) return;
    var w = b + PELLETS + (dot >> 5), bit = 1 << (dot & 31);
    if (!(S[w] & bit)) return;
    S[w] &= ~bit;
    S[b + REMAIN]--;
    var ate = ++S[b + ATE];
    S[b + FORCE] = 0;
    countForHouse(b);

    if (dotInfo[dot].power) {
      S[b + CHAIN] = 0;
      if (spec.frightTime > 0) {
        // Dear while there is still a level to use it in, free once it is only
        // standing between him and the next one.
        earn(b, 50 - WORTH.spend * Math.min(1, S[b + REMAIN] / 40));
        S[b + FRIGHT] = spec.frightTime;
        for (g = b + GHOSTS; g < b + last; g += G_SIZE) {
          if (S[g + G_STATE] <= LEAVING) {
            S[g + G_BLUE] = 1;
            if (S[g + G_STATE] === NORMAL) S[g + G_REVERSE] = 1;
          }
        }
      } else {
        earn(b, 50);
        reverseAll(b);
      }
    } else {
      earn(b, WORTH.dot);
    }

    if (ghosts > 4) {
      for (var i = 4; i < ghosts; i++) {
        g = b + GHOSTS + i * G_SIZE;
        if (S[g + G_STATE] === WAITING && ate >= info[i].waitDots) {
          S[g + 1] = (info[i].anchorY === undefined ? S[g + 1] : info[i].anchorY) +
                     Math.sin(S[g + G_BOB]) * 3.5;
          S[g + G_STATE] = NORMAL;
          S[g + 2] = LEFT;
        }
      }
    }
    if (S[b + REMAIN] <= Math.floor(spec.elroy1Dots / 2)) S[b + ELROY] = 2;
    else if (S[b + REMAIN] <= spec.elroy1Dots) S[b + ELROY] = 1;
    if (ate === rules.FRUIT_AT[0] || ate === rules.FRUIT_AT[1]) S[b + FRUIT] = rules.FRUIT_TIME;
  }

  function countForHouse(b) {
    var i, g;
    if (S[b + HOUSE_N] >= 0) {
      S[b + HOUSE_N]++;
      for (i = 1; i < ghosts; i++) {
        g = b + GHOSTS + i * G_SIZE;
        if (S[g + G_STATE] === HOUSE && S[b + HOUSE_N] >= rules.HOUSE_LIMITS[info[i].name]) {
          leaveHouse(g, i);
          if (kind[i] === CLYDE) S[b + HOUSE_N] = -1;
          break;
        }
      }
      return;
    }
    for (i = 1; i < ghosts; i++) {
      g = b + GHOSTS + i * G_SIZE;
      if (S[g + G_STATE] === HOUSE) { S[g + G_COUNT]++; break; }
    }
    for (i = 1; i < ghosts; i++) {
      g = b + GHOSTS + i * G_SIZE;
      if (S[g + G_STATE] === HOUSE && S[g + G_COUNT] >= info[i].dotLimit) { leaveHouse(g, i); break; }
    }
  }

  function leaveHouse(g, i) {
    // Bobbing is only worked out here, at the one moment it matters.
    S[g + 1] = info[i].home.y + Math.sin(S[g + G_BOB]) * 3.5;
    S[g + G_STATE] = LEAVING;
    S[g + G_LEG] = 0;
  }

  /** The two scripted paths: out through the door, and back in as a pair of eyes. */
  function moveScripted(g, i, dist) {
    var out = S[g + G_STATE] === LEAVING, guard = 0;
    while (dist > 1e-9 && guard++ < 100) {
      var leg = S[g + G_LEG];
      if (leg > 1) {
        if (out) {
          S[g + G_STATE] = NORMAL;
          S[g + 2] = LEFT;
          S[g + G_REVERSE] = 0;
          S[g + G_RUN] = 0;
        } else {
          S[g + G_BOB] = 0;
          S[g + G_COUNT] = info[i].dotLimit;
          leaveHouse(g, i);
        }
        return;
      }
      var tx = out || !leg ? rules.HOUSE_EXIT.x : info[i].home.x;
      var ty = out ? (leg ? rules.HOUSE_EXIT.y : S[g + 1]) : (leg ? info[i].home.y : rules.HOUSE_MID.y);
      var dx = tx - S[g], dy = ty - S[g + 1], len = Math.abs(dx) + Math.abs(dy);
      if (len < 1e-6) { S[g + G_LEG]++; continue; }
      var d = Math.min(dist, len);
      S[g] += dx / len * d;
      S[g + 1] += dy / len * d;
      dist -= d;
      S[g + 2] = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 3 : 1) : (dy > 0 ? 2 : 0);
      if (d >= len - 1e-6) { S[g] = tx; S[g + 1] = ty; S[g + G_LEG]++; }
    }
  }

  function ghostPace(b, g, i, state) {
    if (state === EATEN) return rules.EATEN_SPEED;
    if (state !== NORMAL) return rules.HOUSE_SPEED;
    if (S[g + G_BLUE]) return spec.frightSpeed;
    var c = S[g] >> 3;
    if ((c <= 5 || c >= 22) && (S[g + 1] >> 3) === tunnelRow) return spec.tunnelSpeed;
    if (kind[i] === BLINKY && S[b + ELROY] > 0) {
      return S[b + ELROY] === 2 ? spec.elroy2Speed : spec.elroy1Speed;
    }
    return spec.ghostSpeed;
  }

  function moveGhost(b, g, i) {
    var state = S[g + G_STATE];
    if (state === HOUSE || state === WAITING) { S[g + G_BOB] += rules.TICK * 3.2; return; }
    var dist = ghostPace(b, g, i, state) * rules.BASE_SPEED;
    if (state === LEAVING || state === ENTERING) { moveScripted(g, i, dist); return; }

    var x = S[g], y = S[g + 1], dir = S[g + 2];
    if (S[g + G_REVERSE]) {
      S[g + G_REVERSE] = 0;
      dir ^= 2;
    } else if (S[g + G_RUN] > dist) {
      // Between tile centres there is nothing to decide: just keep going.
      x += DX[dir] * dist;
      S[g] = x < 0 ? x + WIDTH : x >= WIDTH ? x - WIDTH : x;
      S[g + 1] = y + DY[dir] * dist;
      S[g + G_RUN] -= dist;
      return;
    }
    while (dist > 1e-9) {
      var c = x >> 3, r = y >> 3;
      var toCentre = dir & 1 ? (c * TILE + 4 - x) * DX[dir] : (r * TILE + 4 - y) * DY[dir];
      if (toCentre < 1e-6 && toCentre > -1e-6) {
        x = c * TILE + 4; y = r * TILE + 4;
        S[g] = x; S[g + 1] = y;
        dir = decide(b, g, i, state, dir, c, r);
        toCentre = TILE;
      } else if (toCentre < 0) {
        toCentre += TILE;
      }
      var d = dist < toCentre ? dist : toCentre;
      x += DX[dir] * d; y += DY[dir] * d;
      dist -= d;
      S[g + G_RUN] = state === EATEN ? 0 : toCentre - d;
      if (x < 0) x += WIDTH; else if (x >= WIDTH) x -= WIDTH;
      if (state === EATEN && (y >> 3) === 11 && ((x >> 3) === 13 || (x >> 3) === 14)) {
        S[g] = rules.HOUSE_EXIT.x; S[g + 1] = rules.HOUSE_EXIT.y; S[g + 2] = dir;
        S[g + G_STATE] = ENTERING;
        S[g + G_BLUE] = 0;
        S[g + G_LEG] = 0;
        return;
      }
    }
    S[g] = x; S[g + 1] = y; S[g + 2] = dir;
  }

  /* ---- what a ghost does at a junction --------------------------------- */

  var tc = 0, tr = 0;                         // where the ghost being asked wants to go

  function decide(b, g, i, state, dir, c, r) {
    var t4 = (r * COLS + c) * 4, may = state === EATEN ? eyesMay : ghostMay;
    var back = dir ^ 2, d, n = 0;
    for (d = 0; d < 4; d++) if (d !== back && may[t4 + d]) n++;
    if (!n) return back;

    if (S[g + G_BLUE] && state !== EATEN) {
      // The one thing that cannot be known in advance. Guess, but always make
      // the same guess, so that thinking again does not change his mind.
      n = ((t4 * 7 + i * 13) >>> 2) % n;
      for (d = 0; d < 4; d++) if (d !== back && may[t4 + d] && n-- === 0) return d;
    }

    var flee = fleeing && state === NORMAL;
    if (flee) {
      var from = focus(b, g);
      tc = S[from] >> 3; tr = S[from + 1] >> 3;
    } else if (state === EATEN) {
      if (focusMode === 2) focus(b, g);
      tc = 13; tr = 11;
    } else {
      aim(b, g, i, c, r);
    }

    var nox = kind[i] === NOX, trail = b + TRAIL;
    if (nox) {
      S.copyWithin(trail, trail + 1, trail + 6);
      S[trail + 5] = r * COLS + c;
    }
    var best = -1, bestD = 0;
    for (d = 0; d < 4; d++) {
      if (d === back || !may[t4 + d]) continue;
      var ex = c + DX[d] - tc, ey = r + DY[d] - tr, dd = ex * ex + ey * ey;
      if (nox && state === NORMAL && onTrail(trail, (r + DY[d]) * COLS + (c + DX[d] + COLS) % COLS)) dd += 9;
      if (best < 0 || (flee ? dd > bestD : dd < bestD)) { best = d; bestD = dd; }
    }
    return best;
  }

  function onTrail(trail, t) {
    for (var k = 0; k < 6; k++) if (S[trail + k] === t) return true;
    return false;
  }

  /** Offset of the player this ghost is after. */
  function focus(b, g) {
    if (focusMode === 0) return b;
    if (focusMode === 1) return b + X2;
    var ax = S[g] - S[b], ay = S[g + 1] - S[b + 1];
    var bx = S[g] - S[b + X2], by = S[g + 1] - S[b + Y2];
    var mine = ax * ax + ay * ay, his = bx * bx + by * by;
    if (S[g + G_FOCUS] === rival.id) his *= 0.6;
    else if (S[g + G_FOCUS] >= 0) mine *= 0.6;
    var me = rival.id === 0 ? mine < his : mine <= his;
    S[g + G_FOCUS] = me ? 1 - rival.id : rival.id;
    return me ? b : b + X2;
  }

  function near2(ac, ar, bc, br) { return (ac - bc) * (ac - bc) + (ar - br) * (ar - br); }

  function aim(b, g, i, gc, gr) {
    var p = focus(b, g), k = kind[i];
    var pc = S[p] >> 3, pr = S[p + 1] >> 3, pd = S[p + 2];

    if (S[b + PHASE] % 2 === 0 && !(k === BLINKY && S[b + ELROY] > 0)) {
      if (k < LUMO) { tc = info[i].scatter.c; tr = info[i].scatter.r; return; }
      var loop = patrol[i], at = loop[S[g + G_PATROL] % loop.length];
      if (near2(gc, gr, at[0], at[1]) <= 2) {
        S[g + G_PATROL] = (S[g + G_PATROL] + 1) % loop.length;
        at = loop[S[g + G_PATROL]];
      }
      tc = at[0]; tr = at[1];
      return;
    }

    tc = pc; tr = pr;                         // Blinky, and everyone's fallback
    if (k === PINKY) {
      tc = pc + DX[pd] * 4 - (pd === UP ? 4 : 0);
      tr = pr + DY[pd] * 4;
    } else if (k === INKY) {
      var red = b + GHOSTS;
      tc = (pc + DX[pd] * 2 - (pd === UP ? 2 : 0)) * 2 - (S[red] >> 3);
      tr = (pr + DY[pd] * 2) * 2 - (S[red + 1] >> 3);
    } else if (k === CLYDE) {
      if (near2(gc, gr, pc, pr) < 64) { tc = info[i].scatter.c; tr = info[i].scatter.r; }
    } else if (k === LUMO) {
      if (near2(gc, gr, pc, pr) > 16) aimAlong(pc, pr, pd);
    } else if (k === VEXA) {
      aimBeside(b, i, near2(gc, gr, pc, pr), pc, pr, pd);
    } else if (k === GRIMM) {
      aimAhead(pc, pr, pd, 14, 4);
    } else if (k === NOX) {
      var d = near2(gc, gr, pc, pr);
      if (S[g + G_STALK]) { if (d >= 100) S[g + G_STALK] = 0; }
      else if (d <= 16) S[g + G_STALK] = 1;
      if (S[g + G_STALK]) { tc = COLS - 1 - pc; tr = ROWS - 1 - pr; return; }
      var beat = Math.floor(S[b + CLOCK] / 2.5) % 3;
      if (beat === 1) aimAhead(pc, pr, pd, 3, 99);
      else if (beat === 2) { tc = pc - DX[pd] * 2; tr = pr - DY[pd] * 2; }
    }
  }

  /** Lumo: five tiles down the corridor he is in, round single bends. */
  function aimAlong(c, r, d) {
    for (var n = 0; n < 5; n++) {
      var t = r * COLS + c, on = next[t * 4 + d];
      if (on < 0) {
        var ways = 0, turn = d;
        for (var k = 0; k < 4; k++) if (k !== (d ^ 2) && next[t * 4 + k] >= 0) { ways++; turn = k; }
        if (ways !== 1) break;
        d = turn;
        on = next[t * 4 + d];
      }
      c = on % COLS; r = (on - c) / COLS;
    }
    tc = c; tr = r;
  }

  /** Grimm and Nox: straight ahead, stopping at a junction `from` tiles out. */
  function aimAhead(c, r, d, limit, from) {
    var t = r * COLS + c;
    for (var n = 1; n <= limit; n++) {
      var on = next[t * 4 + d];
      if (on < 0) break;
      t = on;
      if (n >= from && exits[t] >= 3) break;
    }
    tc = t % COLS; tr = (t - tc) / COLS;
  }

  /** Vexa: whichever side the pack has left open, unless she is the nearest. */
  function aimBeside(b, me, mine, pc, pr, pd) {
    var i, g, s, best = -1, bc = pc, br = pr, pack = 0;
    for (i = 0; i < ghosts; i++) {
      g = b + GHOSTS + i * G_SIZE;
      if (i === me || S[g + G_STATE] !== NORMAL || S[g + G_BLUE]) continue;
      if (near2(S[g] >> 3, S[g + 1] >> 3, pc, pr) < mine) pack = 1;
    }
    if (!pack) return;
    for (s = -1; s <= 1; s += 2) {
      var c = pc - DY[pd] * 4 * s + DX[pd] * 2, r = pr + DX[pd] * 4 * s + DY[pd] * 2, room = Infinity;
      for (i = 0; i < ghosts; i++) {
        g = b + GHOSTS + i * G_SIZE;
        if (i === me || S[g + G_STATE] !== NORMAL || S[g + G_BLUE]) continue;
        room = Math.min(room, near2(c, r, S[g] >> 3, S[g + 1] >> 3));
      }
      if (room > best) { best = room; bc = c; br = r; }
    }
    tc = bc; tr = br;
  }

  /** The other player is a guess: straight on, round bends. */
  function moveRival(b) {
    var p = b + X2, d = S[p + 2], t4 = tileOf(p) * 4, pace = spec.pacSpeed * rules.BASE_SPEED;
    if (next[t4 + d] < 0) {
      var cx = (S[p] >> 3) * TILE + 4, cy = (S[p + 1] >> 3) * TILE + 4;
      if ((cx - S[p]) * DX[d] + (cy - S[p + 1]) * DY[d] <= pace) {
        S[p] = cx; S[p + 1] = cy;
        for (var k = 0; k < 4; k++) if (k !== (d ^ 2) && next[t4 + k] >= 0) { S[p + 2] = k; return; }
        S[p + 2] = d ^ 2;
        return;
      }
    }
    S[p] = (S[p] + DX[d] * pace + WIDTH) % WIDTH;
    S[p + 1] += DY[d] * pace;
  }

  var ALIVE = 0, CAUGHT = 1, CLEARED = 2;

  /** One tick, in the order Game.tick does things. */
  function tick(b, want) {
    var i, g;
    if (S[b + AGE] > 0) {                      // the real game has already begun this tick
      S[b + CLOCK] += clockStep;
      modeTimers(b);
    }
    S[b + AGE]++;
    movePac(b, want);
    eat(b);
    if (S[b + REMAIN] <= 0) return CLEARED;
    if (rival && !(rivalMoved && S[b + AGE] === 1)) moveRival(b);
    for (i = 0, g = b + GHOSTS; i < ghosts; i++, g += G_SIZE) moveGhost(b, g, i);

    var x = S[b], y = S[b + 1];
    if (S[b + FRUIT] > 0) {
      if (Math.abs(x - rules.FRUIT_POS.x) < 7 && Math.abs(y - rules.FRUIT_POS.y) < 7) {
        earn(b, rules.FRUIT_POINTS[spec.fruit] * WORTH.fruit);
        S[b + FRUIT] = 0;
      }
    }
    for (g = b + GHOSTS; g < b + last; g += G_SIZE) {
      if (Math.abs(x - S[g]) > 6 || Math.abs(y - S[g + 1]) > 6) continue;
      if (S[g + G_STATE] >= EATEN) continue;
      if (S[g + G_BLUE]) {
        S[b + CHAIN]++;
        earn(b, 200 * Math.pow(2, Math.min(S[b + CHAIN], 4) - 1) * WORTH.ghost);
        S[g + G_BLUE] = 0;
        S[g + G_STATE] = EATEN;
        S[b + CLOCK] += 0.9;
      } else if (!harmless) {
        return CAUGHT;
      }
    }
    if (S[b + FRUIT] > 0) S[b + FRUIT] = Math.max(0, S[b + FRUIT] - rules.TICK);
    S[b + FORCE] += rules.TICK;
    if (S[b + FORCE] >= forceLimit) {
      S[b + FORCE] = 0;
      for (i = 1; i < ghosts; i++) {
        g = b + GHOSTS + i * G_SIZE;
        if (S[g + G_STATE] === HOUSE) { leaveHouse(g, i); break; }
      }
    }
    return ALIVE;
  }

  /* ---- the search ------------------------------------------------------ */

  var NODES = 12000;
  var parent = new Int16Array(NODES), took = new Int8Array(NODES), at = new Int16Array(NODES);
  var slot = new Int16Array(NODES), rank = new Float64Array(NODES), kept = new Int8Array(NODES);
  var free = new Int16Array(SLOTS), layers = [], fade = new Float64Array(1200);
  var seen = new Uint8Array(SIZE * 4);
  var reach = [];
  for (var f = 0; f < fade.length; f++) fade[f] = Math.exp(-f / FADE);

  /** What a board is worth beyond what the route to it has already earned. */
  function outlook(b) {
    var here = cell[tileOf(b)], v = toEat(b, here), k, g;

    // Blue ghosts within reach before they turn back.
    if (S[b + FRIGHT] > 0) {
      var ticks = S[b + FRIGHT] / rules.TICK, stride = TILE / (spec.pacFright * rules.BASE_SPEED), n = 0;
      for (g = b + GHOSTS; g < b + last; g += G_SIZE) {
        if (!S[g + G_BLUE] || S[g + G_STATE] !== NORMAL) continue;
        var need = apart[here * cells + cell[(S[g + 1] >> 3) * COLS + (S[g] >> 3)]] * stride * 1.2;
        if (need >= ticks) continue;
        for (k = n++; k > 0 && reach[k - 1] > need; k--) reach[k] = reach[k - 1];
        reach[k] = need;
      }
      for (k = 0; k < n; k++) {
        v += 200 * Math.pow(2, Math.min(S[b + CHAIN] + k, 3)) * WORTH.ghost * 0.6 * (1 - reach[k] / ticks);
      }
    }
    if (S[b + FRUIT] > 0) {
      var stall = cell[(rules.FRUIT_POS.y >> 3) * COLS + (rules.FRUIT_POS.x >> 3)];
      var far = apart[here * cells + stall] * TILE / (spec.pacSpeed * rules.BASE_SPEED);
      var left = S[b + FRUIT] / rules.TICK;
      if (far < left) v += rules.FRUIT_POINTS[spec.fruit] * WORTH.fruit * 0.6 * (1 - far / left);
    }
    return v;
  }

  var FEW = 24;                               // near enough the end to plan the finish
  var few = 0, fewDots = new Uint8Array(FEW), todo = new Int16Array(FEW);

  function onBoard(b, dot) { return S[b + PELLETS + (dot >> 5)] & (1 << (dot & 31)); }
  /** Energisers are not food while there is anything else to eat. */
  function saved(dot) { return dotInfo[dot].power && spec.frightTime > 0; }

  /** Note down the last few dots, for `toEat`. */
  function listFew(b) {
    few = 0;
    if (S[b + REMAIN] > FEW) return;
    for (var dot = 0; dot < dots && few < FEW; dot++) if (onBoard(b, dot)) fewDots[few++] = dot;
  }

  /**
   * The eating still to come from a board: what is left, nearest first, each dot
   * worth less the longer it takes to get to, and then the level itself. So
   * eating something now always beats keeping it for later. Going by the
   * distance to the next dot alone does not work: finishing off one corner makes
   * the next dot further away, and he would sooner circle the last few for ever.
   */
  function toEat(b, here) {
    var pace = TILE / (spec.pacSpeed * rules.BASE_SPEED), v = 0, k, n = 0, dot;
    if (!few) {
      for (k = 0; k < dots; k++) {
        dot = nearby[here * dots + k];
        if (onBoard(b, dot) && !saved(dot)) break;
      }
      return k < dots ? WORTH.dot * later(apart[here * cells + cell[dotInfo[dot].tile]] * pace) : 0;
    }
    for (k = 0; k < few; k++) if (onBoard(b, fewDots[k])) todo[n++] = fewDots[k];
    for (var steps = 0; n > 0; n--) {
      var pick = 0, least = 1e9;
      for (k = 0; k < n; k++) {
        var away = apart[here * cells + cell[dotInfo[todo[k]].tile]] + (saved(todo[k]) ? 1000 : 0);
        if (away < least) { least = away; pick = k; }
      }
      steps += least % 1000;
      here = cell[dotInfo[todo[pick]].tile];
      todo[pick] = todo[n - 1];
      v += WORTH.dot * later(steps * pace);
    }
    return v + WORTH.clear * later(steps * pace);
  }
  function later(ticks) { return fade[Math.min(fade.length - 1, ticks | 0)]; }

  function byRank(a, b) { return rank[b] - rank[a]; }

  // Slot 0 holds the real board as last read, slot 1 the one a search starts
  // from; routes are played out in the rest.
  var ROOT = STRIDE;
  // The search in progress. There is only ever one, and it can be left half done.
  var owner = null, effort = 0, how = null, prior = null;
  var count = 0, freed = 0, layer = 0, place = 0;
  var best = -1, bestRank = 0;                                    // routes that get there
  var lateNode = -1, lateMove = -1, lateAge = -1, lateRank = 0;   // and the last to be caught

  /**
   * Set up a search from the board in ROOT.
   * @param {object} who whose search this is
   * @param {object} hard one of the efforts above
   * @param {number[]} route the rest of the route being followed, one direction
   *        code per tile
   */
  function begin(who, hard, route) {
    var i;
    owner = who; how = hard; prior = route;
    count = 1; freed = 0; layer = 0; place = 0;
    best = -1; bestRank = -Infinity;
    lateNode = -1; lateMove = -1; lateAge = -1; lateRank = 0;
    for (i = SLOTS - 1; i > 2; i--) free[freed++] = i;
    for (i = 0; i < layers.length; i++) layers[i].length = 0;
    if (!layers.length) layers.push([]);
    S.copyWithin(2 * STRIDE, ROOT, ROOT + last);
    listFew(ROOT);
    parent[0] = -1; took[0] = -1; slot[0] = 2; kept[0] = 0; rank[0] = 0; at[0] = tileOf(ROOT);
    layers[0].push(0);
  }

  /** Get on with it for about `limit` steps. @return {boolean} true once finished */
  function work(limit) {
    var stop = count + limit;
    for (; layer < layers.length; layer++, place = 0) {
      var nodes = layers[layer];
      if (place === 0 && nodes.length > how.width) prune(nodes);
      for (; place < nodes.length; place++) {
        if (count >= stop) return false;
        extend(nodes[place]);
      }
    }
    return true;
  }

  function prune(nodes) {
    var keep = 0, i, node, mark;
    nodes.sort(byRank);
    for (i = 0; i < nodes.length; i++) {
      node = nodes[i];
      mark = at[node] * 4 + S[slot[node] * STRIDE + DIR];
      // One board for each tile and heading. Two routes to the same spot are
      // the same idea twice, and what saves him is having different ideas.
      if ((keep < how.width && !seen[mark]) || kept[node] > 0) { seen[mark] = 1; nodes[keep++] = node; }
      else free[freed++] = slot[node];
    }
    nodes.length = keep;
    for (i = 0; i < keep; i++) seen[at[nodes[i]] * 4 + S[slot[nodes[i]] * STRIDE + DIR]] = 0;
  }

  /** Try every way on from one board, as far as the next tile. */
  function extend(from) {
    var base = slot[from] * STRIDE, tile = at[from], heading = S[base + DIR];
    for (var d = 0; d < 4; d++) {
      var back = d === (heading ^ 2);
      if (back) {
        if (S[base + TURNS] >= 2) continue;
      } else {
        if (next[tile * 4 + d] < 0) continue;
        if (from === 0 && d !== heading && passedCentre(base, heading)) continue;
      }
      if (!freed || count >= NODES) continue;
      var s = free[--freed], b = s * STRIDE;
      S.copyWithin(b, base, base + last);
      if (back) {
        var rest = S[b + AGE] - S[b + TURNED];
        earn(b, -WORTH.turn - WORTH.fidget * Math.max(0, 1 - rest / 150));
        S[b + TURNED] = S[b + AGE];
        S[b + TURNS]++;
      }
      var on = kept[from] >= 0 && prior[kept[from]] === d ? kept[from] + 1 : -1;
      if (on > 0 && on <= 8) S[b + VALUE] += WORTH.stick;

      var out = cross(b, d, tile);
      if (out === CAUGHT) {
        if (S[b + AGE] > lateAge || (S[b + AGE] === lateAge && S[b + VALUE] > lateRank)) {
          lateNode = from; lateMove = d; lateAge = S[b + AGE]; lateRank = S[b + VALUE];
        }
        free[freed++] = s;
        continue;
      }
      if (out === CLEARED) earn(b, WORTH.clear);
      var id = count++;
      parent[id] = from; took[id] = d; slot[id] = s; kept[id] = on;
      at[id] = tileOf(b);
      rank[id] = S[b + VALUE] + (out === CLEARED ? 0 : outlook(b) * fade[S[b + AGE]]);
      if (out === CLEARED || S[b + AGE] >= how.ticks) {
        if (rank[id] > bestRank) { bestRank = rank[id]; best = id; }
        free[freed++] = s;
      } else {
        // Always a later layer, so that turning back is weighed and pruned
        // like any other move even though it takes no time at all.
        var due = Math.max(layer + 1, (S[b + AGE] / SLICE) | 0);
        while (layers.length <= due) layers.push([]);
        layers[due].push(id);
      }
    }
    free[freed++] = slot[from];
  }

  /** Hold a direction until he is on another tile, or it is all over. */
  function cross(b, d, tile) {
    var out, guard = 0;
    do { out = tick(b, d); } while (out === ALIVE && tileOf(b) === tile && guard++ < 40);
    return out;
  }

  function passedCentre(b, heading) {
    var off = heading & 1 ? ((S[b] >> 3) * TILE + 4 - S[b]) * DX[heading]
                          : ((S[b + 1] >> 3) * TILE + 4 - S[b + 1]) * DY[heading];
    return off < -1.0;
  }

  /**
   * Finish the search, looking harder if it has found no way out.
   * @return {number[]} direction codes, one per tile, starting with this one
   */
  function settle() {
    work(Infinity);
    while (best < 0 && how === EFFORT[effort] && effort < EFFORT.length - 1) {
      begin(owner, EFFORT[++effort], prior);
      work(Infinity);
    }
    var safe = best >= 0, route = [], i = safe ? best : lateNode;
    if (!safe && lateNode >= 0) route.push(lateMove);
    for (; i > 0; i = parent[i]) route.push(took[i]);
    lastSearch.nodes = count; lastSearch.safe = safe; lastSearch.effort = effort;
    return route.reverse();
  }
  var lastSearch = { nodes: 0, safe: true, effort: 0 };

  /* ---- playing ---------------------------------------------------------- */

  /** The direction it would take from here, or null if there is nowhere to go. */
  function choose(game, pac) {
    load(game, pac);
    S.copyWithin(ROOT, 0, last);
    effort = 0;
    begin(null, EFFORT[0], []);
    var route = settle();
    return route.length ? NAMES[route[0]] : null;
  }

  /** Does someone of this skill look up on this tile? At 0.82, about 3 in 10 times. */
  function glances(skill) { return Math.random() < 1 - (1 - skill) * 4; }

  /** Drive a player object; call once per tick. */
  function drive(game, pac, skill) {
    var t = (pac.y >> 3) * COLS + (pac.x >> 3), mind = pac.autoMind, casual = skill < 1;
    if (!mind || pac.autoTile === null || pac.autoTile === undefined) {
      mind = pac.autoMind = { route: [], clock: 0, turned: -1e4, stuck: 0 };
      pac.autoTile = -1;
    }
    mind.clock++;
    if (pac.autoTile === t) {
      mind.stuck = pac.moving ? 0 : mind.stuck + 1;
      if (mind.stuck < 6) {
        if (owner === mind) ponder();
        return;
      }
      mind.stuck = 0;                          // something has stopped him dead: think again
      mind.route = [];
      owner = null;
    }
    pac.autoTile = t;

    if (casual && mind.route.length > 1 && !glances(skill)) {
      mind.route.shift();                      // carrying on without looking up
      pac.want = NAMES[mind.route[0]];
      return;
    }

    load(game, pac);
    if (owner !== mind || !asExpected()) {
      S.copyWithin(ROOT, 0, last);
      S[ROOT + TURNED] = mind.turned - mind.clock;
      effort = 0;
      begin(mind, casual ? CASUAL : EFFORT[0], mind.route.slice(1));
    }
    mind.route = settle();
    owner = null;
    if (!mind.route.length) return;
    pac.want = NAMES[mind.route[0]];
    if (mind.route[0] === (CODE[pac.dir] ^ 2)) mind.turned = mind.clock;
    if (!casual) lookAhead(mind);
  }

  /** Work out the board he will be looking at on the next tile, and start on it now. */
  function lookAhead(mind) {
    S.copyWithin(ROOT, 0, last);
    if (cross(ROOT, mind.route[0], tileOf(ROOT)) !== ALIVE) return;
    // That is the end of a tick. He is asked again when the next has just begun.
    S[ROOT + CLOCK] += clockStep;
    modeTimers(ROOT);
    S[ROOT + TURNED] = mind.turned - mind.clock - S[ROOT + AGE];
    S[ROOT + AGE] = S[ROOT + VALUE] = S[ROOT + TURNS] = 0;
    effort = 0;
    begin(mind, EFFORT[0], mind.route.slice(1));
  }

  /** One tick's share of thinking about the next tile. */
  function ponder() {
    if (work(SHARE) && best < 0 && effort < EFFORT.length - 1) begin(owner, EFFORT[++effort], prior);
  }

  /**
   * Has everything gone the way the search assumed? It always does, but for blue
   * ghosts. Where one of those has wandered to only matters once it is about to
   * turn back.
   */
  function asExpected() {
    if (!same(0) || !same(PHASE) || S[FRIGHT] > 0 !== S[ROOT + FRIGHT] > 0) return false;
    for (var g = GHOSTS; g < last; g += G_SIZE) {
      var state = S[g + G_STATE];
      if (!same(g + G_STATE) || !same(g + G_BLUE)) return false;
      if (state === HOUSE || state === WAITING) continue;
      if (S[g + G_BLUE] && S[FRIGHT] > 1.2) continue;
      if (!same(g) || !same(g + 1) || !same(g + 2) || !same(g + G_REVERSE)) return false;
    }
    return same(1) && same(2);
  }
  function same(k) { return Math.abs(S[k] - S[ROOT + k]) < 1e-6; }

  /**
   * Run the simulator on its own: hold each direction in `wants` for one tick
   * and report the board afterwards. This is how the tests check the simulator
   * against the real thing.
   */
  function forecast(game, pac, wants) {
    load(game, pac);
    var out = ALIVE;
    for (var i = 0; i < wants.length && out === ALIVE; i++) out = tick(0, CODE[wants[i]]);
    return {
      x: S[X], y: S[Y], dir: NAMES[S[DIR]], caught: out === CAUGHT, cleared: out === CLEARED,
      dotsRemaining: S[REMAIN],
      ghosts: info.slice(0, ghosts).map(function (gh, i) {
        var g = GHOSTS + i * G_SIZE;
        return { name: gh.name, x: S[g], y: S[g + 1], dir: NAMES[S[g + 2]],
                 state: STATE_NAMES[S[g + G_STATE]], frightened: !!S[g + G_BLUE] };
      })
    };
  }

  global.Autopilot = { choose: choose, drive: drive, forecast: forecast, lastSearch: lastSearch };
})(window);
