// What the villagers say, in their own words: out of what they feel, what they've seen and heard, what they
// need, what they do, and who they're talking to. They don't know this is a game, and never talk as if it were one.
import { world } from "@minecraft/server";
import * as V from "./villager_data.js";
import * as M from "./villager_mind.js";
import * as Vil from "./villager_village.js";

const { pick, rand, nameOf } = M;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- what's said at one thing or another
/** Lines by what they're said at. {who}, {what}... are filled in. @type {Record<string, string[]>} */
const LINES = {
  // ---- meeting somebody
  morning: ["Good morning!", "Morning, {who}.", "Up early, are you?", "Morning! Did you sleep well?", "A fine morning to you.", "Oh, good morning, {who}."],
  day: ["Hello, {who}.", "Good day to you.", "Oh, hello!", "{who}! Good to see you.", "There you are, {who}.", "Hello there."],
  evening: ["Good evening, {who}.", "Evening. Long day, wasn't it?", "Evening! Getting dark soon.", "You'd best be home before dark, {who}."],
  night: ["Who's there? Oh, it's you.", "You shouldn't be out at this hour, {who}.", "Shh, people are sleeping.", "Come inside, quickly. It isn't safe out there."],
  inRain: ["You're soaked, {who}!", "Come in out of the wet!", "What weather!", "Good weather for ducks."],
  friend: ["{who}! I was hoping you'd come by.", "My friend! Come, sit with me a while.", "There's my favourite face in the whole village.", "{who}! You've been gone too long."],
  stranger: ["Oh. I don't think I know you.", "A new face! Where have you come from?", "Hello, stranger. Come far?", "We don't get many visitors. Welcome."],
  wary: ["Keep your hands where I can see them, {who}.", "Oh. It's you.", "I haven't forgotten, you know.", "What do you want?", "Stay back, please."],
  hurtYou: ["You're bleeding, {who}! Sit down before you fall down.", "What happened to you? You look dreadful.", "Goodness, {who}, you need a rest and a hot meal."],
  armed: ["Is that a real sword? Mind where you point it.", "You won't be needing that here. I hope.", "That's some weapon you've got there."],
  child: ["Hello! Want to play?", "Are you a real traveller?", "I can run faster than you!", "Did you bring anything?", "Look what I can do!", "Is it true there are giants out there?"],
  bye: ["Mind how you go.", "Goodbye, {who}.", "Take care on the road.", "Come and see us again.", "Well, back to it.", "Stay out of the dark, {who}."],
  byeNight: ["Sleep well, {who}.", "Good night. Bar your door.", "Good night, {who}."],
  // ---- danger
  monster: ["{What}! Run!", "Look out! {What}!", "{What}, over there! Get inside!", "Help! {What}!", "Everybody inside! {What}!"],
  giant: ["What in the world is THAT?", "Run! Run for your lives!", "It's as tall as the hills! RUN!", "We're all going to die!", "Leave everything! Just run!"],
  inside: ["Shut the door! Shut the door!", "Quiet. It might hear us.", "Is it gone?", "I don't want to look.", "Please go away, please go away..."],
  hurt: ["Ow!", "Ah! Help!", "It's got me!", "Get it off me!", "Somebody, please!"],
  hitByYou: ["Ow! What was that for?", "{who}! Why would you do that?", "Stop it! What did I ever do to you?", "Help! {who}'s gone mad!", "Ouch! That hurt, you know!"],
  hitAgain: ["Leave me alone!", "Guards! GUARDS!", "You're a monster!", "I'm telling everyone about this!"],
  safe: ["Is it over? Oh, thank goodness.", "I think it's gone.", "My heart's still pounding.", "All right. All right. We're all right.", "You can come out now. I think."],
  thanksSaved: ["You saved my life, {who}!", "{who}! I thought I was done for. Thank you!", "I owe you my life, {who}.", "That was the bravest thing I've ever seen."],
  golemHelps: ["The iron guardian! Oh, thank goodness.", "Go on, big fellow! Get it!", "Nobody gets past our iron guardian."],
  boom: ["What was that?!", "Did you hear that? The ground shook!", "Something's blown up!", "That wasn't thunder."],
  noise: ["Did you hear something?", "Who's there?", "What was that noise?", "Hm? Is somebody there?"],
  bell: ["The bell! Something's wrong!", "That's the alarm! Inside, everyone!", "The bell... oh no."],
  woken: ["Mm? What is it?", "What... who's there?", "I was having such a nice dream.", "What's all that noise?"],
  // ---- to themselves
  yawn: ["*yawns* Time for bed.", "I can't keep my eyes open.", "Oh, my poor feet. Bed.", "Another day done."],
  upAgain: ["*stretches* Morning already?", "Up we get.", "Oh, that was a good sleep.", "What a beautiful morning.", "Five more minutes... no. Up."],
  hungry: ["I'm starving.", "My stomach's growling.", "I could eat a whole loaf by myself.", "Is it time to eat yet?"],
  ate: ["That's better.", "Mm. Nothing like fresh bread.", "That hit the spot.", "I needed that."],
  rain: ["Here it comes. Rain.", "Oh, my washing!", "I felt a drop.", "Inside, before we're all soaked."],
  rainLover: ["Rain! Isn't it lovely?", "Listen to that. I could stand here all day."],
  storm: ["I hate thunder.", "That one was close!", "One, two, three... it's getting nearer."],
  sunset: ["Look at that sky.", "What colours. It's never the same twice.", "The sun's going down. Time to head in."],
  stars: ["So many stars tonight.", "I wonder what they are, all those little lights.", "My grandmother said each one's somebody's lantern."],
  flower: ["Oh, what a pretty one.", "Somebody ought to pick these. Not me, though.", "I do like the smell of these."],
  golem: ["Good day, big fellow.", "I wonder if it ever gets lonely.", "Somebody made that, you know. Block by block."],
  beast: ["Hello, you.", "Off you go, shoo.", "Aren't you a fat one.", "Who let you out?"],
  think: ["Hmm.", "Now, what was I doing?", "Where did I put it...", "Right. What's next?"],
  humming: ["Hm hm hmm, hm hmm...", "La la, la la la...", "Dum dee dum..."],
  counting: ["Forty-one, forty-two, forty-three...", "...seven steps to the door. Good.", "Nine. There were nine yesterday."],
  // ---- work
  work: ["Right, then. To work.", "These things don't make themselves.", "Steady... there.", "One more, then a rest."],
  workDone: ["There. That'll do.", "Not bad, if I say so myself.", "Finished! Well, for now.", "That's today's work done."],
  farmer: ["Good tall wheat this year.", "Come on, little ones. Grow.", "My back. My poor back.", "These are ready. Look at the colour of them.", "You have to talk to them. It helps."],
  fisherman: ["Shh. They can hear you.", "They're biting today.", "Got one!", "Patience. That's all there is to it.", "It was THIS big, and it got away."],
  shepherd: ["Come on, woolly, hold still.", "There we are, much cooler for you.", "Blue wool, next. Everybody wants blue.", "Who's a good sheep?"],
  fletcher: ["Straight as you like. That one'll fly true.", "More arrows for the watch.", "Feather, shaft, flint. Feather, shaft, flint."],
  librarian: ["Where was I? Ah. Chapter nine.", "Somebody's folded a corner. Who DOES that?", "I'm writing it all down. Somebody has to.", "Shh, please."],
  cartographer: ["There's a hill here I haven't got.", "North's that way. I'm nearly sure.", "One day I'll have the whole world on one sheet."],
  cleric: ["A little of this... not too much.", "Hold still, this may sting.", "It's supposed to bubble. I think.", "Peace on this house."],
  armorer: ["Hot enough. Now, hit it.", "This'll turn a blade.", "Mind the sparks!"],
  weaponsmith: ["Sharp enough to shave with.", "I make them. I don't have to like what they're for.", "That edge won't last. Again."],
  toolsmith: ["A good tool outlives its owner.", "Who's been using this to open barrels?", "There. Good as new."],
  butcher: ["That'll keep us through the week.", "Smoke it slowly. That's the secret.", "Nothing goes to waste here."],
  leatherworker: ["Phew. You never get used to the smell.", "Boots for the whole village, if I'm spared.", "Soft as butter, this one."],
  mason: ["Stone's honest. It doesn't pretend.", "A bit off this side... there.", "This'll stand when we're all gone."],
  builder: ["Hand me that beam. Oh. There's nobody there.", "Straight... straighter... got it.", "Measure twice, they say. I measure three times.", "This'll be a fine place to live.", "One block at a time."],
  guard: ["All quiet.", "Eyes open.", "Nothing gets past me.", "I heard something. No? No.", "Stand easy."],
  miner: ["The deeper you go, the quieter it gets.", "I can smell iron.", "Hear that? Solid. No, wait...", "Mind your head.", "There's something green in there, I know it."],
  nitwit: ["Snip, snip, snip!", "This grass won't cut itself!", "Look how neat! LOOK how neat!", "Somebody's made a hole in the path. Was it me?", "I'm very important, you know.", "Left foot, right foot, cut the grass..."],
  none: ["I ought to find something to do.", "I wonder who needs a hand.", "I'll know what I'm good at when I find it."],
  // ---- doings of theirs
  ride: ["Up I go! Forward, big fellow!", "Hold together, I've got you!", "Get them! I'll keep you in one piece!"],
  mend: ["Hold still, big fellow. This won't hurt.", "There's a crack here. And here. Oh dear.", "Good as new. Nearly."],
  hunt: ["Quiet now...", "There. Downwind of it.", "Sorry, old thing."],
  lead: ["Come along, now. That's it.", "This way. Good girl.", "Don't pull!"],
  found: ["Iron! Look at that!", "We've struck {what}!", "Oh, look at it shine.", "There you are, my beauty. {What}!"],
  digHere: ["Here. I can feel it in my boots.", "This is the place. Listen to it. Hollow, and then solid.", "There's good stone under this. And under the stone... we'll see."],
  down: ["Right. Down we go.", "Lamp, pick, lunch. Down I go.", "See you at sundown.", "Mind the third step."],
  newWay: ["Let's try that way.", "This way. I've a feeling.", "There's nothing more in here. That way next."],
  wet: ["Water! Stop it up, quick!", "It's dripping. We don't go any further that way."],
  hot: ["Stop! It's glowing in there!", "It's as hot as an oven. Wall it up!"],
  cave: ["It's hollow! Would you look at the size of that?", "There's a cave behind here. I don't like it. Close it up."],
  wallThere: ["Somebody's built down here. Long ago. I'm not touching that.", "That's a wall. Who builds a wall down here?"],
  hauled: ["That's a good day's digging.", "There. That's for the smith.", "My back. But look at it all!"],
  cart: ["Mind your backs! Cart coming through!", "Roll along, you old thing."],
  foundGreen: ["Green! It's a green stone!", "Would you look at that. A green stone, as big as my thumb!"],
  houseDone: ["Finished! Who wants it?", "There. Four walls and a roof. Come and see!", "Done! And only one sore thumb."],
  wallDone: ["The wall's finished! Let them try now.", "That's the last stone. We can sleep at night."],
  golemDone: ["Wake up, big fellow. Welcome to the village.", "It's moving! It worked!"],
  onDuty: ["My watch. Go and get some rest.", "I'll take it from here.", "Gate's shut. Nobody in or out till morning."],
  halt: ["Halt! Who goes there?", "Stand fast, {what}!", "Not one step nearer!", "To me! {What} at the gate!"],
  struck: ["You'll regret that, {who}!", "You dare?", "Big mistake.", "Right. That's how it is, is it?"],
  enough: ["Let that be a lesson.", "Don't do it again.", "We're done here. Walk away."],
  felled: ["Down it goes.", "One less.", "And stay down!", "Anybody else?"],
  hired: ["A {what}! Me! I can hardly believe it.", "I'm a {what} now. Mother would be proud.", "I've found something to do at last. I'm a {what}!"],
  moved: ["Is this bed free? I've come a long way.", "I heard there's room here. Is that so?", "So this is {what}. It's lovely."],
  leaving: ["I'm off to {what}. They've room there, I hear. Look after yourselves!", "There's no bed for me here. I'll try my luck in {what}."],
  gift: ["Here, {who}. I want you to have this.", "This is for you, {who}. No, take it.", "I made you something, {who}."],
  given: ["For me? Oh, {who}!", "{What}! How kind of you.", "You shouldn't have! Thank you, {who}."],
  givenOdd: ["Oh. {What}. Thank you... I think.", "What would I do with {what}?", "I'm sure it's very nice, but I've no use for it."],
  mourn: ["I can't believe {who}'s gone.", "Rest well, {who}.", "It won't be the same without {who}."],
  cheer: ["Hurrah!", "We did it!", "Three cheers!", "Ha! What a day!"],
  play: ["You're it!", "Can't catch me!", "No fair! You cheated!", "Again! Again!", "I'm a hisser! Hssss!", "Last one to the bell's a rotten egg!"],
  follow: ["Lead on, {who}. I'm right behind you.", "All right, but not too far.", "Where are we going?"],
  stay: ["I'll be here, then.", "Thank goodness. My feet hurt.", "All right. I'll have a look around."],
  cant: ["I can't get there from here.", "There's no way through.", "Hm. That's no good."],
};

