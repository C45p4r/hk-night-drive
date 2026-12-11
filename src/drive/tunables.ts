/**
 * Every value Caspar can tune in the Leva panel, with its default.
 *
 * The scene reads `tune` live, so moving a slider takes effect on the next frame.
 * The panel's "Copy values" button exports `tune` as JSON; paste it over DEFAULTS
 * below and commit to make the tuned look permanent.
 */

export const DEFAULTS = {
  camera: {
    /** Horizontal field of view in degrees. Kept constant; vertical FOV follows the aspect. */
    hfov: 79,
    /** Look-down angle in degrees (negative = down), matched to Lexus press photo T_12831. */
    pitch: -12,
    /** Driver's eye above the road surface, in metres. */
    eyeHeight: 1.1,
    /** Raises the eye inside the cabin (0 to 0.20 m) to show more road. 0 matches the photo. */
    eyeLift: 0,
    /** Optical centre below screen centre, as a fraction of frame height (lens shift). */
    lensShiftY: 0.0622,
    /** Screens narrower than this aspect (width / height) get the portrait lens. */
    portraitBelowAspect: 1,
    /** Screens wider than this aspect keep its vertical view and see more at the sides. 1440×900 is 1.6. */
    wideAbove: 1.6,
    /** The widest horizontal FOV a wide screen gets; past it the frame crops from the bottom. The cabin ends at about ±42°. */
    wideMaxHfov: 83,
  },
  /**
   * The portrait lens (phones held upright, tablets): directions in degrees from the
   * unpitched eye (azimuth + right, elevation + up) that must be in view. The defaults hold
   * the gantry 40 m ahead, the whole wheel, the cluster and the phone on the right vent.
   */
  portrait: {
    left: -10,
    right: 25,
    bottom: -31,
    top: 17,
    /** Spare height on narrow phones: 0 puts it all below the box (wheel, console), 1 all above (roof). */
    slackAbove: 0.45,
  },
  motion: {
    /** Road-texture micro-vibration amplitude in millimetres (kept under 1 mm). */
    vibrationMm: 0.6,
    /** Expansion-joint thump: peak vertical dip in millimetres (joints every 40 ± 8 m, set in road/dressing.ts). */
    thumpMm: 6,
    /** Seconds for the view to catch up with the road's pitch, yaw and bank. */
    followLagS: 0.35,
    /** Extra yaw toward the new lane during a lane change, in degrees. */
    laneLookDeg: 1.6,
    /** The driver's head: how much it sways with the car's acceleration and drifts on its own (0 off). */
    head: 1,
    /** The suspension's slow heave over the deck, in millimetres. */
    heaveMm: 3,
  },
  drive: {
    /** Autopilot cruising speed. The Island Eastern Corridor is signed 70 km/h. */
    autopilotKmh: 70,
    minKmh: 30,
    maxKmh: 100,
    /** Acceleration and braking in m/s². */
    accel: 1.6,
    brake: 3,
    /** Autopilot's speed wanders this far either side of its set speed (km/h), slowly. */
    autopilotDriftKmh: 5,
    /** How quickly the car slows off the pedals (1 is a real car's rolling resistance and drag). */
    coast: 1,
    /** Seconds the indicator flashes before the car starts to move across (about three flashes). */
    signalLeadS: 1.6,
    /** Seconds to move one lane across (3.4 s at 70 km/h is a calm 1.6 m/s² peak). */
    laneChangeS: 3.4,
    /** Seconds without input before autopilot takes over again. */
    autopilotResumeS: 15,
    /** Strongest braking (m/s²) the car uses on its own to stop at the lay-by when pulling over. */
    parkDecel: 2.6,
  },
  light: {
    /** Street lamps: how much light they throw on the road and parapets. */
    lampStrength: 1.5,
    /** How bright the lamp heads glow (above about 1 they bloom). */
    headGlow: 4,
    /** Night ambient from the sky and the city, on everything. */
    ambient: 1.5,
    /** Cool city glow coming in through the windscreen onto the cabin. */
    cabinFill: 0.8,
    /** Lamps, signs and the gantry spilling light into the cabin through the glass. */
    spill: 1.5,
    /** The city's faint glow coming in through every window and bouncing around the cabin. */
    cabinGlow: 0.35,
  },
  wet: {
    /** How wet the road is (0 dry, 1 just after rain). */
    wetness: 1,
    /** How much of the road lies in puddles (0 to 1). */
    puddles: 0.35,
    /** Strength of the reflections in the road. */
    reflection: 1,
    /** How far reflections stretch into streaks, as a fraction of the frame height (less in puddles). */
    streak: 0.07,
    /** Sideways wobble of the reflections from the uneven surface. */
    ripple: 0.003,
  },
  rain: {
    /** How many drizzle drops settle on the windscreen between wipes (0 to 1). */
    drops: 0.55,
    /** Drop size, as a multiple of a fine drizzle's. */
    dropSize: 1,
    /** How strongly a drop bends the view behind it. */
    refraction: 1,
    /** Seconds from one wipe to the next (intermittent wipers). */
    wipeEvery: 6,
  },
  city: {
    /** How bright the lit windows are. */
    windows: 1,
    /** How many windows are lit (scales each building's own share). */
    litFraction: 1,
    /** Light boxes, neon, lit crowns and LED facades: brightness. */
    signs: 1,
    /** Haze over the city: at 1 it's 1/e clear at 6 km; higher is mistier. */
    haze: 1,
    /** The city's glow on the haze and low cloud near the horizon. */
    skyGlow: 1,
    /** How much low cloud (0 clear, 1 overcast). */
    clouds: 0.6,
  },
  traffic: {
    /** How many other vehicles share the road (1 is the brief's light night traffic; 0 none). */
    density: 1,
    /** How bright the tail and head lamps glow (above about 1 they bloom). */
    lamps: 3,
  },
  look: {
    /** Exposure before tone mapping. */
    exposure: 1,
    /** Bloom on lights and screens: strength, spread (0 to 1), and the HDR brightness where it starts. */
    bloomStrength: 0.8,
    bloomRadius: 0.55,
    bloomThreshold: 0.9,
    /** Halation: how far the widest bloom turns warm red around bright lights (0 to 1). */
    halation: 0.6,
    /** Colour fringe on the bloom, growing toward the frame edge. */
    chroma: 0.006,
    /** Display-space grade: contrast and saturation around the mid-grey. */
    contrast: 1.06,
    saturation: 1.2,
    /** Teal shadows and warm sodium highlights (0 is neutral). */
    splitTone: 0.4,
    /** How far black lifts toward teal-black (0 is pure black). */
    lift: 0.35,
    /** Film grain strength (frozen in golden frames). */
    grain: 0.04,
    /** Darkening toward the corners. */
    vignette: 0.35,
  },
};

