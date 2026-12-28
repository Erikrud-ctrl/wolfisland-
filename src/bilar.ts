/** Bilarna är egna modeller utan märken. Mått i meter, x räknas bakåt från fronten. */
export interface Bilmodell {
  id: string
  namn: string
  text: string
  /** Hästkrafter */ hk: number
  /** Vikt i kg */ vikt: number
  /** Högsta vridmoment i Nm */ nm: number
  drivning: 'fram' | 'bak' | 'fyr'
  vaxlar: number[]
  slutvaxel: number
  varvMax: number
  /** Däckens grepp på torr asfalt */ grepp: number
  /** Tyngdpunktens höjd */ tpHojd: number
  /** Andel av vikten på framaxeln */ viktFram: number
  /** Luftmotstånd, Cd * frontarea */ cda: number
  /** Fjädringens egenfrekvens i Hz */ fjader: number
  diesel?: boolean
  langd: number
  bredd: number
  hojd: number
  hjulbas: number
  overhang: number
  hjulradie: number
  hjulbredd: number
  markfri: number
  /** Karossens överkant framifrån och bakåt */ kaross: [number, number][]
  /** Hyttens ytterkontur: ruta fram nere, tak fram, tak bak, ruta bak nere */ hytt: [number, number][]
  /** Sidorutor som polygoner */ rutor: [number, number][][]
  /** Lyktornas höjd, bredd och tjocklek */ framljus: { y: number; b: number; h: number }
  bakljus: { y: number; b: number; h: number }
  flak?: boolean
  spoiler?: boolean
  /** Hög bakvinge, diffusor och breda skärmar */ vinge?: boolean
  /** Hur mycket hytten smalnar av uppåt */ smalna: number
  svartStotfangare?: boolean
  /** Kantig åttiotalsform */ retro?: boolean
  /** Färdig 3D-modell i stället för egen kaross */ fil?: string
}

const V5 = [3.6, 2.05, 1.38, 1.02, 0.8]
const V6 = [3.7, 2.2, 1.5, 1.12, 0.88, 0.72]