/** One of the lines for something, with what's in it filled in; not one it's said lately. @param {any} v @param {string} topic @param {Record<string, any>} [vars] */
export function line(v, topic, vars = {}) {
  const all = LINES[topic];
  if (!all) return "";
  v.said ??= [];
  const fresh = all.filter((s) => !v.said.includes(s) && (!/\{who\}/.test(s) || vars.who) && (!/\{what\}/i.test(s) || vars.what));
  const s = pick(fresh.length ? fresh : all.filter((x) => !/\{/.test(x) || Object.keys(vars).length)) ?? pick(all);
  v.said.push(s);
  if (v.said.length > 14) v.said.shift();
  return fill(s, vars);
}
/** @param {string} s @param {Record<string, any>} vars */
const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => (k === "What" ? cap(String(vars.what ?? "something")) : k === "who" ? nameOf(vars.who) : String(vars[k] ?? "something")));

// ---------------------------------------------------------------- telling what it remembers
/** A memory put in words. @param {any} v @param {any} m */
export function tell(v, m) {
  const where = M.whereabouts(v, m);
  const when = M.whenWas(m.t);
  const at = where ? " " + where : "";
  const what = m.w && m.w.includes(":") ? V.folk(m.w) : nameOf(m.w);
  const by = m.h ? nameOf(m.h) : "";
  const told = by ? pick([`${by} says `, `${by} told me `, `I had it from ${by} that `]) : "";
  const say = (/** @type {string[]} */ a) => (told ? told + pick(a).replace(/^(The|A|An|There|They|Our|We|Somebody|Something|It) /, (w) => w.toLowerCase()) : pick(a));
  switch (m.k) {
    case "monster":
      return by ? say([`there was ${what}${at} ${when}.`]) : pick([`I saw ${what}${at} ${when}.`, `There was ${what}${at} ${when}. I ran like the wind.`, `${cap(when)} there was ${what}${at}. I can still see it.`]);
    case "giant":
      return by ? say([`there was ${what}${at} ${when}!`]) : pick([`I saw ${what} ${when}. I swear it. As tall as the hills!`, `${cap(when)}... ${what}. Nobody believes me, but I saw it.`]);
    case "fight":
      return m.s ? say([`${nameOf(m.s)} brought down ${what}${at} ${when}.`, `${nameOf(m.s)} fought ${what}${at} ${when}, and won.`]) : pick([`I fought ${what}${at} ${when}.`, `${cap(what)} came at me ${when}. It won't do that again.`]);
    case "hurt":
      return by ? say([`${what} nearly got somebody ${when}.`]) : pick([`${cap(what)} got me ${when}. It still hurts.`, `I was nearly killed ${when}. ${cap(what)}.`]);
    case "punched":
      return by ? say([`${what} hit somebody ${when}. Just like that.`]) : pick([`${what} hit me ${when}. For no reason at all!`, `I still don't know why ${what} hit me ${when}.`]);
    case "saved":
      return by ? say([`${what} saved somebody's life ${when}.`]) : pick([`${what} saved my life ${when}.`, `If it weren't for ${what}, I wouldn't be here.`]);
    case "kill":
      return say([`${what} killed ${m.s ?? "a monster"}${at} ${when}.`, `${what} made short work of ${m.s ?? "a monster"} ${when}.`]);
    case "gift":
      return by ? say([`${what} gives people things. ${cap(m.s ?? "presents")}!`]) : pick([`${what} gave me ${m.s ?? "something"} ${when}.`, `${what} brought me ${m.s ?? "a present"} ${when}. So kind.`]);
    case "trade":
      return by ? say([`${what} drives a fair bargain.`]) : pick([`I did some business with ${what} ${when}.`, `${what} bought something from me ${when}.`]);
    case "theft":
      return say([`${what} broke ${m.s ?? "something of ours"}${at} ${when}.`, `${what} just smashed ${m.s ?? "something"}${at} ${when}. Didn't even ask.`]);
    case "death":
      return say([`We lost ${what} ${when}.`, `${what} died ${when}.${m.s ? ` It was ${V.folk(m.s)}.` : ""}`]);
    case "birth":
      return say([`There's a new baby ${when === "just now" ? "!" : "in the village. " + what + ", they've called it."}`, `${what} was born ${when}.`]);
    case "built":
      // (not "the barracks by the barracks")
      return by ? say([`they've finished ${m.w}${at.includes(m.w ?? "") ? "" : at}.`]) : pick([`They've finished ${m.w}${at.includes(m.w ?? "") ? "" : at}.`, `Have you seen ${m.w}? ${/barracks|lamps/.test(m.w ?? "") ? "They're" : "It's"} finished.`]);
    case "found":
      return say([`${nameOf(m.s)} struck ${m.w} down in the mine ${when}.`, `There's ${m.w} under our feet! ${nameOf(m.s)} found it ${when}.`]);
    case "boom":
      return say([`There was a great bang${at} ${when}.`, `Something blew up${at} ${when}. The windows rattled.`]);
    case "met":
      return say([`There's a traveller about. ${what}, I think the name was.`, `A stranger called ${what} came through ${when}.`]);
    case "newcomer":
      return say([`${what} has moved in. Seems nice enough.`, `We've a new neighbour. ${what}.`]);
    case "left":
      return say([`${what} has gone off to ${m.s ?? "another village"}.`]);
    case "job":
      return say([`${what} is ${V.aOr(m.s ?? "busy person")} now.`, `${what}, ${V.aOr(m.s ?? "worker")}! Who'd have thought it?`]);
    case "rode":
      return say([`${what} rode the iron guardian into a fight ${when}!`, `You should have seen ${what} ${when}, up on the iron guardian's shoulders!`]);
    case "storm":
      return pick([`That was some storm ${when}.`, `I didn't sleep a wink in that storm ${when}.`]);
    case "feast":
      return pick([`That was a good day, ${when}.`]);
    default:
      return "";
  }
}