export type Tunables = typeof DEFAULTS;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** The live values. Leva writes into this object; the scene reads from it every frame. */
export const tune: Tunables = clone(DEFAULTS);

/** Slider ranges for the panel (min, max, step), keyed like DEFAULTS. */
export const RANGES: {
  [G in keyof Tunables]: { [K in keyof Tunables[G]]: [number, number, number] };
} = {
  camera: {
    hfov: [60, 100, 0.1],
    pitch: [-20, 0, 0.1],
    eyeHeight: [0.95, 1.3, 0.005],
    eyeLift: [0, 0.2, 0.005],
    lensShiftY: [-0.2, 0.2, 0.001],
    portraitBelowAspect: [0.5, 1.5, 0.01],
    wideAbove: [1.3, 2.4, 0.01],
    wideMaxHfov: [79, 100, 0.5],
  },
  portrait: {
    left: [-40, 0, 0.5],
    right: [0, 45, 0.5],
    bottom: [-50, 0, 0.5],
    top: [0, 40, 0.5],
    slackAbove: [0, 1, 0.01],
  },
  motion: {
    vibrationMm: [0, 1, 0.05],
    thumpMm: [0, 15, 0.5],
    followLagS: [0.05, 1.5, 0.01],
    head: [0, 3, 0.05],
    heaveMm: [0, 12, 0.5],
    laneLookDeg: [0, 5, 0.1],
  },
  drive: {
    autopilotKmh: [30, 100, 1],
    minKmh: [0, 60, 1],
    maxKmh: [60, 140, 1],
    accel: [0.5, 4, 0.1],
    brake: [1, 8, 0.1],
    autopilotDriftKmh: [0, 10, 0.5],
    coast: [0, 3, 0.05],
    signalLeadS: [0, 3, 0.05],
    laneChangeS: [1, 6, 0.1],
    autopilotResumeS: [3, 60, 1],
    parkDecel: [1.5, 5, 0.1],
  },
  light: {
    lampStrength: [0, 4, 0.01],
    headGlow: [0, 12, 0.1],
    ambient: [0, 2, 0.01],
    cabinFill: [0, 2, 0.01],
    spill: [0, 4, 0.01],
    cabinGlow: [0, 2, 0.01],
  },
  wet: {
    wetness: [0, 1, 0.01],
    puddles: [0, 1, 0.01],
    reflection: [0, 3, 0.01],
    streak: [0, 0.2, 0.001],
    ripple: [0, 0.02, 0.0005],
  },
  rain: {
    drops: [0, 1, 0.01],
    dropSize: [0.3, 3, 0.01],
    refraction: [0, 3, 0.01],
    wipeEvery: [1.5, 20, 0.1],
  },
  city: {
    windows: [0, 3, 0.01],
    litFraction: [0, 2, 0.01],
    signs: [0, 3, 0.01],
    haze: [0, 4, 0.01],
    skyGlow: [0, 3, 0.01],
    clouds: [0, 1, 0.01],
  },
  traffic: {
    density: [0, 3, 0.05],
    lamps: [0, 8, 0.1],
  },
  look: {
    exposure: [0.2, 3, 0.01],
    bloomStrength: [0, 3, 0.01],
    bloomRadius: [0, 1, 0.01],
    bloomThreshold: [0, 4, 0.01],
    halation: [0, 1, 0.01],
    chroma: [0, 0.03, 0.001],
    contrast: [0.8, 1.4, 0.01],
    saturation: [0, 2, 0.01],
    splitTone: [0, 1, 0.01],
    lift: [0, 1, 0.01],
    grain: [0, 0.2, 0.005],
    vignette: [0, 1, 0.01],
  },
};

export function tunablesJson(): string {
  return JSON.stringify(tune, null, 2);
}