export const BILAR: Bilmodell[] = [
  {
    id: 'kantig', namn: 'Kantig 84', text: 'Turbomatad kombikupé från åttiotalet. Framhjulsdriven och understyrd.',
    hk: 175, vikt: 1320, nm: 273, drivning: 'fram', vaxlar: V5, slutvaxel: 3.9, varvMax: 6000, grepp: 0.95, tpHojd: 0.52, viktFram: 0.61, cda: 0.66, fjader: 1.5,
    langd: 4.69, bredd: 1.69, hojd: 1.42, hjulbas: 2.52, overhang: 0.98, hjulradie: 0.31, hjulbredd: 0.195, markfri: 0.2,
    kaross: [[0.03, 0.3], [0, 0.42], [0.02, 0.56], [0.1, 0.72], [0.5, 0.79], [1.42, 0.9], [3.6, 0.93], [4.45, 0.9], [4.64, 0.82], [4.67, 0.56], [4.69, 0.42], [4.66, 0.3]],
    hytt: [[1.42, 0.88], [2.0, 1.38], [2.25, 1.42], [2.95, 1.4], [3.35, 1.32], [4.42, 0.88]],
    rutor: [[[1.68, 0.95], [2.08, 1.32], [2.62, 1.35], [2.62, 0.95]], [[2.7, 0.95], [2.7, 1.35], [3.0, 1.33], [3.3, 1.25], [3.78, 1.0], [3.7, 0.95]]],
    framljus: { y: 0.62, b: 0.42, h: 0.13 }, bakljus: { y: 0.68, b: 0.46, h: 0.16 }, smalna: 0.17, svartStotfangare: true, retro: true, spoiler: true,
  },
  {
    id: 'herrgard', namn: 'Herrgårdsvagnen', text: 'Rak lång kombi med bakhjulsdrift. Tung i kurvorna men förutsägbar.',
    hk: 136, vikt: 1480, nm: 195, drivning: 'bak', vaxlar: V5, slutvaxel: 3.73, varvMax: 5800, grepp: 0.92, tpHojd: 0.56, viktFram: 0.53, cda: 0.78, fjader: 1.35,
    langd: 4.79, bredd: 1.74, hojd: 1.46, hjulbas: 2.65, overhang: 0.92, hjulradie: 0.31, hjulbredd: 0.19, markfri: 0.2,
    kaross: [[0.03, 0.3], [0, 0.42], [0.02, 0.56], [0.06, 0.8], [0.6, 0.86], [1.5, 0.92], [4.6, 0.93], [4.74, 0.9], [4.75, 0.56], [4.79, 0.42], [4.76, 0.3]],
    hytt: [[1.5, 0.9], [2.12, 1.4], [2.35, 1.45], [4.3, 1.46], [4.52, 1.42], [4.73, 0.9]],
    rutor: [[[1.8, 0.97], [2.2, 1.35], [2.72, 1.38], [2.72, 0.97]], [[2.8, 0.97], [2.8, 1.38], [3.55, 1.38], [3.55, 0.97]], [[3.64, 0.97], [3.64, 1.38], [4.32, 1.37], [4.44, 0.97]]],
    framljus: { y: 0.68, b: 0.4, h: 0.17 }, bakljus: { y: 0.76, b: 0.16, h: 0.34 }, smalna: 0.13, svartStotfangare: true, retro: true,
  },
  {
    id: 'sedan', namn: 'Familjesedanen', text: 'Modern mellanklassbil. Neutral, stabil och lättast att börja med.',
    hk: 190, vikt: 1560, nm: 320, drivning: 'fram', vaxlar: V6, slutvaxel: 3.6, varvMax: 6200, grepp: 1.02, tpHojd: 0.52, viktFram: 0.59, cda: 0.6, fjader: 1.6,
    langd: 4.76, bredd: 1.85, hojd: 1.45, hjulbas: 2.84, overhang: 0.9, hjulradie: 0.335, hjulbredd: 0.225, markfri: 0.17,
    kaross: [[0.08, 0.26], [0.01, 0.38], [0.02, 0.55], [0.12, 0.72], [0.4, 0.83], [1.35, 0.96], [3.7, 1.01], [4.55, 1.02], [4.7, 0.98], [4.72, 0.7], [4.76, 0.5], [4.7, 0.27]],
    hytt: [[1.32, 0.94], [2.08, 1.38], [2.4, 1.44], [2.9, 1.45], [3.35, 1.4], [4.28, 1.0]],
    rutor: [[[1.72, 1.02], [2.18, 1.33], [2.68, 1.38], [2.68, 1.02]], [[2.76, 1.02], [2.76, 1.38], [3.2, 1.35], [3.78, 1.1], [3.72, 1.03]]],
    framljus: { y: 0.68, b: 0.44, h: 0.12 }, bakljus: { y: 0.86, b: 0.44, h: 0.12 }, smalna: 0.2,
  },
  {
    id: 'smabil', namn: 'Småbilen', text: 'Kort hjulbas och lite effekt. Kvick på trånga kvartersgator.',
    hk: 82, vikt: 990, nm: 118, drivning: 'fram', vaxlar: V5, slutvaxel: 4.2, varvMax: 6300, grepp: 0.95, tpHojd: 0.53, viktFram: 0.62, cda: 0.65, fjader: 1.7,
    langd: 3.66, bredd: 1.66, hojd: 1.48, hjulbas: 2.36, overhang: 0.72, hjulradie: 0.295, hjulbredd: 0.18, markfri: 0.18,
    kaross: [[0.06, 0.28], [0, 0.4], [0.02, 0.55], [0.12, 0.72], [0.4, 0.86], [0.92, 0.96], [3.3, 1.0], [3.55, 0.98], [3.62, 0.7], [3.66, 0.48], [3.62, 0.28]],
    hytt: [[0.88, 0.94], [1.55, 1.42], [1.85, 1.48], [2.85, 1.47], [3.2, 1.4], [3.56, 0.95]],
    rutor: [[[1.24, 1.02], [1.66, 1.36], [2.24, 1.41], [2.24, 1.02]], [[2.32, 1.02], [2.32, 1.41], [2.82, 1.39], [3.05, 1.3], [3.18, 1.06], [3.12, 1.02]]],
    framljus: { y: 0.72, b: 0.32, h: 0.2 }, bakljus: { y: 0.88, b: 0.17, h: 0.3 }, smalna: 0.16,
  },
  {
    id: 'sport', namn: 'Sportkupén', text: 'Låg, bred och bakhjulsdriven. Släpper bakvagnen om du gasar för tidigt.',
    hk: 340, vikt: 1420, nm: 420, drivning: 'bak', vaxlar: V6, slutvaxel: 3.5, varvMax: 7400, grepp: 1.12, tpHojd: 0.45, viktFram: 0.48, cda: 0.62, fjader: 2.0,
    langd: 4.44, bredd: 1.88, hojd: 1.27, hjulbas: 2.5, overhang: 0.94, hjulradie: 0.335, hjulbredd: 0.255, markfri: 0.13,
    kaross: [[0.14, 0.2], [0.01, 0.32], [0.04, 0.48], [0.26, 0.66], [0.62, 0.8], [1.5, 0.87], [2.6, 0.87], [3.4, 0.9], [4.2, 0.88], [4.38, 0.84], [4.42, 0.55], [4.4, 0.36], [4.3, 0.21]],
    hytt: [[1.4, 0.84], [2.12, 1.2], [2.4, 1.27], [2.7, 1.26], [3.15, 1.17], [4.0, 0.86]],
    rutor: [[[1.78, 0.89], [2.2, 1.14], [2.45, 1.19], [2.78, 1.18], [3.05, 1.1], [3.3, 0.97], [3.2, 0.9]]],
    framljus: { y: 0.57, b: 0.34, h: 0.1 }, bakljus: { y: 0.74, b: 0.5, h: 0.08 }, smalna: 0.24, spoiler: true,
  },
  {
    id: 'rally', namn: 'Rallyhatchen', text: 'Turbo, fyrhjulsdrift och en vinge som inte går att missa. Vaknar vid 4 000 varv.',
    hk: 310, vikt: 1390, nm: 420, drivning: 'fyr', vaxlar: V6, slutvaxel: 3.9, varvMax: 7200, grepp: 1.1, tpHojd: 0.48, viktFram: 0.6, cda: 0.74, fjader: 1.95,
    langd: 4.33, bredd: 1.92, hojd: 1.42, hjulbas: 2.65, overhang: 0.88, hjulradie: 0.34, hjulbredd: 0.255, markfri: 0.13,
    kaross: [[0.1, 0.21], [0.01, 0.33], [0.02, 0.52], [0.12, 0.7], [0.42, 0.81], [1.2, 0.96], [3.6, 1.03], [4.18, 1.01], [4.27, 0.92], [4.29, 0.6], [4.33, 0.42], [4.26, 0.22]],
    hytt: [[1.16, 0.93], [1.92, 1.35], [2.25, 1.41], [3.0, 1.41], [3.5, 1.33], [4.16, 1.0]],
    rutor: [[[1.55, 1.02], [2.02, 1.31], [2.55, 1.35], [2.55, 1.02]], [[2.63, 1.02], [2.63, 1.35], [3.05, 1.33], [3.52, 1.14], [3.44, 1.04]]],
    framljus: { y: 0.67, b: 0.42, h: 0.11 }, bakljus: { y: 0.86, b: 0.42, h: 0.15 }, smalna: 0.22, vinge: true,
  },
  {
    id: 'suv', namn: 'Stadsjeepen', text: 'Fyrhjulsdrift och högt markavstånd. Bra på gräs, kränger i svängarna.',
    hk: 235, vikt: 1890, nm: 480, drivning: 'fyr', vaxlar: V6, slutvaxel: 3.7, varvMax: 4900, grepp: 0.97, tpHojd: 0.68, viktFram: 0.55, cda: 0.9, fjader: 1.45, diesel: true,
    langd: 4.7, bredd: 1.9, hojd: 1.7, hjulbas: 2.8, overhang: 0.88, hjulradie: 0.375, hjulbredd: 0.235, markfri: 0.25,
    kaross: [[0.08, 0.36], [0.01, 0.48], [0.01, 0.7], [0.08, 0.94], [0.35, 1.04], [1.25, 1.13], [4.45, 1.17], [4.6, 1.13], [4.64, 0.8], [4.7, 0.6], [4.62, 0.37]],
    hytt: [[1.2, 1.1], [1.9, 1.6], [2.2, 1.68], [3.9, 1.68], [4.25, 1.62], [4.6, 1.12]],
    rutor: [[[1.58, 1.19], [2.02, 1.54], [2.62, 1.59], [2.62, 1.19]], [[2.7, 1.19], [2.7, 1.59], [3.5, 1.58], [3.5, 1.19]], [[3.6, 1.19], [3.6, 1.57], [3.98, 1.55], [4.2, 1.27], [4.12, 1.19]]],
    framljus: { y: 0.88, b: 0.4, h: 0.13 }, bakljus: { y: 1.0, b: 0.34, h: 0.2 }, smalna: 0.17,
  },
  {
    id: 'skapbil', namn: 'Skåpbilen', text: 'Hög servicebil med mycket plats. Ta det lugnt i rondellerna.',
    hk: 140, vikt: 2050, nm: 350, drivning: 'fram', vaxlar: V6, slutvaxel: 4.2, varvMax: 4600, grepp: 0.88, tpHojd: 0.82, viktFram: 0.56, cda: 1.45, fjader: 1.45, diesel: true,
    langd: 5.3, bredd: 1.98, hojd: 2.2, hjulbas: 3.28, overhang: 0.95, hjulradie: 0.345, hjulbredd: 0.215, markfri: 0.22,
    kaross: [[0.05, 0.32], [0, 0.45], [0.02, 0.7], [0.12, 0.95], [0.75, 1.14], [5.18, 1.18], [5.25, 0.6], [5.3, 0.45], [5.25, 0.32]],
    hytt: [[0.68, 1.1], [1.45, 1.95], [1.75, 2.15], [2.1, 2.2], [5.1, 2.2], [5.22, 2.1], [5.24, 1.1]],
    rutor: [[[1.05, 1.22], [1.55, 1.8], [1.62, 1.86], [2.2, 1.86], [2.2, 1.22]]],
    framljus: { y: 0.88, b: 0.28, h: 0.28 }, bakljus: { y: 1.05, b: 0.12, h: 0.5 }, smalna: 0.1, svartStotfangare: true,
  },
  {
    id: 'pickup', namn: 'Pickupen', text: 'Fyrhjulsdriven arbetshäst med flak. Lätt bak när flaket är tomt.',
    hk: 200, vikt: 2080, nm: 480, drivning: 'fyr', vaxlar: V6, slutvaxel: 3.9, varvMax: 4500, grepp: 0.9, tpHojd: 0.74, viktFram: 0.59, cda: 1.15, fjader: 1.5, diesel: true,
    langd: 5.3, bredd: 1.9, hojd: 1.82, hjulbas: 3.2, overhang: 0.93, hjulradie: 0.39, hjulbredd: 0.25, markfri: 0.29,
    kaross: [[0.06, 0.42], [0, 0.54], [0.01, 0.8], [0.06, 1.02], [0.3, 1.1], [1.3, 1.17], [5.16, 1.17], [5.2, 0.75], [5.3, 0.62], [5.24, 0.44]],
    hytt: [[1.26, 1.13], [1.9, 1.7], [2.15, 1.8], [3.3, 1.82], [3.52, 1.76], [3.66, 1.13]],
    rutor: [[[1.62, 1.23], [2.02, 1.65], [2.52, 1.71], [2.52, 1.23]], [[2.6, 1.23], [2.6, 1.71], [3.3, 1.7], [3.42, 1.23]]],
    framljus: { y: 0.93, b: 0.36, h: 0.18 }, bakljus: { y: 0.98, b: 0.13, h: 0.34 }, smalna: 0.15, flak: true, svartStotfangare: true,
  },
  {
    id: 'koncept', namn: 'Konceptet', text: 'Låg studiebil med mittmotor. Snabbast i garaget och svårast att tygla i väta.',
    hk: 480, vikt: 1380, nm: 540, drivning: 'bak', vaxlar: V6, slutvaxel: 3.4, varvMax: 7800, grepp: 1.16, tpHojd: 0.42, viktFram: 0.45, cda: 0.6, fjader: 2.2,
    langd: 4.15, bredd: 2.06, hojd: 1.1, hjulbas: 2.66, overhang: 0.86, hjulradie: 0.365, hjulbredd: 0.2, markfri: 0.12,
    kaross: [[0.1, 0.2], [0, 0.35], [0.3, 0.6], [1.3, 0.78], [3.9, 0.9], [4.15, 0.6], [4.05, 0.25]],
    hytt: [[1.2, 0.76], [1.95, 1.05], [2.2, 1.1], [2.6, 1.08], [3.0, 1.0], [3.9, 0.8]],
    rutor: [[[1.6, 0.8], [2.1, 1.0], [2.7, 1.0], [2.9, 0.8]]],
    framljus: { y: 0.6, b: 0.3, h: 0.1 }, bakljus: { y: 0.8, b: 0.4, h: 0.08 }, smalna: 0.3, fil: 'konceptbil.glb',
  },
]

export const LACKER = [
  { namn: 'Svart', farg: '#101113' },
  { namn: 'Silver', farg: '#a9adb0' },
  { namn: 'Vit', farg: '#ecebe6' },
  { namn: 'Röd', farg: '#941710' },
  { namn: 'Blå', farg: '#1636c8' },
  { namn: 'Gul', farg: '#e0a010' },
  { namn: 'Grön', farg: '#1d3a2c' },
  { namn: 'Beige', farg: '#a08e6c' },
]