// ---------------------------------------------------------------- how it is
/** @param {any} v */
export function howAmI(v) {
  const s = M.strongest(v);
  const w = v.mind.w;
  const why = s.why ? ` ${cap(s.why)}.` : "";
  let text;
  if (M.recall(v, "death", 48000) && s.what === "sad") text = `Not good.${why}`;
  else if (s.what === "fear") text = pick([`I'm frightened, if you must know.${why}`, `Shaken.${why}`, `Keep your voice down.${why}`]);
  else if (s.what === "anger") text = pick([`Cross, that's how I am.${why}`, `Don't ask.${why}`]);
  else if (s.what === "sad") text = pick([`A bit low today.${why}`, `I've been better.${why}`]);
  else if (s.what === "pride") text = pick([`Never better!${why}`, `Proud, that's what I am.${why}`]);
  else if (s.what === "thanks") text = pick([`I'm a lucky one.${why}`, `Well, and grateful.${why}`]);
  else if (s.what === "joy") text = pick([`Very well, thank you!${why}`, `Couldn't be better.${why}`, `Happy as a pig in mud.${why}`]);
  else text = pick(["Oh, can't complain.", "Well enough, thank you.", "Same as ever.", "Not bad. Not bad at all."]);
  const more = [];
  if (w.food > 0.7) more.push(pick(["I could do with something to eat.", "I'm hungry, though."]));
  else if (w.rest > 0.75) more.push(pick(["I'm worn out.", "I need my bed."]));
  else if (w.talk > 0.85 && v.mind.t.chatty > 0.4) more.push(pick(["It's good to talk to somebody.", "I've hardly spoken to a soul all day."]));
  if (M.felt(v, "fear") < 0.3) {
    const hp = health(v);
    if (hp < 0.6) more.push("And it still hurts where I was hit.");
  }
  return text + (more.length ? " " + more[0] : "");
}
/** How much of its health it has left, 0 to 1. @param {any} v */
function health(v) {
  try {
    const h = v.entity.getComponent("minecraft:health");
    return h.currentValue / h.effectiveMax;
  } catch {
    return 1;
  }
}

