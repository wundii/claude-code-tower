// The sounds of the game (spec 0050, FB16). They are calculated while it runs, there are no sound
// files. Nothing here plays a tune: one hears what happens on the boat, wood, rope and water,
// and in the background the boats at the jetty (FB17). Under way the water runs along the hull,
// and boats without a sail have an engine (FB19).

/** So lange läuft die Tonausgabe nach dem letzten Klang weiter, in Sekunden. Danach schläft sie. */
const AWAKE = 2.5;

export function createSound() {
  const rnd = (a, b) => a + (b - a) * Math.random();
  let ctx = null,
    desk = null,
    levels = { on: false, all: 0, back: 0, effects: 0 },
    under = false,
    busyTill = 0,
    sleep = 0,
    resting = null; // läuft, solange sich die Ausgabe schlafen legt

  // ---------- Pult: Klänge und ihr Nachhall, abgetaucht dumpf, dann der Regler für alles ----------
  function build() {
    if (ctx || typeof AudioContext !== 'function') return;
    ctx = new AudioContext();
    const gain = (v, to) => {
      const n = ctx.createGain();
      n.gain.value = v;
      n.connect(to);
      return n;
    };
    const limit = ctx.createDynamicsCompressor(); // fängt nur Spitzen ab
    limit.threshold.value = -10;
    limit.ratio.value = 8;
    limit.attack.value = 0.004;
    limit.release.value = 0.2;
    limit.connect(ctx.destination);
    const all = gain(levels.all, gain(1.4, limit)),
      water = ctx.createBiquadFilter(),
      hall = ctx.createConvolver(),
      effects = gain(levels.effects, water),
      back = gain(levels.back, water),
      far = ctx.createBiquadFilter();
    water.type = 'lowpass';
    water.frequency.value = 18000;
    water.Q.value = 0.5;
    water.connect(all);
    hall.buffer = room(1.8);
    hall.connect(water);
    effects.connect(gain(0.16, hall));
    // der Hintergrund kommt von weiter weg: dunkler und mit mehr Nachhall
    far.type = 'lowpass';
    far.frequency.value = 480;
    far.connect(back);
    back.connect(gain(0.7, hall));
    desk = { all, water, effects, back, far, creaks: [0, 1, 2].map(creakOf) };
    void sailing(desk);
    stayAwake(); // darf das Fenster von sich aus tönen, läuft die Ausgabe schon
  }
  // ein kleiner Nachhall wie über dem See, hinten dunkler
  function room(seconds) {
    const n = Math.floor(seconds * ctx.sampleRate),
      b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let k = 0; k < 2; k++) {
      const d = b.getChannelData(k);
      let low = 0;
      for (let i = 0; i < n; i++) {
        low += (rnd(-1, 1) - low) * (0.55 - 0.45 * (i / n));
        d[i] = low * (1 - i / n) ** 3;
      }
    }
    return b;
  }
  // Holz knarzt: viele kleine Rucke, jeder lässt die Planke kurz klingen
  function creakOf(nr) {
    const sr = ctx.sampleRate,
      long = 0.55 + nr * 0.2,
      b = ctx.createBuffer(1, Math.floor(long * sr), sr),
      d = b.getChannelData(0),
      tones = [310 + nr * 45, 640 + nr * 70, 1150 + nr * 60];
    for (let z = 0.01; z < long - 0.06;) {
      const u = z / long,
        loud = 0.22 * Math.sin(Math.PI * u) ** 1.5 * rnd(0.5, 1),
        from = Math.floor(z * sr);
      for (let i = 0; i < 0.045 * sr; i++) {
        const fade = loud * Math.exp(-i / sr / 0.009);
        for (let k = 0; k < 3; k++)
          d[from + i] += (fade * Math.sin((2 * Math.PI * tones[k] * i) / sr)) / (k + 1);
      }
      z += 1 / (24 + 34 * Math.sin(Math.PI * u * 0.8) + rnd(-4, 4));
    }
    return b;
  }

  // ---------- Fahrt: drei Schleifen, die immer laufen und nur lauter und leiser werden ----------
  // Rauschen und Motor reichen nicht hoch hinauf, die halbe Abtastrate genügt
  const LOOP_RATE = 22050,
    LOOP = 6; // Sekunden, der Motor geht darin glatt auf
  // Jeder Filter läuft zweimal über die Schleife: Beim zweiten Mal ist er eingeschwungen, so knackt keine Naht
  function low(d, f) {
    const a = 1 - Math.exp((-2 * Math.PI * f) / LOOP_RATE);
    let y = 0;
    for (let i = 0; i < d.length; i++) y += a * (d[i] - y);
    for (let i = 0; i < d.length; i++) d[i] = y += a * (d[i] - y);
    return d;
  }
  function high(d, f) {
    const under = low(d.slice(), f);
    for (let i = 0; i < d.length; i++) d[i] -= under[i];
    return d;
  }
  // Rauschen, das nach oben hin leiser wird wie bei Wasser und Wind
  function rush() {
    const d = new Float32Array(LOOP * LOOP_RATE);
    let a = 0,
      b = 0,
      c = 0;
    const white = d.map(() => rnd(-1, 1));
    for (let i = -d.length; i < d.length; i++) {
      const w = white[i < 0 ? i + d.length : i];
      a = 0.99765 * a + w * 0.099046;
      b = 0.963 * b + w * 0.2965164;
      c = 0.57 * c + w * 1.0526913;
      if (i >= 0) d[i] = a + b + c + w * 0.1848;
    }
    return d;
  }
  // auf gleiche Stärke bringen
  function even(d) {
    let sum = 0;
    for (const v of d) sum += v * v;
    const k = 1 / Math.sqrt(sum / d.length);
    for (let i = 0; i < d.length; i++) d[i] *= k;
    return d;
  }
  // Ein tiefer Motor: vier Teiltöne und etwas Rauschen, je Takt schwillt es leicht an
  function engine(noise) {
    const d = new Float32Array(LOOP * LOOP_RATE),
      hiss = even(low(low(high(noise, 80), 590), 590)),
      beats = Array.from({ length: 11 * LOOP }, () => rnd(0.85, 1.15));
    for (let i = 0; i < d.length; i++) {
      const z = i / LOOP_RATE,
        turn = 2 * Math.PI * 74 * z,
        beat = 11 * z,
        nr = Math.floor(beat),
        push = beats[nr % beats.length] * Math.exp(-(((beat - nr - 0.3) / 0.13) ** 2)),
        hum =
          Math.sin(turn + 1) +
          0.55 * Math.sin(2 * turn + 2) +
          0.25 * Math.sin(3 * turn + 3) +
          0.1 * Math.sin(4 * turn + 4);
      d[i] = (0.88 * hum + 0.5 * hiss[i]) * (0.75 + 0.5 * push);
    }
    return even(low(low(high(d, 40), 590), 590));
  }
  // Gerechnet wird in Scheiben, sonst stünde das Fenster beim Start. Bis dahin fährt das Boot stumm
  async function sailing(to) {
    const now = ctx,
      loop = (tracks) => {
        const b = now.createBuffer(tracks.length, LOOP * LOOP_RATE, LOOP_RATE),
          s = now.createBufferSource(),
          n = now.createGain();
        tracks.forEach((d, k) => b.copyToChannel(d, k));
        s.buffer = b;
        s.loop = true;
        n.gain.value = 0;
        s.connect(n).connect(to.effects);
        s.start();
        return { gain: n.gain, rate: s.playbackRate };
      };
    const sides = [], // links und rechts verschieden, das macht es weit
      hull = [],
      foam = [];
    let motor;
    for (const step of [
      () => sides.push(rush()),
      () => sides.push(rush()),
      () => hull.push(even(low(high(sides[0].slice(), 130), 420))),
      () => hull.push(even(low(high(sides[1].slice(), 130), 420))),
      () => foam.push(even(low(high(sides[0].slice(), 500), 1300))),
      () => foam.push(even(low(high(sides[1].slice(), 500), 1300))),
      () => (motor = engine(sides[0])),
    ]) {
      await new Promise((goOn) => setTimeout(goOn, 0));
      if (now !== ctx) return; // das Spiel ist schon wieder zu
      step();
    }
    to.sail = { hull: loop(hull), foam: loop(foam), motor: loop([motor]) };
  }

  // ---------- Bausteine ----------
  // schnell hoch, lang aus
  const shape = (t, high, rise, fall, to = desk.effects) => {
    const n = ctx.createGain();
    n.gain.setValueAtTime(0, t);
    n.gain.linearRampToValueAtTime(high, t + rise);
    n.gain.exponentialRampToValueAtTime(0.0001, t + rise + fall);
    n.connect(to);
    return n;
  };
  const tone = (t, f, long, to) => {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(f, t);
    o.connect(to);
    o.start(t);
    o.stop(t + long);
    return o;
  };
  const creak = (t, loud) => {
    const s = ctx.createBufferSource(),
      soft = ctx.createBiquadFilter(),
      n = ctx.createGain();
    s.buffer = desk.creaks[Math.floor(rnd(0, 2.999))];
    s.playbackRate.value = rnd(0.75, 1.05);
    soft.type = 'lowpass';
    soft.frequency.value = 1500;
    n.gain.value = loud;
    s.connect(soft).connect(n).connect(desk.effects);
    s.start(t);
  };
  // ein runder Tropfen: fällt kurz ab und springt dann nach oben
  const drop = (t, f, loud) => {
    const o = tone(t, f, 0.24, shape(t, loud, 0.012, 0.19));
    o.frequency.exponentialRampToValueAtTime(f * 0.72, t + 0.05);
    o.frequency.exponentialRampToValueAtTime(f * 1.35, t + 0.17);
  };
  // etwas taucht ein: dumpf, danach steigt Luft auf
  const plunge = (t, f, loud) => {
    const o = tone(t, f, 0.3, shape(t, loud, 0.012, 0.24));
    o.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.09);
    o.frequency.exponentialRampToValueAtTime(f * 0.95, t + 0.26);
  };
  // etwas Schweres kommt auf die Planken
  const thud = (t, loud, high = 1) => {
    for (const [f, a, long] of [
      [92, 1, 0.2],
      [171, 0.5, 0.12],
      [287, 0.24, 0.07],
      [455, 0.08, 0.04],
    ])
      tone(t, f * high, long + 0.05, shape(t, loud * a, 0.004, long));
  };
  // ein Schlag der Holzrolle, keiner ist genau wie der andere
  const click = (t, f, loud) =>
    tone(t, f * rnd(0.93, 1.07), 0.08, shape(t, loud * rnd(0.75, 1), 0.004, 0.045));

  // ---------- was man hört ----------
  const SOUNDS = {
    // die Rolle läuft frei und wird langsamer, bis der Haken das Wasser trifft
    cast(t) {
      for (let i = 0, z = 0.4; i < 11; i++, z += 0.03 + i * 0.0065)
        click(t + z, 330 * (1 - i * 0.022), 0.12 * (1 - i * 0.05));
    },
    splash(t) {
      plunge(t, 190, 0.3);
      drop(t + rnd(0.24, 0.32), rnd(300, 360), 0.07);
      drop(t + rnd(0.5, 0.7), rnd(380, 460), 0.035);
    },
    // die Rute tippt zweimal weich ans Holz, die Rolle gibt einen Zahn nach
    bite(t) {
      thud(t, 0.2, 1.35);
      thud(t + 0.19, 0.28, 1.2);
      click(t + 0.42, 270, 0.1);
      click(t + 0.53, 255, 0.07);
    },
    // es wird dunkel: ein tiefes Grollen, das anschwillt
    gloom(t) {
      for (const [f, a] of [
        [62, 0.1],
        [65.5, 0.085],
        [124, 0.05],
      ]) {
        tone(t, f, 2, shape(t, a, 0.95, 0.9));
      }
    },
    // ein Herzschlag
    beat(t) {
      thud(t, 0.36, 0.62);
      thud(t + 0.17, 0.22, 0.56);
    },
    // Zähne schlagen aufeinander, das Wasser gibt nach
    snap(t) {
      for (let i = 0; i < 5; i++) click(t + i * 0.011, 620 - i * 70, 0.16);
      thud(t + 0.02, 0.4, 0.8);
      plunge(t + 0.03, 230, 0.26);
      for (let i = 0; i < 5; i++) drop(t + 0.25 + i * rnd(0.07, 0.13), rnd(260, 480), 0.05);
    },
    // die Leine ächzt
    strain(t) {
      creak(t, 0.32);
      creak(t + 0.3, 0.24);
    },
    // der Zug reißt der Rolle ein paar Zähne heraus, dann gibt das Boot weich nach
    jerk(t) {
      for (let i = 0, z = 0; i < 5; i++, z += 0.055 + i * 0.016)
        click(t + z, 270 - i * 14, 0.13 * (1 - i * 0.1));
      thud(t + 0.06, 0.2, 0.9);
    },
    // die Rute schnellt zurück, die Rolle dreht leer
    lost(t) {
      const o = tone(t, 104, 0.8, shape(t, 0.22, 0.008, 0.55)),
        spring = ctx.createGain();
      spring.gain.setValueAtTime(24, t);
      spring.gain.exponentialRampToValueAtTime(0.5, t + 0.55);
      spring.connect(o.frequency);
      tone(t, 13, 0.8, spring);
      for (let i = 0, z = 0.12; i < 6; i++, z += 0.05 + i * 0.022) click(t + z, 290, 0.08);
    },
    // es tropft, dann steht der Fund auf den Planken und wackelt kurz nach
    catch(t) {
      drop(t + 0.12, 430, 0.07);
      drop(t + 0.43, 350, 0.05);
      thud(t + 0.72, 0.42);
      thud(t + 0.93, 0.17, 1.12);
      thud(t + 1.05, 0.08, 1.16);
      creak(t + 1.15, 0.09);
      drop(t + 1.62, 390, 0.035);
    },
    // Hintergrund: ein hohler Rumpf stößt an den Steg und rollt zurück, manchmal knackt es danach
    knock(t, loud = 1) {
      const high = rnd(1.2, 1.9);
      let z = t,
        a = rnd(0.09, 0.17) * loud;
      for (let i = 0; i < 1 + Math.floor(rnd(0, 2.99)); i++) {
        for (const [f, b, long] of [
          [118, 1, 0.34],
          [203, 0.55, 0.22],
          [331, 0.2, 0.1],
        ])
          tone(z, f * high, long + 0.05, shape(z, a * b, 0.006, long, desk.far));
        z += rnd(0.35, 0.8);
        a *= 0.5;
      }
      if (rnd(0, 1) < 0.4)
        for (let i = 0, y = z + rnd(0.2, 1); i < 2 + Math.floor(rnd(0, 2.99)); i++) {
          const f = rnd(210, 290);
          tone(y, f, 0.09, shape(y, 0.03 * loud * rnd(0.4, 1), 0.003, 0.05, desk.back));
          y += rnd(0.11, 0.34);
        }
      return z - t;
    },
    // Hintergrund: weit draußen schwankt eine Glockenboje, ein paar ungleiche Schläge
    buoy(t, loud = 1) {
      let z = t;
      for (let i = 0; i < 1 + Math.floor(rnd(0, 2.99)); i++) {
        const a = 0.075 * loud * rnd(0.5, 1);
        for (const [f, b, long] of [
          [165, 1, 4.5],
          [166.2, 0.6, 4],
          [389, 0.3, 2.2],
        ])
          tone(z, f, long + 0.1, shape(z, a * b, 0.03, long, desk.far));
        z += rnd(1.7, 3.4);
      }
      return z - t;
    },
    // Hörprobe für die Regler
    probe(t) {
      thud(t, 0.42);
      thud(t + 0.21, 0.17, 1.12);
    },
  };

  const BACK = ['knock', 'buoy'],
    audible = (name) =>
      levels.on && levels.all > 0 && levels[BACK.includes(name) ? 'back' : 'effects'] > 0;
  // Die Ausgabe läuft nur, solange etwas klingt: Sonst kostet sie Strom für Stille
  const stayAwake = (long = 0) => {
    busyTill = Math.max(busyTill, ctx.currentTime + long + AWAKE);
    if (sleep) return;
    const look = () => {
      const left = ctx.state === 'running' ? busyTill - ctx.currentTime : 0;
      if (left > 0) sleep = setTimeout(look, left * 1000 + 50);
      else {
        sleep = 0;
        const now = (resting = ctx.suspend().catch(() => {}));
        now.then(() => resting === now && (resting = null));
      }
    };
    sleep = setTimeout(look, AWAKE * 1000);
  };
  // Weckt die Ausgabe und tut es dann. Kam sie erst spät (das Fenster lässt Ton erst nach einem
  // Tastendruck zu), entfällt der Klang: Sonst käme alles Versäumte auf einmal
  const whenAwake = (run) => {
    const asked = performance.now(),
      now = ctx;
    const go = () => {
      if (now !== ctx || now.state !== 'running' || performance.now() - asked > 400) return;
      stayAwake();
      run();
    };
    // Wecken, während sie sich gerade schlafen legt, geht in WebKit verloren: erst ausreden lassen
    if (!resting && now.state === 'running') go();
    else
      Promise.resolve(resting)
        .then(() => now.resume())
        .then(go, () => {}); // Fenster ohne Tonausgabe: das Spiel läuft stumm weiter
  };

  // speed: 0 steht, 1 volle Fahrt. Das Wasser kommt langsamer als der Motor. Bremst das Boot, sind beide schnell weg
  let before = 0;
  function sail(speed, motor) {
    if (!ctx || !desk.sail) return;
    const t = ctx.currentTime,
      { hull, foam, motor: m } = desk.sail,
      v = Math.min(speed, 1),
      // Das Boot wiegt sich: Zwei ungleiche Wellen, so wiederholt es sich nicht hörbar
      sway = 0.7 * Math.sin(t * 1.27) + 0.6 * Math.sin(t * 0.73 + 1),
      slows = v < before - 0.005 || !v,
      water = slows ? 0.3 : 1.2;
    before = v;
    hull.gain.setTargetAtTime(SAIL.hull * v * 10 ** (0.08 * sway), t, water);
    foam.gain.setTargetAtTime(SAIL.foam * v * v * 10 ** (0.15 * sway), t, water);
    m.gain.setTargetAtTime(motor ? SAIL.motor * v : 0, t, slows ? 0.15 : 0.5);
    m.rate.setTargetAtTime(0.9 + 0.1 * speed, t, 0.8); // kaum höher, sonst heult es
  }
  // Die Fahrt klingt dauernd, darum liegt sie rund 12 dB unter den kurzen Klängen des Angelns
  const SAIL = { hull: 0.004, foam: 0.00076, motor: 0.0079 };

  let nextSail = 0,
    sailEnd = 0,
    nextClick = 0,
    turn = 0,
    nextBack = 0; // wann im Hintergrund wieder etwas geschieht, nach der Uhr des Fensters
  return {
    /** Schalter und Regler: on, all und effects (0 bis 1). */
    set(to) {
      levels = { ...levels, ...to };
      if (levels.on) build();
      if (!ctx) return;
      desk.all.gain.setTargetAtTime(levels.on ? levels.all : 0, ctx.currentTime, 0.03);
      desk.effects.gain.setTargetAtTime(levels.effects, ctx.currentTime, 0.03);
      desk.back.gain.setTargetAtTime(levels.back, ctx.currentTime, 0.03);
    },
    /** Unter Wasser klingt alles dumpf. */
    dive(to) {
      if (to === under) return;
      under = to;
      if (ctx) desk.water.frequency.setTargetAtTime(under ? 650 : 18000, ctx.currentTime, 0.25);
    },
    play(name) {
      if (!audible(name) || !ctx) return;
      whenAwake(() => SOUNDS[name](ctx.currentTime + 0.01));
    },
    /** In jedem Bild gerufen. near: 1 am Steg bis 0 draußen, loud: wie laut im Ganzen. */
    background(near, loud) {
      if (!audible('buoy') || !ctx) return;
      const now = performance.now();
      if (!nextBack || now - nextBack > 5000) nextBack = now + rnd(1500, 4000); // am Anfang und nach einer Pause
      if (now < nextBack) return;
      const buoy = rnd(0, 1) < 0.3;
      nextBack = now + 1000 * (buoy ? rnd(8, 15) : rnd(3.5, 8));
      if (!buoy && near < 0.05) return; // hier draußen liegt kein Boot
      whenAwake(() => {
        const t = ctx.currentTime + 0.02,
          long = buoy ? SOUNDS.buoy(t, loud * (0.6 + 0.4 * near)) : SOUNDS.knock(t, loud * near);
        stayAwake(long + (buoy ? 3 : 0));
      });
    },
    /** In jedem Bild gerufen, solange gekurbelt wird. Unter Zug (pull) dreht die Rolle schwerer. */
    reel(pull) {
      if (!audible('reel') || !ctx) return;
      if (resting || ctx.state !== 'running') return whenAwake(() => {});
      stayAwake();
      const t = ctx.currentTime;
      if (nextClick < t) nextClick = t + 0.01;
      while (nextClick < t + 0.1) {
        click(nextClick, 300 * (1 - 0.18 * pull), 0.1);
        // Eine Hand dreht: mal etwas schneller, mal langsamer
        turn += 0.62;
        nextClick += (0.15 + 0.045 * Math.sin(turn) + rnd(0, 0.02)) * (1 + 0.8 * pull);
      }
    },
    /** In jedem Bild gerufen, solange das Spiel läuft. Bleibt der Ruf aus, klingt die Fahrt ab. */
    sail(speed, motor) {
      if (!audible('sail') || !ctx || speed < 0.03) return;
      if (resting || ctx.state !== 'running') return whenAwake(() => {});
      if (ctx.currentTime < nextSail) return;
      nextSail = ctx.currentTime + 0.1;
      stayAwake();
      sail(speed, motor);
      clearTimeout(sailEnd);
      sailEnd = setTimeout(() => sail(0, false), 250);
    },
    stop() {
      clearTimeout(sleep);
      clearTimeout(sailEnd);
      levels.on = false;
      if (ctx) void ctx.close();
      ctx = null;
    },
    /** Für Prüfungen. */
    state: () => (ctx ? ctx.state : 'none'),
  };
}
