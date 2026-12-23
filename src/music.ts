// "Silent Night" (F. X. Gruber, 1818, public domain) arranged for a small
// synthesised music box, a soft pad and a distant bell. No audio files needed.
const BEAT = .86
type Note = [pitch: number, beats: number]
const G4 = 67, A4 = 69, B4 = 71, C5 = 72, D5 = 74, E5 = 76, F5 = 77, E4 = 64, F4 = 65, D4 = 62, C4 = 60
const opening: Note[] = [[G4, 1.5], [A4, .5], [G4, 1], [E4, 3]]
const middle: Note[] = [[A4, 2], [A4, 1], [C5, 1.5], [B4, .5], [A4, 1], ...opening]
const melody: Note[] = [
  ...opening, ...opening, [D5, 2], [D5, 1], [B4, 3], [C5, 2], [C5, 1], [G4, 3], ...middle, ...middle,
  [D5, 2], [D5, 1], [F5, 1.5], [D5, .5], [B4, 1], [C5, 3], [E5, 3],
  [C5, 1], [G4, 1], [E4, 1], [G4, 1.5], [F4, .5], [D4, 1], [C4, 6],
]
const C = [48, 55, 64], G = [43, 55, 59], F = [41, 53, 60]
const chords = [C, C, C, C, G, G, C, C, F, F, C, C, F, F, C, C, G, G, C, C, C, G, C, C]
const frequency = (pitch: number): number => 440 * 2 ** ((pitch - 69) / 12)

export function createMusic() {
  let context: AudioContext | null = null, master: GainNode, wet: ConvolverNode
  let timer = 0, noteIndex = 0, noteAt = 0, barIndex = 0, barAt = 0, playing = false

  const setup = (): AudioContext => {
    const ctx = new AudioContext()
    master = ctx.createGain(); master.gain.value = 0
    const limiter = ctx.createDynamicsCompressor(); master.connect(limiter).connect(ctx.destination)
    wet = ctx.createConvolver()
    const length = Math.floor(ctx.sampleRate * 3.8), impulse = ctx.createBuffer(2, length, ctx.sampleRate)
    for (let channel = 0; channel < 2; channel++) {
      const samples = impulse.getChannelData(channel); let smooth = 0
      for (let i = 0; i < length; i++) {
        const decay = (1 - i / length) ** 3.2, cut = .5 - .42 * i / length
        smooth += ((Math.random() * 2 - 1) - smooth) * cut; samples[i] = smooth * decay
      }
    }
    wet.buffer = impulse
    const level = ctx.createGain(); level.gain.value = .5; wet.connect(level).connect(master)
    return ctx
  }
  const partial = (ctx: AudioContext, hz: number, at: number, gain: number, decay: number, type: OscillatorType = 'sine', attack = .004): void => {
    const oscillator = ctx.createOscillator(), envelope = ctx.createGain()
    oscillator.type = type; oscillator.frequency.value = hz
    envelope.gain.setValueAtTime(0, at); envelope.gain.linearRampToValueAtTime(gain, at + attack)
    envelope.gain.exponentialRampToValueAtTime(.0001, at + attack + decay)
    oscillator.connect(envelope); envelope.connect(master); envelope.connect(wet)
    oscillator.start(at); oscillator.stop(at + attack + decay + .05)
  }
  const pluck = (ctx: AudioContext, pitch: number, at: number, gain: number): void => {
    const hz = frequency(pitch + 12)
    partial(ctx, hz, at, gain, 2.6); partial(ctx, hz * 2.003, at, gain * .24, 1.1); partial(ctx, hz * 5.41, at, gain * .09, .22)
  }
  const pad = (ctx: AudioContext, chord: number[], at: number): void => {
    for (const [i, pitch] of chord.entries()) for (const detune of [-.0016, .0018])
      partial(ctx, frequency(pitch) * (1 + detune), at, i ? .017 : .03, BEAT * 3.7, 'triangle', .7)
    chord.concat(chord[1] + 12, chord[2], chord[1]).forEach((pitch, i) => {
      if (i) pluck(ctx, pitch, at + i * BEAT / 2, .011)
    })
  }
  const bellAt = (ctx: AudioContext, at: number): void => {
    for (const [ratio, gain, decay] of [[.5, .07, 7], [1, .08, 5.5], [1.19, .05, 4.2], [1.5, .03, 3.4], [2, .045, 2.8], [2.74, .02, 1.8]])
      partial(ctx, 196 * ratio, at, gain, decay)
  }
  const schedule = (): void => {
    if (!context) return
    const ahead = context.currentTime + 1.4
    while (barAt < ahead) { pad(context, chords[barIndex % chords.length], barAt); barIndex++; barAt += 3 * BEAT }
    while (noteAt < ahead) {
      const [pitch, beats] = melody[noteIndex % melody.length]
      pluck(context, pitch, noteAt, .085); noteIndex++; noteAt += beats * BEAT
    }
  }
  const level = (value: number, seconds: number): void => {
    if (context) master.gain.setTargetAtTime(value, context.currentTime, seconds)
  }
  return {
    get playing() { return playing },
    async start(): Promise<void> {
      const fresh = !context
      context ??= setup(); await context.resume(); playing = true
      if (fresh) noteAt = barAt = context.currentTime + .25
      schedule(); clearInterval(timer); timer = window.setInterval(schedule, 400); level(.9, .5)
    },
    async stop(): Promise<void> {
      playing = false; level(0, .12); clearInterval(timer)
      await new Promise(resolve => setTimeout(resolve, 450))
      if (!playing) await context?.suspend()
    },
    /** Lower the music while the family video plays with its own sound. */
    duck(active: boolean): void { if (playing) level(active ? .06 : .9, .3) },
    bell(): void { if (playing && context) bellAt(context, context.currentTime + .02) },
  }
}
export type Music = ReturnType<typeof createMusic>