/** What goes through its head right now. @param {any} v */
export function thought(v) {
  /** @type {Array<[number, string]>} */
  const t = [];
  const c = M.circumstances(v, v.thinks ?? 0);
  const s = M.strongest(v);
  const w = v.mind.w;
  const vil = v.vil;
  if (v.threat) t.push([9, pick([`${cap(V.folk(v.threat.type))}. Right there.`, "Don't move. Don't breathe."])]);
  if (s.n > 0.4 && s.why) t.push([s.n * 6, `${cap(s.why)}. ${{ joy: "What a good thing.", sad: "I can't get it out of my head.", fear: "What if it comes back?", anger: "It makes my blood boil.", pride: "I did that. Me.", thanks: "I ought to do something nice in return." }[s.what] ?? ""}`]);
  if (w.food > 0.6) t.push([w.food * 4, pick(["Bread. Warm bread. With butter.", "When did I last eat?"])]);
  if (w.rest > 0.7) t.push([w.rest * 4, pick(["My bed's calling me.", "If I just close my eyes for a moment..."])]);
  if (w.talk > 0.7 && v.mind.t.chatty > 0.4) t.push([2, "I haven't talked to anybody in ages."]);
  if (c.rain) t.push([2, v.mind.q === 2 ? "Rain. Lovely, lovely rain." : "It had better stop raining soon."]);
  const own = { farmer: "If the rain holds off, we'll have a good harvest.", fisherman: "The big one's still out there. I know it is.", shepherd: "That ram's looking shaggy again.", fletcher: "We're short of feathers.",
    librarian: vil ? `Nobody's written down how ${vil.name} got its name. I should.` : "So much isn't written down.", cartographer: "What's behind those hills? There must be something.", cleric: "Somebody's bound to come in with a cough today.",
    armorer: "The iron guardian has a dent in its side. I saw it.", weaponsmith: "The guards' swords want sharpening.", toolsmith: "That pickaxe won't last another week.", butcher: "The smokehouse is nearly empty.",
    leatherworker: "Winter's coming, and half of them have holes in their boots.", mason: "That corner isn't straight. It'll bother me all day.", nitwit: pick(["If I were a cow, would I know?", "Grass. Grass everywhere. And only me.", "I had a thought. It's gone now."]),
    builder: vil?.work ? "If I get that next row done before dark, I'll be happy." : "This village could do with another house.", guard: "They always come from where you aren't looking.", miner: "Iron first. Then green stones. Then home." }[V.JOBS[v.job]?.id];
  if (own) t.push([2.2, own]);
  const last = [...v.mind.mem].sort((a, b) => b.v / (1 + (Vil.clock() - b.t) / 24000) - a.v / (1 + (Vil.clock() - a.t) / 24000))[0];
  if (last && last.v > 0.4) t.push([last.v * 4, { monster: `That was ${V.folk(last.w ?? "")}. I keep thinking about it.`, giant: "I know what I saw. It was REAL.", death: `I miss ${nameOf(last.w)}.`, punched: `Why did ${nameOf(last.w)} hit me?`, gift: `${nameOf(last.w)} is a good sort.`, saved: `I'd be dead if it weren't for ${nameOf(last.w)}.` }[last.k] ?? tell(v, last)]);
  t.push([1.4, pick(["What's for supper, I wonder.", "I wonder what's on the other side of the hills.", "It's a nice day, really.", V.QUIRKS[v.mind.q]?.[1] + "."])]);
  t.sort((a, b) => b[0] * (0.7 + Math.random() * 0.6) - a[0] * (0.7 + Math.random() * 0.6));
  return t[0][1];
}

// ---------------------------------------------------------------- talking with one another
/** What they say of their work when they're asked. @param {any} v */
export function aboutWork(v) {
  const vil = v.vil;
  const s = vil?.store ?? {};
  const k = v.mind.k;
  const j = V.JOBS[v.job]?.id;
  const few = (/** @type {number} */ n) => (n < 6 ? "hardly any" : n < 20 ? "some" : "plenty");
  switch (j) {
    case "farmer": return pick([`The field's doing well. We've ${few(s.food)} food put by.`, k.crops ? `I've brought in ${k.crops} good ears this season.` : "I'm waiting on the wheat."]);
    case "fisherman": return pick([k.fish ? `${k.fish} fish I've caught since spring. I count them.` : "They're not biting.", "There's a big one in there. I've seen it. We've looked each other in the eye."]);
    case "shepherd": return pick(["The flock's fine. Shaggy, but fine.", `There's ${few(s.wool)} wool in the store.`]);
    case "fletcher": return `${cap(few(s.arrows))} arrows left for the guards. I'm making more.`;
    case "librarian": return vil ? `I'm keeping the book of ${vil.name}. ${vil.log.length ? `We're at page ${vil.log.length}.` : "It's still mostly empty."}` : "So many books, so few readers.";
    case "cartographer": return pick(["I've nearly finished the map of these parts.", "There's a blank spot on my map, and it's driving me mad."]);
    case "cleric": return pick(["Coughs, cuts and broken hearts. I can do something about two of those.", k.healed ? `I've patched up ${k.healed} of us so far.` : "Nobody's ill. Long may it last."]);
    case "armorer": case "weaponsmith": case "toolsmith": return pick([`We've ${few(s.iron)} iron. I need more from the mine.`, k.mended ? "I've had the iron guardian's shoulder open again. It'll hold." : "The iron guardian's in good shape. I look it over every day."]);
    case "butcher": return pick([`There's ${few(s.meat)} meat in the smokehouse.`, "I was out after a cow this morning. They can run, you know."]);
    case "leatherworker": return `${cap(few(s.leather))} hides left. Ask the butcher.`;
    case "mason": return `I've cut ${few(s.stone)} stone for the builders.`;
    case "nitwit": return pick(["I've cut ALL the grass. Well, that bit. And it's growing back.", "The paths! I do the paths! Did you see the paths?", k.mown ? `${k.mown} tufts! I cut ${k.mown} tufts!` : "I'm going to cut the grass. Any moment now."]);
    case "builder": {
      const w = vil?.work;
      if (w) return pick([`We're building ${w.name}. ${w.total ? `It's ${Math.floor((w.done / w.total) * 10) < 5 ? "not even half" : "more than half"} done.` : ""}`.trim(), `${cap(w.name)}, that's what's next. Mind your head.`]);
      return "Nothing to build just now. It makes my fingers itch.";
    }
    case "guard": return pick(["Quiet nights. That's how we like them.", k.felled ? `${k.felled} of them I've put down so far.` : "I haven't had to use this sword yet. I hope I never do.", "I do the nights. Somebody has to."]);
    case "miner": return pick([k.ores ? `I've brought up ${k.ores} good lumps so far.` : "Nothing but stone yet. But I can feel it.", vil?.mine ? "We're getting deep. It's warm down there." : "I'm looking for a good place to dig."]);
    default: return v.child ? "I'm going to be a guard when I grow up. Or a dragon." : pick(["I haven't found my trade yet.", "I help where I can."]);
  }
}

/** What somebody answers to a piece of news. @param {any} v @param {any} m the memory it's just been told */
export function reply(v, m) {
  const t = v.mind.t;
  switch (m.k) {
    case "monster": return t.brave > 0.65 ? pick(["Let it come. I'm not afraid.", "I'd have given it what for."]) : pick(["Oh no. I'm staying in tonight.", "Don't tell the children.", "That close? To the houses?", "I knew I'd heard something!"]);
    case "giant": return pick(["A giant? You've been at the cider.", "I believe you. I've heard the ground shake.", "Don't. I'll never sleep again."]);
    case "fight": case "kill": case "rode": return pick(["Good for them!", "I wish I'd seen that.", "Thank goodness somebody's brave."]);
    case "hurt": case "punched": return pick(["That's awful! Are you all right?", "Who'd do such a thing?", "You poor thing."]);
    case "saved": return pick(["Really? I had no idea.", "Then we all owe them one."]);
    case "gift": case "trade": return pick(["How nice.", "Nobody ever brings me anything.", "Well, well."]);
    case "theft": return pick(["They did WHAT?", "Somebody should have a word with them.", "And nobody stopped them?"]);
    case "death": return pick(["I know. I keep setting a place for them.", "I can't talk about it yet.", "We'll remember them."]);
    case "birth": return pick(["Oh, how lovely!", "We'll be needing another bed."]);
    case "built": return pick(["Have they? I must go and look!", "About time.", "They do good work, don't they?"]);
    case "found": return pick(["We'll be rich!", "More work for the smith, then.", "Down there, in the dark... rather them than me."]);
    case "boom": return pick(["So that's what it was!", "I thought the roof was coming in."]);
    case "met": case "newcomer": return pick(["I haven't met them yet. What are they like?", "I saw them. Odd clothes.", "New faces are good for a place."]);
    case "left": return pick(["I'll miss them.", "They'll be back. They always come back."]);
    case "job": return pick(["Good for them.", "Really? Them?"]);
    default: return pick(["You don't say.", "Is that so?", "Well, I never.", "Hm. I see."]);
  }
}

/** Little things they talk about when there's no news: what one says, and what the other may answer. @type {Array<{when?: (v: any, w: any) => any, a: string[], b: string[], c?: string[]}>} */
const CHATTER = [
  { a: ["Did you sleep?", "You look tired."], b: ["Like a log.", "Not a wink. Something was moving about outside.", "I dreamt I could fly. Then I hit a tree."], c: ["Ha!", "Poor you.", "Me too, me too."] },
  { a: ["What are you having for supper?"], b: ["Bread. Again.", "Soup, if there's any left.", "Whatever's in the pot."], c: ["Save me some.", "Can't go wrong with that."] },
  { a: ["Do you ever wonder what's behind the hills?"], b: ["More hills, I should think.", "All the time.", "No. I like it here."], c: ["Hm. Maybe one day.", "You've no curiosity in you."] },
  { a: ["My knee's been telling me it's going to rain."], b: ["Your knee says that every day.", "Then I'll get the washing in."], c: ["And one day it'll be right."] },
  { a: ["I heard a good one. Why did the hen cross the path?"], b: ["Oh no. Why?", "Not this one again."], c: ["Because the nitwit had just fixed it!", "To get away from the butcher!"] },
  { a: ["Do you think the iron guardian can hear us?"], b: ["Shh. Of course it can.", "It's a lump of iron. ...Isn't it?"], c: ["It looked at me yesterday. I'm just saying."] },
  { a: ["Have you seen the cat?"], b: ["Asleep on somebody's bed, I should think.", "Which one?"], c: ["Typical."] },
  { a: ["I've been thinking of painting my door."], b: ["What colour?", "And what's wrong with it as it is?"], c: ["I don't know. That's as far as I got."] },
  { when: (v) => Vil.weather.rain && v.biome !== 1, a: ["Will it ever stop raining?"], b: ["It's good for the field.", "I rather like it.", "I've got a leak over my bed."], c: ["Well, yes, there's that."] },
  { when: () => Vil.night(), a: ["I don't like how dark it is tonight."], b: ["The guards are out. We're all right.", "Nor do I. Let's not stay out long."], c: ["No. Let's not."] },
  { when: (v) => (v.vil?.store.food ?? 20) < 10, a: ["The store's nearly empty, have you seen?"], b: ["I have. We'll all have to tighten our belts.", "The farmer says the wheat's coming on."], c: ["Let's hope so."] },
  { when: (v) => v.vil?.wall && !v.vil.wall.done, a: ["Look how far they've got with the wall!"], b: ["I'll sleep better when it's finished.", "I hope they've thought of a gate."], c: ["So will I."] },
  { when: (v) => v.vil?.wall?.done, a: ["I've slept like a baby since the wall went up."], b: ["Best thing we ever did.", "I do miss the view, though."], c: ["Ha! True."] },
  { when: (v) => v.vil?.work, a: ["The builders are at it again. Hear the hammering?"], b: ["From morning till night.", "I like it. It sounds like something's happening."], c: ["Mm."] },
  { when: (v) => v.vil?.mine, a: ["I went and looked down the mine yesterday."], b: ["Rather you than me!", "How deep does it go?"], c: ["You can't see the bottom. I dropped a stone. I'm still waiting."] },
  { when: (v, w) => v.child && w.child, a: ["Want to see a secret?", "I bet you can't jump that fence."], b: ["Show me! Show me!", "I bet I can!"], c: ["Race you!"] },
  { when: (v, w) => v.child && !w.child, a: ["Tell me a story!", "Why is the sky blue?", "Were you ever small?"], b: ["Later. I promise.", "Because somebody spilled it, that's why.", "Smaller than you, and twice as loud."], c: ["You ALWAYS say that!", "Ha ha ha!"] },
  { when: (v, w) => !v.child && w.child, a: ["And what have you been up to?", "You've got mud on your nose."], b: ["Nothing!", "I'm a guard! Halt!"], c: ["I'm sure.", "Oh, I surrender."] },
];
/** A bit of talk between two of them: what's said in turn, the first first. @param {any} v @param {any} w @returns {{lines: string[], news?: any, topic: string}} */
export function chatter(v, w) {
  const open = C.CHAT.filter((x) => !x.when || x.when(v, w));
  // (what's about right now rather than the old favourites)
  const now = open.filter((x) => x.when);
  const x = now.length && Math.random() < 0.5 ? pick(now) : pick(open);
  return { lines: [pick(x.a), pick(x.b), ...(x.c ? [pick(x.c)] : [])], topic: "chat" };
}
const C = { CHAT: CHATTER };
/** What one of them says of somebody, and what the other thinks. @param {any} v @param {any} w @param {string} who */
export function gossip(v, w, who) {
  const name = nameOf(who);
  const a = M.likes(v, who);
  const b = M.likes(w, who);
  const first = a > 3 ? pick([`I do like ${name}. Heart of gold.`, `${name}'s been good to us, don't you think?`]) : a < -2 ? pick([`I don't trust ${name}. Not one bit.`, `Keep away from ${name}, that's my advice.`]) : pick([`What do you make of ${name}?`, `Have you talked to ${name} at all?`]);
  const then = b > 3 ? pick([`${name}? One of the best.`, `I won't hear a word against ${name}.`]) : b < -2 ? pick([`${name}? Trouble, if you ask me.`, `I cross the path when I see ${name} coming.`]) : pick(["Hard to say. I hardly know them.", "Seems all right to me."]);
  const sum = a * b < -4 ? pick(["Well, I see it differently.", "We'll have to disagree, then."]) : a + b > 5 ? pick(["We're lucky to have them.", "Quite so."]) : a + b < -4 ? pick(["Somebody ought to do something.", "I'll keep my door shut."]) : "Hm. We'll see.";
  return { lines: [first, then, sum], topic: "gossip" };
}

/** What sort of hello it is. @param {any} v @param {any} who @param {number} time */
export function hello(v, who, time = world.getTimeOfDay()) {
  const key = M.keyOf(who);
  const r = M.likes(v, key);
  const vars = { who: key };
  if (v.child) return line(v, "child", vars);
  if (r <= -3) return line(v, "wary", vars);
  if (Vil.night(time)) return line(v, "night", vars);
  if (r >= 5 && Math.random() < 0.6) return line(v, "friend", vars);
  if (key.startsWith("@") && !M.recall(v, "met", Infinity, key)) return line(v, "stranger", {});
  if (Vil.weather.rain && Math.random() < 0.4) return line(v, "inRain", vars);
  return line(v, time < 4000 || time > 23000 ? "morning" : time > 11000 ? "evening" : "day", vars);
}
/** Small talk about the village itself, for somebody who asks. @param {any} v */
export function aboutVillage(v) {
  const vil = v.vil;
  if (!vil) return pick(["I don't really belong anywhere. Not yet.", "It's just me out here."]);
  const people = Vil.folkOf(vil);
  const n = people.length;
  const bits = [`This is ${vil.name}. There are ${n < 2 ? "hardly any" : n} of us.`];
  const more = [];
  if (vil.wall?.done) more.push("We've a wall now, all the way round, and two at the gate every night.");
  else if (vil.wall) more.push("We're putting up a wall, to keep the dark things out.");
  const guards = Vil.countOf(vil, V.JOB.guard);
  if (guards) more.push(guards === 1 ? "We've one guard. One!" : `There are ${guards} guards. They sleep by day.`);
  if (vil.work) more.push(`The builders are busy with ${vil.work.name}.`);
  if (vil.mine) more.push("The mine's doing well. Mind the edge.");
  if (vil.store.food < 10) more.push("We're short of food, though. Don't tell the children.");
  const last = vil.log[vil.log.length - 1];
  if (last && world.getDay() - last[0] < 8) more.push(`Oh, and: ${last[1]}`);
  if (!more.length) more.push(pick(["Nothing much happens here. That's what I like about it.", "It's small, but it's ours."]));
  return bits[0] + " " + more.sort(() => Math.random() - 0.5).slice(0, 2).join(" ");
}
/** About itself. @param {any} v */
export function aboutMe(v) {
  const m = v.mind;
  const t = m.t;
  const j = V.JOBS[v.job];
  const age = world.getDay() - m.born;
  const ways = [[t.brave > 0.75, "I don't scare easily"], [t.brave < 0.25, "I'm frightened of nearly everything"], [t.kind > 0.75, "I can't say no to anybody"], [t.curious > 0.75, "I have to know what everything is"],
    [t.diligent > 0.75, "I can't sit still"], [t.diligent < 0.25, "I like a good long rest"], [t.cheerful > 0.75, "I wake up happy"], [t.cheerful < 0.25, "I'm told I worry too much"], [t.chatty > 0.75, "I talk too much, everybody says so"],
    [t.chatty < 0.25, "I'm not one for talking"]].filter(([x]) => x).map(([, s]) => s);
  const who = v.child ? `I'm ${m.n}. I'm ${Math.max(1, age)} days old!` : `I'm ${m.n}${v.job && j ? `, ${v.job === V.JOB.nitwit ? "and I do the lawns" : `the ${j.name}`}` : ""}.`;
  return [who, ways.length ? pick(ways) + "." : "", V.QUIRKS[m.q]?.[1] + "."].filter(Boolean).join(" ");
}
/** What it's seen and heard lately, for somebody who asks. @param {any} v @param {string} who */
export function anyNews(v, who) {
  const m = M.news(v, who, 0.12);
  if (!m) return { text: pick(["Nothing new that I know of.", "No. All quiet.", "You'd have to ask somebody who gets out more."]) };
  return { text: tell(v, m) || "Nothing worth telling.", m };
}
export { rand };
